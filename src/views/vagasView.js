const express = require('express');
const { dbPromise } = require('../db');
const vagasModel = require('../models/vagasModel');
const { emailLiberacaoSlot, emailNotificacaoVaga } = require('../email');
const { authenticate } = require('../middlewares/auth');

const { MENSAGEM_MUDANCA_INVALIDA } = require('../services/permissoes');
const { liberarReserva } = require('../services/reservas/desfecho');
const { disputarVaga } = require('../services/vagas/aceite');
const { recusaPorAgendaFechada } = require('../services/bloqueiosAgenda');
const { podeMudar } = require('../constants/statusReserva');

const router = express.Router();

router.use(authenticate);

router.post('/vagas/liberar/:reservaId', async (req, res) => {
  const { reservaId } = req.params;
  try {
    const [[reserva]] = await dbPromise.query(
      'SELECT r.*, u.nome AS pac_nome, u.sobrenome AS pac_sobrenome, u.email AS pac_email FROM reservas r LEFT JOIN usuario u ON r.usuario_id = u.id WHERE r.id = ? LIMIT 1',
      [reservaId]
    );
    if (!reserva) return res.status(404).json({ error: 'Reserva não encontrada.' });
    if (reserva.usuario_id !== req.userId) {
      return res.status(403).json({ error: 'Você não tem permissão para liberar esta reserva.' });
    }
    if (!podeMudar(reserva.status, 'liberado')) return res.status(409).json({ error: MENSAGEM_MUDANCA_INVALIDA });

    await liberarReserva(reservaId, reserva, { id: req.userId, papel: 'paciente' });

    const [[prof]] = await dbPromise.query(
      'SELECT nome, sobrenome, email, genero FROM usuario WHERE id = ? LIMIT 1',
      [reserva.profissional_id]
    );

    if (prof) {
      const dia = String(reserva.dia).split('T')[0];
      emailLiberacaoSlot({
        pacienteEmail: reserva.pac_email,
        pacienteNome: `${reserva.pac_nome} ${reserva.pac_sobrenome}`,
        profissionalEmail: prof.email,
        profissionalNome: `${prof.nome} ${prof.sobrenome}`,
        profissionalGenero: prof.genero,
        dia,
        horario: reserva.horario,
      }).catch(e => console.error('[liberar] email error:', e.message));
    }

    res.json({ success: true, message: 'Horário liberado com sucesso.' });
  } catch (e) {
    console.error('[liberar]', e);
    res.status(500).json({ error: 'Erro ao liberar horário.' });
  }
});

router.get('/vagas/candidatos', async (req, res) => {
  const { profissional_id, dia, excluir_usuario_id, reserva_liberada_id } = req.query;
  if (!profissional_id || !dia) return res.status(400).json({ error: 'profissional_id e dia são obrigatórios.' });

  if (Number(profissional_id) !== req.userId) {
    return res.status(403).json({ error: 'Você não tem permissão para ver os candidatos desta agenda.' });
  }
  try {
    const candidatos = await vagasModel.getCandidatos(profissional_id, dia, excluir_usuario_id || 0, reserva_liberada_id || 0);
    res.json(candidatos);
  } catch (e) {
    console.error('[candidatos] SQL error:', e.message || e);
    res.status(500).json({ error: 'Erro ao buscar candidatos.', detail: e.message });
  }
});

router.post('/vagas/notificar', async (req, res) => {
  const { profissional_id, reserva_liberada_id, dia, horario, horarioFinal, usuario_notificado_id, reserva_candidato_id } = req.body;
  if (!profissional_id || !dia || !horario || !usuario_notificado_id) {
    return res.status(400).json({ error: 'Campos obrigatórios ausentes.' });
  }

  if (Number(profissional_id) !== req.userId) {
    return res.status(403).json({ error: 'Você não tem permissão para notificar candidatos por esta agenda.' });
  }
  try {
    const fechada = await recusaPorAgendaFechada(profissional_id, dia);
    if (fechada) return res.status(fechada.status).json({ error: fechada.error });

    const { id: notificacaoId, token } = await vagasModel.criarNotificacao({
      profissional_id, reserva_liberada_id, dia, horario, horarioFinal, usuario_notificado_id, reserva_candidato_id,
    });

    const [[candidato]] = await dbPromise.query('SELECT nome, sobrenome, email FROM usuario WHERE id = ? LIMIT 1', [usuario_notificado_id]);
    const [[prof]] = await dbPromise.query('SELECT nome, sobrenome, email, genero FROM usuario WHERE id = ? LIMIT 1', [profissional_id]);

    if (candidato && prof) {
      emailNotificacaoVaga({
        candidatoEmail: candidato.email,
        candidatoNome: `${candidato.nome} ${candidato.sobrenome}`,
        profissionalNome: `${prof.nome} ${prof.sobrenome}`,
        profissionalGenero: prof.genero,
        dia,
        horario,
        notificacaoId,
        token,
      }).catch(e => console.error('[notificar] email error:', e.message));
    }

    res.json({ success: true, notificacaoId });
  } catch (e) {
    console.error('[notificar]', e);
    res.status(500).json({ error: 'Erro ao notificar candidato.' });
  }
});

