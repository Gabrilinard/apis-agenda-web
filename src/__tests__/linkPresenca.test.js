// Passo 3.6: o botão do e-mail confirma a presença com um clique, sem login e com validade.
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
const { criarToken } = require('../services/linkPresenca');
const { checkLembretesPresenca } = require('../jobs/confirmacaoPresenca');
const dbRouter = require('../db').__router;

const app = createApp();
const ANA = 1;
const CONSULTA = { id: 50, dia: '2030-06-10', horario: '09:00' };
const HORA = 3600000;
const inicio = new Date(2030, 5, 10, 9).getTime();

let reserva;
let presencas;
const confirmar = (token) => request(app).post('/presenca/confirmar').send({ token });
const noRelogio = (horasAntes) => jest.setSystemTime(inicio - horasAntes * HORA);

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'queueMicrotask'] });
  noRelogio(24);
  dbRouter.reset();
  presencas = [];
  reserva = { ...CONSULTA, usuario_id: ANA, status: 'confirmado', prof_nome: 'Paula', prof_sobrenome: 'Souza', prof_genero: 'feminino' };
  dbRouter.on(/FROM reservas r LEFT JOIN usuario u/, ([id]) => (id === reserva.id ? [reserva] : []));
  dbRouter.on(/^UPDATE reservas SET presenca_confirmada = 1/, (params) => {
    presencas.push(params);
    return { affectedRows: 1, changedRows: presencas.length === 1 ? 1 : 0 };
  });
});
afterEach(() => jest.useRealTimers());

test('confirma sem login, e clicar de novo não dá erro', async () => {
  const token = criarToken(CONSULTA);
  const { status, body } = await confirmar(token);
  expect(status).toBe(200);
  expect(body).toEqual({ dia: CONSULTA.dia, horario: CONSULTA.horario, profissional: 'Dra. Paula Souza' });
  expect((await confirmar(token)).status).toBe(200);
  expect(presencas).toEqual([[50, ANA], [50, ANA]]);
});

test.each([[15.1, 200], [14.9, 410]])('faltando %s horas responde %s, porque às 15h o horário é liberado', async (horas, esperado) => {
  const token = criarToken(CONSULTA);
  noRelogio(horas);
  expect((await confirmar(token)).status).toBe(esperado);
  expect(presencas).toHaveLength(esperado === 200 ? 1 : 0);
});

test.each([
  ['foi remarcada para outro horário', { horario: '15:00' }],
  ['foi remarcada para outro dia', { dia: '2030-06-12' }],
  ['foi cancelada', { status: 'cancelado' }],
  ['já foi liberada', { status: 'liberado' }],
])('não confirma quando a consulta %s', async (_, mudanca) => {
  const token = criarToken(CONSULTA);
  Object.assign(reserva, mudanca);
  const { status, body } = await confirmar(token);
  expect([status, body.motivo]).toEqual([409, 'consulta_mudou']);
  expect(presencas).toHaveLength(0);
});

test('recusa link inventado, alterado ou vazio', async () => {
  const sessao = jwt.sign({ id: ANA, reserva: 50, dia: CONSULTA.dia, horario: CONSULTA.horario }, config.jwtSecret);
  for (const token of ['abc', `${criarToken(CONSULTA)}x`, sessao, undefined, { a: 1 }]) {
    expect((await confirmar(token)).status).toBe(400);
  }
  expect(presencas).toHaveLength(0);
});

test('o link não serve para entrar na conta, e só abrir o endereço não confirma', async () => {
  const token = criarToken(CONSULTA);
  expect((await request(app).get('/reservas').set('Authorization', `Bearer ${token}`)).status).toBe(401);
  expect((await request(app).get(`/presenca/confirmar?token=${token}`)).status).not.toBe(200);
  expect(presencas).toHaveLength(0);
});

test('o lembrete sai por e-mail com um link que confirma a consulta certa', async () => {
  const enviados = [];
  const buscar = jest.spyOn(global, 'fetch').mockImplementation(async (_, { body }) => {
    enviados.push(JSON.parse(body));
    return { ok: true };
  });
  dbRouter.on(/FROM reservas r .* r\.lembrete_presenca_24h = 0/, () => [{ ...reserva, pac_nome: 'Ana', pac_sobrenome: 'Lima', pac_email: 'ana@exemplo.test' }]);
  dbRouter.on(/FROM reservas r .* r\.lembrete_presenca_/, () => []);
  dbRouter.on(/INSERT INTO notificacoes_paciente|UPDATE reservas SET lembrete_presenca/, () => ({ affectedRows: 1 }));

  await checkLembretesPresenca();
  buscar.mockRestore();
  expect(enviados).toHaveLength(1);
  const [, token] = enviados[0].html.match(/\/confirmar-presenca\?token=([^"]+)"/);
  expect((await confirmar(token)).status).toBe(200);
  expect(presencas).toEqual([[50, ANA]]);
});
