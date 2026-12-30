const usuariosModel = require('../../models/usuariosModel');
const notificacoesPacienteModel = require('../../models/notificacoesPacienteModel');
const contatosModel = require('../../models/contatosModel');
const { emailBloqueioPaciente } = require('../../email');

const FALTAS_PARA_BLOQUEAR = 2;
const MOTIVO = 'Ausência em consultas já confirmadas por você (2ª ocorrência ou mais).';

const avisarBloqueio = async (usuarioId, bloqueadoAte) => {
  notificacoesPacienteModel.criar({
    usuario_id: usuarioId,
    mensagem: `Você foi bloqueado temporariamente para novos agendamentos por ter faltado a consultas que já havia confirmado presença. Você poderá agendar novamente a partir de ${bloqueadoAte}.`,
  }).catch((e) => console.error('[bloqueio notificacao paciente]', e.message));

  const paciente = await contatosModel.buscarPaciente(usuarioId);
  if (!paciente?.email) return;
  emailBloqueioPaciente({
    pacienteEmail: paciente.email,
    pacienteNome: `${paciente.nome} ${paciente.sobrenome}`.trim(),
    motivo: MOTIVO,
    bloqueadoAte,
  }).catch((e) => console.error('[bloqueio email paciente]', e.message));
};

const bloquearSeReincidente = async ({ usuario_id, presenca_confirmada }) => {
  if (Number(presenca_confirmada) !== 1) return;
  const faltas = await usuariosModel.contarAusenciasPosConfirmacao(usuario_id);
  if (faltas < FALTAS_PARA_BLOQUEAR) return;
  const ate = await usuariosModel.bloquearTemporariamente(usuario_id, MOTIVO);
  await avisarBloqueio(usuario_id, new Date(ate).toLocaleDateString('pt-BR'));
};

module.exports = { bloquearSeReincidente };
