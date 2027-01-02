const { semZerosAEsquerda } = require('./numeroConselho');

// Ocupação (CBO) de cada profissão aceita no cadastro. É mais confiável que o código do conselho, que varia entre as clínicas.
const CONSELHO_DA_OCUPACAO = {
  2231: 'CRM', 2251: 'CRM', 2252: 'CRM', 2253: 'CRM',
  2232: 'CRO',
  2236: 'CREFITO-F',
  2237: 'CRN',
  2238: 'CRFA',
  2239: 'CREFITO-T',
  2515: 'CRP',
};
const CONSELHOS_COM_UF = new Set(['CRM', 'CRO']);

const lerCampos = (linha) => linha.split(';').map((campo) => campo.replace(/^"|"$/g, ''));

const numerosPossiveis = (registro) => {
  const comRegiaoNaFrente = /^\d{1,2}[-/ ](\d{3,})/.exec(registro)?.[1];
  const comDigitoNoFim = /^(\d{3,})[-/ ]\d{1,2}$/.exec(registro)?.[1];
  const numeros = [registro.replace(/\D/g, ''), comRegiaoNaFrente, comDigitoNoFim].filter(Boolean).map(semZerosAEsquerda);
  return [...new Set(numeros)].filter((numero) => numero.length >= 2);
};

// Devolve os registros de um vínculo de trabalho: [{ conselho, uf, numero }].
const registrosDoVinculo = ({ CO_CBO: ocupacao, NU_REGISTRO: registro, SG_UF_CRM: uf }) => {
  const conselho = CONSELHO_DA_OCUPACAO[ocupacao?.slice(0, 4)];
  if (!conselho || !registro) return [];
  const comUf = CONSELHOS_COM_UF.has(conselho);
  if (comUf && !/^[A-Z]{2}$/.test(uf || '')) return [];
  return numerosPossiveis(registro.trim()).map((numero) => ({ conselho, uf: comUf ? uf : '', numero }));
};

module.exports = { lerCampos, registrosDoVinculo };
