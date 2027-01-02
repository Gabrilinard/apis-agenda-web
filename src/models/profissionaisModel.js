const { pool } = require('../db');
const { categoriaDoTipo } = require('../utils/categoriaProfissional');

const listProfissionais = (cb) => {
  const query = `
    SELECT 
      u.id,
      u.nome,
      u.sobrenome,
      CONCAT(u.nome, ' ', u.sobrenome) as nomeCompleto,
      u.tipoProfissional,
      u.genero,
      u.email,
      u.telefone
    FROM usuario u
    WHERE u.tipoUsuario = 'profissional'
      AND u.situacaoRegistro = 'verificado'
      AND (u.empresa_id IS NULL OR u.empresa_id = 0)
      AND (u.aceitandoConsultas = 1 OR u.email = 'fabio.demo@sistema.local')
    ORDER BY u.nome ASC
  `;
  pool.query(query, cb);
};

const listPorCategoria = (categoria, cb) => {
  const query = `
    SELECT
      u.id,
      CONCAT(u.nome, ' ', u.sobrenome) as nomeCompleto,
      u.tipoProfissional,
      u.genero,
      u.email,
      u.telefone,
      u.ufRegiao,
      u.cidade,
      u.modalidade,
      u.publicoAtendido,
      u.valorConsulta,
      u.valorPresencial,
      u.valorOnline,
      u.valorDomiciliar,
      u.horariosAtendimento,
      u.diasAtendimento,
      u.descricao,
      ROUND(AVG(a.nota), 1) AS mediaAvaliacao,
      COUNT(a.id) AS totalAvaliacoes
    FROM usuario u
    LEFT JOIN avaliacoes a ON a.profissional_id = u.id
    WHERE u.tipoUsuario = 'profissional'
      AND u.situacaoRegistro = 'verificado'
      AND (u.empresa_id IS NULL OR u.empresa_id = 0)
      AND (u.aceitandoConsultas = 1 OR u.email = 'fabio.demo@sistema.local')
    GROUP BY u.id
    ORDER BY u.nome ASC
  `;

  pool.query(query, (err, rows) => {
    if (err) return cb(err);

    const filtrados = rows.filter((row) => {
      // Fábio Demo sempre aparece na categoria médico
      if (row.email === 'fabio.demo@sistema.local') {
        return categoria === 'medico';
      }
      return categoriaDoTipo(row.tipoProfissional) === categoria;
    });

    cb(null, filtrados);
  });
};

const findIdByNomeSobrenome = async (dbPromise, nome, sobrenome) => {
  const query = 'SELECT id FROM usuario WHERE nome = ? AND sobrenome = ? AND tipoUsuario = ? LIMIT 1';
  const [rows] = await dbPromise.query(query, [nome, sobrenome, 'profissional']);
  return rows && rows[0] ? rows[0].id : null;
};

module.exports = {
  listProfissionais,
  listPorCategoria,
  findIdByNomeSobrenome
};

