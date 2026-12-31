const bloqueiosModel = require('../models/bloqueiosAgendaModel');
const { diaValido, formatarDataISO, formatarDataBR } = require('../utils/data');

const MAXIMO_DE_DIAS = 366;
const TAMANHO_DO_MOTIVO = 150;
const DIA_MS = 24 * 60 * 60 * 1000;

const hojeISO = () => formatarDataISO(new Date());
const somenteDia = (dia) => String(dia || '').split('T')[0];
const recusar = (status, error) => ({ recusa: { status, error } });

const porExtenso = ({ inicio, fim }) => (
  inicio === fim ? `em ${formatarDataBR(inicio)}` : `de ${formatarDataBR(inicio)} a ${formatarDataBR(fim)}`
);

const erroNoPeriodo = ({ inicio, fim }) => {
  if (!diaValido(inicio) || !diaValido(fim)) return 'Informe o primeiro e o último dia do bloqueio.';
  if (fim < inicio) return 'O último dia não pode ser antes do primeiro.';
  if (inicio < hojeISO()) return 'O bloqueio não pode começar em um dia que já passou.';
  if ((new Date(fim) - new Date(inicio)) / DIA_MS >= MAXIMO_DE_DIAS) return 'O bloqueio pode ter no máximo 1 ano.';
  return null;
};

const bloquearPeriodo = async (profissionalId, { inicio, fim, motivo }) => {
  const erro = erroNoPeriodo({ inicio, fim });
  if (erro) return recusar(400, erro);

  const existente = await bloqueiosModel.buscarNoPeriodo(profissionalId, inicio, fim);
  if (existente) return recusar(409, `Sua agenda já está fechada ${porExtenso(existente)}. Remova esse bloqueio para mudar as datas.`);

  const motivoLimpo = String(motivo || '').trim().slice(0, TAMANHO_DO_MOTIVO) || null;
  return { id: await bloqueiosModel.criar({ profissionalId, inicio, fim, motivo: motivoLimpo }) };
};

// Fechar a agenda não cancela o que já foi marcado: o profissional vê essas consultas e decide.
const listarBloqueios = async (profissionalId) => {
  const hoje = hojeISO();
  const bloqueios = await bloqueiosModel.listarAtivos([profissionalId], hoje);
  return Promise.all(bloqueios.map(async ({ id, inicio, fim, motivo }) => ({
    id, inicio, fim, motivo,
    consultas: await bloqueiosModel.listarConsultasAbertas(profissionalId, inicio < hoje ? hoje : inicio, fim),
  })));
};

// Os pacientes veem só as datas: o motivo é particular do profissional.
const incluirAgendaFechada = async (profissionais) => {
  if (!profissionais.length) return profissionais;
  const bloqueios = await bloqueiosModel.listarAtivos(profissionais.map(({ id }) => id), hojeISO());
  return profissionais.map((profissional) => ({
    ...profissional,
    agendaFechada: bloqueios
      .filter((bloqueio) => bloqueio.profissional_id === profissional.id)
      .map(({ inicio, fim }) => ({ inicio, fim })),
  }));
};

const recusaPorAgendaFechada = async (profissionalId, diaPedido) => {
  if (!profissionalId) return null;
  const dia = somenteDia(diaPedido);
  if (!diaValido(dia)) return { status: 400, error: 'Escolha um dia válido para a consulta.' };

  const bloqueio = await bloqueiosModel.buscarNoPeriodo(profissionalId, dia, dia);
  return bloqueio && { status: 409, error: `A agenda deste profissional está fechada ${porExtenso(bloqueio)}. Escolha outro dia.` };
};

module.exports = {
  bloquearPeriodo, listarBloqueios, removerBloqueio: bloqueiosModel.remover, incluirAgendaFechada, recusaPorAgendaFechada,
};
