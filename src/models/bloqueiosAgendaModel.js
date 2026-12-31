const { dbPromise } = require('../db');
const { STATUS_ABERTOS } = require('../constants/statusReserva');

const PERIODO = `DATE_FORMAT(b.dia_inicio, '%Y-%m-%d') AS inicio, DATE_FORMAT(b.dia_fim, '%Y-%m-%d') AS fim`;

const criar = async ({ profissionalId, inicio, fim, motivo }) => {
  const [{ insertId }] = await dbPromise.query(
    'INSERT INTO bloqueios_agenda (profissional_id, dia_inicio, dia_fim, motivo) VALUES (?, ?, ?, ?)',
    [profissionalId, inicio, fim, motivo],
  );
  return insertId;
};

const remover = async (id, profissionalId) => {
  const [{ affectedRows }] = await dbPromise.query(
    'DELETE FROM bloqueios_agenda WHERE id = ? AND profissional_id = ?',
    [id, profissionalId],
  );
  return affectedRows > 0;
};

const listarAtivos = async (profissionalIds, hoje) => {
  const [bloqueios] = await dbPromise.query(
    `SELECT b.id, b.profissional_id, ${PERIODO}, b.motivo
     FROM bloqueios_agenda b
     WHERE b.profissional_id IN (?) AND b.dia_fim >= ?
     ORDER BY b.dia_inicio, b.id`,
    [profissionalIds, hoje],
  );
  return bloqueios;
};

const buscarNoPeriodo = async (profissionalId, inicio, fim) => {
  const [[bloqueio]] = await dbPromise.query(
    `SELECT b.id, ${PERIODO}
     FROM bloqueios_agenda b
     WHERE b.profissional_id = ? AND b.dia_inicio <= ? AND b.dia_fim >= ?
     ORDER BY b.dia_inicio
     LIMIT 1`,
    [profissionalId, fim, inicio],
  );
  return bloqueio || null;
};

const listarConsultasAbertas = async (profissionalId, inicio, fim) => {
  const [consultas] = await dbPromise.query(
    `SELECT id, nome, sobrenome, LEFT(dia, 10) AS dia, horario, status
     FROM reservas
     WHERE profissional_id = ? AND LEFT(dia, 10) BETWEEN ? AND ? AND status IN (?)
     ORDER BY dia, horario`,
    [profissionalId, inicio, fim, STATUS_ABERTOS],
  );
  return consultas;
};

module.exports = { criar, remover, listarAtivos, buscarNoPeriodo, listarConsultasAbertas };
