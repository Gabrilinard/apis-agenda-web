const lembretesModel = require('../models/lembretesModel');
const { TIPO, SISTEMA } = require('../constants/eventosReserva');
const { registrarEvento, registrarMudancaDeStatus } = require('../services/reservas/eventos');
const vagasModel = require('../models/vagasModel');
const notificacoesPacienteModel = require('../models/notificacoesPacienteModel');
const { criarToken } = require('../services/linkPresenca');
const { emailConfirmarPresenca, emailHorarioLiberadoPorFaltaConfirmacao } = require('../email');

const CHECK_INTERVAL_MS = 5 * 60 * 1000;

// Do mais próximo ao mais distante: ao enviar um, os maiores ficam marcados e não saem juntos.
const HORAS_LEMBRETE_PRESENCA = [16, 18, 24, 36, 48];

const formatarDataBR = (dia) => {
  const [ano, mes, diaNum] = String(dia).split('T')[0].split('-');
  return `${diaNum}/${mes}/${ano}`;
};

const enviarLembretesHoras = async (reservas, horas) => {
  const ultimoAviso = horas === 16; // faltando só 1h para a liberação automática (às 15h)

  for (const r of reservas) {
    const pacienteNome = `${r.pac_nome || ''} ${r.pac_sobrenome || ''}`.trim();
    const profissionalNome = `${r.prof_nome || ''} ${r.prof_sobrenome || ''}`.trim();

    try {
      await emailConfirmarPresenca({
        pacienteEmail: r.pac_email,
        pacienteNome,
        profissionalNome,
        profissionalGenero: r.prof_genero,
        dia: formatarDataBR(r.dia),
        horario: r.horario,
        horasRestantes: horas,
        ultimoAviso,
        token: criarToken(r),
      });
    } catch (e) {
      console.error('[confirmacao presenca] erro ao enviar e-mail de lembrete:', e.message);
    }

    try {
      await notificacoesPacienteModel.criar({
        usuario_id: r.usuario_id,
        reserva_id: r.id,
        mensagem: ultimoAviso
          ? `Falta 1h para a liberação automática do seu horário com ${profissionalNome} (${formatarDataBR(r.dia)} às ${r.horario}). Confirme presença agora.`
          : `Sua consulta com ${profissionalNome} é em breve (${formatarDataBR(r.dia)} às ${r.horario}). Confirme sua presença.`,
      });
    } catch (e) {
      console.error('[confirmacao presenca] erro notificacao paciente:', e.message);
    }

    try {
      await lembretesModel.marcarLembretePresencaEnviado(r.id, horas);
      await registrarEvento({ reservaId: r.id, tipo: TIPO.LEMBRETE, ator: SISTEMA });
    } catch (e) {
      console.error('[confirmacao presenca] erro ao marcar lembrete enviado:', e.message);
    }
  }
};

// Avisos únicos de confirmação de presença: 48h, 36h, 24h e 18h antes da
// consulta, e um último às 16h avisando que falta só 1h para a liberação
// automática do horário, que acontece às 15h (ver checkAutoLiberacao).
const checkLembretesPresenca = async () => {
  for (const horas of HORAS_LEMBRETE_PRESENCA) {
    try {
      const reservas = await lembretesModel.listParaLembretePresenca(horas);
      await enviarLembretesHoras(reservas, horas);
    } catch (e) {
      console.error(`[confirmacao presenca] erro ao buscar reservas para lembrete (${horas}h):`, e.message);
    }
  }
};

const checkAutoLiberacao = async () => {
  let reservas;
  try {
    reservas = await lembretesModel.listParaAutoLiberarPorFaltaConfirmacao();
  } catch (e) {
    console.error('[confirmacao presenca] erro ao buscar reservas para auto-liberação:', e.message);
    return;
  }

  for (const r of reservas) {
    const pacienteNome = `${r.pac_nome || ''} ${r.pac_sobrenome || ''}`.trim();
    const profissionalNome = `${r.prof_nome || ''} ${r.prof_sobrenome || ''}`.trim();
    const diaFmt = formatarDataBR(r.dia);

    try {
      const liberou = await lembretesModel.autoLiberarPorFaltaConfirmacao(r.id);
      if (!liberou) continue;
      await registrarMudancaDeStatus(r.id, 'confirmado', 'liberado', SISTEMA);
    } catch (e) {
      console.error('[confirmacao presenca] erro ao liberar automaticamente:', e.message);
      continue;
    }

    emailHorarioLiberadoPorFaltaConfirmacao({
      pacienteEmail: r.pac_email,
      pacienteNome,
      profissionalEmail: r.prof_email,
      profissionalNome,
      profissionalGenero: r.prof_genero,
      dia: diaFmt,
      horario: r.horario,
    }).catch(e => console.error('[confirmacao presenca] erro e-mail auto-liberação:', e.message));

    vagasModel.criarNotificacaoProfissional({
      profissional_id: r.prof_id,
      reserva_id: r.id,
      mensagem: `${pacienteNome} não confirmou presença a tempo — o horário de ${diaFmt} às ${r.horario} foi liberado automaticamente. Confira sua agenda.`,
    }).catch(e => console.error('[confirmacao presenca] erro notificacao profissional:', e.message));
  }
};

const startConfirmacaoPresencaJob = () => {
  setInterval(() => {
    checkLembretesPresenca().catch(e => console.error('[confirmacao presenca] erro inesperado (lembrete):', e.message));
    checkAutoLiberacao().catch(e => console.error('[confirmacao presenca] erro inesperado (auto-liberação):', e.message));
  }, CHECK_INTERVAL_MS);
};

module.exports = { startConfirmacaoPresencaJob, checkLembretesPresenca, checkAutoLiberacao };
