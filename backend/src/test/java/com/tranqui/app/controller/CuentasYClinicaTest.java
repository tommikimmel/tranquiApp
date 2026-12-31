package com.tranqui.app.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import com.tranqui.app.eventos.OutboxRepository;
import com.tranqui.app.model.BillingSource;
import com.tranqui.app.model.EstadoTurno;
import com.tranqui.app.model.Modalidad;
import com.tranqui.app.model.Rol;
import com.tranqui.app.model.SeguimientoDiario;
import com.tranqui.app.model.Subscription;
import com.tranqui.app.model.SubscriptionStatus;
import com.tranqui.app.model.TipoTurno;
import com.tranqui.app.model.Turno;
import com.tranqui.app.model.Usuario;
import com.tranqui.app.repository.InformeClinicoRepository;
import com.tranqui.app.repository.PlanRepository;
import com.tranqui.app.repository.SeguimientoDiarioRepository;
import com.tranqui.app.repository.SolicitudDocumentoRepository;
import com.tranqui.app.repository.SubscriptionRepository;
import com.tranqui.app.repository.TurnoRepository;
import com.tranqui.app.repository.UsuarioRepository;
import com.tranqui.app.service.JwtService;
import com.tranqui.eventos.Topicos;
import com.tranqui.eventos.jwt.ServiceJwt;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;

import java.math.BigDecimal;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Las reglas de las cuentas y de la historia clínica que el monolito comparte con los servicios de identidad y de
 * profesionales, mientras las atiende él. Los turnos son del servicio de turnos, como en producción.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {"google.simulado=true", "turnos.externo=true"})
class CuentasYClinicaTest {

    private static final HttpServer TURNOS = servidorDeTurnos();
    private static final List<String> PEDIDOS = new CopyOnWriteArrayList<>();
    private static volatile int estadoTurnos;
    private static volatile String cuerpoTurnos;

    @Autowired private TestRestTemplate http;
    @Autowired private UsuarioRepository usuarios;
    @Autowired private TurnoRepository turnos;
    @Autowired private SeguimientoDiarioRepository seguimientos;
    @Autowired private InformeClinicoRepository informes;
    @Autowired private SolicitudDocumentoRepository solicitudes;
    @Autowired private PlanRepository planes;
    @Autowired private SubscriptionRepository suscripciones;
    @Autowired private OutboxRepository outbox;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private JwtService jwtService;
    @Autowired private JdbcTemplate jdbc;

    private final ObjectMapper mapper = new ObjectMapper();

    private static HttpServer servidorDeTurnos() {
        try {
            HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            s.createContext("/", ex -> {
                boolean activos = ex.getRequestURI().getPath().equals("/internal/turnos/activos");
                if (activos) {
                    PEDIDOS.add(ex.getRequestURI() + " " + ex.getRequestHeaders().getFirst("Authorization").startsWith("Bearer "));
                }
                byte[] bytes = (activos ? cuerpoTurnos : "").getBytes(StandardCharsets.UTF_8);
                ex.getResponseHeaders().add("Content-Type", "application/json");
                ex.sendResponseHeaders(activos ? estadoTurnos : 404, bytes.length == 0 ? -1 : bytes.length);
                ex.getResponseBody().write(bytes);
                ex.close();
            });
            s.start();
            return s;
        } catch (java.io.IOException e) {
            throw new IllegalStateException(e);
        }
    }

    @DynamicPropertySource
    static void gateway(DynamicPropertyRegistry registry) {
        registry.add("tranqui.gateway.url", () -> "http://127.0.0.1:" + TURNOS.getAddress().getPort());
    }

    @BeforeEach
    void sinTurnos() {
        estadoTurnos = 200;
        cuerpoTurnos = "{\"cantidad\":0}";
        PEDIDOS.clear();
    }

    private static String mail(String prefijo) {
        return prefijo + "." + System.nanoTime() + "@tranqui.com";
    }

    private Usuario guardar(Usuario.UsuarioBuilder u) {
        return usuarios.saveAndFlush(u.build());
    }

    private Usuario leer(Long id) {
        return usuarios.findById(id).orElseThrow();
    }

