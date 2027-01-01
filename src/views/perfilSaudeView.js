const express = require('express');
const { authenticate } = require('../middlewares/auth');
const auditModel = require('../models/auditModel');
const { buscarPerfil, salvarPerfil, apagarPerfil } = require('../services/perfilSaude');

const router = express.Router();

// Sempre o perfil de quem está logado. O profissional só vê o que o paciente envia no formulário.
router.use('/perfil-saude', authenticate);

const registrar = (req, evento) => auditModel.registrar({ usuarioId: req.userId, evento, ip: req.ip });

router.get('/perfil-saude', async (req, res) => {
  try {
    res.json(await buscarPerfil(req.userId));
  } catch (e) {
    console.error('[buscar perfil de saude]', e.message);
    res.status(500).json({ error: 'Erro ao buscar seu perfil de saúde.' });
  }
});

router.put('/perfil-saude', async (req, res) => {
  try {
    const { recusa, perfil } = await salvarPerfil(req.userId, req.body || {});
    if (recusa) return res.status(recusa.status).json({ error: recusa.error });
    registrar(req, 'salvou_perfil_saude');
    res.json(perfil);
  } catch (e) {
    console.error('[salvar perfil de saude]', e.message);
    res.status(500).json({ error: 'Erro ao guardar seu perfil de saúde.' });
  }
});

router.delete('/perfil-saude', async (req, res) => {
  try {
    const apagou = await apagarPerfil(req.userId);
    if (apagou) registrar(req, 'apagou_perfil_saude');
    res.json({ success: true });
  } catch (e) {
    console.error('[apagar perfil de saude]', e.message);
    res.status(500).json({ error: 'Erro ao apagar seu perfil de saúde.' });
  }
});

module.exports = router;
