// Passo 3.1: o paciente guarda as respostas de saúde se autorizar, e só ele lê, muda ou apaga.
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
const ANA = 1;
const PAULA = 2;
const RESPOSTAS = { comorbidades: ['Diabetes'], medicamentos: 'sim', medicamentosDetalhe: 'Metformina', fumo: 'Nunca fumei' };

let perfis;
let eventos;

const enviar = (metodo, id, corpo) => request(app)[metodo]('/perfil-saude')
  .set('Authorization', `Bearer ${jwt.sign({ id }, config.jwtSecret, { expiresIn: '1h' })}`)
  .send(corpo);
const guardar = (corpo, id = ANA) => enviar('put', id, { respostas: RESPOSTAS, consentimento: true, ...corpo });

beforeEach(() => {
  dbRouter.reset();
  perfis = {};
  eventos = [];
  dbRouter.on(/SELECT respostas, atualizado_em FROM perfil_saude WHERE usuario_id = \?/, ([id]) => (perfis[id] ? [perfis[id]] : []));
  dbRouter.on(/INSERT INTO perfil_saude/, ([id, respostas]) => {
    perfis[id] = { respostas, atualizado_em: '2027-01-02T10:00:00.000Z' };
    return { affectedRows: 1 };
  });
  dbRouter.on(/DELETE FROM perfil_saude WHERE usuario_id = \?/, ([id]) => {
    const existia = id in perfis;
    delete perfis[id];
    return { affectedRows: existia ? 1 : 0 };
  });
  dbRouter.on(/INSERT INTO log_acesso/, ([usuarioId, evento, , , detalhe]) => {
    eventos.push({ usuarioId, evento, detalhe });
    return { insertId: 1 };
  });
});

test('guarda, devolve e apaga o perfil, e registra quem mexeu sem copiar as respostas', async () => {
  expect((await enviar('get', ANA)).body).toBeNull();
  const salvo = { respostas: RESPOSTAS, atualizadoEm: '2027-01-02T10:00:00.000Z' };
  expect((await guardar()).body).toEqual(salvo);
  expect((await enviar('get', ANA)).body).toEqual(salvo);

  expect((await enviar('delete', ANA)).status).toBe(200);
  expect((await enviar('get', ANA)).body).toBeNull();
  expect(eventos).toEqual([
    { usuarioId: ANA, evento: 'salvou_perfil_saude', detalhe: null },
    { usuarioId: ANA, evento: 'apagou_perfil_saude', detalhe: null },
  ]);
});

test('ninguém lê, muda ou apaga o perfil de outra pessoa', async () => {
  await guardar();
  expect((await enviar('get', PAULA)).body).toBeNull();
  await guardar({ respostas: { fumo: 'Parei de fumar' }, usuario_id: ANA, usuarioId: ANA }, PAULA);
  await enviar('delete', PAULA);
  expect((await enviar('get', ANA)).body.respostas).toEqual(RESPOSTAS);
});

test.each(['get', 'put', 'delete'])('%s sem login é recusado', async (metodo) => {
  expect((await request(app)[metodo]('/perfil-saude')).status).toBe(401);
});

test.each([undefined, false, 'true', 1])('sem autorização clara (%s), não guarda nada', async (consentimento) => {
  const res = await guardar({ consentimento });
  expect(res.status).toBe(400);
  expect(res.body.error).toContain('autorizar');
  expect(perfis).toEqual({});
});

test.each([
  ['vazias', {}],
  ['em lista', ['Diabetes']],
  ['de pergunta que não existe', { ...RESPOSTAS, cpf: '00000000000' }],
  ['com nome de propriedade interna', JSON.parse('{"constructor": "x"}')],
  ['com texto no lugar da lista', { comorbidades: 'Diabetes' }],
  ['com objeto no lugar do texto', { fumo: { valor: 'x' } }],
  ['com opção que não é texto', { comorbidades: [{ a: 1 }] }],
  ['com texto longo demais', { alergiasDetalhe: 'a'.repeat(1001) }],
  ['com opções demais', { proteses: Array(31).fill('Outra') }],
])('recusa respostas %s', async (_caso, respostas) => {
  expect((await guardar({ respostas })).status).toBe(400);
  expect(perfis).toEqual({});
});
