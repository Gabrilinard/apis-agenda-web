const { pool, dbPromise } = require('../db');

const upsertByReservaIds = (rows, cb) => {
  const sql = `
    INSERT INTO formularios
      (reserva_id, tipo_formulario, tipo_atendimento, usuario_id, profissional_id, conteudo)
    VALUES ?
    ON DUPLICATE KEY UPDATE
      tipo_formulario = VALUES(tipo_formulario),
      tipo_atendimento = VALUES(tipo_atendimento),
      usuario_id = VALUES(usuario_id),
      profissional_id = VALUES(profissional_id),
      conteudo = VALUES(conteudo)
  `;

  pool.query(sql, [rows], cb);
};

const findByReservaId = (reservaId, cb) => {
  pool.query('SELECT * FROM formularios WHERE reserva_id = ? LIMIT 1', [reservaId], cb);
};

// Só os que este profissional já pode abrir, do mais novo para o mais antigo.
const listarDosPacientes = async (profissionalId, pacientes) => {
  const [formularios] = await dbPromise.query(
    `SELECT reserva_id, usuario_id, conteudo, updated_at FROM formularios
     WHERE profissional_id = ? AND usuario_id IN (?)
     ORDER BY updated_at DESC, id DESC`,
    [profissionalId, pacientes],
  );
  return formularios;
};

const listarReservasComFormulario = async (reservaIds) => {
  const [linhas] = await dbPromise.query('SELECT DISTINCT reserva_id FROM formularios WHERE reserva_id IN (?)', [reservaIds]);
  return linhas.map(({ reserva_id: id }) => id);
};

module.exports = {
  listarReservasComFormulario,
  upsertByReservaIds,
  findByReservaId,
  listarDosPacientes
};

