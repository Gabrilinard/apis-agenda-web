const { createHash } = require('crypto');
const { semAcentos } = require('../../utils/texto');

// Só o primeiro e o último nome: muita gente não escreve os do meio no cadastro.
const nomeCurto = (nomeCompleto) => {
  const nomes = semAcentos(nomeCompleto).split(/\s+/).filter(Boolean);
  return nomes.length < 2 ? null : `${nomes[0]} ${nomes.at(-1)}`;
};

// O CNES publica o CPF como XXX.456.789-XX. Os seis números do meio são o que dá para comparar.
const meioDoCpf = (cpf) => {
  const meio = String(cpf || '').replace(/[.\-\s]/g, '').slice(3, 9);
  return /^\d{6}$/.test(meio) ? meio : null;
};

const criarChave = ({ conselho, uf, numero, cpfMeio, nome }) => (
  createHash('sha256').update([conselho, uf, numero, cpfMeio, nome].join('|')).digest().subarray(0, 16)
);

module.exports = { nomeCurto, meioDoCpf, criarChave };
