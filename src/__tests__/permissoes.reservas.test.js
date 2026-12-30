// Passo 1.1: só quem participa da reserva pode alterá-la, e cada papel só faz o que lhe cabe.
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

const app = createApp();
const PACIENTE = 1;
const PROFISSIONAL = 2;
const ESTRANHO = 9;
const auth = (id) => `Bearer ${jwt.sign({ id }, config.jwtSecret, { expiresIn: '1h' })}`;

let gravacoes;
const comReserva = (extra = {}) => {
  const reserva = {
    id: 10, usuario_id: PACIENTE, profissional_id: PROFISSIONAL, status: 'pendente',
    dia: '2099-01-31', horario: '10:00', presenca_confirmada: 0, ...extra,
  };
  dbRouter.on(/^SELECT \* FROM reservas WHERE id = \?/, () => [reserva]);
  dbRouter.on(/FROM reservas r LEFT JOIN usuario/, () => []);
};
const enviar = (metodo, url, id, corpo) => request(app)[metodo](url).set('Authorization', auth(id)).send(corpo);

beforeEach(() => {
  dbRouter.reset();
  gravacoes = [];
  dbRouter.on(/^(UPDATE|INSERT INTO|DELETE FROM) (reservas|formularios)/, (params, sql) => {
    gravacoes.push({ sql: String(sql).replace(/\s+/g, ' ').trim(), params });
    return { affectedRows: 1, insertId: 55 };
  });
});

const EDICAO = { dia: '2099-02-01', horario: '11:00', horarioFinal: '12:00', qntd_pessoa: 1 };
const rotas = [
  ['patch', '/reservas/10', { status: 'confirmado' }, [PROFISSIONAL]],
  ['patch', '/reservas/negado/10', { motivoNegacao: 'agenda cheia' }, [PROFISSIONAL]],
  ['put', '/reservas/solicitar/10', { motivoFalta: 'não veio' }, [PROFISSIONAL]],
  ['put', '/reservas/marcarAtendido/10', {}, [PROFISSIONAL]],
  ['patch', '/reservas/editar/10', EDICAO, [PACIENTE, PROFISSIONAL]],
];

describe.each(rotas)('%s %s — permissão por papel', (metodo, url, corpo, permitidos) => {
  test.each([['paciente', PACIENTE], ['profissional', PROFISSIONAL], ['estranho', ESTRANHO]])('%s', async (_nome, id) => {
    comReserva();
    const res = await enviar(metodo, url, id, corpo);
    if (permitidos.includes(id)) {
      expect(res.status).toBe(200);
      expect(gravacoes.length).toBeGreaterThan(0);
    } else {
      expect(res.status).toBe(403);
      expect(gravacoes).toHaveLength(0);
    }
  });

  test('reserva inexistente devolve 404', async () => {
    dbRouter.on(/^SELECT \* FROM reservas WHERE id = \?/, () => []);
    const res = await enviar(metodo, url, PROFISSIONAL, corpo);
    expect(res.status).toBe(404);
    expect(gravacoes).toHaveLength(0);
  });
});

describe('PATCH /reservas/:id — paciente responde à proposta de horário', () => {
  test.each(['confirmado', 'negado'])('pode responder "%s", sem trocar a data proposta', async (status) => {
    comReserva({ status: 'aguardando_confirmacao_paciente' });
    const res = await enviar('patch', '/reservas/10', PACIENTE, { status, dia: '2099-12-25', horario: '03:00', is_urgente: true });

    expect(res.status).toBe(200);
    expect(gravacoes[0].sql).toBe('UPDATE reservas SET status = ? WHERE id = ?');
    expect(gravacoes[0].params).toEqual([status, '10']);
  });

  test.each([{ status: 'cancelado' }, { status: 'liberado' }, { dia: '2099-12-25' }, {}])('não pode enviar %j', async (corpo) => {
    comReserva({ status: 'aguardando_confirmacao_paciente' });
    const res = await enviar('patch', '/reservas/10', PACIENTE, corpo);
    expect(res.status).toBe(403);
    expect(gravacoes).toHaveLength(0);
  });
});

test('PATCH /reservas/negado/:id não serve para gravar outro status', async () => {
  comReserva();
  await enviar('patch', '/reservas/negado/10', PROFISSIONAL, { status: 'confirmado', motivoNegacao: 'x' });
  expect(gravacoes[0].params).toEqual(['negado', 'x', '10']);
});

