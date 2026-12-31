package com.tranqui.app.service;

import com.tranqui.app.model.Invoice;
import com.tranqui.app.model.Subscription;
import com.tranqui.app.model.SubscriptionPayment;
import com.tranqui.app.model.SubscriptionStatus;
import com.tranqui.app.repository.InvoiceRepository;
import com.tranqui.app.repository.SubscriptionPaymentRepository;
import com.tranqui.app.repository.SubscriptionRepository;
import com.tranqui.eventos.data.SuscripcionAvisoData;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

@Service
@Transactional
public class SubscriptionReconciliationScheduler {

    private static final Logger log = LoggerFactory.getLogger(SubscriptionReconciliationScheduler.class);

    @Autowired
    private SubscriptionRepository subscriptionRepository;

    @Autowired
    private SubscriptionPaymentRepository paymentRepository;

    @Autowired
    private InvoiceRepository invoiceRepository;

    @Autowired
    private InvoiceService invoiceService;

    @Autowired
    private SubscriptionService subscriptionService;

    @Autowired
    private ResendEmailService resendEmailService;

    @Autowired
    private AvisoSuscripcionPublisher avisoSuscripcionPublisher;

    @Autowired
    private com.tranqui.app.repository.UsuarioRepository usuarioRepository;

    @org.springframework.beans.factory.annotation.Value("${suscripciones.externo:false}")
    private boolean suscripcionesExterno;

    // Las alertas que requieren acción humana no pueden quedar solo en el log (nadie lo mira
    // todos los días): se mandan por mail a todos los administradores.
    static void notificarAdmins(com.tranqui.app.repository.UsuarioRepository usuarioRepository, ResendEmailService resendEmailService,
                                String titulo, String mensaje) {
        List<com.tranqui.app.model.Usuario> admins;
        try {
            admins = usuarioRepository.findByRol(com.tranqui.app.model.Rol.ADMIN);
        } catch (Exception e) {
            log.error("No se pudo obtener la lista de administradores para la alerta '{}': {}", titulo, e.getMessage());
            return;
        }
        for (com.tranqui.app.model.Usuario admin : admins) {
            if (admin.getEmail() == null) continue;
            try {
                resendEmailService.enviarAlertaAdmin(admin.getEmail(), titulo, mensaje);
            } catch (Exception e) {
                log.error("No se pudo enviar la alerta '{}' a {}: {}", titulo, admin.getEmail(), e.getMessage());
            }
        }
    }

    /**
     * Cron diario de reconciliación y alertas (§11):
     * Se ejecuta todos los días a las 04:00 AM.
     */
    @Scheduled(cron = "0 0 4 * * ?")
    public void runDailyReconciliation() {
        if (suscripcionesExterno) {
            log.info("suscripciones.externo=true: no se ejecuta la reconciliación diaria en el monolito.");
            return;
        }
        log.info("Iniciando job diario de reconciliación de suscripciones y facturación...");

        // Primero: habla con Mercado Pago, y todavía no hay ninguna suscripción tomada.
        subscriptionService.cancelarCheckoutsReemplazados();
        checkUpcomingRenewals();
        checkCancelledSubscriptionsPeriodEnd();
        checkPaymentsWithoutInvoice();
        checkFailedInvoices();
        checkUnpaidRenewals();
        checkExpiredActiveSubscriptions();
        checkExpiringManualSubscriptions();
        checkMonotributoThreshold();

        log.info("Job diario de reconciliación completado exitosamente.");
    }

    /**
     * Verificación horaria de preavisos y cancelaciones cumplidas,
     * para no esperar hasta las 04:00 AM del día siguiente.
     */
    @Scheduled(cron = "0 0 * * * ?")
    @org.springframework.context.event.EventListener(org.springframework.boot.context.event.ApplicationReadyEvent.class)
    @Transactional
    public void runHourlyAlertsCheck() {
        if (suscripcionesExterno) {
            log.info("suscripciones.externo=true: no se ejecuta la verificación horaria de alertas en el monolito.");
            return;
        }
        try {
            log.info("Ejecutando verificación de preavisos de renovación y cancelaciones diferidas...");
            checkUpcomingRenewals();
            checkCancelledSubscriptionsPeriodEnd();
        } catch (Exception e) {
            log.error("Error durante la verificación horaria de alertas de suscripción: {}", e.getMessage(), e);
        }
    }

