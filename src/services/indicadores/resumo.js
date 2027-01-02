const { chaveDoHorario } = require('./vagas');

const MINUTOS_DA_RESPOSTA_RAPIDA = 60;

const mediana = (valores) => {
  if (!valores.length) return null;
  const ordenados = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(ordenados.length / 2);
  return ordenados.length % 2 ? ordenados[meio] : Math.round((ordenados[meio - 1] + ordenados[meio]) / 2);
};

const proporcao = (parte, todo) => ({ parte, todo, taxa: todo ? parte / todo : null });

const contarMotivos = (faltas) => faltas.reduce(
  (total, { motivo }) => ({ ...total, [motivo]: (total[motivo] || 0) + 1 }), {},
);

// Duas desistências seguidas no mesmo horário deixam um horário vazio, não dois.
const contarVaziosTardios = (vagas, consultas) => {
  const comResultado = new Set(consultas.map(chaveDoHorario));
  const vazios = vagas.filter(({ passou, tardia, peloProfissional, minutosAteOcupar, chave }) => (
    passou && tardia && !peloProfissional && minutosAteOcupar === null && !comResultado.has(chave)
  ));
  return new Set(vazios.map(({ chave }) => chave)).size;
};

const resumirVagas = (vagas) => {
  const oferecidas = vagas.filter(({ passou, oferecida }) => passou && oferecida);
  const tempos = oferecidas.map(({ minutosAteOcupar }) => minutosAteOcupar).filter((minutos) => minutos !== null);
  return { reaproveitadas: proporcao(tempos.length, oferecidas.length), minutosAteOcupar: mediana(tempos) };
};

const resumirUrgencias = (urgencias) => {
  const tempos = urgencias.map(({ minutosAteResposta }) => minutosAteResposta).filter((minutos) => minutos !== null);
  return {
    pedidos: urgencias.length,
    semResposta: urgencias.length - tempos.length,
    emAteUmaHora: proporcao(tempos.filter((minutos) => minutos <= MINUTOS_DA_RESPOSTA_RAPIDA).length, urgencias.length),
    minutosAteResposta: mediana(tempos),
  };
};

const resumir = ({ consultas, vagas, urgencias }) => {
  const com = (situacao) => consultas.filter((consulta) => consulta.situacao === situacao);
  const atendidas = com('atendida');
  const faltas = com('falta');
  const vaziosTardios = contarVaziosTardios(vagas, [...atendidas, ...faltas]);
  const avisadas = vagas.filter(({ oferecida, tardia, peloProfissional }) => oferecida && !tardia && !peloProfissional);
  const comResultado = atendidas.length + faltas.length;

  return {
    atendidas: atendidas.length,
    faltas: faltas.length,
    vaziosTardios,
    canceladasComAviso: com('canceladaComAviso').length + avisadas.length,
    semResultado: com('semResultado').length,
    taxaDeFaltas: proporcao(faltas.length, comResultado),
    horariosPerdidos: proporcao(faltas.length + vaziosTardios, comResultado + vaziosTardios),
    motivos: contarMotivos(faltas),
    vagas: resumirVagas(vagas),
    urgencias: resumirUrgencias(urgencias),
  };
};

module.exports = { resumir };
