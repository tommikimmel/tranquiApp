package com.tranqui.turnos;

import com.tranqui.eventos.contratos.Contratos;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.tranqui.eventos.EventEnvelope;
import com.tranqui.eventos.EventObjectMapperFactory;
import com.tranqui.eventos.RabbitMQConstantes;
import com.tranqui.eventos.Topicos;
import com.tranqui.eventos.data.DisponibilidadProfesionalData;
import com.tranqui.eventos.data.PagoAprobadoData;
import com.tranqui.eventos.data.PerfilProfesionalData;
import com.tranqui.eventos.data.ReembolsoRealizadoData;
import com.tranqui.eventos.data.TarifasProfesionalData;
import com.tranqui.eventos.data.TurnoActualizadoData;
import com.tranqui.eventos.jwt.ServiceJwt;
import com.tranqui.turnos.datos.Personas;
import com.tranqui.turnos.datos.Profesionales;
import com.tranqui.turnos.datos.Turno;
import com.tranqui.turnos.datos.Turnos;
import com.tranqui.turnos.interno.CargaInicial;
import com.tranqui.turnos.interno.ClienteInterno;
import com.tranqui.turnos.turnos.Cobros;
import com.tranqui.turnos.turnos.Programadas;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.SignatureAlgorithm;
import io.jsonwebtoken.security.Keys;
import com.tranqui.turnos.seguridad.JwtTestHelper;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.amqp.core.MessageBuilder;
import org.springframework.amqp.rabbit.core.RabbitAdmin;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.web.client.ResourceAccessException;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.containers.RabbitMQContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** El servicio de turnos completo contra PostgreSQL y RabbitMQ reales (Fase 6), con el monolito simulado. */
@Testcontainers
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.cloud.consul.enabled=false",
        "spring.cloud.consul.discovery.enabled=false",
        "management.server.port=0",
        "turnos.carga-inicial.habilitada=false",
        "turnos.resincronizacion-profesionales-minutos=600",
        "turnos.embudo-web.habilitado=true",
        "app.public-url=https://tranqui.test",
        "jwt.secret=" + TurnosIntegracionTest.CLAVE_JWT,
        "tranqui.jwt.service-secret=" + TurnosIntegracionTest.CLAVE_SERVICIO,
        "tranqui.gateway.url=http://localhost:1"
})
class TurnosIntegracionTest {

    static final String CLAVE_JWT = JwtTestHelper.CLAVE_JWT;
    static final String CLAVE_SERVICIO = "clave-servicio-test-de-32-bytes-ok";

    @DynamicPropertySource
    static void registrarJwt(DynamicPropertyRegistry registry) {
        JwtTestHelper.registrarPropiedades(registry);
    }
    static final long MEDICO = 16L;
    static final long PACIENTE = 30L;

    @Container
    @ServiceConnection
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:15-alpine");

    @Container
    @ServiceConnection
    static final RabbitMQContainer RABBIT = new RabbitMQContainer("rabbitmq:3.13-management-alpine");

    @MockitoBean ClienteInterno interno;

    @Autowired Turnos turnos;
    @Autowired Personas personas;
    @Autowired Profesionales profesionales;
    @Autowired Cobros cobros;
    @Autowired Programadas programadas;
    @Autowired com.tranqui.turnos.datos.EmbudoWeb embudo;
    @Autowired CargaInicial cargaInicial;
    @Autowired com.tranqui.turnos.interno.Copias copias;
    @Autowired JdbcTemplate jdbc;
    @Autowired TestRestTemplate http;
    @Autowired RabbitTemplate rabbit;

    private final ObjectMapper mapper = EventObjectMapperFactory.create();

    @BeforeEach
    void preparar() throws InterruptedException {
        RabbitAdmin admin = new RabbitAdmin(rabbit.getConnectionFactory());
        esperar(() -> {
            var info = admin.getQueueInfo(RabbitMQConstantes.colaEventos("turnos"));
            return info != null && info.getConsumerCount() > 0;
        });
        for (String tabla : List.of("evento_web", "turno_historial", "turno", "persona", "profesional", "disponibilidad", "tarifa", "outbox", "eventos_procesados",
                "versiones_aplicadas")) {
            jdbc.update("DELETE FROM " + tabla);
        }
        jdbc.queryForObject("SELECT setval('turno_id_seq', 100)", Long.class);
        reset(interno);
        personas.guardar(persona(MEDICO, "PSIQUIATRA", "Dra. Lucía", "lucia@mail.com"));
        personas.guardar(persona(PACIENTE, "PACIENTE", "Martina", "martina@mail.com"));
        profesionales.guardarPerfil(MEDICO, perfil());
        // Todos los días de 9 a 12, online.
        profesionales.reemplazarDisponibilidad(MEDICO, java.util.stream.IntStream.rangeClosed(1, 7)
                .mapToObj(d -> new DisponibilidadProfesionalData.Franja(d, "09:00", "12:00", "ONLINE")).toList());
        profesionales.reemplazarTarifas(MEDICO, List.of(
                new TarifasProfesionalData.Tarifa("particular", "Consulta particular", new BigDecimal("60000"), true, false, null,
                        new BigDecimal("65000"), null, true, false),
                new TarifasProfesionalData.Tarifa("certificado", "Certificado", new BigDecimal("55000"), true, false, null, null, null,
                        false, false)));
        when(interno.buscarOCrearPaciente(any())).thenReturn(pacienteMonolito());
    }

    // ------------------------------------------------------------------ datos

    static Personas.Persona persona(long id, String rol, String nombre, String email) {
        return new Personas.Persona(id, 1, rol, email, nombre, "Paz", "+54 11 5555", "30111222", null, "OSDE", "123", "F",
                LocalDate.of(1990, 3, 7), 27123456780L, "DNI", 30111222, null, null, null, null, null, true, false);
    }

    static ClienteInterno.PacienteMonolito pacienteMonolito() {
        return new ClienteInterno.PacienteMonolito(PACIENTE, 3, "PACIENTE", "martina@mail.com", "Martina", "Paz", "+54 11 5555",
                "30111222", null, "OSDE", "123", "F", LocalDate.of(1990, 3, 7), 27123456780L, "DNI", 30111222, null, null, null,
                null, null, true);
    }

    static PerfilProfesionalData perfil() {
        return new PerfilProfesionalData(null, "Av. Corrientes 1234", null, null, null, null, null, null, "1", "MN", "CABA", 1, null,
                null, null, null, "Médica", "Psiquiatría", null, null, null, true, false, null, null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, 45, 0);
    }

    private Turno turnoGuardado(long id, String estado, LocalDate fecha, LocalTime hora, String pagoEstado, LocalDateTime creado) {
        Turno t = new Turno();
        t.id = id;
        t.version = 5;
        t.pacienteId = PACIENTE;
        t.medicoId = MEDICO;
        t.fecha = fecha;
        t.horaInicio = hora;
        t.horaFin = hora.plusMinutes(45);
        t.tipo = "PARTICULAR";
        t.modalidad = "ONLINE";
        t.estado = estado;
        t.precio = new BigDecimal("60000");
        t.servicioId = "particular";
        t.fechaCreacion = creado;
        t.tokenReserva = "reserva-" + id;
        t.pagoEstado = pagoEstado;
        t.pagoTransactionId = pagoEstado != null ? "mp-" + id : null;
        turnos.copiar(t);
        return t;
    }

    // ------------------------------------------------------------------ ayudas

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

    private ResponseEntity<String> pedir(HttpMethod metodo, String ruta, String token, String cuerpo) {
        HttpHeaders headers = new HttpHeaders();
        if (token != null) {
            headers.add(HttpHeaders.COOKIE, "SESSION-TOKEN=" + token);
        }
        headers.setContentType(MediaType.APPLICATION_JSON);
        return http.exchange(ruta, metodo, new HttpEntity<>(cuerpo, headers), String.class);
    }

    private long contar(String topico) {
        Long n = jdbc.queryForObject("SELECT count(*) FROM outbox WHERE topic = ?", Long.class, topico);
        return n != null ? n : 0;
    }

    private JsonNode evento(String topico) throws Exception {
        return mapper.readTree(jdbc.queryForObject("SELECT payload::text FROM outbox WHERE topic = ? ORDER BY id DESC LIMIT 1",
                String.class, topico));
    }

    private static String reserva(LocalDate fecha, String hora) {
        return "{\"medicoId\":" + MEDICO + ",\"fecha\":\"" + fecha + "\",\"hora\":\"" + hora + ":00\",\"tipo\":\"PARTICULAR\","
                + "\"modalidad\":\"ONLINE\",\"nombrePaciente\":\"Martina\",\"emailPaciente\":\" Martina@Mail.com \","
                + "\"telefonoPaciente\":\"11 5555\"}";
    }

    // ------------------------------------------------------------------ agenda y reserva

