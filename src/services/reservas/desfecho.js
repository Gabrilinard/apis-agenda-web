const { promisify } = require('util');
const reservasModel = require('../../models/reservasModel');
const { registrarMudancaDeStatus } = require('./eventos');

const comEvento = (gravar, novoStatus) => async (id, reserva, ator, ...dados) => {
  const { affectedRows } = await gravar(id, ...dados);
  if (!affectedRows) return false;
  await registrarMudancaDeStatus(id, reserva.status, novoStatus, ator);
  return true;
};

module.exports = {
  marcarFalta: comEvento(promisify(reservasModel.setAusente), 'ausente'),
  marcarAtendido: comEvento(promisify(reservasModel.setAtendido), 'atendido'),
  negarReserva: comEvento(promisify(reservasModel.setNegado), 'negado'),
  cancelarReserva: comEvento(reservasModel.setCancelado, 'cancelado'),
  liberarReserva: comEvento(reservasModel.setLiberado, 'liberado'),
};
