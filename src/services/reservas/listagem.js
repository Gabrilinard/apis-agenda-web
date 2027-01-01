const { promisify } = require('util');
const reservasModel = require('../../models/reservasModel');
const { getFileUrl } = require('../armazenamento');
const { comAlertas } = require('../alertasSaude');
const { comPrioridade } = require('../prioridade');
const { comFormulario } = require('../formularioPreenchido');

const listar = promisify(reservasModel.list);

const idInformado = (valor) => (Number.isFinite(Number(valor)) ? Number(valor) : null);

const definirFiltro = (query, usuarioId, ehProfissional) => {
  const pacientePedido = idInformado(query.usuario_id);
  if (pacientePedido !== null) {
    return pacientePedido === usuarioId
      ? { filtro: { usuario_id: usuarioId } }
      : { erro: 'Você só pode consultar as suas próprias reservas.' };
  }
  if (!ehProfissional) return { filtro: { usuario_id: usuarioId } };

  const profissionalPedido = idInformado(query.profissional_id);
  return profissionalPedido === null || profissionalPedido === usuarioId
    ? { filtro: { profissional_id: usuarioId } }
    : { erro: 'Você só pode consultar a sua própria agenda.' };
};

const listarReservas = async (filtro, usuarioId) => {
  const lista = await comFormulario(await listar(filtro));
  const reservas = filtro.profissional_id ? await comPrioridade(await comAlertas(lista, usuarioId)) : lista;
  return Promise.all(reservas.map(async (reserva) => (
    reserva.arquivo_urgencia ? { ...reserva, arquivo_urgencia: await getFileUrl(reserva.arquivo_urgencia, usuarioId) } : reserva
  )));
};

module.exports = { definirFiltro, listarReservas };
