const DIAS_NA_SEMANA = 7;
const DIAS_PARA_CORRIGIR = 7;

const somarDias = (dia, quantidade) => {
  const data = new Date(`${dia}T00:00:00Z`);
  data.setUTCDate(data.getUTCDate() + quantidade);
  return data.toISOString().slice(0, 10);
};

const segundaDe = (dia) => somarDias(dia, -((new Date(`${dia}T00:00:00Z`).getUTCDay() + 6) % DIAS_NA_SEMANA));

// Primeiro instante em que o resultado dessa consulta não pode mais mudar os números da semana.
const fechamentoDaSemana = (dia) => new Date(`${somarDias(segundaDe(dia), DIAS_NA_SEMANA + DIAS_PARA_CORRIGIR)}T00:00:00`);

const listarSemanas = (inicio, fim) => {
  const semanas = [];
  for (let segunda = segundaDe(inicio); segunda <= fim; segunda = somarDias(segunda, DIAS_NA_SEMANA)) {
    semanas.push({ inicio: segunda, fim: somarDias(segunda, DIAS_NA_SEMANA - 1) });
  }
  return semanas;
};

module.exports = { somarDias, listarSemanas, fechamentoDaSemana };
