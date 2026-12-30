const vagasModel = require('../../models/vagasModel');
const reservasModel = require('../../models/reservasModel');
const { TIPO, SISTEMA } = require('../../constants/eventosReserva');
const { registrarAceite } = require('../presenca');
const { registrarEvento, registrarMudancaDeStatus } = require('../reservas/eventos');
const { avisarVagaAceita } = require('./avisosAceite');

const JANELA_DESEMPATE_MS = 1200;
const janelasDesempate = new Map(); // chave da vaga -> tentativas em disputa

const falhou = (motivo) => ({ ok: false, motivo });

const construirDataHora = (diaStr, horarioStr) => {
  const [ano, mes, dia] = String(diaStr).split('T')[0].split('-').map(Number);
  const [hh, mm] = String(horarioStr || '0:0').split(':').map(Number);
  return new Date(ano, (mes || 1) - 1, dia || 1, hh || 0, mm || 0, 0, 0);
};

const montarCandidata = async (tentativa) => {
  const notif = await vagasModel.getNotificacaoPorIdEToken(tentativa.notificacaoId, tentativa.token);
  if (!notif) {
    tentativa.resolve(falhou('Notificação não encontrada ou já processada.'));
    return null;
  }

  const [disponiveis, jaConsumidas] = await Promise.all([
    vagasModel.getReservasCandidatoDisponiveis(notif.usuario_notificado_id, notif.profissional_id),
    vagasModel.contarNotificacoesAceitas(notif.usuario_notificado_id, notif.profissional_id, notif.id),
  ]);
  const reserva = disponiveis[jaConsumidas];
  if (!reserva) {
    await vagasModel.recusarNotificacao(notif.id);
    tentativa.resolve(falhou('Você não tem mais consultas disponíveis para trocar por esta vaga.'));
    return null;
  }

  return {
    notif, reserva, tentativa,
    usouUltimaReserva: disponiveis.length - jaConsumidas - 1 <= 0,
    isUrgente: Number(reserva.is_urgente) === 1,
    distanciaMs: Math.abs(construirDataHora(reserva.dia, reserva.horario) - construirDataHora(notif.dia, notif.horario)),
  };
};

const urgenteDepoisMaisProxima = (a, b) => (
  a.isUrgente === b.isUrgente ? a.distanciaMs - b.distanciaMs : Number(b.isUrgente) - Number(a.isUrgente)
);

const moverReservaParaVaga = async ({ notif, reserva }) => {
  await reservasModel.moverParaVaga(reserva.id, notif);
  await registrarEvento({
    reservaId: reserva.id, tipo: TIPO.VAGA_ACEITA, de: reserva.status, para: 'confirmado',
    ator: { id: notif.usuario_notificado_id, papel: 'paciente' },
  });
  await registrarAceite(reserva.id, notif.dia, notif.horario);

  if (!notif.reserva_liberada_id) return;
  const transferiu = await reservasModel.setTransferido(notif.reserva_liberada_id);
  if (transferiu) await registrarMudancaDeStatus(notif.reserva_liberada_id, 'liberado', 'transferido', SISTEMA);
};

const encerrarNotificacoes = async ({ notif, usouUltimaReserva }) => {
  await vagasModel.aceitarNotificacao(notif.id);
  await vagasModel.expirarOutras(notif.profissional_id, notif.dia, notif.horario, notif.id);
  if (usouUltimaReserva) {
    await vagasModel.expirarPendentesSemReserva(notif.usuario_notificado_id, notif.profissional_id, notif.id);
  }
};

const processarJanela = async (chave) => {
  const tentativas = janelasDesempate.get(chave) || [];
  janelasDesempate.delete(chave);

  const candidatas = [];
  for (const tentativa of tentativas) {
    try {
      const candidata = await montarCandidata(tentativa);
      if (candidata) candidatas.push(candidata);
    } catch (e) {
      console.error('[aceitar/janela]', e);
      tentativa.resolve(falhou('Erro ao processar aceite.'));
    }
  }
  if (candidatas.length === 0) return;

  const [vencedora, ...perdedoras] = candidatas.sort(urgenteDepoisMaisProxima);
  try {
    await moverReservaParaVaga(vencedora);
    await encerrarNotificacoes(vencedora);
    await avisarVagaAceita(vencedora.notif, vencedora.reserva.id);
    vencedora.tentativa.resolve({ ok: true });
  } catch (e) {
    console.error('[aceitar/vencedora]', e);
    vencedora.tentativa.resolve(falhou('Erro ao aceitar vaga.'));
  }
  perdedoras.forEach(({ tentativa }) => tentativa.resolve(falhou('Outro paciente confirmou essa vaga primeiro.')));
};

// Aceites da mesma vaga que chegam quase juntos disputam entre si em vez de valer o primeiro.
const disputarVaga = (notif, notificacaoId, token) => new Promise((resolve) => {
  const chave = notif.reserva_liberada_id ? `liberada-${notif.reserva_liberada_id}` : `notif-${notif.id}`;
  if (!janelasDesempate.has(chave)) {
    janelasDesempate.set(chave, []);
    setTimeout(() => processarJanela(chave), JANELA_DESEMPATE_MS);
  }
  janelasDesempate.get(chave).push({ notificacaoId, token, resolve });
});

module.exports = { disputarVaga };
