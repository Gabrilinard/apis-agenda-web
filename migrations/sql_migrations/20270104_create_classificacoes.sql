-- Uma linha por escolha: a última é a prioridade atual, e as anteriores são o histórico.
-- decisao nula quer dizer que o profissional tirou a prioridade.
CREATE TABLE IF NOT EXISTS classificacoes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  reserva_id INT NOT NULL,
  decisao_anterior VARCHAR(20) NULL,
  decisao VARCHAR(20) NULL,
  decidido_por INT NULL,
  decidido_em DATETIME NOT NULL,
  INDEX idx_classificacoes_reserva (reserva_id, id),
  CONSTRAINT fk_classificacoes_reserva FOREIGN KEY (reserva_id) REFERENCES reservas(id) ON DELETE CASCADE,
  CONSTRAINT fk_classificacoes_usuario FOREIGN KEY (decidido_por) REFERENCES usuario(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
