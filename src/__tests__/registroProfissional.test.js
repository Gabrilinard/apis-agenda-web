// Passo 4.1: só quem tem o registro verificado atende pacientes.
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
jest.mock('../emails/registro', () => ({
  emailRegistroPendente: jest.fn().mockResolvedValue(), emailRegistroDecidido: jest.fn().mockResolvedValue(),
}));
jest.mock('../middlewares/rateLimit', () => ({
  loginLimiter: (req, res, next) => next(), registerLimiter: (req, res, next) => next(),
  forgotPasswordLimiter: (req, res, next) => next(), buscaCpfLimiter: (req, res, next) => next(),
}));

const config = require('../config');
const { createApp } = require('../app');
const { emailRegistroPendente, emailRegistroDecidido } = require('../emails/registro');
const { criarChave } = require('../services/registro/chave');
const { conferirPendentes } = require('../services/registro/verificacao');
const dbRouter = require('../db').__router;

const app = createApp();
const [ANA, PAULA, CHEFE] = [1, 10, 99];
const CHAVE_DA_PAULA = criarChave({ conselho: 'CREFITO-F', uf: '', numero: '123456', cpfMeio: '456789', nome: 'paula araujo' });

const chamar = (quem, metodo, caminho, corpo) => request(app)[metodo](caminho)
  .set('Authorization', `Bearer ${jwt.sign({ id: quem }, config.jwtSecret, { expiresIn: '1h' })}`).send(corpo);

let paula;
beforeEach(() => {
  jest.clearAllMocks();
  dbRouter.reset();
  paula = {
    id: PAULA, nome: 'Paula', sobrenome: 'Maria Araújo', email: 'paula@exemplo.test', cpf: '12345678909',
    tipoProfissional: 'fisioterapeuta', numeroConselho: 'CREFITO-8/123456-F', situacaoRegistro: 'em_verificacao', motivoRecusa: null,
  };
  const noCnes = (chaves) => chaves.some((chave) => chave.equals(CHAVE_DA_PAULA));
  dbRouter
    .on(/SELECT tipoUsuario FROM usuario/, ([id]) => [{ tipoUsuario: id === PAULA ? 'profissional' : 'paciente' }])
    .on(/SELECT administrador FROM usuario/, ([id]) => [{ administrador: id === CHEFE ? 1 : 0 }])
    .on(/SELECT email FROM usuario WHERE administrador/, () => [{ email: 'chefe@exemplo.test' }])
    .on(/situacaoRegistro.* FROM usuario WHERE id = \?/, ([id]) => (Number(id) === PAULA ? [{ ...paula }] : []))
    .on(/situacaoRegistro = \? ORDER BY/, ([situacao]) => (paula.situacaoRegistro === situacao ? [{ ...paula }] : []))
    .on(/FROM registros_cnes/, ([chaves]) => (noCnes(chaves) ? [{ 1: 1 }] : []))
    .on(/UPDATE usuario SET situacaoRegistro/, ([situacaoRegistro, , , motivoRecusa]) => {
      Object.assign(paula, { situacaoRegistro, motivoRecusa });
      return { affectedRows: 1 };
    })
    .on(/bloqueado_ate/, () => [])
    .on(/SELECT id FROM usuario WHERE numeroConselho/, () => [])
    .on(/UPDATE usuario SET numeroConselho/, ([numero]) => { paula.numeroConselho = numero; return { affectedRows: 1 }; })
    .on(/UPDATE usuario SET nome = \?/, ([nome]) => { paula.nome = nome; return { affectedRows: 1 }; })
    .on(/UPDATE usuario SET tipoProfissional = \?/, ([tipo]) => { paula.tipoProfissional = tipo; return { affectedRows: 1 }; })
    .on(/UPDATE usuario SET descricao = \?/, () => ({ affectedRows: 1 }));
});

