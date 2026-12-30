const express = require('express');
const formulariosModel = require('../models/formulariosModel');
const { serializeFormulario } = require('../serializers/formularioSerializer');
const { receberArquivo } = require('../middlewares/upload');
const { salvarArquivo, getFileUrl } = require('../services/armazenamento');
const auditModel = require('../models/auditModel');
const { authenticate } = require('../middlewares/auth');
const { dbPromise } = require('../db');
const { pode } = require('../services/permissoes');

const router = express.Router();

router.use(authenticate);

router.post('/formularios', receberArquivo('exame_anexo'), async (req, res) => {
  let { reservaIds, tipoFormulario, tipoAtendimento, usuarioId, conteudo } = req.body || {};

  // O formulário de pré-consulta é sempre preenchido pelo próprio paciente — se um
  // usuarioId vier no corpo da requisição, ele precisa ser o mesmo usuário autenticado,
  // senão qualquer paciente logado poderia gravar respostas em nome de outro.
  if (usuarioId !== undefined && usuarioId !== null && usuarioId !== '' && Number(usuarioId) !== req.userId) {
    return res.status(403).json({ error: 'Você não pode enviar um formulário em nome de outro usuário.' });
  }

  if (typeof reservaIds === 'string') {
    try { reservaIds = JSON.parse(reservaIds); } catch { /* mantém string, falha na validação abaixo */ }
  }
  if (typeof conteudo === 'string') {
    try { conteudo = JSON.parse(conteudo); } catch { /* mantém string */ }
  }

  if (!Array.isArray(reservaIds) || reservaIds.length === 0) {
    return res.status(400).json({ error: 'reservaIds é obrigatório e deve ser um array não vazio.' });
  }

  if (!tipoFormulario || !String(tipoFormulario).trim()) {
    return res.status(400).json({ error: 'tipoFormulario é obrigatório.' });
  }

  // O caminho do anexo só pode vir do upload feito aqui: a leitura gera um link assinado para
  // ele, então aceitar o valor do cliente daria acesso ao arquivo de outra pessoa.
  if (conteudo && typeof conteudo === 'object') delete conteudo.anexoExame;
  if (req.body) delete req.body.anexoExame;

  const ids = [...new Set(
    reservaIds.filter((id) => id !== null && id !== undefined && id !== '').map(Number).filter(Number.isInteger)
  )];
  if (ids.length === 0) {
    return res.status(400).json({ error: 'Nenhum reservaId válido para salvar.' });
  }

  let reservas;
  try {
    [reservas] = await dbPromise.query('SELECT id, usuario_id, profissional_id FROM reservas WHERE id IN (?)', [ids]);
  } catch {
    return res.status(500).json({ error: 'Erro ao salvar formulário.' });
  }
  if (reservas.length !== ids.length || !reservas.every((r) => pode('enviar_formulario', r, req.userId))) {
    return res.status(403).json({ error: 'Você só pode enviar formulário das suas próprias consultas.' });
  }

  if (req.file && conteudo && typeof conteudo === 'object') {
    try {
      conteudo.anexoExame = await salvarArquivo(req.file);
    } catch (e) {
      console.error('[formulario/anexo]', e.message);
      return res.status(500).json({ error: 'Erro ao salvar o arquivo.' });
    }
  }
  const conteudoStr = JSON.stringify(conteudo ?? req.body);

  // Paciente e profissional vêm da reserva, porque são eles que definem quem pode ler o formulário.
  const rows = reservas.map((r) => [
    r.id,
    String(tipoFormulario).trim(),
    tipoAtendimento ? String(tipoAtendimento).trim() : null,
    r.usuario_id,
    r.profissional_id,
    conteudoStr
  ]);

  formulariosModel.upsertByReservaIds(rows, (err, result) => {
    if (err) return res.status(500).json({ error: 'Erro ao salvar formulário.' });
    res.json({ success: true, affectedRows: result.affectedRows, saved: rows.length });
  });
});

router.get('/formularios/reserva/:reservaId', (req, res) => {
  const reservaId = Number(req.params.reservaId);
  if (!Number.isFinite(reservaId)) {
    return res.status(400).json({ error: 'reservaId inválido.' });
  }

  formulariosModel.findByReservaId(reservaId, async (err, results) => {
    if (err) return res.status(500).json({ error: 'Erro ao buscar formulário.' });
    if (!results || results.length === 0) return res.status(404).json({ error: 'Formulário não encontrado.' });

    // O formulário contém dados clínicos sensíveis (sintomas, histórico de saúde,
    // medicamentos etc.) — só o paciente dono da consulta ou o profissional que vai
    // atendê-la podem lê-lo.
    const row = results[0];
    const podeLer = row.usuario_id === req.userId || row.profissional_id === req.userId;
    auditModel.registrar({
      usuarioId: req.userId, evento: 'abriu_formulario', sucesso: podeLer, ip: req.ip, detalhe: `reserva ${reservaId}`,
    });
    if (!podeLer) {
      return res.status(403).json({ error: 'Você não tem permissão para ver este formulário.' });
    }

    const formulario = serializeFormulario(row);
    const anexoExame = formulario.conteudo?.anexoExame;
    if (anexoExame) {
      formulario.conteudo.anexoExame = await getFileUrl(anexoExame, req.userId);
    }
    res.json(formulario);
  });
});

module.exports = router;