    /**
     * Check 0a: Preaviso de cobro/renovación a 3 días.
     * Busca suscripciones activas cuya fecha de cobro ocurra en los próximos 3 días
     * y envía el email preventivo con la opción de cancelar antes del débito.
     */
    public void checkUpcomingRenewals() {
        LocalDateTime now = LocalDateTime.now();
        LocalDateTime threeDaysAhead = now.plusDays(3).plusHours(6);
        List<Subscription> upcoming = subscriptionRepository.findUpcomingRenewalsNeedingNotice(now, threeDaysAhead);
        log.info("Verificando suscripciones próximas a renovar (ventana 3 días). Candidatas: {}", upcoming.size());

        for (Subscription sub : upcoming) {
            try {
                if (cambioMientrasTanto(sub)) continue;
                // Con el débito pausado no va a haber cobro automático que anunciar.
                if (sub.getProfessional() != null && sub.getProfessional().getEmail() != null && !subscriptionService.debitoPausado(sub)) {
                    avisoSuscripcionPublisher.publicar(sub, SuscripcionAvisoData.PREAVISO_RENOVACION, sub.getAmountArs(),
                            sub.getNextBillingDate() != null ? sub.getNextBillingDate() : sub.getCurrentPeriodEnd(),
                            null, sub.getBillingCycle(), null, null);
                    resendEmailService.enviarPreavisoRenovacionSuscripcion(
                            sub.getProfessional().getEmail(),
                            sub.getProfessional().getNombre(),
                            sub.getPlan() != null ? sub.getPlan().getName() : "Profesional",
                            sub.getAmountArs(),
                            sub.getNextBillingDate() != null ? sub.getNextBillingDate() : sub.getCurrentPeriodEnd(),
                            sub.getBillingCycle()
                    );
                    sub.setRenewalReminderSent(true);
                    subscriptionRepository.save(sub);
                    subscriptionService.logEvent(sub.getId(), "RENEWAL_PREAVISO_EMAIL_SENT",
                            "SYSTEM", "CRON",
                            "Preaviso de renovación a 3 días enviado a " + sub.getProfessional().getEmail());
                    log.info("Email de preaviso de renovación (3 días) enviado a {}", sub.getProfessional().getEmail());
                }
            } catch (Exception e) {
                log.error("Error al enviar preaviso de renovación para suscripción #{}: {}", sub.getId(), e.getMessage());
            }
        }
    }

    /**
     * Check 0b: Suscripciones canceladas cuyo período pagado (currentPeriodEnd) ha concluido.
     * En ese momento exacto el acceso se suspende y se envía el mail correspondiente.
     */
    @Transactional
    public void checkCancelledSubscriptionsPeriodEnd() {
        LocalDateTime now = LocalDateTime.now();
        List<Subscription> expiredCancelled = subscriptionRepository.findExpiredCancelledSubscriptions(now);
        for (Subscription sub : expiredCancelled) {
            try {
                if (cambioMientrasTanto(sub)) continue;
                String profEmail = (sub.getProfessional() != null) ? sub.getProfessional().getEmail() : "sin-email";
                String profNombre = (sub.getProfessional() != null) ? sub.getProfessional().getNombre() : "Profesional";
                log.info("Finalizando período de gracia de suscripción cancelada #{} (profesional {})",
                        sub.getId(), profEmail);
                SubscriptionStatus previo = sub.getStatus();
                sub.setStatus(SubscriptionStatus.CANCELLED);
                sub.setCancelAtPeriodEnd(false);
                subscriptionRepository.save(sub);

                subscriptionService.logEvent(sub.getId(), "SUBSCRIPTION_ACCESS_EXPIRED_AFTER_CANCELLATION",
                        previo != null ? previo.name() : null, SubscriptionStatus.CANCELLED.name(),
                        "SYSTEM", "CRON",
                        "Período pagado finalizado tras cancelación previa. Cuenta bloqueada.");

                if (sub.getProfessional() != null && sub.getProfessional().getEmail() != null) {
                    avisoSuscripcionPublisher.publicar(sub, SuscripcionAvisoData.SUSPENSION, null, null, null, null, null, null);
                    resendEmailService.enviarAvisoSuspensionSuscripcion(
                            profEmail,
                            profNombre,
                            sub.getPlan() != null ? sub.getPlan().getName() : "Profesional"
                    );
                }
            } catch (Exception e) {
                log.error("Error al procesar cancelación diferida de suscripción #{}: {}", sub.getId(), e.getMessage());
            }
        }
    }

