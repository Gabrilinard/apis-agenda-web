const express = require('express');
const { authenticate } = require('../middlewares/auth');
const auditModel = require('../models/auditModel');
const registrosModel = require('../models/registrosModel');
const usuariosModel = require('../models/usuariosModel');
const { SITUACAO } = require('../constants/registroProfissional');
const { categoriaDoTipo } = require('../utils/categoriaProfissional');
const { erroNoNumero } = require('../services/registro/numeroConselho');
const { decidir, verificar } = require('../services/registro/verificacao');
const { apenasAdministrador, apenasProfissional } = require('../services/permissoes');

const router = express.Router();
const SITUACOES = Object.values(SITUACAO);

const responder = (acao) => async (req, res) => {
  try {
    await acao(req, res);
  } catch (e) {
    console.error('[registro profissional]', e.message);
    res.status(500).json({ error: 'Erro ao cuidar do registro profissional.' });
  }
};

const paraOProfissional = ({ situacaoRegistro, motivoRecusa, numeroConselho }) => ({
  situacao: situacaoRegistro || SITUACAO.EM_VERIFICACAO, motivo: motivoRecusa, numeroConselho,
});

router.get('/meu-registro', authenticate, apenasProfissional, responder(async (req, res) => {
  res.json(paraOProfissional(await registrosModel.buscarProfissional(req.userId)));
}));

router.put('/meu-registro', authenticate, apenasProfissional, responder(async (req, res) => {
  const numero = String(req.body?.numeroConselho || '').trim();
  const atual = await registrosModel.buscarProfissional(req.userId);
  if (atual.situacaoRegistro === SITUACAO.VERIFICADO) return res.status(409).json({ error: 'Seu registro já foi verificado.' });

  const erro = erroNoNumero(categoriaDoTipo(atual.tipoProfissional), numero);
  if (erro) return res.status(400).json({ error: erro });
  if (numero !== atual.numeroConselho && await usuariosModel.numeroConselhoExists(numero)) {
    return res.status(409).json({ error: 'Este número de conselho já está cadastrado.' });
  }

  await registrosModel.trocarNumero(req.userId, numero);
  await verificar(req.userId);
  res.json(paraOProfissional(await registrosModel.buscarProfissional(req.userId)));
}));

router.get('/verificacoes-registro', authenticate, apenasAdministrador, responder(async (req, res) => {
  const situacao = SITUACOES.includes(req.query.situacao) ? req.query.situacao : SITUACAO.EM_VERIFICACAO;
  const profissionais = await registrosModel.listarPorSituacao(situacao);
  res.json(profissionais.map((p) => ({ ...p, categoria: categoriaDoTipo(p.tipoProfissional) })));
}));

router.put('/verificacoes-registro/:id', authenticate, apenasAdministrador, responder(async (req, res) => {
  const { aprovado } = req.body || {};
  const motivo = String(req.body?.motivo || '').trim();
  if (typeof aprovado !== 'boolean') return res.status(400).json({ error: 'Diga se o registro foi aprovado ou não.' });
  if (!aprovado && !motivo) return res.status(400).json({ error: 'Escreva o motivo para o profissional saber o que corrigir.' });
  if (motivo.length > 255) return res.status(400).json({ error: 'O motivo pode ter até 255 letras.' });
  if (Number(req.params.id) === req.userId) return res.status(403).json({ error: 'Outra pessoa precisa conferir o seu registro.' });

  const profissional = await registrosModel.buscarProfissional(req.params.id);
  if (!profissional) return res.status(404).json({ error: 'Profissional não encontrado.' });

  await decidir(profissional, { aprovado, motivo }, req.userId);
  auditModel.registrar({
    usuarioId: req.userId, evento: 'verificacao_registro', sucesso: aprovado, ip: req.ip, detalhe: `usuario ${profissional.id}`,
  });
  res.json({ message: aprovado ? 'Registro aprovado.' : 'Registro recusado.' });
}));

module.exports = router;
