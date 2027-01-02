// Passo 1.4: toda mudança na reserva deixa um registro em reserva_eventos.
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
const { STATUS } = require('../constants/statusReserva');
const { TIPO_POR_STATUS } = require('../constants/eventosReserva');
const { checkLembretesPresenca, checkAutoLiberacao } = require('../jobs/confirmacaoPresenca');

const app = createApp();
const PACIENTE = 1;
const PROFISSIONAL = 2;
const ID = '10';
const enviar = (metodo, url, id, corpo) => request(app)[metodo](url)
  .set('Authorization', `Bearer ${jwt.sign({ id }, config.jwtSecret, { expiresIn: '1h' })}`).send(corpo);

let eventos;
const comReserva = (status) => {
  const reserva = {
    id: 10, usuario_id: PACIENTE, profissional_id: PROFISSIONAL, status, dia: '2099-01-31', horario: '10:00', presenca_confirmada: 0,
  };
  dbRouter.on(/^SELECT \* FROM reservas WHERE id = \?/, () => [reserva]);
  dbRouter.on(/^SELECT r\.\*/, () => [reserva]);
  dbRouter.on(/r\.id != \?/, () => []);
  dbRouter.on(/^SELECT id FROM reservas/, () => []);
};

beforeEach(() => {
  dbRouter.reset();
  eventos = [];
  dbRouter.on(/^INSERT INTO reserva_eventos/, (params) => {
    eventos.push(params.slice(0, 6));
    return { insertId: 1 };
  });
  dbRouter.on(/^(UPDATE|INSERT INTO)/, () => ({ affectedRows: 1, changedRows: 1, insertId: 55 }));
  dbRouter.on(/^SELECT nome, sobrenome, email/, () => []);
});

const NOVO_HORARIO = { dia: '2099-02-01', horario: '11:00' };
const casos = [
  ['confirmar', 'pendente', 'patch', '/reservas/10', PROFISSIONAL, { status: 'confirmado' }, [[ID, 'confirmada', 'pendente', 'confirmado', PROFISSIONAL, 'profissional']]],
  ['tirar a confirmação', 'confirmado', 'patch', '/reservas/10', PROFISSIONAL, { status: 'pendente' }, [[ID, 'voltou_a_pendente', 'confirmado', 'pendente', PROFISSIONAL, 'profissional']]],
  ['propor horário', 'pendente', 'patch', '/reservas/10', PROFISSIONAL, { ...NOVO_HORARIO, status: 'aguardando_confirmacao_paciente' }, [[ID, 'horario_proposto', 'pendente', 'aguardando_confirmacao_paciente', PROFISSIONAL, 'profissional']]],
  ['propor outro horário', 'aguardando_confirmacao_paciente', 'patch', '/reservas/10', PROFISSIONAL, { ...NOVO_HORARIO, status: 'aguardando_confirmacao_paciente' }, [[ID, 'horario_proposto', 'aguardando_confirmacao_paciente', 'aguardando_confirmacao_paciente', PROFISSIONAL, 'profissional']]],
  ['mudar só a data', 'confirmado', 'patch', '/reservas/10', PROFISSIONAL, NOVO_HORARIO, [[ID, 'remarcada', 'confirmado', 'confirmado', PROFISSIONAL, 'profissional']]],
  ['aceitar a proposta', 'aguardando_confirmacao_paciente', 'patch', '/reservas/10', PACIENTE, { status: 'confirmado' }, [[ID, 'confirmada', 'aguardando_confirmacao_paciente', 'confirmado', PACIENTE, 'paciente']]],
  ['negar', 'pendente', 'patch', '/reservas/negado/10', PROFISSIONAL, {}, [[ID, 'negada', 'pendente', 'negado', PROFISSIONAL, 'profissional']]],
  ['cancelar', 'confirmado', 'delete', '/reservas/10', PACIENTE, undefined, [[ID, 'cancelada', 'confirmado', 'cancelado', PACIENTE, 'paciente']]],
  ['marcar atendido', 'confirmado', 'put', '/reservas/marcarAtendido/10', PROFISSIONAL, {}, [[ID, 'atendida', 'confirmado', 'atendido', PROFISSIONAL, 'profissional']]],
  ['corrigir para falta', 'atendido', 'put', '/reservas/solicitar/10', PROFISSIONAL, {}, [[ID, 'falta', 'atendido', 'ausente', PROFISSIONAL, 'profissional']]],
  ['liberar', 'confirmado', 'post', '/vagas/liberar/10', PACIENTE, {}, [[ID, 'liberada', 'confirmado', 'liberado', PACIENTE, 'paciente']]],
  ['confirmar presença', 'confirmado', 'patch', '/reservas/10/confirmar-presenca', PACIENTE, {}, [[ID, 'presenca', null, null, PACIENTE, 'paciente']]],
  ['trocar o horário', 'confirmado', 'patch', '/reservas/editar/10', PACIENTE, NOVO_HORARIO, [
    [55, 'liberada', null, 'liberado', PACIENTE, 'paciente'],
    [ID, 'remarcada', 'confirmado', 'pendente', PACIENTE, 'paciente'],
  ]],
];

