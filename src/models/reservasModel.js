const { dbPromise, pool } = require('../db');
const { COLUNA_LEMBRETE_PRESENCA } = require('./lembretesModel');
const { STATUS_ABERTOS } = require('../constants/statusReserva');

// Mudou a data ou a hora: a presença e os lembretes valiam para o horário antigo. Sem zerar,
// a consulta nova poderia ser liberada sem nenhum aviso ao paciente.
const ZERAR_PRESENCA = ['presenca_confirmada', ...Object.values(COLUNA_LEMBRETE_PRESENCA)]
  .map((coluna) => `${coluna} = 0`)
  .join(', ');

const createReserva = (payload, cb) => {
  const {
    nome,
    sobrenome,
    telefone,
    email,
    dia,
    horario,
    horarioFinal,
    qntd_pessoa,
    usuario_id,
    profissional_id,
    status,
    is_urgente,
    descricao_urgencia,
    arquivo_urgencia,
    modalidade_urgencia,
    turno_urgencia,
    alertas_triagem,
    modalidade,
    valor
  } = payload;

  const sql =
    'INSERT INTO reservas (nome, sobrenome, telefone, email, dia, horario, horarioFinal, qntd_pessoa, usuario_id, profissional_id, status, is_urgente, descricao_urgencia, arquivo_urgencia, modalidade_urgencia, turno_urgencia, alertas_triagem, modalidade, valor) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)';
  pool.query(
    sql,
    [
      nome,
      sobrenome,
      telefone,
      email,
      dia,
      horario,
      horarioFinal,
      qntd_pessoa,
      usuario_id,
      profissional_id,
      status,
      is_urgente,
      descricao_urgencia,
      arquivo_urgencia,
      modalidade_urgencia || null,
      turno_urgencia || null,
      alertas_triagem ? JSON.stringify(alertas_triagem) : null,
      modalidade || null,
      valor || null
    ],
    cb
  );
};

const getByUsuarioId = (usuarioId, cb) => {
  pool.query('SELECT * FROM reservas WHERE usuario_id = ?', [usuarioId], cb);
};

const list = (filters, cb) => {
  const { profissional_id, usuario_id } = filters || {};
  let query = 'SELECT * FROM reservas';
  const queryParams = [];
  const whereConditions = [];

  if (usuario_id) {
    whereConditions.push('usuario_id = ?');
    queryParams.push(usuario_id);
  }

  if (profissional_id) {
    whereConditions.push('profissional_id = ?');
    queryParams.push(profissional_id);
  }

  if (whereConditions.length > 0) {
    query += ' WHERE ' + whereConditions.join(' AND ');
  }

  pool.query(query, queryParams, cb);
};

const patchUpdate = (id, payload, cb) => {
  const { status, dia, horario, horarioFinal, is_urgente } = payload;
  const updates = [];
  const values = [];

  if (status !== undefined) {
    updates.push('status = ?');
    values.push(status);
  }
  if (dia !== undefined) {
    updates.push('dia = ?');
    values.push(dia);
  }
  if (horario !== undefined) {
    updates.push('horario = ?');
    values.push(horario);
  }
  if (dia !== undefined || horario !== undefined) {
    updates.push('reagendado_em = NOW()', ZERAR_PRESENCA);
  }
  if (horarioFinal !== undefined) {
    updates.push('horarioFinal = ?');
    values.push(horarioFinal);
  }
  if (is_urgente !== undefined) {
    updates.push('is_urgente = ?');
    values.push(is_urgente ? 1 : 0);
  }

  if (updates.length === 0) return cb(null, { affectedRows: 1 });

  values.push(id);
  pool.query(`UPDATE reservas SET ${updates.join(', ')} WHERE id = ?`, values, cb);
};

// Cancelar não apaga a linha: o histórico é a base dos relatórios de cancelamento.
const setCancelado = async (id) => {
  const [result] = await dbPromise.query("UPDATE reservas SET status = 'cancelado' WHERE id = ?", [id]);
  return result;
};

const setLiberado = async (id) => {
  const [result] = await dbPromise.query('UPDATE reservas SET status = "liberado" WHERE id = ?', [id]);
  return result;
};

