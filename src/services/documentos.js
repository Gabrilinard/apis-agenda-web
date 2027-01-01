const documentosModel = require('../models/documentosModel');
const { salvarArquivo, apagarArquivo, getFileUrl } = require('./armazenamento');
const { estaAberta } = require('../constants/statusReserva');
const { diaValido, formatarDataISO } = require('../utils/data');
const {
  TIPOS, TAMANHO_DA_DESCRICAO, DOCUMENTOS_POR_PACIENTE, DIAS_DE_ACESSO_APOS_CONSULTA,
} = require('../constants/documentos');

const recusar = (error, status = 400) => ({ recusa: { status, error } });

const limiteDeAcesso = () => {
  const data = new Date();
  data.setDate(data.getDate() - DIAS_DE_ACESSO_APOS_CONSULTA);
  return formatarDataISO(data);
};

// Há vínculo enquanto a consulta está em aberto ou foi feita há pouco. Cancelou, negou ou faltou: acabou.
const temVinculo = ({ status, dia }) => {
  const recente = !dia || String(dia).slice(0, 10) >= limiteDeAcesso();
  return recente && (estaAberta(status) || status === 'atendido');
};

const erroNosDados = ({ tipo, descricao, dataExame }) => {
  if (!TIPOS.includes(tipo)) return 'Escolha o tipo do exame.';
  if (tipo === 'outro' && !descricao) return 'Diga qual é o exame.';
  if (descricao.length > TAMANHO_DA_DESCRICAO) return `Use no máximo ${TAMANHO_DA_DESCRICAO} letras no nome do exame.`;
  if (!diaValido(dataExame)) return 'Informe a data do exame.';
  if (dataExame > formatarDataISO(new Date())) return 'A data do exame não pode ser no futuro.';
  return null;
};

const listarPasta = async (usuarioId) => {
  const [documentos, compartilhamentos] = await Promise.all([
    documentosModel.listar(usuarioId), documentosModel.listarCompartilhamentos(usuarioId),
  ]);
  const ativos = compartilhamentos.filter(temVinculo);
  return documentos.map((documento) => ({
    ...documento,
    compartilhadoCom: ativos
      .filter(({ documento_id: id }) => id === documento.id)
      .map(({ reserva_id: reservaId, dia, nome, sobrenome }) => ({ reservaId, dia, profissional: `${nome} ${sobrenome}` })),
  }));
};

const guardarDocumento = async (usuarioId, corpo, arquivoEnviado) => {
  const dados = { tipo: corpo.tipo, dataExame: corpo.dataExame, descricao: String(corpo.descricao || '').trim() };
  if (!arquivoEnviado) return recusar('Escolha o arquivo do exame.');
  const erro = erroNosDados(dados);
  if (erro) return recusar(erro);
  if (await documentosModel.contar(usuarioId) >= DOCUMENTOS_POR_PACIENTE) {
    return recusar('Sua pasta está cheia. Apague um exame antigo para guardar outro.', 409);
  }

  const arquivo = await salvarArquivo(arquivoEnviado);
  try {
    const descricao = dados.descricao || null;
    const id = await documentosModel.criar({ ...dados, descricao, usuarioId, arquivo });
    return { documento: { ...dados, id, descricao, compartilhadoCom: [] } };
  } catch (e) {
    await apagarArquivo(arquivo);
    throw e;
  }
};

const apagarDocumento = async (usuarioId, id) => {
  const documento = await documentosModel.buscar(id);
  if (documento?.usuario_id !== usuarioId) return recusar('Exame não encontrado.', 404);
  await documentosModel.apagar(documento.id);
  await apagarArquivo(documento.arquivo);
  return {};
};

const podeAbrir = async (documento, usuarioId) => (
  documento.usuario_id === usuarioId
  || (await documentosModel.reservasComAcesso(documento.id, usuarioId)).some(temVinculo)
);

const gerarLink = async (usuarioId, id) => {
  const documento = await documentosModel.buscar(id);
  if (!documento || !(await podeAbrir(documento, usuarioId))) return recusar('Exame não encontrado.', 404);
  return { url: await getFileUrl(documento.arquivo, usuarioId) };
};

const listarDaReserva = (reserva, usuarioId) => (
  reserva.usuario_id === usuarioId || temVinculo(reserva) ? documentosModel.listarDaReserva(reserva.id) : []
);

const escolherDaReserva = async (reserva, documentoIds) => {
  if (!Array.isArray(documentoIds) || !documentoIds.every(Number.isInteger)) return recusar('Lista de exames inválida.');
  if (!temVinculo(reserva)) return recusar('Esta consulta não aceita mais exames.', 409);

  const ids = [...new Set(documentoIds)];
  if (ids.length && await documentosModel.contarDoDono(ids, reserva.usuario_id) !== ids.length) {
    return recusar('Um dos exames não está mais na sua pasta. Atualize a página.', 404);
  }
  await documentosModel.deixarSomente(reserva.id, ids);
  await documentosModel.compartilhar(reserva.id, ids);
  return {};
};

module.exports = {
  listarPasta, guardarDocumento, apagarDocumento, gerarLink, listarDaReserva, escolherDaReserva,
  pararDeCompartilhar: documentosModel.pararDeCompartilhar,
};
