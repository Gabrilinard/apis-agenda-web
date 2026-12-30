// Passo 1.2: consulta confirmada em cima da hora não pode ser liberada sozinha.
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
const email = require('../email');
const reservasModel = require('../models/reservasModel');
const { aceiteConfirmaPresenca } = require('../services/presenca');
const { checkLembretesPresenca } = require('../jobs/confirmacaoPresenca');

const app = createApp();
const auth = (id) => `Bearer ${jwt.sign({ id }, config.jwtSecret, { expiresIn: '1h' })}`;
const doisDigitos = (n) => String(n).padStart(2, '0');
const daquiA = (horas, base = new Date()) => {
  const d = new Date(base.getTime() + horas * 3600000);
  return {
    dia: `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`,
    horario: `${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`,
  };
};

let updates;
beforeEach(() => {
  dbRouter.reset();
  jest.clearAllMocks();
  updates = [];
  dbRouter.on(/^UPDATE reservas/, (params, sql) => {
    updates.push(String(sql).replace(/\s+/g, ' ').trim());
    return { affectedRows: 1 };
  });
  dbRouter.on(/^INSERT INTO/, () => ({ insertId: 55, affectedRows: 1 }));
});
const marcouPresenca = () => updates.some((sql) => sql.includes('presenca_confirmada = 1'));

const casos = [[3, true], [14, true], [20, true], [72, false]];

test.each([...casos, [23.9, true], [24, false], [-2, false]])('aceite a %sh da consulta confirma a presença? %s', (horas, esperado) => {
  const agora = new Date(2099, 5, 10, 12, 0);
  const { dia, horario } = daquiA(horas, agora);
  expect(aceiteConfirmaPresenca(dia, horario, agora)).toBe(esperado);
});

describe.each(casos)('consulta em %sh', (horas, automatica) => {
  test('profissional confirma o pedido', async () => {
    const quando = daquiA(horas);
    dbRouter.on(/^SELECT \* FROM reservas WHERE id = \?/, () => [{ id: 10, usuario_id: 1, profissional_id: 2, status: 'pendente', ...quando }]);
    dbRouter.on(/FROM reservas r LEFT JOIN usuario u .* LEFT JOIN usuario p/, () => [{
      id: 10, usuario_id: 1, profissional_id: 2, is_urgente: 1, pac_nome: 'Ana', pac_sobrenome: 'Silva', pac_email: 'ana@teste.com',
      prof_nome: 'Paulo', prof_sobrenome: 'Teste', prof_email: 'p@teste.com', ...quando,
    }]);
    dbRouter.on(/FROM reservas r LEFT JOIN usuario u/, () => []);

    const res = await request(app).patch('/reservas/10').set('Authorization', auth(2)).send({ status: 'confirmado' });

    expect(res.status).toBe(200);
    expect(marcouPresenca()).toBe(automatica);
    expect(email.emailUrgenciaAceita).toHaveBeenCalledWith(expect.objectContaining({ presencaConfirmada: automatica }));
  });

  test('profissional cria a consulta já confirmada', async () => {
    dbRouter.on(/SELECT tipoUsuario FROM usuario/, () => [{ tipoUsuario: 'profissional' }]);
    dbRouter.on(/SELECT bloqueado_ate, motivo_bloqueio FROM usuario/, () => [{ bloqueado_ate: null }]);
    dbRouter.on(/SELECT nome, sobrenome, email, genero FROM usuario/, () => []);

    const res = await request(app).post('/reservas').set('Authorization', auth(2))
      .send({ status: 'confirmado', usuario_id: 1, profissional_id: 2, ...daquiA(horas) });

    expect(res.status).toBe(200);
    expect(marcouPresenca()).toBe(automatica);
  });
});

test('mudar a data zera a presença e os lembretes do horário antigo', async () => {
  await new Promise((resolve) => reservasModel.patchUpdate(10, { dia: '2099-01-01', horario: '10:00' }, resolve));
  await reservasModel.editarReserva(10, { dia: '2099-01-01', horario: '10:00' });

  expect(updates).toHaveLength(2);
  updates.forEach((sql) => {
    expect(sql).toContain('presenca_confirmada = 0');
    [48, 36, 24, 18, 16].forEach((h) => expect(sql).toContain(`lembrete_presenca_${h}h = 0`));
  });
});

test('com vários lembretes vencidos, o paciente recebe só o mais próximo', async () => {
  const enviados = new Set();
  const reserva = { id: 10, usuario_id: 1, dia: '2099-06-10', horario: '09:00', pac_nome: 'Ana', pac_email: 'ana@teste.com', prof_nome: 'Paulo' };
  dbRouter.reset();
  dbRouter.on(/^INSERT INTO/, () => ({ insertId: 1 }));
  dbRouter.on(/^SELECT r\.id/, (_p, sql) => { // consulta em 17h: já venceram 18, 24, 36 e 48
    const horas = Number(String(sql).match(/lembrete_presenca_(\d+)h = 0/)[1]);
    return horas >= 18 && !enviados.has(horas) ? [reserva] : [];
  });
  dbRouter.on(/^UPDATE reservas/, (_p, sql) => {
    [...String(sql).matchAll(/lembrete_presenca_(\d+)h = 1/g)].forEach((m) => enviados.add(Number(m[1])));
    return { affectedRows: 1 };
  });

  await checkLembretesPresenca();

  expect(email.emailConfirmarPresenca).toHaveBeenCalledTimes(1);
  expect(email.emailConfirmarPresenca).toHaveBeenCalledWith(expect.objectContaining({ horasRestantes: 18 }));
  expect([...enviados].sort()).toEqual([18, 24, 36, 48]);
});
