-- Respostas de saúde que o paciente autorizou guardar para não digitar de novo. Um perfil por pessoa.
CREATE TABLE IF NOT EXISTS perfil_saude (
  usuario_id INT PRIMARY KEY,
  respostas JSON NOT NULL,
  consentimento_em DATETIME NOT NULL,
  atualizado_em DATETIME NOT NULL,
  CONSTRAINT fk_perfil_saude_usuario FOREIGN KEY (usuario_id) REFERENCES usuario(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
