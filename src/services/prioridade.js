const classificacoesModel = require('../models/classificacoesModel');
const { estaAberta } = require('../constants/statusReserva');

// Os nomes e as cores ficam no cliente, em utils/prioridade.js.
const NIVEIS = ['leve', 'importante', 'extrema'];

const recusar = (error, status) => ({ recusa: { status, error } });
const aceitaPrioridade = ({ is_urgente: urgente, status }) => Number(urgente) === 1 && estaAberta(status);

const buscarAtuais = async (reservaIds) => {
  const atuais = reservaIds.length ? await classificacoesModel.listarAtuais(reservaIds) : [];
  return new Map(atuais.map(({ reserva_id: id, decisao }) => [id, decisao]));
};

const definirPrioridade = async (reserva, nivel, profissionalId) => {
  if (nivel !== null && !NIVEIS.includes(nivel)) return recusar('Escolha leve, importante ou extrema urgência.', 400);
  if (!aceitaPrioridade(reserva)) return recusar('Só urgências em aberto têm prioridade. Atualize a página.', 409);

  const anterior = (await buscarAtuais([reserva.id])).get(reserva.id) || null;
  if (anterior !== nivel) {
    await classificacoesModel.registrar({ reservaId: reserva.id, anterior, decisao: nivel, profissionalId });
  }
  return { prioridade: nivel };
};

const comPrioridade = async (reservas) => {
  const atuais = await buscarAtuais(reservas.filter(aceitaPrioridade).map(({ id }) => id));
  return reservas.map((reserva) => (
    aceitaPrioridade(reserva) ? { ...reserva, prioridade: atuais.get(reserva.id) || null } : reserva
  ));
};

module.exports = { definirPrioridade, comPrioridade };
