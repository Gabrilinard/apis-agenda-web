const { semAcentos } = require('./texto');

const ESPECIALIDADES_MEDICAS = new Set([
  'Clínico Geral', 'Oftalmologista', 'Cardiologista', 'Dermatologista', 'Pediatra', 'Ginecologista', 'Ortopedista',
  'Neurologista', 'Psiquiatra', 'Endocrinologista', 'Gastroenterologista', 'Urologista', 'Otorrinolaringologista',
  'Pneumologista', 'Reumatologista', 'Oncologista', 'Hematologista', 'Nefrologista', 'Anestesiologista', 'Radiologista',
  'Patologista', 'Medicina do Trabalho', 'Medicina Esportiva', 'Geriatra', 'Mastologista', 'Proctologista', 'Angiologista',
  'Cirurgião Geral', 'Cirurgião Plástico', 'Cirurgião Cardiovascular', 'Neurocirurgião', 'Cirurgião Pediátrico',
].map(semAcentos));

// tipoProfissional guarda, para médicos, a especialidade (ex: "Cardiologista") e, para os demais, a própria
// categoria (ex: "fisioterapeuta").
const categoriaDoTipo = (tipoProfissional) => {
  const tipo = semAcentos(tipoProfissional);
  return ESPECIALIDADES_MEDICAS.has(tipo) ? 'medico' : tipo;
};

module.exports = { categoriaDoTipo };
