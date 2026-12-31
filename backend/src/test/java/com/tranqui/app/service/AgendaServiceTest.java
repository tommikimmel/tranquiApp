package com.tranqui.app.service;

import com.tranqui.app.model.Disponibilidad;
import com.tranqui.app.model.Turno;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest
class AgendaServiceTest {

    // Same clock source AgendaService itself uses for "is this slot in the past" — computing
    // boundaries against plain LocalTime.now() (system default zone) here would be flaky
    // whenever the test host's default zone differs from Argentina.
    private static final java.time.ZoneId ZONE_CBA = java.time.ZoneId.of("America/Argentina/Cordoba");

    @Autowired
    private AgendaService agendaService;

    @Test
    void shouldGenerateCorrectHourlyBlocks() {
        Disponibilidad disp = Disponibilidad.builder()
                .horaInicio(LocalTime.of(9, 0))
                .horaFin(LocalTime.of(11, 0)) // Debería dar exactamente 2 bloques (09:00 y 10:00)
                .diaSemana(LocalDate.now().plusDays(1).getDayOfWeek().getValue())
                .build();

        List<Disponibilidad> disponibilidades = List.of(disp);
        List<Turno> turnosExistentes = new ArrayList<>();

        List<LocalTime> bloques = agendaService.calcularBloquesDisponibles(disponibilidades, turnosExistentes, LocalDate.now().plusDays(1));
        
        assertEquals(2, bloques.size());
        assertEquals(LocalTime.of(9, 0), bloques.get(0));
        assertEquals(LocalTime.of(10, 0), bloques.get(1));
    }

    @Test
    void whenTurnoExists_shouldNotGenerateThatBlock() {
        Disponibilidad disp = Disponibilidad.builder()
                .horaInicio(LocalTime.of(9, 0))
                .horaFin(LocalTime.of(11, 0))
                .diaSemana(LocalDate.now().plusDays(1).getDayOfWeek().getValue())
                .build();

        // Existing booking from 09:00 to 09:45
        Turno turno = Turno.builder()
                .horaInicio(LocalTime.of(9, 0))
                .horaFin(LocalTime.of(9, 45))
                .build();

        List<Disponibilidad> disponibilidades = List.of(disp);
        List<Turno> turnosExistentes = List.of(turno);

        List<LocalTime> bloques = agendaService.calcularBloquesDisponibles(disponibilidades, turnosExistentes, LocalDate.now().plusDays(1));
        
        // 09:00 block should be filtered out, leaving only 10:00 block
        assertEquals(1, bloques.size());
        assertEquals(LocalTime.of(10, 0), bloques.get(0));
    }

    // --- intervaloEntreTurnosMinutos boundary (fit-check uses only duracion, not paso) --------

    @Test
    void whenDisponibilidadWindowExactlyFitsOneSlot_thenIncludesIt() {
        // Window is exactly one turno-length long — no room for a trailing intervalo after it.
        // The fit-check only requires THIS candidate's own slot to fit (inicio + duracion <=
        // fin), not room for the next step, so a single slot must still come out.
        Disponibilidad disp = Disponibilidad.builder()
                .horaInicio(LocalTime.of(9, 0))
                .horaFin(LocalTime.of(9, 45))
                .diaSemana(LocalDate.now().plusDays(1).getDayOfWeek().getValue())
                .build();

        List<LocalTime> bloques = agendaService.calcularBloquesDisponibles(
                List.of(disp), new ArrayList<>(), LocalDate.now().plusDays(1), 45, 15);

        assertEquals(1, bloques.size());
        assertEquals(LocalTime.of(9, 0), bloques.get(0));
    }

    @Test
    void whenDisponibilidadWindowOneMinuteShortOfASlot_thenExcludesIt() {
        Disponibilidad disp = Disponibilidad.builder()
                .horaInicio(LocalTime.of(9, 0))
                .horaFin(LocalTime.of(9, 44)) // one minute short of fitting a 45-minute turno
                .diaSemana(LocalDate.now().plusDays(1).getDayOfWeek().getValue())
                .build();

        List<LocalTime> bloques = agendaService.calcularBloquesDisponibles(
                List.of(disp), new ArrayList<>(), LocalDate.now().plusDays(1), 45, 15);

        assertTrue(bloques.isEmpty());
    }

