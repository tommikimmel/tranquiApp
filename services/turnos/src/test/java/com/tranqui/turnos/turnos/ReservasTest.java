package com.tranqui.turnos.turnos;

import com.tranqui.eventos.data.DisponibilidadProfesionalData.Franja;
import com.tranqui.eventos.data.TarifasProfesionalData.Tarifa;
import com.tranqui.turnos.agenda.Horarios;
import com.tranqui.turnos.datos.EmbudoWeb;
import com.tranqui.turnos.datos.Personas;
import com.tranqui.turnos.datos.Profesionales;
import com.tranqui.turnos.datos.Turno;
import com.tranqui.turnos.datos.Turnos;
import com.tranqui.turnos.interno.ClienteInterno;
import com.tranqui.turnos.seguridad.UsuarioJwt;
import com.tranqui.turnos.web.Dtos;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.ResourceAccessException;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Las reglas de la reserva: tarifa, agenda, precio, afiliado y cuenta de Mercado Pago, antes de guardar nada. */
class ReservasTest {

    private static final LocalDate FECHA = LocalDate.now().plusDays(4);
    private static final LocalTime HORA = LocalTime.of(10, 0);
    private static final UsuarioJwt.Usuario ANA = new UsuarioJwt.Usuario("ana@mail.com", "PACIENTE", 1L);
    private static final UsuarioJwt.Usuario LUCIA = new UsuarioJwt.Usuario("lucia@mail.com", "PSIQUIATRA", 2L);
    private static final ClienteInterno.PacienteMonolito COMPLETA = new ClienteInterno.PacienteMonolito(1L, 0, "PACIENTE", "ana@mail.com",
            "Ana", "Paz", null, null, null, null, null, "F", LocalDate.of(1990, 3, 7), null, "DNI", 30111222, null, null, null, null, null, true);
    private static final ClienteInterno.PacienteMonolito INCOMPLETA = new ClienteInterno.PacienteMonolito(1L, 0, "PACIENTE", "ana@mail.com",
            "Ana", null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, true);

    private final Turnos turnos = mock(Turnos.class);
    private final Personas personas = mock(Personas.class);
    private final Profesionales profesionales = mock(Profesionales.class);
    private final Horarios horarios = mock(Horarios.class);
    private final ClienteInterno interno = mock(ClienteInterno.class);
    private final Publicador publicador = mock(Publicador.class);
    private final EmbudoWeb embudo = mock(EmbudoWeb.class);
    private final TransactionTemplate tx = mock(TransactionTemplate.class);

    @BeforeEach
    @SuppressWarnings("unchecked")
    void setUp() {
        agenda(true, true, new BigDecimal("70000"));
        when(personas.porId(2L)).thenReturn(Optional.of(persona(2L, true)));
        when(horarios.disponibles(eq(2L), eq(FECHA), anyString())).thenReturn(List.of(HORA));
        when(horarios.duracion(2L)).thenAnswer(inv -> new Horarios(turnos, profesionales, interno).duracion(2L));
        when(profesionales.tarifa(eq(2L), anyString())).thenReturn(Optional.empty());
        ofrece("particular", "70000");
        when(personas.porEmail("ana@mail.com")).thenReturn(Optional.of(COMPLETA.persona(false)));
        when(interno.buscarOCrearPaciente(any())).thenReturn(COMPLETA);
        when(tx.execute(any())).thenAnswer(inv -> ((TransactionCallback<Turno>) inv.getArgument(0)).doInTransaction(null));
        when(turnos.crear(any())).thenAnswer(inv -> {
            Turno t = inv.getArgument(0);
            t.id = 50L;
            return t;
        });
    }

    private void ofrece(String servicio, String precio) {
        when(profesionales.tarifa(2L, servicio)).thenReturn(Optional.of(tarifa(servicio, precio, true, false, null, null, true, false)));
    }

    private void agenda(boolean online, boolean presencial, BigDecimal precio) {
        agenda(45, online, presencial, precio);
    }

