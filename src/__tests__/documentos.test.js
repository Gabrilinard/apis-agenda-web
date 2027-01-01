// Passo 3.2: pasta de exames. O profissional só vê o que foi compartilhado, e só enquanto há vínculo.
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
const { formatarDataISO } = require('../utils/data');
const dbRouter = require('../db').__router;

const app = createApp();
const uploadsDir = path.join(__dirname, '../../uploads');
const [ANA, BIA, PAULA, CAIO] = [1, 2, 10, 11];
const PDF = Buffer.from('%PDF-1.4 exame de teste');
const DADOS = { tipo: 'inr', dataExame: '2026-12-10' };

const daquiA = (dias) => {
  const data = new Date();
  data.setDate(data.getDate() + dias);
  return formatarDataISO(data);
};

let documentos;
let reservas;
let compartilhados;
let eventos;

const como = (id, metodo, url) => request(app)[metodo](url)
  .set('Authorization', `Bearer ${jwt.sign({ id }, config.jwtSecret, { expiresIn: '1h' })}`);
const guardar = (dados = {}, arquivo = PDF) => {
  const pedido = como(ANA, 'post', '/documentos');
  Object.entries({ ...DADOS, ...dados }).forEach(([campo, valor]) => pedido.field(campo, valor));
  return arquivo ? pedido.attach('arquivo', arquivo, 'teste_exame.pdf') : pedido;
};
const noDisco = ({ arquivo }) => path.join(uploadsDir, path.basename(arquivo));

beforeEach(() => {
  dbRouter.reset();
  documentos = [
    { id: 1, usuario_id: ANA, tipo: 'inr', arquivo: '/uploads/nao-existe-1.pdf' },
    { id: 2, usuario_id: BIA, tipo: 'laudo', arquivo: '/uploads/nao-existe-2.pdf' },
  ];
  reservas = [{ id: 50, usuario_id: ANA, profissional_id: PAULA, status: 'confirmado', dia: daquiA(3) }];
  compartilhados = [[1, 50]];
  eventos = [];

  dbRouter.on(/SELECT \* FROM reservas WHERE id = \?/, ([id]) => reservas.filter((r) => r.id === Number(id)));
  dbRouter.on(/SELECT id, usuario_id, arquivo FROM documentos_paciente/, ([id]) => documentos.filter((d) => d.id === Number(id)));
  dbRouter.on(/COUNT\(\*\) AS total FROM documentos_paciente WHERE id IN/, ([ids, dono]) => (
    [{ total: documentos.filter((d) => ids.includes(d.id) && d.usuario_id === dono).length }]));
  dbRouter.on(/COUNT\(\*\) AS total FROM documentos_paciente WHERE usuario_id/, ([dono]) => [{ total: documentos.filter((d) => d.usuario_id === dono).length }]);
  dbRouter.on(/FROM documentos_paciente d WHERE d.usuario_id = \?/, ([dono]) => documentos.filter((d) => d.usuario_id === dono).map(({ id, tipo }) => ({ id, tipo })));
  dbRouter.on(/SELECT c.documento_id, c.reserva_id/, ([dono]) => compartilhados.map(([documento, reserva]) => {
    const { status, dia } = reservas.find((r) => r.id === reserva);
    return { documento_id: documento, reserva_id: reserva, status, dia, nome: 'Paula', sobrenome: 'Lima', dono };
  }));
  dbRouter.on(/WHERE c.documento_id = \? AND r.profissional_id = \?/, ([id, profissional]) => reservas
    .filter((r) => r.profissional_id === profissional && compartilhados.some(([d, reserva]) => d === id && reserva === r.id)));
  dbRouter.on(/WHERE c.reserva_id = \?/, ([id]) => compartilhados.filter(([, r]) => r === id).map(([d]) => ({ id: d })));
  dbRouter.on(/INSERT INTO documentos_paciente/, ([dono, tipo, descricao, dataExame, arquivo]) => {
    documentos.push({ id: 99, usuario_id: dono, tipo, descricao, dataExame, arquivo });
    return { insertId: 99 };
  });
  dbRouter.on(/DELETE FROM documentos_paciente/, ([id]) => { documentos = documentos.filter((d) => d.id !== id); return {}; });
  dbRouter.on(/DELETE FROM documentos_compartilhados WHERE reserva_id = \? AND documento_id = \?/, ([r, d]) => {
    compartilhados = compartilhados.filter(([doc, res]) => !(res === r && doc === Number(d)));
    return {};
  });
  dbRouter.on(/DELETE FROM documentos_compartilhados/, ([r, ids = []]) => {
    compartilhados = compartilhados.filter(([d, res]) => res !== r || ids.includes(d));
    return {};
  });
  dbRouter.on(/INSERT IGNORE INTO documentos_compartilhados/, ([linhas]) => { compartilhados.push(...linhas.map(([d, r]) => [d, r])); return {}; });
  dbRouter.on(/INSERT INTO log_acesso/, ([usuarioId, evento, sucesso]) => { eventos.push([usuarioId, evento, sucesso]); return {}; });
});

