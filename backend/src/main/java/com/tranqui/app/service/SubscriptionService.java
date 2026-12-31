package com.tranqui.app.service;

import com.tranqui.app.model.*;
import com.tranqui.app.repository.*;
import com.tranqui.app.eventos.OutboxPublisher;
import com.tranqui.eventos.Topicos;
import com.tranqui.eventos.data.SuscripcionAvisoData;
import com.tranqui.eventos.data.SuscripcionCambioEstadoData;
import com.tranqui.eventos.data.SuscripcionCambioEstadoV2Data;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import jakarta.annotation.PostConstruct;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.Period;
import java.util.*;

@Service
public class SubscriptionService {

    private static final Logger log = LoggerFactory.getLogger(SubscriptionService.class);

    @Autowired
    private OutboxPublisher outboxPublisher;

    @Autowired
    private SubscriptionRepository subscriptionRepository;

    @Autowired
    private SubscriptionPaymentRepository paymentRepository;

    @Autowired
    private SubscriptionEventRepository eventRepository;

    @Autowired
    private SubscriptionCheckoutRepository checkoutRepository;

    @Autowired
    private EntityManager entityManager;

    @Autowired
    private PlanRepository planRepository;

    @Autowired
    private PlanFeatureRepository planFeatureRepository;

    @Autowired
    private UsuarioRepository usuarioRepository;

    @Autowired
    private InvoiceService invoiceService;

    @Autowired
    private ResendEmailService resendEmailService;

    @Autowired
    private AvisoSuscripcionPublisher avisoSuscripcionPublisher;

    @Autowired
    private MercadoPagoService mercadoPagoService;

    @Value("${suscripciones.externo:false}")
    private boolean suscripcionesExterno;

    @Autowired
    private com.tranqui.app.service.arca.ArcaConfig arcaConfig;

    @Value("${app.frontend-url:http://localhost:5173}")
    private String frontendUrl;

    private static final int DIAS_GRACIA = 7;
    private static final String CAMBIO_EN_MP = "MP_PREAPPROVAL_STATUS_CHANGED";
    private static final String DEBITO_PAUSADO = "Débito pausado en Mercado Pago. ";
    private static final BigDecimal TOLERANCIA_REDONDEO = new BigDecimal("0.01");

    /**
     * Etapa 2 del paywall: crea el Preapproval de Mercado Pago (cobrado a la cuenta del admin) para
     * que este profesional pague/renueve su suscripción, y devuelve la URL de checkout a la que
     * hay que redirigirlo. No activa nada todavía � la activación real llega después, por
     * webhook, cuando se acredita el pago: hasta entonces sigue el plan anterior.
     */
    @Transactional
    public String iniciarCheckout(Long professionalId, Long planId, String billingCycleInput) {
        Usuario profesional = usuarioRepository.findById(professionalId)
                .orElseThrow(() -> new jakarta.persistence.EntityNotFoundException("Profesional no encontrado"));
        Plan plan = planRepository.findById(planId)
                .orElseThrow(() -> new IllegalArgumentException("Plan no encontrado (planId): " + planId));
        if (Boolean.FALSE.equals(plan.getIsActive())) {
            throw new IllegalArgumentException("El plan elegido (planId) no está disponible");
        }
        exigirQuePuedaRecetar(profesional, plan);

        // Cualquier valor que no sea exactamente "annual" se trata como "monthly" � nunca se cobra
        // el ciclo anual por accidente ante un valor inesperado del frontend.
        String billingCycle = "annual".equalsIgnoreCase(billingCycleInput) ? "annual" : "monthly";
        if ("annual".equals(billingCycle) && plan.getPriceArsAnual() == null) {
            throw new IllegalStateException("El plan " + plan.getName() + " todavía no tiene precio anual configurado.");
        }
        BigDecimal montoElegido = "annual".equals(billingCycle) ? plan.getPriceArsAnual() : plan.getPriceArs();

        Subscription sub = suscripcionBloqueada(profesional, plan);
        if (matriculaRechazada(sub)) {
            throw new IllegalStateException("Tu matrícula fue rechazada: vas a poder contratar un plan cuando se apruebe. Escribinos a soporte para revisarla.");
        }

        try {
            var preapproval = mercadoPagoService.crearSuscripcionPreapproval(profesional, plan, sub.getId(), billingCycle);
            cancelarSiNoSeGuarda(preapproval.getId());

            // El plan, ciclo y monto quedan en el checkout: la suscripción no cambia hasta que se acredite el pago.
            // Los anteriores sin pagar se cancelan, pero siguen registrados por si justo se pagaron.
            List<SubscriptionCheckout> anteriores = checkoutRepository.findBySubscriptionIdOrderByCreatedAtDesc(sub.getId());
            anteriores.stream().filter(c -> c.getEstado() == SubscriptionCheckout.Estado.PENDIENTE).forEach(c -> c.setCancelar(true));
            checkoutRepository.save(SubscriptionCheckout.builder().preapprovalId(preapproval.getId()).subscriptionId(sub.getId())
                    .plan(plan).billingCycle(billingCycle).amountArs(montoElegido).estado(SubscriptionCheckout.Estado.PENDIENTE).build());
            cancelarEnMercadoPagoTrasCommit(anteriores);

            logEvent(sub.getId(), "MP_CHECKOUT_CREATED", "professional", String.valueOf(professionalId),
                    "Preapproval creado: " + preapproval.getId() + " para plan " + plan.getCode() + " (" + billingCycle + ")");

            return mercadoPagoService.checkoutUrlFor(preapproval);
        } catch (IllegalStateException e) {
            throw e;
        } catch (com.mercadopago.exceptions.MPApiException e) {
            // e.getMessage() de MPApiException es siempre el genérico "Api error. Check response
            // for details" � el motivo real (payer == collector, moneda inválida, cuenta de
            // prueba vs. producción, etc.) viene en el body de la respuesta HTTP, no en el mensaje
            // de la excepción. Sin loguear esto acá, un 422 de Mercado Pago es indiagnosticable.
            Integer status = e.getApiResponse() != null ? e.getApiResponse().getStatusCode() : null;
            String detalle = e.getApiResponse() != null ? e.getApiResponse().getContent() : e.getMessage();
            log.error("Error de la API de Mercado Pago creando checkout para profesional {} (status {}): {}",
                    professionalId, status, detalle);
            // 429 = "local_rate_limited": Mercado Pago le puso un límite temporal a la cuenta admin
            // por demasiados intentos seguidos de crear Preapproval � no es un error del profesional
            // ni de nuestro lado, así que vale la pena distinguirlo del mensaje genérico.
            String mensaje = (status != null && status == 429)
                    ? "Mercado Pago está limitando temporalmente los intentos de pago. Esperá unos minutos y volvé a intentar."
                    : "No se pudo iniciar el pago con Mercado Pago. Intentá de nuevo en unos minutos.";
            throw new IllegalStateException(mensaje, e);
        } catch (Exception e) {
            log.error("Error creando checkout de Mercado Pago para profesional {}: {}", professionalId, e.getMessage(), e);
            throw new IllegalStateException("No se pudo iniciar el pago con Mercado Pago. Intentá de nuevo en unos minutos.", e);
        }
    }

    private void exigirQuePuedaRecetar(Usuario profesional, Plan plan) {
        if (Boolean.TRUE.equals(plan.getRequiresPrescriber()) && !esPsiquiatraOMedico(profesional)) {
            throw new IllegalStateException("El plan " + plan.getName() + " es solo para profesionales que pueden recetar.");
        }
    }

    /**
     * Toma la suscripción hasta el fin de la transacción y la relee: sus cobros, checkouts y cancelaciones van de a uno.
     * Se llama antes de modificarla (releer descarta lo que no se guardó).
     */
    public void bloquear(Subscription sub) {
        entityManager.refresh(sub, LockModeType.PESSIMISTIC_WRITE);
    }

