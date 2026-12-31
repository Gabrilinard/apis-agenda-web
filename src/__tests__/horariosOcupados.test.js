// Horário já confirmado para um paciente não aparece livre nem pode ser pedido por outro.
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
const DIA = '2099-01-15';
const OCUPADO = 'Este horário já está ocupado por outra consulta. Escolha outro horário.';

let confirmadas;
let consulta;
let gravacoes;

const enviar = (metodo, url, id, corpo) => request(app)[metodo](url)
  .set('Authorization', `Bearer ${jwt.sign({ id }, config.jwtSecret, { expiresIn: '1h' })}`)
  .send(corpo);

const pedir = (corpo = {}, id = PACIENTE) => enviar('post', '/reservas', id, {
  nome: 'Ana', profissional_id: PROFISSIONAL, dia: DIA, horario: '10:00', ...corpo,
});

const remarcar = (corpo = {}, id = PACIENTE) => enviar('patch', '/reservas/editar/10', id, {
  dia: DIA, horario: '10:00', horarioFinal: '11:00', ...corpo,
});

beforeEach(() => {
  dbRouter.reset();
  gravacoes = [];
  confirmadas = [{ id: 7, dia: DIA, horario: '10:00' }];
  consulta = { id: 10, usuario_id: PACIENTE, profissional_id: PROFISSIONAL, status: 'pendente', dia: '2099-02-01', horario: '09:00' };
  const gravar = () => { gravacoes.push(1); return { insertId: 55, affectedRows: 1 }; };
  dbRouter.on(/SELECT tipoUsuario FROM usuario WHERE id/, ([id]) => [{ tipoUsuario: id === PROFISSIONAL ? 'profissional' : 'paciente' }]);
  dbRouter.on(/SELECT bloqueado_ate, motivo_bloqueio FROM usuario/, () => [{ bloqueado_ate: null, motivo_bloqueio: null }]);
  dbRouter.on(/FROM reservas WHERE profissional_id = \? AND LEFT\(dia, 10\) BETWEEN .* status = 'confirmado'/, ([dono, inicio, fim]) => (
    Number(dono) === PROFISSIONAL ? confirmadas.filter(({ dia }) => dia >= inicio && dia <= fim) : []));
  dbRouter.on(/SELECT \* FROM reservas WHERE id/, () => [consulta]);
  dbRouter.on(/INSERT INTO reservas/, gravar);
  dbRouter.on(/UPDATE reservas/, gravar);
});

describe('pedir uma consulta', () => {
  test.each(['10:00', '10:00:00', ' 10:00'])('paciente não pede "%s", que já é de outro', async (horario) => {
    const res = await pedir({ horario });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe(OCUPADO);
    expect(gravacoes).toEqual([]);
  });

  test('"9:00" e "09:00" são o mesmo horário', async () => {
    confirmadas = [{ id: 7, dia: DIA, horario: '09:00' }];
    expect((await pedir({ horario: '9:00' })).status).toBe(409);
  });

  test.each([
    ['outro horário do mesmo dia', { horario: '11:00' }],
    ['mesmo horário de outro dia', { dia: '2099-01-16' }],
    ['mesmo horário com outro profissional', { profissional_id: 3 }],
  ])('paciente pede %s', async (_caso, corpo) => {
    expect((await pedir(corpo)).status).toBe(200);
  });

  test('o profissional decide sobre a própria agenda', async () => {
    expect((await pedir({ usuario_id: PACIENTE }, PROFISSIONAL)).status).toBe(200);
  });

  test('urgência não é barrada: quem marca o horário é o profissional', async () => {
    const respostas = Object.fromEntries(SINTOMAS.map((sintoma) => [sintoma, false]));
    const res = await pedir({ is_urgente: true, alertas_triagem: { versao: VERSAO, respostas } });
    expect(res.status).toBe(200);
  });
});

describe('trocar o horário', () => {
  test('paciente não leva a consulta para um horário ocupado', async () => {
    const res = await remarcar();
    expect(res.status).toBe(409);
    expect(res.body.error).toBe(OCUPADO);
    expect(gravacoes).toEqual([]);
  });

  test('a própria consulta não conta como ocupada', async () => {
    consulta = { ...consulta, id: 7, status: 'confirmado', dia: DIA, horario: '10:00' };
    expect((await remarcar()).status).toBe(200);
  });

  test('o profissional pode', async () => {
    expect((await remarcar({}, PROFISSIONAL)).status).toBe(200);
  });
});

test('o perfil mostra só dia e hora, de hoje em diante, sem dizer de quem é a consulta', async () => {
  const hoje = formatarDataISO(new Date());
  confirmadas = [
    { id: 5, dia: '2020-01-01', horario: '08:00' },
    { id: 6, dia: hoje, horario: '9:00' },
    { id: 7, dia: DIA, horario: '10:00' },
  ];
  dbRouter.on(/FROM usuario u LEFT JOIN avaliacoes/, () => [{ id: PROFISSIONAL, nome: 'Paula' }]);
  const { body } = await request(app).get(`/profissionais/${PROFISSIONAL}`);
  expect(body.horariosOcupados).toEqual([{ dia: hoje, horario: '09:00' }, { dia: DIA, horario: '10:00' }]);
});
