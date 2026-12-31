-- La agenda semanal que ofreció cada profesional. Cada fila es una foto completa y vale hasta la siguiente.
CREATE TABLE agenda_historial (
  id                 BIGSERIAL    PRIMARY KEY,
  profesional_id     BIGINT       NOT NULL REFERENCES profesional (id) ON DELETE CASCADE,
  vigente_desde      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  -- INICIAL (la primera foto; no dice nada de antes), POR_DEFECTO (la grilla que cargó el sistema) o PROFESIONAL.
  origen             VARCHAR(20)  NOT NULL,
  -- NULL: usa el valor por defecto.
  duracion_minutos   INT,
  intervalo_minutos  INT,
  ofrece_online      BOOLEAN      NOT NULL,
  ofrece_presencial  BOOLEAN      NOT NULL,
  -- [{diaSemana, horaInicio, horaFin, modalidad}]; modalidad null vale para las dos.
  franjas            JSONB        NOT NULL
);
CREATE INDEX idx_agenda_historial ON agenda_historial (profesional_id, vigente_desde);

INSERT INTO agenda_historial (profesional_id, origen, duracion_minutos, intervalo_minutos, ofrece_online, ofrece_presencial, franjas)
SELECT p.id, 'INICIAL', (p.perfil->>'duracionTurnoMinutos')::int, (p.perfil->>'intervaloEntreTurnosMinutos')::int,
       COALESCE((p.perfil->>'ofreceOnline')::boolean, false), COALESCE((p.perfil->>'ofrecePresencial')::boolean, false),
       COALESCE((SELECT jsonb_agg(jsonb_build_object('diaSemana', d.dia_semana, 'horaInicio', to_char(d.hora_inicio, 'HH24:MI'),
                       'horaFin', to_char(d.hora_fin, 'HH24:MI'), 'modalidad', d.modalidad)
                   ORDER BY d.dia_semana, d.hora_inicio, d.modalidad)
                 FROM disponibilidad d WHERE d.profesional_id = p.id), '[]')
FROM profesional p;
