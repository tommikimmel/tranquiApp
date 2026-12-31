package com.tranqui.app.service;

import com.tranqui.app.model.EstadoTurno;
import com.tranqui.app.model.Rol;
import com.tranqui.app.model.TipoTurno;
import com.tranqui.app.model.Turno;
import com.tranqui.app.model.Usuario;
import com.tranqui.app.model.dto.MiCuentaDto;
import com.tranqui.app.repository.TurnoRepository;
import com.tranqui.app.repository.UsuarioRepository;
import jakarta.persistence.EntityNotFoundException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.time.LocalDate;
import java.time.LocalTime;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
class AccountServiceTest {

    @Autowired
    private AccountService accountService;

    @Autowired
    private UsuarioRepository usuarioRepository;

    @Autowired
    private TurnoRepository turnoRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    private Usuario paciente;

    @BeforeEach
    void setUp() {
        paciente = usuarioRepository.save(Usuario.builder()
                .nombre("Pedro")
                .apellido("Gómez")
                .email("pedro.cuenta." + System.nanoTime() + "@gmail.com")
                .rol(Rol.PACIENTE)
                .password(passwordEncoder.encode("ClaveVieja1"))
                .build());
    }

    @AfterEach
    void tearDown() {
        usuarioRepository.delete(paciente);
    }

    @Test
    void obtenerMiCuenta_devuelveLosDatosDelUsuario() {
        MiCuentaDto dto = accountService.obtenerMiCuenta(paciente.getEmail());
        assertEquals(paciente.getId(), dto.getId());
        assertEquals("Pedro", dto.getNombre());
        assertTrue(dto.isTienePassword());
    }

    @Test
    void obtenerMiCuenta_usuarioInexistente_lanzaEntityNotFound() {
        assertThrows(EntityNotFoundException.class,
                () -> accountService.obtenerMiCuenta("no-existe-" + System.nanoTime() + "@gmail.com"));
    }

    @Test
    void actualizarDatosPersonales_normalizaTelefonoConCodigoDePais() {
        MiCuentaDto dto = MiCuentaDto.builder()
                .nombre("Pedro")
                .apellido("Gómez")
                .telefono("11 2222 3333")
                .build();

        MiCuentaDto actualizado = accountService.actualizarDatosPersonales(paciente.getEmail(), dto);

        assertEquals("+54 11 2222 3333", actualizado.getTelefono());
    }

    @Test
    void actualizarDatosPersonales_fotoDemasiadoGrande_lanzaIllegalArgument() {
        String fotoGigante = "data:image/png;base64," + "A".repeat(5 * 1024 * 1024);
        MiCuentaDto dto = MiCuentaDto.builder().nombre("Pedro").fotoUrl(fotoGigante).build();

        assertThrows(IllegalArgumentException.class,
                () -> accountService.actualizarDatosPersonales(paciente.getEmail(), dto));
    }

    @Test
    void actualizarPreferenciasNotificacion_persisteLaBanderaDeEmail() {
        MiCuentaDto dto = accountService.actualizarPreferenciasNotificacion(paciente.getEmail(), false);
        assertFalse(dto.isNotificacionesEmailHabilitadas());
    }

    @Test
    void cambiarPassword_conActualCorrecta_actualizaElHash() {
        accountService.cambiarPassword(paciente.getEmail(), "ClaveVieja1", "ClaveNueva2");

        Usuario actualizado = usuarioRepository.findByEmail(paciente.getEmail()).orElseThrow();
        assertTrue(passwordEncoder.matches("ClaveNueva2", actualizado.getPassword()));
    }

