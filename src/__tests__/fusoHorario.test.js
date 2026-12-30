// Passo 1.7: dia e horário valem na hora de Brasília, mesmo com o servidor em outro fuso.
const { execFileSync } = require('child_process');
const path = require('path');

const RAIZ = path.join(__dirname, '../..');
const rodarEmUTC = (codigo) => JSON.parse(execFileSync(process.execPath, ['-e', codigo], {
  cwd: RAIZ, encoding: 'utf8', env: { ...process.env, TZ: 'UTC' },
}));

test('o servidor assume a hora de Brasília mesmo rodando em UTC', () => {
  const horas = rodarEmUTC(`
    const instante = new Date('2099-06-10T02:30:00Z');
    const antes = instante.getHours();
    require('./src/config');
    const { formatarDataISO } = require('./src/utils/data');
    const { horasAteConsulta } = require('./src/services/presenca');
    console.log(JSON.stringify({
      antes,
      depois: instante.getHours(),
      dia: formatarDataISO(instante),
      faltam: horasAteConsulta('2099-06-10', '09:00', instante),
    }));
    process.exit();
  `);
  expect(horas).toEqual({ antes: 2, depois: 23, dia: '2099-06-09', faltam: 9.5 });
});

test('toda conexão nova com o banco recebe o fuso de Brasília', () => {
  jest.isolateModules(() => {
    const on = jest.fn();
    const createPool = jest.fn(() => ({ on, promise: () => ({}) }));
    jest.doMock('mysql2', () => ({ createPool }));
    require('../db');

    expect(createPool).toHaveBeenCalledWith(expect.objectContaining({ timezone: '-03:00' }));
    const [evento, aoConectar] = on.mock.calls[0];
    const conexao = { query: jest.fn() };
    aoConectar(conexao);
    expect(evento).toBe('connection');
    expect(conexao.query).toHaveBeenCalledWith('SET time_zone = ?', ['-03:00'], expect.any(Function));
  });
});
