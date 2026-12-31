const { listarConfirmados } = require('../models/horariosOcupadosModel');
const { formatarDataISO, formatarHorario } = require('../utils/data');

const SEM_FIM = '9999-12-31';

// Qualquer pessoa vê só o dia e a hora: quem marcou é particular do profissional.
const listarHorariosOcupados = async (profissionalId) => {
  const confirmadas = await listarConfirmados(profissionalId, formatarDataISO(new Date()), SEM_FIM);
  return confirmadas.map(({ dia, horario }) => ({ dia, horario: formatarHorario(horario) }));
};

// Pedido pendente não ocupa o horário: o profissional escolhe qual deles confirmar.
const recusaPorHorarioOcupado = async (profissionalId, { dia, horario }, reservaId = null) => {
  if (!profissionalId) return null;
  const diaPedido = String(dia).split('T')[0];
  const confirmadas = await listarConfirmados(profissionalId, diaPedido, diaPedido);
  const ocupado = confirmadas.some((reserva) => (
    reserva.id !== reservaId && formatarHorario(reserva.horario) === formatarHorario(horario)
  ));
  return ocupado ? { status: 409, error: 'Este horário já está ocupado por outra consulta. Escolha outro horário.' } : null;
};

module.exports = { listarHorariosOcupados, recusaPorHorarioOcupado };
