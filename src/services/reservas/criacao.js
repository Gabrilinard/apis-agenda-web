const { promisify } = require('util');
const { dbPromise } = require('../../db');
const reservasModel = require('../../models/reservasModel');
const profissionaisModel = require('../../models/profissionaisModel');
const { TIPO } = require('../../constants/eventosReserva');
const { registrarAceite } = require('../presenca');
const { registrarEvento } = require('./eventos');
const { ehUrgente } = require('./triagem');
const { avisarNovaReserva } = require('./avisosNovaReserva');

const inserirReserva = promisify(reservasModel.createReserva);

const buscarProfissionalPeloNome = async (nomeCompleto) => {
  const [nome, ...sobrenome] = nomeCompleto.trim().split(' ');
  return profissionaisModel.findIdByNomeSobrenome(dbPromise, nome, sobrenome.join(' ')).catch(() => null);
};

const definirProfissional = async ({ profissional_id, nomeProfissional }, solicitante) => {
  if (profissional_id) return profissional_id;
  if (nomeProfissional) return buscarProfissionalPeloNome(nomeProfissional);
  return solicitante.tipo === 'profissional' ? solicitante.id : null;
};

// Na própria agenda, o profissional marca para um paciente (busca por CPF) e escolhe o status.
// Em qualquer outro caso quem pede é paciente: a reserva é dele e começa pendente.
const definirParticipantes = async (corpo, solicitante) => {
  const profissionalId = await definirProfissional(corpo, solicitante);
  const naPropriaAgenda = solicitante.tipo === 'profissional' && Number(profissionalId) === solicitante.id;
  return {
    profissional_id: profissionalId,
    usuario_id: naPropriaAgenda ? (corpo.usuario_id || null) : solicitante.id,
    status: naPropriaAgenda ? (corpo.status || 'pendente') : 'pendente',
    naPropriaAgenda,
  };
};

const criarReserva = async (corpo, participantes, { arquivoUrgencia, alertasTriagem, solicitanteId }) => {
  const { naPropriaAgenda, ...dono } = participantes;
  const dados = {
    ...corpo,
    ...dono,
    is_urgente: ehUrgente(corpo),
    arquivo_urgencia: arquivoUrgencia,
    alertas_triagem: alertasTriagem,
  };

  const { insertId } = await inserirReserva(dados);
  await registrarEvento({
    reservaId: insertId, tipo: TIPO.CRIADA, para: dados.status,
    ator: { id: solicitanteId, papel: naPropriaAgenda ? 'profissional' : 'paciente' },
  });
  if (dados.status === 'confirmado') {
    await registrarAceite(insertId, dados.dia, dados.horario).catch((e) => console.error('[presenca automatica]', e.message));
  }

  avisarNovaReserva({ reservaId: insertId, dados, solicitanteId, pedidoDoPaciente: !naPropriaAgenda })
    .catch((e) => console.error('[nova reserva avisos]', e.message));
  return insertId;
};

module.exports = { definirParticipantes, criarReserva };
