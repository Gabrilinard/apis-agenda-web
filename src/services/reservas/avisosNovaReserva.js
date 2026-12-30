const contatosModel = require('../../models/contatosModel');
const vagasModel = require('../../models/vagasModel');
const { emailNovaConsulta, emailNovaUrgencia, emailPedidoRecebido } = require('../../email');

const logarErro = (contexto) => (e) => console.error(`[${contexto}]`, e.message);
const nomeCompleto = ({ nome, sobrenome }) => `${nome} ${sobrenome}`;

const avisarProfissional = (reservaId, dados, profissional) => {
  const email = {
    profissionalEmail: profissional.email,
    profissionalNome: nomeCompleto(profissional),
    profissionalGenero: profissional.genero,
    pacienteNome: nomeCompleto(dados),
    pacienteTelefone: dados.telefone || '',
    dia: dados.dia || '',
    horario: dados.horario || '',
  };

  if (!dados.is_urgente) {
    emailNovaConsulta(email).catch(logarErro('nova consulta email'));
    return;
  }

  emailNovaUrgencia({ ...email, descricao: dados.descricao_urgencia || '' }).catch(logarErro('nova urgencia email'));
  vagasModel.criarNotificacaoProfissional({
    profissional_id: dados.profissional_id,
    reserva_id: reservaId,
    mensagem: `⚡ Nova urgência de ${nomeCompleto(dados)}. Acesse o painel de urgências para responder.`,
  }).catch(logarErro('nova urgencia notificacao'));
};

// Usa o e-mail da conta, não o do corpo da requisição, para a rota não servir de envio
// para endereços de terceiros.
const avisarPaciente = async (solicitanteId, dados, profissional) => {
  const paciente = await contatosModel.buscarPaciente(solicitanteId);
  if (!paciente?.email) return;
  await emailPedidoRecebido({
    pacienteEmail: paciente.email,
    pacienteNome: paciente.nome,
    profissionalNome: nomeCompleto(profissional),
    profissionalGenero: profissional.genero,
    dia: dados.dia || '',
    horario: dados.horario || '',
    isUrgente: dados.is_urgente,
  });
};

const avisarNovaReserva = async ({ reservaId, dados, solicitanteId, pedidoDoPaciente }) => {
  if (!dados.profissional_id) return;
  const profissional = await contatosModel.buscarProfissional(dados.profissional_id);
  if (!profissional) return;

  avisarProfissional(reservaId, dados, profissional);
  if (pedidoDoPaciente) {
    avisarPaciente(solicitanteId, dados, profissional).catch(logarErro('pedido recebido email'));
  }
};

module.exports = { avisarNovaReserva };
