-- Un profesional nuevo arranca sin horarios y con los servicios sugeridos ocultos. Los que ya estaban quedan en false:
-- para ellos nada cambia.
ALTER TABLE profesional ADD COLUMN sugeridos_ocultos BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE profesional ALTER COLUMN sugeridos_ocultos SET DEFAULT true;