    // --- "hoy, horario ya pasado" filter -------------------------------------------------------

    @Test
    void whenFechaIsTodayAndWindowAlreadyEnded_thenAllItsSlotsAreExcluded() {
        LocalTime ahora = LocalTime.now(ZONE_CBA);
        // If it's too early in the day (e.g. before 00:46), no 45-min slot could have ended today yet.
        org.junit.jupiter.api.Assumptions.assumeTrue(
                !ahora.isBefore(LocalTime.of(0, 46)),
                "Not enough time has elapsed today in America/Argentina/Cordoba to test an already-ended window: " + ahora
        );

        LocalTime fin = ahora.minusMinutes(1);
        LocalTime inicio = ahora.isBefore(LocalTime.of(3, 0))
                ? LocalTime.of(0, 0)
                : ahora.minusHours(3);

        Disponibilidad disp = Disponibilidad.builder()
                .horaInicio(inicio)
                .horaFin(fin)
                .diaSemana(LocalDate.now(ZONE_CBA).getDayOfWeek().getValue())
                .build();

        // Cerca de la medianoche esta franja (hora real) hacía que el cálculo no terminara nunca.
        List<LocalTime> bloques = assertTimeoutPreemptively(Duration.ofSeconds(2), () -> agendaService.calcularBloquesDisponibles(
                List.of(disp), new ArrayList<>(), LocalDate.now(ZONE_CBA), 45, 15));

        assertTrue(bloques.isEmpty());
    }

    // --- Franjas que terminan cerca de la medianoche --------------------------------------------

    @ParameterizedTest
    @CsvSource({
            "21:00, 23:00, 60, 0, 21:00 22:00", // la última franja que deja cargar la agenda
            "20:50, 23:50, 45, 15, 20:50 21:50 22:50",
            "22:00, 23:59, 45, 0, 22:00 22:45",
            "23:00, 23:50, 45, 30, 23:00", // el turno entra y el paso siguiente cruza la medianoche
            "23:15, 23:50, 45, 15, ''", // terminaría justo a las 00:00, después del fin de la franja
    })
    void whenDisponibilidadEndsNearMidnight_thenStopsWithoutOfferingSlotsPastTheEnd(
            LocalTime inicio, LocalTime fin, int duracion, int intervalo, String esperados) {
        LocalDate fecha = LocalDate.of(2030, 1, 7);
        Disponibilidad disp = Disponibilidad.builder()
                .horaInicio(inicio)
                .horaFin(fin)
                .diaSemana(fecha.getDayOfWeek().getValue())
                .build();

        List<LocalTime> bloques = assertTimeoutPreemptively(Duration.ofSeconds(2), () -> agendaService.calcularBloquesDisponibles(
                List.of(disp), new ArrayList<>(), fecha, duracion, intervalo));

        assertEquals(Arrays.stream(esperados.split(" ")).filter(h -> !h.isEmpty()).map(LocalTime::parse).toList(), bloques);
    }

    // --- Filtering by día de semana across multiple Disponibilidad rows -----------------------

    @Test
    void whenMultipleDisponibilidadesAcrossDifferentDaysOfWeek_thenOnlyMatchingDayIsUsed() {
        LocalDate objetivo = LocalDate.now().plusDays(7);
        int diaObjetivo = objetivo.getDayOfWeek().getValue();
        int diaOtro = (diaObjetivo % 7) + 1; // guaranteed a different ISO day-of-week (1..7)

        Disponibilidad dispCorrecta = Disponibilidad.builder()
                .horaInicio(LocalTime.of(9, 0)).horaFin(LocalTime.of(10, 0))
                .diaSemana(diaObjetivo)
                .build();
        Disponibilidad dispOtroDia = Disponibilidad.builder()
                .horaInicio(LocalTime.of(14, 0)).horaFin(LocalTime.of(15, 0))
                .diaSemana(diaOtro)
                .build();

        List<LocalTime> bloques = agendaService.calcularBloquesDisponibles(
                List.of(dispCorrecta, dispOtroDia), new ArrayList<>(), objetivo);

        assertEquals(1, bloques.size());
        assertEquals(LocalTime.of(9, 0), bloques.get(0));
    }
}
