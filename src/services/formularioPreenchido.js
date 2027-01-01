const formulariosModel = require('../models/formulariosModel');

const comFormulario = async (reservas) => {
  const ids = reservas.map(({ id }) => id);
  const preenchidas = new Set(ids.length ? await formulariosModel.listarReservasComFormulario(ids) : []);
  return reservas.map((reserva) => ({ ...reserva, formulario_preenchido: preenchidas.has(reserva.id) }));
};

module.exports = { comFormulario };
