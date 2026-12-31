-- El recorrido desde la visita hasta el pago, solo de quienes lo aceptaron. Sin IP, navegador ni dirección completa.
-- visita, perfil_visto y clic_reservar los manda el navegador; turno_reservado y pago_realizado los registra el servicio.
CREATE TABLE evento_web (
  id              BIGSERIAL    PRIMARY KEY,
  -- Al azar, dura lo que la pestaña.
  sesion_id       UUID         NOT NULL,
  evento          VARCHAR(20)  NOT NULL,
  ocurrido_en     TIMESTAMPTZ  NOT NULL DEFAULT now(),
  profesional_id  BIGINT,
  turno_id        BIGINT,
  fuente          VARCHAR(20),
  campania        VARCHAR(60),
  dispositivo     VARCHAR(12),
  -- Sin uso hasta el primer test A/B.
  variante_ab     VARCHAR(40),
  UNIQUE NULLS NOT DISTINCT (sesion_id, evento, profesional_id, turno_id)
);
CREATE INDEX idx_evento_web_ocurrido ON evento_web (ocurrido_en);

-- La sesión que reservó. Solo si el paciente dio el permiso de análisis; NULL al retirarlo o a los 13 meses.
ALTER TABLE turno ADD COLUMN sesion_web UUID;

-- Copia del permiso de análisis (es de identidad).
ALTER TABLE persona ADD COLUMN analisis_aceptado BOOLEAN NOT NULL DEFAULT false;
