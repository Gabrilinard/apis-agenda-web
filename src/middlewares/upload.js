const multer = require('multer');
const { identificarTipo } = require('../services/tipoArquivo');

const TAMANHO_MAXIMO_MB = 10;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: TAMANHO_MAXIMO_MB * 1024 * 1024, files: 1 },
});

// Só valida e deixa em req.file. Quem grava é a rota, depois de conferir a permissão.
const receberArquivo = (campo) => (req, res, next) => {
  upload.single(campo)(req, res, (err) => {
    if (err?.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: `O arquivo deve ter no máximo ${TAMANHO_MAXIMO_MB} MB.` });
    }
    if (err) return res.status(400).json({ error: 'Não foi possível ler o arquivo enviado.' });
    if (req.file && !identificarTipo(req.file.buffer)) {
      return res.status(400).json({ error: 'Envie um arquivo PDF, JPG ou PNG.' });
    }
    next();
  });
};

module.exports = { receberArquivo };
