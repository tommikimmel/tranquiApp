package com.tranqui.identidad.datos;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.tranqui.eventos.EventObjectMapperFactory;
import com.tranqui.identidad.web.dto.RegisterRequestDto;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.Optional;

/**
 * Los registros hechos sobre una cuenta creada por una reserva ({@link Usuario#sinDuenio()}). Hasta que se verifica el
 * mail no se toca la cuenta: quien se registra todavía no demostró que es suya. Uno por cuenta: mientras está vigente,
 * otro con otra contraseña no lo reemplaza (el dueño del mail activaría la cuenta con la contraseña de otro).
 */
@Repository
public class RegistrosPendientes {

    /** {@code datos} trae la contraseña ya cifrada. */
    public record Pendiente(RegisterRequestDto datos, LocalDateTime creadoEn) {

        /** Desde el primer registro, no desde el último código: si no, reenviarlo bloquearía el mail para siempre. */
        public LocalDateTime venceEn() {
            return creadoEn.plusMinutes(15);
        }

        public boolean vencido() {
            return LocalDateTime.now().isAfter(venceEn());
        }
    }

    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper = EventObjectMapperFactory.create();

    public RegistrosPendientes(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public void guardar(Long usuarioId, Pendiente pendiente) {
        String json;
        try {
            json = mapper.writeValueAsString(pendiente.datos());
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("No se pudo guardar el registro pendiente", e);
        }
        jdbc.update("""
                INSERT INTO registro_pendiente (usuario_id, datos, creado_en)
                VALUES (?, CAST(? AS jsonb), ?)
                ON CONFLICT (usuario_id) DO UPDATE SET datos = EXCLUDED.datos, creado_en = EXCLUDED.creado_en
                """, usuarioId, json, Timestamp.valueOf(pendiente.creadoEn()));
    }

    public Optional<Pendiente> buscar(Long usuarioId) {
        return jdbc.query("SELECT datos, creado_en FROM registro_pendiente WHERE usuario_id = ?", (rs, n) -> {
            try {
                return new Pendiente(mapper.readValue(rs.getString("datos"), RegisterRequestDto.class),
                        rs.getTimestamp("creado_en").toLocalDateTime());
            } catch (JsonProcessingException e) {
                throw new IllegalStateException("Registro pendiente ilegible para el usuario " + usuarioId, e);
            }
        }, usuarioId).stream().findFirst();
    }

    public void borrar(Long usuarioId) {
        jdbc.update("DELETE FROM registro_pendiente WHERE usuario_id = ?", usuarioId);
    }
}
