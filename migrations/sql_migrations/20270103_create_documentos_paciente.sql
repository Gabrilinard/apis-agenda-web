-- Pasta de exames do paciente. O profissional só enxerga o que foi compartilhado em uma consulta com ele.
CREATE TABLE IF NOT EXISTS documentos_paciente (
  id INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT NOT NULL,
  tipo VARCHAR(40) NOT NULL,
  descricao VARCHAR(80) NULL,
  data_exame DATE NOT NULL,
  arquivo VARCHAR(500) NOT NULL,
  criado_em DATETIME NOT NULL,
  INDEX idx_documentos_usuario_data (usuario_id, data_exame),
  CONSTRAINT fk_documentos_usuario FOREIGN KEY (usuario_id) REFERENCES usuario(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS documentos_compartilhados (
  documento_id INT NOT NULL,
  reserva_id INT NOT NULL,
  compartilhado_em DATETIME NOT NULL,
  PRIMARY KEY (documento_id, reserva_id),
  CONSTRAINT fk_compartilhados_documento FOREIGN KEY (documento_id) REFERENCES documentos_paciente(id) ON DELETE CASCADE,
  CONSTRAINT fk_compartilhados_reserva FOREIGN KEY (reserva_id) REFERENCES reservas(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
