// Espelhado em fisiopilattes_2/src/utils/motivosFalta.js, que tem os textos da tela.
const MOTIVOS_FALTA = ['esqueceu', 'saude', 'trabalho_ou_estudo', 'transporte', 'nao_avisou', 'outro'];
const SEM_MOTIVO = 'nao_informado';

const motivoValido = (motivo) => motivo == null || motivo === '' || MOTIVOS_FALTA.includes(motivo);

module.exports = { MOTIVOS_FALTA, SEM_MOTIVO, motivoValido };