describe('cadastro', () => {
  const cadastrar = (dados) => request(app).post('/register').send({
    nome: 'Paula', sobrenome: 'Araújo', email: 'paula@exemplo.test', senha: 'Senha123', cpf: '12345678909', telefone: '1',
    tipoUsuario: 'profissional', tipoProfissional: 'fisioterapeuta', numeroConselho: 'CREFITO-8/123456-F', ufRegiao: 'PI', ...dados,
  });
  beforeEach(() => dbRouter
    .on(/SELECT \* FROM usuario WHERE cpf/, () => [])
    .on(/SELECT id FROM usuario WHERE email/, () => [])
    .on(/INSERT INTO usuario/, () => ({ insertId: PAULA })));

  test('quem está no CNES é liberado na hora, sem e-mail para o administrador', async () => {
    expect((await cadastrar()).status).toBe(200);
    expect(paula.situacaoRegistro).toBe('verificado');
    expect(emailRegistroPendente).not.toHaveBeenCalled();
  });

  test.each([
    ['o CPF é de outra pessoa', { cpf: '52998224725' }],
    ['o nome é de outra pessoa', { nome: 'Carla' }],
    ['o número é outro', { numeroConselho: 'CREFITO-8/654321-F' }],
  ])('fica em verificação quando %s', async (_, diferenca) => {
    Object.assign(paula, diferenca);
    expect((await cadastrar(diferenca)).status).toBe(200);
    expect(paula.situacaoRegistro).toBe('em_verificacao');
    expect(emailRegistroPendente).toHaveBeenCalledWith(['chefe@exemplo.test'], expect.objectContaining({ id: PAULA }));
  });

  test('falha na conferência não impede o cadastro, e a pessoa não é liberada', async () => {
    dbRouter.reset();
    dbRouter
      .on(/SELECT \* FROM usuario WHERE cpf|SELECT id FROM usuario WHERE (email|numeroConselho)/, () => [])
      .on(/INSERT INTO usuario/, () => ({ insertId: PAULA }))
      .on(/situacaoRegistro.* FROM usuario WHERE id = \?/, () => { throw new Error('banco fora do ar'); });
    expect((await cadastrar()).status).toBe(200);
    expect(paula.situacaoRegistro).toBe('em_verificacao');
  });
});

describe('enquanto não é verificado', () => {
  test('o paciente não consegue marcar', async () => {
    const res = await chamar(ANA, 'post', '/reservas', { profissional_id: PAULA, dia: '2099-01-10', horario: '10:00' });
    expect([res.status, res.body.error]).toEqual([403, 'Este profissional ainda não está recebendo consultas.']);
  });

  test('o profissional não marca na própria agenda nem busca paciente por CPF', async () => {
    const marcar = await chamar(PAULA, 'post', '/reservas', { profissional_id: PAULA, dia: '2099-01-10', horario: '10:00' });
    const buscar = await chamar(PAULA, 'get', '/usuarios/buscarPorCPF/52998224725');
    expect([marcar.status, buscar.status]).toEqual([403, 403]);
    expect(buscar.body.error).toMatch(/depois que seu registro/);
  });

  test('as buscas do site pedem só os verificados', async () => {
    const pedidas = [];
    dbRouter.on(/SELECT id FROM usuario WHERE email/, () => []).on(/FROM usuario u/, (_, sql) => { pedidas.push(sql); return []; });
    await request(app).get('/profissionais');
    await request(app).get('/profissionais/medico');
    expect(pedidas).toHaveLength(2);
    pedidas.forEach((sql) => expect(sql).toMatch(/situacaoRegistro = 'verificado'/));
  });
});

