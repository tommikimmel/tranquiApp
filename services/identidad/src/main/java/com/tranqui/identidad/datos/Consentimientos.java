package com.tranqui.identidad.datos;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.Optional;

/** El permiso para usar turnos y pagos en estadísticas: una fila por decisión, vale la última. */
@Repository
public class Consentimientos {

    /** Cambiarla junto con el texto que muestra el frontend ({@code constants/permisoAnalisis.ts}). */
    public static final String VERSION_TEXTO = "2026-12-31";

    private final JdbcTemplate jdbc;

    public Consentimientos(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Vacío si nunca decidió. */
    public Optional<Boolean> decision(Long usuarioId) {
        return jdbc.queryForList("SELECT aceptado FROM consentimiento_analisis WHERE usuario_id = ? ORDER BY id DESC LIMIT 1",
                Boolean.class, usuarioId).stream().findFirst();
    }

    public boolean aceptado(Long usuarioId) {
        return decision(usuarioId).orElse(false);
    }

    public void registrar(Long usuarioId, boolean aceptado) {
        jdbc.update("INSERT INTO consentimiento_analisis (usuario_id, aceptado, version_texto) VALUES (?, ?, ?)",
                usuarioId, aceptado, VERSION_TEXTO);
    }
}
