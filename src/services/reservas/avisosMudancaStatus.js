const notificacoesPacienteModel = require('../../models/notificacoesPacienteModel');
const vagasModel = require('../../models/vagasModel');
const {
  emailConsultaConfirmada, emailConsultaRemarcada, emailConsultaNegada, emailUrgenciaAceita, emailUrgenciaRemarcada,
} = require('../../email');

const AVISO_PRESENCA_AUTOMATICA = ' Como faltam menos de 24h, sua presença já está confirmada. Se não puder ir, libere o horário.';

const logarErro = (contexto) => (e) => console.error(`[${contexto}]`, e.message);
const nomePaciente = (reserva) => `${reserva.pac_nome} ${reserva.pac_sobrenome}`;
const nomeProfissional = (reserva) => `${reserva.prof_nome} ${reserva.prof_sobrenome}`;
const ehUrgente = (reserva) => Number(reserva.is_urgente) === 1;
const formatarDia = (dia) => {
  const [ano, mes, diaNum] = dia.split('-');
  return `${diaNum}/${mes}/${ano}`;
};
const contatos = (reserva) => ({
  pacienteEmail: reserva.pac_email,
  pacienteNome: nomePaciente(reserva),
  profissionalEmail: reserva.prof_email,
  profissionalNome: nomeProfissional(reserva),
  profissionalGenero: reserva.prof_genero,
});

const avisarConfirmada = (reserva, { dia, horario, presencaConfirmada }) => {
  const enviarEmail = ehUrgente(reserva) ? emailUrgenciaAceita : emailConsultaConfirmada;
  enviarEmail({ ...contatos(reserva), dia, horario, presencaConfirmada }).catch(logarErro('confirmado email'));

  notificacoesPacienteModel.criar({
    usuario_id: reserva.usuario_id,
    reserva_id: reserva.id,
    mensagem: `${nomeProfissional(reserva)} confirmou sua consulta para ${formatarDia(dia)} às ${horario}.${presencaConfirmada ? AVISO_PRESENCA_AUTOMATICA : ''}`,
  }).catch(logarErro('confirmado notificacao paciente'));

  if (!reserva.reagendado_em) return;
  vagasModel.criarNotificacaoProfissional({
    profissional_id: reserva.profissional_id,
    reserva_id: reserva.id,
    mensagem: `Consulta reagendada de ${nomePaciente(reserva)} confirmada para ${formatarDia(dia)} às ${horario}. Confira sua agenda.`,
  }).catch(logarErro('confirmado notificacao profissional'));
};

const avisarRemarcada = (reserva, { dia, horario }) => {
  const enviarEmail = ehUrgente(reserva) ? emailUrgenciaRemarcada : emailConsultaRemarcada;
  enviarEmail({ ...contatos(reserva), novoDia: dia, novoHorario: horario }).catch(logarErro('remarcada email'));
};

const avisarNegada = (reserva, motivoNegacao) => {
  const { pacienteEmail, pacienteNome, profissionalNome, profissionalGenero } = contatos(reserva);
  emailConsultaNegada({
    pacienteEmail, pacienteNome, profissionalNome, profissionalGenero, motivoNegacao: motivoNegacao || '',
  }).catch(logarErro('negado email'));
};

module.exports = { avisarConfirmada, avisarRemarcada, avisarNegada };
