package com.tranqui.app.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.mercadopago.resources.preapproval.Preapproval;
import com.tranqui.app.model.BillingSource;
import com.tranqui.app.model.Plan;
import com.tranqui.app.model.PlanFeature;
import com.tranqui.app.model.Rol;
import com.tranqui.app.model.Subscription;
import com.tranqui.app.model.SubscriptionStatus;
import com.tranqui.app.model.Usuario;
import com.tranqui.app.repository.PlanFeatureRepository;
import com.tranqui.app.repository.PlanRepository;
import com.tranqui.app.repository.SubscriptionPaymentRepository;
import com.tranqui.app.repository.SubscriptionRepository;
import com.tranqui.app.repository.UsuarioRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** Reglas de cobro de las suscripciones de punta a punta, con el esquema real (Flyway) y pedidos simultáneos. */
@Testcontainers(disabledWithoutDocker = true)
@SpringBootTest
@AutoConfigureMockMvc
class SuscripcionesCobrosPostgresTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:15-alpine");

    @DynamicPropertySource
    static void propiedades(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("spring.datasource.driver-class-name", () -> "org.postgresql.Driver");
        registry.add("spring.flyway.enabled", () -> "true");
        registry.add("spring.jpa.hibernate.ddl-auto", () -> "update");
        registry.add("spring.jpa.database-platform", () -> "org.hibernate.dialect.PostgreSQLDialect");
    }

    @MockitoBean MercadoPagoService mercadoPago;
    @MockitoBean ResendEmailService mails;

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired UsuarioRepository usuarios;
    @Autowired PlanRepository planes;
    @Autowired PlanFeatureRepository planFeatures;
    @Autowired SubscriptionRepository suscripciones;
    @Autowired SubscriptionPaymentRepository pagos;
    @Autowired SubscriptionService servicio;
    @Autowired SubscriptionReconciliationScheduler reconciliacion;
    @Autowired AccountService cuentas;

    private final LocalDateTime ahora = LocalDateTime.now().truncatedTo(ChronoUnit.SECONDS);
    private final AtomicInteger preapprovals = new AtomicInteger();
    private Usuario pro;
    private Usuario admin;
    private Plan basico;
    private Plan recetas;

    @BeforeEach
    void setUp() throws Exception {
        for (String tabla : List.of("subscription_events", "subscription_payments", "subscriptions", "outbox")) {
            jdbc.update("DELETE FROM " + tabla);
        }
        jdbc.execute("DO $$ BEGIN IF to_regclass('subscription_checkouts') IS NOT NULL THEN DELETE FROM subscription_checkouts; END IF; END $$");
        // Las cuentas de los tests anteriores (y las sembradas) no participan de este.
        jdbc.update("UPDATE usuario SET rol = 'PACIENTE'");
        String unico = String.valueOf(System.nanoTime());
        pro = usuario("pro." + unico + "@mail.com", Rol.PSIQUIATRA, "psiquiatra");
        admin = usuario("admin." + unico + "@mail.com", Rol.ADMIN, null);
        basico = plan("basico-" + unico, "15000", false);
        recetas = plan("recetas-" + unico, "25000", true);
        planFeatures.save(PlanFeature.builder().plan(recetas).featureKey("recetas_electronicas").build());

        when(mercadoPago.crearSuscripcionPreapproval(any(), any(), any(), any())).thenAnswer(i ->
                new ObjectMapper().readValue("{\"id\":\"pre-n" + preapprovals.incrementAndGet() + "\"}", Preapproval.class));
        when(mercadoPago.checkoutUrlFor(any())).thenAnswer(i -> ((Preapproval) i.getArgument(0)).getId());
    }

    private Usuario usuario(String email, Rol rol, String profesion) {
        return usuarios.save(Usuario.builder().nombre("Laura").apellido("Gómez").email(email).rol(rol)
                .profession(profesion).verificadoAdmin(true).build());
    }

    private Plan plan(String codigo, String precio, boolean receta) {
        return planes.save(Plan.builder().code(codigo).name(codigo).priceArs(new BigDecimal(precio)).requiresPrescriber(receta).build());
    }

    private Subscription crearSub(SubscriptionStatus estado, String preapproval, LocalDateTime fin) {
        return suscripciones.save(Subscription.builder().professional(pro).plan(basico).status(estado)
                .billingSource(preapproval != null ? BillingSource.MERCADOPAGO : BillingSource.MANUAL_TRANSFER)
                .mpPreapprovalId(preapproval).amountArs(new BigDecimal("15000"))
                .nextBillingDate(fin).currentPeriodStart(fin != null ? fin.minusMonths(1) : null).currentPeriodEnd(fin)
                .graceUntil(fin != null ? fin.plusDays(7) : null).build());
    }

    private Subscription sub() {
        return suscripciones.findByProfessionalId(pro.getId()).orElseThrow();
    }

    private Long planActual() {
        return jdbc.queryForObject("SELECT plan_id FROM subscriptions WHERE professional_id = ?", Long.class, pro.getId());
    }

    private String estadoPago(String mpId) {
        return pagos.findByMpPaymentId(mpId).orElseThrow().getStatus();
    }

    private MockHttpServletResponse pedir(MockHttpServletRequestBuilder pedido, Usuario quien, String cuerpo) throws Exception {
        pedido.contentType(MediaType.APPLICATION_JSON).content(cuerpo);
        if (quien != null) {
            pedido.with(user(quien.getEmail()).roles(quien.getRol().name()));
        }
        return mvc.perform(pedido).andReturn().getResponse();
    }

    private MockHttpServletResponse pedirCheckout(Long planId) throws Exception {
        return pedir(post("/api/subscriptions/checkout"), pro, "{\"planId\":" + planId + ",\"billingCycle\":\"monthly\"}");
    }

    private String checkout(Plan plan) throws Exception {
        MockHttpServletResponse res = pedirCheckout(plan.getId());
        assertThat(res.getStatus()).as(res.getContentAsString()).isEqualTo(200);
        return new ObjectMapper().readTree(res.getContentAsString()).get("checkoutUrl").asText();
    }

    private int webhook(String cuerpo) throws Exception {
        return pedir(post("/api/payments/webhook").header("x-signature", "test-signature"), null, cuerpo).getStatus();
    }

    private int cobrar(String preapproval, String pago, String monto, String estado) throws Exception {
        return webhook("{\"type\":\"subscription_authorized_payment\",\"data\":{\"id\":\"" + pago + "\"},\"preapproval_id\":\""
                + preapproval + "\",\"transaction_amount\":\"" + monto + "\",\"status\":\"" + estado + "\"}");
    }

    private int avisoPreapproval(String preapproval, String estado) throws Exception {
        return webhook("{\"type\":\"subscription_preapproval\",\"data\":{\"id\":\"" + preapproval + "\"},\"status\":\"" + estado + "\"}");
    }

    private MockHttpServletResponse pagoManual(String clave, LocalDateTime desde, LocalDateTime hasta) throws Exception {
        String fechas = desde != null ? ",\"periodStart\":\"" + desde + "\",\"periodEnd\":\"" + hasta + "\"" : "";
        return pedir(post("/api/admin/subscriptions/manual-payment"), admin, "{\"professionalId\":" + pro.getId() + ",\"planId\":"
                + basico.getId() + ",\"amountArs\":15000,\"method\":\"MANUAL_CASH\",\"emitInvoice\":false,\"idempotencyKey\":\"" + clave + "\"" + fechas + "}");
    }

    private void alertas(int cantidad) {
        verify(mails, times(cantidad)).enviarAlertaAdmin(eq(admin.getEmail()), anyString(), anyString());
    }

    private long avisos() {
        return jdbc.queryForObject("SELECT count(*) FROM outbox WHERE topic = 'suscripciones.aviso.programado.v1'", Long.class);
    }

    private static <T> List<T> aLaVez(int n, Callable<T> tarea) throws Exception {
        var pool = Executors.newFixedThreadPool(n);
        var largada = new CountDownLatch(1);
        try {
            List<Future<T>> futuros = IntStream.range(0, n).mapToObj(i -> pool.submit(() -> {
                largada.await();
                return tarea.call();
            })).toList();
            largada.countDown();
            List<T> resultados = new ArrayList<>();
            for (Future<T> f : futuros) resultados.add(f.get());
            return resultados;
        } finally {
            pool.shutdownNow();
        }
    }

    // ── Acceso solo con un pago aprobado y suficiente ──

    @Test
    void autorizadoSinCobro_noDaAcceso() throws Exception {
        crearSub(SubscriptionStatus.VERIFIED, "pre-a", null);
        assertThat(avisoPreapproval("pre-a", "authorized")).isEqualTo(200);
        assertThat(sub().getStatus()).isEqualTo(SubscriptionStatus.VERIFIED);
        assertThat(sub().getCurrentPeriodEnd()).isNull();
        assertThat(servicio.isAccessAllowed(pro.getId())).isFalse();
    }

    @Test
    void pendienteORechazadoYLuegoAprobado_activaUnaSolaVez() throws Exception {
        crearSub(SubscriptionStatus.VERIFIED, "pre-1", null);
        for (String intermedio : List.of("pending", "in_process", "authorized")) {
            assertThat(cobrar("pre-1", "pago-1", "15000", intermedio)).isEqualTo(200);
            assertThat(estadoPago("pago-1")).isEqualTo("PENDING");
        }
        cobrar("pre-1", "pago-1", "15000", "rejected");
        assertThat(estadoPago("pago-1")).isEqualTo("REJECTED");
        assertThat(sub().getStatus()).isEqualTo(SubscriptionStatus.VERIFIED);
        assertThat(sub().getCurrentPeriodEnd()).isNull();

        cobrar("pre-1", "pago-1", "15000", "approved");
        LocalDateTime fin = sub().getCurrentPeriodEnd();
        assertThat(sub().getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
        assertThat(fin).isBetween(ahora.plusMonths(1).minusMinutes(5), ahora.plusMonths(1).plusMinutes(5));

        for (String repetido : List.of("approved", "pending", "rejected")) cobrar("pre-1", "pago-1", "15000", repetido);
        assertThat(estadoPago("pago-1")).isEqualTo("APPROVED");
        assertThat(sub().getCurrentPeriodEnd()).isEqualTo(fin);
        assertThat(pagos.count()).isEqualTo(1);
    }

    @Test
    void rechazadoYCancelar_noDaUnPeriodo() throws Exception {
        crearSub(SubscriptionStatus.VERIFIED, null, null);
        cobrar(checkout(basico), "pago-r", "15000", "rejected");
        assertThat(pedir(post("/api/subscriptions/cancel"), pro, "").getStatus()).isEqualTo(200);
        assertThat(sub().getStatus()).isEqualTo(SubscriptionStatus.CANCELLED);
        assertThat(sub().getCurrentPeriodEnd()).isNull();
        assertThat(servicio.isAccessAllowed(pro.getId())).isFalse();
    }

    @Test
    void cancelarConUnVencimientoQueNuncaSePago_noDaAcceso() throws Exception {
        // Así dejaba las filas un cobro rechazado antes de este arreglo.
        Subscription s = crearSub(SubscriptionStatus.PAST_DUE, "pre-imp", ahora.plusDays(20));
        List<Callable<Integer>> formas = List.of(
                () -> pedir(post("/api/subscriptions/cancel"), pro, "").getStatus(),
                () -> avisoPreapproval("pre-imp", "cancelled"),
                () -> pedir(patch("/api/admin/subscriptions/" + s.getId() + "/status"), admin, "{\"status\":\"CANCELLED\"}").getStatus());
        for (Callable<Integer> cancelar : formas) {
            jdbc.update("UPDATE subscriptions SET status = 'PAST_DUE', cancel_at_period_end = false, current_period_end = ?", ahora.plusDays(20));
            assertThat(cancelar.call()).isEqualTo(200);
            assertThat(sub().getStatus()).isEqualTo(SubscriptionStatus.CANCELLED);
            assertThat(servicio.isAccessAllowed(pro.getId())).isFalse();
        }
    }

    @Test
    void cancelarRepetido_noAcortaUnPeriodoOtorgadoSinPago() throws Exception {
        LocalDateTime fin = ahora.plusDays(10);
        Subscription s = crearSub(SubscriptionStatus.ACTIVE, null, fin);
        for (int i = 0; i < 2; i++) {
            assertThat(pedir(patch("/api/admin/subscriptions/" + s.getId() + "/status"), admin, "{\"status\":\"CANCELLED\"}").getStatus()).isEqualTo(200);
            assertThat(sub().getCurrentPeriodEnd()).isEqualTo(fin);
            assertThat(servicio.isAccessAllowed(pro.getId())).isTrue();
        }
    }

    @Test
    void rechazoDeOtroPago_noQuitaLoPago() throws Exception {
        LocalDateTime fin = ahora.plusDays(20);
        crearSub(SubscriptionStatus.ACTIVE, "pre-v", fin);
        cobrar("pre-v", "pago-x", "15000", "rejected");
        assertThat(sub().getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
        assertThat(sub().getCurrentPeriodEnd()).isEqualTo(fin);
        assertThat(servicio.isAccessAllowed(pro.getId())).isTrue();
    }

    @Test
    void menorAlEsperado_noActivaYAvisaUnaVez() throws Exception {
        crearSub(SubscriptionStatus.VERIFIED, "pre-m", null);
        cobrar("pre-m", "pago-m", "1", "approved");
        cobrar("pre-m", "pago-m", "1", "approved");
        assertThat(sub().getStatus()).isEqualTo(SubscriptionStatus.VERIFIED);
        assertThat(estadoPago("pago-m")).isEqualTo("UNDERPAID");
        alertas(1);

        cobrar("pre-m", "pago-n", "14999.99", "approved");
        assertThat(sub().getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
    }

    // ── Plan y período ──

    @Test
    void cambioDePlan_rigeAlAcreditarse() throws Exception {
        LocalDateTime fin = ahora.plusDays(10);
        crearSub(SubscriptionStatus.ACTIVE, "pre-viejo", fin);
        String abandonado = checkout(basico);
        String nuevo = checkout(recetas);
        assertThat(planActual()).isEqualTo(basico.getId());
        assertThat(sub().getMpPreapprovalId()).isEqualTo("pre-viejo");
        assertThat(servicio.hasFeature(pro.getId(), "recetas_electronicas")).isFalse();
        verify(mercadoPago).cancelarSuscripcionPreapproval(abandonado);
        verify(mercadoPago, never()).cancelarSuscripcionPreapproval("pre-viejo");

        cobrar(nuevo, "pago-c", "25000", "rejected");
        assertThat(planActual()).isEqualTo(basico.getId());
        cobrar(nuevo, "pago-d", "25000", "approved");
        assertThat(planActual()).isEqualTo(recetas.getId());
        assertThat(sub().getAmountArs()).isEqualByComparingTo("25000");
        assertThat(sub().getMpPreapprovalId()).isEqualTo(nuevo);
        assertThat(sub().getCurrentPeriodEnd()).isEqualTo(fin.plusMonths(1));
        assertThat(servicio.hasFeature(pro.getId(), "recetas_electronicas")).isTrue();
        verify(mercadoPago).cancelarSuscripcionPreapproval("pre-viejo");

        // Un cobro tardío del plan anterior queda registrado y avisado, pero no vuelve al plan viejo.
        cobrar("pre-viejo", "pago-e", "15000", "approved");
        assertThat(planActual()).isEqualTo(recetas.getId());
        assertThat(sub().getCurrentPeriodEnd()).isEqualTo(fin.plusMonths(1));
        assertThat(pagos.findByMpPaymentId("pago-e")).isPresent();
        alertas(1);
    }

    @Test
    void planQueNoCorresponde_seRechaza() throws Exception {
        pro.setProfession("Psicólogo");
        usuarios.save(pro);
        assertThat(pedirCheckout(recetas.getId()).getStatus()).isEqualTo(422);
        MockHttpServletResponse inexistente = pedirCheckout(999999L);
        assertThat(inexistente.getStatus()).isEqualTo(400);
        assertThat(inexistente.getContentAsString()).contains("planId");
        basico.setIsActive(false);
        planes.save(basico);
        assertThat(pedirCheckout(basico.getId()).getStatus()).isEqualTo(400);
        assertThat(suscripciones.findByProfessionalId(pro.getId())).isEmpty();
    }

    @Test
    void renovarSuma_tambienElPagoManual() throws Exception {
        LocalDateTime fin = ahora.plusMonths(8);
        crearSub(SubscriptionStatus.ACTIVE, "pre-s", fin);
        cobrar("pre-s", "pago-s", "15000", "approved");
        assertThat(sub().getCurrentPeriodEnd()).isEqualTo(fin.plusMonths(1));
        assertThat(pagos.findByMpPaymentId("pago-s").orElseThrow().getPeriodStart()).isEqualTo(fin);

        // Con las fechas que manda el panel (desde hoy, por un mes) y sin fechas.
        LocalDateTime hoy = ahora.toLocalDate().atStartOfDay();
        assertThat(pagoManual("k-1", hoy, hoy.plusMonths(1).plusHours(23)).getStatus()).isEqualTo(200);
        assertThat(sub().getCurrentPeriodEnd()).isEqualTo(fin.plusMonths(1).plusMonths(1));
        assertThat(pagoManual("k-2", null, null).getStatus()).isEqualTo(200);
        assertThat(sub().getCurrentPeriodEnd()).isEqualTo(fin.plusMonths(1).plusMonths(1).plusMonths(1));
        assertThat(pagoManual("k-3", hoy, hoy.minusDays(1)).getStatus()).isEqualTo(400);
    }

    @Test
    void debitoPausado_conservaElAccesoYAlVencerSeSuspende() throws Exception {
        LocalDateTime fin = ahora.plusDays(2);
        crearSub(SubscriptionStatus.ACTIVE, "pre-z", fin);
        avisoPreapproval("pre-z", "paused");
        assertThat(sub().getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
        assertThat(sub().getCurrentPeriodEnd()).isEqualTo(fin);
        assertThat(servicio.isAccessAllowed(pro.getId())).isTrue();

        reconciliacion.runDailyReconciliation();
        assertThat(avisos()).as("no anuncia un débito que no va a ocurrir").isZero();

        jdbc.update("UPDATE subscriptions SET current_period_end = now() - interval '1 day'");
        reconciliacion.runDailyReconciliation();
        assertThat(sub().getStatus()).isEqualTo(SubscriptionStatus.PAST_DUE);
        assertThat(servicio.isAccessAllowed(pro.getId())).isFalse();
        jdbc.update("UPDATE subscriptions SET grace_until = now() - interval '1 day'");
        reconciliacion.runDailyReconciliation();
        assertThat(sub().getStatus()).isEqualTo(SubscriptionStatus.SUSPENDED);
    }

    @Test
    void renovacionImpaga_noAdelantaElVencimiento() throws Exception {
        LocalDateTime fin = ahora.minusDays(1);
        crearSub(SubscriptionStatus.ACTIVE, "pre-g", fin);
        cobrar("pre-g", "pago-g", "15000", "rejected");
        assertThat(sub().getStatus()).isEqualTo(SubscriptionStatus.PAST_DUE);
        assertThat(sub().getCurrentPeriodEnd()).isEqualTo(fin);
        assertThat(sub().getGraceUntil()).isEqualTo(fin.plusDays(7));
    }

    // ── Matrícula rechazada y cuenta eliminada ──

    @Test
    void matriculaRechazada_cortaDebitoYCheckouts_yAlAprobarseHayQueVolverASuscribirse() throws Exception {
        crearSub(SubscriptionStatus.ACTIVE, "pre-q", ahora.plusDays(10));
        String pendiente = checkout(recetas);
        doThrow(new java.io.IOException("caído")).doNothing().when(mercadoPago).cancelarSuscripcionPreapproval("pre-q");

        assertThat(pedir(post("/api/admin/users/" + pro.getId() + "/reject"), admin, "").getStatus()).isEqualTo(200);
        assertThat(sub().getStatus()).isEqualTo(SubscriptionStatus.REJECTED);
        verify(mercadoPago).cancelarSuscripcionPreapproval(pendiente);
        verify(mercadoPago, times(1)).cancelarSuscripcionPreapproval("pre-q");
        reconciliacion.runDailyReconciliation();
        reconciliacion.runDailyReconciliation();
        verify(mercadoPago, times(2)).cancelarSuscripcionPreapproval("pre-q");

        assertThat(pedirCheckout(basico.getId()).getStatus()).isEqualTo(422);
        cobrar("pre-q", "pago-q", "15000", "approved");
        cobrar(pendiente, "pago-q2", "25000", "approved");
        avisoPreapproval("pre-q", "cancelled");
        assertThat(sub().getStatus()).isEqualTo(SubscriptionStatus.REJECTED);
        assertThat(estadoPago("pago-q")).isEqualTo("UNAPPLIED");
        assertThat(estadoPago("pago-q2")).isEqualTo("UNAPPLIED");
        alertas(2);

        assertThat(pedir(post("/api/admin/users/" + pro.getId() + "/verify"), admin, "").getStatus()).isEqualTo(200);
        assertThat(sub().getStatus()).isEqualTo(SubscriptionStatus.VERIFIED);
        assertThat(servicio.isAccessAllowed(pro.getId())).isFalse();
        cobrar("pre-q", "pago-q3", "15000", "approved");
        assertThat(estadoPago("pago-q3")).isEqualTo("UNAPPLIED");
        cobrar(checkout(basico), "pago-q4", "15000", "approved");
        assertThat(servicio.isAccessAllowed(pro.getId())).isTrue();
    }

    @Test
    void cuentaEliminada_cortaLosDebitosYUnPagoTardioNoLaReactiva() throws Exception {
        crearSub(SubscriptionStatus.ACTIVE, "pre-baja", ahora.plusDays(10));
        String pendiente = checkout(recetas);
        cuentas.eliminarCuenta(pro.getEmail(), null);
        verify(mercadoPago).cancelarSuscripcionPreapproval("pre-baja");
        verify(mercadoPago).cancelarSuscripcionPreapproval(pendiente);
        assertThat(sub().getStatus()).isEqualTo(SubscriptionStatus.CANCELLED);

        cobrar("pre-baja", "pago-b", "15000", "approved");
        assertThat(estadoPago("pago-b")).isEqualTo("UNAPPLIED");
        assertThat(sub().getStatus()).isEqualTo(SubscriptionStatus.CANCELLED);
        alertas(1);
    }

    @Test
    void cancelacionDelAdmin_tambienCancelaLosCheckoutsPendientes() throws Exception {
        Subscription s = crearSub(SubscriptionStatus.ACTIVE, "pre-adm", ahora.plusDays(10));
        String pendiente = checkout(recetas);
        assertThat(pedir(patch("/api/admin/subscriptions/" + s.getId() + "/status"), admin, "{\"status\":\"CANCELLED\"}").getStatus()).isEqualTo(200);
        verify(mercadoPago).cancelarSuscripcionPreapproval("pre-adm");
        verify(mercadoPago).cancelarSuscripcionPreapproval(pendiente);
    }

    @Test
    void pagarDespuesDeCancelar_vuelveARenovarSoloConUnaSuscripcionNueva() throws Exception {
        LocalDateTime fin = ahora.plusDays(10);
        crearSub(SubscriptionStatus.ACTIVE, "pre-k", fin);
        pedir(post("/api/subscriptions/cancel"), pro, "");
        cobrar("pre-k", "pago-k1", "15000", "approved");
        assertThat(sub().getCancelAtPeriodEnd()).isTrue();
        assertThat(sub().getCurrentPeriodEnd()).isEqualTo(fin.plusMonths(1));
        cobrar(checkout(basico), "pago-k2", "15000", "approved");
        assertThat(sub().getCancelAtPeriodEnd()).isFalse();
        assertThat(sub().getCancelledAt()).isNull();
        assertThat(sub().getCurrentPeriodEnd()).isEqualTo(fin.plusMonths(1).plusMonths(1));
    }

    // ── Repetidos y simultáneos ──

    @Test
    void mismoAvisoDiezVecesALaVez_unPagoUnPeriodoUnMail() throws Exception {
        LocalDateTime fin = ahora.plusDays(3);
        crearSub(SubscriptionStatus.ACTIVE, "pre-p", fin);
        assertThat(aLaVez(10, () -> cobrar("pre-p", "pago-p", "15000", "approved"))).hasSize(10).containsOnly(200);
        assertThat(pagos.count()).isEqualTo(1);
        assertThat(sub().getCurrentPeriodEnd()).isEqualTo(fin.plusMonths(1));
        assertThat(avisos()).isEqualTo(1);
        verify(mails, times(1)).enviarConfirmacionPagoSuscripcion(any(), any(), any(), any(), any(), any(), any());
    }

    @Test
    void avisoDeCancelacionDiezVecesALaVez_unSoloMail() throws Exception {
        crearSub(SubscriptionStatus.ACTIVE, "pre-w", ahora.plusDays(3));
        assertThat(aLaVez(10, () -> avisoPreapproval("pre-w", "cancelled"))).containsOnly(200);
        assertThat(avisos()).isEqualTo(1);
        assertThat(sub().getStatus()).isEqualTo(SubscriptionStatus.ACTIVE);
        assertThat(sub().getCancelAtPeriodEnd()).isTrue();
    }

    @Test
    void pagosDistintosALaVez_sumanLosDos() throws Exception {
        LocalDateTime fin = ahora.plusDays(3);
        crearSub(SubscriptionStatus.ACTIVE, "pre-d", fin);
        AtomicInteger n = new AtomicInteger();
        aLaVez(2, () -> cobrar("pre-d", "pago-d" + n.incrementAndGet(), "15000", "approved"));
        assertThat(sub().getCurrentPeriodEnd()).isEqualTo(fin.plusMonths(1).plusMonths(1));
    }

    @Test
    void pagoManualSimultaneoConLaMismaClave_registraUnoSolo() throws Exception {
        assertThat(aLaVez(5, () -> pagoManual("k-par", null, null).getStatus())).containsOnly(200);
        assertThat(pagos.count()).isEqualTo(1);
        assertThat(suscripciones.count()).isEqualTo(1);
        assertThat(sub().getCurrentPeriodEnd()).isBefore(ahora.plusMonths(1).plusHours(1));
    }

    @Test
    void checkoutsSimultaneos_quedaUnoSoloCobrable() throws Exception {
        assertThat(aLaVez(4, () -> pedirCheckout(basico.getId()).getStatus())).containsOnly(200);
        assertThat(suscripciones.count()).isEqualTo(1);
        // Puede repetirse la cancelación de uno ya reemplazado; el que queda no se cancela nunca.
        List<String> cobrables = jdbc.queryForList("SELECT preapproval_id FROM subscription_checkouts WHERE NOT cancelar AND cancelado_en IS NULL", String.class);
        assertThat(cobrables).hasSize(1);
        verify(mercadoPago, never()).cancelarSuscripcionPreapproval(cobrables.get(0));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM subscription_checkouts WHERE cancelar AND cancelado_en IS NOT NULL", Long.class)).isEqualTo(3);
    }

    // ── Días de gracia de la migración al arrancar ──

    @Test
    void arranque_soloDaGraciaAQuienNoTieneNingunaSuscripcion() {
        Usuario eliminada = usuario("baja." + System.nanoTime() + "@mail.com", Rol.PSIQUIATRA, "psicologo");
        eliminada.setCuentaEliminada(true);
        usuarios.save(eliminada);
        Usuario existente = usuario("previa." + System.nanoTime() + "@mail.com", Rol.PSIQUIATRA, "psicologo");
        crearSub(SubscriptionStatus.VERIFIED, null, null);
        if (planes.findByCode("consultorio").isEmpty()) plan("consultorio", "15000", false);

        servicio.migrateExistingVerifiedProfessionalsOnStartup();
        assertThat(sub().getStatus()).isEqualTo(SubscriptionStatus.VERIFIED);
        assertThat(sub().getCurrentPeriodEnd()).isNull();
        assertThat(suscripciones.findByProfessionalId(eliminada.getId())).isEmpty();
        Subscription dada = suscripciones.findByProfessionalId(existente.getId()).orElseThrow();
        assertThat(dada.getCurrentPeriodEnd()).isAfter(ahora.plusDays(13));

        jdbc.update("UPDATE subscriptions SET status = 'CANCELLED' WHERE professional_id = ?", pro.getId());
        servicio.migrateExistingVerifiedProfessionalsOnStartup();
        assertThat(sub().getStatus()).isEqualTo(SubscriptionStatus.CANCELLED);
        assertThat(sub().getCurrentPeriodEnd()).isNull();
        assertThat(suscripciones.findByProfessionalId(existente.getId()).orElseThrow().getCurrentPeriodEnd())
                .isEqualTo(dada.getCurrentPeriodEnd());
    }
}
