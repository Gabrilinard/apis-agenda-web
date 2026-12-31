// Urgência com sintoma de alerta não vira consulta: a pessoa é orientada a ligar para o 192.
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
jest.mock('../services/armazenamento', () => ({
  ...jest.requireActual('../services/armazenamento'),
  salvarArquivo: jest.fn().mockResolvedValue(null),
}));
jest.mock('../services/reservas/avisosNovaReserva', () => ({ avisarNovaReserva: jest.fn().mockResolvedValue() }));

const config = require('../config');
const { createApp } = require('../app');
const dbRouter = require('../db').__router;
const { salvarArquivo } = require('../services/armazenamento');
const { VERSAO, SINTOMAS } = require('../constants/sintomasAlerta');

const app = createApp();
const PACIENTE = 1;
const PROFISSIONAL = 2;
const token = (id) => `Bearer ${jwt.sign({ id }, config.jwtSecret, { expiresIn: '1h' })}`;

const triagem = (mudancas = {}) => ({
  versao: VERSAO,
  respostas: { ...Object.fromEntries(SINTOMAS.map((sintoma) => [sintoma, false])), ...mudancas },
});

let inseridas;

const pedir = (extra, id = PACIENTE) => request(app)
  .post('/reservas')
  .set('Authorization', token(id))
  .send({ nome: 'Ana', dia: '2099-01-31', horario: '10:00', profissional_id: PROFISSIONAL, is_urgente: true, ...extra });

const triagemGravada = () => inseridas[0].find((valor) => String(valor).includes('"respostas"'));

beforeEach(() => {
  dbRouter.reset();
  salvarArquivo.mockClear();
  inseridas = [];
  dbRouter.on(/SELECT tipoUsuario FROM usuario WHERE id/, ([id]) => [{ tipoUsuario: id === PROFISSIONAL ? 'profissional' : 'paciente' }]);
  dbRouter.on(/SELECT bloqueado_ate, motivo_bloqueio FROM usuario/, () => [{ bloqueado_ate: null, motivo_bloqueio: null }]);
  dbRouter.on(/INSERT INTO reservas/, (valores) => { inseridas.push(valores); return { insertId: 55, affectedRows: 1 }; });
});

test.each(SINTOMAS)('%s bloqueia o envio, mesmo chamando a API direto', async (sintoma) => {
  const res = await pedir({ alertas_triagem: triagem({ [sintoma]: true }) });

  expect(res.status).toBe(422);
  expect(res.body.emergencia).toBe(true);
  expect(res.body.error).toContain('192');
  expect(inseridas).toHaveLength(0);
  expect(salvarArquivo).not.toHaveBeenCalled();
});

test('pensamento de se machucar orienta também o CVV', async () => {
  const res = await pedir({ alertas_triagem: triagem({ risco_de_se_machucar: true }) });
  expect(res.body.error).toContain('188');
});

test('um sintoma marcado bloqueia mesmo com o resto sem resposta', async () => {
  const res = await pedir({ alertas_triagem: { respostas: { falta_de_ar: true } } });
  expect(res.status).toBe(422);
});

test('quem está bloqueado por faltas também recebe a orientação do 192', async () => {
  dbRouter.reset();
  dbRouter.on(/SELECT tipoUsuario FROM usuario WHERE id/, () => [{ tipoUsuario: 'paciente' }]);
  dbRouter.on(/SELECT bloqueado_ate, motivo_bloqueio FROM usuario/, () => [{ bloqueado_ate: '2099-12-31', motivo_bloqueio: 'faltas' }]);
  const res = await pedir({ alertas_triagem: triagem({ dor_no_peito: true }) });
  expect(res.status).toBe(422);
});

test.each([
  ['sem o checklist', undefined],
  ['com JSON quebrado', '{"respostas":'],
  ['com null em texto', 'null'],
  ['com uma pergunta sem resposta', triagem({ sangramento: undefined })],
  ['com resposta que não é sim nem não', triagem({ sangramento: 'talvez' })],
])('urgência %s é recusada', async (_caso, alertas_triagem) => {
  const res = await pedir({ alertas_triagem });
  expect(res.status).toBe(400);
  expect(inseridas).toHaveLength(0);
});

test('sem sintoma de alerta, a urgência é criada e as respostas ficam guardadas', async () => {
  const res = await pedir({ alertas_triagem: { ...triagem({ campo_estranho: 'x' }), versao: 99 } });

  expect(res.status).toBe(200);
  expect(JSON.parse(triagemGravada())).toEqual(triagem());
});

test('envio em formulário com arquivo também é conferido', async () => {
  const enviar = (respostas) => request(app).post('/reservas').set('Authorization', token(PACIENTE))
    .field('is_urgente', 'true').field('profissional_id', PROFISSIONAL).field('dia', '2099-01-31').field('horario', '10:00')
    .field('alertas_triagem', JSON.stringify(respostas));

  expect((await enviar(triagem({ sangramento: true }))).status).toBe(422);
  expect((await enviar(triagem())).status).toBe(200);
  expect(JSON.parse(triagemGravada())).toEqual(triagem());
});

test('consulta comum não passa pelo checklist nem guarda respostas', async () => {
  const res = await pedir({ is_urgente: false, alertas_triagem: triagem() });
  expect(res.status).toBe(200);
  expect(triagemGravada()).toBeUndefined();
});

test('profissional marca urgência na própria agenda sem o checklist', async () => {
  const res = await pedir({ usuario_id: PACIENTE }, PROFISSIONAL);
  expect(res.status).toBe(200);
});
