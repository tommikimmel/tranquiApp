package com.tranqui.app.model;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.DynamicUpdate;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** Un checkout de suscripción (preapproval de Mercado Pago), con el plan, ciclo y monto que se eligieron. */
@Entity
@Table(name = "subscription_checkouts", indexes = {
        @Index(name = "idx_subscription_checkouts_sub_id", columnList = "subscription_id")
})
@DynamicUpdate // cancelado_en se marca en otra transacción: guardar otro campo no puede pisarlo
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SubscriptionCheckout {

    /** Sin acreditar, el que cobra la suscripción, o el que quedó atrás por otro. */
    public enum Estado { PENDIENTE, ACREDITADO, REEMPLAZADO }

    @Id
    @Column(name = "preapproval_id", length = 100)
    private String preapprovalId;

    @Column(name = "subscription_id", nullable = false)
    private Long subscriptionId;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "plan_id", nullable = false, foreignKey = @ForeignKey(ConstraintMode.NO_CONSTRAINT))
    private Plan plan;

    @Column(name = "billing_cycle", nullable = false, length = 20)
    private String billingCycle;

    @Column(name = "amount_ars", nullable = false, precision = 12, scale = 2)
    private BigDecimal amountArs;

    @Enumerated(EnumType.STRING)
    @Column(name = "estado", nullable = false, length = 20)
    private Estado estado;

    /** Hay que cancelarlo en Mercado Pago. */
    @Column(name = "cancelar", nullable = false)
    private boolean cancelar;

    @Column(name = "cancelado_en")
    private LocalDateTime canceladoEn;

    @Builder.Default
    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt = LocalDateTime.now();
}
