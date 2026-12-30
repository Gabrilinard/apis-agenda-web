const express = require('express');
const { upload, USE_S3 } = require('../middlewares/upload');
const { authenticate } = require('../middlewares/auth');
const usuariosModel = require('../models/usuariosModel');
const contatosModel = require('../models/contatosModel');
const { estaAberta } = require('../constants/statusReserva');
const { autorizarReserva, exigirMudancaPara } = require('../services/permissoes');
const { definirParticipantes, criarReserva } = require('../services/reservas/criacao');
const { validarMudanca, atualizarReserva } = require('../services/reservas/atualizacao');
const { marcarFalta, marcarAtendido, negarReserva, cancelarReserva } = require('../services/reservas/desfecho');
const { confirmarPresenca } = require('../services/presenca');
const { editarReserva } = require('../services/reservas/edicao');
const { passouDoPrazoDeCancelar } = require('../services/reservas/cancelamento');
const { bloquearSeReincidente } = require('../services/reservas/bloqueioPorFalta');
const { definirFiltro, listarReservas } = require('../services/reservas/listagem');
const { avisarNegada } = require('../services/reservas/avisosMudancaStatus');

const router = express.Router();

router.use(authenticate);

const atorDaReserva = (req) => ({ id: req.userId, papel: req.papel });

const caminhoDoArquivo = (file) => {
  if (!file) return null;
  return USE_S3 ? file.key : `/uploads/${file.filename}`;
};

router.post('/reservas', upload.single('arquivo_urgencia'), async (req, res) => {
  try {
    const tipo = await contatosModel.buscarTipoUsuario(req.userId);
    if (!tipo) return res.status(401).json({ error: 'Usuário não encontrado.' });

    const participantes = await definirParticipantes(req.body, { id: req.userId, tipo });
    if (!estaAberta(participantes.status)) return res.status(400).json({ error: 'Status inválido para uma nova consulta.' });

    const bloqueio = participantes.usuario_id && await usuariosModel.getBloqueio(participantes.usuario_id);
    if (bloqueio) {
      const ate = new Date(bloqueio.bloqueado_ate).toLocaleDateString('pt-BR');
      return res.status(403).json({
        error: `Este paciente está temporariamente impedido de agendar novas consultas até ${ate} (${bloqueio.motivo_bloqueio || 'faltas em consultas confirmadas'}).`,
      });
    }

    const id = await criarReserva(req.body, participantes, {
      arquivoUrgencia: caminhoDoArquivo(req.file),
      solicitanteId: req.userId,
    });
    res.json({ success: true, id });
  } catch (e) {
    console.error('[criar reserva]', e.message);
    res.status(500).json({ error: 'Erro ao processar a reserva.' });
  }
});

router.get('/reservas/:id', async (req, res) => {
  try {
    res.json(await listarReservas({ usuario_id: req.userId }));
  } catch {
    res.status(500).json({ error: 'Erro ao buscar reservas' });
  }
});

router.get('/reservas', async (req, res) => {
  try {
    const tipo = await contatosModel.buscarTipoUsuario(req.userId);
    if (!tipo) return res.status(401).json({ error: 'Usuário não encontrado.' });

    const { filtro, erro } = definirFiltro(req.query, req.userId, tipo === 'profissional');
    if (erro) return res.status(403).json({ error: erro });
    res.json(await listarReservas(filtro));
  } catch {
    res.status(500).json({ error: 'Erro ao buscar reservas' });
  }
});

router.patch('/reservas/:id', autorizarReserva('atualizar'), async (req, res) => {
  const { recusa, mudanca } = validarMudanca(req.reserva, req.papel, req.body || {});
  if (recusa) return res.status(recusa.status).json({ error: recusa.error });

  try {
    await atualizarReserva(req.params.id, req.reserva, mudanca, atorDaReserva(req));
    res.status(200).json({ message: 'Reserva atualizada com sucesso' });
  } catch (e) {
    console.error('[atualizar reserva]', e.message);
    res.status(500).json({ error: 'Erro ao atualizar a reserva' });
  }
});

router.patch('/reservas/:id/confirmar-presenca', async (req, res) => {
  try {
    const ok = await confirmarPresenca(req.params.id, req.userId);
    if (!ok) return res.status(404).json({ error: 'Reserva não encontrada.' });
    res.json({ success: true, message: 'Presença confirmada!' });
  } catch {
    res.status(500).json({ error: 'Erro ao confirmar presença.' });
  }
});

router.delete('/reservas/:id', autorizarReserva('cancelar'), exigirMudancaPara('cancelado'), async (req, res) => {
  if (req.reserva.usuario_id === req.userId && passouDoPrazoDeCancelar(req.reserva)) {
    return res.status(403).json({
      error: 'Faltam menos de 48h para a consulta — não é mais possível cancelar. Libere o horário para outro paciente.',
    });
  }

  try {
    await cancelarReserva(req.params.id, req.reserva, atorDaReserva(req));
    res.json({ message: 'Consulta cancelada com sucesso!' });
  } catch {
    res.status(500).json({ error: 'Erro ao cancelar a consulta.' });
  }
});

router.put('/reservas/solicitar/:id', autorizarReserva('marcar_falta'), exigirMudancaPara('ausente'), async (req, res) => {
  try {
    const marcou = await marcarFalta(req.params.id, req.reserva, atorDaReserva(req), req.body?.motivoFalta);
    if (!marcou) return res.status(404).json({ success: false, message: 'Reserva não encontrada' });
    res.json({ success: true, message: 'Status atualizado para ausente e motivo registrado' });
  } catch {
    return res.status(500).json({ success: false, message: 'Erro ao atualizar status' });
  }

  bloquearSeReincidente(req.reserva).catch((e) => console.error('[bloqueio por ausencia]', e.message));
});

router.put('/reservas/marcarAtendido/:id', autorizarReserva('marcar_atendido'), exigirMudancaPara('atendido'), async (req, res) => {
  try {
    const marcou = await marcarAtendido(req.params.id, req.reserva, atorDaReserva(req));
    if (!marcou) return res.status(404).json({ success: false, message: 'Reserva não encontrada' });
    res.json({ success: true, message: 'Status atualizado para atendido' });
  } catch {
    res.status(500).json({ success: false, message: 'Erro ao atualizar status' });
  }
});

router.patch('/reservas/negado/:id', autorizarReserva('negar'), exigirMudancaPara('negado'), async (req, res) => {
  const { motivoNegacao } = req.body || {};
  try {
    await negarReserva(req.params.id, req.reserva, atorDaReserva(req), 'negado', motivoNegacao);
    res.json({ message: 'Reserva atualizada com sucesso!' });
  } catch {
    return res.status(500).json({ error: 'Erro ao atualizar reserva' });
  }

  contatosModel.buscarReservaComContatos(req.params.id)
    .then((reserva) => reserva && avisarNegada(reserva, motivoNegacao))
    .catch((e) => console.error('[negar reserva avisos]', e.message));
});

router.patch('/reservas/editar/:id', autorizarReserva('editar'), exigirMudancaPara('pendente'), async (req, res) => {
  try {
    await editarReserva(req.params.id, req.reserva, req.body || {}, atorDaReserva(req));
    res.status(200).json({ message: 'Reserva editada e aguardando confirmação do professor!' });
  } catch {
    res.status(500).json({ error: 'Erro ao atualizar reserva' });
  }
});

module.exports = router;
