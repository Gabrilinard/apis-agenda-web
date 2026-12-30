// Passo 1.3: status só sai da lista única, e só pelas mudanças permitidas.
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

jest.mock('../email', () => {
  const actual = jest.requireActual('../email');
  const mocked = {};
  Object.keys(actual).forEach((key) => {
    mocked[key] = jest.fn().mockResolvedValue(undefined);
  });
  return mocked;
});

const config = require('../config');
const { createApp } = require('../app');
const dbRouter = require('../db').__router;
const { STATUS, STATUS_ABERTOS, TRANSICOES, podeMudar } = require('../constants/statusReserva');

const app = createApp();
const PACIENTE = 1;
const PROFISSIONAL = 2;
const enviar = (metodo, url, id, corpo) => request(app)[metodo](url)
  .set('Authorization', `Bearer ${jwt.sign({ id }, config.jwtSecret, { expiresIn: '1h' })}`).send(corpo);

let gravacoes;
const comReserva = (status) => {
  const reserva = {
    id: 10, usuario_id: PACIENTE, profissional_id: PROFISSIONAL, status,
    dia: '2099-01-31', horario: '10:00', presenca_confirmada: 0,
  };
  dbRouter.on(/^SELECT \* FROM reservas WHERE id = \?/, () => [reserva]);
  dbRouter.on(/^SELECT r\.\*, u\.nome AS pac_nome/, () => [reserva]);
  dbRouter.on(/FROM reservas r LEFT JOIN usuario/, () => []);
  dbRouter.on(/^SELECT nome, sobrenome, email, genero FROM usuario/, () => []);
};

beforeEach(() => {
  dbRouter.reset();
  gravacoes = [];
  dbRouter.on(/^(UPDATE|INSERT INTO|DELETE FROM) reservas/, (params, sql) => {
    gravacoes.push({ sql: String(sql).replace(/\s+/g, ' ').trim(), params });
    return { affectedRows: 1, insertId: 55 };
  });
});

const EDICAO = { dia: '2099-02-01', horario: '11:00', horarioFinal: '12:00', qntd_pessoa: 1 };
const acoes = [
  ['cancelar', 'cancelado', 'delete', '/reservas/10', PACIENTE, undefined],
  ['marcar atendido', 'atendido', 'put', '/reservas/marcarAtendido/10', PROFISSIONAL, {}],
  ['marcar falta', 'ausente', 'put', '/reservas/solicitar/10', PROFISSIONAL, {}],
  ['negar', 'negado', 'patch', '/reservas/negado/10', PROFISSIONAL, { motivoNegacao: 'x' }],
  ['editar', 'pendente', 'patch', '/reservas/editar/10', PACIENTE, EDICAO],
  ['liberar', 'liberado', 'post', '/vagas/liberar/10', PACIENTE, {}],
  ['confirmar', 'confirmado', 'patch', '/reservas/10', PROFISSIONAL, { status: 'confirmado' }],
  ['tirar confirmação', 'pendente', 'patch', '/reservas/10', PROFISSIONAL, { status: 'pendente' }],
  ['propor horário', 'aguardando_confirmacao_paciente', 'patch', '/reservas/10', PROFISSIONAL, { ...EDICAO, status: 'aguardando_confirmacao_paciente' }],
];

describe.each(acoes)('%s (vira %s)', (_nome, novo, metodo, url, quem, corpo) => {
  test.each(STATUS)('partindo de %s', async (atual) => {
    comReserva(atual);
    const res = await enviar(metodo, url, quem, corpo);
    if (podeMudar(atual, novo)) {
      expect(res.status).toBe(200);
      expect(gravacoes.length).toBeGreaterThan(0);
    } else {
      expect(res.status).toBe(409);
      expect(gravacoes).toHaveLength(0);
    }
  });
});

test('toda mudança permitida leva a um status da lista', () => {
  Object.values(TRANSICOES).flat().forEach((status) => expect(STATUS).toContain(status));
});

test('cancelado e transferido são finais', () => {
  ['cancelado', 'transferido'].forEach((s) => expect(TRANSICOES[s]).toEqual([]));
});

test('vaga expirada só aceita marcar presença ou falta', () => {
  expect(TRANSICOES.expirado).toEqual(['atendido', 'ausente']);
});

test('atendido é gravado como atendido, não como confirmado', async () => {
  comReserva('confirmado');
  await enviar('put', '/reservas/marcarAtendido/10', PROFISSIONAL, {});
  expect(gravacoes[0].params).toEqual(['atendido', '10']);
});

test('cancelar muda o status e não apaga a linha', async () => {
  comReserva('confirmado');
  await enviar('delete', '/reservas/10', PACIENTE);
  expect(gravacoes).toEqual([{ sql: "UPDATE reservas SET status = 'cancelado' WHERE id = ?", params: ['10'] }]);
});

test.each(['recusado', 'CONFIRMADO', '', null, 1, 'toString'])('PATCH recusa status fora da lista: %j', async (status) => {
  comReserva('pendente');
  const res = await enviar('patch', '/reservas/10', PROFISSIONAL, { status });
  expect(res.status).toBe(400);
  expect(gravacoes).toHaveLength(0);
});

test.each(STATUS)('mudar só a data de uma consulta %s', async (atual) => {
  comReserva(atual);
  const res = await enviar('patch', '/reservas/10', PROFISSIONAL, { dia: '2099-02-01' });
  expect(res.status).toBe(STATUS_ABERTOS.includes(atual) ? 200 : 409);
});

test.each([...STATUS, 'inventado'])('profissional cria consulta com status %s', async (status) => {
  dbRouter.on(/SELECT tipoUsuario FROM usuario WHERE id/, () => [{ tipoUsuario: 'profissional' }]);
  dbRouter.on(/SELECT bloqueado_ate, motivo_bloqueio FROM usuario/, () => [{ bloqueado_ate: null }]);
  dbRouter.on(/^SELECT nome, sobrenome, email, genero FROM usuario/, () => []);
  const res = await enviar('post', '/reservas', PROFISSIONAL, {
    nome: 'Ana', dia: '2099-01-31', horario: '10:00', usuario_id: PACIENTE, profissional_id: PROFISSIONAL, status,
  });
  expect(res.status).toBe(STATUS_ABERTOS.includes(status) ? 200 : 400);
});

test.each([['confirmado', 1], ['negado', 0], ['liberado', 0]])('editar a partir de %s cria %i vaga', async (atual, vagas) => {
  comReserva(atual);
  await enviar('patch', '/reservas/editar/10', PACIENTE, EDICAO);
  expect(gravacoes.filter(({ sql }) => sql.startsWith('INSERT'))).toHaveLength(vagas);
});
