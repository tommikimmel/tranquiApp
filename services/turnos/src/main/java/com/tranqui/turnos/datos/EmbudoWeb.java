package com.tranqui.turnos.datos;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * El embudo del sitio: visita, perfil visto, clic en reservar, turno reservado y pago realizado. El vínculo con un turno
 * necesita el permiso de análisis del paciente. Nunca puede impedir una reserva ni un pago: ver {@link #sinMolestar}.
 */
@Repository
public class EmbudoWeb {

    private static final Logger log = LoggerFactory.getLogger(EmbudoWeb.class);

    // Los que puede mandar el navegador.
    private static final Set<String> CON_PROFESIONAL = Set.of("perfil_visto", "clic_reservar");
    private static final Set<String> FUENTES = Set.of("directo", "google", "instagram", "facebook", "whatsapp", "mercadopago", "otro");
    private static final Set<String> DISPOSITIVOS = Set.of("celular", "computadora");
    private static final Pattern CAMPANIA = Pattern.compile("[A-Za-z0-9_-]{1,60}");
    private static final Pattern UUID_COMPLETO = Pattern.compile("[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}");

    private final JdbcTemplate jdbc;
    private final TransactionTemplate anidada;
    private final boolean habilitado;

    public EmbudoWeb(JdbcTemplate jdbc, PlatformTransactionManager transacciones,
                     @Value("${turnos.embudo-web.habilitado:false}") boolean habilitado) {
        this.jdbc = jdbc;
        this.anidada = new TransactionTemplate(transacciones);
        this.anidada.setPropagationBehavior(TransactionDefinition.PROPAGATION_NESTED);
        this.habilitado = habilitado;
    }

    /** Un evento del navegador. Uno repetido, o de un profesional que no existe, no agrega nada. */
    public void registrar(String sesion, String evento, Long profesionalId, String fuente, String campania, String dispositivo) {
        if (!habilitado) {
            return;
        }
        UUID id = uuid(sesion);
        boolean conProfesional = evento != null && CON_PROFESIONAL.contains(evento);
        exigir(id != null, "sesion");
        exigir(conProfesional || "visita".equals(evento), "evento");
        exigir(conProfesional == (profesionalId != null), "profesionalId");
        exigir(fuente != null && FUENTES.contains(fuente), "fuente");
        exigir(campania == null || CAMPANIA.matcher(campania).matches(), "campania");
        exigir(dispositivo != null && DISPOSITIVOS.contains(dispositivo), "dispositivo");
        jdbc.update("INSERT INTO evento_web (sesion_id, evento, profesional_id, fuente, campania, dispositivo) "
                        + "SELECT ?, ?, p.id, ?, ?, ? FROM (SELECT CAST(? AS BIGINT) AS id) p "
                        + "WHERE p.id IS NULL OR EXISTS (SELECT 1 FROM profesional WHERE id = p.id) ON CONFLICT DO NOTHING",
                id, evento, fuente, campania, dispositivo, profesionalId);
    }

    /** Vincula la reserva con la sesión si el paciente dio el permiso (FOR SHARE: que no lo retire en el medio). */
    public void turnoReservado(Long turnoId, String sesion) {
        UUID id = uuid(sesion);
        if (id != null) {
            sinMolestar(() -> jdbc.update("WITH permiso AS (SELECT p.id FROM persona p JOIN turno t ON t.paciente_id = p.id "
                    + "WHERE t.id = ? AND p.analisis_aceptado FOR SHARE OF p), "
                    + "vinculado AS (UPDATE turno SET sesion_web = ? FROM permiso WHERE turno.id = ? AND turno.paciente_id = permiso.id "
                    + "RETURNING turno.id, turno.medico_id, turno.sesion_web) "
                    + "INSERT INTO evento_web (sesion_id, evento, profesional_id, turno_id) "
                    + "SELECT sesion_web, 'turno_reservado', medico_id, id FROM vinculado ON CONFLICT DO NOTHING", turnoId, id, turnoId));
        }
    }

    public void pagoRealizado(Long turnoId) {
        sinMolestar(() -> jdbc.update("INSERT INTO evento_web (sesion_id, evento, profesional_id, turno_id) "
                + "SELECT sesion_web, 'pago_realizado', medico_id, id FROM turno WHERE id = ? AND sesion_web IS NOT NULL "
                + "ON CONFLICT DO NOTHING", turnoId));
    }

    /**
     * Guarda el permiso de análisis; al retirarlo borra los eventos de las sesiones vinculadas y el vínculo.
     *
     * @return {@code false} si la copia todavía no tiene a esa persona
     */
    @Transactional
    public boolean permiso(Long personaId, boolean aceptado) {
        int personas = jdbc.update("UPDATE persona SET analisis_aceptado = ? WHERE id = ?", aceptado, personaId);
        if (!aceptado) {
            // Primero los turnos: espera a un pago que se esté confirmando, y su evento también se borra.
            List<UUID> sesiones = jdbc.queryForList("SELECT sesion_web FROM turno WHERE paciente_id = ? AND sesion_web IS NOT NULL FOR UPDATE",
                    UUID.class, personaId);
            for (UUID sesion : sesiones) {
                jdbc.update("DELETE FROM evento_web WHERE sesion_id = ?", sesion);
            }
            jdbc.update("UPDATE turno SET sesion_web = NULL WHERE paciente_id = ? AND sesion_web IS NOT NULL", personaId);
        }
        return personas > 0;
    }

    /** Se conservan 13 meses, para comparar un mes con el mismo del año anterior. */
    @Transactional
    public void borrarViejos() {
        int eventos = jdbc.update("DELETE FROM evento_web WHERE ocurrido_en < now() - interval '13 months'");
        int turnos = jdbc.update("UPDATE turno SET sesion_web = NULL WHERE sesion_web IS NOT NULL AND fecha_creacion < now() - interval '13 months'");
        if (eventos + turnos > 0) {
            log.info("Embudo web: {} eventos y {} vínculos con turnos de más de 13 meses borrados", eventos, turnos);
        }
    }

    /** En una transacción anidada: si falla se deshace solo esto, y la reserva o el pago siguen. */
    private void sinMolestar(Runnable accion) {
        if (!habilitado) {
            return;
        }
        try {
            anidada.executeWithoutResult(estado -> accion.run());
        } catch (RuntimeException e) {
            log.warn("No se pudo registrar el evento del embudo web: {}", e.getMessage());
        }
    }

    private static UUID uuid(String valor) {
        return valor != null && UUID_COMPLETO.matcher(valor).matches() ? UUID.fromString(valor) : null;
    }

    private static void exigir(boolean valido, String campo) {
        if (!valido) {
            throw new IllegalArgumentException("El campo " + campo + " no es válido.");
        }
    }
}
