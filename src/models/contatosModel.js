const { dbPromise } = require('../db');

const buscarReservaComContatos = async (reservaId) => {
  const [[reserva]] = await dbPromise.query(`
    SELECT r.*,
           u.nome AS pac_nome, u.sobrenome AS pac_sobrenome, u.email AS pac_email,
           p.nome AS prof_nome, p.sobrenome AS prof_sobrenome, p.email AS prof_email, p.genero AS prof_genero
    FROM reservas r
    LEFT JOIN usuario u ON r.usuario_id = u.id
    LEFT JOIN usuario p ON r.profissional_id = p.id
    WHERE r.id = ? LIMIT 1
  `, [reservaId]);
  return reserva;
};

const buscarProfissional = async (id) => {
  const [[profissional]] = await dbPromise.query('SELECT nome, sobrenome, email, genero FROM usuario WHERE id = ? LIMIT 1', [id]);
  return profissional;
};

const buscarPaciente = async (id) => {
  const [[paciente]] = await dbPromise.query('SELECT nome, sobrenome, email FROM usuario WHERE id = ? LIMIT 1', [id]);
  return paciente;
};

const buscarTipoUsuario = async (id) => {
  const [[usuario]] = await dbPromise.query('SELECT tipoUsuario FROM usuario WHERE id = ? LIMIT 1', [id]);
  return usuario?.tipoUsuario;
};

module.exports = { buscarReservaComContatos, buscarProfissional, buscarPaciente, buscarTipoUsuario };
