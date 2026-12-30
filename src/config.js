// Dia e horário das consultas são gravados sem fuso, sempre na hora de Brasília. O servidor
// precisa usar a mesma hora, onde quer que esteja hospedado.
const FUSO = { nome: 'America/Sao_Paulo', deslocamento: '-03:00' };
process.env.TZ = FUSO.nome;

const parseCorsOrigins = (value) => {
  if (!value) return null;
  return String(value)
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
};

if (!process.env.JWT_SECRET) {
  throw new Error(
    'JWT_SECRET não configurado. Defina uma variável de ambiente JWT_SECRET com um valor longo e aleatório antes de iniciar o servidor.'
  );
}

const config = {
  port: Number(process.env.PORT) || 3000,
  fuso: FUSO,
  jwtSecret: process.env.JWT_SECRET,
  cors: {
    origins:
      parseCorsOrigins(process.env.CORS_ORIGINS) || [
        'http://localhost:5173',
        'http://localhost:5174',
        'http://localhost:3000'
      ],
    credentials: true
  },
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME || 'agendamento'
  }
};

module.exports = config;