    @Test
    void horariosLibres_reservaYElHorarioQuedaTomado() throws Exception {
        LocalDate fecha = LocalDate.now().plusDays(5);
        ResponseEntity<String> libres = pedir(HttpMethod.GET, "/api/medicos/" + MEDICO + "/turnos-disponibles?fecha=" + fecha
                + "&modalidad=ONLINE", null, null);
        assertThat(libres.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(libres.getBody()).isEqualTo("[\"09:00:00\",\"09:45:00\",\"10:30:00\",\"11:15:00\"]");

        JsonNode porDia = mapper.readTree(pedir(HttpMethod.GET, "/api/medicos/" + MEDICO + "/turnos-disponibles?fecha=" + fecha
                + "&dias=31&modalidad=ONLINE", null, null).getBody());
        assertThat(porDia.size()).isEqualTo(31);
        assertThat(porDia.get(fecha.toString()).toString()).isEqualTo(libres.getBody());

        ResponseEntity<String> r = pedir(HttpMethod.POST, "/api/turnos/reservar", token("martina@mail.com", "PACIENTE"), reserva(fecha, "09:45"));

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode cuerpo = mapper.readTree(r.getBody());
        assertThat(cuerpo.get("turnoId").asLong()).isGreaterThan(100);
        assertThat(cuerpo.get("estado").asText()).isEqualTo("PENDIENTE_PAGO");
        assertThat(cuerpo.get("precio").decimalValue()).isEqualByComparingTo("65000");
        assertThat(cuerpo.get("fecha").asText()).isEqualTo(fecha.format(DateTimeFormatter.ofPattern("dd/MM/yyyy")));
        assertThat(cuerpo.get("checkoutPendiente").asBoolean()).isTrue();
        assertThat(cuerpo.get("tokenReserva").asText()).isNotBlank();
        verify(interno).buscarOCrearPaciente(new ClienteInterno.BuscarOCrearPaciente("martina@mail.com", "Martina", "11 5555", null, null));
        JsonNode reservado = evento(Topicos.TURNOS_TURNO_RESERVADO_V1);
        assertThat(reservado.get("aggregateType").asText()).isEqualTo("turno");
        assertThat(reservado.get("aggregateVersion").asInt()).isEqualTo(1);
        assertThat(reservado.get("data").get("tituloCobro").asText()).isEqualTo("Consulta con Dra. Lucía");
        assertThat(contar(Topicos.TURNOS_TURNO_ACTUALIZADO_V1)).isEqualTo(1);
        assertThat(evento(Topicos.TURNOS_TURNO_ACTUALIZADO_V1).get("data").toString()).doesNotContain("tokenReserva");

        assertThat(pedir(HttpMethod.GET, "/api/medicos/" + MEDICO + "/turnos-disponibles?fecha=" + fecha + "&modalidad=ONLINE", null, null)
                .getBody()).doesNotContain("09:45");
        ResponseEntity<String> otra = pedir(HttpMethod.POST, "/api/turnos/reservar", token("martina@mail.com", "PACIENTE"), reserva(fecha, "10:30"));
        assertThat(otra.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(otra.getBody()).contains("Ya tenés un turno activo");
    }

    @Test
    void reserva_sinSesion_401YNoQuedaNada() {
        for (String sesion : new String[]{null, "token-falso"}) {
            assertThat(pedir(HttpMethod.POST, "/api/turnos/reservar", sesion, reserva(LocalDate.now().plusDays(5), "09:00"))
                    .getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        }
        assertThat(turnos.cantidad()).isZero();
        verify(interno, never()).buscarOCrearPaciente(any());
    }

    @Test
    void reserva_sinDatosDelPaciente_409_salvoElProfesionalEnSuAgenda() {
        ClienteInterno.PacienteMonolito incompleta = new ClienteInterno.PacienteMonolito(PACIENTE, 3, "PACIENTE",
                "martina@mail.com", "Martina", null, null, null, null, null, null, null, null, null, null, null, null, null, null,
                null, null, true);
        personas.guardar(incompleta.persona(false));
        when(interno.paciente(PACIENTE)).thenReturn(incompleta);
        when(interno.buscarOCrearPaciente(any())).thenReturn(incompleta);
        String cuerpo = reserva(LocalDate.now().plusDays(5), "09:00");

        for (String sesion : new String[]{token("martina@mail.com", "PACIENTE")}) {
            ResponseEntity<String> r = pedir(HttpMethod.POST, "/api/turnos/reservar", sesion, cuerpo);
            assertThat(r.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
            assertThat(r.getBody()).contains("Para reservar, completá tus datos: apellido, sexo");
        }
        assertThat(turnos.cantidad()).isZero();
        verify(interno, never()).buscarOCrearPaciente(any());

        String profesional = token(personas.porId(MEDICO).orElseThrow().email(), "PSIQUIATRA");
        assertThat(pedir(HttpMethod.POST, "/api/turnos/reservar", profesional, cuerpo).getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    void reserva_conLosDatosRecienCompletados_noDependeDeLaCopiaVieja() {
        personas.guardar(new ClienteInterno.PacienteMonolito(PACIENTE, 2, "PACIENTE", "martina@mail.com", "Martina", null, null, null, null,
                null, null, null, null, null, null, null, null, null, null, null, null, true).persona(false));
        when(interno.paciente(PACIENTE)).thenReturn(pacienteMonolito());

        assertThat(pedir(HttpMethod.POST, "/api/turnos/reservar", token("martina@mail.com", "PACIENTE"),
                reserva(LocalDate.now().plusDays(5), "09:00")).getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    void reserva_conElMonolitoCaido_503YNoQuedaNada() {
        when(interno.buscarOCrearPaciente(any())).thenThrow(new ResourceAccessException("caído"));

        ResponseEntity<String> r = pedir(HttpMethod.POST, "/api/turnos/reservar", token("martina@mail.com", "PACIENTE"), reserva(LocalDate.now().plusDays(5), "09:00"));

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat(turnos.cantidad()).isZero();
        assertThat(contar(Topicos.TURNOS_TURNO_RESERVADO_V1)).isZero();
    }

    @Test
    void reserva_deUnHorarioQueNoEstaLibre_409() {
        ResponseEntity<String> r = pedir(HttpMethod.POST, "/api/turnos/reservar", token("martina@mail.com", "PACIENTE"), reserva(LocalDate.now().plusDays(5), "09:10"));

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(r.getBody()).contains("El horario seleccionado ya no está disponible");
        verify(interno, never()).buscarOCrearPaciente(any());
    }

    // ------------------------------------------------------------------ pedidos simultáneos

    /** Los mandan todos a la vez y devuelve los códigos de respuesta. */
    private List<ResponseEntity<String>> aLaVez(List<Callable<ResponseEntity<String>>> pedidos) throws Exception {
        ExecutorService hilos = Executors.newFixedThreadPool(pedidos.size());
        try {
            List<ResponseEntity<String>> respuestas = new ArrayList<>();
            for (Future<ResponseEntity<String>> f : hilos.invokeAll(pedidos)) {
                respuestas.add(f.get());
            }
            return respuestas;
        } finally {
            hilos.shutdownNow();
        }
    }

    /** Identidad responde recién cuando llegaron todos: así todos pasaron el primer control antes de que alguno guarde. */
    private void identidadEsperaA(int pedidos) {
        CyclicBarrier todos = new CyclicBarrier(pedidos);
        when(interno.buscarOCrearPaciente(any())).thenAnswer(inv -> {
            todos.await(15, TimeUnit.SECONDS);
            Personas.Persona p = personas.porEmail(inv.<ClienteInterno.BuscarOCrearPaciente>getArgument(0).email()).orElseThrow();
            return new ClienteInterno.PacienteMonolito(p.id(), 3, "PACIENTE", p.email(), p.nombre(), "Paz", "+54 11 5555", "30111222",
                    null, null, null, "F", LocalDate.of(1990, 3, 7), null, "DNI", 30111222, null, null, null, null, null, true);
        });
    }

    private static List<Integer> codigos(List<ResponseEntity<String>> respuestas) {
        return respuestas.stream().map(r -> r.getStatusCode().value()).sorted().toList();
    }

    @Test
    void reservasSimultaneas_delMismoHorario_soloUnaQueda() throws Exception {
        int n = 8;
        identidadEsperaA(n);
        LocalDate fecha = LocalDate.now().plusDays(5);
        List<Callable<ResponseEntity<String>>> pedidos = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            String mail = "p" + i + "@mail.com";
            personas.guardar(persona(40L + i, "PACIENTE", "P" + i, mail));
            String cuerpo = reserva(fecha, "09:45").replace(" Martina@Mail.com ", mail);
            pedidos.add(() -> pedir(HttpMethod.POST, "/api/turnos/reservar", token(mail, "PACIENTE"), cuerpo));
        }

        assertThat(codigos(aLaVez(pedidos))).containsExactly(200, 409, 409, 409, 409, 409, 409, 409);
        assertThat(turnos.cantidad()).isEqualTo(1);
        assertThat(contar(Topicos.TURNOS_TURNO_RESERVADO_V1)).isEqualTo(1);
    }

    @Test
    void reservasSimultaneas_delMismoPaciente_soloUnaQueda() throws Exception {
        identidadEsperaA(5);
        List<Callable<ResponseEntity<String>>> pedidos = new ArrayList<>();
        for (int i = 0; i < 5; i++) {
            String cuerpo = reserva(LocalDate.now().plusDays(3 + i), "09:45");
            pedidos.add(() -> pedir(HttpMethod.POST, "/api/turnos/reservar", token("martina@mail.com", "PACIENTE"), cuerpo));
        }

        assertThat(codigos(aLaVez(pedidos))).containsExactly(200, 409, 409, 409, 409);
        assertThat(turnos.cantidad()).isEqualTo(1);
    }

    @Test
    void documentoPedidoVariasVecesALaVez_esUnoSolo_aunqueHayaUnTurnoActivo() throws Exception {
        turnoGuardado(50, Turno.CONFIRMADO, LocalDate.now().plusDays(4), LocalTime.of(9, 0), "APROBADO", LocalDateTime.now());
        identidadEsperaA(4);
        String cuerpo = reserva(LocalDate.now(), "09:00").replace("PARTICULAR", "CERTIFICADO");

        List<ResponseEntity<String>> r = aLaVez(Collections.nCopies(4,
                () -> pedir(HttpMethod.POST, "/api/turnos/reservar", token("martina@mail.com", "PACIENTE"), cuerpo)));

        assertThat(codigos(r)).containsExactly(200, 200, 200, 200);
        assertThat(turnos.cantidad()).isEqualTo(2);
        assertThat(contar(Topicos.TURNOS_TURNO_RESERVADO_V1)).isEqualTo(1);
        assertThat(contar(Topicos.TURNOS_DOCUMENTO_SOLICITADO_V1)).isZero();
        for (ResponseEntity<String> uno : r) {
            assertThat(mapper.readTree(uno.getBody()).get("turnoId")).isEqualTo(mapper.readTree(r.get(0).getBody()).get("turnoId"));
        }
    }

    @Test
    void reprogramacionesSimultaneas_alMismoHorario_soloUnaQueda() throws Exception {
        LocalDate destino = LocalDate.now().plusDays(9);
        List<Callable<ResponseEntity<String>>> pedidos = new ArrayList<>();
        for (int i = 0; i < 5; i++) {
            Turno t = turnoGuardado(50 + i, Turno.CONFIRMADO, LocalDate.now().plusDays(3 + i), LocalTime.of(9, 0), "APROBADO", LocalDateTime.now());
            pedidos.add(() -> reprogramar(t.id, destino.toString(), "10:00"));
        }

        assertThat(codigos(aLaVez(pedidos))).containsExactly(200, 409, 409, 409, 409);
        assertThat(turnos.delDia(MEDICO, destino)).hasSize(1);
    }

    @Test
    void cancelarVariasVecesALaVez_avisaUnaSola() throws Exception {
        turnoGuardado(50, Turno.CONFIRMADO, LocalDate.now().plusDays(6), LocalTime.of(9, 0), "APROBADO", LocalDateTime.now());

        List<ResponseEntity<String>> r = aLaVez(Collections.nCopies(5,
                () -> pedir(HttpMethod.POST, "/api/turnos/50/cancelar", token("martina@mail.com", "PACIENTE"), null)));

        assertThat(codigos(r)).containsOnly(200);
        assertThat(contar(Topicos.TURNOS_TURNO_CANCELADO_V1)).isEqualTo(1);
        assertThat(contar(Topicos.TURNOS_TURNO_ACTUALIZADO_V1)).isEqualTo(1);
    }

    // ------------------------------------------------------------------ validación de la reserva y la reprogramación

    private ResponseEntity<String> reprogramar(long id, String fecha, String hora) {
        return pedir(HttpMethod.PUT, "/api/turnos/" + id + "/reprogramar?fecha=" + fecha + "&hora=" + hora,
                token("lucia@mail.com", "PSIQUIATRA"), null);
    }

    @Test
    void reservaIncompleta_400ConElCampo_yNoLlegaAIdentidad() {
        String completa = reserva(LocalDate.now().plusDays(5), "09:45");
        String sesion = token("martina@mail.com", "PACIENTE");
        Map<String, String> casos = Map.of(
                completa.replaceAll("\"fecha\":\"[^\"]*\",", ""), "fecha",
                completa.replaceAll("\"hora\":\"[^\"]*\",", ""), "hora",
                completa.replaceAll("\"emailPaciente\":\"[^\"]*\",", ""), "mail",
                completa.replace("09:45:00", "99:99"), "hora",
                completa.replaceAll("\"fecha\":\"[^\"]*\"", "\"fecha\":\"ayer\""), "fecha",
                completa.replace("}", ",\"metadataAfiliado\":\"" + "9".repeat(101) + "\"}"), "afiliado");
        casos.forEach((cuerpo, campo) -> {
            ResponseEntity<String> r = pedir(HttpMethod.POST, "/api/turnos/reservar", sesion, cuerpo);
            assertThat(r.getStatusCode()).as(cuerpo).isEqualTo(HttpStatus.BAD_REQUEST);
            assertThat(r.getBody()).contains(campo);
        });
        assertThat(turnos.cantidad()).isZero();
        verify(interno, never()).buscarOCrearPaciente(any());
    }

    @Test
    void reservaSinTipo_esParticular() {
        ResponseEntity<String> r = pedir(HttpMethod.POST, "/api/turnos/reservar", token("martina@mail.com", "PACIENTE"),
                reserva(LocalDate.now().plusDays(5), "09:45").replace("\"tipo\":\"PARTICULAR\",", ""));
        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(turnos.delDia(MEDICO, LocalDate.now().plusDays(5)).get(0).tipo).isEqualTo("PARTICULAR");
    }

    @Test
    void reservaConElMailDeOtro_403_salvoElProfesionalEnSuAgenda() {
        String cuerpo = reserva(LocalDate.now().plusDays(5), "09:45");
        personas.guardar(persona(31L, "PACIENTE", "Otro", "otro@mail.com"));
        personas.guardar(persona(17L, "PSIQUIATRA", "Dr. Otro", "otro.dr@mail.com"));

        assertThat(pedir(HttpMethod.POST, "/api/turnos/reservar", token("otro@mail.com", "PACIENTE"), cuerpo).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(pedir(HttpMethod.POST, "/api/turnos/reservar", token("otro.dr@mail.com", "PSIQUIATRA"), cuerpo).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);
        verify(interno, never()).buscarOCrearPaciente(any());
        assertThat(pedir(HttpMethod.POST, "/api/turnos/reservar", token("lucia@mail.com", "PSIQUIATRA"), cuerpo).getStatusCode())
                .isEqualTo(HttpStatus.OK);
    }

    @Test
    void reservaDeUnServicioOcultoOInexistente_409() {
        profesionales.reemplazarTarifas(MEDICO, List.of(
                new TarifasProfesionalData.Tarifa("particular", "Particular", new BigDecimal("60000"), true, false, null, null, null, true, false),
                new TarifasProfesionalData.Tarifa("terapia", "Terapia", new BigDecimal("1"), false, false, null, null, null, true, false),
                new TarifasProfesionalData.Tarifa("sobreturno", "Sobreturno", new BigDecimal("1"), false, false, null, null, null, true, false)));
        String base = reserva(LocalDate.now().plusDays(5), "09:45");
        for (String cuerpo : List.of(base.replace("PARTICULAR", "SOBRETUNO"), base.replace("PARTICULAR", "CERTIFICADO"),
                base.replace("PARTICULAR", "RECETA"), base.replace("}", ",\"servicioId\":\"terapia\"}"),
                base.replace("}", ",\"servicioId\":\"no-existe\"}"))) {
            ResponseEntity<String> r = pedir(HttpMethod.POST, "/api/turnos/reservar", token("martina@mail.com", "PACIENTE"), cuerpo);
            assertThat(r.getStatusCode()).as(cuerpo).isEqualTo(HttpStatus.CONFLICT);
            assertThat(r.getBody()).contains("no ofrece ese servicio");
        }
        assertThat(turnos.cantidad()).isZero();
        verify(interno, never()).buscarOCrearPaciente(any());
    }

    @Test
    void reprogramar_soloAUnHorarioFuturoLibreYDeSuAgenda() {
        LocalDate fecha = LocalDate.now().plusDays(6);
        turnoGuardado(50, Turno.CONFIRMADO, fecha, LocalTime.of(9, 0), "APROBADO", LocalDateTime.now());
        turnoGuardado(51, Turno.CONFIRMADO, fecha, LocalTime.of(10, 30), "APROBADO", LocalDateTime.now());
        turnoGuardado(52, Turno.CANCELADO, fecha, LocalTime.of(11, 15), null, LocalDateTime.now());
        turnoGuardado(53, Turno.CONFIRMADO, LocalDate.now().minusDays(1), LocalTime.of(9, 0), "APROBADO", LocalDateTime.now());

        assertThat(reprogramar(50, LocalDate.now().minusDays(2).toString(), "10:00").getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        for (String[] malo : new String[][]{{fecha.toString(), "09"}, {"cualquiera", "10:00"}, {"", "10:00"}, {fecha.toString(), ""}}) {
            assertThat(reprogramar(50, malo[0], malo[1]).getStatusCode()).as(malo[0] + " " + malo[1]).isEqualTo(HttpStatus.BAD_REQUEST);
        }
        for (String hora : List.of("03:00", "11:30", "23:30", "10:00")) {
            assertThat(reprogramar(50, fecha.toString(), hora).getStatusCode()).as(hora).isEqualTo(HttpStatus.CONFLICT);
        }
        assertThat(reprogramar(52, fecha.toString(), "11:15").getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(reprogramar(53, fecha.toString(), "11:15").getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(contar(Topicos.TURNOS_TURNO_REPROGRAMADO_V1)).isZero();

        // Se corre media hora sobre su propio horario: no se pisa a sí mismo.
        assertThat(reprogramar(50, fecha.toString(), "09:30").getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(turnos.porId(50L).orElseThrow().horaInicio).isEqualTo(LocalTime.of(9, 30));
    }

    @Test
    void activos_cuentaLosTurnosDeAgendaVigentesDelPacienteYDelProfesional() {
        turnoGuardado(50, Turno.CONFIRMADO, LocalDate.now(), LocalTime.of(9, 0), "APROBADO", LocalDateTime.now());
        turnoGuardado(51, Turno.PENDIENTE_PAGO, LocalDate.now().plusDays(6), LocalTime.of(9, 0), null, LocalDateTime.now());
        turnoGuardado(52, Turno.CANCELADO, LocalDate.now().plusDays(6), LocalTime.of(9, 0), null, LocalDateTime.now());
        turnoGuardado(53, Turno.CONFIRMADO, LocalDate.now().minusDays(1), LocalTime.of(9, 0), "APROBADO", LocalDateTime.now());
        turnoGuardado(54, Turno.CONFIRMADO, LocalDate.now().plusDays(6), LocalTime.of(9, 0), "APROBADO", LocalDateTime.now());
        jdbc.update("UPDATE turno SET ocupa_agenda = false WHERE id = 54");
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(new ServiceJwt(CLAVE_SERVICIO).emitirToken("identidad"));

        for (long[] caso : new long[][]{{PACIENTE, 2}, {MEDICO, 2}, {999, 0}}) {
            assertThat(http.exchange("/internal/turnos/activos?usuarioId=" + caso[0], HttpMethod.GET, new HttpEntity<>(headers), String.class)
                    .getBody()).isEqualTo("{\"cantidad\":" + caso[1] + "}");
        }
        assertThat(pedir(HttpMethod.GET, "/internal/turnos/activos?usuarioId=1", null, null).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    // ------------------------------------------------------------------ pagos

    @Test
    void pagoAprobado_porEventoConfirmaElTurno() throws Exception {
        Turno t = turnoGuardado(50, Turno.PENDIENTE_PAGO, LocalDate.now().plusDays(4), LocalTime.of(10, 30), null, LocalDateTime.now());

        rabbit.send(RabbitMQConstantes.EXCHANGE_EVENTOS, Topicos.PAGOS_PAGO_APROBADO_V1, MessageBuilder
                .withBody(mapper.writeValueAsBytes(EventEnvelope.<PagoAprobadoData>builder().eventId(UUID.randomUUID())
                        .eventType("pagos.pago.aprobado").producer("pagos").aggregateType("pago").aggregateId("9").aggregateVersion(1)
                        .data(new PagoAprobadoData(9L, t.id, "mp-9", new BigDecimal("60000"), "mercadopago")).build()))
                .setContentType("application/json").build());

        esperar(() -> Turno.CONFIRMADO.equals(turnos.porId(t.id).orElseThrow().estado));
        Turno confirmado = turnos.porId(t.id).orElseThrow();
        assertThat(confirmado.pagoEstado).isEqualTo("APROBADO");
        assertThat(confirmado.pagoTransactionId).isEqualTo("mp-9");
        assertThat(confirmado.version).isEqualTo(6);
        JsonNode data = evento(Topicos.TURNOS_TURNO_CONFIRMADO_V1).get("data");
        assertThat(data.get("tipoLabel").asText()).isEqualTo("Consulta particular");
        assertThat(data.get("origen").asText()).isEqualTo("PAGO");
        assertThat(evento(Topicos.TURNOS_TURNO_ACTUALIZADO_V1).get("data").get("pagoEstado").asText()).isEqualTo("APROBADO");
    }

    @Test
    void pagoDeUnTurnoVencido_conElHorarioTomadoSeReembolsa_yConElHorarioLibreSeConfirma() throws Exception {
        LocalDate fecha = LocalDate.now().plusDays(4);
        Turno vencido = turnoGuardado(60, Turno.CANCELADO, fecha, LocalTime.of(9, 0), null, LocalDateTime.now().minusMinutes(20));
        canceladoPor(vencido, "SISTEMA");
        turnoGuardado(61, Turno.CONFIRMADO, fecha, LocalTime.of(9, 0), "APROBADO", LocalDateTime.now().minusMinutes(10));
        Turno libre = turnoGuardado(62, Turno.CANCELADO, fecha, LocalTime.of(11, 15), null, LocalDateTime.now().minusMinutes(20));
        canceladoPor(libre, "SISTEMA");

        cobros.pagoAprobado(new PagoAprobadoData(1L, vencido.id, "mp-v", new BigDecimal("60000"), "mercadopago"));
        cobros.pagoAprobado(new PagoAprobadoData(2L, libre.id, "mp-l", new BigDecimal("60000"), "mercadopago"));

        Turno reembolsado = turnos.porId(vencido.id).orElseThrow();
        assertThat(reembolsado.estado).isEqualTo(Turno.CANCELADO);
        assertThat(reembolsado.pagoEstado).isEqualTo("APROBADO");
        JsonNode cancelado = evento(Topicos.TURNOS_TURNO_CANCELADO_V1).get("data");
        assertThat(cancelado.get("turnoId").asLong()).isEqualTo(60);
        assertThat(cancelado.get("canceladoPor").asText()).isEqualTo("SISTEMA");
        assertThat(cancelado.get("correspondeReembolso").asBoolean()).isTrue();
        assertThat(cancelado.get("resultadoReembolso").asText()).isEqualTo("EN_PROCESO");
        assertThat(turnos.porId(libre.id).orElseThrow().estado).isEqualTo(Turno.CONFIRMADO);
    }

    /** Un turno sin pagar de las 9:00 y otro ya confirmado: qué pasa al acreditarse el pago del primero (D16). */
    @ParameterizedTest
    @CsvSource({
            "SOBRETUNO,  PARTICULAR, 09:15, CONFIRMADO",
            "PARTICULAR, SOBRETUNO,  09:15, CONFIRMADO",
            "SOBRETUNO,  SOBRETUNO,  09:15, CONFIRMADO",
            "SOBRETUNO,  PARTICULAR, 09:00, CANCELADO",
            "PARTICULAR, SOBRETUNO,  09:00, CANCELADO",
            "PARTICULAR, PARTICULAR, 09:15, CANCELADO"})
    void pagoConOtroTurnoEncimado_unSobreturnoSoloChocaALaMismaHora(String tipo, String tipoOtro, LocalTime horaOtro, String queda) {
        LocalDate fecha = LocalDate.now().plusDays(4);
        Turno pagado = turnoGuardado(63, Turno.PENDIENTE_PAGO, fecha, LocalTime.of(9, 0), null, LocalDateTime.now());
        Turno otro = turnoGuardado(64, Turno.CONFIRMADO, fecha, horaOtro, "APROBADO", LocalDateTime.now());
        jdbc.update("UPDATE turno SET tipo = ? WHERE id = ?", tipo, pagado.id);
        jdbc.update("UPDATE turno SET tipo = ? WHERE id = ?", tipoOtro, otro.id);

        pagar(pagado, "mp-63");

        assertThat(turnos.porId(pagado.id).orElseThrow().estado).isEqualTo(queda);
        assertThat(contar(Topicos.TURNOS_TURNO_CANCELADO_V1)).isEqualTo("CANCELADO".equals(queda) ? 1 : 0);
        assertThat(turnos.porId(otro.id).orElseThrow().estado).isEqualTo(Turno.CONFIRMADO);
    }

    private void canceladoPor(Turno t, String quien) {
        jdbc.update("UPDATE turno SET cancelado_por = ? WHERE id = ?", quien, t.id);
    }

    private void pagar(Turno t, String mpPaymentId) {
        cobros.pagoAprobado(new PagoAprobadoData(1L, t.id, mpPaymentId, t.precio, "mercadopago"));
    }

    private Callable<ResponseEntity<String>> pago(Turno t, String mpPaymentId) {
        return () -> {
            pagar(t, mpPaymentId);
            return ResponseEntity.ok().build();
        };
    }

    private List<String> sobrantes() {
        return jdbc.queryForList("SELECT payload->'data'->>'mpPaymentId' FROM outbox WHERE topic = 'turnos.pago.sobrante.v1' ORDER BY id",
                String.class);
    }

    @Test
    void pagosDistintosALaVez_unoEsElDelTurnoYLosDemasSeDevuelven() throws Exception {
        for (boolean agenda : new boolean[]{true, false}) {
            jdbc.update("DELETE FROM outbox");
            Turno t = turnoGuardado(agenda ? 50 : 51, Turno.PENDIENTE_PAGO, LocalDate.now().plusDays(4), LocalTime.of(9, 0), null, LocalDateTime.now());
            jdbc.update("UPDATE turno SET ocupa_agenda = ? WHERE id = ?", agenda, t.id);

            aLaVez(List.of(pago(t, "mp-a"), pago(t, "mp-b"), pago(t, "mp-c")));

            Turno confirmado = turnos.porId(t.id).orElseThrow();
            assertThat(confirmado.estado).isEqualTo(Turno.CONFIRMADO);
            List<String> todos = new ArrayList<>(sobrantes());
            assertThat(todos).hasSize(2).doesNotContain(confirmado.pagoTransactionId);
            todos.add(confirmado.pagoTransactionId);
            assertThat(todos).containsExactlyInAnyOrder("mp-a", "mp-b", "mp-c");
            assertThat(contar(Topicos.TURNOS_TURNO_CONFIRMADO_V1)).isEqualTo(1);
            assertThat(contar(Topicos.TURNOS_TURNO_CANCELADO_V1)).isZero();
        }
    }

    @Test
    void elMismoAvisoDiezVeces_confirmaUnaSolaVezYNoDevuelveNada() throws Exception {
        Turno t = turnoGuardado(50, Turno.PENDIENTE_PAGO, LocalDate.now().plusDays(4), LocalTime.of(9, 0), null, LocalDateTime.now());

        aLaVez(Collections.nCopies(10, pago(t, "mp-a")));

        assertThat(contar(Topicos.TURNOS_TURNO_CONFIRMADO_V1)).isEqualTo(1);
        assertThat(sobrantes()).isEmpty();
    }

    @Test
    void elReembolsoDelPagoDeMas_noCambiaElTurno_yElDelTurnoSi() {
        Turno t = turnoGuardado(50, Turno.CONFIRMADO, LocalDate.now().plusDays(4), LocalTime.of(9, 0), "APROBADO", LocalDateTime.now());

        cobros.reembolsado(new ReembolsoRealizadoData(1L, 2L, t.id, BigDecimal.TEN, "x", PACIENTE, MEDICO, null, null, true, "mp-otro", true, null));
        assertThat(turnos.porId(t.id).orElseThrow()).satisfies(igual -> {
            assertThat(igual.estado).isEqualTo(Turno.CONFIRMADO);
            assertThat(igual.pagoEstado).isEqualTo("APROBADO");
            assertThat(igual.version).isEqualTo(5);
        });

        cobros.reembolsado(new ReembolsoRealizadoData(1L, 1L, t.id, BigDecimal.TEN, "x", PACIENTE, MEDICO, null, null, true, "mp-50", null, null));
        assertThat(turnos.porId(t.id).orElseThrow().pagoEstado).isEqualTo("REEMBOLSADO");
    }

    @Test
    void pagoTrasUnaCancelacion_seDevuelveYElTurnoSigueCancelado() {
        LocalDate fecha = LocalDate.now().plusDays(6);
        String paciente = token("martina@mail.com", "PACIENTE");
        Turno sinPagar = turnoGuardado(50, Turno.PENDIENTE_PAGO, fecha, LocalTime.of(9, 0), null, LocalDateTime.now());
        Turno pago = turnoGuardado(51, Turno.CONFIRMADO, fecha, LocalTime.of(9, 45), "APROBADO", LocalDateTime.now());
        Turno viejo = turnoGuardado(52, Turno.CANCELADO, fecha, LocalTime.of(10, 30), null, LocalDateTime.now());
        // Venció solo y después lo canceló el paciente: vale lo que hizo la persona.
        Turno vencido = turnoGuardado(53, Turno.PENDIENTE_PAGO, fecha, LocalTime.of(11, 15), null, LocalDateTime.now().minusMinutes(6));
        programadas.vencerReservas();
        for (Turno t : List.of(sinPagar, pago, vencido)) {
            assertThat(pedir(HttpMethod.POST, "/api/turnos/" + t.id + "/cancelar", paciente, null).getStatusCode()).isEqualTo(HttpStatus.OK);
        }
        cobros.reembolsado(new ReembolsoRealizadoData(1L, 1L, pago.id, BigDecimal.TEN, "x", PACIENTE, MEDICO, null, null, true, "mp-51", null, null));

        for (Turno t : List.of(sinPagar, pago, viejo, vencido)) {
            pagar(t, "nuevo-" + t.id);
            assertThat(turnos.porId(t.id).orElseThrow().estado).isEqualTo(Turno.CANCELADO);
        }

        assertThat(sobrantes()).containsExactly("nuevo-50", "nuevo-51", "nuevo-52", "nuevo-53");
        assertThat(turnos.porId(pago.id).orElseThrow().pagoEstado).isEqualTo("REEMBOLSADO");
        assertThat(contar(Topicos.TURNOS_TURNO_CONFIRMADO_V1)).isZero();
    }

    @Test
    void pagoTrasElVencimientoOElAbandono_confirmaSiSigueLibreYEsFuturo() {
        LocalDate fecha = LocalDate.now().plusDays(4);
        Turno vencido = turnoGuardado(50, Turno.PENDIENTE_PAGO, fecha, LocalTime.of(9, 0), null, LocalDateTime.now().minusMinutes(6));
        Turno pasado = turnoGuardado(52, Turno.PENDIENTE_PAGO, LocalDate.now().minusDays(1), LocalTime.of(9, 0), null, LocalDateTime.now().minusDays(2));
        programadas.vencerReservas();
        Turno abandonado = turnoGuardado(51, Turno.PENDIENTE_PAGO, fecha, LocalTime.of(9, 45), null, LocalDateTime.now());
        pedir(HttpMethod.POST, "/api/turnos/51/abandonar-pago?token=" + abandonado.tokenReserva, null, null);

        for (Turno t : List.of(vencido, abandonado, pasado)) {
            pagar(t, "mp-" + t.id);
        }

        assertThat(turnos.porId(50L).orElseThrow().estado).isEqualTo(Turno.CONFIRMADO);
        assertThat(turnos.porId(50L).orElseThrow().canceladoPor).isNull();
        assertThat(turnos.porId(51L).orElseThrow().estado).isEqualTo(Turno.CONFIRMADO);
        assertThat(turnos.porId(52L).orElseThrow().estado).isEqualTo(Turno.CANCELADO);
        assertThat(contar(Topicos.TURNOS_TURNO_CANCELADO_V1)).isEqualTo(1);
    }

    @Test
    void pagosTardiosDelMismoHorarioALaVez_soloUnoQuedaConfirmado() throws Exception {
        LocalDate fecha = LocalDate.now().plusDays(4);
        List<Callable<ResponseEntity<String>>> pagos = new ArrayList<>();
        for (int i = 0; i < 6; i++) {
            Turno t = turnoGuardado(50 + i, i % 2 == 0 ? Turno.CANCELADO : Turno.PENDIENTE_PAGO, fecha, LocalTime.of(9, 0), null,
                    LocalDateTime.now().minusMinutes(20));
            canceladoPor(t, i % 2 == 0 ? "SISTEMA" : null);
            pagos.add(pago(t, "mp-" + t.id));
        }

        aLaVez(pagos);

        assertThat(jdbc.queryForObject("SELECT count(*) FROM turno WHERE estado = 'CONFIRMADO'", Long.class)).isEqualTo(1);
        assertThat(contar(Topicos.TURNOS_TURNO_CANCELADO_V1)).isEqualTo(5);
    }

    @Test
    void pagoTardioYReservaDelMismoHorarioALaVez_soloUnoSeLoQueda() throws Exception {
        LocalDate fecha = LocalDate.now().plusDays(5);
        personas.guardar(persona(31L, "PACIENTE", "Otra", "otra@mail.com"));
        for (int i = 0; i < 10; i++) {
            jdbc.update("DELETE FROM turno_historial");
            jdbc.update("DELETE FROM turno");
            Turno t = turnoGuardado(50, Turno.CANCELADO, fecha, LocalTime.of(9, 0), null, LocalDateTime.now().minusMinutes(20));
            jdbc.update("UPDATE turno SET cancelado_por = 'SISTEMA', paciente_id = 31 WHERE id = 50");

            aLaVez(List.of(pago(t, "mp-50"), () -> pedir(HttpMethod.POST, "/api/turnos/reservar", token("martina@mail.com", "PACIENTE"),
                    reserva(fecha, "09:00"))));

            assertThat(turnos.delDia(MEDICO, fecha)).hasSize(1);
        }
    }

    // ------------------------------------------------------------------ cancelación

    @Test
    void cancelar_conLaPoliticaDe48Horas() throws Exception {
        Turno lejos = turnoGuardado(70, Turno.CONFIRMADO, LocalDate.now().plusDays(6), LocalTime.of(9, 0), "APROBADO", LocalDateTime.now());
        Turno cerca = turnoGuardado(71, Turno.CONFIRMADO, LocalDate.now().plusDays(1), LocalTime.of(9, 0), "APROBADO", LocalDateTime.now());
        Turno delProfesional = turnoGuardado(72, Turno.CONFIRMADO, LocalDate.now().plusDays(1), LocalTime.of(10, 30), "APROBADO",
                LocalDateTime.now());

        assertThat(pedir(HttpMethod.POST, "/api/turnos/" + lejos.id + "/cancelar", token("martina@mail.com", "PACIENTE"), null)
                .getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(evento(Topicos.TURNOS_TURNO_CANCELADO_V1).get("data").get("resultadoReembolso").asText()).isEqualTo("EN_PROCESO");

        pedir(HttpMethod.POST, "/api/turnos/" + cerca.id + "/cancelar", token("martina@mail.com", "PACIENTE"), null);
        JsonNode sinReembolso = evento(Topicos.TURNOS_TURNO_CANCELADO_V1).get("data");
        assertThat(sinReembolso.get("resultadoReembolso").asText()).isEqualTo("SIN_REEMBOLSO");
        assertThat(sinReembolso.get("canceladoPor").asText()).isEqualTo("PACIENTE");

        pedir(HttpMethod.POST, "/api/turnos/" + delProfesional.id + "/cancelar", token("lucia@mail.com", "PSIQUIATRA"), null);
        JsonNode porProfesional = evento(Topicos.TURNOS_TURNO_CANCELADO_V1).get("data");
        assertThat(porProfesional.get("canceladoPor").asText()).isEqualTo("PROFESIONAL");
        assertThat(porProfesional.get("resultadoReembolso").asText()).isEqualTo("EN_PROCESO");

        assertThat(pedir(HttpMethod.POST, "/api/turnos/" + lejos.id + "/cancelar", null, null).getStatusCode())
                .isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void cancelarAsistenciaYReprogramar_soloElDuenioDelTurno() {
        personas.guardar(persona(31L, "PACIENTE", "Otro", "otro@mail.com"));
        personas.guardar(persona(17L, "PSIQUIATRA", "Dr. Otro", "otro.dr@mail.com"));
        Turno t = turnoGuardado(75, Turno.CONFIRMADO, LocalDate.now().plusDays(6), LocalTime.of(9, 0), "APROBADO", LocalDateTime.now());

        assertThat(pedir(HttpMethod.POST, "/api/turnos/" + t.id + "/cancelar", token("otro@mail.com", "PACIENTE"), null)
                .getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(pedir(HttpMethod.PUT, "/api/turnos/" + t.id + "/asistencia?asistencia=LLEGO", token("otro.dr@mail.com", "PSIQUIATRA"), null)
                .getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(pedir(HttpMethod.PUT, "/api/turnos/" + t.id + "/reprogramar?fecha=" + LocalDate.now().plusDays(7) + "&hora=10:30",
                token("otro.dr@mail.com", "PSIQUIATRA"), null).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(turnos.porId(t.id).orElseThrow().estado).isEqualTo(Turno.CONFIRMADO);

        assertThat(pedir(HttpMethod.PUT, "/api/turnos/" + t.id + "/asistencia?asistencia=LLEGO", token("lucia@mail.com", "PSIQUIATRA"), null)
                .getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(turnos.porId(t.id).orElseThrow().asistencia).isEqualTo("LLEGO");
        assertThat(pedir(HttpMethod.PUT, "/api/turnos/" + t.id + "/reprogramar?fecha=" + LocalDate.now().plusDays(7) + "&hora=10:30",
                token("lucia@mail.com", "PSIQUIATRA"), null).getStatusCode()).isEqualTo(HttpStatus.OK);
        Turno cambiado = turnos.porId(t.id).orElseThrow();
        assertThat(cambiado.asistencia).isEqualTo("ESPERANDO");
        assertThat(cambiado.horaInicio).isEqualTo(LocalTime.of(10, 30));
    }

    @Test
    void abandonarPago_soloConElTokenDeLaReserva() {
        Turno t = turnoGuardado(80, Turno.PENDIENTE_PAGO, LocalDate.now().plusDays(3), LocalTime.of(9, 0), null, LocalDateTime.now());

        assertThat(pedir(HttpMethod.POST, "/api/turnos/80/abandonar-pago?token=otro", null, null).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(pedir(HttpMethod.POST, "/api/turnos/80/abandonar-pago?token=" + t.tokenReserva, null, null).getStatusCode())
                .isEqualTo(HttpStatus.OK);
        assertThat(turnos.porId(80L).orElseThrow().estado).isEqualTo(Turno.CANCELADO);
    }

    // ------------------------------------------------------------------ agenda del profesional y del paciente

    @Test
    void misTurnos_delProfesionalYDelPaciente() throws Exception {
        turnoGuardado(90, Turno.CONFIRMADO, LocalDate.now().plusDays(2), LocalTime.of(9, 0), "APROBADO", LocalDateTime.now());

        ResponseEntity<String> profesional = pedir(HttpMethod.GET, "/api/medicos/turnos", token("lucia@mail.com", "PSIQUIATRA"), null);
        assertThat(profesional.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode turno = mapper.readTree(profesional.getBody()).get(0);
        assertThat(turno.get("patientName").asText()).isEqualTo("Martina");
        assertThat(turno.get("status").asText()).isEqualTo("confirmed");
        assertThat(turno.get("horaInicio").asText()).isEqualTo("09:00");
        assertThat(turno.get("patientInfo").get("dni").asText()).isEqualTo("30111222");
        assertThat(turno.get("patientInfo").get("fechaNacimiento").asText()).isEqualTo("1990-03-07");
        assertThat(turno.get("patientInfo").get("datosOfuscado").asText()).isEqualTo("N");

        ResponseEntity<String> paciente = pedir(HttpMethod.GET, "/api/pacientes/me/turnos", token("martina@mail.com", "PACIENTE"), null);
        JsonNode suyo = mapper.readTree(paciente.getBody()).get(0);
        assertThat(suyo.get("patientName").asText()).isEqualTo("Dra. Lucía");
        assertThat(suyo.get("domicilioAtencion").asText()).isEqualTo("Av. Corrientes 1234");

        assertThat(pedir(HttpMethod.GET, "/api/medicos/turnos", token("martina@mail.com", "PACIENTE"), null).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);
    }

    @Test
    void documentoEnviado_loMandaNotificacionesYQuedaMarcado() throws Exception {
        Turno doc = turnoGuardado(95, Turno.CONFIRMADO, LocalDate.now(), LocalTime.of(8, 0), "APROBADO", LocalDateTime.now());
        jdbc.update("UPDATE turno SET ocupa_agenda = false, servicio_id = 'certificado' WHERE id = 95");

        ResponseEntity<String> r = pedir(HttpMethod.POST, "/api/turnos/95/documento-enviado", token("lucia@mail.com", "PSIQUIATRA"),
                "{\"archivoData\":\"data:application/pdf;base64,JVBERi0=\",\"archivoNombre\":\"certificado.pdf\"}");

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.OK);
        verify(interno).enviarDocumento(new ClienteInterno.DocumentoAdjunto("martina@mail.com", "Martina", "Dra. Lucía", "Certificado",
                "data:application/pdf;base64,JVBERi0=", "certificado.pdf"));
        assertThat(turnos.porId(doc.id).orElseThrow().documentoEnviado).isTrue();
        JsonNode enviado = evento(Topicos.TURNOS_DOCUMENTO_ENVIADO_V1);
        assertThat(enviado.get("aggregateType").asText()).isEqualTo("turno");
        assertThat(enviado.get("data").get("origen").asText()).isEqualTo("ADJUNTO");

        // Ya enviado: no sale otro mail.
        assertThat(pedir(HttpMethod.POST, "/api/turnos/95/documento-enviado", token("lucia@mail.com", "PSIQUIATRA"),
                "{\"archivoData\":\"data:application/pdf;base64,JVBERi0=\",\"archivoNombre\":\"certificado.pdf\"}").getStatusCode())
                .isEqualTo(HttpStatus.CONFLICT);
        verify(interno).enviarDocumento(any());
        assertThat(contar(Topicos.TURNOS_DOCUMENTO_ENVIADO_V1)).isEqualTo(1);
    }

    // ------------------------------------------------------------------ tareas programadas

    @Test
    void vencimientoYRecordatorio() throws Exception {
        turnoGuardado(100, Turno.PENDIENTE_PAGO, LocalDate.now().plusDays(3), LocalTime.of(9, 0), null, LocalDateTime.now().minusMinutes(6));
        turnoGuardado(101, Turno.CONFIRMADO, LocalDate.now().plusDays(2), LocalTime.of(10, 30), "APROBADO", LocalDateTime.now());

        programadas.vencerReservas();
        programadas.recordatorios();

        assertThat(turnos.porId(100L).orElseThrow().estado).isEqualTo(Turno.CANCELADO);
        assertThat(contar(Topicos.TURNOS_TURNO_EXPIRADO_V1)).isEqualTo(1);
        Turno recordado = turnos.porId(101L).orElseThrow();
        assertThat(recordado.confirmacionAsistenciaEmailEnviado).isTrue();
        assertThat(recordado.tokenConfirmacionAsistencia).isNotBlank();
        assertThat(evento(Topicos.TURNOS_RECORDATORIO_PROGRAMADO_V1).get("data").get("modalidad").asText()).isEqualTo("Online (videollamada)");

        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(new ServiceJwt(CLAVE_SERVICIO).emitirToken("notificaciones"));
        ResponseEntity<String> enlaces = http.exchange("/internal/turnos/turnos/101/enlaces-asistencia", HttpMethod.GET,
                new HttpEntity<>(headers), String.class);
        Contratos.mismaForma("internas/turnos/enlaces-asistencia.json", enlaces.getBody());
        assertThat(enlaces.getBody()).contains("https://tranqui.test/api/turnos/101/confirmar-asistencia?token="
                + recordado.tokenConfirmacionAsistencia);

        ResponseEntity<String> pagina = pedir(HttpMethod.GET, "/api/turnos/101/confirmar-asistencia?token="
                + recordado.tokenConfirmacionAsistencia, null, null);
        assertThat(pagina.getBody()).contains("¡Asistencia confirmada!");
        assertThat(contar(Topicos.TURNOS_ASISTENCIA_CONFIRMADA_V1)).isEqualTo(1);
    }

    // ------------------------------------------------------------------ embudo web

    private static final String SESION = "11111111-2222-4333-8444-555555555555";

    private HttpStatus eventoWeb(String evento, Object profesional, String fuente, String campania, String dispositivo) {
        return (HttpStatus) pedir(HttpMethod.POST, "/api/eventos-web", null, "{\"sesion\":\"" + SESION + "\",\"evento\":\"" + evento
                + "\",\"profesionalId\":" + profesional + ",\"fuente\":\"" + fuente + "\",\"campania\":" + campania
                + ",\"dispositivo\":\"" + dispositivo + "\"}").getStatusCode();
    }

    private Turno reservarConSesion(LocalDate fecha, String sesion) throws Exception {
        String cuerpo = reserva(fecha, "09:00").replace("}", ",\"sesionWeb\":\"" + sesion + "\"}");
        ResponseEntity<String> r = pedir(HttpMethod.POST, "/api/turnos/reservar", token("martina@mail.com", "PACIENTE"), cuerpo);
        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.OK);
        return turnos.porId(mapper.readTree(r.getBody()).get("turnoId").asLong()).orElseThrow();
    }

    private List<String> eventosWeb() {
        return jdbc.queryForList("SELECT evento FROM evento_web WHERE sesion_id = CAST(? AS uuid) ORDER BY id", String.class, SESION);
    }

    private long vinculados() {
        return jdbc.queryForObject("SELECT count(*) FROM turno WHERE sesion_web IS NOT NULL", Long.class);
    }

    @Test
    void embudo_recorridoCompleto_unaVezCadaEvento_yAlRetirarElPermisoSeBorra() throws Exception {
        embudo.permiso(PACIENTE, true);
        for (int i = 0; i < 2; i++) {
            assertThat(eventoWeb("visita", null, "instagram", "\"promo_1\"", "celular")).isEqualTo(HttpStatus.NO_CONTENT);
            assertThat(eventoWeb("perfil_visto", MEDICO, "instagram", null, "celular")).isEqualTo(HttpStatus.NO_CONTENT);
            assertThat(eventoWeb("clic_reservar", MEDICO, "instagram", null, "celular")).isEqualTo(HttpStatus.NO_CONTENT);
        }
        // Un profesional que no existe no se guarda.
        assertThat(eventoWeb("perfil_visto", 999, "directo", null, "celular")).isEqualTo(HttpStatus.NO_CONTENT);
        Turno t = reservarConSesion(LocalDate.now().plusDays(5), SESION);
        pagar(t, "mp-1");
        pagar(t, "mp-1");
        pagar(t, "mp-2");

        assertThat(eventosWeb()).containsExactly("visita", "perfil_visto", "clic_reservar", "turno_reservado", "pago_realizado");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM evento_web WHERE turno_id = ? AND profesional_id = ?", Long.class, t.id, MEDICO))
                .isEqualTo(2);

        assertThat(embudo.permiso(PACIENTE, false)).isTrue();
        assertThat(eventosWeb()).isEmpty();
        assertThat(vinculados()).isZero();
        assertThat(turnos.porId(t.id).orElseThrow().estado).isEqualTo(Turno.CONFIRMADO);
        assertThat(embudo.permiso(9999L, true)).isFalse();
    }

    @Test
    void embudo_sinPermisoOConSesionInvalida_reservaYPagaSinDejarNada() throws Exception {
        Turno t = reservarConSesion(LocalDate.now().plusDays(5), SESION);
        pagar(t, "mp-1");
        assertThat(turnos.porId(t.id).orElseThrow().estado).isEqualTo(Turno.CONFIRMADO);
        jdbc.update("DELETE FROM turno_historial");
        jdbc.update("DELETE FROM turno");
        embudo.permiso(PACIENTE, true);
        reservarConSesion(LocalDate.now().plusDays(6), "no-es-un-uuid");
        assertThat(eventosWeb()).isEmpty();
        assertThat(vinculados()).isZero();
    }

    @Test
    void embudo_siFallaLaTabla_seReservaYSePagaIgual() throws Exception {
        embudo.permiso(PACIENTE, true);
        jdbc.execute("ALTER TABLE evento_web RENAME TO evento_web_rota");
        try {
            Turno t = reservarConSesion(LocalDate.now().plusDays(5), SESION);
            assertThat(vinculados()).isZero();
            jdbc.update("UPDATE turno SET sesion_web = CAST(? AS uuid) WHERE id = ?", SESION, t.id);
            pagar(t, "mp-1");
            assertThat(turnos.porId(t.id).orElseThrow().estado).isEqualTo(Turno.CONFIRMADO);
            assertThat(contar(Topicos.TURNOS_TURNO_CONFIRMADO_V1)).isEqualTo(1);
        } finally {
            jdbc.execute("ALTER TABLE evento_web_rota RENAME TO evento_web");
        }
    }

    @Test
    void embudo_fueraDeLaLista400_yElVencimiento() {
        assertThat(eventoWeb("pago_realizado", MEDICO, "google", null, "celular")).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(eventoWeb("turno_reservado", MEDICO, "google", null, "celular")).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(eventoWeb("visita", MEDICO, "google", null, "celular")).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(eventoWeb("perfil_visto", null, "google", null, "celular")).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(eventoWeb("visita", null, "tiktok", null, "celular")).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(eventoWeb("visita", null, "google", null, "heladera")).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(eventoWeb("visita", null, "google", "\"a@b.com\"", "celular")).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(eventosWeb()).isEmpty();

        eventoWeb("visita", null, "google", null, "computadora");
        eventoWeb("perfil_visto", MEDICO, "google", null, "computadora");
        jdbc.update("UPDATE evento_web SET ocurrido_en = now() - interval '14 months' WHERE evento = 'visita'");
        turnoGuardado(50, Turno.CONFIRMADO, LocalDate.now().minusMonths(14), LocalTime.of(9, 0), "APROBADO", LocalDateTime.now().minusMonths(14));
        turnoGuardado(51, Turno.CONFIRMADO, LocalDate.now(), LocalTime.of(9, 0), "APROBADO", LocalDateTime.now());
        jdbc.update("UPDATE turno SET sesion_web = CAST(? AS uuid)", SESION);
        programadas.vencerEmbudoWeb();
        assertThat(eventosWeb()).containsExactly("perfil_visto");
        assertThat(jdbc.queryForList("SELECT id FROM turno WHERE sesion_web IS NOT NULL", Long.class)).containsExactly(51L);
    }

    // ------------------------------------------------------------------ historia de los turnos

    /** Las filas de un turno: estado, asistencia, actor y motivo de cada cambio. */
    private List<String> historia(long turnoId) {
        return jdbc.queryForList("SELECT concat_ws(' ', COALESCE(estado_anterior, '-') || '>' || estado_nuevo, "
                + "COALESCE(asistencia_anterior, '-') || '>' || asistencia_nueva, actor, motivo) FROM turno_historial "
                + "WHERE turno_id = ? ORDER BY id", String.class, turnoId);
    }

    @Test
    void historia_reservaVencimientoYPagoTardio() throws Exception {
        LocalDate fecha = LocalDate.now().plusDays(4);
        ResponseEntity<String> r = pedir(HttpMethod.POST, "/api/turnos/reservar", token("martina@mail.com", "PACIENTE"), reserva(fecha, "09:00"));
        long id = mapper.readTree(r.getBody()).get("turnoId").asLong();
        jdbc.update("UPDATE turno SET fecha_creacion = fecha_creacion - interval '6 minutes' WHERE id = ?", id);
        programadas.vencerReservas();
        Turno t = turnos.porId(id).orElseThrow();
        pagar(t, "mp-1");
        pagar(t, "mp-1"); // repetido: no duplica
        pagar(t, "mp-2"); // de más: no es un cambio del turno

        assertThat(historia(id)).containsExactly(
                "->PENDIENTE_PAGO ->ESPERANDO PACIENTE RESERVA",
                "PENDIENTE_PAGO>CANCELADO ESPERANDO>ESPERANDO SISTEMA PAGO_VENCIDO",
                "CANCELADO>CONFIRMADO ESPERANDO>ESPERANDO SISTEMA PAGO_APROBADO");
        assertThat(turnos.porId(id).orElseThrow().canalReserva).isEqualTo("PACIENTE_WEB");
        assertThat(turnos.porId(id).orElseThrow().pagoTransactionId).isEqualTo("mp-1");
    }

    @Test
    void historia_reservaDelProfesionalEnSuAgenda() throws Exception {
        ResponseEntity<String> r = pedir(HttpMethod.POST, "/api/turnos/reservar", token("lucia@mail.com", "PSIQUIATRA"),
                reserva(LocalDate.now().plusDays(4), "09:00"));
        long id = mapper.readTree(r.getBody()).get("turnoId").asLong();
        assertThat(historia(id)).containsExactly("->PENDIENTE_PAGO ->ESPERANDO PROFESIONAL RESERVA");
        assertThat(turnos.porId(id).orElseThrow().canalReserva).isEqualTo("PROFESIONAL");
    }

    @Test
    void historia_abandonoCancelacionesYHorarioTomado() {
        LocalDate fecha = LocalDate.now().plusDays(2);
        String paciente = token("martina@mail.com", "PACIENTE");
        turnoGuardado(50, Turno.PENDIENTE_PAGO, fecha, LocalTime.of(9, 0), null, LocalDateTime.now());
        turnoGuardado(51, Turno.CONFIRMADO, fecha, LocalTime.of(9, 45), "APROBADO", LocalDateTime.now());
        turnoGuardado(52, Turno.CONFIRMADO, fecha, LocalTime.of(10, 30), "APROBADO", LocalDateTime.now());
        turnoGuardado(53, Turno.CONFIRMADO, fecha, LocalTime.of(11, 15), "APROBADO", LocalDateTime.now());
        Turno tomado = turnoGuardado(54, Turno.PENDIENTE_PAGO, fecha, LocalTime.of(11, 15), null, LocalDateTime.now());

        pagar(tomado, "mp-54");
        pedir(HttpMethod.POST, "/api/turnos/50/abandonar-pago?token=reserva-50", null, null);
        pedir(HttpMethod.POST, "/api/turnos/50/cancelar", paciente, null); // ya estaba cancelado: no agrega
        pedir(HttpMethod.POST, "/api/turnos/51/cancelar", paciente, null);
        pedir(HttpMethod.POST, "/api/turnos/52/cancelar", token("lucia@mail.com", "PSIQUIATRA"), null);
        programadas.recordatorios();
        Turno recordado = turnos.porId(53L).orElseThrow();
        assertThat(recordado.recordatorioEnviadoEn).isNotNull();
        pedir(HttpMethod.GET, "/api/turnos/53/no-asistira?token=" + recordado.tokenConfirmacionAsistencia, null, null);

        assertThat(historia(50)).containsExactly("PENDIENTE_PAGO>CANCELADO ESPERANDO>ESPERANDO PACIENTE PAGO_ABANDONADO");
        assertThat(turnos.porId(50L).orElseThrow().canceladoPor).isEqualTo("PACIENTE");
        assertThat(historia(51)).containsExactly("CONFIRMADO>CANCELADO ESPERANDO>ESPERANDO PACIENTE CANCELACION");
        assertThat(historia(52)).containsExactly("CONFIRMADO>CANCELADO ESPERANDO>ESPERANDO PROFESIONAL CANCELACION");
        assertThat(historia(53)).containsExactly("CONFIRMADO>CANCELADO ESPERANDO>ESPERANDO PACIENTE CANCELACION_MAIL");
        assertThat(historia(54)).containsExactly("PENDIENTE_PAGO>CANCELADO ESPERANDO>ESPERANDO SISTEMA HORARIO_TOMADO");
    }

    @Test
    void historia_asistenciaYReprogramacion() {
        LocalDate fecha = LocalDate.now().plusDays(2);
        turnoGuardado(50, Turno.CONFIRMADO, fecha, LocalTime.of(9, 0), "APROBADO", LocalDateTime.now());
        programadas.recordatorios();
        String lucia = token("lucia@mail.com", "PSIQUIATRA");
        for (int i = 0; i < 2; i++) { // la segunda no cambia nada
            pedir(HttpMethod.PUT, "/api/turnos/50/asistencia?asistencia=LLEGO", lucia, null);
        }
        assertThat(reprogramar(50, fecha.plusDays(1).toString(), "10:30").getStatusCode()).isEqualTo(HttpStatus.OK);

        assertThat(historia(50)).containsExactly(
                "CONFIRMADO>CONFIRMADO ESPERANDO>LLEGO PROFESIONAL ASISTENCIA",
                "CONFIRMADO>CONFIRMADO LLEGO>ESPERANDO PROFESIONAL REPROGRAMACION");
        assertThat(jdbc.queryForMap("SELECT inicio_anterior, inicio_nuevo FROM turno_historial WHERE motivo = 'REPROGRAMACION'").values())
                .containsExactly(java.sql.Timestamp.valueOf(fecha.atTime(9, 0)), java.sql.Timestamp.valueOf(fecha.plusDays(1).atTime(10, 30)));
        assertThat(turnos.porId(50L).orElseThrow().recordatorioEnviadoEn).isNull();
    }

    @Test
    void historia_guardarSinMotivoFallaSiCambioAlgoQueSeRegistra_yTodoONada() {
        turnoGuardado(50, Turno.CONFIRMADO, LocalDate.now().plusDays(2), LocalTime.of(9, 0), "APROBADO", LocalDateTime.now());
        List<java.util.function.Consumer<Turno>> cambios = List.of(t -> t.estado = Turno.CANCELADO, t -> t.asistencia = "LLEGO",
                t -> t.fecha = t.fecha.plusDays(1), t -> t.horaInicio = LocalTime.of(9, 45));
        for (var cambio : cambios) {
            Turno t = turnos.porId(50L).orElseThrow();
            cambio.accept(t);
            assertThatThrownBy(() -> turnos.guardar(t)).isInstanceOf(IllegalStateException.class);
        }
        Turno t = turnos.porId(50L).orElseThrow();
        t.estado = Turno.CANCELADO;
        t.telemedicinaUrl = "x".repeat(501); // no entra: el turno no se guarda
        assertThatThrownBy(() -> turnos.guardar(t, "SISTEMA", "PAGO_VENCIDO")).isInstanceOf(DataAccessException.class);
        t.telemedicinaUrl = null;
        assertThatThrownBy(() -> turnos.guardar(t, "SISTEMA", "x".repeat(31))).isInstanceOf(DataAccessException.class);

        assertThat(historia(50)).isEmpty();
        assertThat(turnos.porId(50L).orElseThrow()).satisfies(igual -> {
            assertThat(igual.estado).isEqualTo(Turno.CONFIRMADO);
            assertThat(igual.version).isEqualTo(5);
        });
    }

    // ------------------------------------------------------------------ carga inicial y resincronización

    @Test
    void cargaInicial_copiaConLosIdsYLaSecuenciaSigueDespues() {
        jdbc.update("DELETE FROM persona");
        jdbc.update("DELETE FROM profesional");
        when(interno.pacientes(eq(0), anyInt())).thenReturn(List.of(pacienteMonolito(),
                new ClienteInterno.PacienteMonolito(MEDICO, 2, "PSIQUIATRA", "lucia@mail.com", "Dra. Lucía", null, null, null, null, null,
                        null, null, null, null, null, null, null, null, null, null, null, true)));
        when(interno.profesionales(eq(0), anyInt())).thenReturn(List.of(new ClienteInterno.ProfesionalMonolito(MEDICO, "PSIQUIATRA",
                true, perfil(), List.of(new DisponibilidadProfesionalData.Franja(1, "09:00", "10:00", null)), List.of())));
        TurnoActualizadoData d = new TurnoActualizadoData(4000L, PACIENTE, MEDICO, LocalDate.now().plusDays(1), LocalTime.of(9, 0),
                LocalTime.of(9, 45), "PARTICULAR", "ONLINE", "CONFIRMADO", "ESPERANDO", new BigDecimal("60000"), null, "particular",
                true, null, null, null, null, false, false, LocalDateTime.now().minusDays(2), false, false, "mp-4000", "APROBADO",
                new BigDecimal("60000"), LocalDateTime.now().minusDays(2));
        when(interno.turnos(eq(0), anyInt())).thenReturn(List.of(new ClienteInterno.TurnoMonolito(17, d, "r-4000", "a-4000")));

        cargaInicial.cargar();

        Turno copiado = turnos.porId(4000L).orElseThrow();
        assertThat(copiado.version).isEqualTo(17);
        assertThat(copiado.tokenConfirmacionAsistencia).isEqualTo("a-4000");
        assertThat(copiado.pagoEstado).isEqualTo("APROBADO");
        assertThat(personas.porId(MEDICO).orElseThrow().mpVinculada()).isTrue();
        Long siguiente = jdbc.queryForObject("SELECT nextval('turno_id_seq')", Long.class);
        assertThat(siguiente).isEqualTo(4001L);
    }

    @Test
    void resincronizacion_soloConTokenDeServicio_yConLaFechaEnIso() throws Exception {
        LocalDate fecha = LocalDate.now().plusDays(3);
        turnoGuardado(110, Turno.CONFIRMADO, fecha, LocalTime.of(9, 0), "APROBADO", LocalDateTime.now());

        assertThat(pedir(HttpMethod.GET, "/internal/turnos/turnos", null, null).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(new ServiceJwt(CLAVE_SERVICIO).emitirToken("monolito"));
        ResponseEntity<String> r = http.exchange("/internal/turnos/turnos", HttpMethod.GET, new HttpEntity<>(headers), String.class);
        Contratos.mismaForma("internas/turnos/turnos.json", r.getBody());

        JsonNode uno = mapper.readTree(r.getBody()).get(0);
        assertThat(uno.get("version").asInt()).isEqualTo(5);
        assertThat(uno.get("turno").get("fecha").asText()).isEqualTo(fecha.toString());
        assertThat(r.getBody()).doesNotContain("reserva-110");
    }

    @Test
    void transicion_tokenHs256_esAceptado() {
        String tokenHs = JwtTestHelper.tokenHs256("lucia@mail.com", "PSIQUIATRA");
        assertThat(pedir(HttpMethod.GET, "/api/medicos/turnos", tokenHs, null).getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    void rutasDeTurnos_conTokenRs256FirmadoConOtraClave_devuelve401() {
        String tokenOtra = JwtTestHelper.tokenRs256OtraClave("lucia@mail.com", "PSIQUIATRA");
        assertThat(pedir(HttpMethod.GET, "/api/medicos/turnos", tokenOtra, null).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void stats_seguridadValidacionYMetricas() throws Exception {
        // 1. Sin autenticación -> 401
        assertThat(pedir(HttpMethod.GET, "/api/medicos/stats", null, null).getStatusCode())
                .isEqualTo(HttpStatus.UNAUTHORIZED);

        // 2. Rol PACIENTE -> 403
        assertThat(pedir(HttpMethod.GET, "/api/medicos/stats", token("martina@mail.com", "PACIENTE"), null).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);

        // 3. Rol PSIQUIATRA pero período inválido -> 400
        assertThat(pedir(HttpMethod.GET, "/api/medicos/stats?periodo=TRIMESTRAL", token("lucia@mail.com", "PSIQUIATRA"), null).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);

        // 4. Con datos reales: hoy un confirmado de $60000 y ayer uno confirmado de $60000
        LocalDate hoy = LocalDate.now();
        LocalDate ayer = hoy.minusDays(1);
        turnoGuardado(201, Turno.CONFIRMADO, hoy, LocalTime.of(10, 0), "APROBADO", LocalDateTime.now());
        turnoGuardado(202, Turno.CONFIRMADO, ayer, LocalTime.of(10, 0), "APROBADO", LocalDateTime.now());

        ResponseEntity<String> res = pedir(HttpMethod.GET, "/api/medicos/stats?periodo=DIARIO", token("lucia@mail.com", "PSIQUIATRA"), null);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);

        JsonNode stats = mapper.readTree(res.getBody());
        assertThat(stats.get("sessionsToday").asInt()).isEqualTo(1);
        assertThat(stats.get("sessionsTodayChange").asText()).isEqualTo("igual que ayer");
        assertThat(stats.get("earningsThisWeek").decimalValue()).isEqualByComparingTo(new BigDecimal("60000"));
        assertThat(stats.get("earningsThisWeekChange").asText()).isEqualTo("0% vs ayer");
        assertThat(stats.get("activePatients").asInt()).isEqualTo(1);
        assertThat(stats.get("noShowsThisMonth").asInt()).isEqualTo(0);
        assertThat(stats.get("noShowsChange").asText()).isEqualTo("igual que ayer");

        // 5. El paciente es nuevo desde su primera sesión, no desde un documento que pidió antes
        Turno documento = turnoGuardado(203, Turno.CONFIRMADO, hoy.minusDays(9), LocalTime.of(10, 0), "APROBADO", LocalDateTime.now());
        documento.ocupaAgenda = false;
        turnos.guardar(documento);
        assertThat(turnos.primeraFechaPorPaciente(MEDICO)).containsEntry(PACIENTE, ayer);
    }

    @Test
    void fuenteIdentidad_laAgendaSaleDeProfesionalesYMercadoPagoDePagos() {
        when(interno.fuenteIdentidad()).thenReturn(true);
        when(interno.profesionalesDelServicio()).thenReturn(List.of(
                new ClienteInterno.ProfesionalServicio(MEDICO, 5, perfil(),
                        List.of(new DisponibilidadProfesionalData.Franja(2, "10:00", "11:00", null)), List.of()),
                // Nunca se confía en lo que manda otro servicio: una fila sin id válido se saltea.
                new ClienteInterno.ProfesionalServicio(-1L, 1, perfil(), List.of(), List.of())));
        when(interno.cuentasMp(eq(0), anyInt())).thenReturn(List.of(new ClienteInterno.CuentaMp(MEDICO, true, 9L)));

        assertThat(copias.copiarProfesionales()).isEqualTo(1);

        assertThat(jdbc.queryForObject("SELECT count(*) FROM disponibilidad", Integer.class)).isEqualTo(1);
        assertThat(personas.porId(MEDICO).orElseThrow().mpVinculada()).isTrue();
        org.mockito.Mockito.verify(interno, org.mockito.Mockito.never()).profesionales(anyInt(), anyInt());
    }
}
