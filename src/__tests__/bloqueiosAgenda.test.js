// O profissional fecha a agenda (férias): paciente não marca nesses dias, nem chamando a API direto.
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
jest.mock('../services/reservas/avisosNovaReserva', () => ({ avisarNovaReserva: jest.fn().mockResolvedValue() }));

const config = require('../config');
const { createApp } = require('../app');
const dbRouter = require('../db').__router;
const { VERSAO, SINTOMAS } = require('../constants/sintomasAlerta');
const { formatarDataISO } = require('../utils/data');

const app = createApp();
const PACIENTE = 1;
const PROFISSIONAL = 2;
const FERIAS = { id: 7, profissional_id: PROFISSIONAL, inicio: '2099-01-10', fim: '2099-01-20', motivo: 'Cirurgia' };

let bloqueios;
let gravacoes;

const enviar = (metodo, url, id, corpo) => request(app)[metodo](url)
  .set('Authorization', `Bearer ${jwt.sign({ id }, config.jwtSecret, { expiresIn: '1h' })}`)
  .send(corpo);

const pedir = (dia, id = PACIENTE, extra = {}) => enviar('post', '/reservas', id, {
  nome: 'Ana', horario: '10:00', profissional_id: PROFISSIONAL, dia, ...extra,
});

const gravar = (tipo) => (valores) => { gravacoes.push({ tipo, valores }); return { insertId: 55, affectedRows: 1 }; };

beforeEach(() => {
  dbRouter.reset();
  bloqueios = [FERIAS];
  gravacoes = [];
  dbRouter.on(/SELECT tipoUsuario FROM usuario WHERE id/, ([id]) => [{ tipoUsuario: id === PROFISSIONAL ? 'profissional' : 'paciente' }]);
  dbRouter.on(/SELECT bloqueado_ate, motivo_bloqueio FROM usuario/, () => [{ bloqueado_ate: null, motivo_bloqueio: null }]);
  dbRouter.on(/FROM bloqueios_agenda b WHERE b.profissional_id = \?/, ([dono, fim, inicio]) => (
    bloqueios.filter((b) => b.profissional_id === Number(dono) && b.inicio <= fim && b.fim >= inicio)));
  dbRouter.on(/FROM bloqueios_agenda b WHERE b.profissional_id IN/, ([donos, hoje]) => (
    bloqueios.filter((b) => donos.includes(b.profissional_id) && b.fim >= hoje)));
  dbRouter.on(/INSERT INTO bloqueios_agenda/, gravar('bloqueio'));
  dbRouter.on(/INSERT INTO reservas/, gravar('reserva'));
  dbRouter.on(/UPDATE reservas/, gravar('edicao'));
});

describe('marcar consulta', () => {
  test.each(['2099-01-10', '2099-01-15', '2099-01-20', '2099-01-15T03:00:00.000Z'])('paciente não marca em %s, com a agenda fechada', async (dia) => {
    const res = await pedir(dia);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('A agenda deste profissional está fechada de 10/01/2099 a 20/01/2099. Escolha outro dia.');
    expect(gravacoes).toEqual([]);
  });

  test.each(['2099-01-09', '2099-01-21'])('paciente marca em %s, na véspera ou depois da volta', async (dia) => {
    expect((await pedir(dia)).status).toBe(200);
    expect(gravacoes).toHaveLength(1);
  });

  test.each(['15/01/2099', '2099-1-15', '2099-02-30', '', undefined])('dia em outro formato (%s) não serve para furar o bloqueio', async (dia) => {
    expect((await pedir(dia)).status).toBe(400);
    expect(gravacoes).toEqual([]);
  });

  test('o profissional pode encaixar alguém na própria agenda fechada', async () => {
    expect((await pedir('2099-01-15', PROFISSIONAL, { usuario_id: PACIENTE })).status).toBe(200);
  });

  test('urgência com sintoma grave recebe o 192 antes do aviso de agenda fechada', async () => {
    const urgencia = (marcado) => pedir('2099-01-15', PACIENTE, {
      is_urgente: true,
      alertas_triagem: { versao: VERSAO, respostas: { ...Object.fromEntries(SINTOMAS.map((s) => [s, false])), [SINTOMAS[0]]: marcado } },
    });
    expect((await urgencia(true)).body.error).toContain('192');
    expect((await urgencia(false)).status).toBe(409);
  });
});

describe('trocar o horário', () => {
  const NOVO_HORARIO = { dia: '2099-01-15', horario: '10:00', horarioFinal: '11:00' };

  beforeEach(() => dbRouter.on(/SELECT \* FROM reservas WHERE id/, () => [{
    id: 10, usuario_id: PACIENTE, profissional_id: PROFISSIONAL, status: 'pendente', dia: '2099-02-01', horario: '09:00',
  }]));

  test('paciente não leva a consulta para um dia fechado', async () => {
    expect((await enviar('patch', '/reservas/editar/10', PACIENTE, NOVO_HORARIO)).status).toBe(409);
    expect(gravacoes).toEqual([]);
  });

  test('o profissional pode', async () => {
    expect((await enviar('patch', '/reservas/editar/10', PROFISSIONAL, NOVO_HORARIO)).status).toBe(200);
  });
});

