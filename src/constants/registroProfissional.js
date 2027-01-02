const SITUACAO = { EM_VERIFICACAO: 'em_verificacao', VERIFICADO: 'verificado', RECUSADO: 'recusado' };
const ORIGEM = { CNES: 'cnes', MANUAL: 'manual' };

// "partes" separa o número digitado. Nos conselhos com UF o número se repete entre estados, então a UF faz parte dele.
const CONSELHOS = {
  medico: {
    formato: /^CRM\/[A-Z]{2} \d{4,6}$/i, exemplo: 'CRM/PI 425041',
    partes: /^(?<sigla>CRM)\/(?<uf>[A-Z]{2}) (?<numero>\d+)$/i,
  },
  dentista: {
    formato: /^CRO\/[A-Z]{2} \d{4,6}$/i, exemplo: 'CRO/SP 12345',
    partes: /^(?<sigla>CRO)\/(?<uf>[A-Z]{2}) (?<numero>\d+)$/i,
  },
  nutricionista: {
    formato: /^CRN-[1-9] \d{4,5}$/, exemplo: 'CRN-3 12345',
    partes: /^(?<sigla>CRN)-(?<regiao>\d) (?<numero>\d+)$/i,
  },
  fisioterapeuta: {
    formato: /^CREFITO-\d{1,2}\/\d{4,6}-[FT]$/i, exemplo: 'CREFITO-8/123456-F',
    partes: /^(?<sigla>CREFITO)-(?<regiao>\d{1,2})\/(?<numero>\d+)-(?<tipo>[FT])$/i,
  },
  fonoaudiologo: {
    formato: /^CRFa\/[A-Z]{2} \d{4,5}$/i, exemplo: 'CRFa/SP 12345',
    partes: /^(?<sigla>CRFa)\/[A-Z]{2} (?<numero>\d+)$/i,
  },
  psicologo: {
    formato: /^CRP \d{2}\/\d{4,6}$/, exemplo: 'CRP 06/12345',
    partes: /^(?<sigla>CRP) (?<regiao>\d{2})\/(?<numero>\d+)$/i,
  },
};

const FORMATO_LIVRE = /^[A-Za-z0-9 \\/-]{3,20}$/;

module.exports = { SITUACAO, ORIGEM, CONSELHOS, FORMATO_LIVRE };
