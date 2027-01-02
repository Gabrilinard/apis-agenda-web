const parseEspecialidades = (raw) => {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const serializeLogin = (user, token) => {
  return {
    token,
    user: {
      id: user.id,
      nome: user.nome,
      sobrenome: user.sobrenome,
      telefone: user.telefone,
      email: user.email,
      cpf: user.cpf || null,
      genero: user.genero || null,
      tipoUsuario: user.tipoUsuario || 'paciente',
      tipoProfissional: user.tipoProfissional || null,
      especialidades: parseEspecialidades(user.especialidades),
      aceitandoConsultas: Number(user.aceitandoConsultas),
      administrador: Boolean(user.administrador)
    }
  };
};

module.exports = {
  serializeLogin
};

