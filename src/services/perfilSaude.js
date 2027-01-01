const perfilSaudeModel = require('../models/perfilSaudeModel');
const { TEXTOS, LISTAS, TAMANHO_DO_TEXTO, TAMANHO_DA_OPCAO, OPCOES_POR_LISTA } = require('../constants/perfilSaude');

const recusar = (error) => ({ recusa: { status: 400, error } });

const textoValido = (valor, maximo) => typeof valor === 'string' && valor.length <= maximo;
const listaValida = (valor) => (
  Array.isArray(valor) && valor.length <= OPCOES_POR_LISTA && valor.every((opcao) => textoValido(opcao, TAMANHO_DA_OPCAO))
);

const respostaValida = ([pergunta, valor]) => {
  if (TEXTOS.includes(pergunta)) return textoValido(valor, TAMANHO_DO_TEXTO);
  return LISTAS.includes(pergunta) && listaValida(valor);
};

const respostasValidas = (respostas) => {
  if (!respostas || typeof respostas !== 'object' || Array.isArray(respostas)) return false;
  const entradas = Object.entries(respostas);
  return entradas.length > 0 && entradas.every(respostaValida);
};

// Conforme a versão do banco, a coluna JSON chega como texto.
const lerRespostas = (respostas) => (typeof respostas === 'string' ? JSON.parse(respostas) : respostas);

const buscarPerfil = async (usuarioId) => {
  const perfil = await perfilSaudeModel.buscar(usuarioId);
  return perfil && { respostas: lerRespostas(perfil.respostas), atualizadoEm: perfil.atualizado_em };
};

const salvarPerfil = async (usuarioId, { respostas, consentimento }) => {
  if (consentimento !== true) return recusar('Para guardar suas respostas de saúde, é preciso autorizar.');
  if (!respostasValidas(respostas)) return recusar('Há uma resposta de saúde inválida. Confira e tente de novo.');

  await perfilSaudeModel.salvar(usuarioId, respostas);
  return { perfil: await buscarPerfil(usuarioId) };
};

module.exports = { buscarPerfil, salvarPerfil, apagarPerfil: perfilSaudeModel.apagar };
