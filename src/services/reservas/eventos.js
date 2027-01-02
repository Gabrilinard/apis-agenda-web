const reservaEventosModel = require('../../models/reservaEventosModel');
const { TIPO_POR_STATUS } = require('../../constants/eventosReserva');

// Uma falha no histórico não pode desfazer nem travar a ação do usuário.
const registrarEvento = async (evento) => {
  try {
    await reservaEventosModel.criar(evento);
  } catch (e) {
    console.error(`[evento ${evento.tipo} da reserva ${evento.reservaId}]`, e.message);
  }
};

const registrarMudancaDeStatus = (reservaId, de, para, ator, motivo) =>
  registrarEvento({ reservaId, tipo: TIPO_POR_STATUS[para], de, para, ator, motivo });

module.exports = { registrarEvento, registrarMudancaDeStatus };
