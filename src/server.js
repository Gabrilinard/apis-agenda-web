const config = require('./config');
const { createApp } = require('./app');
const { runSqlMigrations } = require('./migrations/runSqlMigrations');
const { startUrgenciaLembreteJob } = require('./jobs/urgenciaLembrete');
const { startExpirarVagasJob } = require('./jobs/expirarVagas');
const { startConfirmacaoPresencaJob } = require('./jobs/confirmacaoPresenca');

const start = async () => {
  await runSqlMigrations();
  const app = createApp();
  app.listen(config.port, () => {
    console.log(`Servidor rodando na porta ${config.port}`);
  });
  startUrgenciaLembreteJob();
  startConfirmacaoPresencaJob();
  startExpirarVagasJob();
};

module.exports = {
  start
};