    /**
     * La suscripción del profesional, tomada. La crea si no tiene: hay cuentas anteriores a que el registro la creara,
     * y sin la fila no podrían pagar para salir del bloqueo.
     */
    private Subscription suscripcionBloqueada(Usuario profesional, Plan plan) {
        Subscription sub = subscriptionRepository.findByProfessionalId(profesional.getId()).orElse(null);
        if (sub == null) {
            // La tabla no tiene un índice único por profesional: se toma al profesional para no crear dos a la vez.
            entityManager.lock(profesional, LockModeType.PESSIMISTIC_WRITE);
            sub = subscriptionRepository.findByProfessionalId(profesional.getId())
                    .orElseGet(() -> subscriptionRepository.save(Subscription.builder()
                            .professional(profesional)
                            .plan(plan)
                            .status(SubscriptionStatus.PENDING_VERIFICATION)
                            .seats(1)
                            .billingSource(BillingSource.MANUAL_TRANSFER)
                            .amountArs(plan.getPriceArs())
                            .build()));
        }
        bloquear(sub);
        return sub;
    }

    private static boolean tienePreapproval(Subscription sub) {
        return sub.getMpPreapprovalId() != null && !sub.getMpPreapprovalId().isBlank();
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

    /** Si el checkout no llega a guardarse, el preapproval recién creado no puede quedar cobrable. */
    private void cancelarSiNoSeGuarda(String preapprovalId) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) return;
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCompletion(int estado) {
                if (estado != STATUS_COMMITTED) {
                    cancelarEnMercadoPago(preapprovalId);
                }
            }
        });
    }

    private void cancelarEnMercadoPagoTrasCommit(List<SubscriptionCheckout> checkouts) {
        List<String> ids = checkouts.stream().filter(c -> c.isCancelar() && c.getCanceladoEn() == null)
                .map(SubscriptionCheckout::getPreapprovalId).toList();
        trasCommit(() -> ids.forEach(this::cancelarEnMercadoPago));
    }

    /** Reintenta los preapprovals que no se pudieron cancelar en su momento. */
    public void cancelarCheckoutsReemplazados() {
        checkoutRepository.porCancelar().forEach(this::cancelarEnMercadoPago);
    }

    private void cancelarEnMercadoPago(String preapprovalId) {
        try {
            cancelarPreapproval(preapprovalId);
            checkoutRepository.marcarCancelado(preapprovalId, LocalDateTime.now());
        } catch (Exception e) {
            log.warn("No se pudo cancelar el preapproval {} en Mercado Pago; lo reintenta la reconciliación: {}", preapprovalId, e.getMessage());
        }
    }

    private void cancelarPreapproval(String preapprovalId) throws Exception {
        try {
            mercadoPagoService.cancelarSuscripcionPreapproval(preapprovalId);
        } catch (Exception e) {
            // Cancelar uno ya cancelado también da error.
            var actual = mercadoPagoService.obtenerPreapproval(preapprovalId);
            if (actual == null || !"cancelled".equalsIgnoreCase(actual.getStatus())) {
                throw e;
            }
        }
    }

    /** Todos los checkouts de la suscripción, salvo uno, quedan sin uso y se cancelan en Mercado Pago. */
    private void reemplazarSalvo(Subscription sub, String preapprovalId) {
        List<SubscriptionCheckout> otros = checkoutRepository.findBySubscriptionIdOrderByCreatedAtDesc(sub.getId()).stream()
                .filter(c -> !c.getPreapprovalId().equals(preapprovalId)).toList();
        otros.forEach(c -> {
            c.setEstado(SubscriptionCheckout.Estado.REEMPLAZADO);
            c.setCancelar(true);
        });
        cancelarEnMercadoPagoTrasCommit(otros);
    }

    /** Al cancelar la suscripción, los checkouts que quedaron sin pagar tampoco pueden seguir cobrables. */
    @Transactional
    public void reemplazarPendientes(Subscription sub) {
        reemplazarSalvo(sub, sub.getMpPreapprovalId());
    }

    /**
     * Corta el débito vigente y los checkouts pendientes. Si Mercado Pago no responde, los reintenta la reconciliación.
     * La suscripción queda sin preapproval: así el aviso de su cancelación no la cambia.
     */
    @Transactional
    public void cortarDebitos(Subscription sub) {
        registrarVigente(sub);
        reemplazarSalvo(sub, null);
        sub.setMpPreapprovalId(null);
    }

    /** Cuenta eliminada: no se cobra más. */
    @Transactional
    public void cancelarPorCuentaEliminada(Long professionalId) {
        if (suscripcionesExterno) return;
        subscriptionRepository.findByProfessionalId(professionalId).ifPresent(sub -> {
            bloquear(sub);
            cortarDebitos(sub);
            SubscriptionStatus previo = sub.getStatus();
            sub.setStatus(SubscriptionStatus.CANCELLED);
            sub.setCancelAtPeriodEnd(true);
            sub.setCancelledAt(LocalDateTime.now());
            subscriptionRepository.save(sub);
            logEvent(sub.getId(), "SUBSCRIPTION_CANCELLED_ACCOUNT_DELETED", previo.name(), SubscriptionStatus.CANCELLED.name(),
                    "SYSTEM", String.valueOf(professionalId), "Suscripción cancelada porque se eliminó la cuenta.");
        });
    }

    /** La última resolución fue un rechazo. Si el profesional figura verificado, se aprobó después. */
    private boolean matriculaRechazada(Subscription sub) {
        if (Boolean.TRUE.equals(sub.getProfessional().getVerificadoAdmin())) {
            return false;
        }
        return sub.getStatus() == SubscriptionStatus.REJECTED
                || eventRepository.findBySubscriptionIdOrderByCreatedAtDesc(sub.getId()).stream()
                .map(SubscriptionEvent::getEventType)
                .filter(t -> "PROFESSIONAL_REJECTED".equals(t) || "PROFESSIONAL_VERIFIED".equals(t))
                .findFirst().filter("PROFESSIONAL_REJECTED"::equals).isPresent();
    }

    /** El último aviso de Mercado Pago sobre el débito vigente fue una pausa. */
    public boolean debitoPausado(Subscription sub) {
        return eventRepository.findBySubscriptionIdOrderByCreatedAtDesc(sub.getId()).stream()
                .filter(e -> CAMBIO_EN_MP.equals(e.getEventType()) && Objects.equals(e.getActorId(), sub.getMpPreapprovalId()))
                .findFirst().filter(e -> e.getPayloadJson() != null && e.getPayloadJson().startsWith(DEBITO_PAUSADO)).isPresent();
    }

    /**
     * El período en curso está pago. Fuera de ACTIVE no alcanza con la fecha: hay suscripciones con un vencimiento
     * que adelantó un cobro rechazado.
     */
    private boolean periodoPago(Subscription sub, LocalDateTime now) {
        return sub.getCurrentPeriodEnd() != null && sub.getCurrentPeriodEnd().isAfter(now)
                && (sub.getStatus() == SubscriptionStatus.ACTIVE
                || paymentRepository.existsBySubscriptionIdAndStatusAndPeriodEndAfter(sub.getId(), "APPROVED", now));
    }

    /** Cancelada conserva el acceso hasta el vencimiento: si ese período no se pagó, termina ahora. Repetir la cancelación no lo cambia. */
    public void cerrarPeriodoImpago(Subscription sub) {
        LocalDateTime now = LocalDateTime.now();
        if (sub.getStatus() != SubscriptionStatus.CANCELLED && sub.getCurrentPeriodEnd() != null
                && sub.getCurrentPeriodEnd().isAfter(now) && !periodoPago(sub, now)) {
            sub.setCurrentPeriodEnd(now);
        }
    }

    private void alertarAdmins(String titulo, String mensaje) {
        trasCommit(() -> SubscriptionReconciliationScheduler.notificarAdmins(usuarioRepository, resendEmailService, titulo, mensaje));
    }

    /**
     * Checks whether a professional has access to a particular system feature (Gate 1).
     */
    public boolean hasFeature(Long professionalId, String featureKey) {
        if (professionalId == null || usuarioRepository == null) return false;

        Usuario usuario = usuarioRepository.findById(professionalId).orElse(null);
        if (usuario == null) return false;

        // Admin has universal access
        if (usuario.getRol() == Rol.ADMIN) {
            return true;
        }

        // Check active subscription
        Optional<Subscription> subOpt = subscriptionRepository.findByProfessionalId(professionalId);
        if (subOpt.isEmpty()) {
            // Si el profesional no tiene suscripción aún (entorno de pruebas o profesionales existentes),
            // permitimos el acceso a recetas solo si tiene capacidad legal real para prescribir. El rol
            // "PSIQUIATRA" es el único rol de profesional en el sistema (lo comparten psicólogos y
            // psiquiatras) � no sirve para distinguirlos. Usuario.profession sí distingue.
            if ("recetas_electronicas".equals(featureKey) && esPsiquiatraOMedico(usuario)) {
                return true;
            }
            return false;
        }

        Subscription sub = subOpt.get();
        boolean periodoVigente = sub.getCurrentPeriodEnd() != null && sub.getCurrentPeriodEnd().isAfter(LocalDateTime.now());
        boolean statusPermitido = sub.getStatus() == SubscriptionStatus.ACTIVE 
                || sub.getStatus() == SubscriptionStatus.PAST_DUE
                || (sub.getStatus() == SubscriptionStatus.CANCELLED && periodoVigente);

        if (!statusPermitido) {
            return false;
        }

        Plan plan = sub.getPlan();
        if (plan == null) return false;

        return planFeatureRepository.existsByPlanIdAndFeatureKey(plan.getId(), featureKey);
    }

    // Un psicólogo nunca tiene capacidad legal para prescribir, sin importar el rol compartido.
    // Cuentas legacy sin profession explícita se tratan como médico (comportamiento previo a esta
    // distinción, para no bloquear de golpe a psiquiatras ya migrados sin ese campo cargado).
    private boolean esPsiquiatraOMedico(Usuario usuario) {
        String profession = usuario.getProfession();
        return profession == null || profession.isBlank() || !"psicologo".equals(profession.trim().toLowerCase().replace('ó', 'o'));
    }

    /**
     * Paywall (Etapa 1): ¿este profesional tiene acceso real a la app en este momento?
     * Deliberadamente estricto y en tiempo real � se evalúa en cada request vía SubscriptionAccessFilter.
     * En caso de cancelación de suscripción, el profesional conserva acceso pleno hasta la fecha exacta de
     * finalización de su período pagado (currentPeriodEnd).
     */
    public boolean isAccessAllowed(Long userId) {
        if (userId == null || usuarioRepository == null) return false;

        Usuario usuario = usuarioRepository.findById(userId).orElse(null);
        if (usuario == null) return false;
        if (usuario.getRol() != Rol.PSIQUIATRA) return true; // el paywall solo aplica a profesionales

        Subscription sub = subscriptionRepository.findByProfessionalId(userId).orElse(null);
        if (sub == null) return false; // sin fila de suscripción = sin acceso

        // Si la suscripción está ACTIVE, o si fue CANCELLED pero aún tiene período pagado vigente:
        // el profesional mantiene acceso completo hasta el vencimiento exacto de currentPeriodEnd.
        boolean periodoVigente = sub.getCurrentPeriodEnd() != null && sub.getCurrentPeriodEnd().isAfter(LocalDateTime.now());
        boolean statusValido = sub.getStatus() == SubscriptionStatus.ACTIVE 
                || (sub.getStatus() == SubscriptionStatus.CANCELLED && periodoVigente);

        if (!statusValido) return false;
        if (sub.getCurrentPeriodEnd() == null) return false;

        return periodoVigente;
    }

    // Corre en cada arranque (idempotente: solo toca a quien no tiene ninguna fila de suscripción, y se la crea).
    // Migra a los profesionales que YA estaban verificados/usando la app antes de que existiera
    // este paywall, dándoles 14 días de acceso (ACTIVE) antes de que el filtro los bloquee, en
    // vez de cortarles el acceso de un día para el otro sin aviso. Los profesionales nuevos que
    // se registren de acá en más NO entran acá � arrancan en PENDING_VERIFICATION sin
    // currentPeriodEnd, así que el paywall los bloquea desde el primer momento hasta que paguen
    // (Etapa 2) o el admin les registre un pago manual.
    //
    // Solo cuentas creadas antes de que existiera la tabla Subscription (seed/DataInitializer, o cualquier alta
    // anterior a este feature). Una fila sin currentPeriodEnd no alcanza: es alguien que nunca pagó.
    private static final int DIAS_GRACIA_MIGRACION_PROFESIONALES_EXISTENTES = 14;

    @PostConstruct
    @Transactional
    public void migrateExistingVerifiedProfessionalsOnStartup() {
        if (suscripcionesExterno) {
            log.info("suscripciones.externo=true: no se ejecuta la migración de profesionales existentes en el monolito.");
            return;
        }
        try {
            List<Usuario> psiquiatras = usuarioRepository.findByRol(Rol.PSIQUIATRA);
            LocalDateTime now = LocalDateTime.now();
            LocalDateTime gracePeriodEnd = now.plusDays(DIAS_GRACIA_MIGRACION_PROFESIONALES_EXISTENTES);
            int migrados = 0;

            for (Usuario u : psiquiatras) {
                if (!Boolean.TRUE.equals(u.getVerificadoAdmin()) || u.isCuentaEliminada()) continue;

                // Quien ya tiene una fila entra pagando, aunque nunca haya tenido un período.
                if (subscriptionRepository.findByProfessionalId(u.getId()).isPresent()) continue;

                // Rol=PSIQUIATRA es el único rol de profesional del sistema (lo comparten
                // psicólogos y psiquiatras) � no alcanza para elegir el plan de migración.
                // "clinico" incluye recetas_electronicas y no debe otorgársele a un psicólogo,
                // así que la elección real depende de Usuario.profession.
                String codigoPlan = esPsiquiatraOMedico(u) ? "clinico" : "consultorio";
                Plan planMigracion = planRepository.findByCode(codigoPlan).orElse(null);
                if (planMigracion == null) {
                    log.error("Paywall: no se encontró el plan '{}' para migrar al profesional {} � se omite.", codigoPlan, u.getId());
                    continue;
                }
                Subscription sub = Subscription.builder()
                        .professional(u)
                        .plan(planMigracion)
                        .status(SubscriptionStatus.ACTIVE)
                        .seats(1)
                        .billingSource(BillingSource.MANUAL_TRANSFER)
                        .amountArs(planMigracion.getPriceArs())
                        .currentPeriodStart(now)
                        .currentPeriodEnd(gracePeriodEnd)
                        .nextBillingDate(gracePeriodEnd)
                        .cancelAtPeriodEnd(false)
                        .build();
                subscriptionRepository.save(sub);

                logEvent(sub.getId(), "MIGRATION_GRACE_PERIOD_GRANTED", null, SubscriptionStatus.ACTIVE.name(),
                        "system", "startup",
                        "Profesional existente (sin fila de suscripción previa) migrado al paywall con " +
                                DIAS_GRACIA_MIGRACION_PROFESIONALES_EXISTENTES + " días de gracia, plan clinico. Vence: " + gracePeriodEnd);
                migrados++;
            }

            if (migrados > 0) {
                log.info("Paywall: {} profesional(es) existente(s) migrado(s) con {} días de gracia (vence {})",
                        migrados, DIAS_GRACIA_MIGRACION_PROFESIONALES_EXISTENTES, gracePeriodEnd);
            }
        } catch (Exception e) {
            // Nunca debe tumbar el arranque del server por esto � si falla, simplemente esos
            // profesionales quedan sin migrar y se pueden migrar a mano después (o en el próximo restart).
            log.error("Error migrando profesionales existentes al paywall de suscripciones: {}", e.getMessage(), e);
        }
    }

    /**
     * Valida el Doble Gate (§7) para recetas electrónicas:
     * Gate 1: Plan contratado incluye 'recetas_electronicas'
     * Gate 2: Capacidad legal (médico / psiquiatra habilitado)
     */
    public void validarAccesoRecetas(Usuario prof) {
        if (prof == null) {
            throw new IllegalArgumentException("Usuario no autenticado");
        }

        if (prof.getRol() == Rol.ADMIN) {
            return;
        }

        // Gate 1: Plan
        if (!hasFeature(prof.getId(), "recetas_electronicas")) {
            throw new IllegalStateException("Tu plan actual no incluye recetas electrónicas oficiales. Podés actualizar tu suscripción al plan Clínico.");
        }

        // Gate 2: Capacidad legal independiente
        if (prof.getRol() != Rol.PSIQUIATRA && !prof.isCanPrescribe()) {
            throw new IllegalStateException("Tu matrícula profesional no se encuentra verificada y habilitada para prescribir medicamentos.");
        }
    }

    /**
     * Registra un pago manual (efectivo / transferencia / cortesía) desde el panel de admin.
     * Implementa protección contra doble submit vía idempotency_key (§8).
     */
    @Transactional
    public SubscriptionPayment registerManualPayment(
            Long adminId,
            Long professionalId,
            Long planId,
            BigDecimal amountArs,
            String method, // MANUAL_CASH | MANUAL_TRANSFER | COURTESY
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

        // 1. Idempotencia: si ya existe el pago con esa clave, retornarlo sin duplicar
        Optional<SubscriptionPayment> existingPayment = paymentRepository.findByIdempotencyKey(idempotencyKey);
        if (existingPayment.isPresent()) {
            log.info("Pago idempotente ya registrado con key {}", idempotencyKey);
            return existingPayment.get();
        }

        // 2. Precondición fiscal si se va a emitir factura
        Usuario prof = usuarioRepository.findById(professionalId)
                .orElseThrow(() -> new IllegalArgumentException("Profesional no encontrado: " + professionalId));

        // Solo bloquea el alta si la facturación ARCA está realmente habilitada � mientras
        // arca.enabled=false (todavía sin certificados/alta real ante ARCA) generateInvoiceForPayment
        // no va a intentar nada igual, así que exigir CUIT acá solo trabaría el alta manual sin
        // motivo real.
        if (emitInvoice && arcaConfig.isEnabled() && !"COURTESY".equalsIgnoreCase(method)) {
            if (prof.getEffectiveTaxId() == null || prof.getEffectiveTaxId().isBlank()) {
                throw new IllegalStateException("No se puede emitir factura: el profesional no tiene CUIT/CUIL cargado");
            }
        }

        Plan plan = planRepository.findById(planId)
                .orElseThrow(() -> new IllegalArgumentException("Plan no encontrado: " + planId));

        exigirQuePuedaRecetar(prof, plan);

        LocalDateTime now = LocalDateTime.now();
        LocalDateTime start = periodStart != null ? periodStart : now;
        LocalDateTime end = periodEnd != null ? periodEnd : start.plusMonths(1);
        if (!end.isAfter(start)) {
            throw new IllegalArgumentException("El fin del período (periodEnd) tiene que ser posterior al inicio (periodStart)");
        }

        BillingSource source;
        try {
            source = BillingSource.valueOf(method.toUpperCase());
        } catch (Exception e) {
            source = BillingSource.MANUAL_TRANSFER;
        }

        // 3. La suscripción, tomada: un pedido simultáneo con la misma clave encuentra el pago ya registrado
        Subscription subscription = suscripcionBloqueada(prof, plan);
        existingPayment = paymentRepository.findByIdempotencyKey(idempotencyKey);
        if (existingPayment.isPresent()) {
            return existingPayment.get();
        }

        LocalDateTime inicioActual = start;
        if (periodoPago(subscription, now) && subscription.getCurrentPeriodEnd().isAfter(start)) {
            // Renovar suma: el mismo lapso que cargó el admin, a continuación del período vigente.
            Period lapso = Period.between(start.toLocalDate(), end.toLocalDate());
            start = subscription.getCurrentPeriodEnd();
            end = start.plus(lapso);
            inicioActual = subscription.getCurrentPeriodStart() != null ? subscription.getCurrentPeriodStart() : now;
        }

        if (tienePreapproval(subscription)) {
            // El monto del pago manual no es el del débito automático: se guardan sus condiciones antes de pisarlas.
            SubscriptionCheckout vigente = registrarVigente(subscription);
            if (!plan.getId().equals(vigente.getPlan().getId())) {
                // Cambió de plan: el débito del plan anterior no puede seguir.
                vigente.setEstado(SubscriptionCheckout.Estado.REEMPLAZADO);
                vigente.setCancelar(true);
                cancelarEnMercadoPagoTrasCommit(List.of(vigente));
                subscription.setMpPreapprovalId(null);
            }
        }

        SubscriptionStatus estadoPrevioPagoManual = subscription.getStatus();
        subscription.setPlan(plan);
        subscription.setStatus(SubscriptionStatus.ACTIVE);
        subscription.setBillingSource(source);
        subscription.setAmountArs(amountArs != null ? amountArs : plan.getPriceArs());
        subscription.setCurrentPeriodStart(inicioActual);
        subscription.setCurrentPeriodEnd(end);
        subscription.setNextBillingDate(end);
        subscription.setGraceUntil(end.plusDays(DIAS_GRACIA));
        subscription.setCancelAtPeriodEnd(false);
        subscription.setCancelledAt(null);
        subscription.setRenewalReminderSent(false);
        subscription.setUpdatedAt(now);

        subscription = subscriptionRepository.save(subscription);

        // 4. Insertar registro en subscription_payments
        SubscriptionPayment payment = SubscriptionPayment.builder()
                .subscriptionId(subscription.getId())
                .professionalId(prof.getId())
                .idempotencyKey(idempotencyKey)
                .method(source.name())
                .status("APPROVED")
                .amountArs(amountArs != null ? amountArs : plan.getPriceArs())
                .paidAt(now)
                .periodStart(start)
                .periodEnd(end)
                .registeredByAdminId(adminId)
                .receiptReference(receiptReference)
                .notes(notes)
                .createdAt(now)
                .build();

        payment = paymentRepository.save(payment);

        // 5. Auditoría en subscription_events (Ley 25.326)
        logEvent(subscription.getId(), "MANUAL_PAYMENT_ACTIVATED",
                estadoPrevioPagoManual != null ? estadoPrevioPagoManual.name() : null, SubscriptionStatus.ACTIVE.name(),
                "ADMIN", String.valueOf(adminId),
                "Método: " + method + ", Monto: " + payment.getAmountArs() + ", Período hasta: " + end);

        // 6. Facturación ARCA si corresponde
        if (emitInvoice && !"COURTESY".equalsIgnoreCase(method)) {
            emitirFacturaTrasCommit(payment.getId(), "pago manual");
        }

        // 7. Mail de pago confirmado al profesional � mismo criterio que la facturación: un alta
        // de cortesía no es un pago real, así que no corresponde el mail de "pago confirmado".
        if (!"COURTESY".equalsIgnoreCase(method)) {
            avisoSuscripcionPublisher.publicar(subscription, SuscripcionAvisoData.PAGO_CONFIRMADO, payment.getAmountArs(),
                    start, end, null,
                    receiptReference != null && !receiptReference.isBlank() ? receiptReference : "Pago Manual " + method, null);
            try {
                resendEmailService.enviarConfirmacionPagoSuscripcion(
                        prof.getEmail(),
                        prof.getNombre(),
                        plan.getName(),
                        payment.getAmountArs(),
                        start,
                        end,
                        receiptReference != null && !receiptReference.isBlank() ? receiptReference : "Pago Manual " + method
                );
            } catch (Exception e) {
                log.error("Error enviando email de confirmación de pago manual a {}: {}", prof.getEmail(), e.getMessage());
            }
        }

        return payment;
    }

    // Dispara la emisión de factura ARCA recién DESPU�0S de que la transacción que activa la
    // suscripción/registra el pago haya confirmado � nunca desde adentro de esa misma
    // transacción. generateInvoiceForPayment es @Transactional (REQUIRED): si se la llama desde
    // adentro y tira una excepción (ej. "el profesional no tiene CUIT/CUIL cargado"), Spring
    // marca la transacción compartida como rollback-only en el aspecto ANTES de que nuestro
    // try/catch llegue a atraparla � así que igual termina en UnexpectedRollbackException al
    // commitear, revirtiendo silenciosamente TODO (suscripción activada, pago registrado
    // incluidos), sin ningún error visible para quien miraba la pantalla. Se detectó así: un
    // profesional pagaba de verdad en Mercado Pago, pero la suscripción se quedaba en el estado
    // viejo para siempre. La factura fallida igual se recupera sola � hay un cron diario
    // (SubscriptionReconciliationScheduler.checkPaymentsWithoutInvoice) que reintenta facturar
    // cualquier pago aprobado sin factura.
    private void emitirFacturaTrasCommit(Long paymentId, String contexto) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            // No hay transacción activa (ej. tests) � generarla en el momento es lo mejor posible.
            try {
                invoiceService.generateInvoiceForPayment(paymentId);
            } catch (Exception e) {
                log.error("Error emitiendo factura ARCA para {} {}: {}", contexto, paymentId, e.getMessage(), e);
            }
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                try {
                    invoiceService.generateInvoiceForPayment(paymentId);
                } catch (Exception e) {
                    log.error("Error emitiendo factura ARCA para {} {}: {}", contexto, paymentId, e.getMessage(), e);
                }
            }
        });
    }

    /**
     * Procesa cobro exitoso proveniente del Webhook de Mercado Pago (subscription_authorized_payment).
     */
    @Transactional
    public SubscriptionPayment processMercadoPagoPaymentWebhook(
            String mpPaymentId,
            String mpPreapprovalId,
            BigDecimal amount,
            String status
    ) {
        Subscription sub = checkoutRepository.findById(mpPreapprovalId)
                .flatMap(c -> subscriptionRepository.findById(c.getSubscriptionId()))
                .or(() -> subscriptionRepository.findByMpPreapprovalId(mpPreapprovalId))
                .orElse(null);

        if (sub == null) {
            log.warn("Webhook Mercado Pago recibido para preapproval desconocido: {}", mpPreapprovalId);
            return paymentRepository.findByMpPaymentId(mpPaymentId).orElse(null);
        }

        return registrarPagoMp(sub, mpPreapprovalId, mpPaymentId, amount, status);
    }

    /**
     * Mismo caso que processMercadoPagoPaymentWebhook, pero para cuando Mercado Pago notifica el
     * cobro de una suscripción como un webhook "payment" genérico (type=payment) en vez del
     * "subscription_authorized_payment" esperado � depende de qué tópicos tenga suscriptos la
     * app de MP en su panel de desarrollador, y en la práctica el genérico es el que más llega.
     * Ahí el preapproval_id puede no venir, pero sí external_reference � que es justamente el "sub-
     * {subscriptionId}" que nosotros mismos seteamos al crear el Preapproval (ver
     * crearSuscripcionPreapproval), así que identificamos la suscripción por ahí en vez de por
     * mpPreapprovalId. Sin esto, un profesional que paga y solo recibe el webhook genérico se
     * queda viendo el cartel de "reactivá tu cuenta" para siempre pese a haber pagado.
     */
    @Transactional
    public SubscriptionPayment processMercadoPagoPaymentByExternalReference(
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

        Subscription sub = subscriptionRepository.findById(subscriptionId).orElse(null);
        if (sub == null) {
            log.warn("Webhook de pago de Mercado Pago recibido para suscripción desconocida: {}", subscriptionId);
            return paymentRepository.findByMpPaymentId(mpPaymentId).orElse(null);
        }

        return registrarPagoMp(sub, mpPreapprovalId, mpPaymentId, amount, status);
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
    private SubscriptionCheckout condicionesVigentes(Subscription sub) {
        return Optional.ofNullable(sub.getMpPreapprovalId()).flatMap(checkoutRepository::findById).orElseGet(() -> {
            // Sin registro (anterior a la tabla de checkouts). Un pago manual pudo pisar el monto: vale el precio del plan.
            Plan plan = sub.getPlan();
            BigDecimal precio = "annual".equalsIgnoreCase(sub.getBillingCycle()) ? plan.getPriceArsAnual() : plan.getPriceArs();
            return SubscriptionCheckout.builder().preapprovalId(sub.getMpPreapprovalId()).subscriptionId(sub.getId()).plan(plan)
                    .billingCycle(sub.getBillingCycle() != null ? sub.getBillingCycle() : "monthly")
                    .amountArs(sub.getBillingSource() == BillingSource.MERCADOPAGO || precio == null ? sub.getAmountArs() : precio)
                    .estado(SubscriptionCheckout.Estado.ACREDITADO).build();
        });
    }

    /** Deja registradas las condiciones del débito vigente, si lo hay y no lo estaban. */
    private SubscriptionCheckout registrarVigente(Subscription sub) {
        return tienePreapproval(sub) ? checkoutRepository.save(condicionesVigentes(sub)) : null;
    }

    /** A qué checkout corresponde el pago; si Mercado Pago no lo dice, por el monto entre los que están sin acreditar. */
    private SubscriptionCheckout checkoutDe(Subscription sub, String mpPreapprovalId, BigDecimal amount) {
        SubscriptionCheckout vigente = condicionesVigentes(sub);
        if (mpPreapprovalId != null && !mpPreapprovalId.isBlank()) {
            if (mpPreapprovalId.equals(vigente.getPreapprovalId())) {
                return vigente;
            }
            Optional<SubscriptionCheckout> registrado = checkoutRepository.findById(mpPreapprovalId)
                    .filter(c -> c.getSubscriptionId().equals(sub.getId()));
            if (registrado.isPresent()) {
                return registrado.get();
            }
        }
        List<SubscriptionCheckout> pendientes = checkoutRepository.findBySubscriptionIdOrderByCreatedAtDesc(sub.getId()).stream()
                .filter(c -> c.getEstado() == SubscriptionCheckout.Estado.PENDIENTE).toList();
        if (amount != null) {
            for (SubscriptionCheckout c : pendientes) {
                if (amount.compareTo(c.getAmountArs()) == 0) return c;
            }
            if (amount.compareTo(vigente.getAmountArs()) == 0) return vigente;
        }
        return pendientes.isEmpty() ? vigente : pendientes.get(0);
    }

    private SubscriptionPayment registrarPagoMp(Subscription sub, String mpPreapprovalId, String mpPaymentId, BigDecimal amount, String status) {
        // De a uno por suscripción: el mismo aviso repetido a la vez encuentra el pago ya registrado.
        bloquear(sub);
        String resultado = resultadoDe(status);
        SubscriptionPayment previo = paymentRepository.findByMpPaymentId(mpPaymentId).orElse(null);
        if (previo != null && !avanza(previo.getStatus(), resultado)) {
            return previo;
        }

        SubscriptionCheckout checkout = checkoutDe(sub, mpPreapprovalId, amount);
        boolean reemplazado = checkout.getEstado() == SubscriptionCheckout.Estado.REEMPLAZADO;
        // Un cobro tardío de un checkout que ya se reemplazó se mide contra la suscripción actual y no la cambia de plan.
        SubscriptionCheckout condiciones = reemplazado ? condicionesVigentes(sub) : checkout;
        BigDecimal monto = amount != null ? amount : condiciones.getAmountArs();
        String detalle = "Estado: " + status + ", Monto: " + monto;

        if ("PENDING".equals(resultado)) {
            logEvent(sub.getId(), "MP_SUBSCRIPTION_PAYMENT", "MP_WEBHOOK", mpPaymentId, detalle);
            return guardarPagoMp(previo, sub, mpPaymentId, resultado, monto, null, null);
        }
        if ("REJECTED".equals(resultado)) {
            SubscriptionPayment pago = guardarPagoMp(previo, sub, mpPaymentId, resultado, monto, null, null);
            registrarRechazo(sub, checkout, pago, detalle);
            return pago;
        }
        if (condiciones.getAmountArs().subtract(monto).compareTo(TOLERANCIA_REDONDEO) > 0) {
            logEvent(sub.getId(), "MP_SUBSCRIPTION_PAYMENT", "MP_WEBHOOK", mpPaymentId,
                    detalle + ". Menor al esperado (" + condiciones.getAmountArs() + "): no activa.");
            alertarAdmins("Pago de suscripción menor al esperado", "El pago " + mpPaymentId + " de la suscripción #" + sub.getId()
                    + " fue de $ " + monto + " y se esperaban $ " + condiciones.getAmountArs()
                    + ". No se activó ni se extendió el período: hay que revisarlo.");
            return guardarPagoMp(previo, sub, mpPaymentId, "UNDERPAID", monto, null, null);
        }
        if (sub.getProfessional().isCuentaEliminada()) {
            return pagoSinAplicar(previo, sub, mpPaymentId, monto, detalle, "Pago de una cuenta eliminada", "se eliminó la cuenta");
        }
        // Un checkout reemplazado de una suscripción VERIFIED es uno que cortó el rechazo, aunque después se haya aprobado.
        if (matriculaRechazada(sub) || (reemplazado && sub.getStatus() == SubscriptionStatus.VERIFIED)) {
            return pagoSinAplicar(previo, sub, mpPaymentId, monto, detalle, "Pago de una matrícula rechazada", "se rechazó la matrícula");
        }

        LocalDateTime now = LocalDateTime.now();
        boolean vigente = periodoPago(sub, now);
        LocalDateTime inicio = vigente ? sub.getCurrentPeriodEnd() : now;
        int meses = "annual".equalsIgnoreCase(condiciones.getBillingCycle()) ? 12 : 1;
        LocalDateTime fin = inicio.plusMonths(meses);
        SubscriptionPayment pago = guardarPagoMp(previo, sub, mpPaymentId, resultado, monto, inicio, fin);

        if (checkout.getEstado() == SubscriptionCheckout.Estado.PENDIENTE) {
            registrarVigente(sub);
            checkout.setEstado(SubscriptionCheckout.Estado.ACREDITADO);
            checkout.setCancelar(false);
            reemplazarSalvo(sub, checkout.getPreapprovalId());
            // Una suscripción nueva vuelve a renovar; un débito que ya estaba en curso no deshace la cancelación.
            boolean cancelado = checkout.getCanceladoEn() != null;
            sub.setCancelAtPeriodEnd(cancelado);
            if (!cancelado) sub.setCancelledAt(null);
        }
        if (!reemplazado) {
            sub.setPlan(condiciones.getPlan());
            sub.setBillingSource(BillingSource.MERCADOPAGO);
            sub.setMpPreapprovalId(condiciones.getPreapprovalId());
            sub.setAmountArs(condiciones.getAmountArs());
            sub.setBillingCycle(condiciones.getBillingCycle());
        }
        SubscriptionStatus estadoPrevio = sub.getStatus();
        sub.setStatus(SubscriptionStatus.ACTIVE);
        // Mercado Pago debita a un ciclo de este cobro, aunque el período pago llegue más lejos.
        sub.setNextBillingDate(now.plusMonths(meses));
        if (!vigente || sub.getCurrentPeriodStart() == null) sub.setCurrentPeriodStart(now);
        sub.setCurrentPeriodEnd(fin);
        sub.setGraceUntil(fin.plusDays(DIAS_GRACIA));
        sub.setRenewalReminderSent(false);
        subscriptionRepository.save(sub);

        logEvent(sub.getId(), "MP_SUBSCRIPTION_PAYMENT", estadoPrevio.name(), SubscriptionStatus.ACTIVE.name(), "MP_WEBHOOK", mpPaymentId, detalle);
        if (reemplazado) {
            alertarAdmins("Cobro de una suscripción reemplazada", "El pago " + mpPaymentId + " ($ " + monto + ") de la suscripción #"
                    + sub.getId() + " entró por un checkout que ya se había reemplazado. Se sumó al período actual sin cambiar el plan: "
                    + "revisá si corresponde devolverlo.");
        }
        emitirFacturaTrasCommit(pago.getId(), "pago MP");
        avisoSuscripcionPublisher.publicar(sub, SuscripcionAvisoData.PAGO_CONFIRMADO, monto, inicio, fin, null, "MP ID " + mpPaymentId, null);
        try {
            resendEmailService.enviarConfirmacionPagoSuscripcion(
                    sub.getProfessional().getEmail(),
                    sub.getProfessional().getNombre(),
                    sub.getPlan().getName(),
                    monto,
                    inicio,
                    fin,
                    "MP ID " + mpPaymentId
            );
        } catch (Exception e) {
            log.error("Error enviando email de confirmación de pago MP a {}: {}", sub.getProfessional().getEmail(), e.getMessage());
        }
        return pago;
    }

    private SubscriptionPayment pagoSinAplicar(SubscriptionPayment previo, Subscription sub, String mpPaymentId, BigDecimal monto,
                                               String detalle, String titulo, String motivo) {
        logEvent(sub.getId(), "MP_SUBSCRIPTION_PAYMENT", "MP_WEBHOOK", mpPaymentId, detalle + ". Entró después de que " + motivo + ": no activa.");
        alertarAdmins(titulo, "El pago " + mpPaymentId + " ($ " + monto + ") de la suscripción #" + sub.getId() + " entró después de que "
                + motivo + ". No se activó: hay que devolverlo.");
        return guardarPagoMp(previo, sub, mpPaymentId, "UNAPPLIED", monto, null, null);
    }

    private SubscriptionPayment guardarPagoMp(SubscriptionPayment previo, Subscription sub, String mpPaymentId, String estado,
                                              BigDecimal monto, LocalDateTime inicio, LocalDateTime fin) {
        SubscriptionPayment pago = previo != null ? previo : SubscriptionPayment.builder()
                .subscriptionId(sub.getId())
                .professionalId(sub.getProfessional().getId())
                .mpPaymentId(mpPaymentId)
                .idempotencyKey("MP-" + mpPaymentId)
                .method("MERCADOPAGO")
                .receiptReference("MP ID " + mpPaymentId)
                .build();
        pago.setStatus(estado);
        pago.setAmountArs(monto);
        pago.setPaidAt(LocalDateTime.now());
        pago.setPeriodStart(inicio);
        pago.setPeriodEnd(fin);
        return paymentRepository.save(pago);
    }

    /** Un rechazo no mueve el período ni saca un acceso ya pago. Solo la renovación impaga entra en gracia. */
    private void registrarRechazo(Subscription sub, SubscriptionCheckout checkout, SubscriptionPayment pago, String detalle) {
        boolean renovacion = checkout.getEstado() == SubscriptionCheckout.Estado.ACREDITADO
                && !Boolean.TRUE.equals(sub.getCancelAtPeriodEnd())
                && (sub.getStatus() == SubscriptionStatus.ACTIVE || sub.getStatus() == SubscriptionStatus.PAST_DUE);
        if (renovacion && !periodoPago(sub, LocalDateTime.now())) {
            entrarEnGracia(sub, "MP_WEBHOOK", pago.getMpPaymentId(), detalle);
        } else {
            logEvent(sub.getId(), "MP_SUBSCRIPTION_PAYMENT", "MP_WEBHOOK", pago.getMpPaymentId(), detalle);
        }
        if (!renovacion) return;

        // Fuera de ACTIVE un vencimiento futuro no da acceso: lo pudo adelantar un cobro rechazado.
        LocalDateTime fin = sub.getCurrentPeriodEnd();
        LocalDateTime accesoHasta = fin != null && (sub.getStatus() == SubscriptionStatus.ACTIVE || !fin.isAfter(LocalDateTime.now())) ? fin : null;
        avisoSuscripcionPublisher.publicar(sub, SuscripcionAvisoData.PAGO_FALLIDO, pago.getAmountArs(),
                sub.getGraceUntil(), accesoHasta, null, null, null);
        try {
            resendEmailService.enviarAvisoPagoFallidoSuscripcion(
                    sub.getProfessional().getEmail(),
                    sub.getProfessional().getNombre(),
                    sub.getPlan().getName(),
                    pago.getAmountArs(),
                    sub.getGraceUntil(),
                    accesoHasta
            );
        } catch (Exception e) {
            log.error("Error enviando email de pago fallido MP a {}: {}", sub.getProfessional().getEmail(), e.getMessage());
        }
    }

    /** El período terminó sin pagarse la renovación: PAST_DUE hasta que venza la gracia, contada desde ese vencimiento. */
    @Transactional
    public void entrarEnGracia(Subscription sub, String actorType, String actorId, String detalle) {
        LocalDateTime vencimiento = sub.getCurrentPeriodEnd() != null ? sub.getCurrentPeriodEnd() : LocalDateTime.now();
        SubscriptionStatus previo = sub.getStatus();
        sub.setStatus(SubscriptionStatus.PAST_DUE);
        if (sub.getNextBillingDate() == null) sub.setNextBillingDate(vencimiento);
        if (sub.getGraceUntil() == null) sub.setGraceUntil(vencimiento.plusDays(DIAS_GRACIA));
        subscriptionRepository.save(sub);
        logEvent(sub.getId(), "MP_WEBHOOK".equals(actorType) ? "MP_SUBSCRIPTION_PAYMENT" : "SUBSCRIPTION_PAST_DUE",
                previo.name(), SubscriptionStatus.PAST_DUE.name(), actorType, actorId, detalle);
    }

    /**
     * Actualiza el estado de preapproval de Mercado Pago (authorized, paused, cancelled).
     */
    @Transactional
    public void processMercadoPagoPreapprovalWebhook(String mpPreapprovalId, String status) {
        boolean cancelado = "cancelled".equalsIgnoreCase(status);
        SubscriptionCheckout checkout = checkoutRepository.findById(mpPreapprovalId).orElse(null);
        Subscription sub = (checkout != null ? subscriptionRepository.findById(checkout.getSubscriptionId())
                : subscriptionRepository.findByMpPreapprovalId(mpPreapprovalId)).orElse(null);
        if (sub == null) return;
        bloquear(sub);
        if (cancelado && checkout != null && checkout.getCanceladoEn() == null) {
            checkout.setCanceladoEn(LocalDateTime.now());
        }
        // Un checkout sin acreditar (o ya reemplazado) no es el de la suscripción: no la cambia. Con la matrícula
        // rechazada, lo que pase con el débito tampoco.
        if (!mpPreapprovalId.equals(sub.getMpPreapprovalId()) || sub.getStatus() == SubscriptionStatus.REJECTED) return;

        LocalDateTime now = LocalDateTime.now();
        SubscriptionStatus oldStatus = sub.getStatus();
        // Ya estaba cancelada (es el mismo aviso repetido, o el de nuestra propia cancelación): no se avisa de nuevo.
        if (cancelado && (oldStatus == SubscriptionStatus.CANCELLED || Boolean.TRUE.equals(sub.getCancelAtPeriodEnd()))) return;

        SubscriptionStatus newStatus = switch (status != null ? status.toLowerCase() : "") {
            // Autorizar el débito no es pagar: solo levanta la pausa de quien tiene el período pago.
            case "authorized" -> oldStatus == SubscriptionStatus.PAST_DUE && periodoPago(sub, now) ? SubscriptionStatus.ACTIVE : oldStatus;
            case "cancelled" -> SubscriptionStatus.CANCELLED;
            // También "paused": lo ya pagado se conserva, y al vencer sigue como cualquier renovación impaga.
            default -> oldStatus;
        };

        if (cancelado) {
            // Con el período pago vigente sigue ACTIVE, para garantizar el acceso hasta el fin del ciclo
            cerrarPeriodoImpago(sub);
            sub.setStatus(periodoPago(sub, now) ? SubscriptionStatus.ACTIVE : SubscriptionStatus.CANCELLED);
            sub.setCancelAtPeriodEnd(true);
            sub.setCancelledAt(now);
            avisoSuscripcionPublisher.publicar(sub, SuscripcionAvisoData.CANCELACION_CONFIRMADA, null,
                    sub.getCurrentPeriodEnd(), null, null, null, null);
            try {
                resendEmailService.enviarConfirmacionCancelacionSuscripcion(
                        sub.getProfessional().getEmail(),
                        sub.getProfessional().getNombre(),
                        sub.getPlan() != null ? sub.getPlan().getName() : "Profesional",
                        sub.getCurrentPeriodEnd()
                );
            } catch (Exception e) {
                log.error("Error enviando email de cancelación MP a {}: {}", sub.getProfessional().getEmail(), e.getMessage());
            }
        } else {
            sub.setStatus(newStatus);
        }
        subscriptionRepository.save(sub);

        logEvent(sub.getId(), CAMBIO_EN_MP, oldStatus.name(), newStatus.name(),
                "MP_WEBHOOK", mpPreapprovalId,
                ("paused".equalsIgnoreCase(status) ? DEBITO_PAUSADO : "") + "Cambio de estado: " + oldStatus + " -> " + newStatus);
    }

    /**
     * Cancela la suscripción a pedido del profesional.
     * Cancela de inmediato el débito recurrente en Mercado Pago para que no se cobre ningún período futuro,
     * pero preserva el acceso total a la plataforma hasta la fecha de expiración del plan (currentPeriodEnd).
     */
    @Transactional
    public Subscription cancelarSuscripcionPorProfesional(Long professionalId) {
        Subscription sub = subscriptionRepository.findByProfessionalId(professionalId)
                .orElseThrow(() -> new jakarta.persistence.EntityNotFoundException("Suscripción no encontrada para el profesional: " + professionalId));
        bloquear(sub);

        if (Boolean.TRUE.equals(sub.getCancelAtPeriodEnd())) {
            return sub; // ya estaba cancelada � idempotente, no reintenta cancelar en MP de nuevo
        }

        LocalDateTime now = LocalDateTime.now();

        // 1. Cancelar en Mercado Pago si tiene Preapproval asignado. Si MP no confirma, cortamos
        // acá: marcarla como cancelada igual dejaría al profesional creyendo que no se le va a
        // volver a cobrar mientras el débito recurrente sigue vivo en MP.
        // También si el último pago fue manual: el débito automático sigue vivo hasta que se cancela.
        if (tienePreapproval(sub)) {
            try {
                log.info("Cancelando suscripción en Mercado Pago (preapproval: {}) para profesional {}", sub.getMpPreapprovalId(), professionalId);
                cancelarPreapproval(sub.getMpPreapprovalId());
                checkoutRepository.findById(sub.getMpPreapprovalId()).ifPresent(c -> c.setCanceladoEn(now));
            } catch (com.mercadopago.exceptions.MPApiException e) {
                // e.getMessage() es siempre el genérico "Api error. Check response for details" �
                // el motivo real viene en el body.
                String detalle = e.getApiResponse() != null ? e.getApiResponse().getContent() : e.getMessage();
                log.error("Error de la API de Mercado Pago cancelando preapproval {} para profesional {} (status {}): {}",
                        sub.getMpPreapprovalId(), professionalId,
                        e.getApiResponse() != null ? e.getApiResponse().getStatusCode() : null, detalle);
                throw new IllegalStateException(
                        "No se pudo cancelar el cobro recurrente en Mercado Pago. Intentá de nuevo o escribinos a soporte.", e);
            } catch (Exception e) {
                log.error("Error cancelando preapproval {} en Mercado Pago para profesional {}: {}",
                        sub.getMpPreapprovalId(), professionalId, e.getMessage(), e);
                throw new IllegalStateException(
                        "No se pudo cancelar el cobro recurrente en Mercado Pago. Intentá de nuevo o escribinos a soporte.", e);
            }
        }

        reemplazarPendientes(sub);

        SubscriptionStatus estadoPrevio = sub.getStatus();
        boolean rechazada = estadoPrevio == SubscriptionStatus.REJECTED;
        boolean pago = periodoPago(sub, now);
        cerrarPeriodoImpago(sub);
        sub.setCancelAtPeriodEnd(true);
        sub.setCancelledAt(now);

        // Si su período pagado sigue vigente, dejamos status ACTIVE (con cancelAtPeriodEnd=true)
        // para que no sufra bloqueos inmediatos de acceso. Si ya venció, pasa a CANCELLED de una vez.
        if (pago && !rechazada) {
            sub.setStatus(SubscriptionStatus.ACTIVE);
        } else if (!rechazada) {
            sub.setStatus(SubscriptionStatus.CANCELLED);
        }
        sub.setUpdatedAt(now);
        sub = subscriptionRepository.save(sub);

        // 2. Auditoría
        logEvent(sub.getId(), "SUBSCRIPTION_CANCELLED_BY_PROFESSIONAL",
                estadoPrevio != null ? estadoPrevio.name() : null, sub.getStatus().name(),
                "PROFESSIONAL", String.valueOf(professionalId),
                "Renovación cancelada por el profesional. Acceso habilitado hasta: " + sub.getCurrentPeriodEnd());

        // 3. Enviar email de confirmación de cancelación. Promete acceso hasta el fin del período, y con la
        // matrícula rechazada no lo hay.
        if (rechazada) return sub;
        avisoSuscripcionPublisher.publicar(sub, SuscripcionAvisoData.CANCELACION_CONFIRMADA, null,
                sub.getCurrentPeriodEnd(), null, null, null, null);
        try {
            resendEmailService.enviarConfirmacionCancelacionSuscripcion(
                    sub.getProfessional().getEmail(),
                    sub.getProfessional().getNombre(),
                    sub.getPlan() != null ? sub.getPlan().getName() : "Profesional",
                    sub.getCurrentPeriodEnd()
            );
        } catch (Exception e) {
            log.error("Error enviando email de cancelación al profesional {}: {}", sub.getProfessional().getEmail(), e.getMessage());
        }

        return sub;
    }

    public void logEvent(Long subscriptionId, String eventType, String actorType, String actorId, String payloadJson) {
        logEvent(subscriptionId, eventType, null, null, actorType, actorId, payloadJson);
    }

    /**
     * Variante para eventos que sí representan una transición de estado de la suscripción
     * (ej. ACTIVE -> SUSPENDED), para que el panel de admin pueda mostrar "de dónde a dónde"
     * pasó la suscripción en cada evento del historial de auditoría.
     */
    @Transactional
    public void logEvent(Long subscriptionId, String eventType, String previousStatus, String newStatus,
                          String actorType, String actorId, String payloadJson) {
        SubscriptionEvent event = SubscriptionEvent.builder()
                .subscriptionId(subscriptionId)
                .eventType(eventType)
                .previousStatus(previousStatus)
                .newStatus(newStatus)
                .actorType(actorType)
                .actorId(actorId)
                .payloadJson(payloadJson)
                .createdAt(LocalDateTime.now())
                .build();
        eventRepository.save(event);

        // También sin cambio de estado (una renovación ACTIVE -> ACTIVE): cambia el período y las copias tienen que saberlo.
        if (previousStatus != null && newStatus != null) {
            subscriptionRepository.findById(subscriptionId).ifPresent(subEntity -> {
                Subscription sub = subEntity;
                Subscription guardado = subscriptionRepository.saveAndFlush(sub);
                if (guardado != null) {
                    sub = guardado;
                }
                java.time.LocalDate vencimiento = sub.getCurrentPeriodEnd() != null ? sub.getCurrentPeriodEnd().toLocalDate() : null;
                Long profId = sub.getProfessional() != null ? sub.getProfessional().getId() : null;
                boolean acceso = isAccessAllowed(profId);
                boolean puedeRecetar = hasFeature(profId, "recetas_electronicas");
                String planCode = sub.getPlan() != null ? sub.getPlan().getCode() : null;
                LocalDateTime periodoHasta = sub.getCurrentPeriodEnd();
                LocalDateTime graciaHasta = sub.getGraceUntil();
                outboxPublisher.publicar(
                        Topicos.SUSCRIPCIONES_SUSCRIPCION_CAMBIO_ESTADO_V2,
                        String.valueOf(sub.getId()),
                        sub.getAggregateVersion(),
                        new SuscripcionCambioEstadoV2Data(
                                sub.getId(),
                                profId,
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

    public Optional<Subscription> getSubscriptionForProfessional(Long professionalId) {
        return subscriptionRepository.findByProfessionalId(professionalId);
    }

    public List<Subscription> getAllSubscriptions() {
        return subscriptionRepository.findAll();
    }

    /**
     * Retorna métricas clave para el panel de administración:
     * - Suscriptores activos por plan
     * - MRR (Monthly Recurring Revenue)
     * - Acumulado rodante 12 meses vs Tope de Monotributo Categoría A / B
     */
    public Map<String, Object> getAdminOverviewStats() {
        List<Subscription> activeSubs = subscriptionRepository.findByStatus(SubscriptionStatus.ACTIVE);
        long totalActive = activeSubs.size();

        // "En período de gracia" = suscripciones PAST_DUE: el cobro venció pero todavía tienen
        // acceso mientras corre la ventana de graceUntil (ver SubscriptionReconciliationScheduler,
        // que las suspende automáticamente cuando esa ventana vence).
        long totalEnGracia = subscriptionRepository.findByStatus(SubscriptionStatus.PAST_DUE).size();

        BigDecimal mrr = activeSubs.stream()
                .map(Subscription::getAmountArs)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        LocalDateTime twelveMonthsAgo = LocalDateTime.now().minusMonths(12);
        BigDecimal rolling12m = paymentRepository.sumApprovedPaymentsSince(twelveMonthsAgo);

        // Topes Monotributo vigentes agosto 2026 (§3)
        BigDecimal topeCatA = new BigDecimal("12009410.00");
        BigDecimal topeCatB = new BigDecimal("17595183.00");
        BigDecimal topeCatC = new BigDecimal("24670494.00");
        BigDecimal topeCatK = new BigDecimal("126610839.00");

        double percentCatA = rolling12m.divide(topeCatA, 4, java.math.RoundingMode.HALF_UP).doubleValue() * 100;
        boolean alerta80Porciento = percentCatA >= 80.0;

        // Nombres en español: son los que lee AdminSubscriptionsView.tsx en el frontend. Antes
        // estas claves no coincidían (ej. acá se mandaba "activeSubscribers" pero el frontend leía
        // "suscriptoresActivos"), por eso las cards de "Suscriptores Activos" y "En Período de
        // Gracia" siempre se veían vacías pese a que el backend sí tenía los datos.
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
