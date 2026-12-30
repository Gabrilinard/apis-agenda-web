const vagasVencidasModel = require('../models/vagasVencidasModel');
const { SISTEMA } = require('../constants/eventosReserva');
const { registrarMudancaDeStatus } = require('../services/reservas/eventos');

const CHECK_INTERVAL_MS = 5 * 60 * 1000;

const expirarVagas = async () => {
  const vagas = await vagasVencidasModel.listarVagasVencidas();
  for (const { id } of vagas) {
    const expirou = await vagasVencidasModel.setExpirado(id);
    if (expirou) await registrarMudancaDeStatus(id, 'liberado', 'expirado', SISTEMA);
  }
};

// Pela data do próprio aviso, e não pela vaga: há avisos cuja reserva já mudou de horário ou foi apagada.
const encerrarNotificacoesVencidas = async () => {
  const notificacoes = await vagasVencidasModel.listarNotificacoesVencidas();
  await vagasVencidasModel.expirarNotificacoes(notificacoes.map(({ id }) => id));
};

const checkVagasVencidas = async () => {
  await expirarVagas().catch((e) => console.error('[expirar vagas] erro ao expirar:', e.message));
  await encerrarNotificacoesVencidas().catch((e) => console.error('[expirar vagas] erro ao encerrar avisos:', e.message));
};

const startExpirarVagasJob = () => {
  setInterval(checkVagasVencidas, CHECK_INTERVAL_MS);
};

module.exports = { startExpirarVagasJob, checkVagasVencidas };
