const express = require('express');
const { authenticate } = require('../middlewares/auth');
const { apenasProfissional } = require('../services/permissoes');
const { bloquearPeriodo, listarBloqueios, removerBloqueio } = require('../services/bloqueiosAgenda');

const router = express.Router();

router.use('/bloqueios-agenda', authenticate, apenasProfissional);

router.get('/bloqueios-agenda', async (req, res) => {
  try {
    res.json(await listarBloqueios(req.userId));
  } catch (e) {
    console.error('[listar bloqueios]', e.message);
    res.status(500).json({ error: 'Erro ao buscar os períodos bloqueados.' });
  }
});

router.post('/bloqueios-agenda', async (req, res) => {
  try {
    const { recusa, id } = await bloquearPeriodo(req.userId, req.body || {});
    if (recusa) return res.status(recusa.status).json({ error: recusa.error });
    res.status(201).json({ id });
  } catch (e) {
    console.error('[bloquear periodo]', e.message);
    res.status(500).json({ error: 'Erro ao bloquear o período.' });
  }
});

router.delete('/bloqueios-agenda/:id', async (req, res) => {
  try {
    const removeu = await removerBloqueio(req.params.id, req.userId);
    if (!removeu) return res.status(404).json({ error: 'Bloqueio não encontrado.' });
    res.json({ success: true });
  } catch (e) {
    console.error('[remover bloqueio]', e.message);
    res.status(500).json({ error: 'Erro ao remover o bloqueio.' });
  }
});

module.exports = router;
