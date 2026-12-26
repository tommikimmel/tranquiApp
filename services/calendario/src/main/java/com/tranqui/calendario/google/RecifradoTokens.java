package com.tranqui.calendario.google;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;

/**
 * Vuelve a cifrar con {@code ENCRYPTION_KEY} los tokens de Google guardados con la clave pública de antes
 * (ver {@link Cifrado}). Se repite cada hora porque la carga inicial puede copiar tokens viejos del monolito
 * después del arranque; sin nada pendiente es una consulta vacía.
 */
@Component
public class RecifradoTokens {

    private static final Logger log = LoggerFactory.getLogger(RecifradoTokens.class);
    private static final List<String> COLUMNAS = List.of("access_token_cifrado", "refresh_token_cifrado");

    private final JdbcTemplate jdbc;
    private final Cifrado cifrado;

    public RecifradoTokens(JdbcTemplate jdbc, Cifrado cifrado) {
        this.jdbc = jdbc;
        this.cifrado = cifrado;
    }

    @Scheduled(initialDelay = 30_000, fixedDelay = 3_600_000)
    public void recifrar() {
        int recifrados = 0;
        int fallidos = 0;
        for (String columna : COLUMNAS) {
            // La columna sale de la lista fija de arriba, nunca de una entrada.
            for (Map<String, Object> fila : jdbc.queryForList("SELECT profesional_id, " + columna + " AS valor FROM cuenta_google "
                    + "WHERE " + columna + " NOT LIKE 'v2:%'")) {
                String valor = (String) fila.get("valor");
                String nuevo;
                try {
                    nuevo = cifrado.cifrar(cifrado.descifrar(valor));
                } catch (IllegalStateException e) {
                    fallidos++;
                    log.warn("No se pudo descifrar {} del profesional {}: queda como estaba", columna, fila.get("profesional_id"));
                    continue;
                }
                // Si se renovó mientras tanto no se pisa: el token nuevo ya está con la clave actual.
                recifrados += jdbc.update("UPDATE cuenta_google SET " + columna + " = ? WHERE profesional_id = ? AND " + columna + " = ?",
                        nuevo, fila.get("profesional_id"), valor);
            }
        }
        if (recifrados > 0 || fallidos > 0) {
            log.info("Cifrado de tokens: {} pasados a la clave actual, {} sin poder descifrar", recifrados, fallidos);
        }
    }
}
