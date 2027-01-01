const { dbPromise } = require('../db');

const listarAtuais = async (reservaIds) => {
  const [classificacoes] = await dbPromise.query(
    `SELECT c.reserva_id, c.decisao
     FROM classificacoes c
     JOIN (SELECT MAX(id) AS id FROM classificacoes WHERE reserva_id IN (?) GROUP BY reserva_id) ultima ON ultima.id = c.id`,
    [reservaIds],
  );
  return classificacoes;
};

const registrar = ({ reservaId, anterior, decisao, profissionalId }) => dbPromise.query(
  `INSERT INTO classificacoes (reserva_id, decisao_anterior, decisao, decidido_por, decidido_em)
   VALUES (?, ?, ?, ?, NOW())`,
  [reservaId, anterior, decisao, profissionalId],
);

module.exports = { listarAtuais, registrar };
