const express = require('express');
const { authenticate } = require('../middlewares/auth');
const { apenasProfissional } = require('../services/permissoes');
const { buscarIndicadores } = require('../services/indicadores');

const router = express.Router();

router.get('/indicadores', authenticate, apenasProfissional, async (req, res) => {
  try {
    const { erro, indicadores } = await buscarIndicadores(req.userId, req.query);
    if (erro) return res.status(400).json({ error: erro });
    res.json(indicadores);
  } catch (e) {
    console.error('[indicadores]', e.message);
    res.status(500).json({ error: 'Erro ao calcular os indicadores.' });
  }
});

module.exports = router;
