const { dbPromise } = require('../db');

const CAMPOS = "d.id, d.tipo, d.descricao, DATE_FORMAT(d.data_exame, '%Y-%m-%d') AS dataExame";

const listar = async (usuarioId) => {
  const [documentos] = await dbPromise.query(
    `SELECT ${CAMPOS} FROM documentos_paciente d WHERE d.usuario_id = ? ORDER BY d.data_exame DESC, d.id DESC`,
    [usuarioId],
  );
  return documentos;
};

const listarDaReserva = async (reservaId) => {
  const [documentos] = await dbPromise.query(
    `SELECT ${CAMPOS}
     FROM documentos_compartilhados c
     JOIN documentos_paciente d ON d.id = c.documento_id
     WHERE c.reserva_id = ?
     ORDER BY d.data_exame DESC, d.id DESC`,
    [reservaId],
  );
  return documentos;
};

const listarCompartilhamentos = async (usuarioId) => {
  const [compartilhamentos] = await dbPromise.query(
    `SELECT c.documento_id, c.reserva_id, r.status, LEFT(r.dia, 10) AS dia, p.nome, p.sobrenome
     FROM documentos_compartilhados c
     JOIN documentos_paciente d ON d.id = c.documento_id
     JOIN reservas r ON r.id = c.reserva_id
     JOIN usuario p ON p.id = r.profissional_id
     WHERE d.usuario_id = ?
     ORDER BY r.dia DESC`,
    [usuarioId],
  );
  return compartilhamentos;
};

const reservasComAcesso = async (documentoId, profissionalId) => {
  const [reservas] = await dbPromise.query(
    `SELECT r.status, LEFT(r.dia, 10) AS dia
     FROM documentos_compartilhados c
     JOIN reservas r ON r.id = c.reserva_id
     WHERE c.documento_id = ? AND r.profissional_id = ?`,
    [documentoId, profissionalId],
  );
  return reservas;
};

const buscar = async (id) => {
  const [[documento]] = await dbPromise.query('SELECT id, usuario_id, arquivo FROM documentos_paciente WHERE id = ?', [id]);
  return documento || null;
};

const contar = async (usuarioId) => {
  const [[{ total }]] = await dbPromise.query('SELECT COUNT(*) AS total FROM documentos_paciente WHERE usuario_id = ?', [usuarioId]);
  return total;
};

const contarDoDono = async (ids, usuarioId) => {
  const [[{ total }]] = await dbPromise.query(
    'SELECT COUNT(*) AS total FROM documentos_paciente WHERE id IN (?) AND usuario_id = ?',
    [ids, usuarioId],
  );
  return total;
};

const criar = async ({ usuarioId, tipo, descricao, dataExame, arquivo }) => {
  const [{ insertId }] = await dbPromise.query(
    `INSERT INTO documentos_paciente (usuario_id, tipo, descricao, data_exame, arquivo, criado_em)
     VALUES (?, ?, ?, ?, ?, NOW())`,
    [usuarioId, tipo, descricao, dataExame, arquivo],
  );
  return insertId;
};

const apagar = (id) => dbPromise.query('DELETE FROM documentos_paciente WHERE id = ?', [id]);

const compartilhar = async (reservaId, ids) => {
  if (!ids.length) return;
  await dbPromise.query(
    'INSERT IGNORE INTO documentos_compartilhados (documento_id, reserva_id, compartilhado_em) VALUES ?',
    [ids.map((id) => [id, reservaId, new Date()])],
  );
};

const deixarSomente = (reservaId, ids) => (ids.length
  ? dbPromise.query('DELETE FROM documentos_compartilhados WHERE reserva_id = ? AND documento_id NOT IN (?)', [reservaId, ids])
  : dbPromise.query('DELETE FROM documentos_compartilhados WHERE reserva_id = ?', [reservaId]));

const pararDeCompartilhar = (reservaId, documentoId) => dbPromise.query(
  'DELETE FROM documentos_compartilhados WHERE reserva_id = ? AND documento_id = ?', [reservaId, documentoId],
);

module.exports = {
  listar, listarDaReserva, listarCompartilhamentos, reservasComAcesso, buscar, contar, contarDoDono,
  criar, apagar, compartilhar, deixarSomente, pararDeCompartilhar,
};
