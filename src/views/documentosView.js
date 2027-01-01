const express = require('express');
const { authenticate } = require('../middlewares/auth');
const { receberArquivo } = require('../middlewares/upload');
const { autorizarReserva } = require('../services/permissoes');
const auditModel = require('../models/auditModel');
const documentos = require('../services/documentos');

const router = express.Router();

const registrar = (req, evento, detalhe, sucesso = true) => auditModel.registrar({
  usuarioId: req.userId, evento, sucesso, ip: req.ip, detalhe,
});

const responder = (erroPadrao, executar) => async (req, res) => {
  try {
    await executar(req, res);
  } catch (e) {
    console.error('[documentos]', e.message);
    res.status(500).json({ error: erroPadrao });
  }
};

const recusou = ({ recusa }, res) => {
  if (recusa) res.status(recusa.status).json({ error: recusa.error });
  return Boolean(recusa);
};

router.get('/documentos', authenticate, responder('Erro ao buscar seus exames.', async (req, res) => {
  res.json(await documentos.listarPasta(req.userId));
}));

router.post('/documentos', authenticate, receberArquivo('arquivo'), responder('Erro ao guardar o exame.', async (req, res) => {
  const resultado = await documentos.guardarDocumento(req.userId, req.body || {}, req.file);
  if (recusou(resultado, res)) return;
  registrar(req, 'guardou_exame', `exame ${resultado.documento.id}`);
  res.status(201).json(resultado.documento);
}));

router.delete('/documentos/:id', authenticate, responder('Erro ao apagar o exame.', async (req, res) => {
  if (recusou(await documentos.apagarDocumento(req.userId, req.params.id), res)) return;
  registrar(req, 'apagou_exame', `exame ${req.params.id}`);
  res.json({ success: true });
}));

// A permissão é conferida a cada abertura: parou de compartilhar, o profissional não abre mais.
router.get('/documentos/:id/link', authenticate, responder('Erro ao abrir o exame.', async (req, res) => {
  const resultado = await documentos.gerarLink(req.userId, req.params.id);
  registrar(req, 'pediu_exame', `exame ${req.params.id}`, !resultado.recusa);
  if (recusou(resultado, res)) return;
  res.json({ url: resultado.url });
}));

router.get('/reservas/:id/documentos', authenticate, autorizarReserva('ver_exames'), responder('Erro ao buscar os exames.', async (req, res) => {
  res.json(await documentos.listarDaReserva(req.reserva, req.userId));
}));

router.put('/reservas/:id/documentos', authenticate, autorizarReserva('compartilhar_exames'), responder('Erro ao compartilhar os exames.', async (req, res) => {
  const ids = req.body?.documentoIds;
  if (recusou(await documentos.escolherDaReserva(req.reserva, ids), res)) return;
  registrar(req, 'compartilhou_exames', `reserva ${req.reserva.id}: ${ids.join(', ') || 'nenhum'}`.slice(0, 250));
  res.json({ success: true });
}));

router.delete('/reservas/:id/documentos/:documentoId', authenticate, autorizarReserva('compartilhar_exames'), responder('Erro ao parar de compartilhar.', async (req, res) => {
  await documentos.pararDeCompartilhar(req.reserva.id, req.params.documentoId);
  registrar(req, 'parou_de_compartilhar_exame', `reserva ${req.reserva.id}: exame ${req.params.documentoId}`);
  res.json({ success: true });
}));

module.exports = router;