router.get('/vagas/pendentes/:usuarioId', async (req, res) => {
  if (Number(req.params.usuarioId) !== req.userId) {
    return res.status(403).json({ error: 'Você não tem permissão para ver as notificações de outro usuário.' });
  }
  try {
    const notificacoes = await vagasModel.getPendentesPorUsuario(req.params.usuarioId);
    res.json(notificacoes);
  } catch (e) {
    res.status(500).json({ error: 'Erro ao buscar notificações.' });
  }
});

router.post('/vagas/aceitar/:notificacaoId', async (req, res) => {
  const { token } = req.body;
  const { notificacaoId } = req.params;
  if (!token) return res.status(400).json({ error: 'Token obrigatório.' });

  try {
    const notif = await vagasModel.getNotificacaoPorIdEToken(notificacaoId, token);
    if (!notif) return res.status(404).json({ error: 'Notificação não encontrada ou já processada.' });
    if (notif.usuario_notificado_id !== req.userId) {
      return res.status(403).json({ error: 'Esta notificação não pertence a você.' });
    }

    const fechada = await recusaPorAgendaFechada(notif.profissional_id, notif.dia);
    if (fechada) return res.status(fechada.status).json({ error: fechada.error });

    const resultado = await disputarVaga(notif, notificacaoId, token);
    if (!resultado.ok) {
      return res.status(409).json({ error: resultado.motivo || 'Não foi possível aceitar esta vaga.' });
    }
    res.json({ success: true, message: 'Vaga aceita com sucesso!' });
  } catch (e) {
    console.error('[aceitar]', e);
    res.status(500).json({ error: 'Erro ao aceitar vaga.' });
  }
});

router.post('/vagas/recusar/:notificacaoId', async (req, res) => {
  try {
    const notif = await vagasModel.getNotificacaoPorId(req.params.notificacaoId);
    if (!notif) return res.status(404).json({ error: 'Notificação não encontrada ou já processada.' });
    if (notif.usuario_notificado_id !== req.userId) {
      return res.status(403).json({ error: 'Esta notificação não pertence a você.' });
    }
    await vagasModel.recusarNotificacao(notif.id);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: 'Erro ao recusar vaga.' });
  }
});

router.get('/notificacoes-profissional/:profissionalId', async (req, res) => {
  if (Number(req.params.profissionalId) !== req.userId) {
    return res.status(403).json({ error: 'Você não tem permissão para ver as notificações de outro profissional.' });
  }
  try {
    const notificacoes = await vagasModel.listarNotificacoesProfissional(req.params.profissionalId);
    res.json(notificacoes);
  } catch (e) {
    res.status(500).json({ error: 'Erro ao buscar notificações.' });
  }
});

router.post('/notificacoes-profissional/:profissionalId/lidas', async (req, res) => {
  if (Number(req.params.profissionalId) !== req.userId) {
    return res.status(403).json({ error: 'Você não tem permissão para alterar as notificações de outro profissional.' });
  }
  try {
    await vagasModel.marcarNotificacoesProfissionalLidas(req.params.profissionalId);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: 'Erro ao marcar notificações como lidas.' });
  }
});

router.get('/vagas/notificados-pendentes/:profissionalId', async (req, res) => {
  if (Number(req.params.profissionalId) !== req.userId) {
    return res.status(403).json({ error: 'Você não tem permissão para ver os pacientes notificados de outro profissional.' });
  }
  try {
    const usuarioIds = await vagasModel.listarUsuariosNotificadosPendentes(req.params.profissionalId);
    res.json(usuarioIds);
  } catch (e) {
    res.status(500).json({ error: 'Erro ao buscar pacientes notificados.' });
  }
});

module.exports = router;
