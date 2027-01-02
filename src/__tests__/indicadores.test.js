// Os números do estudo: cada regra da conta tem um caso aqui.
const { calcular } = require('../services/indicadores');

const AGORA = new Date('2027-03-17T12:00:00'); // quarta-feira
const SEGUNDA = '2027-03-01';
const PERIODO = { inicio: SEGUNDA, fim: '2027-03-07' };

let proximoId;
beforeEach(() => { proximoId = 1; });

const evento = (reservaId, tipo, para, em, extra = {}) => ({
  id: proximoId++, reservaId, pacienteId: reservaId, tipo, de: null, para, papel: 'paciente',
  motivo: null, urgente: 0, dia: '2027-03-03', horario: '09:00', em: new Date(em), ...extra,
});
const confirmada = (id, extra) => evento(id, 'confirmada', 'confirmado', '2027-02-20T10:00:00', { papel: 'profissional', ...extra });
const resultado = (id, para, extra) => evento(id, para, para, '2027-03-04T10:00:00', { papel: 'profissional', ...extra });
const liberada = (id, em, extra) => evento(id, 'liberada', 'liberado', em, { de: 'confirmado', ...extra });
const cancelada = (id, extra) => evento(id, 'cancelada', 'cancelado', '2027-02-22T10:00:00', { de: 'confirmado', ...extra });
const NA_VESPERA = '2027-03-02T10:00:00';
const COM_AVISO = '2027-02-25T10:00:00';

const total = (eventos, { bloqueios = [], periodo = PERIODO, agora = AGORA } = {}) => calcular(eventos, bloqueios, periodo, agora).total;
const repetir = (quantidade, criar) => Array.from({ length: quantidade }, (_, i) => criar(i)).flat();
const horarioDe = (i) => ({ horario: `${String(8 + (i % 10)).padStart(2, '0')}:00`, dia: i < 10 ? '2027-03-03' : '2027-03-04' });

const semanaCom = (atendidas, faltas, vazios) => repetir(atendidas + faltas + vazios, (i) => {
  const extra = horarioDe(i);
  if (i < atendidas) return [confirmada(i, extra), resultado(i, 'atendido', { ...extra, em: new Date('2027-03-05T10:00:00') })];
  if (i < atendidas + faltas) return [confirmada(i, extra), resultado(i, 'ausente', { ...extra, em: new Date('2027-03-05T10:00:00') })];
  return [confirmada(i, extra), liberada(i, '2027-03-02T20:00:00', { ...extra, papel: 'sistema' })];
});

describe('taxa de faltas e horários perdidos', () => {
  test.each([
    ['antes', 14, 4, 2, 4 / 18, 6 / 20],
    ['taxa cai, mas perde o mesmo', 14, 1, 5, 1 / 15, 6 / 20],
    ['melhora de verdade', 17, 1, 2, 1 / 18, 3 / 20],
  ])('%s', (_nome, atendidas, faltas, vazios, taxa, perdidos) => {
    const resumo = total(semanaCom(atendidas, faltas, vazios));
    expect(resumo).toMatchObject({ atendidas, faltas, vaziosTardios: vazios });
    expect(resumo.taxaDeFaltas.taxa).toBeCloseTo(taxa);
    expect(resumo.horariosPerdidos.taxa).toBeCloseTo(perdidos);
  });

  test('sem consultas, não há taxa', () => {
    expect(total([]).taxaDeFaltas).toEqual({ parte: 0, todo: 0, taxa: null });
  });

  test('vale o último resultado', () => {
    expect(total([confirmada(1), resultado(1, 'ausente', { motivo: 'saude' }), resultado(1, 'atendido')]))
      .toMatchObject({ atendidas: 1, faltas: 0, motivos: {} });
  });

  test('correção depois de 7 dias do fim da semana não muda o número', () => {
    const corrigir = (em) => total([confirmada(1), resultado(1, 'ausente'), resultado(1, 'atendido', { em: new Date(em) })]);
    expect(corrigir('2027-03-14T23:59:00')).toMatchObject({ atendidas: 1, faltas: 0 });
    expect(corrigir('2027-03-15T00:00:00')).toMatchObject({ atendidas: 0, faltas: 1 });
  });

  test('o total soma as semanas em vez de tirar a média das taxas', () => {
    const outraSemana = { dia: '2027-03-09', em: new Date('2027-03-10T10:00:00') };
    const eventos = [
      ...repetir(9, (i) => resultado(i, 'atendido', horarioDe(i))), resultado(20, 'ausente', { horario: '20:00' }), resultado(30, 'ausente', outraSemana),
    ];
    const { semanas, total: geral } = calcular(eventos, [], { inicio: SEGUNDA, fim: '2027-03-14' }, AGORA);
    expect(semanas.map(({ taxaDeFaltas }) => taxaDeFaltas.taxa)).toEqual([0.1, 1]);
    expect(geral.taxaDeFaltas).toEqual({ parte: 2, todo: 11, taxa: 2 / 11 });
  });
});

