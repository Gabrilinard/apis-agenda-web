const { Writable } = require('stream');
const { Client } = require('basic-ftp');

const TENTATIVAS = 6;
const LIMITE_SEM_RESPOSTA_MS = 30_000;

const esperar = (ms) => new Promise((pronto) => { setTimeout(pronto, ms); });

const comConexao = async (servidor, acao) => {
  const ftp = new Client(LIMITE_SEM_RESPOSTA_MS);
  try {
    await ftp.access({ host: servidor });
    return await acao(ftp);
  } finally {
    ftp.close();
  }
};

// O servidor do Ministério derruba conexões com frequência. "acao" diz se avançou, e só falhas seguidas sem avanço desistem.
const insistir = async (acao, { pausa = 2000 } = {}) => {
  for (let falhas = 0; ;) {
    let avancou = false;
    try {
      return await acao(() => { avancou = true; });
    } catch (erro) {
      falhas = avancou ? 1 : falhas + 1;
      if (falhas >= TENTATIVAS) throw erro;
      await esperar(pausa * falhas);
    }
  }
};

const listarPasta = (servidor, pasta) => insistir(() => comConexao(servidor, (ftp) => ftp.list(pasta)));

// Entrega os bytes a partir de "inicio" e, se a conexão cair, continua do ponto em que parou.
// "receber" devolve false quando não precisa de mais nada.
const baixar = async (servidor, caminho, inicio, receber) => {
  let posicao = inicio;
  let terminou = false;
  await insistir(async (avancou) => {
    if (terminou) return;
    await comConexao(servidor, async (ftp) => {
      const destino = new Writable({
        write(pedaco, _, pronto) {
          if (terminou) { pronto(); return; }
          posicao += pedaco.length;
          avancou();
          Promise.resolve(receber(pedaco)).then((continuar) => {
            if (continuar === false) { terminou = true; ftp.close(); }
            pronto();
          }, pronto);
        },
      });
      await ftp.downloadTo(destino, caminho, posicao).catch((erro) => { if (!terminou) throw erro; });
    });
  });
};

module.exports = { insistir, listarPasta, baixar };
