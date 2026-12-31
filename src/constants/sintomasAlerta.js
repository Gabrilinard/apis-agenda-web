// Os textos ficam no cliente (src/utils/sintomasAlerta.js), com os mesmos ids e a mesma versão.
// Mudou a lista ou o sentido de uma pergunta: aumente a versão nos dois lados.
const VERSAO = 1;

const SINTOMAS = [
  'dor_no_peito',
  'falta_de_ar',
  'sangramento',
  'desmaio_convulsao',
  'sinais_de_avc',
  'batida_na_cabeca',
  'dor_de_cabeca_subita',
  'perda_de_visao',
  'alergia_grave',
  'envenenamento',
  'ferimento_grave',
  'gestante_em_risco',
  'risco_de_se_machucar',
];

module.exports = { VERSAO, SINTOMAS };
