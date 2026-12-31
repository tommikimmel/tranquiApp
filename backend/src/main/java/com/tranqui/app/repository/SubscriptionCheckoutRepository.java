package com.tranqui.app.repository;

import com.tranqui.app.model.SubscriptionCheckout;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

@Repository
public interface SubscriptionCheckoutRepository extends JpaRepository<SubscriptionCheckout, String> {

    /** El más nuevo primero. */
    List<SubscriptionCheckout> findBySubscriptionIdOrderByCreatedAtDesc(Long subscriptionId);

    @Query("SELECT c.preapprovalId FROM SubscriptionCheckout c WHERE c.cancelar = true AND c.canceladoEn IS NULL ORDER BY c.createdAt")
    List<String> porCancelar();

    /** En su propia transacción: en Mercado Pago ya está cancelado, pase lo que pase con la que lo llama. */
    @Modifying
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    @Query("UPDATE SubscriptionCheckout c SET c.canceladoEn = :ahora WHERE c.preapprovalId = :id AND c.canceladoEn IS NULL")
    void marcarCancelado(@Param("id") String preapprovalId, @Param("ahora") LocalDateTime ahora);
}
