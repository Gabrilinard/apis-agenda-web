const { dbPromise } = require('../db');

const listarConfirmados = async (profissionalId, inicio, fim) => {
  const [reservas] = await dbPromise.query(
    `SELECT id, LEFT(dia, 10) AS dia, horario
     FROM reservas
     WHERE profissional_id = ? AND LEFT(dia, 10) BETWEEN ? AND ? AND status = 'confirmado'
     ORDER BY dia, horario`,
    [profissionalId, inicio, fim],
  );
  return reservas;
};

module.exports = { listarConfirmados };
