package com.tranqui.pagos.suscripciones;

import com.tranqui.eventos.contratos.Contratos;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.tranqui.eventos.EventEnvelope;
import com.tranqui.eventos.EventObjectMapperFactory;
import com.tranqui.eventos.RabbitMQConstantes;
import com.tranqui.eventos.Topicos;
import com.tranqui.eventos.data.UsuarioEliminadoData;
import com.tranqui.eventos.data.UsuarioRegistradoData;
import com.tranqui.eventos.data.VerificacionResueltaData;
import com.tranqui.eventos.jwt.ServiceJwt;
import com.tranqui.pagos.datos.CuentasMp;
import com.tranqui.pagos.datos.EventosSuscripcion;
import com.tranqui.pagos.datos.PagosSuscripcion;
import com.tranqui.pagos.datos.Planes;
import com.tranqui.pagos.datos.Suscripciones;
import com.tranqui.pagos.datos.Suscriptores;
import com.tranqui.pagos.interno.CargaInicialSuscripciones;
import com.tranqui.pagos.interno.ClienteInterno;
import com.tranqui.pagos.mp.MercadoPagoAdminApi;
import com.tranqui.pagos.mp.Vinculacion;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.SignatureAlgorithm;
import io.jsonwebtoken.security.Keys;
import com.tranqui.pagos.seguridad.JwtTestHelper;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.core.MessageBuilder;
import org.springframework.amqp.rabbit.core.RabbitAdmin;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.containers.RabbitMQContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Date;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.BooleanSupplier;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Tests integrales de la Fase 8 (S2b): suscripciones, Mercado Pago y reconciliación
 * en el servicio de pagos sobre PostgreSQL y RabbitMQ reales.
 */
@Testcontainers
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.cloud.consul.enabled=false",
        "spring.cloud.consul.discovery.enabled=false",
        "management.server.port=0",
        "pagos.carga-inicial.habilitada=false",
        "pagos.suscripciones.habilitada=true",
        "mercadopago.enabled=true",
        "mercadopago.client-id=cliente",
        "mercadopago.client-secret=secreto-cliente",
        "mercadopago.webhook-secret=" + SuscripcionesS2bIntegracionTest.SECRETO_WEBHOOK,
        "mercadopago.admin.access-token=TEST-MP-ADMIN-TOKEN",
        "mercadopago.admin.public-key=TEST-MP-ADMIN-PUBLIC-KEY",
        "payment.simulation.enabled=true",
        "app.public-url=https://tranqui.test",
        "app.frontend-url=https://front.test",
        "jwt.secret=" + SuscripcionesS2bIntegracionTest.CLAVE_JWT,
        "tranqui.jwt.service-secret=" + SuscripcionesS2bIntegracionTest.CLAVE_SERVICIO,
        "security.encryption.key=clave-de-cifrado-de-test-de-32-bytes",
        "tranqui.gateway.url=http://localhost:1"
})
class SuscripcionesS2bIntegracionTest {

    static final String CLAVE_JWT = JwtTestHelper.CLAVE_JWT;
    static final String CLAVE_SERVICIO = "clave-servicio-test-de-32-bytes-ok";
    static final String SECRETO_WEBHOOK = "secreto-del-webhook";

    @DynamicPropertySource
    static void registrarJwt(DynamicPropertyRegistry registry) {
        JwtTestHelper.registrarPropiedades(registry);
    }

    @Container
    @ServiceConnection
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:15-alpine");

    @Container
    @ServiceConnection
    static final RabbitMQContainer RABBIT = new RabbitMQContainer("rabbitmq:3.13-management-alpine");

    @MockitoBean ClienteInterno interno;
    @MockitoSpyBean MercadoPagoAdminApi mpAdmin;

    @Autowired Planes planes;
    @Autowired Suscripciones suscripciones;
    @Autowired EventosSuscripcion eventosSuscripcion;
    @Autowired PagosSuscripcion pagosSuscripcion;
    @Autowired Suscriptores suscriptores;
    @Autowired CargaInicialSuscripciones cargaInicialSuscripciones;
    @Autowired SuscripcionService suscripcionService;
    @Autowired SubscriptionReconciliationScheduler reconciliationScheduler;
    @Autowired JdbcTemplate jdbc;
    @Autowired RabbitTemplate rabbit;
    @Autowired RabbitAdmin admin;
    @Autowired TestRestTemplate http;
    @Autowired CuentasMp cuentas;
    @Autowired Vinculacion vinculacion;

    private final ObjectMapper mapper = EventObjectMapperFactory.create();
    private ServiceJwt serviceJwt;

    @BeforeEach
    void setUp() throws Exception {
        serviceJwt = new ServiceJwt(CLAVE_SERVICIO);
        esperar(() -> {
            var info = admin.getQueueInfo(RabbitMQConstantes.colaEventos("pagos"));
            return info != null && info.getConsumerCount() > 0;
        });

        for (String tabla : List.of("subscription_events", "subscription_payments", "invoices", "invoice_sequences",
                "subscriptions", "subscription_checkouts", "plan_features", "plans", "features", "suscriptor", "reembolso", "pago", "cobro", "cuenta_mp",
                "participante", "outbox", "eventos_procesados", "versiones_aplicadas")) {
            jdbc.update("DELETE FROM " + tabla);
        }
        reset(interno);

        LocalDateTime ahora = LocalDateTime.now();
        // Sembrar planes de prueba
        planes.insertar(new Planes.Plan(1L, "consultorio", "Plan Consultorio", "Plan individual para psicólogos y terapeutas",
                new BigDecimal("15000.00"), null, null, "monthly", 1, null, false, true, ahora, null));
        planes.insertar(new Planes.Plan(2L, "clinico", "Plan Clínico", "Plan para psiquiatras con prescripción digital",
                new BigDecimal("25000.00"), null, null, "monthly", 1, null, true, true, ahora, null));
        planes.ajustarSecuencia();

        // Features
        planes.insertarFeature(new Planes.Feature("prescripcion_digital", "Prescripción digital", "Permite emitir recetas digitales"));
        planes.insertarPlanFeature(new Planes.PlanFeature(1L, 2L, "prescripcion_digital", 1));

        // Sembrar suscriptores de prueba
        suscriptores.guardar(new Suscriptores.Suscriptor(10L, "pro@mail.com", "Juan", "Perez", "PROFESIONAL",
                "Psicólogo", true, 1, "CUIT", "20112223334", "Juan Perez", 6,
                "Dirección 123", "20112223334", 20112223334L, "11222333", 11222333, ahora));
        suscriptores.guardar(new Suscriptores.Suscriptor(11L, "psiquiatra@mail.com", "Laura", "Gomez", "PSIQUIATRA",
                "Psiquiatra", true, 1, "CUIT", "27223334445", "Laura Gomez", 6,
                "Av. Santa Fe 1234", "27223334445", 27223334445L, "22333444", 22333444, ahora));
        suscriptores.guardar(new Suscriptores.Suscriptor(99L, "admin@mail.com", "Admin", "User", "ADMIN",
                null, true, 1, null, null, null, null, null, null, null, null, null, ahora));
        suscriptores.guardar(new Suscriptores.Suscriptor(5L, "paciente@mail.com", "Ana", "Paz", "PACIENTE",
                null, true, 1, null, null, null, null, null, null, null, null, null, ahora));
    }

    private static void esperar(BooleanSupplier condicion) throws InterruptedException {
        long limite = System.nanoTime() + Duration.ofSeconds(20).toNanos();
        while (!condicion.getAsBoolean()) {
            if (System.nanoTime() > limite) {
                throw new AssertionError("No se cumplió la condición a tiempo");
            }
            Thread.sleep(100);
        }
    }

    private static String token(String email, String rol) {
        return JwtTestHelper.tokenRs256(email, rol);
    }

    private ResponseEntity<String> pedir(HttpMethod metodo, String ruta, String token, Object body) {
        HttpHeaders headers = new HttpHeaders();
        if (token != null) {
            headers.add(HttpHeaders.COOKIE, "SESSION-TOKEN=" + token);
        }
        if (body != null) {
            headers.setContentType(MediaType.APPLICATION_JSON);
        }
        return http.exchange(ruta, metodo, new HttpEntity<>(body, headers), String.class);
    }

