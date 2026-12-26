-- Sesión única: el id de la única sesión vigente de la cuenta (va en el token). NULL: ninguna.
ALTER TABLE usuario ADD COLUMN sesion_id VARCHAR(36);
