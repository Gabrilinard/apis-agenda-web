const reservasModel = require('../models/reservasModel');

const HORAS_PRESENCA_AUTOMATICA = 24;

const horasAteConsulta = (dia, horario, agora = new Date()) => {
  const [ano, mes, diaNum] = String(dia || '').split('T')[0].split('-').map(Number);
  const [hh, mm] = String(horario || '').split(':').map(Number);
  return (new Date(ano, mes - 1, diaNum, hh, mm || 0).getTime() - agora.getTime()) / 3600000;
};

// Consulta confirmada com menos de 24h de antecedência: o aceite já vale como presença
// confirmada. Sem isso ela entraria direto na janela de liberação automática (15h).
const aceiteConfirmaPresenca = (dia, horario, agora) => {
  const horas = horasAteConsulta(dia, horario, agora);
  return horas > 0 && horas < HORAS_PRESENCA_AUTOMATICA;
};

const registrarAceite = async (reservaId, dia, horario) => {
  if (!aceiteConfirmaPresenca(dia, horario)) return false;
  await reservasModel.marcarPresencaConfirmada(reservaId);
  return true;
};

module.exports = { horasAteConsulta, aceiteConfirmaPresenca, registrarAceite };
