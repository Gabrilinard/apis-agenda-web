// Os nomes que aparecem na tela ficam no cliente, em utils/exames.js.
const TIPOS = [
  'hemograma', 'glicemia', 'inr', 'colesterol', 'urina', 'raio_x', 'ultrassom',
  'tomografia_ressonancia', 'eletrocardiograma', 'laudo', 'receita', 'outro',
];
const TAMANHO_DA_DESCRICAO = 80;
const DOCUMENTOS_POR_PACIENTE = 200;
const DIAS_DE_ACESSO_APOS_CONSULTA = 30;

module.exports = { TIPOS, TAMANHO_DA_DESCRICAO, DOCUMENTOS_POR_PACIENTE, DIAS_DE_ACESSO_APOS_CONSULTA };
