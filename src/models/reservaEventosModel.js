const { dbPromise } = require('../db');
const { DOMINIO_EMAIL_DEMO } = require('../constants/profissionalDemo');

const criar = async ({ reservaId, tipo, de = null, para = null, ator, motivo = null }) => {
  await dbPromise.query(
    `INSERT INTO reserva_eventos
       (reserva_id, tipo, status_de, status_para, ator_id, ator_papel, motivo, profissional_id, dia, horario, urgente)
     SELECT ?, ?, ?, ?, ?, ?, ?, r.profissional_id, LEFT(r.dia, 10), r.horario, IFNULL(r.is_urgente, 0)
     FROM (SELECT 1) AS evento LEFT JOIN reservas r ON r.id = ?`,
    [reservaId, tipo, de, para, ator.id, ator.papel, motivo, reservaId]
  );
};

const listarDoProfissional = async (profissionalId) => {
  const [eventos] = await dbPromise.query(
    `SELECT e.id, e.reserva_id AS reservaId, r.usuario_id AS pacienteId, e.tipo, e.status_de AS de, e.status_para AS para,
            e.ator_papel AS papel, e.motivo, e.urgente, e.dia, e.horario, e.criado_em AS em
     FROM reserva_eventos e
     LEFT JOIN reservas r ON r.id = e.reserva_id
     WHERE e.profissional_id = ? AND (r.email IS NULL OR r.email NOT LIKE ?)
     ORDER BY e.id`,
    [profissionalId, `%${DOMINIO_EMAIL_DEMO}`]
  );
  return eventos;
};

module.exports = { criar, listarDoProfissional };
