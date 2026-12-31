-- Cada cambio de estado, asistencia u horario de un turno, con quién lo hizo y por qué. No se inventa historia para los
-- turnos que ya existían: uno sin filas es anterior al registro.
CREATE TABLE turno_historial (
  id                   BIGSERIAL    PRIMARY KEY,
  turno_id             BIGINT       NOT NULL REFERENCES turno (id),
  -- Los tres anteriores en NULL: es el alta.
  estado_anterior      VARCHAR(30),
  estado_nuevo         VARCHAR(30)  NOT NULL,
  asistencia_anterior  VARCHAR(30),
  asistencia_nueva     VARCHAR(30)  NOT NULL,
  inicio_anterior      TIMESTAMP,
  inicio_nuevo         TIMESTAMP    NOT NULL,
  -- PACIENTE, PROFESIONAL o SISTEMA.
  actor                VARCHAR(20)  NOT NULL,
  motivo               VARCHAR(30)  NOT NULL,
  cambiado_en          TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_turno_historial_turno ON turno_historial (turno_id, id);

-- Quién reservó: PACIENTE_WEB o PROFESIONAL (en su propia agenda). NULL en los turnos anteriores.
ALTER TABLE turno ADD COLUMN canal_reserva VARCHAR(20);
-- Cuándo se ordenó el recordatorio de la fecha vigente (no confirma que haya llegado).
ALTER TABLE turno ADD COLUMN recordatorio_enviado_en TIMESTAMPTZ;
