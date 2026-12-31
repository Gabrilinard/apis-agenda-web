-- Períodos em que o profissional fecha a agenda (férias, congresso). Os dois dias entram no bloqueio.
CREATE TABLE IF NOT EXISTS bloqueios_agenda (
  id INT AUTO_INCREMENT PRIMARY KEY,
  profissional_id INT NOT NULL,
  dia_inicio DATE NOT NULL,
  dia_fim DATE NOT NULL,
  motivo VARCHAR(150) NULL,
  criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_bloqueios_agenda_profissional_dia_fim (profissional_id, dia_fim),
  CONSTRAINT fk_bloqueios_agenda_profissional FOREIGN KEY (profissional_id) REFERENCES usuario(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
