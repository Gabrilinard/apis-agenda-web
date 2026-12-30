// Passo 1.5: vaga cuja data passou vira expirada e os avisos pendentes dela são encerrados.
jest.mock('../models/vagasVencidasModel');
jest.mock('../models/reservaEventosModel');

const vagasVencidasModel = require('../models/vagasVencidasModel');
const reservaEventosModel = require('../models/reservaEventosModel');
const { checkVagasVencidas } = require('../jobs/expirarVagas');

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  vagasVencidasModel.listarVagasVencidas.mockResolvedValue([{ id: 10 }, { id: 11 }]);
  vagasVencidasModel.setExpirado.mockResolvedValue(true);
  vagasVencidasModel.listarNotificacoesVencidas.mockResolvedValue([{ id: 70 }, { id: 71 }]);
  vagasVencidasModel.expirarNotificacoes.mockResolvedValue(undefined);
});
afterEach(() => jest.restoreAllMocks());

const evento = (reservaId) => ({
  reservaId, tipo: 'expirada', de: 'liberado', para: 'expirado', ator: { id: null, papel: 'sistema' },
});

test('expira cada vaga vencida, registra o evento e encerra os avisos', async () => {
  await checkVagasVencidas();
  expect(reservaEventosModel.criar.mock.calls).toEqual([[evento(10)], [evento(11)]]);
  expect(vagasVencidasModel.expirarNotificacoes).toHaveBeenCalledWith([70, 71]);
});

test('não registra evento se a vaga foi preenchida nesse meio-tempo', async () => {
  vagasVencidasModel.setExpirado.mockImplementation(async (id) => id === 11);
  await checkVagasVencidas();
  expect(reservaEventosModel.criar.mock.calls).toEqual([[evento(11)]]);
});

test('erro nas vagas não impede de encerrar os avisos', async () => {
  vagasVencidasModel.listarVagasVencidas.mockRejectedValue(new Error('erro de banco'));
  await expect(checkVagasVencidas()).resolves.toBeUndefined();
  expect(vagasVencidasModel.expirarNotificacoes).toHaveBeenCalledWith([70, 71]);
});