    @Test
    void cambiarPassword_conActualIncorrecta_lanzaIllegalArgument() {
        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                () -> accountService.cambiarPassword(paciente.getEmail(), "ClaveMala", "ClaveNueva2"));
        assertTrue(ex.getMessage().contains("incorrecta"));
    }

    @Test
    void cambiarPassword_nuevaDemasiadoDebil_lanzaIllegalArgument() {
        assertThrows(IllegalArgumentException.class,
                () -> accountService.cambiarPassword(paciente.getEmail(), "ClaveVieja1", "corta1"));
    }

    @Test
    void cambiarPassword_cuentaSoloGoogleSinPasswordPrevia_noExigeActual() {
        Usuario soloGoogle = usuarioRepository.save(Usuario.builder()
                .nombre("Google User")
                .email("solo.google." + System.nanoTime() + "@gmail.com")
                .rol(Rol.PACIENTE)
                .build());
        try {
            accountService.cambiarPassword(soloGoogle.getEmail(), null, "ClaveNueva2");
            Usuario actualizado = usuarioRepository.findByEmail(soloGoogle.getEmail()).orElseThrow();
            assertTrue(passwordEncoder.matches("ClaveNueva2", actualizado.getPassword()));
        } finally {
            usuarioRepository.delete(soloGoogle);
        }
    }

    @Test
    void eliminarCuenta_anonimizaEnVezDeBorrarLaFila() {
        Long idOriginal = paciente.getId();
        String emailOriginal = paciente.getEmail();

        accountService.eliminarCuenta(emailOriginal, "ClaveVieja1");

        Usuario anonimizado = usuarioRepository.findById(idOriginal).orElseThrow();
        assertEquals("Usuario eliminado", anonimizado.getNombre());
        assertNull(anonimizado.getApellido());
        assertNull(anonimizado.getPassword());
        assertTrue(anonimizado.isCuentaEliminada());
        assertNotNull(anonimizado.getAnonimizadoEn());
        assertNotEquals(emailOriginal, anonimizado.getEmail());
        assertTrue(anonimizado.getEmail().startsWith("deleted-" + idOriginal));
    }

    @Test
    void eliminarCuenta_passwordIncorrecta_lanzaIllegalArgumentYNoAnonimiza() {
        assertThrows(IllegalArgumentException.class,
                () -> accountService.eliminarCuenta(paciente.getEmail(), "ClaveMala"));

        Usuario intacto = usuarioRepository.findByEmail(paciente.getEmail()).orElseThrow();
        assertFalse(intacto.isCuentaEliminada());
        assertEquals("Pedro", intacto.getNombre());
    }

    // Sin turnos.externo (vuelta atrás) los turnos son los del monolito.
    @Test
    void eliminarCuenta_conUnTurnoFuturoPropio_noElimina() {
        Usuario medico = usuarioRepository.save(Usuario.builder().nombre("Dra").email("dra.cuenta." + System.nanoTime() + "@gmail.com")
                .rol(Rol.PSIQUIATRA).password(passwordEncoder.encode("ClaveVieja1")).build());
        Turno turno = turnoRepository.save(Turno.builder().medico(medico).paciente(paciente).fecha(LocalDate.now().plusDays(3))
                .horaInicio(LocalTime.of(9, 0)).horaFin(LocalTime.of(9, 45)).tipo(TipoTurno.PARTICULAR)
                .estado(EstadoTurno.CONFIRMADO).precio(new java.math.BigDecimal("1000")).build());
        try {
            for (Usuario u : java.util.List.of(paciente, medico)) {
                IllegalStateException ex = assertThrows(IllegalStateException.class,
                        () -> accountService.eliminarCuenta(u.getEmail(), "ClaveVieja1"));
                assertTrue(ex.getMessage().contains("turnos pendientes"));
                assertFalse(usuarioRepository.findById(u.getId()).orElseThrow().isCuentaEliminada());
            }

            // Cancelado, ya no frena la baja.
            turno.setEstado(EstadoTurno.CANCELADO);
            turnoRepository.save(turno);
            accountService.eliminarCuenta(paciente.getEmail(), "ClaveVieja1");
            assertTrue(usuarioRepository.findById(paciente.getId()).orElseThrow().isCuentaEliminada());
        } finally {
            turnoRepository.delete(turno);
            usuarioRepository.delete(medico);
        }
    }
}
