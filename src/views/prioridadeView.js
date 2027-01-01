const express = require('express');
const { authenticate } = require('../middlewares/auth');
const { autorizarReserva } = require('../services/permissoes');
const { definirPrioridade } = require('../services/prioridade');

const router = express.Router();

router.put('/reservas/:id/prioridade', authenticate, autorizarReserva('priorizar'), async (req, res) => {
  try {
    const { recusa, prioridade } = await definirPrioridade(req.reserva, req.body?.nivel, req.userId);
    if (recusa) return res.status(recusa.status).json({ error: recusa.error });
    res.json({ prioridade });
  } catch (e) {
    console.error('[prioridade]', e.message);
    res.status(500).json({ error: 'Erro ao guardar a prioridade.' });
  }
});

module.exports = router;
