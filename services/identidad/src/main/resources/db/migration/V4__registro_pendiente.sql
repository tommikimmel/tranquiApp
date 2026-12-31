-- Registro sobre una cuenta creada por una reserva: los datos quedan acá y pasan a la cuenta recién cuando se
-- verifica el mail. datos es el pedido de registro, con la contraseña ya cifrada.
CREATE TABLE registro_pendiente (
    usuario_id BIGINT PRIMARY KEY REFERENCES usuario(id) ON DELETE CASCADE,
    datos JSONB NOT NULL,
    creado_en TIMESTAMP NOT NULL
);