    private ResponseEntity<String> pedir(HttpMethod metodo, String ruta, Usuario sesion, Object cuerpo) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        if (sesion != null) {
            headers.setBearerAuth(jwtService.generateToken(sesion));
        }
        return http.exchange(ruta, metodo, new HttpEntity<>(cuerpo, headers), String.class);
    }

    private ResponseEntity<String> publicar(String ruta, Object cuerpo) {
        return pedir(HttpMethod.POST, ruta, null, cuerpo);
    }

    private ResponseEntity<String> interna(HttpMethod metodo, String ruta, Object cuerpo) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.setBearerAuth(new ServiceJwt("clave-servicio-de-test-de-32-bytes-ok").emitirToken("turnos"));
        return http.exchange(ruta, metodo, new HttpEntity<>(cuerpo, headers), String.class);
    }

    private void rechaza(ResponseEntity<String> r, String campo) {
        assertThat(r.getStatusCode()).as(campo + ": " + r.getBody()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(r.getBody()).contains(campo);
    }

    private long eventos(String topico, Long id) {
        return outbox.findAll().stream()
                .filter(o -> topico.equals(o.getTopic()) && String.valueOf(id).equals(o.getAggregateId())).count();
    }

    // ── Registro sobre una cuenta creada por una reserva ─────────────

    /** Como la crea la reserva: por la ruta interna que usa el servicio de turnos. */
    private Long cuentaDeReserva(String email) {
        ResponseEntity<String> r = interna(HttpMethod.POST, "/internal/monolito/pacientes",
                Map.of("email", email, "nombre", "Nombre Reserva", "telefono", "1144445555", "obraSocial", "OSDE"));
        assertThat(r.getStatusCode()).as(r.getBody()).isEqualTo(HttpStatus.OK);
        return usuarios.findByEmail(email).orElseThrow().getId();
    }

    private static Map<String, Object> registro(String email, String clave) {
        return new HashMap<>(Map.of("email", email, "password", clave, "rol", "PACIENTE", "nombre", "Marta",
                "apellido", "Sosa", "aceptaTerminos", true));
    }

    private HttpStatusCode ingresar(String email, String clave) {
        return publicar("/api/auth/login", Map.of("email", email, "password", clave)).getStatusCode();
    }

    private ResponseEntity<String> verificar(String email, Long id) {
        return publicar("/api/auth/verify-email", Map.of("email", email, "codigo", leer(id).getCodigoVerificacion()));
    }

    private int pendientes(Long id) {
        return jdbc.queryForObject("SELECT count(*) FROM registro_pendiente WHERE usuario_id = ?", Integer.class, id);
    }

    /** Como si el registro pendiente se hubiera hecho hace {@code minutos}; el último código sigue vigente. */
    private void envejecerPendiente(Long id, int minutos) {
        jdbc.update("UPDATE registro_pendiente SET creado_en = ? WHERE usuario_id = ?",
                Timestamp.valueOf(LocalDateTime.now().minusMinutes(minutos)), id);
    }

    @Test
    void registro_sobreUnaCuentaDeReserva_laCompletaAlVerificarElMail() {
        String email = mail("reserva");
        Long id = cuentaDeReserva(email);
        assertThat(eventos(Topicos.IDENTIDAD_USUARIO_REGISTRADO_V1, id)).isEqualTo(1);

        assertThat(publicar("/api/auth/register", registro(email.toUpperCase(), "Tranqui123")).getStatusCode()).isEqualTo(HttpStatus.OK);

        // Hasta que no se prueba que el mail es suyo, la cuenta queda como estaba.
        Usuario antes = leer(id);
        assertThat(antes.getNombre()).isEqualTo("Nombre Reserva");
        assertThat(antes.getPassword()).isNull();
        assertThat(antes.getEmailVerificado()).isFalse();
        assertThat(eventos(Topicos.IDENTIDAD_USUARIO_REGISTRADO_V1, id)).isEqualTo(1);
        assertThat(eventos(Topicos.IDENTIDAD_CODIGO_VERIFICACION_GENERADO_V1, id)).isEqualTo(1);
        assertThat(ingresar(email, "Tranqui123")).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(ingresar(email, "Otra12345")).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(publicar("/api/auth/verify-email", Map.of("email", email, "codigo", "no")).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        // Otra reserva del mismo paciente mientras tanto no toca el registro.
        assertThat(cuentaDeReserva(email)).isEqualTo(id);
        assertThat(verificar(email, id).getStatusCode()).isEqualTo(HttpStatus.OK);

        Usuario despues = leer(id);
        assertThat(despues.getNombre()).isEqualTo("Marta");
        assertThat(despues.getApellido()).isEqualTo("Sosa");
        assertThat(despues.getTelefono()).isEqualTo("+54 1144445555");
        assertThat(despues.getObraSocial()).isEqualTo("OSDE");
        assertThat(despues.getTerminosAceptadosEn()).isNotNull();
        assertThat(despues.getEmailVerificado()).isTrue();
        assertThat(despues.getVerificadoAdmin()).isTrue();
        assertThat(eventos(Topicos.IDENTIDAD_USUARIO_REGISTRADO_V1, id)).isEqualTo(2);
        assertThat(outbox.findAll()).anyMatch(o -> Topicos.IDENTIDAD_USUARIO_REGISTRADO_V1.equals(o.getTopic())
                && String.valueOf(id).equals(o.getAggregateId()) && o.getPayload().replace(" ", "").contains("\"aggregateVersion\":" + despues.getAggregateVersion()));
        assertThat(pendientes(id)).isZero();
        assertThat(ingresar(email, "Tranqui123")).isEqualTo(HttpStatus.OK);
        assertThat(publicar("/api/auth/register", registro(email, "Tranqui123")).getBody()).isEqualTo("El email ya está registrado");
    }

    @Test
    void registroPendiente_otraClaveSeRechazaYSeActivaConLaPrimera() {
        String email = mail("encurso");
        Long id = cuentaDeReserva(email);
        assertThat(publicar("/api/auth/register", registro(email, "Primera123")).getStatusCode()).isEqualTo(HttpStatus.OK);
        String codigo = leer(id).getCodigoVerificacion();

        Map<String, Object> otro = registro(email, "Segunda123");
        otro.put("nombre", "Otra Persona");
        ResponseEntity<String> r = publicar("/api/auth/register", otro);
        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(r.getBody()).contains("registro en curso").contains("15 minutos");
        assertThat(leer(id).getCodigoVerificacion()).isEqualTo(codigo);
        assertThat(eventos(Topicos.IDENTIDAD_CODIGO_VERIFICACION_GENERADO_V1, id)).isEqualTo(1);

        // Reenviar cambia el código, no los datos.
        assertThat(publicar("/api/auth/resend-code", Map.of("email", email)).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(verificar(email, id).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(passwordEncoder.matches("Primera123", leer(id).getPassword())).isTrue();
        assertThat(leer(id).getNombre()).isEqualTo("Marta");
    }

    @Test
    void registroPendiente_laMismaClaveSeAceptaSinExtenderElPlazo() {
        String email = mail("repite");
        Long id = cuentaDeReserva(email);
        publicar("/api/auth/register", registro(email, "Primera123"));
        envejecerPendiente(id, 10);

        Map<String, Object> corregido = registro(email, "Primera123");
        corregido.putAll(Map.of("nombre", "Marta Inés", "fechaNacimiento", "1990-03-07"));
        assertThat(publicar("/api/auth/register", corregido).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(publicar("/api/auth/resend-code", Map.of("email", email)).getStatusCode()).isEqualTo(HttpStatus.OK);
        // Quedan 5 minutos de los 15 del primer registro, también para el código.
        assertThat(jdbc.queryForObject("SELECT creado_en FROM registro_pendiente WHERE usuario_id = ?", LocalDateTime.class, id))
                .isBefore(LocalDateTime.now().minusMinutes(9));
        assertThat(leer(id).getCodigoVerificacionExpiresAt()).isBefore(LocalDateTime.now().plusMinutes(6));

        assertThat(verificar(email, id).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(leer(id).getNombre()).isEqualTo("Marta Inés");
        assertThat(leer(id).getFechaNacimiento()).isEqualTo(LocalDate.of(1990, 3, 7));
    }

    @Test
    void registroPendiente_vencidoNoSeReenviaNiSeActivaYSeReemplaza() {
        String email = mail("vencido");
        Long id = cuentaDeReserva(email);
        publicar("/api/auth/register", registro(email, "Primera123"));
        envejecerPendiente(id, 16);
        String codigo = leer(id).getCodigoVerificacion();

        rechaza(publicar("/api/auth/resend-code", Map.of("email", email)), "El registro venció");
        assertThat(leer(id).getCodigoVerificacion()).isEqualTo(codigo);
        rechaza(verificar(email, id), "El registro venció");
        assertThat(leer(id).getEmailVerificado()).isFalse();

        Map<String, Object> segundo = registro(email, "Segunda123");
        segundo.putAll(Map.of("rol", "PSIQUIATRA", "profession", "psicologo", "titulo", "Lic. en Psicología",
                "ofrecePresencial", true, "domicilioAtencion", "Av. Santa Fe 1234", "domicilioAtencionPiso", " 3 "));
        assertThat(publicar("/api/auth/register", segundo).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(leer(id).getRol()).isEqualTo(Rol.PACIENTE);
        assertThat(verificar(email, id).getStatusCode()).isEqualTo(HttpStatus.OK);

        Usuario u = leer(id);
        assertThat(passwordEncoder.matches("Segunda123", u.getPassword())).isTrue();
        assertThat(u.getRol()).isEqualTo(Rol.PSIQUIATRA);
        assertThat(u.getProfession()).isEqualTo("psicologo");
        assertThat(u.getVerificadoAdmin()).isNull();
        assertThat(u.getTitulo()).isEqualTo("Lic. en Psicología");
        assertThat(u.getDomicilioAtencionPiso()).isEqualTo("3");
    }

    @Test
    void registroPendiente_dosSimultaneosConClavesDistintas_quedaUnoSolo() throws Exception {
        var hilos = Executors.newFixedThreadPool(2);
        try {
            for (int i = 0; i < 5; i++) {
                String email = mail("simultaneo");
                Long id = cuentaDeReserva(email);
                var largada = new CyclicBarrier(2);
                Map<String, Future<HttpStatusCode>> pedidos = new LinkedHashMap<>();
                for (String clave : List.of("Primera123", "Segunda123")) {
                    pedidos.put(clave, hilos.submit(() -> {
                        largada.await();
                        return publicar("/api/auth/register", registro(email, clave)).getStatusCode();
                    }));
                }
                List<String> aceptadas = new ArrayList<>();
                for (var p : pedidos.entrySet()) {
                    HttpStatusCode estado = p.getValue().get();
                    assertThat(estado).isIn(HttpStatus.OK, HttpStatus.CONFLICT);
                    if (estado.is2xxSuccessful()) aceptadas.add(p.getKey());
                }
                assertThat(aceptadas).hasSize(1);
                assertThat(verificar(email, id).getStatusCode()).isEqualTo(HttpStatus.OK);
                assertThat(passwordEncoder.matches(aceptadas.get(0), leer(id).getPassword())).isTrue();
            }
        } finally {
            hilos.shutdownNow();
        }
    }

    @Test
    void registro_dosSimultaneosDelMismoMailNuevo_unoCreaYElOtroRecibe400() throws Exception {
        var hilos = Executors.newFixedThreadPool(2);
        try {
            for (int i = 0; i < 5; i++) {
                String email = mail("nuevo.simultaneo");
                var largada = new CyclicBarrier(2);
                List<Future<ResponseEntity<String>>> pedidos = new ArrayList<>();
                for (int j = 0; j < 2; j++) {
                    pedidos.add(hilos.submit(() -> {
                        largada.await();
                        return publicar("/api/auth/register", registro(email, "Tranqui123"));
                    }));
                }
                List<ResponseEntity<String>> rechazados = new ArrayList<>();
                for (var p : pedidos) {
                    if (!p.get().getStatusCode().is2xxSuccessful()) rechazados.add(p.get());
                }
                assertThat(rechazados).hasSize(1);
                assertThat(rechazados.get(0).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
                assertThat(rechazados.get(0).getBody()).isEqualTo("El email ya está registrado");
                Long id = usuarios.findByEmail(email).orElseThrow().getId();
                assertThat(eventos(Topicos.IDENTIDAD_USUARIO_REGISTRADO_V1, id)).isEqualTo(1);
            }
        } finally {
            hilos.shutdownNow();
        }
    }

    @Test
    void registro_sobreUnaCuentaReal_sigueRechazado() {
        // Con contraseña sin verificar, de Google (verificada, sin contraseña), con términos aceptados y eliminada.
        List<Usuario> reales = List.of(
                guardar(Usuario.builder().email(mail("clave")).rol(Rol.PACIENTE).nombre("A").password(passwordEncoder.encode("Pass1234"))),
                guardar(Usuario.builder().email(mail("google")).rol(Rol.PACIENTE).nombre("B").emailVerificado(true)),
                guardar(Usuario.builder().email(mail("terminos")).rol(Rol.PACIENTE).nombre("C").terminosAceptadosEn(LocalDateTime.now())),
                guardar(Usuario.builder().email(mail("eliminada")).rol(Rol.PACIENTE).nombre("D").cuentaEliminada(true)));
        for (Usuario u : reales) {
            ResponseEntity<String> r = publicar("/api/auth/register", registro(u.getEmail(), "Tranqui123"));
            assertThat(r.getStatusCode()).as(u.getEmail()).isEqualTo(HttpStatus.BAD_REQUEST);
            assertThat(r.getBody()).isEqualTo("El email ya está registrado");
        }
    }

    @Test
    void google_sobreUnaCuentaDeReserva_laDejaVerificadaYDescartaElRegistroPendiente() {
        String email = mail("google.reserva");
        Long id = cuentaDeReserva(email);
        assertThat(publicar("/api/auth/register", registro(email, "Tranqui123")).getStatusCode()).isEqualTo(HttpStatus.OK);

        assertThat(publicar("/api/auth/google", Map.of("idToken", "mock-" + email)).getStatusCode()).isEqualTo(HttpStatus.OK);

        assertThat(leer(id).getEmailVerificado()).isTrue();
        assertThat(leer(id).getPassword()).isNull();
        assertThat(pendientes(id)).isZero();
        assertThat(publicar("/api/auth/register", registro(email, "Tranqui123")).getBody()).isEqualTo("El email ya está registrado");
    }

    @Test
    void registroPendiente_noPisaLaClaveQueElDuenioRecuperoPorMail() {
        String email = mail("recupera");
        Long id = cuentaDeReserva(email);
        publicar("/api/auth/register", registro(email, "Ajena1234"));
        publicar("/api/auth/forgot-password", Map.of("email", email));
        assertThat(publicar("/api/auth/reset-password", Map.of("email", email, "codigo", leer(id).getResetPasswordCode(),
                "newPassword", "Propia1234")).getStatusCode()).isEqualTo(HttpStatus.OK);

        assertThat(verificar(email, id).getStatusCode()).isEqualTo(HttpStatus.OK);

        assertThat(passwordEncoder.matches("Propia1234", leer(id).getPassword())).isTrue();
        assertThat(leer(id).getNombre()).isEqualTo("Nombre Reserva");
        assertThat(pendientes(id)).isZero();
    }

    // ── Validación de los datos ──────────────────────────────────────

    @Test
    void registro_datosInvalidos_400NombrandoElCampo() {
        Map<String, Object[]> casos = new LinkedHashMap<>();
        casos.put("el nombre es obligatorio", new Object[] {"nombre", "  "});
        casos.put("el apellido es obligatorio", new Object[] {"apellido", ""});
        casos.put("el nombre no puede superar los 100 caracteres", new Object[] {"nombre", "n".repeat(101)});
        casos.put("la fecha de nacimiento", new Object[] {"fechaNacimiento", "2090-01-01"});
        casos.put("el sexo", new Object[] {"sexo", "cualquiera"});
        casos.put("el teléfono", new Object[] {"telefono", "abc"});
        casos.put("la obra social no puede superar los 100 caracteres", new Object[] {"obraSocial", "o".repeat(101)});
        casos.put("la jurisdicción de la matrícula no puede superar", new Object[] {"licenseJurisdiction", "j".repeat(101)});
        casos.put("el título no puede superar los 50 caracteres", new Object[] {"titulo", "t".repeat(51)});
        String nueva = mail("invalido");
        String reservada = mail("invalido.reserva");
        Long id = cuentaDeReserva(reservada);
        for (String email : List.of(nueva, reservada)) {
            casos.forEach((mensaje, cambio) -> {
                Map<String, Object> cuerpo = registro(email, "Tranqui123");
                cuerpo.put((String) cambio[0], cambio[1]);
                rechaza(publicar("/api/auth/register", cuerpo), mensaje);
            });
            Map<String, Object> sinNombre = registro(email, "Tranqui123");
            sinNombre.remove("nombre");
            rechaza(publicar("/api/auth/register", sinNombre), "el nombre es obligatorio");
        }
        assertThat(usuarios.findByEmail(nueva)).isEmpty();
        assertThat(pendientes(id)).isZero();
    }

    private ResponseEntity<String> guardarMiCuenta(Usuario u, Map<String, Object> cambios) throws Exception {
        // Como el autoguardado: la cuenta entera con el cambio encima.
        @SuppressWarnings("unchecked")
        Map<String, Object> cuerpo = mapper.readValue(pedir(HttpMethod.GET, "/api/auth/mi-cuenta", u, null).getBody(), Map.class);
        cuerpo.putAll(cambios);
        return pedir(HttpMethod.PUT, "/api/auth/mi-cuenta", u, cuerpo);
    }

    @Test
    void miCuenta_datosInvalidos_400NombrandoElCampoYNoGuarda() throws Exception {
        Usuario u = guardar(Usuario.builder().email(mail("valida")).rol(Rol.PACIENTE).nombre("Ana").apellido("Paz")
                .emailVerificado(true).tipoDocumento("DNI").numeroDocumento(30111222));
        Object[][] casos = {
                {"nombre", " ", "el nombre es obligatorio"},
                {"apellido", "", "el apellido es obligatorio"},
                {"fechaNacimiento", "2090-01-01", "la fecha de nacimiento"},
                {"fechaNacimiento", LocalDate.now().toString(), "la fecha de nacimiento"},
                {"fechaNacimiento", "1899-12-31", "la fecha de nacimiento"},
                {"fechaNacimiento", "ayer", "fecha de nacimiento"},
                {"numeroDocumento", -5, "el número de documento"},
                {"numeroDocumento", 123456, "el número de documento"},
                {"numeroDocumento", 99999999999L, "número de documento"},
                {"tipoDocumento", "CI", "el tipo de documento"},
                {"telefono", "abc", "el teléfono"},
                {"telefono", "abc1234567", "el teléfono"},
                {"sexo", "cualquiera", "el sexo"},
                {"domicilioPiso", "123", "el piso no puede superar los 2 caracteres"},
                {"numAfiliado", "9".repeat(51), "el número de afiliado no puede superar los 50 caracteres"},
        };
        for (Object[] c : casos) {
            rechaza(guardarMiCuenta(u, Map.of((String) c[0], c[1])), (String) c[2]);
        }
        assertThat(leer(u.getId()).getVersion()).isZero();

        assertThat(guardarMiCuenta(u, Map.of("tipoDocumento", "PASAPORTE", "numeroDocumento", 123456, "sexo", "X",
                "fechaNacimiento", "1900-01-01", "telefono", "351 599-8822")).getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    void miCuenta_unaCuentaViejaIncompleta_guardaDeAPartes() throws Exception {
        Usuario u = guardar(Usuario.builder().email(mail("vieja")).rol(Rol.PACIENTE).nombre("Vieja").emailVerificado(true)
                .tipoDocumento("DNI").numeroDocumento(-5).telefono("abc").sexo("libre").fechaNacimiento(LocalDate.of(2090, 1, 1)));

        // Lo que ya estaba mal no impide guardar otro campo, aunque el formulario mande vacío lo que no tiene.
        assertThat(guardarMiCuenta(u, Map.of("obraSocial", "OSDE", "apellido", "")).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(leer(u.getId()).getObraSocial()).isEqualTo("OSDE");

        // El documento se carga en dos pasos: se vacía el número y después se escribe.
        Map<String, Object> sinNumero = new HashMap<>();
        sinNumero.put("numeroDocumento", null);
        assertThat(guardarMiCuenta(u, sinNumero).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(guardarMiCuenta(u, Map.of("numeroDocumento", 30111222)).getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    void completarPerfil_datosInvalidos_400() {
        Usuario u = guardar(Usuario.builder().email(mail("completar")).rol(Rol.PACIENTE).nombre("Ana").emailVerificado(true));
        ResponseEntity<String> r = pedir(HttpMethod.POST, "/api/auth/complete-profile", u, Map.of("nombre", "Ana", "apellido", "Paz",
                "sexo", "F", "fechaNacimiento", "2090-01-01", "tipoDocumento", "DNI", "numeroDocumento", 12, "telefono", "1155556666"));
        rechaza(r, "la fecha de nacimiento");
        rechaza(r, "el número de documento");
        assertThat(leer(u.getId()).getApellido()).isNull();
    }

    @Test
    void login_sinContrasenaOIncorrecta_401ConElMismoMensaje() {
        Usuario u = guardar(Usuario.builder().email(mail("sinclave")).rol(Rol.PACIENTE).nombre("Ana")
                .password(passwordEncoder.encode("Pass1234")).emailVerificado(true));
        for (String clave : new String[] {null, "", "Erronea123"}) {
            Map<String, Object> cuerpo = new HashMap<>(Map.of("email", u.getEmail()));
            cuerpo.put("password", clave);
            ResponseEntity<String> r = publicar("/api/auth/login", cuerpo);
            assertThat(r.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
            assertThat(r.getBody()).isEqualTo("Credenciales incorrectas");
        }
    }

    @Test
    void tickets_asuntoLargoYEstadoInvalido_400() throws Exception {
        Usuario paciente = guardar(Usuario.builder().email(mail("ticket")).rol(Rol.PACIENTE).nombre("Ana").emailVerificado(true));
        Usuario admin = guardar(Usuario.builder().email(mail("ticket.admin")).rol(Rol.ADMIN).nombre("Admin").emailVerificado(true));
        rechaza(pedir(HttpMethod.POST, "/api/tickets", paciente, Map.of("asunto", "a".repeat(201), "mensaje", "Hola")), "El asunto no puede superar los 200");

        ResponseEntity<String> justo = pedir(HttpMethod.POST, "/api/tickets", paciente, Map.of("asunto", "a".repeat(200), "mensaje", "Hola"));
        assertThat(justo.getStatusCode()).isEqualTo(HttpStatus.OK);
        long id = mapper.readTree(justo.getBody()).get("id").asLong();
        rechaza(pedir(HttpMethod.PUT, "/api/admin/tickets/" + id + "/estado", admin, Map.of("estado", "CERRADO")), "Estado inválido");
    }

    // ── Eliminar la cuenta con turnos vigentes ───────────────────────

    @Test
    void eliminarCuenta_conTurnosVigentesOSinPoderSaberlo_noElimina() {
        Usuario u = guardar(Usuario.builder().email(mail("conturnos")).rol(Rol.PACIENTE).nombre("Ana")
                .password(passwordEncoder.encode("Pass1234")).emailVerificado(true));
        Map<String, String> clave = Map.of("password", "Pass1234");

        cuerpoTurnos = "{\"cantidad\":2}";
        ResponseEntity<String> r = pedir(HttpMethod.POST, "/api/auth/mi-cuenta/eliminar", u, clave);
        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(r.getBody()).isEqualTo("Tenés turnos pendientes. Cancelalos antes de eliminar la cuenta.");
        assertThat(PEDIDOS).containsExactly("/internal/turnos/activos?usuarioId=" + u.getId() + " true");

        // Una respuesta inválida o un error no cuentan como cero turnos.
        for (String invalido : new String[] {"null", "{}", "{\"cantidad\":-1}"}) {
            cuerpoTurnos = invalido;
            assertThat(pedir(HttpMethod.POST, "/api/auth/mi-cuenta/eliminar", u, clave).getStatusCode()).as(invalido)
                    .isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        }
        cuerpoTurnos = "{\"cantidad\":0}";
        for (int estado : new int[] {404, 503}) {
            estadoTurnos = estado;
            r = pedir(HttpMethod.POST, "/api/auth/mi-cuenta/eliminar", u, clave);
            assertThat(r.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
            assertThat(r.getBody()).contains("No pudimos comprobar si tenés turnos pendientes");
        }
        assertThat(leer(u.getId()).isCuentaEliminada()).isFalse();
        assertThat(eventos(Topicos.IDENTIDAD_USUARIO_ELIMINADO_V1, u.getId())).isZero();

        estadoTurnos = 200;
        assertThat(pedir(HttpMethod.POST, "/api/auth/mi-cuenta/eliminar", u, clave).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(leer(u.getId()).isCuentaEliminada()).isTrue();
    }

    // ── Lo que turnos le pide al monolito para reservar ──────────────

    @Test
    void paciente_traeLosDatosQueExigeLaReserva() throws Exception {
        Usuario u = guardar(Usuario.builder().email(mail("completo")).rol(Rol.PACIENTE).nombre("Ana").apellido("Paz").sexo("F")
                .fechaNacimiento(LocalDate.of(1990, 3, 7)).tipoDocumento("DNI").numeroDocumento(30111222).telefono("+54 1144445555"));
        JsonNode p = mapper.readTree(interna(HttpMethod.GET, "/internal/monolito/pacientes/" + u.getId(), null).getBody());
        assertThat(p.get("apellido").asText()).isEqualTo("Paz");
        assertThat(p.get("sexo").asText()).isEqualTo("F");
        assertThat(p.get("fechaNacimiento").asText()).isEqualTo("1990-03-07");
        assertThat(p.get("tipoDocumento").asText()).isEqualTo("DNI");
        assertThat(p.get("numeroDocumento").asInt()).isEqualTo(30111222);
        assertThat(p.get("telefono").asText()).isEqualTo("+54 1144445555");
        // El mismo id que lleva la sesión: con él pregunta turnos si todavía no tiene la copia.
        assertThat(jwtService.extractUid(jwtService.generateToken(u))).isEqualTo(p.get("id").asLong());
    }

    @Test
    void buscarOCrearPaciente_datosInvalidos_400NombrandoElCampo() {
        String ruta = "/internal/monolito/pacientes";
        rechaza(interna(HttpMethod.POST, ruta, Map.of("email", "sin-arroba", "nombre", "Ana")), "el mail del paciente no es válido");
        rechaza(interna(HttpMethod.POST, ruta, Map.of("email", mail("tel"), "nombre", "Ana", "telefono", "abc")), "el teléfono");
        rechaza(interna(HttpMethod.POST, ruta, Map.of("email", mail("largo"), "nombre", "n".repeat(101))), "el nombre no puede superar los 100");
        rechaza(interna(HttpMethod.POST, ruta, Map.of("email", mail("os"), "nombre", "Ana", "obraSocial", "o".repeat(101))), "la obra social no puede superar");
    }

    // ── Historia clínica y ficha del paciente ────────────────────────

    private Usuario medico;
    private Usuario paciente;

    private void atencion(Usuario.UsuarioBuilder datosPaciente) {
        medico = guardar(Usuario.builder().email(mail("dra")).rol(Rol.PSIQUIATRA).nombre("Ana").apellido("Paz")
                .profession("psicologo").emailVerificado(true).verificadoAdmin(true));
        paciente = guardar(datosPaciente.email(mail("pac")).rol(Rol.PACIENTE).nombre("Pedro").apellido("Alvarez").emailVerificado(true));
        turnos.save(Turno.builder().medico(medico).paciente(paciente).fecha(LocalDate.now()).horaInicio(LocalTime.of(9, 0))
                .horaFin(LocalTime.of(9, 45)).tipo(TipoTurno.PARTICULAR).modalidad(Modalidad.ONLINE).estado(EstadoTurno.CONFIRMADO)
                .precio(new BigDecimal("60000")).build());
        suscripciones.save(Subscription.builder().professional(medico).plan(planes.findByCode("consultorio").orElseThrow())
                .status(SubscriptionStatus.ACTIVE).billingSource(BillingSource.MANUAL_TRANSFER).amountArs(BigDecimal.TEN)
                .currentPeriodEnd(LocalDateTime.now().plusDays(30)).build());
    }

    @Test
    void datosClinicosInvalidos_400NombrandoElCampo() throws Exception {
        atencion(Usuario.builder());
        String base = "/api/pacientes/" + paciente.getId();
        String largo = "x".repeat(300);

        for (String[] c : new String[][] {
                {"/seguimientos", "{\"notas\":\"x\"}", "estado de ánimo"},
                {"/seguimientos", "{\"estadoAnimo\":\"" + largo + "\"}", "estado de ánimo"},
                {"/seguimientos", "{\"estadoAnimo\":\"Bueno\",\"fecha\":\"01/01/2090\"}", "La fecha del seguimiento no puede ser futura"},
                {"/seguimientos", "{\"estadoAnimo\":\"Bueno\",\"fecha\":\"mañana\"}", "fecha"},
                {"/informes", "{\"contenido\":\"x\"}", "tipo de informe"},
                {"/informes", "{\"tipoInforme\":\"" + largo + "\"}", "tipo de informe"},
                {"/informes", "{\"tipoInforme\":\"Evolutivo\",\"nombreArchivo\":\"" + largo + "\"}", "nombre del archivo"}}) {
            rechaza(pedir(HttpMethod.POST, base + c[0], medico, c[1]), c[2]);
        }
        String solicitar = "/api/conceptos/solicitar";
        rechaza(pedir(HttpMethod.POST, solicitar, paciente, "{\"tipoConcepto\":\"CERTIFICADO\",\"precio\":1}"), "profesional");
        rechaza(pedir(HttpMethod.POST, solicitar, paciente, "{\"medicoId\":1,\"precio\":1}"), "tipo de documento");
        rechaza(pedir(HttpMethod.POST, solicitar, paciente, "{\"medicoId\":1,\"tipoConcepto\":\"OTRO\",\"precio\":1}"), "tipo de documento");
        rechaza(pedir(HttpMethod.POST, solicitar, paciente, "{\"medicoId\":1,\"tipoConcepto\":\"CERTIFICADO\",\"precio\":1e15}"), "precio");
        rechaza(pedir(HttpMethod.POST, solicitar, paciente, "{\"medicoId\":1,\"tipoConcepto\":\"CERTIFICADO\",\"precio\":-1}"), "precio");
        assertThat(seguimientos.findByPacienteIdOrderByFechaDesc(paciente.getId())).isEmpty();
        assertThat(informes.findByPacienteIdOrderByFechaDesc(paciente.getId())).isEmpty();
        assertThat(solicitudes.findAll()).noneMatch(s -> s.getPaciente().getId().equals(paciente.getId()));

        assertThat(pedir(HttpMethod.POST, base + "/seguimientos", medico, "{\"estadoAnimo\":\"Bueno\",\"fecha\":\"" + LocalDate.now() + "\"}")
                .getStatusCode()).isEqualTo(HttpStatus.OK);
        // Una corrección incompleta deja el informe original como estaba.
        Long id = mapper.readTree(pedir(HttpMethod.POST, base + "/informes", medico, "{\"tipoInforme\":\"Evolutivo\"}").getBody()).get("id").asLong();
        rechaza(pedir(HttpMethod.PUT, base + "/informes/" + id, medico, "{\"contenido\":\"x\"}"), "tipo de informe");
        assertThat(informes.findById(id).orElseThrow().getEstado()).isEqualTo("VIGENTE");
    }

    @Test
    void seguimiento_ignoraLoQueCalculaElServidor_yCreaUnoNuevo() throws Exception {
        atencion(Usuario.builder());
        Usuario otroMedico = guardar(Usuario.builder().email(mail("otra.dra")).rol(Rol.PSIQUIATRA).nombre("Eva"));
        SeguimientoDiario ajeno = seguimientos.save(SeguimientoDiario.builder().medico(otroMedico).paciente(paciente)
                .fecha(LocalDate.now().minusDays(1)).estadoAnimo("Malo").notas("Original").hashIntegridad("hash-original").build());

        ResponseEntity<String> r = pedir(HttpMethod.POST, "/api/pacientes/" + paciente.getId() + "/seguimientos", medico,
                Map.of("id", ajeno.getId(), "estadoAnimo", "Bueno", "notas", "Nueva", "estado", "ANULADO", "motivo", "x",
                        "hashIntegridad", "falso", "fechaCreacion", "2001-01-01T00:00:00"));
        assertThat(r.getStatusCode()).as(r.getBody()).isEqualTo(HttpStatus.OK);
        long id = mapper.readTree(r.getBody()).get("id").asLong();
        assertThat(id).isNotEqualTo(ajeno.getId());

        SeguimientoDiario nuevo = seguimientos.findById(id).orElseThrow();
        assertThat(nuevo.getMedico().getId()).isEqualTo(medico.getId());
        assertThat(nuevo.getNotas()).isEqualTo("Nueva");
        assertThat(nuevo.getEstado()).isEqualTo("VIGENTE");
        assertThat(nuevo.getMotivo()).isNull();
        assertThat(nuevo.getHashIntegridad()).hasSize(64);
        assertThat(nuevo.getFechaCreacion().toLocalDate()).isEqualTo(LocalDate.now());

        SeguimientoDiario intacto = seguimientos.findById(ajeno.getId()).orElseThrow();
        assertThat(intacto.getMedico().getId()).isEqualTo(otroMedico.getId());
        assertThat(intacto.getEstadoAnimo()).isEqualTo("Malo");
        assertThat(intacto.getNotas()).isEqualTo("Original");
        assertThat(intacto.getHashIntegridad()).isEqualTo("hash-original");

        // El alta del paciente recibe el mismo cuerpo: nada de lo que calcula el servidor entra por el JSON.
        SeguimientoDiario leido = mapper.findAndRegisterModules().readValue(
                "{\"id\":7,\"estado\":\"ANULADO\",\"motivo\":\"x\",\"hashIntegridad\":\"falso\",\"estadoAnimo\":\"Bueno\"}", SeguimientoDiario.class);
        assertThat(leido.getId()).isNull();
        assertThat(leido.getEstado()).isEqualTo("VIGENTE");
        assertThat(leido.getMotivo()).isNull();
        assertThat(leido.getHashIntegridad()).isNull();
        assertThat(leido.getEstadoAnimo()).isEqualTo("Bueno");
    }

    private Usuario ficha(String cuerpo) {
        ResponseEntity<String> r = pedir(HttpMethod.PUT, "/api/pacientes/" + paciente.getId(), medico, cuerpo);
        assertThat(r.getStatusCode()).as(r.getBody()).isEqualTo(HttpStatus.OK);
        return leer(paciente.getId());
    }

    @Test
    void fichaPaciente_parcial_noBorraLoQueNoVino() {
        atencion(Usuario.builder().telefono("+54 11 5555 6666").dni("30111222").direccion("Calle 123").obraSocial("OSDE Plan 210")
                .numAfiliado("123456").sexo("M").fechaNacimiento(LocalDate.of(1990, 1, 1)).cuil(20301112229L).tipoDocumento("DNI")
                .numeroDocumento(30111222).credencialCodEntidad(10).credencialPan("123456").credencialPlan("Plan 210").credencialToken("tok1")
                .domicilioCalle("Av. Siempre Viva").domicilioNumero("742").domicilioPiso("3").domicilioLocalidad("CABA").domicilioProvincia("CABA"));

        Usuario u = ficha("{\"telefono\":\"1144445555\"}");
        assertThat(u.getTelefono()).isEqualTo("+54 1144445555");
        assertThat(u.getNombre()).isEqualTo("Pedro");
        assertThat(u.getApellido()).isEqualTo("Alvarez");
        assertThat(u.getDni()).isEqualTo("30111222");
        assertThat(u.getCuil()).isEqualTo(20301112229L);
        assertThat(u.getNumAfiliado()).isEqualTo("123456");
        assertThat(u.getFechaNacimiento()).isEqualTo(LocalDate.of(1990, 1, 1));
        assertThat(u.getCredencialPan()).isEqualTo("123456");
        assertThat(u.getCredencialToken()).isEqualTo("tok1");
        assertThat(u.getDomicilioCalle()).isEqualTo("Av. Siempre Viva");
        // El plan no se agrega dos veces.
        assertThat(u.getObraSocial()).isEqualTo("OSDE Plan 210");

        // Un domicilio parcial se completa con el guardado.
        u = ficha("{\"domicilio\":{\"numero\":\"800\"}}");
        assertThat(u.getDomicilioNumero()).isEqualTo("800");
        assertThat(u.getDomicilioCalle()).isEqualTo("Av. Siempre Viva");
        assertThat(u.getDomicilioPiso()).isEqualTo("3");

        // "No tiene obra social" manda null explícito: se borra.
        u = ficha("{\"obraSocial\":null,\"numAfiliado\":null,\"credencial\":null}");
        assertThat(u.getObraSocial()).isNull();
        assertThat(u.getNumAfiliado()).isNull();
        assertThat(u.getCredencialPan()).isNull();
        assertThat(u.getDni()).isEqualTo("30111222");

        // Obra social cargada al reservar, sin credencial: tampoco se pierde.
        u.setObraSocial("OSDE");
        usuarios.saveAndFlush(u);
        assertThat(ficha("{\"telefono\":\"1144446666\"}").getObraSocial()).isEqualTo("OSDE");

        String ruta = "/api/pacientes/" + paciente.getId();
        rechaza(pedir(HttpMethod.PUT, ruta, medico, "{\"numeroDocumento\":\"abc\"}"), "número de documento");
        rechaza(pedir(HttpMethod.PUT, ruta, medico, "{\"direccion\":\"" + "d".repeat(256) + "\"}"), "la dirección no puede superar");
    }
}
