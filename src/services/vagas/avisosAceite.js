const vagasModel = require('../../models/vagasModel');
const notificacoesPacienteModel = require('../../models/notificacoesPacienteModel');
const contatosModel = require('../../models/contatosModel');
const { emailConfirmacaoVaga } = require('../../email');

const logarErro = (contexto) => (e) => console.error(`[aceitar] ${contexto} error:`, e.message);

const avisarVagaAceita = async (notif, reservaId) => {
  const paciente = await contatosModel.buscarPaciente(notif.usuario_notificado_id);
  const profissional = await contatosModel.buscarProfissional(notif.profissional_id);
  if (!paciente || !profissional) return;

  const pacienteNome = `${paciente.nome} ${paciente.sobrenome}`;
  const profissionalNome = `${profissional.nome} ${profissional.sobrenome}`;
  const [ano, mes, dia] = String(notif.dia).split('T')[0].split('-');
  const quando = `${dia}/${mes}/${ano} às ${notif.horario}`;

  emailConfirmacaoVaga({
    pacienteEmail: paciente.email,
    pacienteNome,
    profissionalEmail: profissional.email,
    profissionalNome,
    profissionalGenero: profissional.genero,
    dia: notif.dia,
    horario: notif.horario,
  }).catch(logarErro('email'));

  vagasModel.criarNotificacaoProfissional({
    profissional_id: notif.profissional_id,
    reserva_id: reservaId,
    mensagem: `${pacienteNome} aceitou o horário liberado de ${quando}. Confira sua agenda.`,
  }).catch(logarErro('notificacao profissional'));

  notificacoesPacienteModel.criar({
    usuario_id: notif.usuario_notificado_id,
    reserva_id: reservaId,
    mensagem: `Sua consulta com ${profissionalNome} foi confirmada para ${quando}.`,
  }).catch(logarErro('notificacao paciente'));
};

module.exports = { avisarVagaAceita };
