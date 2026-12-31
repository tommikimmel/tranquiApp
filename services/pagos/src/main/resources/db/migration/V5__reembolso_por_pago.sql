-- Un reembolso por pago (antes, uno por turno): un turno puede tener que devolver más de un pago. Los que ya existen son de
-- pagos distintos, porque cada turno tenía uno solo.
ALTER TABLE reembolso DROP CONSTRAINT reembolso_turno_id_key;
ALTER TABLE reembolso ADD CONSTRAINT reembolso_pago_id_key UNIQUE (pago_id);
CREATE INDEX idx_reembolso_turno ON reembolso (turno_id);

-- Un documento de la API de conceptos no tiene turno.
ALTER TABLE reembolso ALTER COLUMN turno_id DROP NOT NULL;