test.each(casos)('%s', async (_nome, status, metodo, url, quem, corpo, esperados) => {
  comReserva(status);
  const res = await enviar(metodo, url, quem, corpo);
  expect(res.status).toBe(200);
  expect(eventos).toEqual(esperados);
});

test.each([
  ['ação recusada', 'cancelado', { status: 'confirmado' }, 409],
  ['confirmar de novo', 'confirmado', { status: 'confirmado' }, 200],
])('%s não gera evento', async (_nome, status, corpo, http) => {
  comReserva(status);
  const res = await enviar('patch', '/reservas/10', PROFISSIONAL, corpo);
  expect(res.status).toBe(http);
  expect(eventos).toEqual([]);
});

test.each([['paciente', PACIENTE, 'pendente'], ['profissional', PROFISSIONAL, 'confirmado']])('%s cria a consulta', async (papel, id, status) => {
  dbRouter.on(/SELECT tipoUsuario FROM usuario/, () => [{ tipoUsuario: papel }]);
  dbRouter.on(/SELECT bloqueado_ate/, () => [{ bloqueado_ate: null }]);
  await enviar('post', '/reservas', id, { nome: 'Ana', ...NOVO_HORARIO, usuario_id: PACIENTE, profissional_id: PROFISSIONAL, status });
  expect(eventos).toEqual([[55, 'criada', null, status, id, papel]]);
});

test('falha ao gravar o histórico não impede a ação', async () => {
  dbRouter.reset();
  dbRouter.on(/^INSERT INTO reserva_eventos/, () => { throw new Error('tabela fora do ar'); });
  dbRouter.on(/^UPDATE reservas/, () => ({ affectedRows: 1 }));
  comReserva('confirmado');
  const res = await enviar('put', '/reservas/marcarAtendido/10', PROFISSIONAL, {});
  expect(res.status).toBe(200);
});

test('jobs registram lembrete e liberação em nome do sistema', async () => {
  dbRouter.on(/^SELECT r\.id/, (_params, sql) => (/lembrete_presenca_16h = 0|presenca_16h = 1\)/.test(sql) ? [{ id: 10, dia: '2099-01-31', horario: '10:00' }] : []));
  await checkLembretesPresenca();
  await checkAutoLiberacao();
  expect(eventos).toEqual([
    [10, 'lembrete', null, null, null, 'sistema'],
    [10, 'liberada', 'confirmado', 'liberado', null, 'sistema'],
  ]);
});

test('todo status tem um tipo de evento', () => {
  expect(Object.keys(TIPO_POR_STATUS).sort()).toEqual([...STATUS].sort());
});
