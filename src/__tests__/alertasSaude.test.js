// Passo 3.3: as etiquetas saem das respostas que o paciente enviou a este profissional, nunca do perfil dele.
const request = require('supertest');
const jwt = require('jsonwebtoken');

jest.mock('../db', () => {
  const { createQueryRouter } = require('./helpers/mockDb');
  const router = createQueryRouter();
  return {
    dbPromise: { query: (...args) => router.dbPromiseQuery(...args) },
    pool: { query: (...args) => router.poolQuery(...args) },
    __router: router,
  };
});

const config = require('../config');
const { createApp } = require('../app');
const dbRouter = require('../db').__router;

const app = createApp();
const [ANA, BIA, PAULA] = [1, 2, 10];
const SEM_ALERTAS = { proteses: ['Nenhuma'], anticoagulantes: 'nao', alergias: 'nao', gestacao: 'nao' };
const haDias = (dias) => new Date(Date.now() - dias * 24 * 60 * 60 * 1000).toISOString();

let reservas;
let formularios;
let consultasDeFormulario;

const formulario = (reserva_id, conteudo, dados = {}) => ({
  reserva_id, usuario_id: ANA, conteudo: typeof conteudo === 'string' ? conteudo : JSON.stringify(conteudo), updated_at: haDias(1), ...dados,
});
const listar = async (quem = PAULA, query = '') => (await request(app).get(`/reservas${query}`)
  .set('Authorization', `Bearer ${jwt.sign({ id: quem }, config.jwtSecret, { expiresIn: '1h' })}`)).body;
const alertasCom = async (conteudo, dados) => {
  formularios = [formulario(50, conteudo, dados)];
  return (await listar())[0].alertas_saude;
};

beforeEach(() => {
  dbRouter.reset();
  reservas = [{ id: 50, usuario_id: ANA, profissional_id: PAULA, status: 'confirmado' }];
  formularios = [];
  consultasDeFormulario = [];
  dbRouter.on(/SELECT tipoUsuario FROM usuario/, ([id]) => [{ tipoUsuario: id === PAULA ? 'profissional' : 'paciente' }]);
  dbRouter.on(/SELECT \* FROM reservas/, () => reservas);
  dbRouter.on(/conteudo, updated_at FROM formularios WHERE profissional_id/, (parametros) => {
    consultasDeFormulario.push(parametros);
    return formularios;
  });
});

test('mostra os quatro alertas com o que o paciente escreveu', async () => {
  const alertas = await alertasCom({ saudeGeral: {
    anticoagulantes: 'sim', anticoagulantesDetalhe: 'Varfarina', proteses: ['Válvula no coração', 'Outra'],
    alergias: 'sim', alergiasDetalhe: 'Dipirona', gestacao: 'sim', gestacaoDetalhe: '20',
  } });
  expect(alertas.itens).toEqual([
    { tipo: 'anticoagulante', detalhe: 'Varfarina' }, { tipo: 'protese', detalhe: 'Válvula no coração, Outra' },
    { tipo: 'alergia', detalhe: 'Dipirona' }, { tipo: 'gestacao', detalhe: '20' },
  ]);
  expect(alertas).toMatchObject({ naoInformados: [], deOutraConsulta: false });
});

test('"respondeu que não" é diferente de "não respondeu"', async () => {
  expect(await alertasCom({ saudeGeral: SEM_ALERTAS })).toMatchObject({ itens: [], naoInformados: [] });
  expect(await alertasCom({ saudeGeral: { alergias: 'nao' } })).toMatchObject({ itens: [], naoInformados: ['anticoagulante', 'protese', 'gestacao'] });
  expect(await alertasCom({ motivoBusca: { motivoPrincipal: 'Ansiedade' } })).toBeNull();
});

test.each([
  ['de dentista', { odontologia: { anticoagulantes: 'sim', anticoagulantesDetalhe: 'AAS' } }, { tipo: 'anticoagulante', detalhe: 'AAS' }],
  ['de alergia a anestesia', { odontologia: { alergiaAnestesia: 'sim', alergiaAnestesiaDetalhe: 'lidocaína' } }, { tipo: 'alergia', detalhe: 'anestesia lidocaína' }],
  ['de médico', { medicamentosAlergias: { alergiaMedicamento: 'sim', alergiaMedicamentoDetalhe: 'Penicilina' } }, { tipo: 'alergia', detalhe: 'Penicilina' }],
])('lê também as respostas antigas ou específicas: %s', async (_caso, conteudo, esperado) => {
  expect((await alertasCom(conteudo)).itens).toEqual([esperado]);
});

test('não ter alergia a anestesia não quer dizer que não tem outras', async () => {
  const conteudo = { odontologia: { alergiaAnestesia: 'nao', anticoagulantes: 'nao' } };
  expect((await alertasCom(conteudo)).naoInformados).toEqual(['protese', 'alergia', 'gestacao']);
});

test('gravidez: avisa na dúvida e deixa de valer depois de 300 dias', async () => {
  expect((await alertasCom({ saudeGeral: { gestacao: 'talvez' } })).itens).toEqual([{ tipo: 'gestacao', detalhe: 'talvez, ainda não sabe' }]);
  const antiga = await alertasCom({ saudeGeral: { ...SEM_ALERTAS, gestacao: 'sim' } }, { updated_at: haDias(301) });
  expect(antiga).toMatchObject({ itens: [], naoInformados: ['gestacao'] });
});

test('sem respostas nesta consulta, usa as mais novas que ele já recebeu e avisa', async () => {
  reservas = [{ id: 51, usuario_id: ANA, status: 'pendente', is_urgente: 1 }, { id: 50, usuario_id: ANA, status: 'confirmado' }, { id: 52, usuario_id: BIA, status: 'pendente' }];
  formularios = [
    formulario(40, { saudeGeral: { alergias: 'sim', alergiasDetalhe: 'Látex' } }),
    formulario(50, { saudeGeral: SEM_ALERTAS }, { updated_at: haDias(9) }),
  ];
  const [urgencia, comFormulario, daBia] = await listar();
  expect(urgencia.alertas_saude).toMatchObject({ itens: [{ tipo: 'alergia', detalhe: 'Látex' }], deOutraConsulta: true });
  expect(comFormulario.alertas_saude).toMatchObject({ itens: [], deOutraConsulta: false });
  expect(daBia.alertas_saude).toBeNull();
});

test('só procura formulários deste profissional e de pacientes com consulta em aberto', async () => {
  reservas = [{ id: 50, usuario_id: ANA, status: 'confirmado' }, { id: 51, usuario_id: ANA, status: 'pendente' }, { id: 52, usuario_id: BIA, status: 'cancelado' }];
  const lista = await listar();
  expect(consultasDeFormulario).toEqual([[PAULA, [ANA]]]);
  expect(lista[2]).not.toHaveProperty('alertas_saude');
});

test('a lista do paciente não traz alertas', async () => {
  const [reserva] = await listar(ANA, `?usuario_id=${ANA}`);
  expect(reserva).not.toHaveProperty('alertas_saude');
  expect(consultasDeFormulario).toEqual([]);
});

test('formulário com conteúdo estranho não derruba a agenda', async () => {
  for (const conteudo of ['não é json', 'null', '[]', '{"saudeGeral":"x"}', '{"saudeGeral":{"proteses":"Outra","alergias":["sim"]}}']) {
    expect(await alertasCom(conteudo)).toBeNull();
  }
});
