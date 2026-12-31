package com.tranqui.profesionales.perfil;

import com.tranqui.eventos.data.PerfilProfesionalData;
import com.tranqui.eventos.data.TarifasProfesionalData.Tarifa;
import com.tranqui.profesionales.datos.Profesionales;
import com.tranqui.profesionales.datos.Profesionales.Profesional;
import com.tranqui.profesionales.datos.Tarifas;
import com.tranqui.profesionales.interno.ClienteInterno;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.client.ResourceAccessException;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Collections;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Las validaciones del perfil y de la agenda (las mismas que MedicoService del monolito), antes de guardar nada. */
class PerfilesValidacionTest {

    private final Profesionales profesionales = mock(Profesionales.class);
    private final Tarifas tarifas = mock(Tarifas.class);
    private final ClienteInterno interno = mock(ClienteInterno.class);
    private final TransactionTemplate tx = mock(TransactionTemplate.class);
    private final Perfiles perfiles = new Perfiles(profesionales, tarifas, mock(Publicador.class), interno, tx, false);
    private MedicoDto dto;
    private Profesional p;
    private PerfilProfesionalData guardado;

    @BeforeEach
    void setUp() {
        p = mock(Profesional.class);
        guardado = mock(PerfilProfesionalData.class);
        when(p.id()).thenReturn(2L);
        when(p.perfil()).thenReturn(guardado);
        when(profesionales.porEmail("lucia@mail.com")).thenReturn(Optional.of(p));
        when(interno.guardarIdentidad(anyLong(), any())).thenThrow(new ResourceAccessException("identidad caída"));
        dto = mock(MedicoDto.class);
    }

    private void rechaza(String mensaje) {
        assertThatThrownBy(() -> perfiles.actualizarPerfil("lucia@mail.com", dto))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining(mensaje);
    }

    @Test
    void cadaReglaDelPerfil() {
        when(dto.emailContacto()).thenReturn(" no-es-mail ");
        rechaza("email de contacto");
        when(dto.emailContacto()).thenReturn(null);

        when(dto.domicilioAtencion()).thenReturn("corto");
        rechaza("entre 8 y 140");
        when(dto.domicilioAtencion()).thenReturn(null);

        when(dto.ofrecePresencial()).thenReturn(true);
        when(dto.domicilioAtencionPiso()).thenReturn("x".repeat(21));
        rechaza("largo máximo permitido (20");
        when(dto.domicilioAtencionPiso()).thenReturn(" ");

        when(dto.fotoUrl()).thenReturn("data:image/png;base64," + "A".repeat(5 * 1024 * 1024));
        rechaza("demasiado grande");
        when(dto.fotoUrl()).thenReturn(null);

        when(dto.codigoRefeps()).thenReturn("123");
        rechaza("REFEPS");
        when(dto.codigoRefeps()).thenReturn(null);

        when(dto.selloLinea1()).thenReturn("x".repeat(41));
        rechaza("línea 1");
        when(dto.selloLinea1()).thenReturn(null);
        when(dto.selloLinea2()).thenReturn("x".repeat(41));
        rechaza("línea 2");
        when(dto.selloLinea2()).thenReturn(null);
        when(dto.selloLinea3()).thenReturn("x".repeat(26));
        rechaza("línea 3");
        verify(interno, never()).guardarIdentidad(anyLong(), any());
    }

    @Test
    void conMatriculaInfoYConIdentidadCaida_noGuardaNada() {
        when(dto.matriculaInfo()).thenReturn(new MedicoDto.MatriculaInfoDto("MN", "CABA", 12345,
                new MedicoDto.EspecialidadDto("Psiquiatría"), new MedicoDto.AsociadaDto("MP", "BA", 999)));
        when(dto.telefono()).thenReturn(" 1155556666 ");
        assertThatThrownBy(() -> perfiles.actualizarPerfil("lucia@mail.com", dto)).isInstanceOf(ServicioNoDisponibleException.class);
        when(dto.matriculaInfo()).thenReturn(new MedicoDto.MatriculaInfoDto("MN", "CABA", null, null, null));
        assertThatThrownBy(() -> perfiles.actualizarPerfil("lucia@mail.com", dto)).isInstanceOf(ServicioNoDisponibleException.class);
        verify(tx, never()).executeWithoutResult(any());
    }

