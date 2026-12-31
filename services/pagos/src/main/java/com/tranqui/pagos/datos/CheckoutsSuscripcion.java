package com.tranqui.pagos.datos;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

/** Los checkouts de suscripción (preapprovals de Mercado Pago), con el plan, ciclo y monto elegidos en cada uno. */
@Repository
public class CheckoutsSuscripcion {

    public static final String PENDIENTE = "PENDIENTE";
    public static final String ACREDITADO = "ACREDITADO";
    public static final String REEMPLAZADO = "REEMPLAZADO";

    public record Checkout(String preapprovalId, Long subscriptionId, Long planId, String billingCycle,
                           BigDecimal amountArs, String estado, boolean cancelado) {}

    private static final String SELECCIONAR = "SELECT preapproval_id, subscription_id, plan_id, billing_cycle, amount_ars, "
            + "estado, cancelado_en IS NOT NULL AS cancelado FROM subscription_checkouts ";

    private final JdbcTemplate jdbc;

    private final RowMapper<Checkout> mapeo = (rs, i) -> new Checkout(
            rs.getString("preapproval_id"),
            rs.getLong("subscription_id"),
            rs.getLong("plan_id"),
            rs.getString("billing_cycle"),
            rs.getBigDecimal("amount_ars"),
            rs.getString("estado"),
            rs.getBoolean("cancelado"));

    public CheckoutsSuscripcion(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<Checkout> porPreapprovalId(String preapprovalId) {
        return jdbc.query(SELECCIONAR + "WHERE preapproval_id = ?", mapeo, preapprovalId).stream().findFirst();
    }

    /** Los que todavía no se acreditaron, el más nuevo primero. */
    public List<Checkout> pendientes(Long subscriptionId) {
        return jdbc.query(SELECCIONAR + "WHERE subscription_id = ? AND estado = 'PENDIENTE' ORDER BY created_at DESC",
                mapeo, subscriptionId);
    }

    /** Si ya estaba registrado, no lo toca. */
    @Transactional
    public void registrar(Checkout c) {
        jdbc.update("INSERT INTO subscription_checkouts (preapproval_id, subscription_id, plan_id, billing_cycle, amount_ars, estado) "
                        + "VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (preapproval_id) DO NOTHING",
                c.preapprovalId(), c.subscriptionId(), c.planId(), c.billingCycle(), c.amountArs(), c.estado());
    }

    /** Un checkout nuevo deja sin uso a los anteriores sin pagar: siguen registrados por si justo se pagaron. */
    @Transactional
    public void cancelarPendientesSalvo(Long subscriptionId, String preapprovalId) {
        jdbc.update("UPDATE subscription_checkouts SET cancelar = true "
                + "WHERE subscription_id = ? AND estado = 'PENDIENTE' AND preapproval_id <> ?", subscriptionId, preapprovalId);
    }

    @Transactional
    public void acreditar(String preapprovalId) {
        jdbc.update("UPDATE subscription_checkouts SET estado = 'ACREDITADO', cancelar = false WHERE preapproval_id = ?", preapprovalId);
    }

    @Transactional
    public void reemplazar(String preapprovalId) {
        jdbc.update("UPDATE subscription_checkouts SET estado = 'REEMPLAZADO', cancelar = true WHERE preapproval_id = ?", preapprovalId);
    }

    @Transactional
    public void reemplazarSalvo(Long subscriptionId, String preapprovalId) {
        jdbc.update("UPDATE subscription_checkouts SET estado = 'REEMPLAZADO', cancelar = true "
                + "WHERE subscription_id = ? AND preapproval_id <> ?", subscriptionId, preapprovalId);
    }

    /** Los que falta cancelar en Mercado Pago, de una suscripción o de todas (null). */
    public List<String> porCancelar(Long subscriptionId) {
        return jdbc.queryForList("SELECT preapproval_id FROM subscription_checkouts WHERE cancelar AND cancelado_en IS NULL "
                + "AND subscription_id = COALESCE(?::bigint, subscription_id) ORDER BY created_at", String.class, subscriptionId);
    }

    /** En su propia transacción: en Mercado Pago ya está cancelado, pase lo que pase con la que lo llama. */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void marcarCancelado(String preapprovalId) {
        jdbc.update("UPDATE subscription_checkouts SET cancelado_en = now() WHERE preapproval_id = ? AND cancelado_en IS NULL", preapprovalId);
    }
}
