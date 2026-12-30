-- reserva_id fica sem chave estrangeira de propósito: o histórico sobrevive à exclusão da reserva.
-- Ao excluir uma conta, o banco apaga só a identificação (ator_id) e mantém o evento.
CREATE TABLE IF NOT EXISTS reserva_eventos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  reserva_id INT NOT NULL,
  tipo VARCHAR(40) NOT NULL,
  status_de VARCHAR(50) NULL,
  status_para VARCHAR(50) NULL,
  ator_id INT NULL,
  ator_papel VARCHAR(20) NOT NULL,
  criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_reserva_eventos_reserva_id (reserva_id),
  INDEX idx_reserva_eventos_tipo_criado_em (tipo, criado_em),
  CONSTRAINT fk_reserva_eventos_ator FOREIGN KEY (ator_id) REFERENCES usuario(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
