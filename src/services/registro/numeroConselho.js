const { CONSELHOS, FORMATO_LIVRE } = require('../../constants/registroProfissional');

const erroNoNumero = (categoria, numero) => {
  const conselho = CONSELHOS[categoria];
  if (!conselho) return FORMATO_LIVRE.test(numero) ? null : 'Número do conselho inválido.';
  return conselho.formato.test(numero) ? null : `Número do conselho inválido. Formato esperado: ${conselho.exemplo}`;
};

const semZerosAEsquerda = (numero) => numero.replace(/^0+/, '');

// O CNES recebe o número como cada clínica digitou: com ou sem a região na frente.
const lerNumero = (categoria, texto) => {
  const partes = CONSELHOS[categoria]?.partes.exec(String(texto || '').trim())?.groups;
  if (!partes) return null;
  const { sigla, tipo, uf = '', regiao, numero } = partes;
  const escritas = regiao ? [numero, regiao + numero] : [numero];
  return {
    conselho: [sigla, tipo].filter(Boolean).join('-').toUpperCase(),
    uf: uf.toUpperCase(),
    numeros: [...new Set(escritas.map(semZerosAEsquerda))],
  };
};

module.exports = { erroNoNumero, lerNumero, semZerosAEsquerda };