    @Test
    void identidadRechazaUnDato_seMuestraSuMensajeYNoUnaCaida() {
        org.mockito.Mockito.doThrow(org.springframework.web.client.HttpClientErrorException.create(
                org.springframework.http.HttpStatus.BAD_REQUEST, "Bad Request", null,
                "Datos del profesional inválidos: el nombre es obligatorio.".getBytes(java.nio.charset.StandardCharsets.UTF_8),
                java.nio.charset.StandardCharsets.UTF_8)).when(interno).guardarIdentidad(anyLong(), any());
        rechaza("el nombre es obligatorio");
        verify(tx, never()).executeWithoutResult(any());
    }

    @Test
    void configAgenda_reglas() {
        assertThatThrownBy(() -> perfiles.actualizarConfigAgenda("lucia@mail.com", 0, null)).hasMessageContaining("mayor a 0");
        assertThatThrownBy(() -> perfiles.actualizarConfigAgenda("lucia@mail.com", 45, -1)).hasMessageContaining("negativo");
        assertThatThrownBy(() -> perfiles.actualizarPerfil("nadie@mail.com", dto)).isInstanceOf(NoEncontradoException.class);
    }

    /** Pasó las validaciones: recién ahí se llama a identidad, que en este test está caída. */
    private void acepta() {
        assertThatThrownBy(() -> perfiles.actualizarPerfil("lucia@mail.com", dto)).isInstanceOf(ServicioNoDisponibleException.class);
    }

    @Test
    void nacimiento_mayorDeEdadYVeridico() {
        for (LocalDate fecha : List.of(LocalDate.now(), LocalDate.now().minusYears(18).plusDays(1), LocalDate.of(1899, 12, 31))) {
            when(dto.fechaNacimiento()).thenReturn(fecha);
            rechaza("fecha de nacimiento");
        }
        when(dto.fechaNacimiento()).thenReturn(LocalDate.now().minusYears(18));
        acepta();
    }

    @Test
    void cuil_conDigitoVerificador() {
        for (long cuil : new long[]{99999999999L, 27123456781L, 123L, -20123456786L}) {
            when(dto.cuil()).thenReturn(cuil);
            rechaza("CUIL");
        }
        for (long cuil : new long[]{20123456786L, 27123456780L}) {
            when(dto.cuil()).thenReturn(cuil);
            acepta();
        }
        when(dto.cuil()).thenReturn(null);
        acepta();
    }

    @Test
    void aniosDeExperiencia_coherentesConLaEdad() {
        when(dto.fechaNacimiento()).thenReturn(LocalDate.now().minusYears(40));
        for (int anios : new int[]{-1, 23, 99}) {
            when(dto.aniosExperiencia()).thenReturn(anios);
            rechaza("años de experiencia");
        }
        when(dto.aniosExperiencia()).thenReturn(22);
        acepta();
        when(dto.fechaNacimiento()).thenReturn(null);
        when(dto.aniosExperiencia()).thenReturn(99);
        rechaza("años de experiencia");
    }

    @Test
    void experienciaLaboral_sinAniosFuturos() {
        int proximo = LocalDate.now().getYear() + 1;
        for (String experiencia : List.of("[{\"nombreLugar\":\"Hospital\",\"desde\":\"9999\",\"hasta\":\"\"}]",
                "[{\"nombreLugar\":\"Hospital\",\"desde\":\"2010\",\"hasta\":\"03/" + proximo + "\"}]")) {
            when(dto.experiencia()).thenReturn(experiencia);
            rechaza("experiencia laboral");
        }
        for (String experiencia : List.of("[{\"nombreLugar\":\"Sala 9999\",\"desde\":\"03/2015\",\"hasta\":\"Actualidad\"}]",
                "[1]", "[]", "texto viejo desde 9999")) {
            when(dto.experiencia()).thenReturn(experiencia);
            acepta();
        }
    }

