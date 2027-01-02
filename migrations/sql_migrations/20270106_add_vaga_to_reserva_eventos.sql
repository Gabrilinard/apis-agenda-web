-- O evento guarda o horário que a reserva ocupava naquele momento: a reserva muda de dia, o histórico não.
ALTER TABLE reserva_eventos ADD COLUMN profissional_id INT NULL;
ALTER TABLE reserva_eventos ADD COLUMN dia VARCHAR(10) NULL;
ALTER TABLE reserva_eventos ADD COLUMN horario VARCHAR(10) NULL;
ALTER TABLE reserva_eventos ADD COLUMN urgente TINYINT(1) NOT NULL DEFAULT 0;
ALTER TABLE reserva_eventos ADD COLUMN motivo VARCHAR(30) NULL;

UPDATE reserva_eventos e JOIN reservas r ON r.id = e.reserva_id
SET e.profissional_id = r.profissional_id, e.urgente = IFNULL(r.is_urgente, 0);

-- Nos eventos antigos, o horário só é conhecido se a reserva não mudou de dia depois deles.
UPDATE reserva_eventos e JOIN reservas r ON r.id = e.reserva_id
SET e.dia = LEFT(r.dia, 10), e.horario = r.horario
WHERE r.reagendado_em IS NULL OR e.criado_em >= r.reagendado_em;

CREATE INDEX idx_reserva_eventos_profissional_id ON reserva_eventos (profissional_id);
