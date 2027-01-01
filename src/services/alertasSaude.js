const formulariosModel = require('../models/formulariosModel');
const { serializeFormulario } = require('../serializers/formularioSerializer');
const { estaAberta } = require('../constants/statusReserva');

const NENHUMA = 'Nenhuma';
// Uma gravidez informada há mais tempo que isso já terminou: volta a ser "não informada".
const DIAS_DE_VALIDADE_DA_GESTACAO = 300;
const DIA_MS = 24 * 60 * 60 * 1000;

const informado = (detalhe = null) => ({ situacao: 'sim', detalhe: detalhe || null });
const NEGADO = { situacao: 'nao' };

const deSimNao = (resposta, detalhe) => {
  if (resposta === 'sim') return informado(detalhe);
  return resposta === 'nao' ? NEGADO : null;
};

// As respostas mudaram de lugar no passo 3.1, e os formulários antigos continuam valendo.
const lerAnticoagulante = ({ saudeGeral, odontologia }) => (
  deSimNao(saudeGeral.anticoagulantes, saudeGeral.anticoagulantesDetalhe)
  || deSimNao(odontologia.anticoagulantes, odontologia.anticoagulantesDetalhe)
);

const lerProtese = ({ saudeGeral: { proteses } }) => {
  if (!Array.isArray(proteses) || !proteses.length) return null;
  const quais = proteses.filter((protese) => protese !== NENHUMA);
  return quais.length ? informado(quais.join(', ')) : NEGADO;
};

const lerAlergia = ({ saudeGeral, odontologia, medicamentosAlergias }) => {
  const respostas = [
    deSimNao(saudeGeral.alergias, saudeGeral.alergiasDetalhe),
    deSimNao(odontologia.alergiaAnestesia, `anestesia ${odontologia.alergiaAnestesiaDetalhe || ''}`.trim()),
    deSimNao(medicamentosAlergias.alergiaMedicamento, medicamentosAlergias.alergiaMedicamentoDetalhe),
  ].filter(Boolean);
  const alergias = respostas.filter(({ situacao }) => situacao === 'sim');
  if (alergias.length) return informado(alergias.map(({ detalhe }) => detalhe).filter(Boolean).join(', '));
  // Dizer que não tem alergia a anestesia não responde sobre as outras.
  return saudeGeral.alergias === 'nao' || medicamentosAlergias.alergiaMedicamento === 'nao' ? NEGADO : null;
};

const lerGestacao = ({ saudeGeral: { gestacao, gestacaoDetalhe } }, informadoEm) => {
  if (!gestacao || Date.now() - new Date(informadoEm).getTime() > DIAS_DE_VALIDADE_DA_GESTACAO * DIA_MS) return null;
  if (gestacao === 'sim') return informado(gestacaoDetalhe);
  return gestacao === 'talvez' ? informado('talvez, ainda não sabe') : NEGADO;
};

const LEITORES = {
  anticoagulante: lerAnticoagulante, protese: lerProtese, alergia: lerAlergia, gestacao: lerGestacao,
};

const extrairAlertas = (formulario) => {
  const conteudo = serializeFormulario(formulario).conteudo || {};
  const grupos = {
    saudeGeral: conteudo.saudeGeral || {},
    odontologia: conteudo.odontologia || {},
    medicamentosAlergias: conteudo.medicamentosAlergias || {},
  };
  const respostas = Object.entries(LEITORES).map(([tipo, ler]) => ({ tipo, ...ler(grupos, formulario.updated_at) }));
  return {
    reservaId: formulario.reserva_id,
    informadoEm: formulario.updated_at,
    itens: respostas.filter(({ situacao }) => situacao === 'sim').map(({ tipo, detalhe }) => ({ tipo, detalhe })),
    naoInformados: respostas.filter(({ situacao }) => !situacao).map(({ tipo }) => tipo),
  };
};

const respondeuAlgo = ({ naoInformados }) => naoInformados.length < Object.keys(LEITORES).length;

// Usa o formulário da própria consulta. Sem ele (numa urgência, por exemplo), vale o mais novo
// que o mesmo paciente já enviou a este profissional.
const escolherAlertas = (reserva, alertasDoPaciente = []) => {
  const escolhido = alertasDoPaciente.find(({ reservaId }) => reservaId === reserva.id) || alertasDoPaciente[0];
  if (!escolhido) return null;
  const { reservaId, ...alertas } = escolhido;
  return { ...alertas, deOutraConsulta: reservaId !== reserva.id };
};

const comAlertas = async (reservas, profissionalId) => {
  const pacientes = [...new Set(reservas.filter(({ status }) => estaAberta(status)).map(({ usuario_id: id }) => id))];
  if (!pacientes.length) return reservas;

  const alertasPorPaciente = {};
  (await formulariosModel.listarDosPacientes(profissionalId, pacientes)).forEach((formulario) => {
    const alertas = extrairAlertas(formulario);
    if (respondeuAlgo(alertas)) (alertasPorPaciente[formulario.usuario_id] ||= []).push(alertas);
  });

  return reservas.map((reserva) => (
    estaAberta(reserva.status) ? { ...reserva, alertas_saude: escolherAlertas(reserva, alertasPorPaciente[reserva.usuario_id]) } : reserva
  ));
};

module.exports = { comAlertas };
