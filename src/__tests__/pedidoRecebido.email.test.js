// O paciente recebe um e-mail ao pedir uma consulta. O envio real (fetch para o Resend) é simulado.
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
const { SINTOMAS } = require('../constants/sintomasAlerta');

const app = createApp();
const tokenPara = (id) => jwt.sign({ id }, config.jwtSecret, { expiresIn: '1h' });
const nodeEnvOriginal = process.env.NODE_ENV;
const fetchOriginal = global.fetch;

const enviados = () => global.fetch.mock.calls.map(([, opcoes]) => JSON.parse(opcoes.body));
const pedidosRecebidos = () => enviados().filter((e) => e.subject.startsWith('Recebemos seu pedido'));

const prepararBanco = (tipoUsuario) => {
  dbRouter.on(/SELECT tipoUsuario FROM usuario WHERE id/, () => [{ tipoUsuario }]);
  dbRouter.on(/SELECT bloqueado_ate, motivo_bloqueio FROM usuario/, () => [{ bloqueado_ate: null, motivo_bloqueio: null }]);
  dbRouter.on(/INSERT INTO reservas/, () => ({ insertId: 55, affectedRows: 1 }));
  dbRouter.on(/INSERT INTO notificacoes_profissional/, () => ({ insertId: 1, affectedRows: 1 }));
  dbRouter.on(/SELECT nome, sobrenome, email, genero FROM usuario WHERE id/, () => [
    { nome: 'Paulo', sobrenome: 'Teste', email: 'prof@teste.com', genero: 'masculino' },
  ]);
  dbRouter.on(/SELECT nome, sobrenome, email FROM usuario WHERE id/, () => [{ nome: 'Ana', email: 'ana@teste.com' }]);
};

const pedir = (id, extra = {}) => request(app)
  .post('/reservas')
  .set('Authorization', `Bearer ${tokenPara(id)}`)
  .send({ nome: 'Ana', sobrenome: 'Silva', email: 'outra-pessoa@teste.com', dia: '2099-01-31', horario: '10:00', profissional_id: 2, ...extra });

const esperarEnvios = async (quantidade) => {
  for (let i = 0; i < 50 && global.fetch.mock.calls.length < quantidade; i++) {
    await new Promise((r) => setTimeout(r, 10));
  }
  await new Promise((r) => setTimeout(r, 30)); // folga para um envio a mais, se houver
};

beforeEach(() => {
  dbRouter.reset();
  process.env.NODE_ENV = 'production'; // fora de produção todo e-mail vai para DEV_EMAIL
  global.fetch = jest.fn().mockResolvedValue({ ok: true });
});

afterEach(() => {
  process.env.NODE_ENV = nodeEnvOriginal;
  global.fetch = fetchOriginal;
});

describe('POST /reservas — e-mail de pedido recebido', () => {
  test('vai para o e-mail da conta do paciente, não para o informado na requisição', async () => {
    prepararBanco('paciente');
    const res = await pedir(1);
    await esperarEnvios(2);

    expect(res.status).toBe(200);
    expect(pedidosRecebidos()).toHaveLength(1);
    const [email] = pedidosRecebidos();
    expect(email.to).toEqual(['ana@teste.com']);
    expect(email.html).toContain('31/01/2099');
    expect(email.html).toContain('ainda não está confirmado');
    expect(email.html).not.toContain('192');
  });

  test('em urgência, orienta a ligar para o 192', async () => {
    prepararBanco('paciente');
    const respostas = Object.fromEntries(SINTOMAS.map((sintoma) => [sintoma, false]));
    await pedir(1, { is_urgente: true, descricao_urgencia: 'dor de dente', alertas_triagem: { respostas } });
    await esperarEnvios(2);

    expect(pedidosRecebidos()).toHaveLength(1);
    expect(pedidosRecebidos()[0].subject).toContain('urgência');
    expect(pedidosRecebidos()[0].html).toContain('192');
  });

  test('não é enviado quando o profissional cria a consulta', async () => {
    prepararBanco('profissional');
    const res = await pedir(2, { usuario_id: 1 });
    await esperarEnvios(1);

    expect(res.status).toBe(200);
    expect(enviados()).toHaveLength(1); // só o aviso ao profissional
    expect(pedidosRecebidos()).toHaveLength(0);
  });

  test('falha no envio não impede o pedido', async () => {
    prepararBanco('paciente');
    global.fetch = jest.fn().mockResolvedValue({ ok: false, text: async () => 'erro simulado' });
    const res = await pedir(1);
    await esperarEnvios(2);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });
});
