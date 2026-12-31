package com.tranqui.pagos.datos;

import com.tranqui.pagos.mp.MercadoPagoApi;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

/**
 * Pagos de Mercado Pago, uno por {@code transaction_id} (el id del pago en Mercado Pago). La restricción
 * única es lo que evita registrar dos veces el mismo pago cuando llegan el webhook y "verificar" a la vez,
 * o Mercado Pago repite el aviso.
 */
@Repository
public class Pagos {

    public static final String APROBADO = "APROBADO";
    public static final String RECHAZADO = "RECHAZADO";
    public static final String REEMBOLSADO = "REEMBOLSADO";

    public record Pago(Long id, String referencia, Long turnoId, Long solicitudId, Long profesionalId, Long pacienteId,
                       String transactionId, String estado, BigDecimal monto, LocalDateTime fechaPago) {}

    private static final RowMapper<Pago> FILA = (rs, i) -> new Pago(rs.getLong("id"), rs.getString("referencia"),
            rs.getObject("turno_id", Long.class), rs.getObject("solicitud_id", Long.class),
            rs.getObject("profesional_id", Long.class), rs.getObject("paciente_id", Long.class),
            rs.getString("transaction_id"), rs.getString("estado"), rs.getBigDecimal("monto"),
            rs.getTimestamp("fecha_pago").toLocalDateTime());

    private final JdbcTemplate jdbc;

    public Pagos(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Registra el pago si es la primera vez que se ve su {@code transaction_id}; devuelve su id, o vacío si
     * ya estaba registrado (aviso repetido).
     */
    public Optional<Long> registrar(Pago p, Long pagoMonolitoId) {
        return jdbc.query("INSERT INTO pago (referencia, turno_id, solicitud_id, profesional_id, paciente_id, transaction_id, "
                        + "estado, monto, fecha_pago, pago_monolito_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) "
                        + "ON CONFLICT (transaction_id) DO NOTHING RETURNING id",
                (rs, i) -> rs.getLong(1), p.referencia(), p.turnoId(), p.solicitudId(), p.profesionalId(), p.pacienteId(),
                p.transactionId(), p.estado(), p.monto(), Timestamp.valueOf(p.fechaPago()), pagoMonolitoId)
                .stream().findFirst();
    }

    /** Los pagos aprobados de un turno, para reembolsarlos: bloquea las filas hasta el fin de la transacción. */
    public List<Pago> aprobadosDeTurno(Long turnoId) {
        return jdbc.query("SELECT * FROM pago WHERE turno_id = ? AND estado = ? ORDER BY id FOR UPDATE", FILA, turnoId, APROBADO);
    }

    /** Un pago por su id de Mercado Pago, para reembolsarlo: bloquea la fila hasta el fin de la transacción. */
    public Optional<Pago> porTransaccion(String transactionId) {
        return jdbc.query("SELECT * FROM pago WHERE transaction_id = ? FOR UPDATE", FILA, transactionId).stream().findFirst();
    }

    /** ¿La referencia ya tenía otro pago aprobado? Uno cuya devolución falló no cuenta. */
    public boolean hayOtroAprobado(String referencia, Long pagoId) {
        Long n = jdbc.queryForObject("SELECT count(*) FROM pago WHERE referencia = ? AND estado = ? AND id <> ? "
                        + "AND NOT EXISTS (SELECT 1 FROM reembolso r WHERE r.pago_id = pago.id)", Long.class,
                referencia, APROBADO, pagoId);
        return n != null && n > 0;
    }

    /** ¿Ya se registró un pago que cubre el precio? Uno menor no cuenta: el paciente tiene que poder pagar bien. */
    public boolean hayAprobadoPara(String referencia) {
        Long n = jdbc.queryForObject("SELECT count(*) FROM pago WHERE referencia = ? AND estado IN (?, ?) "
                        + "AND monto >= COALESCE((SELECT c.monto FROM cobro c WHERE c.referencia = pago.referencia), 0)", Long.class,
                referencia, APROBADO, REEMBOLSADO);
        return n != null && n > 0;
    }

    /** Completa cómo se cobró. Los textos se recortan: un valor nuevo de Mercado Pago no puede impedir registrar el pago. */
    public void guardarMedio(Long id, MercadoPagoApi.Medio m) {
        jdbc.update("UPDATE pago SET medio_pago = left(?, 30), medio_pago_detalle = left(?, 50), monto_neto = ?, aprobado_en = ? WHERE id = ?",
                m.tipo(), m.detalle(), m.neto(), m.aprobadoEn(), id);
    }

    /** Los pagos cobrados sin medio de los profesionales que siguen vinculados (ver CompletarMedioPago). */
    public List<Pago> sinMedio() {
        return jdbc.query("SELECT p.* FROM pago p JOIN cuenta_mp c ON c.profesional_id = p.profesional_id "
                + "WHERE p.medio_pago IS NULL AND p.estado IN (?, ?) AND p.transaction_id ~ '^[0-9]{1,18}$' ORDER BY p.id", FILA, APROBADO, REEMBOLSADO);
    }

    public void cambiarEstado(Long id, String estado) {
        jdbc.update("UPDATE pago SET estado = ? WHERE id = ?", estado, id);
    }

    public long cantidad() {
        Long n = jdbc.queryForObject("SELECT count(*) FROM pago", Long.class);
        return n != null ? n : 0;
    }
}