test('paciente não aceita vaga em dia fechado, e o profissional não oferece', async () => {
  dbRouter.on(/FROM notificacoes_vaga/, () => [{ id: 3, usuario_notificado_id: PACIENTE, profissional_id: PROFISSIONAL, dia: '2099-01-15', horario: '10:00' }]);
  expect((await enviar('post', '/vagas/aceitar/3', PACIENTE, { token: 'abc' })).status).toBe(409);

  const oferta = { profissional_id: PROFISSIONAL, dia: '2099-01-15', horario: '10:00', usuario_notificado_id: PACIENTE };
  expect((await enviar('post', '/vagas/notificar', PROFISSIONAL, oferta)).status).toBe(409);
});

describe('fechar a agenda', () => {
  const bloquear = (corpo, id = PROFISSIONAL) => enviar('post', '/bloqueios-agenda', id, corpo);

  test('grava o período para quem está logado, mesmo se a requisição citar outro profissional', async () => {
    const res = await bloquear({ inicio: '2099-03-01', fim: '2099-03-05', motivo: '  Congresso ', profissional_id: 99 });
    expect(res.status).toBe(201);
    expect(gravacoes[0].valores).toEqual([PROFISSIONAL, '2099-03-01', '2099-03-05', 'Congresso']);
  });

  test('aceita um dia só, a partir de hoje', async () => {
    const hoje = formatarDataISO(new Date());
    expect((await bloquear({ inicio: hoje, fim: hoje })).status).toBe(201);
  });

  test.each([
    ['sem datas', {}],
    ['dia que não existe', { inicio: '2099-02-30', fim: '2099-03-05' }],
    ['fim antes do início', { inicio: '2099-03-05', fim: '2099-03-01' }],
    ['início no passado', { inicio: '2020-01-01', fim: '2099-03-01' }],
    ['mais de 1 ano', { inicio: '2099-03-01', fim: '2100-03-05' }],
  ])('recusa período inválido: %s', async (_caso, corpo) => {
    expect((await bloquear(corpo)).status).toBe(400);
    expect(gravacoes).toEqual([]);
  });

  test('recusa período que encosta em outro já fechado', async () => {
    const res = await bloquear({ inicio: '2099-01-20', fim: '2099-01-25' });
    expect(res.status).toBe(409);
    expect(res.body.error).toContain('de 10/01/2099 a 20/01/2099');
  });

  test.each([['get', '/bloqueios-agenda'], ['post', '/bloqueios-agenda'], ['delete', '/bloqueios-agenda/7']])('%s %s: só profissional logado', async (metodo, url) => {
    expect((await enviar(metodo, url, PACIENTE)).status).toBe(403);
    expect((await request(app)[metodo](url)).status).toBe(401);
  });

  test('só remove bloqueio da própria agenda', async () => {
    dbRouter.reset();
    dbRouter.on(/SELECT tipoUsuario FROM usuario WHERE id/, () => [{ tipoUsuario: 'profissional' }]);
    dbRouter.on(/DELETE FROM bloqueios_agenda WHERE id = \? AND profissional_id = \?/, ([, dono]) => ({ affectedRows: dono === PROFISSIONAL ? 1 : 0 }));
    expect((await enviar('delete', '/bloqueios-agenda/7', PROFISSIONAL)).status).toBe(200);
    expect((await enviar('delete', '/bloqueios-agenda/7', 99)).status).toBe(404);
  });

  test('mostra ao profissional o motivo e as consultas que já estavam marcadas', async () => {
    const consulta = { id: 10, nome: 'Ana', dia: '2099-01-12', horario: '09:00', status: 'confirmado' };
    dbRouter.on(/FROM reservas WHERE profissional_id = \? AND LEFT\(dia, 10\) BETWEEN/, () => [consulta]);
    const res = await enviar('get', '/bloqueios-agenda', PROFISSIONAL);
    expect(res.body).toEqual([{ id: 7, inicio: '2099-01-10', fim: '2099-01-20', motivo: 'Cirurgia', consultas: [consulta] }]);
  });
});

test('o paciente vê as datas fechadas no perfil e na lista, nunca o motivo', async () => {
  dbRouter.on(/FROM usuario u LEFT JOIN avaliacoes/, () => [
    { id: PROFISSIONAL, tipoProfissional: 'fisioterapeuta' }, { id: 9, tipoProfissional: 'fisioterapeuta' },
  ]);
  const agendaFechada = [{ inicio: '2099-01-10', fim: '2099-01-20' }];

  expect((await request(app).get('/profissionais/2')).body.agendaFechada).toEqual(agendaFechada);
  const lista = (await request(app).get('/profissionais/fisioterapeuta')).body;
  expect(lista.map((profissional) => profissional.agendaFechada)).toEqual([agendaFechada, []]);
  expect(JSON.stringify(lista)).not.toContain('Cirurgia');
});
