const express = require('express');
const { authenticate } = require('../middlewares/auth');
const notificacoesPacienteModel = require('../models/notificacoesPacienteModel');

const router = express.Router();

router.use(authenticate);

router.get('/notificacoes-paciente/:usuarioId', async (req, res) => {
  if (Number(req.params.usuarioId) !== req.userId) {
    return res.status(403).json({ error: 'Você não tem permissão para ver as notificações de outro usuário.' });
  }
  try {
    const notificacoes = await notificacoesPacienteModel.listarPorUsuario(req.params.usuarioId);
    res.json(notificacoes);
  } catch (e) {
    res.status(500).json({ error: 'Erro ao buscar notificações.' });
  }
});

router.post('/notificacoes-paciente/:usuarioId/lidas', async (req, res) => {
  if (Number(req.params.usuarioId) !== req.userId) {
    return res.status(403).json({ error: 'Você não tem permissão para alterar as notificações de outro usuário.' });
  }
  try {
    await notificacoesPacienteModel.marcarLidas(req.params.usuarioId);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: 'Erro ao marcar notificações como lidas.' });
  }
});

module.exports = router;