test.each([['put', '/reservas/10'], ['delete', '/reservas']])('%s %s foi removida (nenhuma tela usava)', async (metodo, url) => {
  comReserva();
  const res = await enviar(metodo, url, ESTRANHO, { usuario: PACIENTE, dia: '2099-01-31', horario: '10:00' });
  expect(res.status).toBe(404);
  expect(gravacoes).toHaveLength(0);
});

describe('POST /reservas — dono e status', () => {
  const criar = async (tipoUsuario, id, corpo) => {
    dbRouter.on(/SELECT tipoUsuario FROM usuario WHERE id/, () => [{ tipoUsuario }]);
    dbRouter.on(/SELECT bloqueado_ate, motivo_bloqueio FROM usuario/, () => [{ bloqueado_ate: null }]);
    dbRouter.on(/SELECT nome, sobrenome, email, genero FROM usuario/, () => []);
    const res = await enviar('post', '/reservas', id, { nome: 'Ana', dia: '2099-01-31', horario: '10:00', ...corpo });
    expect(res.status).toBe(200);
    const [, , , , , , , , usuarioId, profissionalId, status] = gravacoes[0].params;
    return { usuarioId, profissionalId, status };
  };

  test('paciente não consegue criar consulta já confirmada nem em nome de outro', async () => {
    expect(await criar('paciente', PACIENTE, { status: 'confirmado', usuario_id: ESTRANHO, profissional_id: PROFISSIONAL }))
      .toEqual({ usuarioId: PACIENTE, profissionalId: PROFISSIONAL, status: 'pendente' });
  });

  test('profissional cria consulta confirmada para um paciente na própria agenda', async () => {
    expect(await criar('profissional', PROFISSIONAL, { status: 'confirmado', usuario_id: PACIENTE, profissional_id: PROFISSIONAL }))
      .toEqual({ usuarioId: PACIENTE, profissionalId: PROFISSIONAL, status: 'confirmado' });
  });

  test('profissional na agenda de outro profissional é tratado como paciente', async () => {
    expect(await criar('profissional', PROFISSIONAL, { status: 'confirmado', usuario_id: PACIENTE, profissional_id: 3 }))
      .toEqual({ usuarioId: PROFISSIONAL, profissionalId: 3, status: 'pendente' });
  });
});

describe('POST /formularios — só nas próprias consultas', () => {
  const reservas = (lista) => dbRouter.on(/SELECT id, usuario_id, profissional_id FROM reservas WHERE id IN/, () => lista);
  const formulario = (id, corpo) => enviar('post', '/formularios', id, { tipoFormulario: 'saude_geral', conteudo: { dor: 'sim' }, ...corpo });
  const minha = { id: 10, usuario_id: PACIENTE, profissional_id: PROFISSIONAL };

  test('o paciente da consulta consegue, e o profissional vem da reserva', async () => {
    reservas([minha]);
    const res = await formulario(PACIENTE, { reservaIds: [10], profissionalId: ESTRANHO });
    expect(res.status).toBe(200);
    expect(gravacoes[0].params[0][0].slice(3, 5)).toEqual([PACIENTE, PROFISSIONAL]);
  });

  test.each([['estranho', ESTRANHO], ['profissional', PROFISSIONAL]])('%s não sobrescreve o formulário do paciente', async (_nome, id) => {
    reservas([minha]);
    const res = await formulario(id, { reservaIds: [10] });
    expect(res.status).toBe(403);
    expect(gravacoes).toHaveLength(0);
  });

  test('uma consulta alheia ou inexistente na lista barra o envio inteiro', async () => {
    reservas([minha]);
    const res = await formulario(PACIENTE, { reservaIds: [10, 11] });
    expect(res.status).toBe(403);
    expect(gravacoes).toHaveLength(0);
  });

  test('ignora caminho de anexo escrito pelo cliente', async () => {
    reservas([minha]);
    await formulario(PACIENTE, { reservaIds: [10], conteudo: { dor: 'sim', anexoExame: 'uploads/exame-de-outro.pdf' } });
    expect(JSON.parse(gravacoes[0].params[0][0][5])).toEqual({ dor: 'sim' });
  });
});
