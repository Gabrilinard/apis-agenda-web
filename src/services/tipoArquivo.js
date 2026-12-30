const ASSINATURA_JPG = Buffer.from([0xff, 0xd8, 0xff]);
const ASSINATURA_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const comecaCom = (conteudo, assinatura) => conteudo.subarray(0, assinatura.length).equals(assinatura);

const TIPOS = [
  // O padrão permite alguns bytes antes do cabeçalho do PDF.
  { extensao: 'pdf', mime: 'application/pdf', confere: (c) => c.subarray(0, 1024).includes('%PDF-') },
  { extensao: 'jpg', mime: 'image/jpeg', confere: (c) => comecaCom(c, ASSINATURA_JPG) },
  { extensao: 'png', mime: 'image/png', confere: (c) => comecaCom(c, ASSINATURA_PNG) },
];

// Olha o conteúdo: extensão e tipo declarados vêm do cliente e podem mentir.
const identificarTipo = (conteudo) => TIPOS.find((tipo) => tipo.confere(conteudo)) || null;

module.exports = { identificarTipo };
