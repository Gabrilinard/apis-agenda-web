// Passo 1.6: dado pessoal só para quem precisa, arquivo só do tipo certo, e registro de quem abriu.
const fs = require('fs');
const path = require('path');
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
const { uploadsDir } = require('../services/armazenamento');

const app = createApp();
const PACIENTE = 1;
const PROFISSIONAL = 2;
const ESTRANHO = 9;
const auth = (id) => `Bearer ${jwt.sign({ id }, config.jwtSecret, { expiresIn: '1h' })}`;
const buscar = (url, id) => request(app).get(url).set('Authorization', auth(id));

const PDF = Buffer.from('%PDF-1.4 conteudo de teste');
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('x')]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]);

let logs;
let formularioSalvo;
beforeEach(() => {
  dbRouter.reset();
  logs = [];
  formularioSalvo = null;
  dbRouter.on(/^INSERT INTO log_acesso/, ([usuarioId, evento, sucesso, , detalhe]) => {
    logs.push({ usuarioId, evento, sucesso, detalhe });
    return { insertId: 1 };
  });
  dbRouter.on(/^SELECT tipoUsuario FROM usuario/, ([id]) => [{ tipoUsuario: id === PACIENTE ? 'paciente' : 'profissional' }]);
});

describe('dados de outras pessoas', () => {
  test('a lista com todos os pacientes não existe mais', async () => {
    expect((await buscar('/usuarios/logados', PROFISSIONAL)).status).toBe(404);
  });

  test('GET /user/:id só devolve os próprios dados', async () => {
    dbRouter.on(/^SELECT id, nome, .* FROM usuario WHERE id = \?/, () => [{ id: PACIENTE, nome: 'Ana' }]);
    expect((await buscar(`/user/${PACIENTE}`, PACIENTE)).body.nome).toBe('Ana');
    const alheio = await buscar(`/user/${PACIENTE}`, ESTRANHO);
    expect(alheio.status).toBe(403);
    expect(alheio.body.nome).toBeUndefined();
  });
});

describe('busca por CPF', () => {
  const URL = '/usuarios/buscarPorCPF/52998224725';
  const comResultado = (linhas) => dbRouter.on(/FROM usuario WHERE cpf = \?/, () => linhas);

  test('paciente não pode buscar', async () => {
    comResultado([{ id: 5, nome: 'Bia' }]);
    expect((await buscar(URL, PACIENTE)).status).toBe(403);
  });

  test.each([
    ['encontra', [{ id: 5, nome: 'Bia' }], 200, { sucesso: 1, detalhe: 'usuario 5' }],
    ['não encontra', [], 404, { sucesso: 0, detalhe: 'cpf não encontrado' }],
  ])('profissional %s e a busca fica registrada, sem o CPF', async (_nome, linhas, status, log) => {
    comResultado(linhas);
    expect((await buscar(URL, PROFISSIONAL)).status).toBe(status);
    expect(logs).toEqual([{ usuarioId: PROFISSIONAL, evento: 'busca_cpf', ...log }]);
  });

  test('bloqueia a 31ª busca do mesmo profissional, sem afetar os outros', async () => {
    comResultado([]);
    for (let i = 0; i < 30; i++) expect((await buscar(URL, 50)).status).toBe(404);
    expect((await buscar(URL, 50)).status).toBe(429);
    expect((await buscar(URL, 51)).status).toBe(404);
  });
});

describe('envio de arquivo', () => {
  const enviar = (conteudo, nome, id = PACIENTE) => {
    dbRouter.on(/^SELECT id, usuario_id, profissional_id FROM reservas/, () => [{ id: 10, usuario_id: PACIENTE, profissional_id: PROFISSIONAL }]);
    dbRouter.on(/^INSERT INTO formularios/, ([linhas]) => {
      formularioSalvo = JSON.parse(linhas[0][5]);
      return { affectedRows: 1 };
    });
    return request(app).post('/formularios').set('Authorization', auth(id))
      .field('reservaIds', '[10]').field('tipoFormulario', 'medico').field('conteudo', '{"dor":"sim"}')
      .attach('exame_anexo', conteudo, nome);
  };
  const quantos = () => (fs.existsSync(uploadsDir) ? fs.readdirSync(uploadsDir).length : 0);

  test.each([['pdf', PDF], ['png', PNG], ['jpg', JPG]])('aceita %s e grava com a extensão do conteúdo', async (extensao, conteudo) => {
    const res = await enviar(conteudo, `meu exame.${extensao}`);
    expect(res.status).toBe(200);
    expect(formularioSalvo.anexoExame).toMatch(new RegExp(`^/uploads/\\d+-[0-9a-f]{8}-meu_exame\\.${extensao}$`));
    const gravado = path.join(uploadsDir, path.basename(formularioSalvo.anexoExame));
    expect(fs.readFileSync(gravado)).toEqual(conteudo);
    fs.unlinkSync(gravado);
  });

  test.each([
    ['página disfarçada de PDF', Buffer.from('<script>alert(1)</script>'), 'exame.pdf', 400],
    ['arquivo vazio', Buffer.alloc(0), 'exame.png', 400],
    ['PDF com mais de 10 MB', Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024)]), 'exame.pdf', 413],
  ])('recusa %s', async (_nome, conteudo, nome, status) => {
    const antes = quantos();
    const res = await enviar(conteudo, nome);
    expect(res.status).toBe(status);
    expect(res.body.error).toBeTruthy();
    expect(quantos()).toBe(antes);
  });

  test('não grava o arquivo de quem não é o paciente da consulta', async () => {
    const antes = quantos();
    expect((await enviar(PDF, 'exame.pdf', ESTRANHO)).status).toBe(403);
    expect(quantos()).toBe(antes);
  });
});

describe('registro de quem abriu', () => {
  test.each([[PROFISSIONAL, 200, 1], [ESTRANHO, 403, 0]])('formulário aberto por %i', async (id, status, sucesso) => {
    dbRouter.on(/FROM formularios/, () => [{ reserva_id: 10, usuario_id: PACIENTE, profissional_id: PROFISSIONAL, conteudo: '{}' }]);
    expect((await buscar('/formularios/reserva/10', id)).status).toBe(status);
    expect(logs).toEqual([{ usuarioId: id, evento: 'abriu_formulario', sucesso, detalhe: 'reserva 10' }]);
  });

  test('exame: o link leva quem pediu, e a abertura fica registrada', async () => {
    const nome = `teste-abertura-${Date.now()}.pdf`;
    fs.mkdirSync(uploadsDir, { recursive: true });
    fs.writeFileSync(path.join(uploadsDir, nome), PDF);
    dbRouter.on(/FROM formularios/, () => [{
      reserva_id: 10, usuario_id: PACIENTE, profissional_id: PROFISSIONAL, conteudo: JSON.stringify({ anexoExame: `/uploads/${nome}` }),
    }]);
    try {
      const { body } = await buscar('/formularios/reserva/10', PROFISSIONAL);
      logs = [];
      expect((await request(app).get(body.conteudo.anexoExame)).status).toBe(200);
      expect(logs).toEqual([{ usuarioId: PROFISSIONAL, evento: 'abriu_arquivo', sucesso: 1, detalhe: nome }]);
    } finally {
      fs.unlinkSync(path.join(uploadsDir, nome));
    }
  });
});
