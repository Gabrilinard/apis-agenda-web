require('dotenv').config();
const { pool } = require('../db');
const { runSqlMigrations } = require('../migrations/runSqlMigrations');
const { definirAdministrador } = require('../models/registrosModel');

const [email, opcao] = process.argv.slice(2);

const definir = async () => {
  if (!email) throw new Error('Use assim: npm run admin -- email@exemplo.com (ou com "remover" no fim)');
  await runSqlMigrations();
  const ativar = opcao !== 'remover';
  if (!await definirAdministrador(email, ativar)) throw new Error('Nenhuma conta tem esse e-mail.');
  console.log(ativar ? 'Esta conta agora confere os registros.' : 'Esta conta não confere mais os registros.');
};

definir()
  .catch((e) => { console.error(e.message); process.exitCode = 1; })
  .finally(() => pool.end());
