// Lista única de status da reserva e das mudanças permitidas. Nenhuma rota grava status fora daqui.
const TRANSICOES = {
  // Em aberto: o horário está em uso ou em negociação.
  pendente: ['pendente', 'aguardando_confirmacao_paciente', 'confirmado', 'negado', 'cancelado', 'liberado', 'atendido', 'ausente'],
  aguardando_confirmacao_paciente: ['pendente', 'aguardando_confirmacao_paciente', 'confirmado', 'negado', 'cancelado', 'liberado', 'atendido', 'ausente'],
  confirmado: ['pendente', 'aguardando_confirmacao_paciente', 'confirmado', 'negado', 'cancelado', 'liberado', 'atendido', 'ausente'],

  // O profissional pode corrigir um engano no histórico.
  atendido: ['ausente'],
  ausente: ['atendido'],

  // Quem liberou pode escolher outro horário, desistir ou acabar comparecendo assim mesmo.
  liberado: ['transferido', 'expirado', 'pendente', 'cancelado', 'atendido', 'ausente'],

  // O profissional pode voltar atrás e o paciente pode pedir outro horário.
  negado: ['pendente', 'aguardando_confirmacao_paciente', 'confirmado'],

  // Ninguém ocupou a vaga, mas quem liberou pode ter comparecido assim mesmo.
  expirado: ['atendido', 'ausente'],

  // Finais.
  cancelado: [],
  transferido: [],
};

const STATUS = Object.keys(TRANSICOES);
const STATUS_ABERTOS = ['pendente', 'aguardando_confirmacao_paciente', 'confirmado'];

const statusValido = (status) => STATUS.includes(status);
const estaAberta = (status) => STATUS_ABERTOS.includes(status);
const podeMudar = (de, para) => statusValido(de) && TRANSICOES[de].includes(para);

module.exports = { STATUS, STATUS_ABERTOS, TRANSICOES, statusValido, estaAberta, podeMudar };
