const { TIPO } = require('../../constants/eventosReserva');
const { formatarDataISO } = require('../../utils/data');
const { minutosEntre } = require('./vagas');

const listarUrgencias = (historicos) => historicos.flatMap((eventos) => {
  const pedido = eventos.find(({ tipo, urgente, papel }) => tipo === TIPO.CRIADA && urgente && papel === 'paciente');
  if (!pedido) return [];
  const resposta = eventos.find(({ papel, para }) => papel === 'profissional' && para);
  return [{ dia: formatarDataISO(pedido.em), minutosAteResposta: resposta ? minutosEntre(pedido.em, resposta.em) : null }];
});

module.exports = { listarUrgencias };
