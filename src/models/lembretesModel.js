const { dbPromise } = require('../db');

const COLUNA_LEMBRETE_PRESENCA = {
  48: 'lembrete_presenca_48h',
  36: 'lembrete_presenca_36h',
  24: 'lembrete_presenca_24h',
  18: 'lembrete_presenca_18h',
  16: 'lembrete_presenca_16h',
};

const listUrgenciasSemRespostaHaUmaHora = async () => {
  const sql = `
    SELECT r.id, r.dia, r.horario, r.descricao_urgencia, r.created_at, r.usuario_id, r.profissional_id,
           r.lembrete_urgencia_enviado_em,
           pac.nome AS pac_nome, pac.sobrenome AS pac_sobrenome, pac.email AS pac_email, pac.telefone AS pac_telefone,
           prof.nome AS prof_nome, prof.sobrenome AS prof_sobrenome, prof.email AS prof_email, prof.genero AS prof_genero
    FROM reservas r
    LEFT JOIN usuario pac ON r.usuario_id = pac.id
    LEFT JOIN usuario prof ON r.profissional_id = prof.id
    WHERE r.is_urgente = 1
      AND r.status = 'pendente'
      AND r.created_at <= NOW() - INTERVAL 1 HOUR
      AND (r.lembrete_urgencia_enviado_em IS NULL OR r.lembrete_urgencia_enviado_em <= NOW() - INTERVAL 1 HOUR)
      AND prof.email IS NOT NULL
      AND pac.email IS NOT NULL
  `;
  const [rows] = await dbPromise.query(sql);
  return rows;
};

const marcarLembreteUrgenciaEnviado = async (id) => {
  await dbPromise.query('UPDATE reservas SET lembrete_urgencia_enviado_em = NOW() WHERE id = ?', [id]);
};

// Dentro das 15h finais não há mais lembrete. Quem nunca foi avisado também não é liberado
// (ver listParaAutoLiberarPorFaltaConfirmacao).
const listParaLembretePresenca = async (horas) => {
  const coluna = COLUNA_LEMBRETE_PRESENCA[horas];
  const sql = `
    SELECT r.id, r.dia, r.horario, r.usuario_id,
           pac.nome AS pac_nome, pac.sobrenome AS pac_sobrenome, pac.email AS pac_email,
           prof.nome AS prof_nome, prof.sobrenome AS prof_sobrenome, prof.genero AS prof_genero
    FROM reservas r
    LEFT JOIN usuario pac ON r.usuario_id = pac.id
    LEFT JOIN usuario prof ON r.profissional_id = prof.id
    WHERE r.status = 'confirmado'
      AND r.presenca_confirmada = 0
      AND r.${coluna} = 0
      AND TIMESTAMP(r.dia, r.horario) > NOW() + INTERVAL 15 HOUR
      AND TIMESTAMP(r.dia, r.horario) <= NOW() + INTERVAL ${horas} HOUR
      AND pac.email IS NOT NULL
  `;
  const [rows] = await dbPromise.query(sql);
  return rows;
};

// Marca este lembrete e os de antecedência maior, que já venceram e não devem mais sair.
const marcarLembretePresencaEnviado = async (id, horas) => {
  const colunas = Object.keys(COLUNA_LEMBRETE_PRESENCA)
    .filter((h) => Number(h) >= horas)
    .map((h) => `${COLUNA_LEMBRETE_PRESENCA[h]} = 1`);
  await dbPromise.query(`UPDATE reservas SET ${colunas.join(', ')} WHERE id = ?`, [id]);
};

// Consultas confirmadas que entraram na janela final (15h antes) sem que o
// paciente tenha confirmado presença — liberadas automaticamente para outro paciente.
const listParaAutoLiberarPorFaltaConfirmacao = async () => {
  const sql = `
    SELECT r.id, r.dia, r.horario,
           pac.nome AS pac_nome, pac.sobrenome AS pac_sobrenome, pac.email AS pac_email,
           prof.id AS prof_id, prof.nome AS prof_nome, prof.sobrenome AS prof_sobrenome,
           prof.email AS prof_email, prof.genero AS prof_genero
    FROM reservas r
    LEFT JOIN usuario pac ON r.usuario_id = pac.id
    LEFT JOIN usuario prof ON r.profissional_id = prof.id
    WHERE r.status = 'confirmado'
      AND r.presenca_confirmada = 0
      AND (r.lembrete_presenca_48h = 1 OR r.lembrete_presenca_36h = 1 OR r.lembrete_presenca_24h = 1 OR r.lembrete_presenca_18h = 1 OR r.lembrete_presenca_16h = 1)
      AND TIMESTAMP(r.dia, r.horario) > NOW()
      AND TIMESTAMP(r.dia, r.horario) <= NOW() + INTERVAL 15 HOUR
  `;
  const [rows] = await dbPromise.query(sql);
  return rows;
};

const autoLiberarPorFaltaConfirmacao = async (id) => {
  const [result] = await dbPromise.query("UPDATE reservas SET status = 'liberado' WHERE id = ? AND status = 'confirmado'", [id]);
  return result.affectedRows > 0;
};

module.exports = {
  COLUNA_LEMBRETE_PRESENCA,
  listUrgenciasSemRespostaHaUmaHora,
  marcarLembreteUrgenciaEnviado,
  listParaLembretePresenca,
  marcarLembretePresencaEnviado,
  listParaAutoLiberarPorFaltaConfirmacao,
  autoLiberarPorFaltaConfirmacao,
};
