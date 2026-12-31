package com.tranqui.turnos.web;

import com.tranqui.eventos.data.TurnoActualizadoData;
import com.tranqui.turnos.datos.Turnos;
import com.tranqui.turnos.interno.CargaInicial;
import com.tranqui.turnos.turnos.Gestion;
import com.tranqui.turnos.turnos.Publicador;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;

/**
 * Lo que turnos le responde a otros servicios (sección 4.2, solo con JWT de servicio): la resincronización de
 * la copia del monolito y los enlaces del mail de asistencia para notificaciones. Las mismas URLs que atiende
 * el monolito antes del corte y en la vuelta atrás.
 */
@RestController
@RequestMapping("/internal/turnos")
public class InternoController {

    /** {@code ResincronizacionTurnos.TurnoServicio} del monolito. */
    public record TurnoServicio(int version, TurnoActualizadoData turno) {}

    /** {@code InternoMonolitoController.EnlacesAsistenciaDto}. */
    public record EnlacesAsistencia(String confirmarUrl, String noAsistiraUrl) {}

    /** Contrato C1: lo usa identidad antes de eliminar una cuenta. */
    public record Activos(long cantidad) {}

    private final Turnos turnos;
    private final Gestion gestion;
    private final CargaInicial carga;

    public InternoController(Turnos turnos, Gestion gestion, CargaInicial carga) {
        this.carga = carga;
        this.turnos = turnos;
        this.gestion = gestion;
    }

    /** Todos, o los que cambiaron desde {@code desde} (sin los tokens de los mails). */
    @GetMapping("/turnos")
    public List<TurnoServicio> turnos(
            @RequestParam(name = "desde", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime desde) {
        exigirCargaLista();
        return turnos.cambiadosDesde(desde).stream()
                .map(t -> new TurnoServicio(t.version, Publicador.datos(t)))
                .toList();
    }

    /** Los turnos de agenda desde hoy, confirmados o esperando el pago, como paciente o como profesional. */
    @GetMapping("/activos")
    public Activos activos(@RequestParam("usuarioId") Long usuarioId) {
        exigirCargaLista();
        return new Activos(turnos.activos(usuarioId, LocalDate.now()));
    }

    private void exigirCargaLista() {
        if (!carga.listo()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Todavía se están copiando los datos iniciales");
        }
    }

    @GetMapping("/turnos/{id}/enlaces-asistencia")
    public ResponseEntity<EnlacesAsistencia> enlacesAsistencia(@PathVariable("id") Long id) {
        return gestion.enlacesAsistencia(id)
                .map(e -> ResponseEntity.ok(new EnlacesAsistencia(e[0], e[1])))
                .orElseGet(() -> ResponseEntity.notFound().build());
    }
}
