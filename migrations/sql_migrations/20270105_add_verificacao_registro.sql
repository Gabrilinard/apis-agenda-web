-- Situação do registro no conselho. Só quem está "verificado" aparece para os pacientes.
ALTER TABLE usuario ADD COLUMN situacaoRegistro VARCHAR(20) NULL;
ALTER TABLE usuario ADD COLUMN origemVerificacao VARCHAR(10) NULL;
ALTER TABLE usuario ADD COLUMN verificadoEm DATETIME NULL;
ALTER TABLE usuario ADD COLUMN verificadoPor INT NULL;
ALTER TABLE usuario ADD COLUMN motivoRecusa VARCHAR(255) NULL;
ALTER TABLE usuario ADD COLUMN administrador TINYINT(1) NOT NULL DEFAULT 0;

UPDATE usuario SET situacaoRegistro = IF(email = 'fabio.demo@sistema.local', 'verificado', 'em_verificacao')
WHERE tipoUsuario = 'profissional' AND situacaoRegistro IS NULL;

CREATE INDEX idx_usuario_situacao_registro ON usuario (situacaoRegistro);

-- Cada linha é um resumo irreversível (hash) de conselho + número + parte do CPF + nome, tirado do CNES.
-- Serve para responder "existe ou não existe" sem guardar os dados dessas pessoas.
CREATE TABLE IF NOT EXISTS registros_cnes (
  chave BINARY(16) NOT NULL PRIMARY KEY
) ENGINE=InnoDB;
