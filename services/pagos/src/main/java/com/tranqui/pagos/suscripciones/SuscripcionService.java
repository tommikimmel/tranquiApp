package com.tranqui.pagos.suscripciones;

import com.tranqui.eventos.Topicos;
import com.tranqui.eventos.data.SuscripcionAvisoData;
import com.tranqui.eventos.data.SuscripcionCambioEstadoV2Data;
import com.tranqui.eventos.outbox.OutboxPublisher;
import com.tranqui.pagos.datos.CheckoutsSuscripcion;
import com.tranqui.pagos.datos.CheckoutsSuscripcion.Checkout;
import com.tranqui.pagos.datos.EventosSuscripcion;
import com.tranqui.pagos.datos.PagosSuscripcion;
import com.tranqui.pagos.datos.Planes;
import com.tranqui.pagos.datos.Suscripciones;
import com.tranqui.pagos.datos.Suscriptores;
import com.tranqui.pagos.mp.MercadoPagoAdminApi;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.Period;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

/**
 * Lógica de negocio de suscripciones, traducción fiel de SubscriptionService y PlanService del monolito
 * a JDBC sobre las clases de datos de S2a.
 *
 * <p>NOTA: A diferencia del monolito, en este servicio NO hay migración de 14 días de gracia al arrancar. Los planes
 * los siembra la migración V4 y las suscripciones iniciales provienen de la carga inicial (CargaInicialSuscripciones).
 */
@Service
public class SuscripcionService {

    private static final Logger log = LoggerFactory.getLogger(SuscripcionService.class);

    private static final int DIAS_GRACIA = 7;
    private static final String CUENTA_ELIMINADA = "SUBSCRIPTION_CANCELLED_ACCOUNT_DELETED";
    private static final String CAMBIO_EN_MP = "MP_PREAPPROVAL_STATUS_CHANGED";
    private static final String DEBITO_PAUSADO = "Débito pausado en Mercado Pago. ";
    private static final BigDecimal TOLERANCIA_REDONDEO = new BigDecimal("0.01");

    private final Suscripciones suscripciones;
    private final Planes planes;
    private final PagosSuscripcion pagosSuscripcion;
    private final CheckoutsSuscripcion checkouts;
    private final EventosSuscripcion eventosSuscripcion;
    private final Suscriptores suscriptores;
    private final OutboxPublisher outboxPublisher;
    private final AvisoSuscripcionPublisher avisoSuscripcionPublisher;
    private final FacturacionSuscripciones facturacionSuscripciones;
    private final MercadoPagoAdminApi mercadoPagoAdminApi;

    public SuscripcionService(
            Suscripciones suscripciones,
            Planes planes,
            PagosSuscripcion pagosSuscripcion,
            CheckoutsSuscripcion checkouts,
            EventosSuscripcion eventosSuscripcion,
            Suscriptores suscriptores,
            OutboxPublisher outboxPublisher,
            AvisoSuscripcionPublisher avisoSuscripcionPublisher,
            FacturacionSuscripciones facturacionSuscripciones,
            MercadoPagoAdminApi mercadoPagoAdminApi
    ) {
        this.suscripciones = suscripciones;
        this.planes = planes;
        this.pagosSuscripcion = pagosSuscripcion;
        this.checkouts = checkouts;
        this.eventosSuscripcion = eventosSuscripcion;
        this.suscriptores = suscriptores;
        this.outboxPublisher = outboxPublisher;
        this.avisoSuscripcionPublisher = avisoSuscripcionPublisher;
        this.facturacionSuscripciones = facturacionSuscripciones;
        this.mercadoPagoAdminApi = mercadoPagoAdminApi;
    }

    /**
     * Inicia el checkout de Mercado Pago (preapproval recurrente) para un profesional.
     */
    @Transactional
    public String iniciarCheckout(Long professionalId, Long planId, String billingCycleInput) {
        Suscriptores.Suscriptor profesional = suscriptores.porId(professionalId)
                .orElseThrow(() -> new IllegalArgumentException("Profesional no encontrado"));
        Planes.Plan plan = planes.porId(planId)
                .orElseThrow(() -> new IllegalArgumentException("Plan no encontrado (planId): " + planId));

        if (Boolean.FALSE.equals(plan.isActive())) {
            throw new IllegalArgumentException("El plan elegido (planId) no está disponible");
        }
        exigirQuePuedaRecetar(profesional, plan);

        String billingCycle = billingCycleInput == null || billingCycleInput.isBlank() ? "monthly" : billingCycleInput.toLowerCase(Locale.ROOT);
        if (!"monthly".equals(billingCycle) && !"annual".equals(billingCycle)) {
            throw new IllegalArgumentException("El ciclo de facturación (billingCycle) tiene que ser MONTHLY o ANNUAL");
        }
        if ("annual".equals(billingCycle) && plan.priceArsAnual() == null) {
            throw new IllegalStateException("El plan " + plan.name() + " todavía no tiene precio anual configurado.");
        }
        BigDecimal montoElegido = "annual".equals(billingCycle) ? plan.priceArsAnual() : plan.priceArs();

        Suscripciones.Suscripcion sub = suscripcionBloqueada(professionalId, plan);
        if (matriculaRechazada(sub)) {
            throw new IllegalStateException("Tu matrícula fue rechazada: vas a poder contratar un plan cuando se apruebe. Escribinos a soporte para revisarla.");
        }

        try {
            MercadoPagoAdminApi.PreapprovalMp preapproval = mercadoPagoAdminApi.crearPreapproval(
                    profesional.email(), plan.name(), montoElegido, "annual".equals(billingCycle), sub.id()
            );
            cancelarSiNoSeGuarda(preapproval.id());

            // El plan, ciclo y monto quedan en el checkout: la suscripción no cambia hasta que se acredite el pago.
            checkouts.registrar(new Checkout(preapproval.id(), sub.id(), plan.id(), billingCycle, montoElegido,
                    CheckoutsSuscripcion.PENDIENTE, false));
            checkouts.cancelarPendientesSalvo(sub.id(), preapproval.id());
            cancelarReemplazadosTrasCommit(sub.id());

            logEvent(sub.id(), "MP_CHECKOUT_CREATED", null, null, "professional", String.valueOf(professionalId),
                    "Preapproval creado: " + preapproval.id() + " para plan " + plan.code() + " (" + billingCycle + ")");

            return preapproval.initPoint();
        } catch (IllegalStateException e) {
            throw e;
        } catch (com.mercadopago.exceptions.MPApiException e) {
            Integer status = e.getApiResponse() != null ? e.getApiResponse().getStatusCode() : null;
            String detalle = e.getApiResponse() != null ? e.getApiResponse().getContent() : e.getMessage();
            log.error("Error de la API de Mercado Pago creando checkout para profesional {} (status {}): {}",
                    professionalId, status, detalle);
            String mensaje = (status != null && status == 429)
                    ? "Mercado Pago está limitando temporalmente los intentos de pago. Esperá unos minutos y volvé a intentar."
                    : "No se pudo iniciar el pago con Mercado Pago. Intentá de nuevo en unos minutos.";
            throw new IllegalStateException(mensaje, e);
        } catch (Exception e) {
            log.error("Error creando checkout de Mercado Pago para profesional {}: {}", professionalId, e.getMessage(), e);
            throw new IllegalStateException("No se pudo iniciar el pago con Mercado Pago. Intentá de nuevo en unos minutos.", e);
        }
    }