    /**
     * Check 1: Payments sin invoice > 24 h
     */
    public void checkPaymentsWithoutInvoice() {
        LocalDateTime cutoff = LocalDateTime.now().minusHours(24);
        List<SubscriptionPayment> unInvoiced = paymentRepository.findApprovedPaymentsWithoutInvoiceOlderThan(cutoff);
        if (!unInvoiced.isEmpty()) {
            log.warn("ALERTA: Se encontraron {} pagos aprobados sin factura mayores a 24 horas.", unInvoiced.size());
            for (SubscriptionPayment p : unInvoiced) {
                try {
                    log.info("Reintentando emisión de factura para pago ID {}", p.getId());
                    invoiceService.generateInvoiceForPayment(p.getId());
                } catch (Exception e) {
                    log.error("Error al reintentar factura para pago ID {}: {}", p.getId(), e.getMessage());
                }
            }
        }
    }

    /**
     * Check 2: Invoices en FAILED
     */
    public void checkFailedInvoices() {
        List<Invoice> failed = invoiceRepository.findFailedInvoices();
        if (!failed.isEmpty()) {
            log.warn("ALERTA: Existen {} facturas en estado FAILED que requieren atención administrativa.", failed.size());
            notificarAdmins(usuarioRepository, resendEmailService, "Hay " + failed.size() + " facturas con error",
                    "Existen " + failed.size() + " facturas en estado FAILED que requieren atención administrativa.");
        }
    }

    /**
     * Terminó el período sin que entrara el pago de la renovación: pasan a PAST_DUE mientras corre la gracia.
     */
    public void checkUnpaidRenewals() {
        for (Subscription sub : subscriptionRepository.findUnpaidRenewals(LocalDateTime.now())) {
            try {
                if (cambioMientrasTanto(sub)) continue;
                subscriptionService.entrarEnGracia(sub, "SYSTEM", "CRON", "Terminó el período sin el pago de la renovación.");
            } catch (Exception e) {
                log.error("Error al pasar a gracia la suscripción #{}: {}", sub.getId(), e.getMessage());
            }
        }
    }

    /** Toma la suscripción. Si otro proceso (un cobro, por ejemplo) la cambió después de listarla, no se la toca. */
    private boolean cambioMientrasTanto(Subscription sub) {
        Integer version = sub.getVersion();
        subscriptionService.bloquear(sub);
        return !java.util.Objects.equals(version, sub.getVersion());
    }

