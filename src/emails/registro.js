const { send, APP_URL } = require('../email');
const { escaparHtml } = require('../utils/texto');

const moldura = (titulo, conteudo) => `
  <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:24px">
    <h2 style="color:#1B4D3E">${titulo}</h2>
    ${conteudo}
  </div>
`;

const botao = (caminho, texto) => `<p style="margin:20px 0"><a href="${APP_URL}${caminho}" style="background:#1B4D3E;color:white;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:600">${texto}</a></p>`;

const emailRegistroPendente = (administradores, { nome, sobrenome, numeroConselho }) => send(
  administradores, 'Registro profissional para conferir — Agende Aqui', moldura('Um profissional espera a conferência', `
    <p><strong>${escaparHtml(`${nome} ${sobrenome}`)}</strong> se cadastrou com o registro <strong>${escaparHtml(numeroConselho)}</strong>, que não foi encontrado no CNES.</p>
    <p>Confira no site do conselho antes de aprovar.</p>
    ${botao('/verificar-profissionais', 'Conferir registro')}
  `)
);

const emailRegistroDecidido = ({ email, nome }, { aprovado, motivo }) => send(
  email,
  aprovado ? 'Seu registro foi verificado — Agende Aqui' : 'Não conseguimos verificar seu registro — Agende Aqui',
  moldura(aprovado ? 'Registro verificado!' : 'Precisamos que você confira seu registro', `
    <p>Olá <strong>${escaparHtml(nome)}</strong>,</p>
    ${aprovado
      ? '<p>Seu perfil já aparece para os pacientes, e você pode receber consultas.</p>'
      : `<p>Motivo: <em>${escaparHtml(motivo)}</em></p><p>Corrija o número no seu painel para uma nova conferência.</p>`}
    ${botao('/AdminDashboard', 'Abrir meu painel')}
  `)
);

module.exports = { emailRegistroPendente, emailRegistroDecidido };
