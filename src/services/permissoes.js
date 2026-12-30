const { dbPromise } = require('../db');

// Quem pode fazer o quê em uma reserva. Toda rota que altera reserva passa por aqui.
const REGRAS = {
  atualizar: ['profissional', 'paciente'], // o paciente só responde a uma proposta, ver respostaDoPacientePermitida
  negar: ['profissional'],
  marcar_falta: ['profissional'],
  marcar_atendido: ['profissional'],
  editar: ['paciente', 'profissional'],
  enviar_formulario: ['paciente'],
};

const papelNaReserva = (reserva, userId) => {
  if (!reserva || !userId) return null;
  if (reserva.profissional_id === userId) return 'profissional';
  if (reserva.usuario_id === userId) return 'paciente';
  return null;
};

const pode = (acao, reserva, userId) => (REGRAS[acao] || []).includes(papelNaReserva(reserva, userId));

// O paciente não confirma nem nega por conta própria: só aceita ou recusa o horário
// que o profissional propôs.
const respostaDoPacientePermitida = (reserva, novoStatus) =>
  reserva.status === 'aguardando_confirmacao_paciente' && ['confirmado', 'negado'].includes(novoStatus);

// Middleware para rotas com :id. Deixa a reserva em req.reserva e o papel em req.papel.
const autorizarReserva = (acao) => async (req, res, next) => {
  try {
    const [[reserva]] = await dbPromise.query('SELECT * FROM reservas WHERE id = ? LIMIT 1', [req.params.id]);
    if (!reserva) return res.status(404).json({ error: 'Reserva não encontrada.' });
    if (!pode(acao, reserva, req.userId)) {
      return res.status(403).json({ error: 'Você não tem permissão para fazer isso nesta reserva.' });
    }
    req.reserva = reserva;
    req.papel = papelNaReserva(reserva, req.userId);
    next();
  } catch (e) {
    console.error('[permissoes]', e.message);
    res.status(500).json({ error: 'Erro ao verificar permissão.' });
  }
};

module.exports = { pode, papelNaReserva, respostaDoPacientePermitida, autorizarReserva };
