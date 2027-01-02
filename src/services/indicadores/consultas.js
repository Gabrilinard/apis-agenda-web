const { SEM_MOTIVO } = require('../../constants/motivosFalta');
const { fechamentoDaSemana } = require('./semanas');

const RESULTADO = { atendido: 'atendida', ausente: 'falta' };

const ehResultado = ({ para }) => Boolean(RESULTADO[para]);

const resultadoNoPrazo = (evento) => !ehResultado(evento) || !evento.dia || evento.em < fechamentoDaSemana(evento.dia);

const classificar = ({ para, de, papel }, dia, hoje) => {
  if (RESULTADO[para]) return RESULTADO[para];
  if (para === 'confirmado' && dia < hoje) return 'semResultado';
  // Quem já tinha liberado o horário é contado pela vaga.
  if (para === 'cancelado' && papel === 'paciente' && de !== 'liberado') return 'canceladaComAviso';
  return null;
};

const listarConsultas = (historicos, hoje) => historicos.flatMap((eventos) => {
  const ultimo = eventos.findLast(({ para }) => para);
  const comHorario = eventos.findLast(({ dia }) => dia);
  const situacao = ultimo && comHorario && classificar(ultimo, comHorario.dia, hoje);
  if (!situacao) return [];
  const { dia, horario } = comHorario;
  return [{ dia, horario, situacao, motivo: situacao === 'falta' ? ultimo.motivo || SEM_MOTIVO : null }];
});

module.exports = { listarConsultas, resultadoNoPrazo };
