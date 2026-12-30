const TIPO_POR_STATUS = {
  pendente: 'voltou_a_pendente',
  aguardando_confirmacao_paciente: 'horario_proposto',
  confirmado: 'confirmada',
  atendido: 'atendida',
  ausente: 'falta',
  cancelado: 'cancelada',
  liberado: 'liberada',
  transferido: 'reaproveitada',
  negado: 'negada',
  expirado: 'expirada',
};

const TIPO = {
  CRIADA: 'criada',
  REMARCADA: 'remarcada',
  VAGA_ACEITA: 'vaga_aceita',
  LEMBRETE: 'lembrete',
  PRESENCA: 'presenca',
};

// Quem age quando a mudança vem de um job ou é consequência automática de outra ação.
const SISTEMA = { id: null, papel: 'sistema' };

module.exports = { TIPO, TIPO_POR_STATUS, SISTEMA };