    private void agenda(Integer duracion, boolean online, boolean presencial, BigDecimal precio) {
        when(profesionales.porId(2L)).thenReturn(Optional.of(new Profesionales.Agenda(2L, duracion, 0, online, presencial, precio,
                "Consultorio 4", null, null, null, null, null, null)));
    }

    private static Personas.Persona persona(long id, boolean mp) {
        return new Personas.Persona(id, 0, "PSIQUIATRA", "lucia@mail.com", "Lucía", "Paz", null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, true, mp);
    }

    private static Tarifa tarifa(String id, String precio, boolean habilitado, boolean obraSocial, String online, String presencial,
                                 boolean agenda, boolean receta) {
        return new Tarifa(id, id, new BigDecimal(precio), habilitado, obraSocial, null, online != null ? new BigDecimal(online) : null,
                presencial != null ? new BigDecimal(presencial) : null, agenda, receta);
    }

    private Reservas reservas(boolean mp, boolean simulado) {
        return new Reservas(turnos, personas, profesionales, horarios, interno, publicador, embudo, tx, mp, simulado);
    }

    private static Dtos.ReservaTurnoDto dto(String tipo, String modalidad, String servicioId, String obraSocial, String afiliado) {
        return new Dtos.ReservaTurnoDto(2L, FECHA, HORA, tipo, modalidad, servicioId, obraSocial, null, afiliado, "Ana",
                " Ana@Mail.com ", "1155556666", "sesion-web");
    }

    private Turno creado() {
        ArgumentCaptor<Turno> captor = ArgumentCaptor.forClass(Turno.class);
        verify(turnos).crear(captor.capture());
        return captor.getValue();
    }

    @Test
    void datosFueraDeDominio_seRechazan() {
        assertThatThrownBy(() -> reservas(false, false).reservar(dto("VIP", "ONLINE", null, null, null), ANA))
                .hasMessageContaining("Tipo de turno inválido");
        assertThatThrownBy(() -> reservas(false, false).reservar(dto("PARTICULAR", "TELEPATIA", null, null, null), ANA))
                .hasMessageContaining("Modalidad inválida");
        when(turnos.tieneTurnoActivo(eq("ana@mail.com"), any())).thenReturn(true);
        assertThatThrownBy(() -> reservas(false, false).reservar(dto("PARTICULAR", "ONLINE", null, null, null), ANA))
                .hasMessageContaining("Ya tenés un turno activo");
    }

    @Test
    void pacienteSinDatos_noReserva_salvoQueLoCargueElProfesionalEnSuAgenda() {
        when(personas.porEmail("ana@mail.com")).thenReturn(Optional.of(INCOMPLETA.persona(false)));
        when(interno.paciente(1L)).thenReturn(INCOMPLETA);
        when(interno.buscarOCrearPaciente(any())).thenReturn(INCOMPLETA);
        Dtos.ReservaTurnoDto dto = dto("PARTICULAR", "ONLINE", null, null, null);

        assertThatThrownBy(() -> reservas(false, false).reservar(dto, ANA)).isInstanceOf(IllegalStateException.class)
                .hasMessage("Para reservar, completá tus datos: apellido, sexo, fecha de nacimiento, documento.");
        verify(interno, never()).buscarOCrearPaciente(any());
        verify(turnos, never()).crear(any());

        assertThat(reservas(false, false).reservar(dto, LUCIA).turnoId()).isEqualTo(50L);
    }

    @Test
    void pacienteQueTodaviaNoEstaEnLaCopia_seBuscaEnIdentidadPorSuId() {
        when(personas.porEmail("ana@mail.com")).thenReturn(Optional.empty());
        Dtos.ReservaTurnoDto dto = dto("PARTICULAR", "ONLINE", null, null, null);
        assertThatThrownBy(() -> reservas(false, false).reservar(dto, new UsuarioJwt.Usuario("ana@mail.com", "PACIENTE")))
                .isInstanceOf(ServicioNoDisponibleException.class);
        when(interno.paciente(1L)).thenReturn(COMPLETA);
        assertThat(reservas(false, false).reservar(dto, ANA).turnoId()).isEqualTo(50L);
    }

