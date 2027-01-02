const registrosModel = require('../../models/registrosModel');
const { listarPasta } = require('./ftpPersistente');
const { listarZip, lerLinhas } = require('./zipRemoto');
const { lerCampos, registrosDoVinculo } = require('./linhasCnes');
const { criarChave, meioDoCpf, nomeCurto } = require('./chave');

const SERVIDOR = 'ftp.datasus.gov.br';
const PASTA = '/cnes';
const NOME_DA_BASE = /^BASE_DE_DADOS_CNES_(\d{6})\.ZIP$/i;
const MINIMO_ESPERADO = 500_000;

const encontrarBaseMaisNova = async () => {
  const arquivos = await listarPasta(SERVIDOR, PASTA);
  const bases = arquivos.filter(({ name }) => NOME_DA_BASE.test(name)).sort((a, b) => a.name.localeCompare(b.name));
  if (!bases.length) throw new Error('Nenhuma base do CNES encontrada.');
  const { name, size } = bases.at(-1);
  return { caminho: `${PASTA}/${name}`, tamanho: size, mes: NOME_DA_BASE.exec(name)[1] };
};

const comColunas = (aoLerRegistro) => {
  let colunas;
  return (linha) => {
    const campos = lerCampos(linha);
    if (!colunas) { colunas = campos; return; }
    aoLerRegistro(Object.fromEntries(colunas.map((coluna, i) => [coluna, campos[i]])));
  };
};

// Duas leituras: a primeira acha os registros de cada pessoa, a segunda descobre o nome e o CPF dela.
const juntarChaves = async (ler) => {
  const registrosPorPessoa = new Map();
  await ler('tbCargaHorariaSus', comColunas((vinculo) => {
    const registros = registrosDoVinculo(vinculo);
    if (!registros.length) return;
    const guardados = registrosPorPessoa.get(vinculo.CO_PROFISSIONAL_SUS) || new Set();
    registros.forEach(({ conselho, uf, numero }) => guardados.add(`${conselho}|${uf}|${numero}`));
    registrosPorPessoa.set(vinculo.CO_PROFISSIONAL_SUS, guardados);
  }));

  const chaves = [];
  await ler('tbDadosProfissionalSus', comColunas((pessoa) => {
    const registros = registrosPorPessoa.get(pessoa.CO_PROFISSIONAL_SUS);
    const nome = registros && nomeCurto(pessoa.NO_PROFISSIONAL);
    const cpfMeio = nome && meioDoCpf(pessoa.CO_CPF);
    if (!cpfMeio) return;
    registros.forEach((registro) => {
      const [conselho, uf, numero] = registro.split('|');
      chaves.push(criarChave({ conselho, uf, numero, cpfMeio, nome }));
    });
  }));
  return chaves;
};

const importarCnes = async (avisar = () => {}) => {
  const base = await encontrarBaseMaisNova();
  avisar(`Lendo a base do CNES de ${base.mes.slice(4)}/${base.mes.slice(0, 4)}...`);
  const itens = await listarZip(SERVIDOR, base.caminho, base.tamanho);
  const ler = (tabela, aoLerLinha) => {
    const item = itens.find(({ nome }) => nome.startsWith(tabela));
    if (!item) throw new Error(`A base do CNES não tem a tabela ${tabela}.`);
    avisar(`Lendo ${item.nome}...`);
    return lerLinhas(SERVIDOR, base.caminho, item, aoLerLinha);
  };

  const chaves = await juntarChaves(ler);
  // Se o Ministério mudar o formato, a base antiga continua valendo em vez de ser trocada por uma vazia.
  if (chaves.length < MINIMO_ESPERADO) throw new Error(`Só ${chaves.length} registros encontrados. O formato do CNES pode ter mudado.`);
  avisar(`Gravando ${chaves.length} registros...`);
  await registrosModel.trocarBaseCnes(chaves);
  return { mes: base.mes, total: chaves.length };
};

module.exports = { importarCnes, juntarChaves };
