-- Quién canceló el turno: PACIENTE, PROFESIONAL o SISTEMA (venció o se abandonó el pago). Los ya cancelados quedan sin dato.
ALTER TABLE turno ADD COLUMN cancelado_por VARCHAR(20);
