// Passo 4.1: leitura da base pública do CNES e comparação com o cadastro.
const zlib = require('zlib');

jest.mock('../models/registrosModel', () => ({}));

const { juntarChaves } = require('../services/registro/importacaoCnes');
const { interpretarIndice } = require('../services/registro/zipRemoto');
const { registrosDoVinculo } = require('../services/registro/linhasCnes');
const { lerNumero } = require('../services/registro/numeroConselho');
const { criarChave, meioDoCpf, nomeCurto } = require('../services/registro/chave');

const vinculo = (CO_CBO, NU_REGISTRO, SG_UF_CRM = 'PI') => ({ CO_CBO, NU_REGISTRO, SG_UF_CRM });
const combina = (categoria, digitado, doCnes) => {
  const { conselho, uf, numeros } = lerNumero(categoria, digitado);
  return registrosDoVinculo(doCnes).some((r) => r.conselho === conselho && r.uf === uf && numeros.includes(r.numero));
};

describe('o número digitado combina com as várias escritas do CNES', () => {
  test.each([
    ['medico', 'CRM/PI 4250', vinculo('225125', '4250')],
    ['medico', 'CRM/PI 4250', vinculo('225125', '0004250')],
    ['dentista', 'CRO/PI 1234', vinculo('223208', 'PI-1234')],
    ['nutricionista', 'CRN-3 12345', vinculo('223710', '3-12345')],
    ['fisioterapeuta', 'CREFITO-8/123456-F', vinculo('223605', '123456-F')],
    ['fisioterapeuta', 'CREFITO-8/123456-T', vinculo('223905', '123456 TO')],
    ['fonoaudiologo', 'CRFa/PI 12345', vinculo('223810', '8-12345')],
    ['psicologo', 'CRP 06/12345', vinculo('251510', '06/12345')],
    ['psicologo', 'CRP 06/12345', vinculo('251510', '0612345')],
    ['psicologo', 'CRP 06/12345', vinculo('251510', '12345')],
  ])('%s: %s', (categoria, digitado, doCnes) => expect(combina(categoria, digitado, doCnes)).toBe(true));
});

describe('o que não pode combinar', () => {
  test.each([
    ['mesmo CRM em outro estado', 'medico', 'CRM/PI 4250', vinculo('225125', '4250', 'SP')],
    ['outro número', 'medico', 'CRM/PI 4250', vinculo('225125', '4251')],
    ['outra profissão com o mesmo número', 'psicologo', 'CRP 06/12345', vinculo('223710', '12345')],
    ['fisioterapeuta com registro de terapeuta ocupacional', 'fisioterapeuta', 'CREFITO-8/123456-F', vinculo('223905', '123456')],
    ['profissão que não usa o sistema', 'medico', 'CRM/PI 4250', vinculo('223505', '4250')],
    ['vínculo sem número', 'medico', 'CRM/PI 4250', vinculo('225125', '')],
  ])('%s', (_, categoria, digitado, doCnes) => expect(combina(categoria, digitado, doCnes)).toBe(false));
});

test('compara só o primeiro e o último nome, sem acentos', () => {
  expect(nomeCurto('  PAULA MARIA DE ARAÚJO ')).toBe('paula araujo');
  expect(nomeCurto('Paula')).toBeNull();
});

test('usa os seis números do CPF que o CNES publica', () => {
  expect(meioDoCpf('XXX.456.789-XX')).toBe('456789');
  expect(meioDoCpf('12345678909')).toBe('456789');
  expect(meioDoCpf('XXX...XX')).toBeNull();
});

test('junta o número do registro com o nome e o CPF da mesma pessoa', async () => {
  const tabelas = {
    tbCargaHorariaSus: [
      '"CO_PROFISSIONAL_SUS";"CO_CBO";"NU_REGISTRO";"SG_UF_CRM"',
      '"A1";"225125";"4250";"PI"', '"A1";"225125";"4250";"PI"', '"B2";"411010";"999";"PI"',
    ],
    tbDadosProfissionalSus: [
      '"CO_PROFISSIONAL_SUS";"CO_CPF";"NO_PROFISSIONAL"',
      '"A1";"XXX.456.789-XX";"PAULA MARIA ARAUJO"', '"B2";"XXX.111.222-XX";"OUTRA PESSOA"',
    ],
  };
  const chaves = await juntarChaves(async (tabela, aoLerLinha) => tabelas[tabela].forEach(aoLerLinha));
  expect(chaves).toEqual([criarChave({ conselho: 'CRM', uf: 'PI', numero: '4250', cpfMeio: '456789', nome: 'paula araujo' })]);
});

describe('índice do ZIP', () => {
  const montarZip = (nome, conteudo) => {
    const dados = zlib.deflateRawSync(conteudo);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(nome.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt32LE(conteudo.length, 24);
    central.writeUInt16LE(nome.length, 28);
    const fim = Buffer.alloc(22);
    fim.writeUInt32LE(0x06054b50, 0);
    fim.writeUInt32LE(local.length + nome.length + dados.length, 16);
    return Buffer.concat([local, Buffer.from(nome), dados, central, Buffer.from(nome), fim]);
  };

  test('encontra o arquivo mesmo lendo só o final', () => {
    const zip = montarZip('tabela.csv', 'x'.repeat(500));
    expect(interpretarIndice(zip.subarray(20), zip.length)).toEqual([{ nome: 'tabela.csv', tamanho: 500, inicio: 0 }]);
  });

  test('recusa o que não é ZIP', () => {
    expect(() => interpretarIndice(Buffer.from('página de erro'), 14)).toThrow(/ZIP válido/);
  });
});
