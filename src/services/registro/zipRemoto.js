const { once } = require('events');
const zlib = require('zlib');
const { baixar } = require('./ftpPersistente');

const ASSINATURA_DO_FIM = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
const ITEM_DO_INDICE = 0x02014b50;
const TAMANHO_DO_FINAL = 200_000;
const CABECALHO_LOCAL = 30;

const interpretarIndice = (final, tamanhoDoZip) => {
  const fim = final.lastIndexOf(ASSINATURA_DO_FIM);
  if (fim < 0) throw new Error('O arquivo do CNES não é um ZIP válido.');
  const itens = [];
  let posicao = final.readUInt32LE(fim + 16) - (tamanhoDoZip - final.length);
  while (posicao >= 0 && final.readUInt32LE(posicao) === ITEM_DO_INDICE) {
    const [nome, extra, comentario] = [28, 30, 32].map((campo) => final.readUInt16LE(posicao + campo));
    itens.push({
      nome: final.toString('latin1', posicao + 46, posicao + 46 + nome),
      tamanho: final.readUInt32LE(posicao + 24),
      inicio: final.readUInt32LE(posicao + 42),
    });
    posicao += 46 + nome + extra + comentario;
  }
  return itens;
};

// Lê só o índice, que fica no fim do ZIP, para baixar depois apenas os arquivos necessários.
const listarZip = async (servidor, caminho, tamanho) => {
  const pedacos = [];
  await baixar(servidor, caminho, Math.max(0, tamanho - TAMANHO_DO_FINAL), (pedaco) => { pedacos.push(pedaco); });
  return interpretarIndice(Buffer.concat(pedacos), tamanho);
};

// Antes do conteúdo há um cabeçalho de tamanho variável. Devolve null enquanto ele não chegou inteiro.
const criarPuladorDeCabecalho = () => {
  let inicio = Buffer.alloc(0);
  let pulou = false;
  return (pedaco) => {
    if (pulou) return pedaco;
    inicio = Buffer.concat([inicio, pedaco]);
    if (inicio.length < CABECALHO_LOCAL) return null;
    const dados = CABECALHO_LOCAL + inicio.readUInt16LE(26) + inicio.readUInt16LE(28);
    if (inicio.length < dados) return null;
    pulou = true;
    return inicio.subarray(dados);
  };
};

const separarLinhas = (aoLerLinha) => {
  let resto = '';
  return {
    receber(texto) {
      const linhas = (resto + texto).split('\n');
      resto = linhas.pop();
      linhas.forEach((linha) => aoLerLinha(linha.trimEnd()));
    },
    terminar() { if (resto) aoLerLinha(resto.trimEnd()); },
  };
};

// Entrega o arquivo linha por linha, sem guardar nada em disco.
const lerLinhas = async (servidor, caminho, item, aoLerLinha) => {
  const linhas = separarLinhas(aoLerLinha);
  const pularCabecalho = criarPuladorDeCabecalho();
  const descompactar = zlib.createInflateRaw().setEncoding('latin1');
  let descompactados = 0;
  descompactar.on('data', (texto) => { descompactados += texto.length; linhas.receber(texto); });
  const acabou = once(descompactar, 'end');
  acabou.catch(() => {});

  await baixar(servidor, caminho, item.inicio, async (pedaco) => {
    const dados = pularCabecalho(pedaco);
    if (dados && !descompactar.write(dados)) await Promise.race([once(descompactar, 'drain'), acabou]);
    return descompactados < item.tamanho;
  });
  descompactar.end();
  await acabou;
  linhas.terminar();
  if (descompactados !== item.tamanho) throw new Error(`O arquivo ${item.nome} veio incompleto.`);
};

module.exports = { interpretarIndice, listarZip, lerLinhas };