describe('depois de verificado', () => {
  beforeEach(() => { paula.situacaoRegistro = 'verificado'; });

  test.each([
    ['o nome', 'perfil', { nome: 'Famosa' }],
    ['a profissão', 'informacoes', { tipoProfissional: 'Cardiologista' }],
  ])('trocar %s tira a verificação', async (_, rota, mudanca) => {
    expect((await chamar(PAULA, 'patch', `/usuarios/${PAULA}/${rota}`, mudanca)).status).toBe(200);
    expect(paula.situacaoRegistro).toBe('em_verificacao');
  });

  test.each([
    ['perfil', { nome: 'PAULA' }],
    ['informacoes', { descricao: 'Nova descrição' }],
  ])('outras mudanças em %s não mexem na verificação', async (rota, mudanca) => {
    await chamar(PAULA, 'patch', `/usuarios/${PAULA}/${rota}`, mudanca);
    expect(paula.situacaoRegistro).toBe('verificado');
  });

  test('o número não pode mais ser trocado', async () => {
    expect((await chamar(PAULA, 'put', '/meu-registro', { numeroConselho: 'CREFITO-8/111111-F' })).status).toBe(409);
  });
});

describe('corrigir o número', () => {
  test('o número certo libera na hora', async () => {
    Object.assign(paula, { numeroConselho: 'CREFITO-8/000000-F', situacaoRegistro: 'recusado', motivoRecusa: 'Número não existe' });
    const { body } = await chamar(PAULA, 'put', '/meu-registro', { numeroConselho: 'CREFITO-8/123456-F' });
    expect(body).toEqual({ situacao: 'verificado', motivo: null, numeroConselho: 'CREFITO-8/123456-F' });
  });

  test('não aceita formato errado, número de outra conta nem pedido de paciente', async () => {
    expect((await chamar(PAULA, 'put', '/meu-registro', { numeroConselho: '123' })).status).toBe(400);
    expect((await chamar(ANA, 'get', '/meu-registro')).status).toBe(403);
    dbRouter.reset();
    dbRouter
      .on(/SELECT tipoUsuario/, () => [{ tipoUsuario: 'profissional' }])
      .on(/situacaoRegistro.* FROM usuario WHERE id/, () => [paula])
      .on(/WHERE numeroConselho/, () => [{ id: 55 }]);
    expect((await chamar(PAULA, 'put', '/meu-registro', { numeroConselho: 'CREFITO-8/222222-F' })).status).toBe(409);
  });
});

describe('conferência do administrador', () => {
  const decidir = (quem, corpo) => chamar(quem, 'put', `/verificacoes-registro/${PAULA}`, corpo);

  test('só administrador vê a lista e decide', async () => {
    for (const quem of [ANA, PAULA]) {
      expect((await chamar(quem, 'get', '/verificacoes-registro')).status).toBe(403);
      expect((await decidir(quem, { aprovado: true })).status).toBe(403);
    }
    const { body } = await chamar(CHEFE, 'get', '/verificacoes-registro');
    expect(body.map((p) => [p.id, p.categoria])).toEqual([[PAULA, 'fisioterapeuta']]);
  });

  test('aprovar libera e avisa o profissional', async () => {
    expect((await decidir(CHEFE, { aprovado: true })).status).toBe(200);
    expect(paula.situacaoRegistro).toBe('verificado');
    expect(emailRegistroDecidido).toHaveBeenCalledWith(expect.objectContaining({ id: PAULA }), expect.objectContaining({ aprovado: true }));
  });

  test('recusar exige motivo, que chega ao profissional', async () => {
    expect((await decidir(CHEFE, { aprovado: false, motivo: ' ' })).status).toBe(400);
    expect(paula.situacaoRegistro).toBe('em_verificacao');
    await decidir(CHEFE, { aprovado: false, motivo: 'Nome diferente no conselho' });
    expect([paula.situacaoRegistro, paula.motivoRecusa]).toEqual(['recusado', 'Nome diferente no conselho']);
  });

  test('ninguém aprova o próprio registro', async () => {
    expect((await chamar(CHEFE, 'put', `/verificacoes-registro/${CHEFE}`, { aprovado: true })).status).toBe(403);
  });
});

test('atualizar o CNES libera quem estava esperando', async () => {
  expect(await conferirPendentes()).toEqual({ liberados: 1, aindaPendentes: 0 });
  expect(paula.situacaoRegistro).toBe('verificado');
});
