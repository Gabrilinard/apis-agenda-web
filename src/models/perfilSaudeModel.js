const { dbPromise } = require('../db');

const buscar = async (usuarioId) => {
  const [[perfil]] = await dbPromise.query(
    'SELECT respostas, atualizado_em FROM perfil_saude WHERE usuario_id = ?',
    [usuarioId],
  );
  return perfil || null;
};

const salvar = async (usuarioId, respostas) => {
  await dbPromise.query(
    `INSERT INTO perfil_saude (usuario_id, respostas, consentimento_em, atualizado_em)
     VALUES (?, ?, NOW(), NOW())
     ON DUPLICATE KEY UPDATE respostas = VALUES(respostas), atualizado_em = NOW()`,
    [usuarioId, JSON.stringify(respostas)],
  );
};

const apagar = async (usuarioId) => {
  const [{ affectedRows }] = await dbPromise.query('DELETE FROM perfil_saude WHERE usuario_id = ?', [usuarioId]);
  return affectedRows > 0;
};

module.exports = { buscar, salvar, apagar };