    private ResponseEntity<String> pedirInterno(HttpMethod metodo, String ruta, Object body) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(serviceJwt.emitirToken("gateway"));
        if (body != null) {
            headers.setContentType(MediaType.APPLICATION_JSON);
        }
        return http.exchange(ruta, metodo, new HttpEntity<>(body, headers), String.class);
    }

    private ResponseEntity<String> webhook(String cuerpo, String dataId, String type, boolean firmado) throws Exception {
        String ts = String.valueOf(System.currentTimeMillis() / 1000);
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(SECRETO_WEBHOOK.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        String firma = HexFormat.of().formatHex(mac.doFinal(("id:" + dataId.toLowerCase() + ";request-id:req-sub-1;ts:" + ts + ";")
                .getBytes(StandardCharsets.UTF_8)));
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.add("x-signature", "ts=" + ts + ",v1=" + (firmado ? firma : "0".repeat(64)));
        headers.add("x-request-id", "req-sub-1");
        return http.exchange("/api/payments/webhook?data.id=" + dataId + (type != null ? "&type=" + type : ""),
                HttpMethod.POST, new HttpEntity<>(cuerpo, headers), String.class);
    }

    private <T> void publicar(String topico, String aggregateId, T data) throws Exception {
        rabbit.send(RabbitMQConstantes.EXCHANGE_EVENTOS, topico, MessageBuilder
                .withBody(mapper.writeValueAsBytes(EventEnvelope.<T>builder().eventId(UUID.randomUUID())
                        .eventType(Topicos.extraerTipoEvento(topico)).producer("monolito").aggregateType("usuario")
                        .aggregateId(aggregateId).aggregateVersion(1).data(data).build()))
                .setContentType("application/json").build());
    }

    // ==========================================
    // 1. Catálogo de planes y seguridad de rutas
    // ==========================================

    @Test
    void planes_publico_devuelvePlanesActivosConFormatoEsperado() throws Exception {
        ResponseEntity<String> res = pedir(HttpMethod.GET, "/api/subscriptions/plans", null, null);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);

        JsonNode planesJson = mapper.readTree(res.getBody());
        assertThat(planesJson.isArray()).isTrue();
        assertThat(planesJson).hasSize(2);
        assertThat(planesJson.get(0).get("code").asText()).isEqualTo("consultorio");
        assertThat(planesJson.get(0).get("priceArs").asDouble()).isEqualTo(15000.00);
        assertThat(planesJson.get(0).has("features")).isTrue();
    }

    @Test
    void seguridad_rutasProtegidas_rolesYAutenticacion() {
        // Sin token
        assertThat(pedir(HttpMethod.GET, "/api/subscriptions/my-subscription", null, null).getStatusCode())
                .isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(pedir(HttpMethod.GET, "/api/admin/subscriptions/overview", null, null).getStatusCode())
                .isEqualTo(HttpStatus.UNAUTHORIZED);

        // Rol no autorizado (Paciente no puede ver admin)
        String tokenPaciente = token("paciente@mail.com", "PACIENTE");
        assertThat(pedir(HttpMethod.GET, "/api/admin/subscriptions/overview", tokenPaciente, null).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);

        // Profesional no puede acceder a admin
        String tokenPro = token("pro@mail.com", "PROFESIONAL");
        assertThat(pedir(HttpMethod.GET, "/api/admin/subscriptions/overview", tokenPro, null).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);
    }

    // ==========================================
    // 2. Mi suscripción, features y profesión
    // ==========================================

    @Test
    void miSuscripcion_devuelveDatosYFeaturesSegunProfesion() throws Exception {
        String tokenPro = token("pro@mail.com", "PROFESIONAL");
        // Inicialmente Juan (10L) no tiene suscripción aún: el endpoint devuelve null (200 OK sin body)
        ResponseEntity<String> resSinSub = pedir(HttpMethod.GET, "/api/subscriptions/my-subscription", tokenPro, null);
        assertThat(resSinSub.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(resSinSub.getBody()).isNull();

        LocalDateTime ahora = LocalDateTime.now();
        // Le creamos una suscripción activa
        suscripciones.insertarNuevo(new Suscripciones.Suscripcion(null, 1, 10L, 1L, "ACTIVE", 1,
                "MERCADOPAGO", "MP-PRE-1", new BigDecimal("15000.00"), "monthly",
                ahora.plusMonths(1), ahora.minusDays(5), ahora.plusDays(25), null,
                false, null, false, ahora, ahora));

        ResponseEntity<String> resConSub = pedir(HttpMethod.GET, "/api/subscriptions/my-subscription", tokenPro, null);
        assertThat(resConSub.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode json = mapper.readTree(resConSub.getBody());
        assertThat(json.get("status").asText()).isEqualTo("ACTIVE");
        assertThat(json.get("plan").get("code").asText()).isEqualTo("consultorio");

        // Laura (11L) es Psiquiatra con plan clínico: activeFeatures contiene rescetario/prescripcion_digital
        suscripciones.insertarNuevo(new Suscripciones.Suscripcion(null, 1, 11L, 2L, "ACTIVE", 1,
                "MERCADOPAGO", "MP-PRE-2", new BigDecimal("25000.00"), "monthly",
                ahora.plusMonths(1), ahora.minusDays(2), ahora.plusDays(28), null,
                false, null, false, ahora, ahora));

        String tokenPsiquiatra = token("psiquiatra@mail.com", "PSIQUIATRA");
        ResponseEntity<String> resPsiquiatra = pedir(HttpMethod.GET, "/api/subscriptions/my-subscription", tokenPsiquiatra, null);
        assertThat(resPsiquiatra.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode jsonPsi = mapper.readTree(resPsiquiatra.getBody());
        assertThat(jsonPsi.get("activeFeatures").toString()).contains("prescripcion_digital");
    }

    // ==========================================
    // 3. Checkout y cancelación
    // ==========================================

    @Test
    void checkout_creaSuscripcionYPreapprovalSimulado_cancelaAnterior() throws Exception {
        String tokenPro = token("psiquiatra@mail.com", "PSIQUIATRA");

        Dtos.CheckoutRequestDto body = new Dtos.CheckoutRequestDto(1L, "monthly");
        ResponseEntity<String> res = pedir(HttpMethod.POST, "/api/subscriptions/checkout", tokenPro, body);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);

        JsonNode json = mapper.readTree(res.getBody());
        assertThat(json.has("checkoutUrl")).isTrue();
        assertThat(json.get("checkoutUrl").asText()).isNotBlank();

        // El preapproval queda registrado con su plan; la suscripción lo toma recién cuando se acredita el pago.
        Suscripciones.Suscripcion sub = suscripciones.porProfesionalId(11L).orElseThrow();
        assertThat(sub.planId()).isEqualTo(1L);
        assertThat(sub.mpPreapprovalId()).isNull();
        String primerPreapproval = jdbc.queryForObject("SELECT preapproval_id FROM subscription_checkouts", String.class);

        // Segundo checkout con otro plan: registra el nuevo y cancela el anterior
        Dtos.CheckoutRequestDto body2 = new Dtos.CheckoutRequestDto(2L, "monthly");
        ResponseEntity<String> res2 = pedir(HttpMethod.POST, "/api/subscriptions/checkout", tokenPro, body2);
        assertThat(res2.getStatusCode()).isEqualTo(HttpStatus.OK);

        assertThat(suscripciones.porProfesionalId(11L).orElseThrow().planId()).isEqualTo(1L);
        assertThat(jdbc.queryForObject("SELECT plan_id FROM subscription_checkouts WHERE cancelado_en IS NULL", Long.class)).isEqualTo(2L);
        verify(mpAdmin).cancelarPreapproval(primerPreapproval);
    }

    @Test
    void cancel_cancelaPreapproval_mantieneAccesoSiPeriodoActivo() throws Exception {
        String tokenPro = token("pro@mail.com", "PROFESIONAL");

        LocalDateTime ahora = LocalDateTime.now();
        // Creamos suscripción activa con periodo vigente hasta dentro de 15 días
        suscripciones.insertarNuevo(new Suscripciones.Suscripcion(null, 1, 10L, 1L, "ACTIVE", 1,
                "MERCADOPAGO", "MP-PRE-ACTIVA", new BigDecimal("15000.00"), "monthly",
                ahora.plusDays(15), ahora.minusDays(15), ahora.plusDays(15), null,
                false, null, false, ahora, ahora));

        ResponseEntity<String> res = pedir(HttpMethod.POST, "/api/subscriptions/cancel", tokenPro, null);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode json = mapper.readTree(res.getBody());
        assertThat(json.get("status").asText()).isEqualTo("ACTIVE");
        assertThat(json.get("cancelAtPeriodEnd").asBoolean()).isTrue();

        Suscripciones.Suscripcion sub = suscripciones.porProfesionalId(10L).orElseThrow();
        assertThat(sub.status()).isEqualTo("ACTIVE");
        assertThat(sub.cancelAtPeriodEnd()).isTrue();

        // Aviso publicado en outbox (cancelación confirmada)
        Long count = jdbc.queryForObject("SELECT count(*) FROM outbox WHERE topic = 'suscripciones.aviso.programado.v1'", Long.class);
        assertThat(count).isGreaterThan(0);
    }

    // ==========================================
    // 4. Pago manual idempotente por clave (Admin)
    // ==========================================

    @Test
    void manualPayment_esIdempotentePorClave() throws Exception {
        // Un admin con su id en el token (no está en la copia de suscriptores): la auditoría queda a su nombre.
        String tokenAdmin = JwtTestHelper.tokenRs256("admin@mail.com", "ADMIN", 77L);

        LocalDateTime ahora = LocalDateTime.now();
        Dtos.ManualPaymentRequestDto dto = new Dtos.ManualPaymentRequestDto(
                10L, 1L, new BigDecimal("15000.00"), "MANUAL",
                ahora, ahora.plusMonths(1), "REC-001",
                "Pago manual en efectivo", false, "IDEMP-KEY-TEST-1"
        );

        // Primer intento: registra el pago y activa la suscripción
        ResponseEntity<String> res1 = pedir(HttpMethod.POST, "/api/admin/subscriptions/manual-payment", tokenAdmin, dto);
        assertThat(res1.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode p1 = mapper.readTree(res1.getBody());
        assertThat(jdbc.queryForObject("SELECT actor_id FROM subscription_events WHERE event_type = 'MANUAL_PAYMENT_ACTIVATED'",
                String.class)).isEqualTo("77");
        assertThat(p1.get("idempotencyKey").asText()).isEqualTo("IDEMP-KEY-TEST-1");
        assertThat(p1.get("status").asText()).isEqualTo("APPROVED");

        Suscripciones.Suscripcion sub1 = suscripciones.porProfesionalId(10L).orElseThrow();
        assertThat(sub1.status()).isEqualTo("ACTIVE");
        LocalDateTime end1 = sub1.currentPeriodEnd();

        // Segundo intento con la misma clave: devuelve el mismo pago sin duplicar ni mover fechas
        ResponseEntity<String> res2 = pedir(HttpMethod.POST, "/api/admin/subscriptions/manual-payment", tokenAdmin, dto);
        assertThat(res2.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode p2 = mapper.readTree(res2.getBody());
        assertThat(p2.get("id").asLong()).isEqualTo(p1.get("id").asLong());

        Suscripciones.Suscripcion sub2 = suscripciones.porProfesionalId(10L).orElseThrow();
        assertThat(sub2.currentPeriodEnd()).isEqualTo(end1);

        // Cantidad de pagos en base debe ser exactamente 1
        assertThat(pagosSuscripcion.cantidad()).isEqualTo(1);
    }

    // ==========================================
    // 5. Rutas Admin: Overview, List, Plans, Events, Status, Reconciliation
    // ==========================================

    @Test
    void admin_rutasCompletas() throws Exception {
        String tokenAdmin = token("admin@mail.com", "ADMIN");

        // 1. Overview
        ResponseEntity<String> resOverview = pedir(HttpMethod.GET, "/api/admin/subscriptions/overview", tokenAdmin, null);
        assertThat(resOverview.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode overviewJson = mapper.readTree(resOverview.getBody());
        assertThat(overviewJson.has("mrr")).isTrue();
        assertThat(overviewJson.has("totalFacturado12Meses")).isTrue();
        assertThat(overviewJson.has("topeCategoriaA")).isTrue();

        // 2. List
        ResponseEntity<String> resList = pedir(HttpMethod.GET, "/api/admin/subscriptions/list", tokenAdmin, null);
        assertThat(resList.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode listJson = mapper.readTree(resList.getBody());
        assertThat(listJson.isArray()).isTrue();

        // 3. Plans GET & PUT
        ResponseEntity<String> resPlans = pedir(HttpMethod.GET, "/api/admin/subscriptions/plans", tokenAdmin, null);
        assertThat(resPlans.getStatusCode()).isEqualTo(HttpStatus.OK);

        Map<String, Object> updateBody = Map.of(
                "name", "Consultorio Plus",
                "priceArs", 18000.00
        );
        ResponseEntity<String> resPutPlan = pedir(HttpMethod.PUT, "/api/admin/subscriptions/plans/1", tokenAdmin, updateBody);
        assertThat(resPutPlan.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(planes.porId(1L).orElseThrow().name()).isEqualTo("Consultorio Plus");

        LocalDateTime ahora = LocalDateTime.now();
        // 4. Events y Status Patch
        Long subId = suscripciones.insertarNuevo(new Suscripciones.Suscripcion(null, 1, 10L, 1L, "ACTIVE", 1,
                "MERCADOPAGO", "MP-PRE-ADMIN", new BigDecimal("15000.00"), "monthly",
                ahora.plusMonths(1), ahora.minusDays(5), ahora.plusDays(25), null,
                false, null, false, ahora, ahora));

        ResponseEntity<String> resPatch = pedir(HttpMethod.PATCH, "/api/admin/subscriptions/" + subId + "/status",
                tokenAdmin, Map.of("status", "PAST_DUE", "reason", "Falta de pago de prueba"));
        assertThat(resPatch.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(suscripciones.porId(subId).orElseThrow().status()).isEqualTo("PAST_DUE");

        JsonNode listaConDatos = mapper.readTree(pedir(HttpMethod.GET, "/api/admin/subscriptions/list", tokenAdmin, null).getBody());
        JsonNode fila = null;
        for (JsonNode n : listaConDatos) if (n.get("id").asLong() == subId) fila = n;
        assertThat(fila).isNotNull();
        assertThat(fila.get("plan").get("id").asLong()).isEqualTo(1L);

        assertThat(pedir(HttpMethod.PATCH, "/api/admin/subscriptions/" + subId + "/status", tokenAdmin, Map.of("reason", "x"))
                .getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(pedir(HttpMethod.PATCH, "/api/admin/subscriptions/" + subId + "/status", tokenAdmin, Map.of("status", "INVENTADO"))
                .getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(pedir(HttpMethod.PATCH, "/api/admin/subscriptions/999999/status", tokenAdmin, Map.of("status", "ACTIVE"))
                .getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(pedir(HttpMethod.PATCH, "/api/admin/subscriptions/" + subId + "/status", tokenAdmin, Map.of("status", "suspended"))
                .getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(pedir(HttpMethod.PATCH, "/api/admin/subscriptions/" + subId + "/status", tokenAdmin, Map.of("status", "CANCELLED"))
                .getStatusCode()).isEqualTo(HttpStatus.OK);
        Suscripciones.Suscripcion cancelada = suscripciones.porId(subId).orElseThrow();
        assertThat(cancelada.status()).isEqualTo("CANCELLED");
        assertThat(cancelada.cancelAtPeriodEnd()).isTrue();

        ResponseEntity<String> resEvents = pedir(HttpMethod.GET, "/api/admin/subscriptions/" + subId + "/events", tokenAdmin, null);
        assertThat(resEvents.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode eventsJson = mapper.readTree(resEvents.getBody());
        assertThat(eventsJson).hasSizeGreaterThanOrEqualTo(1);

        ResponseEntity<String> resAllEvents = pedir(HttpMethod.GET, "/api/admin/subscriptions/events", tokenAdmin, null);
        assertThat(resAllEvents.getStatusCode()).isEqualTo(HttpStatus.OK);

        // 5. Reconciliation run
        ResponseEntity<String> resReconciliation = pedir(HttpMethod.POST, "/api/admin/subscriptions/reconciliation/run", tokenAdmin, null);
        assertThat(resReconciliation.getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    // ==========================================
    // 6. Endpoint Interno: /internal/suscripciones/estado
    // ==========================================

    @Test
    void internal_estadoSuscripcion_requiereServiceJwtYDevuelveEstadoExacto() throws Exception {
        // Sin token de servicio -> 401
        assertThat(http.getForEntity("/internal/suscripciones/estado?professionalId=10", String.class).getStatusCode())
                .isEqualTo(HttpStatus.UNAUTHORIZED);

        LocalDateTime ahora = LocalDateTime.now();
        // Creamos suscripción verificada
        suscripciones.insertarNuevo(new Suscripciones.Suscripcion(null, 1, 10L, 1L, "ACTIVE", 1,
                "MERCADOPAGO", "MP-PRE-INT", new BigDecimal("15000.00"), "monthly",
                ahora.plusMonths(1), ahora.minusDays(5), ahora.plusDays(25), null,
                false, null, false, ahora, ahora));

        ResponseEntity<String> res = pedirInterno(HttpMethod.GET, "/internal/suscripciones/estado?professionalId=10", null);
        Contratos.mismaForma("internas/suscripciones/estado.json", res.getBody());
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);

        JsonNode json = mapper.readTree(res.getBody());
        assertThat(json.isArray()).isTrue();
        assertThat(json).isNotEmpty();
        JsonNode primero = json.get(0);
        assertThat(primero.get("professionalId").asLong()).isEqualTo(10L);
        assertThat(primero.get("estado").asText()).isEqualTo("ACTIVE");
        assertThat(primero.get("planCode").asText()).isEqualTo("consultorio");
        assertThat(primero.get("acceso").asBoolean()).isTrue();
        assertThat(primero.get("puedeRecetar").asBoolean()).isFalse(); // Psicólogo
        assertThat(primero.get("version").asLong()).isEqualTo(2L); // aggregateVersion() = 1 + 1 = 2
    }

    @Test
    void cambioEstado_versionOutboxYVersionRutaInternaSonIguales() throws Exception {
        LocalDateTime ahora = LocalDateTime.now();
        Long profesionalId = 20L;
        String tokenAdmin = token("admin@mail.com", "ADMIN");

        Long subId = suscripciones.insertarNuevo(new Suscripciones.Suscripcion(null, 1, profesionalId, 1L, "ACTIVE", 1,
                "MERCADOPAGO", "MP-PRE-VER", new BigDecimal("15000.00"), "monthly",
                ahora.plusMonths(1), ahora.minusDays(5), ahora.plusDays(25), null,
                false, null, false, ahora, ahora));

        // Disparamos un cambio de estado de ACTIVE a PAST_DUE
        ResponseEntity<String> resPatch = pedir(HttpMethod.PATCH, "/api/admin/subscriptions/" + subId + "/status",
                tokenAdmin, Map.of("status", "PAST_DUE", "reason", "Falta de pago de prueba"));
        assertThat(resPatch.getStatusCode()).isEqualTo(HttpStatus.OK);

        // Esperamos que se publique el evento de cambio de estado en el outbox
        esperar(() -> jdbc.queryForObject(
                "SELECT count(*) FROM outbox WHERE topic = 'suscripciones.suscripcion.cambio-estado.v2'", Long.class) > 0);

        String payloadOutbox = jdbc.queryForObject(
                "SELECT payload::text FROM outbox WHERE topic = 'suscripciones.suscripcion.cambio-estado.v2' ORDER BY id DESC LIMIT 1",
                String.class);
        JsonNode eventoOutbox = mapper.readTree(payloadOutbox);
        long versionOutbox = eventoOutbox.get("aggregateVersion").asLong();

        // Consultamos la ruta interna para ese profesional
        ResponseEntity<String> resInterno = pedirInterno(HttpMethod.GET, "/internal/suscripciones/estado", null);
        Contratos.mismaForma("internas/suscripciones/estado.json", resInterno.getBody());
        assertThat(resInterno.getStatusCode()).isEqualTo(HttpStatus.OK);

        JsonNode items = mapper.readTree(resInterno.getBody());
        JsonNode estadoProfesional = null;
        for (JsonNode item : items) {
            if (item.get("professionalId").asLong() == profesionalId) {
                estadoProfesional = item;
                break;
            }
        }
        assertThat(estadoProfesional).isNotNull();
        long versionRutaInterna = estadoProfesional.get("version").asLong();

        // Tras el cambio de estado, la versión en outbox y la de la ruta interna son exactamente iguales
        assertThat(versionRutaInterna).isEqualTo(versionOutbox);
    }

    @Test
    void rutaInterna_acceso_casosYValidacion() throws Exception {
        // 1. 401 sin JWT de servicio
        ResponseEntity<String> resSinJwt = http.getForEntity("/internal/suscripciones/acceso?email=psiquiatra@mail.com", String.class);
        assertThat(resSinJwt.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);

        // 2. Mail inválido o vacío -> 400
        assertThat(pedirInterno(HttpMethod.GET, "/internal/suscripciones/acceso", null).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(pedirInterno(HttpMethod.GET, "/internal/suscripciones/acceso?email=", null).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(pedirInterno(HttpMethod.GET, "/internal/suscripciones/acceso?email=invalido", null).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(pedirInterno(HttpMethod.GET, "/internal/suscripciones/acceso?email=sin@dominio", null).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);

        // 3. Mail desconocido -> permitido = true
        ResponseEntity<String> resDesconocido = pedirInterno(HttpMethod.GET, "/internal/suscripciones/acceso?email=nadie@mail.com", null);
        assertThat(resDesconocido.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode jsonDesconocido = mapper.readTree(resDesconocido.getBody());
        assertThat(jsonDesconocido.get("permitido").asBoolean()).isTrue();

        // 4. Profesional sin suscripción -> permitido = false (como SubscriptionAccessFilter de main)
        ResponseEntity<String> resSinSub = pedirInterno(HttpMethod.GET, "/internal/suscripciones/acceso?email=psiquiatra@mail.com", null);
        assertThat(resSinSub.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(mapper.readTree(resSinSub.getBody()).get("permitido").asBoolean()).isFalse();

        // 5. Suscripción ACTIVE vigente -> permitido = true
        LocalDateTime ahora = LocalDateTime.now();
        Long subId = suscripciones.insertarNuevo(new Suscripciones.Suscripcion(null, 1, 11L, 2L, "ACTIVE", 1,
                "MERCADOPAGO", "PRE-11", new BigDecimal("25000.00"), "monthly",
                ahora.plusMonths(1), ahora.minusDays(5), ahora.plusDays(25), ahora.plusDays(32),
                false, null, false, ahora, ahora));

        ResponseEntity<String> resActive = pedirInterno(HttpMethod.GET, "/internal/suscripciones/acceso?email=psiquiatra@mail.com", null);
        Contratos.mismaForma("internas/suscripciones/acceso.json", resActive.getBody());
        assertThat(resActive.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(mapper.readTree(resActive.getBody()).get("permitido").asBoolean()).isTrue();

        // 6. CANCELLED vigente -> permitido = true
        Suscripciones.Suscripcion subActual = suscripciones.porId(subId).orElseThrow();
        suscripciones.actualizar(new Suscripciones.Suscripcion(subId, subActual.version(), 11L, 2L, "CANCELLED", 1,
                "MERCADOPAGO", "PRE-11", new BigDecimal("25000.00"), "monthly",
                ahora.plusMonths(1), ahora.minusDays(5), ahora.plusDays(10), ahora.plusDays(17),
                true, ahora, false, ahora, ahora));

        ResponseEntity<String> resCancelledVigente = pedirInterno(HttpMethod.GET, "/internal/suscripciones/acceso?email=psiquiatra@mail.com", null);
        assertThat(resCancelledVigente.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(mapper.readTree(resCancelledVigente.getBody()).get("permitido").asBoolean()).isTrue();

        // 7. CANCELLED vencida -> permitido = false
        subActual = suscripciones.porId(subId).orElseThrow();
        suscripciones.actualizar(new Suscripciones.Suscripcion(subId, subActual.version(), 11L, 2L, "CANCELLED", 1,
                "MERCADOPAGO", "PRE-11", new BigDecimal("25000.00"), "monthly",
                ahora.minusDays(1), ahora.minusDays(30), ahora.minusDays(1), ahora.plusDays(6),
                true, ahora.minusDays(5), false, ahora, ahora));

        ResponseEntity<String> resCancelledVencida = pedirInterno(HttpMethod.GET, "/internal/suscripciones/acceso?email=psiquiatra@mail.com", null);
        assertThat(resCancelledVencida.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(mapper.readTree(resCancelledVencida.getBody()).get("permitido").asBoolean()).isFalse();

        // 8. ACTIVE vencida, aunque esté dentro de la gracia -> permitido = false (como main)
        subActual = suscripciones.porId(subId).orElseThrow();
        suscripciones.actualizar(new Suscripciones.Suscripcion(subId, subActual.version(), 11L, 2L, "ACTIVE", 1,
                "MERCADOPAGO", "PRE-11", new BigDecimal("25000.00"), "monthly",
                ahora.minusDays(1), ahora.minusDays(30), ahora.minusDays(1), ahora.plusDays(6),
                false, null, false, ahora, ahora));

        ResponseEntity<String> resActiveGracia = pedirInterno(HttpMethod.GET, "/internal/suscripciones/acceso?email=psiquiatra@mail.com", null);
        assertThat(resActiveGracia.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(mapper.readTree(resActiveGracia.getBody()).get("permitido").asBoolean()).isFalse();
    }

    @Test
    void rutaInterna_cuentasMp_casosYValidacion() throws Exception {
        // 1. 401 sin JWT de servicio
        ResponseEntity<String> resSinJwt = http.getForEntity("/internal/pagos/cuentas-mp", String.class);
        assertThat(resSinJwt.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);

        // 2. Parámetros inválidos -> 400
        assertThat(pedirInterno(HttpMethod.GET, "/internal/pagos/cuentas-mp?pagina=-1", null).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(pedirInterno(HttpMethod.GET, "/internal/pagos/cuentas-mp?tamanio=0", null).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(pedirInterno(HttpMethod.GET, "/internal/pagos/cuentas-mp?tamanio=1001", null).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);

        // 3. Vincular cuenta profesional 10 -> outbox publica evento con versión
        vinculacion.simularConexion(10L);
        esperar(() -> jdbc.queryForObject("SELECT count(*) FROM outbox WHERE topic = 'pagos.cuenta-mp.vinculada.v1'", Long.class) > 0);

        String payloadVinculada = jdbc.queryForObject(
                "SELECT payload::text FROM outbox WHERE topic = 'pagos.cuenta-mp.vinculada.v1' ORDER BY id DESC LIMIT 1",
                String.class);
        long versionEventoVinculada = mapper.readTree(payloadVinculada).get("aggregateVersion").asLong();

        // 4. Vincular y luego desvincular profesional 11 -> outbox publica desvinculada.v1
        vinculacion.simularConexion(11L);
        vinculacion.desvincular(11L);
        esperar(() -> jdbc.queryForObject("SELECT count(*) FROM outbox WHERE topic = 'pagos.cuenta-mp.desvinculada.v1'", Long.class) > 0);

        String payloadDesvinculada = jdbc.queryForObject(
                "SELECT payload::text FROM outbox WHERE topic = 'pagos.cuenta-mp.desvinculada.v1' ORDER BY id DESC LIMIT 1",
                String.class);
        long versionEventoDesvinculada = mapper.readTree(payloadDesvinculada).get("aggregateVersion").asLong();

        // 5. Consultar ruta interna: lista plana ordenada por profesionalId, con vinculada y version
        ResponseEntity<String> res = pedirInterno(HttpMethod.GET, "/internal/pagos/cuentas-mp?pagina=0&tamanio=10", null);
        Contratos.mismaForma("internas/pagos/cuentas-mp.json", res.getBody());
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);

        JsonNode items = mapper.readTree(res.getBody());
        assertThat(items.isArray()).isTrue();
        assertThat(items.size()).isEqualTo(2);

        JsonNode c1 = items.get(0);
        assertThat(c1.get("profesionalId").asLong()).isEqualTo(10L);
        assertThat(c1.get("vinculada").asBoolean()).isTrue();
        assertThat(c1.get("version").asLong()).isEqualTo(versionEventoVinculada);

        JsonNode c2 = items.get(1);
        assertThat(c2.get("profesionalId").asLong()).isEqualTo(11L);
        assertThat(c2.get("vinculada").asBoolean()).isFalse();
        assertThat(c2.get("version").asLong()).isEqualTo(versionEventoDesvinculada);

        // 6. Paginado
        ResponseEntity<String> p0 = pedirInterno(HttpMethod.GET, "/internal/pagos/cuentas-mp?pagina=0&tamanio=1", null);
        assertThat(p0.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode itemsP0 = mapper.readTree(p0.getBody());
        assertThat(itemsP0.size()).isEqualTo(1);
        assertThat(itemsP0.get(0).get("profesionalId").asLong()).isEqualTo(10L);

        ResponseEntity<String> p1 = pedirInterno(HttpMethod.GET, "/internal/pagos/cuentas-mp?pagina=1&tamanio=1", null);
        assertThat(p1.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode itemsP1 = mapper.readTree(p1.getBody());
        assertThat(itemsP1.size()).isEqualTo(1);
        assertThat(itemsP1.get(0).get("profesionalId").asLong()).isEqualTo(11L);

        ResponseEntity<String> p2 = pedirInterno(HttpMethod.GET, "/internal/pagos/cuentas-mp?pagina=2&tamanio=1", null);
        assertThat(p2.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode itemsP2 = mapper.readTree(p2.getBody());
        assertThat(itemsP2.size()).isEqualTo(0);
    }

    // ==========================================
    // 7. Eventos RabbitMQ: Alta y Verificación
    // ==========================================

    @Test
    void eventos_altaUsuario_creaSuscripcionPendingVerification() throws Exception {
        LocalDateTime ahora = LocalDateTime.now();
        // Alta de nuevo usuario psicólogo (id 70): se registra con rol PSIQUIATRA y el plan sale de la profesión.
        suscriptores.guardar(new Suscriptores.Suscriptor(70L, "nuevo.psico@mail.com", "Mariana", "Lopez",
                "PSIQUIATRA", "Psicólogo", true, 1, null, null, null, null, null, null, null, null, null, ahora));

        publicar(Topicos.IDENTIDAD_USUARIO_REGISTRADO_V1, "70",
                new UsuarioRegistradoData(70L, "nuevo.psico@mail.com", "Mariana", "Lopez", "PSIQUIATRA"));

        esperar(() -> suscripciones.porProfesionalId(70L).isPresent());
        Suscripciones.Suscripcion sub = suscripciones.porProfesionalId(70L).orElseThrow();
        assertThat(sub.status()).isEqualTo("PENDING_VERIFICATION");
        assertThat(sub.planId()).isEqualTo(1L); // consultorio

        // Alta de nuevo usuario psiquiatra (id 71)
        suscriptores.guardar(new Suscriptores.Suscriptor(71L, "nuevo.psiq@mail.com", "Roberto", "Diaz",
                "PSIQUIATRA", "Psiquiatra", true, 1, null, null, null, null, null, null, null, null, null, ahora));

        publicar(Topicos.IDENTIDAD_USUARIO_REGISTRADO_V1, "71",
                new UsuarioRegistradoData(71L, "nuevo.psiq@mail.com", "Roberto", "Diaz", "PSIQUIATRA"));

        esperar(() -> suscripciones.porProfesionalId(71L).isPresent());
        Suscripciones.Suscripcion subPsiq = suscripciones.porProfesionalId(71L).orElseThrow();
        assertThat(subPsiq.status()).isEqualTo("PENDING_VERIFICATION");
        assertThat(subPsiq.planId()).isEqualTo(2L); // clinico
    }

    @Test
    void eventos_verificacionResuelta_pasaAVerified_y_publicaCambioEstado() throws Exception {
        LocalDateTime ahora = LocalDateTime.now();
        // Creamos suscripción PENDING_VERIFICATION
        suscripciones.insertarNuevo(new Suscripciones.Suscripcion(null, 1, 10L, 1L, "PENDING_VERIFICATION", 1,
                "MANUAL_TRANSFER", null, new BigDecimal("15000.00"), "monthly",
                null, null, null, null, false, null, false, ahora, ahora));

        publicar(Topicos.IDENTIDAD_PROFESIONAL_VERIFICACION_RESUELTA_V1, "10",
                new VerificacionResueltaData(10L, "VERIFICADO"));

        esperar(() -> "VERIFIED".equals(suscripciones.porProfesionalId(10L).map(Suscripciones.Suscripcion::status).orElse(null)));
        Suscripciones.Suscripcion sub = suscripciones.porProfesionalId(10L).orElseThrow();
        assertThat(sub.status()).isEqualTo("VERIFIED");

        // Publicó evento suscripciones.suscripcion.cambio-estado.v2
        esperar(() -> jdbc.queryForObject("SELECT count(*) FROM outbox WHERE topic = 'suscripciones.suscripcion.cambio-estado.v2'", Long.class) > 0);
    }

    @Test
    void eventos_llegadaInvertida_verificacionAntesQueAlta() throws Exception {
        // Caso: llega verificacion-resuelta para profesional 80 que todavía no tiene suscripción
        ClienteInterno.SuscriptorMonolito datosMonolito = new ClienteInterno.SuscriptorMonolito(
                80L, "invertido@mail.com", "Carlos", "Perez", "PROFESIONAL", "Psicólogo",
                true, 1, "CUIT", "20111111112", "Carlos Perez", 6,
                "Av. Belgrano 100", "20111111112", 20111111112L, "11111111", 11111111);
        when(interno.suscriptor(80L)).thenReturn(datosMonolito);

        publicar(Topicos.IDENTIDAD_PROFESIONAL_VERIFICACION_RESUELTA_V1, "80",
                new VerificacionResueltaData(80L, "VERIFICADO"));

        esperar(() -> suscripciones.porProfesionalId(80L).isPresent());
        Suscripciones.Suscripcion sub = suscripciones.porProfesionalId(80L).orElseThrow();
        assertThat(sub.status()).isEqualTo("VERIFIED");
    }

    // ==========================================
    // 8. Webhook Mercado Pago
    // ==========================================

    @Test
    void webhook_preapproval_procesamientoLocal() throws Exception {
        LocalDateTime ahora = LocalDateTime.now();
        // Creamos suscripción con mp_preapproval_id = "preapp-wh-1"
        suscripciones.insertarNuevo(new Suscripciones.Suscripcion(null, 1, 10L, 1L, "VERIFIED", 1,
                "MERCADOPAGO", "preapp-wh-1", new BigDecimal("15000.00"), "monthly",
                null, null, null, null, false, null, false, ahora, ahora));

        // Webhook tipo preapproval
        String cuerpo = "{\"action\":\"updated\",\"type\":\"subscription_preapproval\",\"data\":{\"id\":\"preapp-wh-1\"}}";
        ResponseEntity<String> res = webhook(cuerpo, "preapp-wh-1", "subscription_preapproval", true);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    // ==========================================
    // 9. Cobros de suscripción: estados, períodos, montos y cambio de plan
    // ==========================================

    private static final LocalDateTime AHORA = LocalDateTime.now().truncatedTo(java.time.temporal.ChronoUnit.SECONDS);

    private Long crearSub(Long profesional, String status, String preapproval, LocalDateTime fin) {
        return suscripciones.insertarNuevo(new Suscripciones.Suscripcion(null, 1, profesional, 1L, status, 1,
                preapproval != null ? "MERCADOPAGO" : "MANUAL_TRANSFER", preapproval, new BigDecimal("15000.00"), "monthly",
                fin, fin != null ? fin.minusMonths(1) : null, fin, fin != null ? fin.plusDays(7) : null,
                false, null, false, AHORA, AHORA));
    }

    private Suscripciones.Suscripcion subDe(Long profesional) {
        return suscripciones.porProfesionalId(profesional).orElseThrow();
    }

    private String checkout(String token, Long planId) {
        ResponseEntity<String> res = pedir(HttpMethod.POST, "/api/subscriptions/checkout", token, new Dtos.CheckoutRequestDto(planId, "monthly"));
        assertThat(res.getStatusCode()).as(res.getBody()).isEqualTo(HttpStatus.OK);
        return jdbc.queryForObject("SELECT preapproval_id FROM subscription_checkouts ORDER BY created_at DESC LIMIT 1", String.class);
    }

    private HttpStatus cobrar(String preapproval, String pagoId, String monto, String estado) throws Exception {
        String cuerpo = "{\"type\":\"subscription_authorized_payment\",\"data\":{\"id\":\"" + pagoId + "\"},\"preapproval_id\":\""
                + preapproval + "\",\"transaction_amount\":\"" + monto + "\",\"status\":\"" + estado + "\"}";
        return HttpStatus.valueOf(webhook(cuerpo, pagoId, "subscription_authorized_payment", true).getStatusCode().value());
    }

    private String estadoPago(String mpId) {
        return pagosSuscripcion.porMpPaymentId(mpId).orElseThrow().status();
    }

    private long alertas() {
        return jdbc.queryForObject("SELECT count(*) FROM outbox WHERE topic = 'pagos.alerta.admin.v1'", Long.class);
    }

    private static <T> List<T> aLaVez(int n, java.util.function.IntFunction<java.util.concurrent.Callable<T>> tarea) throws Exception {
        var pool = java.util.concurrent.Executors.newFixedThreadPool(n);
        var largada = new java.util.concurrent.CountDownLatch(1);
        try {
            List<java.util.concurrent.Future<T>> futuros = java.util.stream.IntStream.range(0, n).mapToObj(i -> pool.submit(() -> {
                largada.await();
                return tarea.apply(i).call();
            })).toList();
            largada.countDown();
            List<T> resultados = new java.util.ArrayList<>();
            for (var f : futuros) resultados.add(f.get());
            return resultados;
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void pago_pendienteORechazadoYLuegoAprobado_activaUnaSolaVez() throws Exception {
        crearSub(10L, "VERIFIED", "pre-1", null);
        for (String intermedio : List.of("pending", "in_process", "authorized")) {
            assertThat(cobrar("pre-1", "pago-1", "15000", intermedio)).isEqualTo(HttpStatus.OK);
            assertThat(estadoPago("pago-1")).isEqualTo("PENDING");
            assertThat(subDe(10L).status()).isEqualTo("VERIFIED");
        }
        cobrar("pre-1", "pago-1", "15000", "rejected");
        assertThat(estadoPago("pago-1")).isEqualTo("REJECTED");
        assertThat(subDe(10L).status()).isEqualTo("VERIFIED");
        assertThat(subDe(10L).currentPeriodEnd()).isNull();

        cobrar("pre-1", "pago-1", "15000", "approved");
        assertThat(estadoPago("pago-1")).isEqualTo("APPROVED");
        LocalDateTime fin = subDe(10L).currentPeriodEnd();
        assertThat(subDe(10L).status()).isEqualTo("ACTIVE");
        assertThat(fin).isBetween(AHORA.plusMonths(1).minusMinutes(5), AHORA.plusMonths(1).plusMinutes(5));

        cobrar("pre-1", "pago-1", "15000", "approved");
        cobrar("pre-1", "pago-1", "15000", "pending");
        cobrar("pre-1", "pago-1", "15000", "rejected");
        assertThat(estadoPago("pago-1")).isEqualTo("APPROVED");
        assertThat(subDe(10L).currentPeriodEnd()).isEqualTo(fin);
        assertThat(pagosSuscripcion.cantidad()).isEqualTo(1);
    }

    @Test
    void pago_rechazadoYCancelar_noDaAcceso() throws Exception {
        crearSub(11L, "VERIFIED", null, null);
        String token = token("psiquiatra@mail.com", "PSIQUIATRA");
        String pre = checkout(token, 1L);
        cobrar(pre, "pago-r", "15000", "rejected");
        pedir(HttpMethod.POST, "/api/subscriptions/cancel", token, null);
        assertThat(subDe(11L).status()).isEqualTo("CANCELLED");
        assertThat(subDe(11L).currentPeriodEnd()).isNull();
        assertThat(suscripcionService.isAccessAllowed(11L)).isFalse();
    }

    /** Las tres formas de cancelar: el profesional, un aviso de Mercado Pago y el admin. */
    private List<java.util.concurrent.Callable<?>> formasDeCancelar(Long id, String preapproval) {
        return List.of(
                () -> pedir(HttpMethod.POST, "/api/subscriptions/cancel", token("psiquiatra@mail.com", "PSIQUIATRA"), null),
                () -> { avisarPreapproval(preapproval, "cancelled"); return null; },
                () -> pedir(HttpMethod.PATCH, "/api/admin/subscriptions/" + id + "/status", token("admin@mail.com", "ADMIN"), Map.of("status", "CANCELLED")));
    }

    @Test
    void cancelar_conVencimientoImpago_terminaElPeriodo() throws Exception {
        Long id = crearSub(11L, "PAST_DUE", "pre-imp", AHORA.plusDays(20));
        for (var cancelar : formasDeCancelar(id, "pre-imp")) {
            jdbc.update("UPDATE subscriptions SET status = 'PAST_DUE', cancel_at_period_end = false, current_period_end = ? WHERE id = ?", AHORA.plusDays(20), id);
            cancelar.call();
            assertThat(subDe(11L).status()).isEqualTo("CANCELLED");
            assertThat(subDe(11L).currentPeriodEnd()).isBeforeOrEqualTo(LocalDateTime.now());
            assertThat(suscripcionService.isAccessAllowed(11L)).isFalse();
        }
    }

    @Test
    void cancelar_conElPeriodoPago_conservaElAccesoHastaElFin() throws Exception {
        Long id = crearSub(11L, "VERIFIED", "pre-ok", null);
        cobrar("pre-ok", "pago-ok", "15000", "approved");
        LocalDateTime fin = subDe(11L).currentPeriodEnd();
        // En PAST_DUE lo que vale es el pago registrado.
        for (String estado : List.of("ACTIVE", "PAST_DUE")) {
            for (var cancelar : formasDeCancelar(id, "pre-ok")) {
                jdbc.update("UPDATE subscriptions SET status = ?, cancel_at_period_end = false WHERE id = ?", estado, id);
                cancelar.call();
                assertThat(subDe(11L).cancelAtPeriodEnd()).isTrue();
                assertThat(subDe(11L).currentPeriodEnd()).isEqualTo(fin);
                assertThat(suscripcionService.isAccessAllowed(11L)).isTrue();
            }
        }
    }

    @Test
    void cancelar_soloMandaElMailDeAccesoSiHuboUnPeriodoPago() throws Exception {
        Long id = crearSub(11L, "VERIFIED", "pre-mail", null);
        String cambios = "SELECT count(*) FROM outbox WHERE topic = 'suscripciones.suscripcion.cambio-estado.v2'";
        // Sin período, y con un vencimiento que no corresponde a ningún pago.
        for (LocalDateTime fin : java.util.Arrays.asList(null, AHORA.plusDays(20))) {
            for (var cancelar : formasDeCancelar(id, "pre-mail")) {
                jdbc.update("UPDATE subscriptions SET status = 'PAST_DUE', cancel_at_period_end = false, current_period_end = ? WHERE id = ?", fin, id);
                Long antes = jdbc.queryForObject(cambios, Long.class);
                cancelar.call();
                assertThat(subDe(11L).status()).isEqualTo("CANCELLED");
                assertThat(avisos("CANCELACION_CONFIRMADA")).isEmpty();
                assertThat(jdbc.queryForObject(cambios, Long.class)).isEqualTo(antes + 1);
            }
        }

        cobrar("pre-mail", "pago-mail", "15000", "approved");
        // Vigente o ya vencido, el período se pagó.
        for (LocalDateTime fin : List.of(subDe(11L).currentPeriodEnd(), AHORA.minusDays(1))) {
            for (var cancelar : formasDeCancelar(id, "pre-mail")) {
                jdbc.update("UPDATE subscriptions SET status = 'PAST_DUE', cancel_at_period_end = false, current_period_end = ? WHERE id = ?", fin, id);
                int antes = avisos("CANCELACION_CONFIRMADA").size();
                cancelar.call();
                assertThat(avisos("CANCELACION_CONFIRMADA")).hasSize(antes + 1);
            }
        }
    }

    @Test
    void cancelar_laRespuestaPrometeAccesoSoloConElPeriodoPagoVigente() throws Exception {
        String token = token("psiquiatra@mail.com", "PSIQUIATRA");
        String sinAcceso = "Suscripción cancelada exitosamente.";
        String conAcceso = sinAcceso + " Mantendrás acceso a todas las funcionalidades hasta el fin del período abonado.";
        Long id = crearSub(11L, "VERIFIED", "pre-msg", null);
        // Sin pago, vencida, con un vencimiento impago y con la matrícula rechazada; pedirlo de nuevo dice lo mismo.
        for (Object[] caso : new Object[][]{{"VERIFIED", null}, {"ACTIVE", AHORA.minusDays(1)}, {"PAST_DUE", AHORA.plusDays(20)}, {"REJECTED", null}}) {
            jdbc.update("UPDATE subscriptions SET status = ?, cancel_at_period_end = false, current_period_end = ? WHERE id = ?", caso[0], caso[1], id);
            for (int i = 0; i < 2; i++) assertThat(mensajeAlCancelar(token)).as("%s", caso[0]).isEqualTo(sinAcceso);
        }

        jdbc.update("UPDATE subscriptions SET status = 'VERIFIED', cancel_at_period_end = false, current_period_end = NULL WHERE id = ?", id);
        cobrar("pre-msg", "pago-msg", "15000", "approved");
        for (int i = 0; i < 2; i++) assertThat(mensajeAlCancelar(token)).isEqualTo(conAcceso);
        // Cancelada por el admin con el período pago: el acceso sigue.
        jdbc.update("UPDATE subscriptions SET status = 'CANCELLED' WHERE id = ?", id);
        assertThat(mensajeAlCancelar(token)).isEqualTo(conAcceso);
    }

    private String mensajeAlCancelar(String token) throws Exception {
        ResponseEntity<String> res = pedir(HttpMethod.POST, "/api/subscriptions/cancel", token, null);
        assertThat(res.getStatusCode()).as(res.getBody()).isEqualTo(HttpStatus.OK);
        return mapper.readTree(res.getBody()).get("message").asText();
    }

    @Test
    void cancelar_repetido_noAcortaUnPeriodoOtorgadoSinPago() throws Exception {
        LocalDateTime fin = AHORA.plusDays(10);
        Long id = crearSub(11L, "ACTIVE", "pre-rep", fin);
        var formas = formasDeCancelar(id, "pre-rep");
        for (int i : new int[]{2, 1, 2}) formas.get(i).call();
        assertThat(subDe(11L).currentPeriodEnd()).isEqualTo(fin);
        assertThat(suscripcionService.isAccessAllowed(11L)).isTrue();
    }

    @Test
    void pago_rechazadoConPeriodoVigente_noCambiaNada() throws Exception {
        LocalDateTime fin = AHORA.plusDays(20);
        Long id = crearSub(11L, "ACTIVE", "pre-v", fin);
        cobrar("pre-v", "pago-x", "15000", "rejected");
        webhook("{\"external_reference\":\"sub-" + id + "\",\"transaction_id\":\"pago-y\",\"amount\":\"15000\",\"status\":\"rejected\"}",
                "pago-y", null, true);
        assertThat(estadoPago("pago-y")).isEqualTo("REJECTED");
        assertThat(subDe(11L).status()).isEqualTo("ACTIVE");
        assertThat(subDe(11L).currentPeriodEnd()).isEqualTo(fin);
        assertThat(subDe(11L).graceUntil()).isEqualTo(fin.plusDays(7));
        assertThat(suscripcionService.isAccessAllowed(11L)).isTrue();
    }

    @Test
    void renovacionImpaga_entraEnGraciaYSeSuspendeAlVencer() throws Exception {
        LocalDateTime fin = AHORA.minusDays(1);
        crearSub(11L, "ACTIVE", "pre-g", fin);
        cobrar("pre-g", "pago-g", "15000", "rejected");
        assertThat(subDe(11L).status()).isEqualTo("PAST_DUE");
        assertThat(subDe(11L).currentPeriodEnd()).isEqualTo(fin);
        assertThat(subDe(11L).graceUntil()).isEqualTo(fin.plusDays(7));
        reconciliationScheduler.runDailyReconciliation();
        assertThat(subDe(11L).status()).isEqualTo("PAST_DUE");

        // Sin aviso de Mercado Pago (o si llegó antes de que terminara el período) la pone en gracia la reconciliación.
        crearSub(10L, "ACTIVE", "pre-g2", fin);
        reconciliationScheduler.runDailyReconciliation();
        assertThat(subDe(10L).status()).isEqualTo("PAST_DUE");

        jdbc.update("UPDATE subscriptions SET grace_until = now() - interval '1 day'");
        reconciliationScheduler.runDailyReconciliation();
        assertThat(subDe(11L).status()).isEqualTo("SUSPENDED");
        assertThat(subDe(10L).status()).isEqualTo("SUSPENDED");
    }

    @Test
    void preapprovalAutorizadoSinCobro_noDaAcceso() throws Exception {
        crearSub(11L, "VERIFIED", "pre-a", null);
        webhook("{\"type\":\"subscription_preapproval\",\"data\":{\"id\":\"pre-a\"},\"status\":\"authorized\"}", "pre-a", null, true);
        assertThat(subDe(11L).status()).isEqualTo("VERIFIED");
        assertThat(subDe(11L).currentPeriodEnd()).isNull();
        assertThat(suscripcionService.isAccessAllowed(11L)).isFalse();
    }

    @Test
    void cambioDePlan_rigeAlAcreditarse() throws Exception {
        planes.insertarFeature(new Planes.Feature("recetas_electronicas", "Recetas", "x"));
        planes.insertarPlanFeature(new Planes.PlanFeature(2L, 2L, "recetas_electronicas", null));
        LocalDateTime fin = AHORA.plusDays(10);
        crearSub(11L, "ACTIVE", "pre-viejo", fin);

        String token = token("psiquiatra@mail.com", "PSIQUIATRA");
        String abandonado = checkout(token, 1L);
        String nuevo = checkout(token, 2L);
        assertThat(nuevo).isNotEqualTo(abandonado);
        assertThat(subDe(11L).planId()).isEqualTo(1L);
        assertThat(subDe(11L).amountArs()).isEqualByComparingTo("15000");
        assertThat(subDe(11L).mpPreapprovalId()).isEqualTo("pre-viejo");
        assertThat(suscripcionService.hasFeature(11L, "recetas_electronicas")).isFalse();
        verify(mpAdmin).cancelarPreapproval(abandonado);
        verify(mpAdmin, never()).cancelarPreapproval("pre-viejo");

        cobrar(nuevo, "pago-c", "25000", "rejected");
        assertThat(subDe(11L).planId()).isEqualTo(1L);
        cobrar(nuevo, "pago-d", "25000", "approved");
        Suscripciones.Suscripcion sub = subDe(11L);
        assertThat(sub.planId()).isEqualTo(2L);
        assertThat(sub.amountArs()).isEqualByComparingTo("25000");
        assertThat(sub.mpPreapprovalId()).isEqualTo(nuevo);
        assertThat(sub.currentPeriodEnd()).isEqualTo(fin.plusMonths(1));
        assertThat(suscripcionService.hasFeature(11L, "recetas_electronicas")).isTrue();
        verify(mpAdmin).cancelarPreapproval("pre-viejo");

        // Un cobro tardío del plan anterior queda registrado y avisado, pero no vuelve al plan viejo ni alarga el nuevo más barato.
        cobrar("pre-viejo", "pago-e", "15000", "approved");
        assertThat(subDe(11L).planId()).isEqualTo(2L);
        assertThat(subDe(11L).currentPeriodEnd()).isEqualTo(fin.plusMonths(1));
        assertThat(pagosSuscripcion.porMpPaymentId("pago-e")).isPresent();
        assertThat(alertas()).isEqualTo(1);
    }

    @Test
    void checkout_preapprovalQueNoSePudoCancelar_seReintentaEnLaReconciliacion() throws Exception {
        String token = token("psiquiatra@mail.com", "PSIQUIATRA");
        String primero = checkout(token, 1L);
        doThrow(new java.io.IOException("caído")).doCallRealMethod().when(mpAdmin).cancelarPreapproval(primero);
        doReturn(null).when(mpAdmin).obtenerPreapproval(primero);
        checkout(token, 1L);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM subscription_checkouts WHERE cancelar AND cancelado_en IS NULL", Long.class)).isEqualTo(1);
        reconciliationScheduler.runDailyReconciliation();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM subscription_checkouts WHERE cancelar AND cancelado_en IS NULL", Long.class)).isZero();
        verify(mpAdmin, times(2)).cancelarPreapproval(primero);
    }

    @Test
    void checkout_simultaneos_quedanTodosRegistradosYUnoSoloCobrable() throws Exception {
        String token = token("psiquiatra@mail.com", "PSIQUIATRA");
        List<HttpStatus> estados = aLaVez(4, i -> () -> HttpStatus.valueOf(pedir(HttpMethod.POST, "/api/subscriptions/checkout", token,
                new Dtos.CheckoutRequestDto(1L + i % 2, "monthly")).getStatusCode().value()));
        assertThat(estados).containsOnly(HttpStatus.OK);
        verify(mpAdmin, times(4)).crearPreapproval(any(), any(), any(), anyBoolean(), any());
        assertThat(jdbc.queryForObject("SELECT count(*) FROM subscription_checkouts", Long.class)).isEqualTo(4);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM subscription_checkouts WHERE cancelado_en IS NULL", Long.class)).isEqualTo(1);
    }

    @Test
    void checkout_ciclo_mensualOAnualSinDistinguirMayusculas() {
        String token = token("pro@mail.com", "PROFESIONAL");
        jdbc.update("UPDATE plans SET price_ars_anual = 150000 WHERE id = 1");
        for (String invalido : List.of("weekly", "anual", "12")) {
            ResponseEntity<String> res = pedir(HttpMethod.POST, "/api/subscriptions/checkout", token, new Dtos.CheckoutRequestDto(1L, invalido));
            assertThat(res.getStatusCode()).as(invalido).isEqualTo(HttpStatus.BAD_REQUEST);
            assertThat(res.getBody()).contains("billingCycle");
        }
        assertThat(suscripciones.porProfesionalId(10L)).isEmpty();
        for (String[] caso : new String[][]{{null, "monthly"}, {" ", "monthly"}, {"MONTHLY", "monthly"}, {"Annual", "annual"}, {"ANNUAL", "annual"}}) {
            assertThat(pedir(HttpMethod.POST, "/api/subscriptions/checkout", token, new Dtos.CheckoutRequestDto(1L, caso[0])).getStatusCode())
                    .as(caso[0]).isEqualTo(HttpStatus.OK);
            assertThat(jdbc.queryForObject("SELECT billing_cycle FROM subscription_checkouts ORDER BY created_at DESC LIMIT 1", String.class))
                    .as(caso[0]).isEqualTo(caso[1]);
        }
    }

    @Test
    void editarPlan_precioObligatorioYMayorACero() {
        String admin = token("admin@mail.com", "ADMIN");
        for (String cuerpo : List.of("{\"name\":\"X\"}", "{\"priceArs\":null}", "{\"priceArs\":0}", "{\"priceArs\":-1}", "{\"priceArs\":0.001}",
                "{\"priceArs\":\"\"}", "{\"priceArs\":\"abc\"}", "{\"priceArs\":100,\"priceArsAnual\":0}", "{\"priceArs\":100,\"priceArsAnual\":-5}")) {
            assertThat(pedir(HttpMethod.PUT, "/api/admin/subscriptions/plans/1", admin, cuerpo).getStatusCode())
                    .as(cuerpo).isEqualTo(HttpStatus.BAD_REQUEST);
        }
        assertThat(planes.porId(1L).orElseThrow().priceArs()).isEqualByComparingTo("15000");
        assertThat(planes.porId(1L).orElseThrow().name()).isEqualTo("Plan Consultorio");

        assertThat(pedir(HttpMethod.PUT, "/api/admin/subscriptions/plans/1", admin, "{\"priceArs\":100.5,\"priceArsAnual\":1000}").getStatusCode())
                .isEqualTo(HttpStatus.OK);
        assertThat(planes.porId(1L).orElseThrow().priceArs()).isEqualByComparingTo("100.5");
        assertThat(planes.porId(1L).orElseThrow().priceArsAnual()).isEqualByComparingTo("1000");
    }

    @Test
    void checkout_planQueNoCorresponde_seRechaza() {
        String psicologa = token("pro@mail.com", "PROFESIONAL");
        ResponseEntity<String> receta = pedir(HttpMethod.POST, "/api/subscriptions/checkout", psicologa, new Dtos.CheckoutRequestDto(2L, "monthly"));
        assertThat(receta.getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
        ResponseEntity<String> inexistente = pedir(HttpMethod.POST, "/api/subscriptions/checkout", psicologa, new Dtos.CheckoutRequestDto(999L, "monthly"));
        assertThat(inexistente.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(inexistente.getBody()).contains("planId");
        jdbc.update("UPDATE plans SET is_active = false WHERE id = 1");
        assertThat(pedir(HttpMethod.POST, "/api/subscriptions/checkout", psicologa, new Dtos.CheckoutRequestDto(1L, "monthly")).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(suscripciones.porProfesionalId(10L)).isEmpty();
    }

    @Test
    void pago_menorAlEsperado_noActivaYAvisaUnaVez() throws Exception {
        crearSub(11L, "VERIFIED", "pre-m", null);
        cobrar("pre-m", "pago-m", "1", "approved");
        cobrar("pre-m", "pago-m", "1", "approved");
        assertThat(subDe(11L).status()).isEqualTo("VERIFIED");
        assertThat(subDe(11L).currentPeriodEnd()).isNull();
        assertThat(estadoPago("pago-m")).isEqualTo("UNDERPAID");
        assertThat(alertas()).isEqualTo(1);

        cobrar("pre-m", "pago-n", "14999.99", "approved");
        assertThat(subDe(11L).status()).isEqualTo("ACTIVE");
    }

    @Test
    void renovar_sumaAlPeriodoVigente_tambienElPagoManual() throws Exception {
        LocalDateTime fin = AHORA.plusMonths(8);
        crearSub(11L, "ACTIVE", "pre-s", fin);
        cobrar("pre-s", "pago-s", "15000", "approved");
        assertThat(subDe(11L).currentPeriodEnd()).isEqualTo(fin.plusMonths(1));
        assertThat(pagosSuscripcion.porMpPaymentId("pago-s").orElseThrow().periodStart()).isEqualTo(fin);

        // Con las fechas que manda el panel (desde hoy, por un mes) y sin fechas.
        String admin = JwtTestHelper.tokenRs256("admin@mail.com", "ADMIN", 77L);
        LocalDateTime hoy = AHORA.toLocalDate().atStartOfDay();
        assertThat(pedir(HttpMethod.POST, "/api/admin/subscriptions/manual-payment", admin, new Dtos.ManualPaymentRequestDto(11L, 1L,
                new BigDecimal("15000"), "MANUAL_CASH", hoy, hoy.plusMonths(1).plusHours(23), null, null, false, "k-1")).getStatusCode())
                .isEqualTo(HttpStatus.OK);
        assertThat(subDe(11L).currentPeriodEnd()).isEqualTo(fin.plusMonths(1).plusMonths(1));
        pedir(HttpMethod.POST, "/api/admin/subscriptions/manual-payment", admin, new Dtos.ManualPaymentRequestDto(11L, 1L,
                new BigDecimal("15000"), "MANUAL_CASH", null, null, null, null, false, "k-2"));
        assertThat(subDe(11L).currentPeriodEnd()).isEqualTo(fin.plusMonths(1).plusMonths(1).plusMonths(1));
        assertThat(pedir(HttpMethod.POST, "/api/admin/subscriptions/manual-payment", admin, new Dtos.ManualPaymentRequestDto(11L, 1L,
                new BigDecimal("15000"), "MANUAL_CASH", hoy, hoy.minusDays(1), null, null, false, "k-3")).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    void pagoManual_simultaneoConLaMismaClave_registraUnoSolo() throws Exception {
        String admin = JwtTestHelper.tokenRs256("admin@mail.com", "ADMIN", 77L);
        List<HttpStatus> estados = aLaVez(5, i -> () -> HttpStatus.valueOf(pedir(HttpMethod.POST, "/api/admin/subscriptions/manual-payment", admin,
                new Dtos.ManualPaymentRequestDto(11L, 1L, new BigDecimal("15000"), "MANUAL_CASH", null, null, null, null, false, "k-par"))
                .getStatusCode().value()));
        assertThat(estados).containsOnly(HttpStatus.OK);
        assertThat(pagosSuscripcion.cantidad()).isEqualTo(1);
        assertThat(subDe(11L).currentPeriodEnd()).isBefore(AHORA.plusMonths(1).plusHours(1));
    }

    @Test
    void pagarDespuesDeCancelar_vuelveARenovarSoloConUnaSuscripcionNueva() throws Exception {
        LocalDateTime fin = AHORA.plusDays(10);
        crearSub(11L, "ACTIVE", "pre-k", fin);
        String token = token("psiquiatra@mail.com", "PSIQUIATRA");
        pedir(HttpMethod.POST, "/api/subscriptions/cancel", token, null);

        // Un débito que ya estaba en curso suma el mes pagado, pero la renovación sigue cancelada.
        cobrar("pre-k", "pago-k1", "15000", "approved");
        assertThat(subDe(11L).cancelAtPeriodEnd()).isTrue();
        assertThat(subDe(11L).currentPeriodEnd()).isEqualTo(fin.plusMonths(1));

        cobrar(checkout(token, 1L), "pago-k2", "15000", "approved");
        assertThat(subDe(11L).cancelAtPeriodEnd()).isFalse();
        assertThat(subDe(11L).cancelledAt()).isNull();
        assertThat(subDe(11L).currentPeriodEnd()).isEqualTo(fin.plusMonths(1).plusMonths(1));
    }

    @Test
    void mismoAvisoDiezVecesALaVez_unPagoYUnPeriodo_todosResponden200() throws Exception {
        LocalDateTime fin = AHORA.plusDays(3);
        crearSub(11L, "ACTIVE", "pre-p", fin);
        List<HttpStatus> estados = aLaVez(10, i -> () -> cobrar("pre-p", "pago-p", "15000", "approved"));
        assertThat(estados).hasSize(10).containsOnly(HttpStatus.OK);
        assertThat(pagosSuscripcion.cantidad()).isEqualTo(1);
        assertThat(subDe(11L).currentPeriodEnd()).isEqualTo(fin.plusMonths(1));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM outbox WHERE topic = 'suscripciones.aviso.programado.v1'", Long.class)).isEqualTo(1);
    }

    @Test
    void cancelacionDelAdmin_tambienCancelaLosCheckoutsPendientes() throws Exception {
        Long id = crearSub(11L, "ACTIVE", "pre-adm", AHORA.plusDays(10));
        String pendiente = checkout(token("psiquiatra@mail.com", "PSIQUIATRA"), 2L);
        assertThat(pedir(HttpMethod.PATCH, "/api/admin/subscriptions/" + id + "/status", token("admin@mail.com", "ADMIN"),
                Map.of("status", "CANCELLED")).getStatusCode()).isEqualTo(HttpStatus.OK);
        verify(mpAdmin).cancelarPreapproval("pre-adm");
        verify(mpAdmin).cancelarPreapproval(pendiente);
        assertThat(jdbc.queryForObject("SELECT estado FROM subscription_checkouts WHERE preapproval_id = ? AND cancelado_en IS NOT NULL",
                String.class, pendiente)).isEqualTo("REEMPLAZADO");
    }

    @Test
    void cuentaEliminada_cortaLosDebitosYUnPagoTardioNoLaReactiva() throws Exception {
        LocalDateTime fin = AHORA.plusDays(10);
        crearSub(11L, "ACTIVE", "pre-baja", fin);
        String pendiente = checkout(token("psiquiatra@mail.com", "PSIQUIATRA"), 2L);

        publicar(Topicos.IDENTIDAD_USUARIO_ELIMINADO_V1, "11", new UsuarioEliminadoData(11L, "solicitud_usuario"));
        esperar(() -> "CANCELLED".equals(subDe(11L).status()));
        esperar(() -> jdbc.queryForObject("SELECT count(*) FROM subscription_checkouts WHERE cancelado_en IS NOT NULL", Long.class) == 2);
        verify(mpAdmin).cancelarPreapproval("pre-baja");
        verify(mpAdmin).cancelarPreapproval(pendiente);

        // El aviso de Mercado Pago por esa cancelación y los pagos que ya estaban en curso, del checkout y del débito.
        webhook("{\"type\":\"subscription_preapproval\",\"data\":{\"id\":\"pre-baja\"},\"status\":\"cancelled\"}", "pre-baja", null, true);
        assertThat(cobrar(pendiente, "pago-tarde-1", "25000", "approved")).isEqualTo(HttpStatus.OK);
        assertThat(cobrar(pendiente, "pago-tarde-1", "25000", "approved")).isEqualTo(HttpStatus.OK);
        assertThat(cobrar("pre-baja", "pago-tarde-2", "15000", "approved")).isEqualTo(HttpStatus.OK);
        assertThat(subDe(11L).status()).isEqualTo("CANCELLED");
        assertThat(subDe(11L).planId()).isEqualTo(1L);
        assertThat(subDe(11L).currentPeriodEnd()).isEqualTo(fin);
        assertThat(estadoPago("pago-tarde-1")).isEqualTo("UNAPPLIED");
        assertThat(estadoPago("pago-tarde-2")).isEqualTo("UNAPPLIED");
        assertThat(alertas()).isEqualTo(2);
    }

    // ==========================================
    // 10. Pausa del débito, aviso de pago fallido y matrícula rechazada
    // ==========================================

    private void avisarPreapproval(String preapproval, String estado) throws Exception {
        assertThat(webhook("{\"type\":\"subscription_preapproval\",\"data\":{\"id\":\"" + preapproval + "\"},\"status\":\"" + estado + "\"}",
                preapproval, null, true).getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    private List<JsonNode> avisos(String tipo) throws Exception {
        List<JsonNode> datos = new java.util.ArrayList<>();
        for (String json : jdbc.queryForList("SELECT payload::text FROM outbox WHERE topic = 'suscripciones.aviso.programado.v1' ORDER BY created_at", String.class)) {
            JsonNode data = mapper.readTree(json).path("data");
            if (tipo.equals(data.path("tipo").asText())) datos.add(data);
        }
        return datos;
    }

    private void resolverMatricula(Long id, String resultado, String estadoEsperado) throws Exception {
        jdbc.update("UPDATE suscriptor SET verificado_admin = ? WHERE id = ?", "VERIFICADO".equals(resultado), id);
        publicar(Topicos.IDENTIDAD_PROFESIONAL_VERIFICACION_RESUELTA_V1, String.valueOf(id), new VerificacionResueltaData(id, resultado));
        esperar(() -> estadoEsperado.equals(subDe(id).status()));
    }

    private boolean canceladoEnMp(String preapproval) {
        return jdbc.queryForObject("SELECT count(*) FROM subscription_checkouts WHERE preapproval_id = ? AND cancelado_en IS NOT NULL",
                Long.class, preapproval) == 1;
    }

    @Test
    void debitoPausado_conservaElAccesoYAlVencerSigueComoRenovacionImpaga() throws Exception {
        crearSub(11L, "ACTIVE", "pre-pausa", AHORA.plusDays(2));
        avisarPreapproval("pre-pausa", "paused");
        assertThat(subDe(11L).status()).isEqualTo("ACTIVE");
        assertThat(suscripcionService.isAccessAllowed(11L)).isTrue();

        // Con el débito pausado no se anuncia un cobro automático; al reactivarlo, sí.
        reconciliationScheduler.runDailyReconciliation();
        assertThat(avisos("PREAVISO_RENOVACION")).isEmpty();
        avisarPreapproval("pre-pausa", "authorized");
        assertThat(subDe(11L).status()).isEqualTo("ACTIVE");
        reconciliationScheduler.runDailyReconciliation();
        assertThat(avisos("PREAVISO_RENOVACION")).hasSize(1);

        avisarPreapproval("pre-pausa", "paused");
        jdbc.update("UPDATE subscriptions SET current_period_end = now() - interval '1 day'");
        assertThat(suscripcionService.isAccessAllowed(11L)).isFalse();
        reconciliationScheduler.runDailyReconciliation();
        assertThat(subDe(11L).status()).isEqualTo("PAST_DUE");
        avisarPreapproval("pre-pausa", "authorized");
        assertThat(subDe(11L).status()).isEqualTo("PAST_DUE");
        jdbc.update("UPDATE subscriptions SET grace_until = now() - interval '1 day'");
        reconciliationScheduler.runDailyReconciliation();
        assertThat(subDe(11L).status()).isEqualTo("SUSPENDED");
    }

    @Test
    void pagoFallido_elAvisoLlevaHastaCuandoHayAcceso() throws Exception {
        LocalDateTime vigente = AHORA.plusDays(5);
        LocalDateTime vencido = AHORA.minusDays(1);
        crearSub(11L, "ACTIVE", "pre-f1", vigente);
        crearSub(10L, "ACTIVE", "pre-f2", vencido);
        cobrar("pre-f1", "pago-f1", "15000", "rejected");
        cobrar("pre-f2", "pago-f2", "15000", "rejected");
        List<JsonNode> datos = avisos("PAGO_FALLIDO");
        assertThat(datos).extracting(d -> LocalDateTime.parse(d.path("fechaHasta").asText())).containsExactly(vigente, vencido);
        assertThat(datos).extracting(d -> LocalDateTime.parse(d.path("fecha").asText())).containsExactly(vigente.plusDays(7), vencido.plusDays(7));
    }

    @Test
    void matriculaRechazada_cancelaLosCheckoutsYUnPagoTardioNoActiva_alAprobarseSePuedeContratar() throws Exception {
        crearSub(11L, "PENDING_VERIFICATION", null, null);
        String token = token("psiquiatra@mail.com", "PSIQUIATRA");
        String pendiente = checkout(token, 2L);
        doThrow(new java.io.IOException("caído")).doCallRealMethod().when(mpAdmin).cancelarPreapproval(pendiente);
        doReturn(null).when(mpAdmin).obtenerPreapproval(pendiente);

        resolverMatricula(11L, "RECHAZADO", "REJECTED");
        esperar(() -> jdbc.queryForObject("SELECT count(*) FROM subscription_checkouts WHERE cancelar", Long.class) == 1);
        reconciliationScheduler.runDailyReconciliation();
        assertThat(canceladoEnMp(pendiente)).isTrue();

        cobrar(pendiente, "pago-r1", "25000", "approved");
        cobrar(pendiente, "pago-r1", "25000", "approved");
        assertThat(estadoPago("pago-r1")).isEqualTo("UNAPPLIED");
        assertThat(subDe(11L).status()).isEqualTo("REJECTED");
        assertThat(alertas()).isEqualTo(1);

        // Tampoco si mientras tanto dio de baja la suscripción.
        pedir(HttpMethod.POST, "/api/subscriptions/cancel", token, null);
        ResponseEntity<String> bloqueado = pedir(HttpMethod.POST, "/api/subscriptions/checkout", token, new Dtos.CheckoutRequestDto(2L, "monthly"));
        assertThat(bloqueado.getStatusCode().is4xxClientError()).isTrue();
        assertThat(bloqueado.getBody()).contains("matrícula");
        cobrar(pendiente, "pago-r2", "25000", "approved");
        assertThat(estadoPago("pago-r2")).isEqualTo("UNAPPLIED");
        assertThat(suscripcionService.isAccessAllowed(11L)).isFalse();

        resolverMatricula(11L, "VERIFICADO", "VERIFIED");
        cobrar(checkout(token, 2L), "pago-r3", "25000", "approved");
        assertThat(subDe(11L).status()).isEqualTo("ACTIVE");
        assertThat(subDe(11L).planId()).isEqualTo(2L);
        assertThat(suscripcionService.isAccessAllowed(11L)).isTrue();
    }

    @Test
    void matriculaRechazada_checkoutSinPagarGuardadoEnLaSuscripcion_tambienSeCancela() throws Exception {
        crearSub(11L, "PENDING_VERIFICATION", "pre-viejo", null);
        resolverMatricula(11L, "RECHAZADO", "REJECTED");
        esperar(() -> canceladoEnMp("pre-viejo"));
        avisarPreapproval("pre-viejo", "cancelled");
        cobrar("pre-viejo", "pago-v1", "15000", "approved");
        assertThat(estadoPago("pago-v1")).isEqualTo("UNAPPLIED");
        assertThat(subDe(11L).status()).isEqualTo("REJECTED");
    }

    @Test
    void matriculaRechazada_cortaElDebitoQueYaPagabaYNadaLaReactiva_alAprobarseHayQueVolverASuscribirse() throws Exception {
        LocalDateTime fin = AHORA.plusDays(10);
        crearSub(11L, "ACTIVE", "pre-paga", fin);
        jdbc.update("INSERT INTO subscription_payments (id, subscription_id, professional_id, idempotency_key, method, status, amount_ars, paid_at, period_start, period_end, created_at) "
                + "SELECT 9001, id, 11, 'previo', 'MERCADOPAGO', 'APPROVED', 15000, now(), now(), current_period_end, now() FROM subscriptions");
        String token = token("psiquiatra@mail.com", "PSIQUIATRA");
        doThrow(new java.io.IOException("caído")).doCallRealMethod().when(mpAdmin).cancelarPreapproval("pre-paga");
        doReturn(null).when(mpAdmin).obtenerPreapproval("pre-paga");

        jdbc.update("UPDATE suscriptor SET verificado_admin = false WHERE id = 11");
        byte[] rechazo = mapper.writeValueAsBytes(EventEnvelope.<VerificacionResueltaData>builder().eventId(UUID.randomUUID())
                .eventType(Topicos.extraerTipoEvento(Topicos.IDENTIDAD_PROFESIONAL_VERIFICACION_RESUELTA_V1)).producer("identidad")
                .aggregateType("usuario").aggregateId("11").aggregateVersion(1).data(new VerificacionResueltaData(11L, "RECHAZADO")).build());
        for (int i = 0; i < 2; i++) {
            rabbit.send(RabbitMQConstantes.EXCHANGE_EVENTOS, Topicos.IDENTIDAD_PROFESIONAL_VERIFICACION_RESUELTA_V1,
                    MessageBuilder.withBody(rechazo).setContentType("application/json").build());
        }
        esperar(() -> "REJECTED".equals(subDe(11L).status()));
        // Otro rechazo, con otro evento, tampoco cambia nada.
        publicar(Topicos.IDENTIDAD_PROFESIONAL_VERIFICACION_RESUELTA_V1, "11", new VerificacionResueltaData(11L, "RECHAZADO"));
        esperar(() -> jdbc.queryForObject("SELECT count(*) FROM subscription_events WHERE event_type = 'PROFESSIONAL_REJECTED'", Long.class) == 2);
        assertThat(suscripcionService.isAccessAllowed(11L)).isFalse();
        reconciliationScheduler.runDailyReconciliation();
        assertThat(canceladoEnMp("pre-paga")).isTrue();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM subscription_checkouts", Long.class)).isEqualTo(1);

        avisarPreapproval("pre-paga", "cancelled");
        avisarPreapproval("pre-paga", "authorized");
        cobrar("pre-paga", "pago-d1", "15000", "approved");
        assertThat(pedir(HttpMethod.POST, "/api/subscriptions/cancel", token, null).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(subDe(11L).status()).isEqualTo("REJECTED");
        assertThat(subDe(11L).currentPeriodEnd()).isEqualTo(fin);
        assertThat(suscripcionService.isAccessAllowed(11L)).isFalse();
        assertThat(estadoPago("pago-d1")).isEqualTo("UNAPPLIED");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM invoices", Long.class)).isZero();
        assertThat(alertas()).isEqualTo(1);
        assertThat(avisos("CANCELACION_CONFIRMADA")).isEmpty();

        // Aprobada después: el débito viejo sigue sin activar y la suscripción nueva activa normalmente.
        resolverMatricula(11L, "VERIFICADO", "VERIFIED");
        cobrar("pre-paga", "pago-d2", "15000", "approved");
        assertThat(estadoPago("pago-d2")).isEqualTo("UNAPPLIED");
        assertThat(subDe(11L).status()).isEqualTo("VERIFIED");
        cobrar(checkout(token, 1L), "pago-d3", "15000", "approved");
        assertThat(estadoPago("pago-d3")).isEqualTo("APPROVED");
        assertThat(subDe(11L).status()).isEqualTo("ACTIVE");
        assertThat(subDe(11L).cancelAtPeriodEnd()).isFalse();
        assertThat(suscripcionService.isAccessAllowed(11L)).isTrue();
    }

    @Test
    void matriculaRechazada_antesDeEsteCambioConElDebitoGuardado_elAvisoDeCancelacionNoLaReactiva() throws Exception {
        crearSub(11L, "REJECTED", "pre-previo", AHORA.plusDays(10));
        avisarPreapproval("pre-previo", "cancelled");
        assertThat(subDe(11L).status()).isEqualTo("REJECTED");
    }
}
