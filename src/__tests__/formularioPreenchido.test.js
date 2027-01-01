// Passo 3.6: a lista de consultas diz se o formulário já foi preenchido, para os dois lados.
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
const [ANA, PAULA] = [1, 10];
const listarComo = (id) => request(app).get('/reservas')
  .set('Authorization', `Bearer ${jwt.sign({ id }, config.jwtSecret, { expiresIn: '1h' })}`);

let reservas;
beforeEach(() => {
  dbRouter.reset();
  reservas = [50, 51].map((id) => ({ id, usuario_id: ANA, profissional_id: PAULA, status: 'confirmado' }));
  dbRouter.on(/SELECT tipoUsuario FROM usuario/, ([id]) => [{ tipoUsuario: id === ANA ? 'paciente' : 'profissional' }]);
  dbRouter.on(/SELECT \* FROM reservas/, () => reservas);
  dbRouter.on(/SELECT DISTINCT reserva_id FROM formularios/, ([ids]) => ids.filter((id) => id === 51).map((id) => ({ reserva_id: id })));
});

test.each([['o paciente', ANA], ['o profissional', PAULA]])('%s vê quais consultas têm formulário', async (_, quem) => {
  const { body } = await listarComo(quem);
  expect(body.map((r) => [r.id, r.formulario_preenchido])).toEqual([[50, false], [51, true]]);
});

test('sem consultas, não procura formulários', async () => {
  reservas = [];
  expect((await listarComo(ANA)).body).toEqual([]);
  expect(dbRouter.dbPromiseQuery.mock.calls.some(([sql]) => /FROM formularios/.test(sql))).toBe(false);
});
