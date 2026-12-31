-- Una fila por cada decisión sobre el permiso de análisis, para poder probarla. Vale la última; sin filas, es que no.
CREATE TABLE consentimiento_analisis (
    id BIGSERIAL PRIMARY KEY,
    usuario_id BIGINT NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
    aceptado BOOLEAN NOT NULL,
    version_texto VARCHAR(20) NOT NULL,
    decidido_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_consentimiento_analisis_usuario ON consentimiento_analisis (usuario_id, id);
