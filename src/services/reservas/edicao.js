const { promisify } = require('util');
const reservasModel = require('../../models/reservasModel');
const { estaAberta } = require('../../constants/statusReserva');
const { TIPO } = require('../../constants/eventosReserva');
const { mesmoDia } = require('../../utils/data');
const { registrarEvento, registrarMudancaDeStatus } = require('./eventos');

const inserirReserva = promisify(reservasModel.createReserva);

const abrirVagaNoHorarioAntigo = async (reserva, ator) => {
  const { insertId } = await inserirReserva({
    nome: reserva.nome, sobrenome: reserva.sobrenome, telefone: reserva.telefone, email: reserva.email,
    dia: reserva.dia, horario: reserva.horario, horarioFinal: reserva.horarioFinal,
    qntd_pessoa: reserva.qntd_pessoa, usuario_id: reserva.usuario_id, profissional_id: reserva.profissional_id,
    status: 'liberado', is_urgente: reserva.is_urgente, modalidade: reserva.modalidade, valor: reserva.valor,
  });
  await registrarMudancaDeStatus(insertId, null, 'liberado', ator);
};

const editarReserva = async (id, reserva, novosDados, ator) => {
  const mudouHorario = !mesmoDia(reserva.dia, novosDados.dia) || reserva.horario !== novosDados.horario;
  // Só vira vaga o horário que esta consulta ainda ocupava.
  if (estaAberta(reserva.status) && mudouHorario) {
    await abrirVagaNoHorarioAntigo(reserva, ator).catch((e) => console.error('[editar/vaga do horario antigo]', e.message));
  }
  await reservasModel.editarReserva(id, novosDados);
  await registrarEvento({ reservaId: id, tipo: TIPO.REMARCADA, de: reserva.status, para: 'pendente', ator });
};

module.exports = { editarReserva };
