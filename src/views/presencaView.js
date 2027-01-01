const express = require('express');
const { confirmarPeloLink, MOTIVO } = require('../services/linkPresenca');
const { getNomeComTitulo } = require('../utils/titulo');

const router = express.Router();

const RECUSAS = {
  [MOTIVO.INVALIDO]: { status: 400, error: 'Este link de confirmação não é válido.' },
  [MOTIVO.EXPIRADO]: { status: 410, error: 'O prazo para confirmar por este link já passou.' },
  [MOTIVO.CONSULTA_MUDOU]: { status: 409, error: 'Esta consulta mudou ou não está mais marcada para este horário.' },
};

// Sem login, porque o link assinado já diz qual é a consulta. É POST para que um programa que
// só abre os links do e-mail, como um antivírus, não confirme no lugar do paciente.
router.post('/presenca/confirmar', async (req, res) => {
  try {
    const { reserva, motivo } = await confirmarPeloLink(req.body?.token);
    if (motivo) {
      const { status, error } = RECUSAS[motivo];
      return res.status(status).json({ error, motivo });
    }
    res.json({
      dia: reserva.dia,
      horario: reserva.horario,
      profissional: getNomeComTitulo(reserva.prof_genero, `${reserva.prof_nome} ${reserva.prof_sobrenome}`),
    });
  } catch (e) {
    console.error('[presenca/confirmar]', e.message);
    res.status(500).json({ error: 'Erro ao confirmar presença. Tente de novo.' });
  }
});

module.exports = router;
