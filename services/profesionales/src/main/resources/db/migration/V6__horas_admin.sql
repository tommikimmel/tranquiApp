-- Horas por semana que el profesional dice dedicar a tareas administrativas. Cada valor distinto es una fila; vale la última.
CREATE TABLE horas_admin (
  id              BIGSERIAL    PRIMARY KEY,
  profesional_id  BIGINT       NOT NULL REFERENCES profesional (id) ON DELETE CASCADE,
  horas_semana    NUMERIC(4,1) NOT NULL CHECK (horas_semana BETWEEN 0 AND 100),
  informado_en    TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_horas_admin_profesional ON horas_admin (profesional_id, id);
