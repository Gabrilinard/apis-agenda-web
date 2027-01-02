require('dotenv').config();
const { pool } = require('../db');
const { runSqlMigrations } = require('../migrations/runSqlMigrations');
const { importarCnes } = require('../services/registro/importacaoCnes');
const { conferirPendentes } = require('../services/registro/verificacao');

const atualizar = async () => {
  await runSqlMigrations();
  const { mes, total } = await importarCnes(console.log);
  const { liberados, aindaPendentes } = await conferirPendentes();
  console.log(`Pronto: base de ${mes.slice(4)}/${mes.slice(0, 4)} com ${total} registros.`);
  console.log(`${liberados} profissionais liberados agora. ${aindaPendentes} esperando conferência manual.`);
};

atualizar()
  .catch((e) => { console.error('Não deu certo, e a base anterior continua valendo:', e.message); process.exitCode = 1; })
  .finally(() => pool.end());
