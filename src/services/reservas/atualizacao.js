const { promisify } = require('util');
const reservasModel = require('../../models/reservasModel');
const vagasModel = require('../../models/vagasModel');
const contatosModel = require('../../models/contatosModel');
const { statusValido, estaAberta, podeMudar } = require('../../constants/statusReserva');
const { TIPO, TIPO_POR_STATUS, SISTEMA } = require('../../constants/eventosReserva');
const { mesmoDia } = require('../../utils/data');
const { respostaDoPacientePermitida, MENSAGEM_MUDANCA_INVALIDA } = require('../permissoes');
const { registrarAceite } = require('../presenca');
const { registrarEvento, registrarMudancaDeStatus } = require('./eventos');
const { avisarConfirmada, avisarRemarcada, avisarNegada } = require('./avisosMudancaStatus');

const MOTIVO_SUBSTITUICAO = 'Horário preenchido por outro paciente';

const gravarMudanca = promisify(reservasModel.patchUpdate);
const listarConflitantes = promisify(reservasModel.getConflitantes);
const negarConflitantes = promisify(reservasModel.negarConflitantes);

const recusar = (status, error) => ({ recusa: { status, error } });

const validarMudanca = (reserva, papel, corpo) => {
  const { status } = corpo;
  if (papel === 'paciente' && !respostaDoPacientePermitida(reserva, status)) {
    return recusar(403, 'Você só pode aceitar ou recusar um horário proposto pelo profissional.');
  }
  if (status !== undefined && !statusValido(status)) return recusar(400, 'Status inválido.');

  // Sem status novo, só dá para mexer (data, horário) em consulta ainda em aberto.
  const permitida = status === undefined ? estaAberta(reserva.status) : podeMudar(reserva.status, status);
  if (!permitida) return recusar(409, MENSAGEM_MUDANCA_INVALIDA);

  // Para o paciente vale o horário que o profissional propôs, não o que vier na requisição.
  return { mudanca: papel === 'paciente' ? { status } : corpo };
};

const encerrarVagas = async (id, { profissional_id }, { dia, horario }) => {
  const vagas = await reservasModel.listarVagasNoHorario(id, profissional_id, dia, horario);
  for (const vaga of vagas) {
    const transferiu = await reservasModel.setTransferido(vaga.id);
    if (transferiu) await registrarMudancaDeStatus(vaga.id, 'liberado', 'transferido', SISTEMA);
  }
  await vagasModel.expirarOutras(profissional_id, dia, horario, 0);
};

const negarPedidosNoMesmoHorario = async (id, reserva, { dia, horario }) => {
  const conflitantes = await listarConflitantes(id, reserva.profissional_id, dia, horario);
  if (!conflitantes?.length) return;
  negarConflitantes(id, reserva.profissional_id, dia, horario)
    .then(() => Promise.all(conflitantes.map((c) => registrarMudancaDeStatus(c.id, c.status, 'negado', SISTEMA))))
    .catch((e) => console.error('[negar conflitantes]', e.message));
  conflitantes.forEach((paciente) => avisarNegada({ ...reserva, ...paciente }, MOTIVO_SUBSTITUICAO));
};

const aoConfirmar = (id, reserva, detalhes) => {
  avisarConfirmada(reserva, detalhes);
  encerrarVagas(id, reserva, detalhes).catch((e) => console.error('[vaga preenchida]', e.message));
  negarPedidosNoMesmoHorario(id, reserva, detalhes).catch((e) => console.error('[pedidos no mesmo horario]', e.message));
};

const EFEITOS = {
  confirmado: aoConfirmar,
  aguardando_confirmacao_paciente: (_id, reserva, detalhes) => avisarRemarcada(reserva, detalhes),
  negado: (_id, reserva, { motivoNegacao }) => avisarNegada(reserva, motivoNegacao),
};

const aplicarEfeitos = async (id, mudanca, presencaConfirmada) => {
  const efeito = EFEITOS[mudanca.status];
  if (!efeito) return;
  const reserva = await contatosModel.buscarReservaComContatos(id);
  if (!reserva) return;
  efeito(id, reserva, {
    dia: String(mudanca.dia || reserva.dia || '').split('T')[0],
    horario: mudanca.horario || reserva.horario || '',
    motivoNegacao: mudanca.motivoNegacao,
    presencaConfirmada,
  });
};

const tipoDoEvento = (reserva, { status = reserva.status, dia = reserva.dia, horario = reserva.horario }) => {
  if (status !== reserva.status) return TIPO_POR_STATUS[status];
  if (mesmoDia(dia, reserva.dia) && horario === reserva.horario) return null;
  return status === 'aguardando_confirmacao_paciente' ? TIPO_POR_STATUS[status] : TIPO.REMARCADA;
};

const atualizarReserva = async (id, reserva, mudanca, ator) => {
  await gravarMudanca(id, mudanca);

  const tipo = tipoDoEvento(reserva, mudanca);
  if (tipo) await registrarEvento({ reservaId: id, tipo, de: reserva.status, para: mudanca.status || reserva.status, ator });

  const presencaConfirmada = mudanca.status === 'confirmado'
    && await registrarAceite(id, mudanca.dia || reserva.dia, mudanca.horario || reserva.horario)
      .catch((e) => { console.error('[presenca automatica]', e.message); return false; });

  await aplicarEfeitos(id, mudanca, presencaConfirmada).catch((e) => console.error('[mudanca de status]', e.message));
};

module.exports = { validarMudanca, atualizarReserva };
