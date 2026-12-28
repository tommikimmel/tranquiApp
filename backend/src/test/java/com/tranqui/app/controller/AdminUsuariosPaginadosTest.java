package com.tranqui.app.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.tranqui.app.model.Rol;
import com.tranqui.app.model.Usuario;
import com.tranqui.app.repository.UsuarioRepository;
import com.tranqui.app.service.JwtService;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Listado paginado del panel de administración contra H2 (sin COLLATE, que H2 no soporta).
 * {@link AdminUsuariosPaginadosPostgresTest} corre lo mismo contra PostgreSQL 15.
 */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:usuariosadmin;DB_CLOSE_DELAY=-1;MODE=PostgreSQL",
        "usuarios.admin.colacion="
})
@AutoConfigureMockMvc
@Transactional
class AdminUsuariosPaginadosTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtService jwtService;

    @Autowired
    private UsuarioRepository usuarioRepository;

    @Autowired
    private ObjectMapper mapper;

    private Usuario admin;
    private Usuario paciente;

    @BeforeEach
    void setUp() {
        admin = crear("zeta@tranqui.com", Rol.ADMIN, "Zoe", "Admin", null, 1);
        paciente = crear("m_1@tranqui.com", Rol.PACIENTE, "Mario", "Gil", null, 5);
        crear("m1@tranqui.com", Rol.PACIENTE, "mario", null, null, 4);
        crear("m2@tranqui.com", Rol.PACIENTE, "Mario", "Alba", null, 3);
        crear("bruno@tranqui.com", Rol.PSIQUIATRA, "Bruno", "Paz", null, 2);
        crear("carla@tranqui.com", Rol.PSIQUIATRA, "Carla", "Sosa", false, 6);
        crear("dario@tranqui.com", Rol.PSIQUIATRA, "Dario", "Ruiz", true, 6);
    }

    Usuario crear(String email, Rol rol, String nombre, String apellido, Boolean verificado, int dia) {
        return usuarioRepository.save(Usuario.builder().email(email).rol(rol).nombre(nombre).apellido(apellido)
                .verificadoAdmin(verificado).password("hash-secreto")
                .fechaRegistro(LocalDateTime.of(2026, 1, dia, 10, 0)).build());
    }

    @Test
    void pagina_devuelveSoloLaPaginaYElTotal() throws Exception {
        JsonNode porDefecto = pagina("");
        assertThat(porDefecto.get("total").asLong()).isEqualTo(7);
        assertThat(porDefecto.get("pagina").asInt()).isZero();
        assertThat(porDefecto.get("tamano").asInt()).isEqualTo(20);
        assertThat(porDefecto).hasSize(4);
        assertThat(porDefecto.toString()).doesNotContain("hash-secreto").doesNotContain("\"password\"");
        // Por registro ascendente; carla y dario empatan y desempata el id.
        assertThat(emails(porDefecto)).containsExactly("zeta@tranqui.com", "bruno@tranqui.com", "m2@tranqui.com",
                "m1@tranqui.com", "m_1@tranqui.com", "carla@tranqui.com", "dario@tranqui.com");

        JsonNode segunda = pagina("pagina=1&tamano=3");
        assertThat(segunda.get("total").asLong()).isEqualTo(7);
        assertThat(segunda.get("pagina").asInt()).isEqualTo(1);
        assertThat(emails(segunda)).containsExactly("m1@tranqui.com", "m_1@tranqui.com", "carla@tranqui.com");

        JsonNode lejana = pagina("pagina=2147483647&tamano=100");
        assertThat(lejana.get("contenido")).isEmpty();
        assertThat(lejana.get("total").asLong()).isEqualTo(7);
    }

    @Test
    void buscar_porNombreCompletoRolVisibleYTextoLiteral() throws Exception {
        assertThat(emails(pagina("buscar= BRUNO paz "))).containsExactly("bruno@tranqui.com");
        JsonNode profesionales = pagina("buscar=Profesional&tamano=2");
        assertThat(profesionales.get("total").asLong()).isEqualTo(3);
        assertThat(emails(profesionales)).containsExactly("bruno@tranqui.com", "carla@tranqui.com");
        assertThat(emails(pagina("buscar=administrador"))).containsExactly("zeta@tranqui.com");
        // El guion bajo y el porcentaje son texto, no comodines.
        assertThat(emails(pagina("buscar=m_1"))).containsExactly("m_1@tranqui.com");
        assertThat(pagina("buscar=%25").get("total").asLong()).isZero();
    }

    @Test
    void filtros_porRolYEstado() throws Exception {
        assertThat(emails(pagina("rol=ADMIN"))).containsExactly("zeta@tranqui.com");
        assertThat(pagina("rol=PACIENTE").get("total").asLong()).isEqualTo(3);
        // bruno tiene verificadoAdmin null y cuenta como pendiente.
        assertThat(emails(pagina("estado=PENDIENTE"))).containsExactly("bruno@tranqui.com", "carla@tranqui.com");
        assertThat(emails(pagina("estado=VERIFICADO"))).containsExactly("dario@tranqui.com");
        assertThat(emails(pagina("rol=PSIQUIATRA&estado=PENDIENTE&buscar=carla"))).containsExactly("carla@tranqui.com");
    }

    @Test
    void orden_ascendenteYDescendenteConNulosAlFinal() throws Exception {
        assertThat(emails(pagina("orden=usuario&rol=PACIENTE")))
                .containsExactly("m2@tranqui.com", "m_1@tranqui.com", "m1@tranqui.com");
        assertThat(emails(pagina("orden=usuario&direccion=desc&rol=PACIENTE")))
                .containsExactly("m_1@tranqui.com", "m2@tranqui.com", "m1@tranqui.com");
        assertThat(emails(pagina("orden=email&direccion=desc"))).startsWith("zeta@tranqui.com").endsWith("bruno@tranqui.com");
        // Con la misma fecha, el id desempata en el mismo sentido.
        assertThat(emails(pagina("orden=registro&direccion=desc&tamano=2")))
                .containsExactly("dario@tranqui.com", "carla@tranqui.com");
    }

    @Test
    void resumen_cuentaTodasLasCuentas() throws Exception {
        assertThat(pedir("/api/admin/users/resumen", admin).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString())
                .isEqualTo("{\"total\":7,\"pendientes\":2,\"profesionalesVerificados\":1,\"pacientes\":3}");
    }

    @ParameterizedTest
    @ValueSource(strings = {"rol=JEFE", "estado=OTRO", "orden=password", "direccion=asc;DROP", "pagina=-1", "pagina=x",
            "tamano=0", "tamano=101", "tamano=x"})
    void parametroInvalido_da400(String consulta) throws Exception {
        pedir("/api/admin/users/pagina?" + consulta, admin).andExpect(status().isBadRequest());
    }

    @ParameterizedTest
    @ValueSource(strings = {"/api/admin/users/pagina", "/api/admin/users/resumen"})
    void sinRolAdmin_da403(String ruta) throws Exception {
        pedir(ruta, paciente).andExpect(status().isForbidden());
    }

    ResultActions pedir(String ruta, Usuario usuario) throws Exception {
        return mockMvc.perform(get(URI.create(ruta))
                .cookie(new Cookie("SESSION-TOKEN", jwtService.generateToken(usuario))));
    }

    JsonNode pagina(String consulta) throws Exception {
        return mapper.readTree(pedir("/api/admin/users/pagina?" + consulta.replace(" ", "%20"), admin)
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    static List<String> emails(JsonNode pagina) {
        return pagina.get("contenido").findValuesAsText("email");
    }
}
