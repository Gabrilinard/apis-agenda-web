const { horasAteConsulta } = require('../presenca');

const HORAS_MINIMAS_PARA_CANCELAR = 48;

const passouDoPrazoDeCancelar = ({ dia, horario }) => horasAteConsulta(dia, horario) < HORAS_MINIMAS_PARA_CANCELAR;

module.exports = { passouDoPrazoDeCancelar, HORAS_MINIMAS_PARA_CANCELAR };
