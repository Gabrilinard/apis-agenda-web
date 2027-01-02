const { horasAteConsulta } = require('../presenca');
const { HORAS_MINIMAS_PARA_CANCELAR } = require('../reservas/cancelamento');
const { TIPO, TIPO_POR_STATUS } = require('../../constants/eventosReserva');
const { formatarHorario } = require('../../utils/data');

const OCUPAM = new Set(['confirmado', 'atendido', 'ausente']);

const chaveDoHorario = ({ dia, horario }) => `${dia} ${formatarHorario(horario)}`;
const minutosEntre = (inicio, fim) => Math.round((fim - inicio) / 60000);

// Ao aceitar uma vaga, o paciente deixa o horário que já estava confirmado para ele.
const saidaPorTroca = (eventos, indice) => {
  const { tipo, de, id, reservaId, pacienteId, em, papel } = eventos[indice];
  if (tipo !== TIPO.VAGA_ACEITA || de !== 'confirmado') return [];
  const anterior = eventos.slice(0, indice).findLast(({ dia }) => dia);
  if (!anterior) return [];
  return [{ id, reservaId, pacienteId, em, papel, dia: anterior.dia, horario: anterior.horario, oferecida: false }];
};

const listarSaidas = (eventos) => eventos.flatMap((evento, indice) => (
  evento.tipo === TIPO_POR_STATUS.liberado && evento.dia ? [{ ...evento, oferecida: true }] : saidaPorTroca(eventos, indice)
));

const agruparOcupacoes = (eventos) => {
  const ocupacoes = new Map();
  for (const evento of eventos) {
    if (!evento.dia || !OCUPAM.has(evento.para)) continue;
    const chave = chaveDoHorario(evento);
    ocupacoes.set(chave, [...(ocupacoes.get(chave) || []), evento]);
  }
  return ocupacoes;
};

const mesmaPessoa = (a, b) => a.reservaId === b.reservaId || (a.pacienteId !== null && a.pacienteId === b.pacienteId);

const listarVagas = (historicos, agora) => {
  const ocupacoes = agruparOcupacoes(historicos.flat());

  return historicos.flatMap(listarSaidas).flatMap((saida) => {
    const { dia, horario, em, oferecida, papel } = saida;
    const chave = chaveDoHorario(saida);
    const seguinte = (ocupacoes.get(chave) || []).filter(({ id }) => id > saida.id).sort((a, b) => a.id - b.id)[0];
    if (seguinte && mesmaPessoa(saida, seguinte)) return [];
    return [{
      chave, dia, oferecida,
      passou: horasAteConsulta(dia, horario, agora) <= 0,
      tardia: horasAteConsulta(dia, horario, em) < HORAS_MINIMAS_PARA_CANCELAR,
      peloProfissional: papel === 'profissional',
      minutosAteOcupar: seguinte ? minutosEntre(em, seguinte.em) : null,
    }];
  });
};

module.exports = { listarVagas, chaveDoHorario, minutosEntre };
