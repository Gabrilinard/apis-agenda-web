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
const PACIENTE = 1;
const PROFISSIONAL = 2;
const PERIODO = { inicio: '2026-03-02', fim: '2026-03-08' };
const com = (requisicao, id) => requisicao.set('Authorization', `Bearer ${jwt.sign({ id }, config.jwtSecret, { expiresIn: '1h' })}`);
const buscar = (id, query = PERIODO) => com(request(app).get('/indicadores'), id).query(query);

let buscados;
let gravados;
beforeEach(() => {
  dbRouter.reset();
  buscados = [];
  gravados = [];
  dbRouter.on(/SELECT tipoUsuario FROM usuario WHERE id/, ([id]) => [{ tipoUsuario: id === PROFISSIONAL ? 'profissional' : 'paciente' }]);
  dbRouter.on(/FROM reserva_eventos e/, (params) => {
    buscados.push(params);
    return [{
      id: 1, reservaId: 10, pacienteId: PACIENTE, tipo: 'falta', de: 'confirmado', para: 'ausente', papel: 'profissional',
      motivo: 'saude', urgente: 0, dia: '2026-03-04', horario: '09:00', em: new Date('2026-03-05T10:00:00'),
    }];
  });
  dbRouter.on(/^SELECT \* FROM reservas WHERE id = \?/, () => [{ id: 10, usuario_id: PACIENTE, profissional_id: PROFISSIONAL, status: 'confirmado' }]);
  dbRouter.on(/^UPDATE reservas SET status/, () => ({ affectedRows: 1 }));
  dbRouter.on(/^INSERT INTO reserva_eventos/, (params) => { gravados.push(params); return { insertId: 1 }; });
});

test('o profissional vê só os próprios números, sem dados de paciente', async () => {
  const { status, body } = await buscar(PROFISSIONAL, { ...PERIODO, profissional_id: 99 });
  expect(status).toBe(200);
  expect(buscados).toEqual([[PROFISSIONAL, '%@sistema.local']]);
  expect(body.total).toMatchObject({ faltas: 1, motivos: { saude: 1 } });
  expect(JSON.stringify(body)).not.toMatch(/paciente|reserva/i);
});

test('paciente e visitante não veem', async () => {
  expect((await buscar(PACIENTE)).status).toBe(403);
  expect((await request(app).get('/indicadores').query(PERIODO)).status).toBe(401);
});

test.each([
  ['sem datas', {}],
  ['dia que não existe', { inicio: '2026-02-30', fim: '2026-03-08' }],
  ['ao contrário', { inicio: '2026-03-08', fim: '2026-03-02' }],
  ['no futuro', { inicio: '2099-01-01', fim: '2099-01-08' }],
  ['mais de um ano', { inicio: '2024-01-01', fim: '2026-01-01' }],
])('recusa período %s', async (_nome, periodo) => {
  expect((await buscar(PROFISSIONAL, periodo)).status).toBe(400);
});

const marcarFalta = (corpo) => com(request(app).put('/reservas/solicitar/10'), PROFISSIONAL).send(corpo);

test('a falta guarda a categoria do motivo no histórico', async () => {
  expect((await marcarFalta({ categoriaFalta: 'transporte', motivoFalta: 'ônibus quebrou' })).status).toBe(200);
  expect(gravados[0]).toEqual(['10', 'falta', 'confirmado', 'ausente', PROFISSIONAL, 'profissional', 'transporte', '10']);
});

test('recusa motivo fora da lista', async () => {
  expect((await marcarFalta({ categoriaFalta: 'inventado' })).status).toBe(400);
  expect(gravados).toEqual([]);
});
