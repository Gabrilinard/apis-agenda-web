const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const { S3Client, DeleteObjectCommand, GetObjectCommand, PutObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const config = require('../config');
const { identificarTipo } = require('./tipoArquivo');

const { S3_ENDPOINT, S3_ACCESS_KEY, S3_SECRET_KEY, S3_BUCKET, S3_REGION, S3_FORCE_PATH_STYLE } = process.env;
const USE_S3 = Boolean(S3_ENDPOINT && S3_ACCESS_KEY && S3_SECRET_KEY && S3_BUCKET);
const uploadsDir = path.join(__dirname, '../../uploads');

const s3 = USE_S3 && new S3Client({
  endpoint: S3_ENDPOINT,
  region: S3_REGION || 'auto',
  credentials: { accessKeyId: S3_ACCESS_KEY, secretAccessKey: S3_SECRET_KEY },
  forcePathStyle: S3_FORCE_PATH_STYLE === 'true',
});

const gerarNome = (nomeOriginal, extensao) => {
  const base = path.parse(String(nomeOriginal || 'arquivo')).name.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 80);
  return `${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${base}.${extensao}`;
};

// Recebe o arquivo do multer e devolve o caminho que vai para o banco.
const salvarArquivo = async (arquivo) => {
  if (!arquivo) return null;
  const { extensao, mime } = identificarTipo(arquivo.buffer);
  const nome = gerarNome(arquivo.originalname, extensao);

  if (USE_S3) {
    const chave = `uploads/${nome}`;
    await s3.send(new PutObjectCommand({ Bucket: S3_BUCKET, Key: chave, Body: arquivo.buffer, ContentType: mime }));
    return chave;
  }
  await fs.promises.mkdir(uploadsDir, { recursive: true });
  await fs.promises.writeFile(path.join(uploadsDir, nome), arquivo.buffer);
  return `/uploads/${nome}`;
};

const extrairChaveS3 = (salvo) => {
  if (!/^https?:\/\//.test(salvo)) return salvo;
  const caminho = new URL(salvo).pathname;
  const prefixo = `/${S3_BUCKET}/`;
  return caminho.startsWith(prefixo) ? caminho.slice(prefixo.length) : caminho.replace(/^\//, '');
};

// Se o arquivo já não existir ou o armazenamento falhar, quem chamou segue em frente.
const apagarArquivo = async (salvo) => {
  if (!salvo) return;
  try {
    if (USE_S3) await s3.send(new DeleteObjectCommand({ Bucket: S3_BUCKET, Key: extrairChaveS3(salvo) }));
    else await fs.promises.unlink(path.join(uploadsDir, path.basename(salvo)));
  } catch (e) {
    if (e.code !== 'ENOENT') console.error('[apagar arquivo]', e.message);
  }
};

// Link de 5 minutos para a rota /uploads. O token leva quem pediu, para registrar quem abriu,
// já que um <a href> comum não envia o cabeçalho Authorization.
const getFileUrl = async (salvo, usuarioId) => {
  if (!salvo) return null;
  const chave = USE_S3 ? extrairChaveS3(salvo) : salvo;
  const file = path.basename(chave);
  const token = jwt.sign({ file, chave, usuarioId }, config.jwtSecret, { expiresIn: '5m' });
  return `/uploads/${file}?token=${token}`;
};

const gerarLinkS3 = (chave) =>
  getSignedUrl(s3, new GetObjectCommand({ Bucket: S3_BUCKET, Key: chave }), { expiresIn: 60 });

module.exports = { USE_S3, uploadsDir, salvarArquivo, apagarArquivo, getFileUrl, gerarLinkS3 };