describe('a pasta do paciente', () => {
  test('guarda o exame e, ao apagar, remove também o arquivo', async () => {
    const res = await guardar();
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: 99, tipo: 'inr', descricao: null, dataExame: '2026-12-10', compartilhadoCom: [] });
    const arquivo = noDisco(documentos.at(-1));
    expect(fs.existsSync(arquivo)).toBe(true);

    expect((await como(ANA, 'delete', '/documentos/99')).status).toBe(200);
    expect(fs.existsSync(arquivo)).toBe(false);
  });

  test.each([
    ['tipo desconhecido', { tipo: 'rg' }],
    ['"outro" sem dizer qual', { tipo: 'outro', descricao: '  ' }],
    ['nome longo demais', { tipo: 'outro', descricao: 'a'.repeat(81) }],
    ['data que não existe', { dataExame: '2026-02-30' }],
    ['data no futuro', { dataExame: daquiA(1) }],
  ])('recusa %s e não grava nada', async (_caso, dados) => {
    expect((await guardar(dados)).status).toBe(400);
    expect(documentos).toHaveLength(2);
  });

  test('recusa sem arquivo ou com arquivo que não é PDF nem imagem', async () => {
    expect((await guardar({}, null)).status).toBe(400);
    expect((await guardar({}, Buffer.from('<html>'))).status).toBe(400);
  });

  test('se o banco falhar, o arquivo não fica perdido na pasta', async () => {
    const antes = fs.readdirSync(uploadsDir);
    dbRouter.reset();
    dbRouter.on(/COUNT\(\*\)/, () => [{ total: 0 }]);
    dbRouter.on(/INSERT INTO documentos_paciente/, () => { throw new Error('banco fora'); });
    expect((await guardar()).status).toBe(500);
    expect(fs.readdirSync(uploadsDir)).toEqual(antes);
  });

  test('mostra só os próprios exames e com quem cada um está', async () => {
    const { body } = await como(ANA, 'get', '/documentos');
    expect(body).toEqual([{ id: 1, tipo: 'inr', compartilhadoCom: [{ reservaId: 50, dia: reservas[0].dia, profissional: 'Paula Lima' }] }]);
    reservas[0].status = 'cancelado';
    expect((await como(ANA, 'get', '/documentos')).body[0].compartilhadoCom).toEqual([]);
  });

  test('ninguém apaga o exame de outra pessoa', async () => {
    expect((await como(BIA, 'delete', '/documentos/1')).status).toBe(404);
    expect((await como(PAULA, 'delete', '/documentos/1')).status).toBe(404);
    expect(documentos).toHaveLength(2);
  });
});

describe('abrir o exame', () => {
  const abrir = (quem) => como(quem, 'get', '/documentos/1/link');

  test('o dono e o profissional da consulta abrem; outras pessoas não', async () => {
    expect((await abrir(ANA)).body.url).toMatch(/^\/uploads\/nao-existe-1\.pdf\?token=/);
    expect((await abrir(PAULA)).status).toBe(200);
    expect((await abrir(CAIO)).status).toBe(404);
    expect((await abrir(BIA)).status).toBe(404);
    expect(eventos).toEqual([[ANA, 'pediu_exame', 1], [PAULA, 'pediu_exame', 1], [CAIO, 'pediu_exame', 0], [BIA, 'pediu_exame', 0]]);
  });

  test('sem compartilhar, nem o profissional da consulta abre', async () => {
    compartilhados = [];
    expect((await abrir(PAULA)).status).toBe(404);
  });

  test.each([
    ['pendente', 3, 200], ['aguardando_confirmacao_paciente', 3, 200], ['atendido', -30, 200],
    ['atendido', -31, 404], ['confirmado', -31, 404],
    ['cancelado', 3, 404], ['negado', 3, 404], ['liberado', 3, 404], ['transferido', 3, 404], ['ausente', -1, 404], ['expirado', -1, 404],
  ])('consulta %s a %s dias de hoje responde %s', async (status, dias, esperado) => {
    Object.assign(reservas[0], { status, dia: daquiA(dias) });
    expect((await abrir(PAULA)).status).toBe(esperado);
    expect((await como(PAULA, 'get', '/reservas/50/documentos')).body).toHaveLength(esperado === 200 ? 1 : 0);
    expect((await abrir(ANA)).status).toBe(200);
  });
});

describe('escolher o que compartilhar', () => {
  const escolher = (quem, documentoIds) => como(quem, 'put', '/reservas/50/documentos').send({ documentoIds });

  test('o paciente troca a lista e pode tirar tudo', async () => {
    documentos.push({ id: 3, usuario_id: ANA, tipo: 'urina', arquivo: 'x' });
    expect((await escolher(ANA, [3])).status).toBe(200);
    expect(compartilhados).toEqual([[3, 50]]);
    expect((await escolher(ANA, [])).status).toBe(200);
    expect(compartilhados).toEqual([]);
  });

  test('para de compartilhar um exame só', async () => {
    expect((await como(PAULA, 'delete', '/reservas/50/documentos/1')).status).toBe(403);
    expect((await como(ANA, 'delete', '/reservas/50/documentos/1')).status).toBe(200);
    expect(compartilhados).toEqual([]);
  });

  test('não compartilha exame de outra pessoa, e a lista antiga continua', async () => {
    expect((await escolher(ANA, [1, 2])).status).toBe(404);
    expect(compartilhados).toEqual([[1, 50]]);
  });

  test.each([[PAULA], [BIA], [CAIO]])('só o paciente da consulta escolhe (pessoa %s)', async (quem) => {
    expect((await escolher(quem, [])).status).toBe(403);
    expect(compartilhados).toEqual([[1, 50]]);
  });

  test.each([undefined, '1', ['1'], [1.5], [{ id: 1 }]])('recusa lista inválida (%j)', async (ids) => {
    expect((await escolher(ANA, ids)).status).toBe(400);
  });

  test('consulta cancelada não aceita exames', async () => {
    reservas[0].status = 'cancelado';
    expect((await escolher(ANA, [1])).status).toBe(409);
  });
});

test.each([
  ['get', '/documentos'], ['post', '/documentos'], ['delete', '/documentos/1'], ['get', '/documentos/1/link'],
  ['get', '/reservas/50/documentos'], ['put', '/reservas/50/documentos'], ['delete', '/reservas/50/documentos/1'],
])('%s %s exige login', async (metodo, url) => {
  expect((await request(app)[metodo](url)).status).toBe(401);
});
