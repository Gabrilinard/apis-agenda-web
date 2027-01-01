// As mesmas perguntas de src/utils/perguntas/saudeGeral.js, no cliente.
const TEXTOS = [
  'outraComorbidade', 'cirurgias', 'cirurgiasDetalhe', 'medicamentos', 'medicamentosDetalhe',
  'anticoagulantes', 'anticoagulantesDetalhe', 'alergias', 'alergiasDetalhe',
  'gestacao', 'gestacaoDetalhe', 'fumo', 'alcool', 'acucar',
];
const LISTAS = ['comorbidades', 'proteses', 'historicoFamiliar'];

module.exports = { TEXTOS, LISTAS, TAMANHO_DO_TEXTO: 1000, TAMANHO_DA_OPCAO: 100, OPCOES_POR_LISTA: 30 };
