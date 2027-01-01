const jwt = require('jsonwebtoken');
const config = require('../config');
const contatosModel = require('../models/contatosModel');
const { horasAteConsulta, confirmarPresenca } = require('./presenca');

const HORAS_LIBERACAO_AUTOMATICA = 15;
const MOTIVO = { INVALIDO: 'invalido', EXPIRADO: 'expirado', CONSULTA_MUDOU: 'consulta_mudou' };

// Segredo próprio: quem tem o link confirma esta presença, mas não consegue entrar na conta com ele.
const SEGREDO = `${config.jwtSecret}:presenca`;

const diaSemHora = (dia) => String(dia).split('T')[0];

// O link vale até o horário ser liberado sozinho.
const criarToken = ({ id, dia, horario }) => {
  const segundos = Math.floor((horasAteConsulta(dia, horario) - HORAS_LIBERACAO_AUTOMATICA) * 3600);
  return jwt.sign({ reserva: id, dia: diaSemHora(dia), horario }, SEGREDO, { expiresIn: segundos });
};

const lerToken = (token) => {
  try {
    return { dados: jwt.verify(String(token || ''), SEGREDO) };
  } catch (e) {
    return { motivo: e.name === 'TokenExpiredError' ? MOTIVO.EXPIRADO : MOTIVO.INVALIDO };
  }
};

const mesmaConsulta = (reserva, { dia, horario }) => (
  reserva?.status === 'confirmado' && diaSemHora(reserva.dia) === dia && reserva.horario === horario
);

const confirmarPeloLink = async (token) => {
  const { dados, motivo } = lerToken(token);
  if (motivo) return { motivo };

  const reserva = await contatosModel.buscarReservaComContatos(dados.reserva);
  const confirmou = mesmaConsulta(reserva, dados) && await confirmarPresenca(reserva.id, reserva.usuario_id);
  return confirmou ? { reserva } : { motivo: MOTIVO.CONSULTA_MUDOU };
};

module.exports = { MOTIVO, criarToken, confirmarPeloLink };
