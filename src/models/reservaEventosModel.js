const { dbPromise } = require('../db');

const criar = async ({ reservaId, tipo, de = null, para = null, ator }) => {
  await dbPromise.query(
    'INSERT INTO reserva_eventos (reserva_id, tipo, status_de, status_para, ator_id, ator_papel) VALUES (?, ?, ?, ?, ?, ?)',
    [reservaId, tipo, de, para, ator.id, ator.papel]
  );
};

module.exports = { criar };
