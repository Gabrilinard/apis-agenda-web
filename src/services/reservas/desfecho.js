const { promisify } = require('util');
const reservasModel = require('../../models/reservasModel');
const { registrarMudancaDeStatus } = require('./eventos');

const comEvento = (gravar, novoStatus) => async (id, reserva, ator, ...dados) => {
  const { affectedRows } = await gravar(id, ...dados);
  if (!affectedRows) return false;
  await registrarMudancaDeStatus(id, reserva.status, novoStatus, ator);
  return true;
};

const gravarFalta = promisify(reservasModel.setAusente);

const marcarFalta = async (id, reserva, ator, { observacao = null, motivo }) => {
  const { affectedRows } = await gravarFalta(id, observacao);
  if (!affectedRows) return false;
  await registrarMudancaDeStatus(id, reserva.status, 'ausente', ator, motivo || null);
  return true;
};

module.exports = {
  marcarFalta,
  marcarAtendido: comEvento(promisify(reservasModel.setAtendido), 'atendido'),
  negarReserva: comEvento(promisify(reservasModel.setNegado), 'negado'),
  cancelarReserva: comEvento(reservasModel.setCancelado, 'cancelado'),
  liberarReserva: comEvento(reservasModel.setLiberado, 'liberado'),
};
