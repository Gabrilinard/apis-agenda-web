const { promisify } = require('util');
const reservasModel = require('../../models/reservasModel');
const { estaAberta } = require('../../constants/statusReserva');

const inserirReserva = promisify(reservasModel.createReserva);

const mesmoDia = (a, b) => String(a).split('T')[0] === String(b).split('T')[0];

const abrirVagaNoHorarioAntigo = (reserva) => inserirReserva({
  nome: reserva.nome, sobrenome: reserva.sobrenome, telefone: reserva.telefone, email: reserva.email,
  dia: reserva.dia, horario: reserva.horario, horarioFinal: reserva.horarioFinal,
  qntd_pessoa: reserva.qntd_pessoa, usuario_id: reserva.usuario_id, profissional_id: reserva.profissional_id,
  status: 'liberado', is_urgente: reserva.is_urgente, modalidade: reserva.modalidade, valor: reserva.valor,
});

const editarReserva = async (id, reserva, novosDados) => {
  const mudouHorario = !mesmoDia(reserva.dia, novosDados.dia) || reserva.horario !== novosDados.horario;
  // Só vira vaga o horário que esta consulta ainda ocupava.
  if (estaAberta(reserva.status) && mudouHorario) {
    await abrirVagaNoHorarioAntigo(reserva).catch((e) => console.error('[editar/vaga do horario antigo]', e.message));
  }
  await reservasModel.editarReserva(id, novosDados);
};

module.exports = { editarReserva };
