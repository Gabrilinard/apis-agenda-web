// Passo 4.1: o servidor do CNES derruba conexões, e a leitura precisa continuar de onde parou.
const zlib = require('zlib');

const mockQuedas = [];
let mockArquivo;
const mockPedidos = [];

jest.mock('basic-ftp', () => ({
  Client: class {
    async access() {}
    close() {}
    async downloadTo(destino, _caminho, inicio) {
      mockPedidos.push(inicio);
      const ate = mockQuedas.shift() ?? mockArquivo.length;
      for (let i = inicio; i < ate; i += 100) {
        await new Promise((pronto) => { destino.write(mockArquivo.subarray(i, Math.min(i + 100, ate)), pronto); });
      }
      if (ate < mockArquivo.length) throw new Error('ECONNRESET');
    }
  },
}));

const { insistir } = require('../services/registro/ftpPersistente');
const { lerLinhas } = require('../services/registro/zipRemoto');

const LINHAS = Array.from({ length: 300 }, (_, i) => `linha ${i} ${Math.sin(i)} João`);

const arquivoCom = (linhas) => {
  const conteudo = Buffer.from(linhas.join('\r\n'), 'latin1');
  const cabecalho = Buffer.alloc(35);
  cabecalho.writeUInt16LE(5, 26);
  mockArquivo = Buffer.concat([Buffer.alloc(50), cabecalho, zlib.deflateRawSync(conteudo), Buffer.alloc(400)]);
  return { nome: 'tabela.csv', inicio: 50, tamanho: conteudo.length };
};
const ler = async (item) => {
  const lidas = [];
  await lerLinhas('servidor', '/base.zip', item, (linha) => lidas.push(linha));
  return lidas;
};

beforeEach(() => {
  mockQuedas.length = 0;
  mockPedidos.length = 0;
  jest.spyOn(global, 'setTimeout').mockImplementation((acao) => setImmediate(acao));
});
afterEach(() => jest.restoreAllMocks());

test('lê todas as linhas, com acentos', async () => {
  expect(await ler(arquivoCom(LINHAS))).toEqual(LINHAS);
  expect(mockPedidos).toEqual([50]);
});

test('se a conexão cair, continua do mesmo ponto sem repetir linhas', async () => {
  const item = arquivoCom(LINHAS);
  mockQuedas.push(60, 750, 1500);
  expect(await ler(item)).toEqual(LINHAS);
  expect(mockPedidos).toEqual([50, 60, 750, 1500]);
});

test('arquivo menor do que o índice diz é recusado', async () => {
  const item = arquivoCom(LINHAS);
  await expect(ler({ ...item, tamanho: item.tamanho + 1 })).rejects.toThrow(/incompleto/);
});

test('desiste depois de falhas seguidas sem avançar', async () => {
  const acao = jest.fn().mockRejectedValue(new Error('fora do ar'));
  await expect(insistir(acao)).rejects.toThrow('fora do ar');
  expect(acao).toHaveBeenCalledTimes(6);
});
