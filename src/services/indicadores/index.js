const reservaEventosModel = require('../../models/reservaEventosModel');
const bloqueiosAgendaModel = require('../../models/bloqueiosAgendaModel');
const { diaValido, formatarDataISO } = require('../../utils/data');
const { listarSemanas, fechamentoDaSemana, somarDias } = require('./semanas');
const { listarConsultas, resultadoNoPrazo } = require('./consultas');
const { listarVagas } = require('./vagas');
const { listarUrgencias } = require('./urgencias');
const { resumir } = require('./resumo');

const MAXIMO_DE_DIAS = 366;

const validarPeriodo = ({ inicio, fim }, hoje) => {
  if (!diaValido(inicio) || !diaValido(fim)) return 'Informe o primeiro e o último dia do período.';
  if (inicio > fim) return 'O primeiro dia precisa vir antes do último.';
  if (inicio > hoje) return 'O período precisa começar até hoje.';
  if (fim > somarDias(inicio, MAXIMO_DE_DIAS)) return 'Escolha um período de até um ano.';
  return null;
};

const agruparPorReserva = (eventos) => {
  const historicos = new Map();
  for (const evento of eventos) {
    if (!historicos.has(evento.reservaId)) historicos.set(evento.reservaId, []);
    historicos.get(evento.reservaId).push(evento);
  }
  return [...historicos.values()];
};

const estaFechado = (bloqueios) => ({ dia }) => bloqueios.some(({ inicio, fim }) => dia >= inicio && dia <= fim);

const calcular = (eventos, bloqueios, { inicio, fim }, agora = new Date()) => {
  const hoje = formatarDataISO(agora);
  const historicos = agruparPorReserva(eventos.filter(resultadoNoPrazo));
  const fechado = estaFechado(bloqueios);
  const registros = {
    consultas: listarConsultas(historicos, hoje).filter((consulta) => !fechado(consulta)),
    vagas: listarVagas(historicos, agora).filter((vaga) => !fechado(vaga)),
    urgencias: listarUrgencias(historicos),
  };
  const resumirEntre = (de, ate) => resumir(Object.fromEntries(Object.entries(registros).map(
    ([nome, lista]) => [nome, lista.filter(({ dia }) => dia >= de && dia <= ate)],
  )));

  const semanas = listarSemanas(inicio, fim < hoje ? fim : hoje);
  return {
    semanas: semanas.map((semana) => ({
      ...semana, aberta: agora < fechamentoDaSemana(semana.inicio), ...resumirEntre(semana.inicio, semana.fim),
    })),
    total: resumirEntre(semanas[0].inicio, semanas.at(-1).fim),
  };
};

const buscarIndicadores = async (profissionalId, periodo) => {
  const erro = validarPeriodo(periodo, formatarDataISO(new Date()));
  if (erro) return { erro };
  const [eventos, bloqueios] = await Promise.all([
    reservaEventosModel.listarDoProfissional(profissionalId),
    bloqueiosAgendaModel.listarAtivos([profissionalId], somarDias(periodo.inicio, -6)),
  ]);
  return { indicadores: calcular(eventos, bloqueios, periodo) };
};

module.exports = { buscarIndicadores, calcular };
