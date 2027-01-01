// Passo 3.4: o profissional escolhe a prioridade da urgência, e cada escolha fica guardada.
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
const [ANA, PAULA, CAIO] = [1, 10, 11];

let reservas;
let historico;

const como = (id, metodo, url) => request(app)[metodo](url)
  .set('Authorization', `Bearer ${jwt.sign({ id }, config.jwtSecret, { expiresIn: '1h' })}`);
const priorizar = (nivel, quem = PAULA) => como(quem, 'put', '/reservas/50/prioridade').send({ nivel });

beforeEach(() => {
  dbRouter.reset();
  historico = [];
  reservas = [{ id: 50, usuario_id: ANA, profissional_id: PAULA, status: 'pendente', is_urgente: 1 }];
  dbRouter.on(/SELECT tipoUsuario FROM usuario/, ([id]) => [{ tipoUsuario: id === ANA ? 'paciente' : 'profissional' }]);
  dbRouter.on(/SELECT \* FROM reservas WHERE id = \?/, ([id]) => reservas.filter((r) => r.id === Number(id)));
  dbRouter.on(/SELECT \* FROM reservas/, () => reservas);
  dbRouter.on(/FROM classificacoes/, ([ids]) => ids
    .map((id) => historico.filter(([reserva]) => reserva === id).at(-1))
    .filter(Boolean)
    .map(([reserva_id, , decisao]) => ({ reserva_id, decisao })));
  dbRouter.on(/INSERT INTO classificacoes/, (linha) => { historico.push(linha); return { insertId: historico.length }; });
});

test('guarda quem escolheu e o que mudou, e repetir o mesmo nível não cria outra linha', async () => {
  expect((await priorizar('leve')).body).toEqual({ prioridade: 'leve' });
  await priorizar('extrema');
  await priorizar('extrema');
  await priorizar(null);
  expect(historico).toEqual([
    [50, null, 'leve', PAULA], [50, 'leve', 'extrema', PAULA], [50, 'extrema', null, PAULA],
  ]);
});

test('a lista do profissional traz a prioridade atual só nas urgências em aberto', async () => {
  await priorizar('importante');
  reservas.push(
    { id: 51, usuario_id: ANA, profissional_id: PAULA, status: 'pendente', is_urgente: 1 },
    { id: 52, usuario_id: ANA, profissional_id: PAULA, status: 'pendente', is_urgente: 0 },
    { id: 53, usuario_id: ANA, profissional_id: PAULA, status: 'cancelado', is_urgente: 1 },
  );
  const { body } = await como(PAULA, 'get', '/reservas');
  expect(body.map(({ prioridade }) => prioridade)).toEqual(['importante', null, undefined, undefined]);
});

test('o paciente não vê nem muda a prioridade', async () => {
  await priorizar('leve');
  expect((await como(ANA, 'get', '/reservas')).body[0]).not.toHaveProperty('prioridade');
  expect((await priorizar('extrema', ANA)).status).toBe(403);
  expect(historico).toHaveLength(1);
});

test('outro profissional e quem não entrou na conta não mudam', async () => {
  expect((await priorizar('leve', CAIO)).status).toBe(403);
  expect((await request(app).put('/reservas/50/prioridade').send({ nivel: 'leve' })).status).toBe(401);
  expect(historico).toEqual([]);
});

test.each([undefined, '', 'gravissima', 1, ['leve']])('recusa o nível %j', async (nivel) => {
  expect((await priorizar(nivel)).status).toBe(400);
  expect(historico).toEqual([]);
});

test.each([
  ['consulta que não é urgência', { is_urgente: 0 }], ['urgência cancelada', { status: 'cancelado' }], ['urgência já atendida', { status: 'atendido' }],
])('recusa %s', async (_caso, dados) => {
  Object.assign(reservas[0], dados);
  expect((await priorizar('leve')).status).toBe(409);
  expect(historico).toEqual([]);
});