    @Test
    void datosQueIdentidadRechaza_400ConSuMensaje() {
        String mensaje = "Datos del paciente inválidos: el mail del paciente no es válido.";
        when(interno.buscarOCrearPaciente(any())).thenThrow(HttpClientErrorException.create(HttpStatus.BAD_REQUEST, "", new HttpHeaders(),
                mensaje.getBytes(StandardCharsets.UTF_8), null));
        assertThatThrownBy(() -> reservas(false, false).reservar(dto("PARTICULAR", "ONLINE", null, null, null), LUCIA))
                .isInstanceOf(IllegalArgumentException.class).hasMessage(mensaje);
    }

    @Test
    void sobreturnoEnElPasado_400() {
        ofrece("sobreturno", "90000");
        Dtos.ReservaTurnoDto ayer = new Dtos.ReservaTurnoDto(2L, LocalDate.now().minusDays(1), HORA, "SOBRETUNO", "ONLINE", null, null, null,
                null, "Ana", "ana@mail.com", "1155556666", null);
        assertThatThrownBy(() -> reservas(false, false).reservar(ayer, ANA)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void laSesionDelEmbudo_soloSiReservaElPaciente() {
        reservas(false, false).reservar(dto("PARTICULAR", "ONLINE", null, null, null), LUCIA);
        verify(embudo, never()).turnoReservado(any(), any());
        reservas(false, false).reservar(dto("PARTICULAR", "ONLINE", null, null, null), ANA);
        verify(embudo).turnoReservado(50L, "sesion-web");
    }

    @Test
    void medicoInexistente() {
        when(profesionales.porId(2L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> reservas(false, false).reservar(dto("PARTICULAR", "ONLINE", null, null, null), ANA))
                .isInstanceOf(NoEncontradoException.class);
        Dtos.ReservaTurnoDto sinMedico = new Dtos.ReservaTurnoDto(null, FECHA, HORA, null, null, null, null, null, null, null, null, null, null);
        assertThatThrownBy(() -> reservas(false, false).reservar(sinMedico, ANA)).isInstanceOf(NoEncontradoException.class);
    }

    @Test
    void particular_conElPrecioDeSuTarifaYTodoPublicado() {
        Dtos.TurnoResponseDto r = reservas(false, false).reservar(dto("PARTICULAR", "ONLINE", null, null, null), ANA);
        assertThat(r.turnoId()).isEqualTo(50L);
        Turno t = creado();
        assertThat(t.precio).isEqualByComparingTo("70000");
        assertThat(t.horaFin).isEqualTo(HORA.plusMinutes(45));
        assertThat(t.estado).isEqualTo(Turno.PENDIENTE_PAGO);
        verify(personas).guardar(any());
        verify(publicador).reservado(any(), anyString());
        verify(publicador).actualizado(any());
    }

    @Test
    void sinModalidad_seDeduceOSePide() {
        assertThatThrownBy(() -> reservas(false, false).reservar(dto(null, null, null, null, null), ANA))
                .hasMessageContaining("presencial u online");
        agenda(false, true, null);
        reservas(false, false).reservar(dto(null, null, null, null, null), ANA);
        Turno t = creado();
        assertThat(t.modalidad).isEqualTo("PRESENCIAL");
        assertThat(t.tipo).isEqualTo("PARTICULAR");
    }

    @Test
    void horarioNoLibre_oSobreturnoOcupado() {
        when(horarios.disponibles(eq(2L), eq(FECHA), anyString())).thenReturn(List.of());
        assertThatThrownBy(() -> reservas(false, false).reservar(dto("PARTICULAR", "ONLINE", null, null, null), ANA))
                .hasMessageContaining("ya no está disponible");

        Turno ocupado = new Turno();
        ocupado.horaInicio = HORA;
        when(turnos.delDia(2L, FECHA)).thenReturn(List.of(ocupado));
        ofrece("sobreturno", "90000");
        assertThatThrownBy(() -> reservas(false, false).reservar(dto("SOBRETUNO", "ONLINE", null, null, null), ANA))
                .hasMessageContaining("sobreturno");
    }

    @Test
    void sobreturnoLibre_conSuPrecio() {
        when(turnos.delDia(2L, FECHA)).thenReturn(List.of());
        when(horarios.duracion(2L)).thenReturn(60);
        ofrece("sobreturno", "90000");
        reservas(false, false).reservar(dto("SOBRETUNO", "ONLINE", null, null, null), ANA);
        Turno t = creado();
        assertThat(t.servicioId).isEqualTo("sobreturno");
        assertThat(t.horaFin).isEqualTo(HORA.plusMinutes(60));
        assertThat(t.precio).isEqualByComparingTo("90000");
    }

    private void reservarA(String tipo, LocalDate fecha, LocalTime hora) {
        ofrece("sobreturno", "90000");
        when(horarios.disponibles(2L, fecha, "ONLINE")).thenReturn(List.of(hora));
        reservas(false, false).reservar(new Dtos.ReservaTurnoDto(2L, fecha, hora, tipo, "ONLINE", null, null, null, null, "Ana",
                "ana@mail.com", "1155556666", null), ANA);
    }

    @ParameterizedTest
    @CsvSource({
            "PARTICULAR, 30, 09:30", "PARTICULAR, 45, 09:45", "PARTICULAR, 60, 10:00", "PARTICULAR, , 09:45",
            "SOBRETUNO, 30, 09:30", "SOBRETUNO, 45, 09:45", "SOBRETUNO, 60, 10:00", "SOBRETUNO, , 09:45",
    })
    void laHoraDeFinSaleDeLaDuracionDelProfesional(String tipo, Integer duracion, LocalTime fin) {
        agenda(duracion, true, true, BigDecimal.TEN);
        reservarA(tipo, LocalDate.of(2030, 1, 7), LocalTime.of(9, 0));
        assertThat(creado().horaFin).isEqualTo(fin);
    }

    @Test
    void conTurnosDe30_laReservaDeLas9NoTapaLas9y30() {
        LocalDate fecha = LocalDate.of(2030, 1, 7);
        agenda(30, true, true, BigDecimal.TEN);
        reservarA("PARTICULAR", fecha, LocalTime.of(9, 0));
        Turno t = creado();
        t.estado = Turno.CONFIRMADO;
        when(turnos.delDia(2L, fecha)).thenReturn(List.of(t));
        when(profesionales.franjas(2L, "ONLINE")).thenReturn(List.of(new Franja(fecha.getDayOfWeek().getValue(), "09:00", "10:00", "ONLINE")));
        assertThat(new Horarios(turnos, profesionales, interno).disponibles(2L, fecha, "ONLINE")).containsExactly(LocalTime.of(9, 30));
    }

    @ParameterizedTest
    @CsvSource({"60, 23:00", "60, 23:30", "30, 23:30", ", 23:15"})
    void sobreturnoQueTerminaAMedianocheODespues_seRechaza(Integer duracion, LocalTime hora) {
        agenda(duracion, true, true, BigDecimal.TEN);
        assertThatThrownBy(() -> reservarA("SOBRETUNO", LocalDate.of(2030, 1, 7), hora))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("medianoche");
        verify(turnos, never()).crear(any());
    }

    @Test
    void cadaTipo_usaLaTarifaDelProfesional() {
        ofrece("receta-fuera", "45000");
        ofrece("certificado", "55000");
        ofrece("obra_social", "10500");
        reservas(false, false).reservar(dto("RECETA", "ONLINE", null, null, null), ANA);
        reservas(false, false).reservar(dto("CERTIFICADO", "ONLINE", null, null, null), ANA);
        reservas(false, false).reservar(dto("OSDE", "ONLINE", null, "OSDE", "123"), ANA);
        ArgumentCaptor<Turno> captor = ArgumentCaptor.forClass(Turno.class);
        verify(turnos, org.mockito.Mockito.times(3)).crear(captor.capture());
        assertThat(captor.getAllValues()).extracting(t -> t.precio.intValue()).containsExactly(45000, 55000, 10500);
        assertThat(captor.getAllValues()).extracting(t -> t.servicioId).containsExactly("receta-fuera", "certificado", "obra_social");
    }

    @Test
    void obraSocial_exigeAfiliadoYArmaLaMetadata() {
        when(profesionales.tarifa(2L, "osde")).thenReturn(Optional.of(tarifa("osde", "12000", true, true, null, "13000", true, false)));
        assertThatThrownBy(() -> reservas(false, false).reservar(dto("OBRA_SOCIAL", "ONLINE", null, "OSDE", " "), ANA))
                .hasMessageContaining("número de afiliado");
        reservas(false, false).reservar(dto("OBRA_SOCIAL", "PRESENCIAL", null, "OSDE", "123"), ANA);
        Turno t = creado();
        assertThat(t.metadataAfiliado).isEqualTo("OSDE - 123");
        assertThat(t.precio).isEqualByComparingTo("13000");
    }

    @Test
    void metadataDelAfiliado_casos() {
        reservas(false, false).reservar(dto("PARTICULAR", "ONLINE", null, "OSDE", "OSDE 210 - 123"), ANA);
        reservas(false, false).reservar(dto("PARTICULAR", "ONLINE", null, "Swiss", null), ANA);
        ArgumentCaptor<Turno> captor = ArgumentCaptor.forClass(Turno.class);
        verify(turnos, org.mockito.Mockito.times(2)).crear(captor.capture());
        assertThat(captor.getAllValues()).extracting(t -> t.metadataAfiliado).containsExactly("OSDE 210 - 123", "Swiss");
    }

    @Test
    void tarifaPropia_documentoSinAgendaConPrecioOnline() {
        when(profesionales.tarifa(2L, "informe-x")).thenReturn(Optional.of(tarifa("informe-x", "30000", true, false, "25000", null, false, false)));
        reservas(false, false).reservar(dto("PARTICULAR", "ONLINE", "informe-x", null, null), ANA);
        Turno t = creado();
        assertThat(t.servicioId).isEqualTo("informe-x");
        assertThat(t.ocupaAgenda).isFalse();
        assertThat(t.modalidad).isNull();
        assertThat(t.precio).isEqualByComparingTo("30000");
        verify(horarios, never()).disponibles(any(), any(), any());
    }

    @Test
    void tarifaPropia_conAgendaYPrecioPorModalidad_yRecetaPropia() {
        when(profesionales.tarifa(2L, "terapia")).thenReturn(Optional.of(tarifa("terapia", "30000", true, true, "25000", null, true, true)));
        assertThatThrownBy(() -> reservas(false, false).reservar(dto("PARTICULAR", "ONLINE", "terapia", null, null), ANA))
                .hasMessageContaining("afiliado");
        reservas(false, false).reservar(dto("PARTICULAR", "ONLINE", "terapia", null, "A-1"), ANA);
        Turno t = creado();
        assertThat(t.precio).isEqualByComparingTo("25000");
        assertThat(t.esReceta).isTrue();
    }

    @Test
    void servicioOculto_noSeReservaNiSeCobraOtro() {
        when(profesionales.tarifa(2L, "terapia")).thenReturn(Optional.of(tarifa("terapia", "30000", false, false, null, null, true, false)));
        assertThatThrownBy(() -> reservas(false, false).reservar(dto("PARTICULAR", "ONLINE", "terapia", null, null), ANA))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("no ofrece ese servicio");
        verify(interno, never()).buscarOCrearPaciente(any());
    }

    @Test
    void mercadoPagoSinVincular_cortaAntesDeGuardar() {
        when(personas.porId(2L)).thenReturn(Optional.of(persona(2L, false)));
        assertThatThrownBy(() -> reservas(true, false).reservar(dto("PARTICULAR", "ONLINE", null, null, null), ANA))
                .hasMessageContaining("Mercado Pago");
        reservas(true, true).reservar(dto("PARTICULAR", "ONLINE", null, null, null), ANA);
        verify(turnos).crear(any());
    }

    @Test
    void identidadCaida_503() {
        when(interno.buscarOCrearPaciente(any())).thenThrow(new ResourceAccessException("caído"));
        assertThatThrownBy(() -> reservas(false, false).reservar(dto("PARTICULAR", "ONLINE", null, null, null), ANA))
                .isInstanceOf(ServicioNoDisponibleException.class);
        verify(turnos, never()).crear(any());
    }
}
