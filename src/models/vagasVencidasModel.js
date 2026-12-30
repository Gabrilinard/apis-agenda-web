const { dbPromise } = require('../db');

const listarVagasVencidas = async () => {
  const [rows] = await dbPromise.query(
    "SELECT id FROM reservas WHERE status = 'liberado' AND TIMESTAMP(dia, horario) <= NOW()"
  );
  return rows;
};

const setExpirado = async (id) => {
  const [result] = await dbPromise.query("UPDATE reservas SET status = 'expirado' WHERE id = ? AND status = 'liberado'", [id]);
  return result.affectedRows > 0;
};

const listarNotificacoesVencidas = async () => {
  const [rows] = await dbPromise.query(
    "SELECT id FROM notificacoes_vaga WHERE status = 'pendente' AND TIMESTAMP(dia, horario) <= NOW()"
  );
  return rows;
};

const expirarNotificacoes = async (ids) => {
  if (ids.length === 0) return;
  await dbPromise.query("UPDATE notificacoes_vaga SET status = 'expirada' WHERE id IN (?) AND status = 'pendente'", [ids]);
};

module.exports = { listarVagasVencidas, setExpirado, listarNotificacoesVencidas, expirarNotificacoes };