describe('o que conta como o quê', () => {
  test('confirmada que já passou fica sem resultado; a de hoje ainda não', () => {
    const periodo = { inicio: SEGUNDA, fim: '2027-03-21' };
    expect(total([confirmada(1), confirmada(2, { dia: '2027-03-17' })], { periodo }).semResultado).toBe(1);
  });

  test('cancelar ou liberar com 48 horas é aviso; quem liberou e depois cancelou conta uma vez', () => {
    const resumo = total([confirmada(1), cancelada(1), liberada(2, COM_AVISO), cancelada(2, { de: 'liberado' })]);
    expect(resumo).toMatchObject({ canceladasComAviso: 2, vaziosTardios: 0 });
  });

  test('o que o profissional cancelou, negou ou liberou fica fora', () => {
    const resumo = total([cancelada(1, { papel: 'profissional' }), liberada(2, NA_VESPERA, { papel: 'profissional' })]);
    expect(resumo).toMatchObject({ canceladasComAviso: 0, vaziosTardios: 0, semResultado: 0 });
  });

  test('a mesma vaga liberada duas vezes é um horário vazio só', () => {
    expect(total([liberada(1, NA_VESPERA), liberada(2, '2027-03-02T15:00:00')]).vaziosTardios).toBe(1);
  });

  test('quem aceita uma vaga em cima da hora deixa vazio o horário que tinha', () => {
    const novo = { dia: '2027-03-02', horario: '16:00' };
    expect(total([confirmada(1), evento(1, 'vaga_aceita', 'confirmado', NA_VESPERA, { de: 'confirmado', ...novo }), resultado(1, 'atendido', novo)]))
      .toMatchObject({ atendidas: 1, vaziosTardios: 1, vagas: { reaproveitadas: { todo: 0 } } });
  });

  test('dias com a agenda fechada ficam fora', () => {
    const bloqueios = [{ inicio: '2027-03-03', fim: '2027-03-03' }];
    expect(total([resultado(1, 'ausente'), liberada(2, NA_VESPERA, { horario: '10:00' })], { bloqueios }))
      .toMatchObject({ faltas: 0, vaziosTardios: 0 });
  });

  test('conta os motivos das faltas e separa as sem motivo', () => {
    const eventos = [resultado(1, 'ausente', { motivo: 'saude' }), resultado(2, 'ausente', { motivo: 'saude' }), resultado(3, 'ausente')];
    expect(total(eventos).motivos).toEqual({ saude: 2, nao_informado: 1 });
  });
});

describe('vagas', () => {
  test('outro paciente ocupa: conta como reaproveitada, com o tempo até ocupar', () => {
    const resumo = total([
      confirmada(1), liberada(1, NA_VESPERA), confirmada(2, { em: new Date('2027-03-02T10:45:00'), horario: '9:00' }), resultado(2, 'atendido'),
    ]);
    expect(resumo.vagas).toEqual({ reaproveitadas: { parte: 1, todo: 1, taxa: 1 }, minutosAteOcupar: 45 });
    expect(resumo).toMatchObject({ vaziosTardios: 0, atendidas: 1 });
  });

  test('quem liberou remarca para outro dia: a vaga antiga continua contada no dia dela', () => {
    const novoDia = evento(1, 'remarcada', 'pendente', '2027-03-02T11:00:00', { dia: '2027-03-25' });
    expect(total([confirmada(1), liberada(1, NA_VESPERA), novoDia])).toMatchObject({ vaziosTardios: 1, vagas: { reaproveitadas: { parte: 0, todo: 1 } } });
  });

  test('quem liberou comparece assim mesmo: a vaga sai da conta', () => {
    expect(total([confirmada(1), liberada(1, NA_VESPERA), resultado(1, 'atendido')]))
      .toMatchObject({ atendidas: 1, vaziosTardios: 0, vagas: { reaproveitadas: { todo: 0 } } });
  });

  test('vaga de um horário que ainda não passou não entra', () => {
    const futura = { dia: '2027-03-18' };
    const periodo = { inicio: SEGUNDA, fim: '2027-03-21' };
    expect(total([liberada(1, '2027-03-17T10:00:00', futura)], { periodo })).toMatchObject({ vaziosTardios: 0, vagas: { reaproveitadas: { todo: 0 } } });
  });
});

describe('urgências', () => {
  const pedido = (id, extra) => evento(id, 'criada', 'pendente', '2027-03-06T22:00:00', { urgente: 1, dia: null, horario: null, ...extra });
  const resposta = (id, em, extra) => evento(id, 'confirmada', 'confirmado', em, { papel: 'profissional', dia: '2027-03-30', ...extra });

  test('conta do pedido até a resposta do profissional', () => {
    const resumo = total([
      pedido(1), pedido(2), pedido(3), pedido(4, { papel: 'profissional' }),
      resposta(1, '2027-03-06T22:20:00'), resposta(2, '2027-03-07T00:00:00'),
      evento(3, 'negada', 'negado', '2027-03-06T22:05:00', { papel: 'sistema' }),
    ]);
    expect(resumo.urgencias).toEqual({
      pedidos: 3, semResposta: 1, emAteUmaHora: { parte: 1, todo: 3, taxa: 1 / 3 }, minutosAteResposta: 70,
    });
  });
});

test('as semanas vão de segunda a domingo, sem futuro, e avisam quais ainda podem mudar', () => {
  const { semanas } = calcular([], [], { inicio: '2027-03-04', fim: '2027-12-31' }, AGORA);
  expect(semanas.map(({ inicio, fim, aberta }) => [inicio, fim, aberta])).toEqual([
    ['2027-03-01', '2027-03-07', false], ['2027-03-08', '2027-03-14', true], ['2027-03-15', '2027-03-21', true],
  ]);
});
