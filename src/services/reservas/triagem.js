const { VERSAO, SINTOMAS } = require('../../constants/sintomasAlerta');

const MENSAGEM_EMERGENCIA = 'Ligue 192 (SAMU) agora. O que você marcou pode ser uma emergência e não deve esperar uma consulta.';
const MENSAGEM_APOIO = 'Ligue 188 (CVV) para conversar com alguém agora, de graça e a qualquer hora. Se houver perigo imediato, ligue 192 (SAMU).';
const MENSAGEM_SEM_RESPOSTAS = 'Responda aos sintomas de alerta antes de enviar a urgência. Se a pergunta não apareceu, atualize a página.';

const ehUrgente = ({ is_urgente }) => is_urgente === true || is_urgente === 'true';

// Em envio com arquivo, o JSON chega como texto.
const lerRespostas = (valor) => {
  if (typeof valor !== 'string') return valor?.respostas;
  try {
    return JSON.parse(valor)?.respostas;
  } catch {
    return null;
  }
};

const avaliarTriagem = (corpo) => {
  const respostas = lerRespostas(corpo.alertas_triagem) || {};
  const marcados = SINTOMAS.filter((sintoma) => respostas[sintoma] === true);

  if (marcados.length) {
    const soApoio = marcados.every((sintoma) => sintoma === 'risco_de_se_machucar');
    return { recusa: { status: 422, corpo: { error: soApoio ? MENSAGEM_APOIO : MENSAGEM_EMERGENCIA, emergencia: true } } };
  }
  if (!SINTOMAS.every((sintoma) => respostas[sintoma] === false)) {
    return { recusa: { status: 400, corpo: { error: MENSAGEM_SEM_RESPOSTAS } } };
  }
  return { alertas: { versao: VERSAO, respostas: Object.fromEntries(SINTOMAS.map((sintoma) => [sintoma, false])) } };
};

module.exports = { ehUrgente, avaliarTriagem };