    private void exigirQuePuedaRecetar(Suscriptores.Suscriptor profesional, Planes.Plan plan) {
        if (Boolean.TRUE.equals(plan.requiresPrescriber()) && !esPsiquiatraOMedico(profesional)) {
            throw new IllegalStateException("El plan " + plan.name() + " es solo para profesionales que pueden recetar.");
        }
    }

    /** La suscripción del profesional (la crea si no tiene), tomada hasta el fin de la transacción. */
    private Suscripciones.Suscripcion suscripcionBloqueada(Long professionalId, Planes.Plan plan) {
        if (suscripciones.porProfesionalId(professionalId).isEmpty()) {
            LocalDateTime now = LocalDateTime.now();
            suscripciones.crearSiNoExiste(new Suscripciones.Suscripcion(
                    null, 0, professionalId, plan.id(), "PENDING_VERIFICATION", 1,
                    "MANUAL_TRANSFER", null, plan.priceArs(), "monthly", null, null,
                    null, null, false, null, false, now, now
            ));
        }
        Long id = suscripciones.porProfesionalId(professionalId).orElseThrow().id();
        suscripciones.bloquear(id);
        return suscripciones.porId(id).orElseThrow();
    }

    /** Si el checkout no llega a guardarse, el preapproval recién creado no puede quedar cobrable. */
    private void cancelarSiNoSeGuarda(String preapprovalId) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCompletion(int estado) {
                if (estado != STATUS_COMMITTED) {
                    cancelarEnMercadoPago(preapprovalId);
                }
            }
        });
    }

    private void cancelarReemplazadosTrasCommit(Long subscriptionId) {
        trasCommit(() -> {
            try {
                checkouts.porCancelar(subscriptionId).forEach(this::cancelarEnMercadoPago);
            } catch (RuntimeException e) {
                log.warn("Quedan preapprovals por cancelar de la suscripción {}; los reintenta la reconciliación: {}",
                        subscriptionId, e.getMessage());
            }
        });
    }

    /** Reintenta los preapprovals reemplazados que no se pudieron cancelar en su momento. */
    public void cancelarCheckoutsReemplazados() {
        checkouts.porCancelar(null).forEach(this::cancelarEnMercadoPago);
    }

    private void cancelarEnMercadoPago(String preapprovalId) {
        try {
            try {
                mercadoPagoAdminApi.cancelarPreapproval(preapprovalId);
            } catch (Exception e) {
                // Cancelar uno ya cancelado también da error.
                MercadoPagoAdminApi.PreapprovalMp actual = mercadoPagoAdminApi.obtenerPreapproval(preapprovalId);
                if (actual == null || !"cancelled".equalsIgnoreCase(actual.status())) {
                    throw e;
                }
            }
            checkouts.marcarCancelado(preapprovalId);
        } catch (Exception e) {
            log.warn("No se pudo cancelar el preapproval {} en Mercado Pago: {}", preapprovalId, e.getMessage());
        }
    }

    /**
     * El período en curso está pago. Fuera de ACTIVE no alcanza con la fecha: hay suscripciones con un vencimiento
     * que adelantó un cobro rechazado.
     */
    private boolean periodoPago(Suscripciones.Suscripcion sub, LocalDateTime now) {
        return sub.currentPeriodEnd() != null && sub.currentPeriodEnd().isAfter(now)
                && ("ACTIVE".equals(sub.status()) || pagosSuscripcion.cubre(sub.id(), now));
    }

    /** El vencimiento que queda al cancelar: el del período, o ahora si no se pagó. Repetir la cancelación no lo cambia. */
    public LocalDateTime vencimientoAlCancelar(Suscripciones.Suscripcion sub) {
        LocalDateTime now = LocalDateTime.now();
        boolean impago = sub.currentPeriodEnd() != null && sub.currentPeriodEnd().isAfter(now)
                && !"CANCELLED".equals(sub.status()) && !periodoPago(sub, now);
        return impago ? now : sub.currentPeriodEnd();
    }

    /** Alguna vez tuvo un período pago (u otorgado). Se consulta antes de guardar la cancelación, que cambia el estado. */
    public boolean tuvoPeriodoPago(Suscripciones.Suscripcion sub) {
        return sub.currentPeriodEnd() != null
                && ("ACTIVE".equals(sub.status()) || pagosSuscripcion.cubre(sub.id(), LocalDate.EPOCH.atStartOfDay()));
    }

    /**
     * Evalúa si el profesional tiene habilitada una funcionalidad según su plan y profesión.
     */
    public boolean hasFeature(Long professionalId, String featureKey) {
        if (professionalId == null) return false;

        Suscriptores.Suscriptor usuario = suscriptores.porId(professionalId).orElse(null);
        if (usuario == null) return false;

        if ("ADMIN".equals(usuario.rol())) {
            return true;
        }

        Optional<Suscripciones.Suscripcion> subOpt = suscripciones.porProfesionalId(professionalId);
        if (subOpt.isEmpty()) {
            if ("recetas_electronicas".equals(featureKey) && esPsiquiatraOMedico(usuario)) {
                return true;
            }
            return false;
        }

        Suscripciones.Suscripcion sub = subOpt.get();
        boolean periodoVigente = sub.currentPeriodEnd() != null && sub.currentPeriodEnd().isAfter(LocalDateTime.now());
        boolean statusPermitido = "ACTIVE".equals(sub.status())
                || "PAST_DUE".equals(sub.status())
                || ("CANCELLED".equals(sub.status()) && periodoVigente);

        if (!statusPermitido) {
            return false;
        }

        if (sub.planId() == null) return false;

        return planes.existePorPlanIdYFeatureKey(sub.planId(), featureKey);
    }

    private boolean esPsiquiatraOMedico(Suscriptores.Suscriptor usuario) {
        String profession = usuario.profession();
        return profession == null || profession.isBlank() || !"psicologo".equals(profession.trim().toLowerCase().replace('ó', 'o'));
    }

    /**
     * Evalúa si el profesional tiene acceso al sistema según el paywall en tiempo real.
     */
    public boolean isAccessAllowed(Long userId) {
        if (userId == null) return false;

        Suscriptores.Suscriptor usuario = suscriptores.porId(userId).orElse(null);
        if (usuario == null) return false;
        if (!"PSIQUIATRA".equals(usuario.rol())) return true;

        Suscripciones.Suscripcion sub = suscripciones.porProfesionalId(userId).orElse(null);
        if (sub == null) return false;

        boolean periodoVigente = sub.currentPeriodEnd() != null && sub.currentPeriodEnd().isAfter(LocalDateTime.now());
        boolean statusValido = "ACTIVE".equals(sub.status())
                || ("CANCELLED".equals(sub.status()) && periodoVigente);

        if (!statusValido) return false;
        if (sub.currentPeriodEnd() == null) return false;

        return periodoVigente;
    }

    /**
     * Cancela la renovación recurrente de la suscripción a pedido del profesional.
     */
    @Transactional
    public Suscripciones.Suscripcion cancelarSuscripcionPorProfesional(Long professionalId) {
        Suscripciones.Suscripcion sub = suscripciones.porProfesionalId(professionalId)
                .orElseThrow(() -> new IllegalArgumentException("Suscripción no encontrada para el profesional: " + professionalId));
        suscripciones.bloquear(sub.id());
        sub = suscripciones.porId(sub.id()).orElseThrow();

        if (Boolean.TRUE.equals(sub.cancelAtPeriodEnd())) {
            return sub;
        }

        LocalDateTime now = LocalDateTime.now();

        // También si el último pago fue manual: el débito automático sigue vivo hasta que se cancela.
        if (sub.mpPreapprovalId() != null && !sub.mpPreapprovalId().isBlank()) {
            try {
                log.info("Cancelando suscripción en Mercado Pago (preapproval: {}) para profesional {}", sub.mpPreapprovalId(), professionalId);
                mercadoPagoAdminApi.cancelarPreapproval(sub.mpPreapprovalId());
                checkouts.marcarCancelado(sub.mpPreapprovalId());
            } catch (com.mercadopago.exceptions.MPApiException e) {
                String detalle = e.getApiResponse() != null ? e.getApiResponse().getContent() : e.getMessage();
                log.error("Error de la API de Mercado Pago cancelando preapproval {} para profesional {} (status {}): {}",
                        sub.mpPreapprovalId(), professionalId,
                        e.getApiResponse() != null ? e.getApiResponse().getStatusCode() : null, detalle);
                throw new IllegalStateException(
                        "No se pudo cancelar el cobro recurrente en Mercado Pago. Intentá de nuevo o escribinos a soporte.", e);
            } catch (Exception e) {
                log.error("Error cancelando preapproval {} en Mercado Pago para profesional {}: {}",
                        sub.mpPreapprovalId(), professionalId, e.getMessage(), e);
                throw new IllegalStateException(
                        "No se pudo cancelar el cobro recurrente en Mercado Pago. Intentá de nuevo o escribinos a soporte.", e);
            }
        }

        reemplazarPendientes(sub);

        String estadoPrevio = sub.status();
        boolean rechazada = "REJECTED".equals(estadoPrevio);
        // Ese mail promete acceso hasta el fin del período: sin un período pago o con la matrícula rechazada no lo hay.
        boolean avisar = !rechazada && tuvoPeriodoPago(sub);
        String nuevoEstado = rechazada ? "REJECTED" : periodoPago(sub, now) ? "ACTIVE" : "CANCELLED";

        Suscripciones.Suscripcion actualizada = new Suscripciones.Suscripcion(
                sub.id(), sub.version(), sub.professionalId(), sub.planId(), nuevoEstado, sub.seats(),
                sub.billingSource(), sub.mpPreapprovalId(), sub.amountArs(), sub.billingCycle(),
                sub.nextBillingDate(), sub.currentPeriodStart(), vencimientoAlCancelar(sub), sub.graceUntil(),
                true, now, sub.renewalReminderSent(), sub.createdAt(), now
        );
        suscripciones.actualizar(actualizada);
        sub = suscripciones.porId(sub.id()).orElse(actualizada);

        logEvent(sub.id(), "SUBSCRIPTION_CANCELLED_BY_PROFESSIONAL",
                estadoPrevio, sub.status(),
                "PROFESSIONAL", String.valueOf(professionalId),
                "Renovación cancelada por el profesional. Acceso habilitado hasta: " + sub.currentPeriodEnd());

        if (avisar) {
            avisoSuscripcionPublisher.publicar(sub, nombrePlan(sub), SuscripcionAvisoData.CANCELACION_CONFIRMADA, null,
                    sub.currentPeriodEnd(), null, null, null, null);
        }

        return sub;
    }

    /** Al cancelar la suscripción, los checkouts que quedaron sin pagar tampoco pueden seguir cobrables. */
    @Transactional
    public void reemplazarPendientes(Suscripciones.Suscripcion sub) {
        checkouts.reemplazarSalvo(sub.id(), sub.mpPreapprovalId() != null ? sub.mpPreapprovalId() : "");
        cancelarReemplazadosTrasCommit(sub.id());
    }

    /**
     * Corta el débito vigente y los checkouts pendientes. Si Mercado Pago no responde, los reintenta la reconciliación.
     * Quien llama tiene tomada la suscripción y le saca el preapproval: así el aviso de su cancelación no la cambia.
     */
    @Transactional
    public void cortarDebitos(Suscripciones.Suscripcion sub) {
        if (sub.mpPreapprovalId() != null && !sub.mpPreapprovalId().isBlank()) {
            checkouts.registrar(condicionesVigentes(sub));
        }
        checkouts.reemplazarSalvo(sub.id(), "");
        cancelarReemplazadosTrasCommit(sub.id());
    }

    /** Cuenta eliminada: no se cobra más. */
    @Transactional
    public void cancelarPorCuentaEliminada(Long professionalId) {
        Suscripciones.Suscripcion sub = suscripciones.porProfesionalId(professionalId).orElse(null);
        if (sub == null) return;
        suscripciones.bloquear(sub.id());
        sub = suscripciones.porId(sub.id()).orElseThrow();
        cortarDebitos(sub);

        LocalDateTime now = LocalDateTime.now();
        suscripciones.actualizar(new Suscripciones.Suscripcion(
                sub.id(), sub.version(), sub.professionalId(), sub.planId(), "CANCELLED", sub.seats(),
                sub.billingSource(), null, sub.amountArs(), sub.billingCycle(),
                sub.nextBillingDate(), sub.currentPeriodStart(), sub.currentPeriodEnd(), sub.graceUntil(),
                true, now, sub.renewalReminderSent(), sub.createdAt(), now
        ));
        logEvent(sub.id(), CUENTA_ELIMINADA, sub.status(), "CANCELLED", "SYSTEM", String.valueOf(professionalId),
                "Suscripción cancelada porque se eliminó la cuenta.");
    }

    private boolean cuentaEliminada(Long subscriptionId) {
        return eventosSuscripcion.porSuscripcionId(subscriptionId).stream().anyMatch(e -> CUENTA_ELIMINADA.equals(e.eventType()));
    }

    /** La última resolución fue un rechazo. Si la copia de identidad la da por verificada, se aprobó después. */
    private boolean matriculaRechazada(Suscripciones.Suscripcion sub) {
        if (suscriptores.porId(sub.professionalId()).filter(s -> Boolean.TRUE.equals(s.verificadoAdmin())).isPresent()) {
            return false;
        }
        return "REJECTED".equals(sub.status()) || eventosSuscripcion.porSuscripcionId(sub.id()).stream()
                .map(EventosSuscripcion.Evento::eventType)
                .filter(t -> "PROFESSIONAL_REJECTED".equals(t) || "PROFESSIONAL_VERIFIED".equals(t))
                .findFirst().filter("PROFESSIONAL_REJECTED"::equals).isPresent();
    }

    /** El último aviso de Mercado Pago sobre el débito vigente fue una pausa. */
    public boolean debitoPausado(Suscripciones.Suscripcion sub) {
        return eventosSuscripcion.porSuscripcionId(sub.id()).stream()
                .filter(e -> CAMBIO_EN_MP.equals(e.eventType()) && Objects.equals(e.actorId(), sub.mpPreapprovalId()))
                .findFirst().filter(e -> e.payloadJson() != null && e.payloadJson().startsWith(DEBITO_PAUSADO)).isPresent();
    }

    /**
     * Registra un pago manual idempotente por clave.
     */
    @Transactional
    public PagosSuscripcion.PagoSuscripcion registerManualPayment(
            Long adminId,
            Long professionalId,
            Long planId,
            BigDecimal amountArs,
            String method,
            LocalDateTime periodStart,
            LocalDateTime periodEnd,
            String receiptReference,
            String notes,
            boolean emitInvoice,
            String idempotencyKey
    ) {
        if (idempotencyKey == null || idempotencyKey.isBlank()) {
            throw new IllegalArgumentException("La clave de idempotencia es obligatoria");
        }

        Optional<PagosSuscripcion.PagoSuscripcion> existente = pagosSuscripcion.porClaveIdempotencia(idempotencyKey);
        if (existente.isPresent()) {
            log.info("Pago idempotente ya registrado con key {}", idempotencyKey);
            return existente.get();
        }

        Suscriptores.Suscriptor prof = suscriptores.porId(professionalId)
                .orElseThrow(() -> new IllegalArgumentException("Profesional no encontrado: " + professionalId));
        Planes.Plan plan = planes.porId(planId)
                .orElseThrow(() -> new IllegalArgumentException("Plan no encontrado: " + planId));

        exigirQuePuedaRecetar(prof, plan);

        LocalDateTime now = LocalDateTime.now();
        LocalDateTime start = periodStart != null ? periodStart : now;
        LocalDateTime end = periodEnd != null ? periodEnd : start.plusMonths(1);
        if (!end.isAfter(start)) {
            throw new IllegalArgumentException("El fin del período (periodEnd) tiene que ser posterior al inicio (periodStart)");
        }

        Suscripciones.Suscripcion sub = suscripcionBloqueada(prof.id(), plan);
        existente = pagosSuscripcion.porClaveIdempotencia(idempotencyKey);
        if (existente.isPresent()) {
            return existente.get();
        }

        LocalDateTime inicioActual = start;
        if (periodoPago(sub, now) && sub.currentPeriodEnd().isAfter(start)) {
            // Renovar suma: el mismo lapso que cargó el admin, a continuación del período vigente.
            Period lapso = Period.between(start.toLocalDate(), end.toLocalDate());
            start = sub.currentPeriodEnd();
            end = start.plus(lapso);
            inicioActual = sub.currentPeriodStart() != null ? sub.currentPeriodStart() : now;
        }
        LocalDateTime grace = end.plusDays(DIAS_GRACIA);

        String source = method != null && !method.isBlank() ? method.toUpperCase() : "MANUAL_TRANSFER";

        String estadoPrevioPagoManual = sub.status();

        String preapproval = sub.mpPreapprovalId();
        if (preapproval != null && !preapproval.isBlank()) {
            // El monto del pago manual no es el del débito automático: se guardan sus condiciones antes de pisarlas.
            checkouts.registrar(condicionesVigentes(sub));
            if (!plan.id().equals(condicionesVigentes(sub).planId())) {
                // Cambió de plan: el débito del plan anterior no puede seguir.
                checkouts.reemplazar(preapproval);
                cancelarReemplazadosTrasCommit(sub.id());
                preapproval = null;
            }
        }

        Suscripciones.Suscripcion actualizada = new Suscripciones.Suscripcion(
                sub.id(), sub.version(), sub.professionalId(), plan.id(), "ACTIVE",
                sub.seats() != null ? sub.seats() : 1, source, preapproval,
                amountArs != null ? amountArs : plan.priceArs(), sub.billingCycle(),
                end, inicioActual, end, grace, false, null, false, sub.createdAt(), now
        );
        suscripciones.actualizar(actualizada);
        sub = suscripciones.porId(sub.id()).orElse(actualizada);

        PagosSuscripcion.PagoSuscripcion pago = new PagosSuscripcion.PagoSuscripcion(
                null, sub.id(), prof.id(), null, idempotencyKey, source, "APPROVED",
                amountArs != null ? amountArs : plan.priceArs(), now, start, end, null,
                adminId, receiptReference, notes, now
        );
        Long pagoId = pagosSuscripcion.insertarNuevo(pago);
        pago = pagosSuscripcion.porId(pagoId).orElseThrow();

        logEvent(sub.id(), "MANUAL_PAYMENT_ACTIVATED",
                estadoPrevioPagoManual, "ACTIVE",
                "ADMIN", String.valueOf(adminId),
                "Método: " + method + ", Monto: " + pago.amountArs() + ", Período hasta: " + end);

        if (emitInvoice && !"COURTESY".equalsIgnoreCase(method)) {
            emitirFacturaTrasCommit(pago.id(), "pago manual");
        }

        if (!"COURTESY".equalsIgnoreCase(method)) {
            avisoSuscripcionPublisher.publicar(sub, plan.name(), SuscripcionAvisoData.PAGO_CONFIRMADO, pago.amountArs(),
                    start, end, null,
                    receiptReference != null && !receiptReference.isBlank() ? receiptReference : "Pago Manual " + method, null);
        }

        return pago;
    }

    /**
     * Emite la factura electrónica tras el commit de la transacción actual.
     */
    public void emitirFacturaTrasCommit(Long paymentId, String contexto) {
        trasCommit(() -> facturacionSuscripciones.emitirFactura(paymentId, contexto));
    }

    private static void trasCommit(Runnable tarea) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            tarea.run();
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                tarea.run();
            }
        });
    }

    /**
     * Procesa cobro exitoso proveniente del webhook subscription_authorized_payment.
     */
    @Transactional
    public PagosSuscripcion.PagoSuscripcion processMercadoPagoPaymentWebhook(
            String mpPaymentId,
            String mpPreapprovalId,
            BigDecimal amount,
            String status
    ) {
        Suscripciones.Suscripcion sub = checkouts.porPreapprovalId(mpPreapprovalId)
                .flatMap(c -> suscripciones.porId(c.subscriptionId()))
                .or(() -> suscripciones.porMpPreapprovalId(mpPreapprovalId))
                .orElse(null);
        if (sub == null) {
            log.warn("Webhook Mercado Pago recibido para preapproval desconocido: {}", mpPreapprovalId);
            return pagosSuscripcion.porMpPaymentId(mpPaymentId).orElse(null);
        }

        return registrarPagoMp(sub.id(), mpPreapprovalId, mpPaymentId, amount, status);
    }

    /**
     * Procesa cobro exitoso proveniente del webhook payment genérico con external_reference sub-{id}.
     */
    @Transactional
    public PagosSuscripcion.PagoSuscripcion processMercadoPagoPaymentByExternalReference(
            String externalReference,
            String mpPaymentId,
            BigDecimal amount,
            String status
    ) {
        return processMercadoPagoPaymentByExternalReference(externalReference, mpPaymentId, amount, status, null);
    }

    @Transactional
    public PagosSuscripcion.PagoSuscripcion processMercadoPagoPaymentByExternalReference(
            String externalReference,
            String mpPaymentId,
            BigDecimal amount,
            String status,
            String mpPreapprovalId
    ) {
        if (externalReference == null || !externalReference.startsWith("sub-")) {
            return null;
        }
        Long subscriptionId;
        try {
            subscriptionId = Long.parseLong(externalReference.substring(4));
        } catch (NumberFormatException e) {
            log.warn("external_reference de suscripción con formato inesperado: {}", externalReference);
            return null;
        }

        if (suscripciones.porId(subscriptionId).isEmpty()) {
            log.warn("Webhook de pago de Mercado Pago recibido para suscripción desconocida: {}", subscriptionId);
            return pagosSuscripcion.porMpPaymentId(mpPaymentId).orElse(null);
        }

        return registrarPagoMp(subscriptionId, mpPreapprovalId, mpPaymentId, amount, status);
    }

    /** Lo que se sabe del pago: un estado intermedio (o uno que no se conoce) no es ni un cobro ni un rechazo. */
    private static String resultadoDe(String status) {
        return switch (status != null ? status.toLowerCase() : "") {
            case "approved" -> "APPROVED";
            case "rejected", "cancelled", "refunded", "charged_back" -> "REJECTED";
            default -> "PENDING";
        };
    }

    /** Un pago solo avanza: de pendiente a rechazado o aprobado, y de rechazado a aprobado. */
    private static boolean avanza(String anterior, String nuevo) {
        return ("PENDING".equals(anterior) && !"PENDING".equals(nuevo))
                || ("REJECTED".equals(anterior) && "APPROVED".equals(nuevo));
    }

    /** Las condiciones con las que se está cobrando hoy la suscripción. */
    private Checkout condicionesVigentes(Suscripciones.Suscripcion sub) {
        return Optional.ofNullable(sub.mpPreapprovalId()).flatMap(checkouts::porPreapprovalId).orElseGet(() -> {
            // Sin registro (anterior a la tabla de checkouts). Un pago manual pudo pisar el monto: vale el precio del plan.
            BigDecimal monto = "MERCADOPAGO".equalsIgnoreCase(sub.billingSource()) ? sub.amountArs()
                    : planes.porId(sub.planId())
                            .map(p -> "annual".equalsIgnoreCase(sub.billingCycle()) ? p.priceArsAnual() : p.priceArs())
                            .orElse(sub.amountArs());
            return new Checkout(sub.mpPreapprovalId(), sub.id(), sub.planId(), sub.billingCycle(), monto,
                    CheckoutsSuscripcion.ACREDITADO, false);
        });
    }

    /** A qué checkout corresponde el pago; si Mercado Pago no lo dice, por el monto entre los que están sin acreditar. */
    private Checkout checkoutDe(Suscripciones.Suscripcion sub, String mpPreapprovalId, BigDecimal amount) {
        Checkout vigente = condicionesVigentes(sub);
        if (mpPreapprovalId != null && !mpPreapprovalId.isBlank()) {
            if (mpPreapprovalId.equals(vigente.preapprovalId())) {
                return vigente;
            }
            Optional<Checkout> registrado = checkouts.porPreapprovalId(mpPreapprovalId)
                    .filter(c -> c.subscriptionId().equals(sub.id()));
            if (registrado.isPresent()) {
                return registrado.get();
            }
        }
        List<Checkout> pendientes = checkouts.pendientes(sub.id());
        if (amount != null) {
            for (Checkout c : pendientes) {
                if (amount.compareTo(c.amountArs()) == 0) return c;
            }
            if (vigente.amountArs() != null && amount.compareTo(vigente.amountArs()) == 0) return vigente;
        }
        return pendientes.isEmpty() ? vigente : pendientes.get(0);
    }

    private PagosSuscripcion.PagoSuscripcion registrarPagoMp(Long subscriptionId, String mpPreapprovalId, String mpPaymentId,
                                                             BigDecimal amount, String status) {
        // De a uno por suscripción: el mismo aviso repetido a la vez encuentra el pago ya registrado.
        suscripciones.bloquear(subscriptionId);
        Suscripciones.Suscripcion sub = suscripciones.porId(subscriptionId).orElseThrow();
        String resultado = resultadoDe(status);
        PagosSuscripcion.PagoSuscripcion previo = pagosSuscripcion.porMpPaymentId(mpPaymentId).orElse(null);
        if (previo != null && !avanza(previo.status(), resultado)) {
            return previo;
        }

        Checkout checkout = checkoutDe(sub, mpPreapprovalId, amount);
        boolean reemplazado = CheckoutsSuscripcion.REEMPLAZADO.equals(checkout.estado());
        // Un cobro tardío de un checkout que ya se reemplazó se mide contra la suscripción actual y no la cambia de plan.
        Checkout condiciones = reemplazado ? condicionesVigentes(sub) : checkout;
        BigDecimal monto = amount != null ? amount : condiciones.amountArs();
        String detalle = "Estado: " + status + ", Monto: " + monto;

        if ("APPROVED".equals(resultado) && condiciones.amountArs() != null
                && condiciones.amountArs().subtract(monto).compareTo(TOLERANCIA_REDONDEO) > 0) {
            PagosSuscripcion.PagoSuscripcion pago = guardarPagoMp(previo, sub, mpPaymentId, "UNDERPAID", monto, null, null);
            logEvent(sub.id(), "MP_SUBSCRIPTION_PAYMENT", "MP_WEBHOOK", mpPaymentId,
                    detalle + ". Menor al esperado (" + condiciones.amountArs() + "): no activa.");
            avisoSuscripcionPublisher.alertarAdministradores("pago-suscripcion-" + pago.id(), "Pago de suscripción menor al esperado",
                    "El pago " + mpPaymentId + " de la suscripción #" + sub.id() + " fue de $ " + monto + " y se esperaban $ "
                            + condiciones.amountArs() + ". No se activó ni se extendió el período: hay que revisarlo.");
            return pago;
        }
        if ("APPROVED".equals(resultado) && cuentaEliminada(sub.id())) {
            return pagoSinAplicar(previo, sub, mpPaymentId, monto, detalle, "Pago de una cuenta eliminada", "se eliminó la cuenta");
        }
        // Un checkout reemplazado de una suscripción VERIFIED es uno que cortó el rechazo, aunque después se haya aprobado.
        if ("APPROVED".equals(resultado) && (matriculaRechazada(sub) || (reemplazado && "VERIFIED".equals(sub.status())))) {
            return pagoSinAplicar(previo, sub, mpPaymentId, monto, detalle, "Pago de una matrícula rechazada", "se rechazó la matrícula");
        }
        if ("PENDING".equals(resultado)) {
            logEvent(sub.id(), "MP_SUBSCRIPTION_PAYMENT", "MP_WEBHOOK", mpPaymentId, detalle);
            return guardarPagoMp(previo, sub, mpPaymentId, resultado, monto, null, null);
        }
        if ("REJECTED".equals(resultado)) {
            PagosSuscripcion.PagoSuscripcion pago = guardarPagoMp(previo, sub, mpPaymentId, resultado, monto, null, null);
            registrarRechazo(sub, checkout, pago, detalle);
            return pago;
        }

        LocalDateTime now = LocalDateTime.now();
        boolean vigente = periodoPago(sub, now);
        LocalDateTime inicio = vigente ? sub.currentPeriodEnd() : now;
        int meses = "annual".equalsIgnoreCase(condiciones.billingCycle()) ? 12 : 1;
        LocalDateTime fin = inicio.plusMonths(meses);
        PagosSuscripcion.PagoSuscripcion pago = guardarPagoMp(previo, sub, mpPaymentId, resultado, monto, inicio, fin);

        boolean nuevo = CheckoutsSuscripcion.PENDIENTE.equals(checkout.estado());
        if (nuevo) {
            if (sub.mpPreapprovalId() != null && !sub.mpPreapprovalId().isBlank()) {
                checkouts.registrar(condicionesVigentes(sub));
            }
            checkouts.acreditar(checkout.preapprovalId());
            checkouts.reemplazarSalvo(sub.id(), checkout.preapprovalId());
            cancelarReemplazadosTrasCommit(sub.id());
        }

        String estadoPrevio = sub.status();
        // Una suscripción nueva vuelve a renovar; un débito que ya estaba en curso no deshace la cancelación.
        Suscripciones.Suscripcion actualizada = new Suscripciones.Suscripcion(
                sub.id(), sub.version(), sub.professionalId(),
                reemplazado ? sub.planId() : condiciones.planId(), "ACTIVE",
                sub.seats() != null ? sub.seats() : 1,
                reemplazado ? sub.billingSource() : "MERCADOPAGO",
                reemplazado ? sub.mpPreapprovalId() : condiciones.preapprovalId(),
                reemplazado ? sub.amountArs() : condiciones.amountArs(),
                reemplazado ? sub.billingCycle() : condiciones.billingCycle(),
                // Mercado Pago debita a un ciclo de este cobro, aunque el período pago llegue más lejos.
                now.plusMonths(meses),
                vigente && sub.currentPeriodStart() != null ? sub.currentPeriodStart() : now,
                fin, fin.plusDays(DIAS_GRACIA),
                nuevo ? checkout.cancelado() : sub.cancelAtPeriodEnd(),
                nuevo && !checkout.cancelado() ? null : sub.cancelledAt(),
                false, sub.createdAt(), now
        );
        suscripciones.actualizar(actualizada);
        sub = suscripciones.porId(sub.id()).orElse(actualizada);

        logEvent(sub.id(), "MP_SUBSCRIPTION_PAYMENT", estadoPrevio, "ACTIVE", "MP_WEBHOOK", mpPaymentId, detalle);
        if (reemplazado) {
            avisoSuscripcionPublisher.alertarAdministradores("pago-suscripcion-" + pago.id(), "Cobro de una suscripción reemplazada",
                    "El pago " + mpPaymentId + " ($ " + monto + ") de la suscripción #" + sub.id() + " entró por un checkout que ya "
                            + "se había reemplazado. Se sumó al período actual sin cambiar el plan: revisá si corresponde devolverlo.");
        }
        emitirFacturaTrasCommit(pago.id(), "pago MP");
        avisoSuscripcionPublisher.publicar(sub, nombrePlan(sub), SuscripcionAvisoData.PAGO_CONFIRMADO, pago.amountArs(),
                inicio, fin, null, pago.receiptReference(), null);
        return pago;
    }

    private PagosSuscripcion.PagoSuscripcion pagoSinAplicar(PagosSuscripcion.PagoSuscripcion previo, Suscripciones.Suscripcion sub,
                                                            String mpPaymentId, BigDecimal monto, String detalle,
                                                            String titulo, String motivo) {
        PagosSuscripcion.PagoSuscripcion pago = guardarPagoMp(previo, sub, mpPaymentId, "UNAPPLIED", monto, null, null);
        logEvent(sub.id(), "MP_SUBSCRIPTION_PAYMENT", "MP_WEBHOOK", mpPaymentId, detalle + ". Entró después de que " + motivo + ": no activa.");
        avisoSuscripcionPublisher.alertarAdministradores("pago-suscripcion-" + pago.id(), titulo,
                "El pago " + mpPaymentId + " ($ " + monto + ") de la suscripción #" + sub.id() + " entró después de que " + motivo
                        + ". No se activó: hay que devolverlo.");
        return pago;
    }

    private PagosSuscripcion.PagoSuscripcion guardarPagoMp(PagosSuscripcion.PagoSuscripcion previo, Suscripciones.Suscripcion sub,
                                                           String mpPaymentId, String estado, BigDecimal monto,
                                                           LocalDateTime inicio, LocalDateTime fin) {
        LocalDateTime now = LocalDateTime.now();
        Long id;
        if (previo != null) {
            id = previo.id();
            pagosSuscripcion.actualizarResultado(id, estado, monto, now, inicio, fin);
        } else {
            id = pagosSuscripcion.insertarNuevo(new PagosSuscripcion.PagoSuscripcion(
                    null, sub.id(), sub.professionalId(), mpPaymentId, "MP-" + mpPaymentId, "MERCADOPAGO", estado,
                    monto, now, inicio, fin, null, null, "MP ID " + mpPaymentId, null, now));
        }
        return pagosSuscripcion.porId(id).orElseThrow();
    }

    /** Un rechazo no mueve el período ni saca un acceso ya pago. Solo la renovación impaga entra en gracia. */
    private void registrarRechazo(Suscripciones.Suscripcion sub, Checkout checkout, PagosSuscripcion.PagoSuscripcion pago, String detalle) {
        boolean renovacion = CheckoutsSuscripcion.ACREDITADO.equals(checkout.estado())
                && !Boolean.TRUE.equals(sub.cancelAtPeriodEnd())
                && ("ACTIVE".equals(sub.status()) || "PAST_DUE".equals(sub.status()));
        if (renovacion && !periodoPago(sub, LocalDateTime.now())) {
            sub = entrarEnGracia(sub, "MP_WEBHOOK", pago.mpPaymentId(), detalle);
        } else {
            logEvent(sub.id(), "MP_SUBSCRIPTION_PAYMENT", "MP_WEBHOOK", pago.mpPaymentId(), detalle);
        }
        if (renovacion) {
            // Fuera de ACTIVE un vencimiento futuro no da acceso: lo pudo adelantar un cobro rechazado.
            LocalDateTime fin = sub.currentPeriodEnd();
            LocalDateTime accesoHasta = fin != null && ("ACTIVE".equals(sub.status()) || !fin.isAfter(LocalDateTime.now())) ? fin : null;
            avisoSuscripcionPublisher.publicar(sub, nombrePlan(sub), SuscripcionAvisoData.PAGO_FALLIDO, pago.amountArs(),
                    sub.graceUntil(), accesoHasta, null, null, null);
        }
    }

    /** El período terminó sin pagarse la renovación: PAST_DUE hasta que venza la gracia, contada desde ese vencimiento. */
    @Transactional
    public Suscripciones.Suscripcion entrarEnGracia(Suscripciones.Suscripcion sub, String actorType, String actorId, String detalle) {
        LocalDateTime now = LocalDateTime.now();
        LocalDateTime vencimiento = sub.currentPeriodEnd() != null ? sub.currentPeriodEnd() : now;
        Suscripciones.Suscripcion actualizada = new Suscripciones.Suscripcion(
                sub.id(), sub.version(), sub.professionalId(), sub.planId(), "PAST_DUE", sub.seats(), sub.billingSource(),
                sub.mpPreapprovalId(), sub.amountArs(), sub.billingCycle(),
                sub.nextBillingDate() != null ? sub.nextBillingDate() : vencimiento,
                sub.currentPeriodStart(), sub.currentPeriodEnd(),
                sub.graceUntil() != null ? sub.graceUntil() : vencimiento.plusDays(DIAS_GRACIA),
                sub.cancelAtPeriodEnd(), sub.cancelledAt(), sub.renewalReminderSent(), sub.createdAt(), now
        );
        suscripciones.actualizar(actualizada);
        logEvent(sub.id(), "MP_WEBHOOK".equals(actorType) ? "MP_SUBSCRIPTION_PAYMENT" : "SUBSCRIPTION_PAST_DUE",
                sub.status(), "PAST_DUE", actorType, actorId, detalle);
        return actualizada;
    }

    private String nombrePlan(Suscripciones.Suscripcion sub) {
        return planes.porId(sub.planId()).map(Planes.Plan::name).orElse("Profesional");
    }

    /**
     * Procesa cambios de estado recibidos por webhook subscription_preapproval.
     */
    @Transactional
    public void processMercadoPagoPreapprovalWebhook(String mpPreapprovalId, String status) {
        if ("cancelled".equalsIgnoreCase(status)) {
            checkouts.marcarCancelado(mpPreapprovalId);
        }
        // Un checkout sin acreditar (o ya reemplazado) no es el de la suscripción: no la cambia.
        Suscripciones.Suscripcion sub = suscripciones.porMpPreapprovalId(mpPreapprovalId).orElse(null);
        if (sub == null) return;
        suscripciones.bloquear(sub.id());
        sub = suscripciones.porMpPreapprovalId(mpPreapprovalId).orElse(null);
        // Con la matrícula rechazada, lo que pase con el débito no cambia nada.
        if (sub == null || "REJECTED".equals(sub.status())) return;

        String oldStatus = sub.status();
        String newStatus = switch (status != null ? status.toLowerCase() : "") {
            // Autorizar el débito no es pagar: solo levanta la pausa de quien tiene el período pago.
            case "authorized" -> "PAST_DUE".equals(oldStatus) && periodoPago(sub, LocalDateTime.now()) ? "ACTIVE" : oldStatus;
            case "cancelled" -> "CANCELLED";
            // También "paused": lo ya pagado se conserva, y al vencer sigue como cualquier renovación impaga.
            default -> oldStatus;
        };

        boolean cancelAtPeriodEnd = sub.cancelAtPeriodEnd();
        LocalDateTime cancelledAt = sub.cancelledAt();
        String finalStatus = newStatus;
        LocalDateTime vencimiento = sub.currentPeriodEnd();

        if ("CANCELLED".equals(newStatus)) {
            cancelAtPeriodEnd = true;
            cancelledAt = LocalDateTime.now();
            vencimiento = vencimientoAlCancelar(sub);
            if (periodoPago(sub, LocalDateTime.now())) {
                finalStatus = "ACTIVE";
            }
            if (tuvoPeriodoPago(sub)) {
                avisoSuscripcionPublisher.publicar(sub, nombrePlan(sub), SuscripcionAvisoData.CANCELACION_CONFIRMADA, null,
                        vencimiento, null, null, null, null);
            }
        }

        Suscripciones.Suscripcion actualizada = new Suscripciones.Suscripcion(
                sub.id(), sub.version(), sub.professionalId(), sub.planId(), finalStatus,
                sub.seats() != null ? sub.seats() : 1, sub.billingSource(), sub.mpPreapprovalId(),
                sub.amountArs(), sub.billingCycle(), sub.nextBillingDate(), sub.currentPeriodStart(),
                vencimiento, sub.graceUntil(), cancelAtPeriodEnd, cancelledAt, sub.renewalReminderSent(),
                sub.createdAt(), LocalDateTime.now()
        );
        suscripciones.actualizar(actualizada);

        logEvent(sub.id(), CAMBIO_EN_MP, oldStatus, newStatus,
                "MP_WEBHOOK", mpPreapprovalId,
                ("paused".equalsIgnoreCase(status) ? DEBITO_PAUSADO : "") + "Cambio de estado: " + oldStatus + " -> " + newStatus);
    }

    /**
     * Registra un evento de auditoría y, si cambió el estado, publica cambio-estado.v2 por outbox.
     */
    @Transactional
    public void logEvent(Long subscriptionId, String eventType, String previousStatus, String newStatus,
                         String actorType, String actorId, String payloadJson) {
        EventosSuscripcion.Evento evento = new EventosSuscripcion.Evento(
                null, subscriptionId, eventType, previousStatus, newStatus, actorType, actorId, payloadJson, LocalDateTime.now()
        );
        eventosSuscripcion.insertarNuevo(evento);

        // También sin cambio de estado (una renovación ACTIVE -> ACTIVE): cambia el período y las copias tienen que saberlo.
        if (previousStatus != null && newStatus != null) {
            suscripciones.porId(subscriptionId).ifPresent(sub -> {
                LocalDate vencimiento = sub.currentPeriodEnd() != null ? sub.currentPeriodEnd().toLocalDate() : null;
                boolean acceso = isAccessAllowed(sub.professionalId());
                boolean puedeRecetar = hasFeature(sub.professionalId(), "recetas_electronicas");
                String planCode = planes.porId(sub.planId()).map(Planes.Plan::code).orElse(null);
                LocalDateTime periodoHasta = sub.currentPeriodEnd();
                LocalDateTime graciaHasta = sub.graceUntil();

                outboxPublisher.publicar(
                        Topicos.SUSCRIPCIONES_SUSCRIPCION_CAMBIO_ESTADO_V2,
                        String.valueOf(sub.id()),
                        sub.aggregateVersion(),
                        new SuscripcionCambioEstadoV2Data(
                                sub.id(),
                                sub.professionalId(),
                                previousStatus,
                                newStatus,
                                vencimiento,
                                planCode,
                                acceso,
                                puedeRecetar,
                                periodoHasta,
                                graciaHasta
                        )
                );
            });
        }
    }

    public void logEvent(Long subscriptionId, String eventType, String actorType, String actorId, String payloadJson) {
        logEvent(subscriptionId, eventType, null, null, actorType, actorId, payloadJson);
    }

    /**
     * Métricas para el resumen de administración (overview).
     */
    public Map<String, Object> getAdminOverviewStats() {
        List<Suscripciones.Suscripcion> activeSubs = suscripciones.porEstado("ACTIVE");
        long totalActive = activeSubs.size();
        long totalEnGracia = suscripciones.porEstado("PAST_DUE").size();

        BigDecimal mrr = activeSubs.stream()
                .filter(s -> s.amountArs() != null)
                .map(s -> "annual".equalsIgnoreCase(s.billingCycle())
                        ? s.amountArs().divide(BigDecimal.valueOf(12), 2, RoundingMode.HALF_UP) : s.amountArs())
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        LocalDateTime twelveMonthsAgo = LocalDateTime.now().minusMonths(12);
        BigDecimal rolling12m = pagosSuscripcion.sumaAprobadosDesde(twelveMonthsAgo);

        BigDecimal topeCatA = new BigDecimal("12009410.00");
        BigDecimal topeCatB = new BigDecimal("17595183.00");
        BigDecimal topeCatK = new BigDecimal("126610839.00");

        double percentCatA = rolling12m.divide(topeCatA, 4, RoundingMode.HALF_UP).doubleValue() * 100;
        boolean alerta80Porciento = percentCatA >= 80.0;

        Map<String, Object> stats = new HashMap<>();
        stats.put("suscriptoresActivos", totalActive);
        stats.put("suscriptoresEnGracia", totalEnGracia);
        stats.put("mrr", mrr);
        stats.put("totalFacturado12Meses", rolling12m);
        stats.put("topeCategoriaA", topeCatA);
        stats.put("topeCatB", topeCatB);
        stats.put("topeCatK", topeCatK);
        stats.put("porcentajeUsoCategoriaA", Math.round(percentCatA * 10.0) / 10.0);
        stats.put("alertaMonotributo80", alerta80Porciento);

        return stats;
    }
}
