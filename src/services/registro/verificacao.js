const registrosModel = require('../../models/registrosModel');
const { SITUACAO, ORIGEM } = require('../../constants/registroProfissional');
const { categoriaDoTipo } = require('../../utils/categoriaProfissional');
const { emailRegistroPendente, emailRegistroDecidido } = require('../../emails/registro');
const { lerNumero } = require('./numeroConselho');
const { criarChave, meioDoCpf, nomeCurto } = require('./chave');

const chavesDoCadastro = ({ nome, sobrenome, cpf, tipoProfissional, numeroConselho }) => {
  const registro = lerNumero(categoriaDoTipo(tipoProfissional), numeroConselho);
  const curto = nomeCurto(`${nome} ${sobrenome}`);
  const cpfMeio = meioDoCpf(cpf);
  if (!registro || !curto || !cpfMeio) return [];
  const { conselho, uf, numeros } = registro;
  return numeros.map((numero) => criarChave({ conselho, uf, numero, cpfMeio, nome: curto }));
};

const conferirNoCnes = async (profissional) => registrosModel.existeNoCnes(chavesDoCadastro(profissional));

const avisarAdministradores = async (profissional) => {
  const emails = await registrosModel.emailsDosAdministradores();
  if (emails.length) await emailRegistroPendente(emails, profissional);
};

// Quem bate com o CNES é liberado na hora. Os outros esperam a conferência de um administrador.
const verificar = async (id) => {
  const profissional = await registrosModel.buscarProfissional(id);
  if (!profissional) return null;
  const encontrado = await conferirNoCnes(profissional);
  const situacao = encontrado ? SITUACAO.VERIFICADO : SITUACAO.EM_VERIFICACAO;
  await registrosModel.gravarSituacao(id, { situacao, origem: encontrado ? ORIGEM.CNES : null });
  if (!encontrado) avisarAdministradores(profissional).catch((e) => console.error('[registro] aviso:', e.message));
  return situacao;
};

// Falha aqui não pode derrubar o cadastro: sem situação gravada, a pessoa continua fora da busca.
const verificarAposCadastro = (id) => verificar(id).catch((e) => console.error('[registro] verificação:', e.message));

const mudouIdentidade = (antes, depois) => (
  nomeCurto(`${antes.nome} ${antes.sobrenome}`) !== nomeCurto(`${depois.nome} ${depois.sobrenome}`)
  || categoriaDoTipo(antes.tipoProfissional) !== categoriaDoTipo(depois.tipoProfissional)
);

// Sem isto, alguém verificado poderia trocar o nome ou a profissão e continuar com o registro aprovado.
const verificarSeMudou = async (antes) => {
  const depois = antes && await registrosModel.buscarProfissional(antes.id);
  if (depois && mudouIdentidade(antes, depois)) await verificar(antes.id);
};

const decidir = async (profissional, { aprovado, motivo = null }, administradorId) => {
  await registrosModel.gravarSituacao(profissional.id, {
    situacao: aprovado ? SITUACAO.VERIFICADO : SITUACAO.RECUSADO,
    origem: ORIGEM.MANUAL,
    por: administradorId,
    motivo: aprovado ? null : motivo,
  });
  emailRegistroDecidido(profissional, { aprovado, motivo }).catch((e) => console.error('[registro] e-mail:', e.message));
};

const conferirPendentes = async () => {
  const pendentes = await registrosModel.listarPorSituacao(SITUACAO.EM_VERIFICACAO);
  let liberados = 0;
  for (const profissional of pendentes) {
    if (!await conferirNoCnes(profissional)) continue;
    await registrosModel.gravarSituacao(profissional.id, { situacao: SITUACAO.VERIFICADO, origem: ORIGEM.CNES });
    liberados += 1;
  }
  return { liberados, aindaPendentes: pendentes.length - liberados };
};

const recusaPorRegistro = async (profissionalId, ehOProprio) => {
  const profissional = profissionalId && await registrosModel.buscarProfissional(profissionalId);
  if (!profissional || profissional.situacaoRegistro === SITUACAO.VERIFICADO) return null;
  return {
    status: 403,
    error: ehOProprio
      ? 'Seu registro profissional ainda não foi verificado. Você poderá marcar consultas depois disso.'
      : 'Este profissional ainda não está recebendo consultas.',
  };
};

module.exports = { verificar, verificarAposCadastro, verificarSeMudou, decidir, conferirPendentes, recusaPorRegistro };