    /**
     * Check 3: Subscriptions activas con next_billing_date vencida + gracia
     */
    @Transactional
    public void checkExpiredActiveSubscriptions() {
        LocalDateTime now = LocalDateTime.now();
        List<Subscription> expired = subscriptionRepository.findExpiredActiveSubscriptions(now);
        for (Subscription sub : expired) {
            try {
                if (cambioMientrasTanto(sub)) continue;
                String profEmail = (sub.getProfessional() != null) ? sub.getProfessional().getEmail() : "sin-email";
                String profNombre = (sub.getProfessional() != null) ? sub.getProfessional().getNombre() : "Profesional";
                log.warn("Suspendiendo suscripción #{} de {} por vencimiento de gracia", sub.getId(), profEmail);
                SubscriptionStatus estadoPrevio = sub.getStatus();
                sub.setStatus(SubscriptionStatus.SUSPENDED);
                subscriptionRepository.save(sub);
                subscriptionService.logEvent(sub.getId(), "SUBSCRIPTION_SUSPENDED_GRACE_EXPIRED",
                        estadoPrevio != null ? estadoPrevio.name() : null, SubscriptionStatus.SUSPENDED.name(),
                        "SYSTEM", "CRON",
                        "Suscripción suspendida tras vencer la ventana de gracia.");

                if (sub.getProfessional() != null && sub.getProfessional().getEmail() != null) {
                    avisoSuscripcionPublisher.publicar(sub, SuscripcionAvisoData.SUSPENSION, null, null, null, null, null, null);
                    resendEmailService.enviarAvisoSuspensionSuscripcion(
                            profEmail,
                            profNombre,
                            sub.getPlan() != null ? sub.getPlan().getName() : "Profesional"
                    );
                }
            } catch (Exception e) {
                log.error("Error al procesar suspensión de suscripción #{}: {}", sub.getId(), e.getMessage());
            }
        }
    }

    /**
     * Check 4: Altas manuales con current_period_end < 7 días
     */
    @Transactional
    public void checkExpiringManualSubscriptions() {
        LocalDateTime now = LocalDateTime.now();
        LocalDateTime sevenDays = now.plusDays(7);
        List<Subscription> expiring = subscriptionRepository.findExpiringManualSubscriptions(now, sevenDays);
        for (Subscription sub : expiring) {
            try {
                String profEmail = (sub.getProfessional() != null) ? sub.getProfessional().getEmail() : "sin-email";
                String profNombre = (sub.getProfessional() != null) ? sub.getProfessional().getNombre() : "Profesional";
                log.info("Aviso preventivo: Suscripción manual #{} (profesional {}) vence el {}",
                        sub.getId(), profEmail, sub.getCurrentPeriodEnd());
                if (sub.getCurrentPeriodEnd() != null) {
                    long dias = java.time.temporal.ChronoUnit.DAYS.between(now.toLocalDate(), sub.getCurrentPeriodEnd().toLocalDate());
                    // Un aviso a 7, 3 y 1 día del vencimiento. Este check corre una vez por día, así que
                    // cada umbral matchea un solo día (con <= 1 el último aviso salía dos veces).
                    if (dias == 7 || dias == 3 || dias == 1) {
                        avisoSuscripcionPublisher.publicar(sub, SuscripcionAvisoData.VENCIMIENTO_MANUAL, null,
                                sub.getCurrentPeriodEnd(), null, null, null, (int) dias);
                        resendEmailService.enviarAvisoVencimientoManualSuscripcion(
                                profEmail,
                                profNombre,
                                sub.getPlan() != null ? sub.getPlan().getName() : "Profesional",
                                sub.getCurrentPeriodEnd(),
                                (int) dias
                        );
                    }
                }
            } catch (Exception e) {
                log.error("Error enviando email de aviso manual para suscripción #{}: {}", sub.getId(), e.getMessage());
            }
        }
    }

    /**
     * Check 5: Acumulado rodante 12 meses vs Tope de Categoría Monotributo (§3)
     */
    public void checkMonotributoThreshold() {
        LocalDateTime twelveMonthsAgo = LocalDateTime.now().minusMonths(12);
        BigDecimal sum12m = paymentRepository.sumApprovedPaymentsSince(twelveMonthsAgo);

        BigDecimal topeCatA = new BigDecimal("12009410.00");
        BigDecimal umbral80 = topeCatA.multiply(new BigDecimal("0.80"));

        if (sum12m.compareTo(umbral80) >= 0) {
            log.warn("ALERTA MONOTRIBUTO: La facturación rodante de los últimos 12 meses ($ {}) superó el 80% del tope de Categoría A ($ {})",
                    sum12m, topeCatA);
            notificarAdmins(usuarioRepository, resendEmailService, "Facturación cerca del tope de monotributo",
                    "La facturación de los últimos 12 meses ($ " + sum12m + ") superó el 80% del tope de la Categoría A ($ " + topeCatA + ").");
        }
    }
}
