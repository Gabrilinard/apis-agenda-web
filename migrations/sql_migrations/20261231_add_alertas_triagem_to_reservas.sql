-- Respostas do checklist de sintomas de alerta: {"versao": 1, "respostas": {"dor_no_peito": false, ...}}
ALTER TABLE reservas ADD COLUMN alertas_triagem JSON NULL;