// Quem liberou pode já ter usado a mesma reserva para pedir outro horário: aí ela não é mais a vaga.
const setTransferido = async (id) => {
  const [result] = await dbPromise.query('UPDATE reservas SET status = "transferido" WHERE id = ? AND status = "liberado"', [id]);
  return result.affectedRows > 0;
};

const moverParaVaga = async (id, { dia, horario, horarioFinal }) => {
  await dbPromise.query(
    `UPDATE reservas SET dia = ?, horario = ?, horarioFinal = ?, status = "confirmado", reagendado_em = NOW(), ${ZERAR_PRESENCA} WHERE id = ?`,
    [dia, horario, horarioFinal, id]
  );
};

const setAusente = (id, motivoFalta, cb) => {
  pool.query('UPDATE reservas SET status = ?, motivoFalta = ? WHERE id = ?', ['ausente', motivoFalta, id], cb);
};

const setAtendido = (id, cb) => {
  pool.query('UPDATE reservas SET status = ?, motivoFalta = NULL WHERE id = ?', ['atendido', id], cb);
};

const negarConflitantes = (id, profissional_id, dia, horario, cb) => {
  if (!profissional_id || !dia || !horario) return cb(null, { affectedRows: 0 });
  const sql = `
    UPDATE reservas
    SET status = 'negado', motivoNegacao = 'Horário preenchido por outro paciente'
    WHERE id != ? AND profissional_id = ? AND dia = ? AND horario = ? AND status IN (?)
  `;
  pool.query(sql, [id, profissional_id, dia, horario, STATUS_ABERTOS], cb);
};

const listarVagasNoHorario = async (excetoId, profissional_id, dia, horario) => {
  const [rows] = await dbPromise.query(
    "SELECT id FROM reservas WHERE id != ? AND profissional_id = ? AND dia = ? AND horario = ? AND status = 'liberado'",
    [excetoId, profissional_id, dia, horario]
  );
  return rows;
};

const getConflitantes = (id, profissional_id, dia, horario, cb) => {
  if (!profissional_id || !dia || !horario) return cb(null, []);
  const sql = `
    SELECT r.id, r.status, u.nome AS pac_nome, u.sobrenome AS pac_sobrenome, u.email AS pac_email
    FROM reservas r
    LEFT JOIN usuario u ON r.usuario_id = u.id
    WHERE r.id != ? AND r.profissional_id = ? AND r.dia = ? AND r.horario = ? AND r.status IN (?)
  `;
  pool.query(sql, [id, profissional_id, dia, horario, STATUS_ABERTOS], cb);
};

const setNegado = (id, status, motivoNegacao, cb) => {
  const sql = `UPDATE reservas SET status = ? ${status === 'negado' ? ', motivoNegacao = ?' : ', motivoNegacao = NULL'} WHERE id = ?`;
  const params = status === 'negado' ? [status, motivoNegacao, id] : [status, id];
  pool.query(sql, params, cb);
};

const editarReserva = async (id, payload) => {
  const { dia, horario, horarioFinal, qntd_pessoa } = payload;
  await dbPromise.query(`UPDATE reservas SET dia = ?, horario = ?, horarioFinal = ?, qntd_pessoa = ?, status = ?, reagendado_em = NOW(), ${ZERAR_PRESENCA} WHERE id = ?`, [
    dia,
    horario,
    horarioFinal,
    qntd_pessoa,
    'pendente',
    id
  ]);
};

const marcarPresencaConfirmada = async (id) => {
  await dbPromise.query('UPDATE reservas SET presenca_confirmada = 1 WHERE id = ?', [id]);
};

const confirmarPresenca = async (id, usuario_id) => {
  const [result] = await dbPromise.query(
    'UPDATE reservas SET presenca_confirmada = 1 WHERE id = ? AND usuario_id = ? AND status = "confirmado"',
    [id, usuario_id]
  );
  return { encontrada: result.affectedRows > 0, mudou: result.changedRows > 0 };
};

module.exports = {
  ZERAR_PRESENCA,
  marcarPresencaConfirmada,
  createReserva,
  getByUsuarioId,
  list,
  patchUpdate,
  setCancelado,
  setLiberado,
  setTransferido,
  moverParaVaga,
  setAusente,
  setAtendido,
  setNegado,
  editarReserva,
  negarConflitantes,
  listarVagasNoHorario,
  getConflitantes,
  confirmarPresenca,
};