    @Test
    void perfilViejoConDatosInvalidos_sigueGuardandoOtrosCampos() {
        LocalDate menor = LocalDate.now().minusYears(5);
        String experiencia = "[{\"desde\":\"9999\"}]";
        when(p.fechaNacimiento()).thenReturn(menor);
        when(p.cuil()).thenReturn(99999999999L);
        when(guardado.aniosExperiencia()).thenReturn(99);
        when(guardado.experiencia()).thenReturn(experiencia);
        when(guardado.matriculaNumero()).thenReturn(1234567890);
        when(tarifas.deProfesional(2L)).thenReturn(List.of(new Tarifa("vieja", "", BigDecimal.ZERO, true, false, null, null, null, true, false)));
        when(dto.fechaNacimiento()).thenReturn(menor);
        when(dto.cuil()).thenReturn(99999999999L);
        when(dto.aniosExperiencia()).thenReturn(99);
        when(dto.experiencia()).thenReturn(experiencia);
        when(dto.matriculaInfo()).thenReturn(new MedicoDto.MatriculaInfoDto("MN", "CABA", 1234567890, null, null));
        when(dto.tariffs()).thenReturn(List.of(tarifa("vieja", "", "0.00", true)));
        when(dto.descripcionPerfil()).thenReturn("Nueva descripción");
        acepta();

        // Corregir la fecha de nacimiento tampoco se traba por la experiencia vieja.
        when(dto.fechaNacimiento()).thenReturn(LocalDate.now().minusYears(40));
        acepta();
        // Ni ocultar el servicio viejo sin precio.
        when(dto.tariffs()).thenReturn(List.of(tarifa("vieja", "", "0", false)));
        acepta();
    }

    @Test
    void honorarios_precioYNombre() {
        for (MedicoDto.TarifaDto t : List.of(tarifa("a", "Consulta", "0", true), tarifa("a", "Consulta", "-500", true),
                tarifa("a", "Consulta", "-500", false), tarifa("a", "Consulta", null, true), tarifa("a", "Consulta", "10000000000", true),
                new MedicoDto.TarifaDto("a", "Consulta", BigDecimal.TEN, true, false, null, new BigDecimal("1e30"), null, true, false),
                new MedicoDto.TarifaDto("a", "Consulta", BigDecimal.TEN, true, false, null, null, BigDecimal.ZERO, true, false))) {
            when(dto.tariffs()).thenReturn(List.of(t));
            rechaza("precio");
        }
        for (MedicoDto.TarifaDto t : List.of(tarifa("a", " ", "10", true), tarifa("a", null, "10", true),
                tarifa("a", "x".repeat(101), "10", true))) {
            when(dto.tariffs()).thenReturn(List.of(t));
            rechaza("nombre");
        }
        when(dto.tariffs()).thenReturn(List.of(tarifa(" ", "Consulta", "10", true)));
        rechaza("identificador");
        when(dto.tariffs()).thenReturn(List.of(new MedicoDto.TarifaDto("a", "Consulta", BigDecimal.TEN, true, true, "x".repeat(101),
                null, null, true, false)));
        rechaza("obra social");
        when(dto.tariffs()).thenReturn(Collections.singletonList(null));
        rechaza("servicio");
        when(dto.tariffs()).thenReturn(List.of(tarifa("a", "Consulta", "9999999999.99", true)));
        acepta();
        when(dto.price()).thenReturn(new BigDecimal("-1"));
        rechaza("precio");
    }

    private static MedicoDto.TarifaDto tarifa(String id, String label, String precio, boolean visible) {
        return new MedicoDto.TarifaDto(id, label, precio != null ? new BigDecimal(precio) : null, visible, false, null, null, null, true, false);
    }
}
