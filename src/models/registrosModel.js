const { dbPromise } = require('../db');

const POR_VEZ = 10_000;

const CAMPOS = `id, nome, sobrenome, email, cpf, tipoProfissional, numeroConselho, ufRegiao, cidade,
  situacaoRegistro, origemVerificacao, verificadoEm, motivoRecusa`;

const existeNoCnes = async (chaves) => {
  if (!chaves.length) return false;
  const [linhas] = await dbPromise.query('SELECT 1 FROM registros_cnes WHERE chave IN (?) LIMIT 1', [chaves]);
  return linhas.length > 0;
};

// Monta a base nova ao lado e troca no fim, para a verificação nunca encontrar uma tabela pela metade.
const trocarBaseCnes = async (chaves) => {
  await dbPromise.query('DROP TABLE IF EXISTS registros_cnes_nova');
  await dbPromise.query('CREATE TABLE registros_cnes_nova LIKE registros_cnes');
  const emOrdem = [...chaves].sort(Buffer.compare);
  for (let i = 0; i < emOrdem.length; i += POR_VEZ) {
    const valores = emOrdem.slice(i, i + POR_VEZ).map((chave) => [chave]);
    await dbPromise.query('INSERT IGNORE INTO registros_cnes_nova (chave) VALUES ?', [valores]);
  }
  await dbPromise.query('DROP TABLE IF EXISTS registros_cnes_antiga');
  await dbPromise.query('RENAME TABLE registros_cnes TO registros_cnes_antiga, registros_cnes_nova TO registros_cnes');
  await dbPromise.query('DROP TABLE registros_cnes_antiga');
};

const buscarProfissional = async (id) => {
  const [[profissional]] = await dbPromise.query(
    `SELECT ${CAMPOS} FROM usuario WHERE id = ? AND tipoUsuario = 'profissional' LIMIT 1`, [id]
  );
  return profissional;
};

const listarPorSituacao = async (situacao) => {
  const [linhas] = await dbPromise.query(
    `SELECT ${CAMPOS} FROM usuario WHERE tipoUsuario = 'profissional' AND situacaoRegistro = ?
     ORDER BY COALESCE(verificadoEm, NOW()) DESC, id LIMIT 200`, [situacao]
  );
  return linhas;
};

const gravarSituacao = (id, { situacao, origem = null, por = null, motivo = null }) => dbPromise.query(
  `UPDATE usuario SET situacaoRegistro = ?, origemVerificacao = ?, verificadoPor = ?, motivoRecusa = ?,
     verificadoEm = IF(? IS NULL, NULL, NOW())
   WHERE id = ?`,
  [situacao, origem, por, motivo, origem, id]
);

const trocarNumero = (id, numero) => dbPromise.query('UPDATE usuario SET numeroConselho = ? WHERE id = ?', [numero, id]);

const ehAdministrador = async (id) => {
  const [[usuario]] = await dbPromise.query('SELECT administrador FROM usuario WHERE id = ? LIMIT 1', [id]);
  return Boolean(usuario?.administrador);
};

const emailsDosAdministradores = async () => {
  const [linhas] = await dbPromise.query('SELECT email FROM usuario WHERE administrador = 1');
  return linhas.map(({ email }) => email);
};

const definirAdministrador = async (email, valor) => {
  const [{ affectedRows }] = await dbPromise.query('UPDATE usuario SET administrador = ? WHERE email = ?', [valor ? 1 : 0, email]);
  return affectedRows > 0;
};

module.exports = {
  existeNoCnes, trocarBaseCnes, buscarProfissional, listarPorSituacao, gravarSituacao, trocarNumero,
  ehAdministrador, emailsDosAdministradores, definirAdministrador,
};
