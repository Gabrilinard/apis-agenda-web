const mysql = require('mysql2');
const config = require('../config');

const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  timezone: config.fuso.deslocamento,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  multipleStatements: true
});

// Sem isto, NOW() usa o fuso do servidor do banco e os jobs erram a hora das consultas.
pool.on('connection', (conexao) => {
  conexao.query('SET time_zone = ?', [config.fuso.deslocamento], (err) => {
    if (err) console.error('[db] erro ao definir o fuso:', err.message);
  });
});

const dbPromise = pool.promise();

module.exports = {
  pool,
  dbPromise
};
