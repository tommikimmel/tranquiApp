package com.tranqui.turnos.turnos;

import com.tranqui.eventos.data.CheckoutCreadoData;
import com.tranqui.eventos.data.MeetCreadoData;
import com.tranqui.eventos.data.PagoAprobadoData;
import com.tranqui.eventos.data.PagoRechazadoData;
import com.tranqui.eventos.data.ReembolsoRealizadoData;
import com.tranqui.turnos.agenda.Horarios;
import com.tranqui.turnos.datos.EmbudoWeb;
import com.tranqui.turnos.datos.Turno;
import com.tranqui.turnos.datos.Turnos;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.Optional;

/**
 * Lo que turnos hace con los eventos de pagos y del calendario: confirma el turno pagado (lo que hacía
 * {@code PagoWebhookHandler} en el monolito), registra el pago rechazado y el reembolso, guarda el link del
 * checkout y el Meet. Todos son idempotentes.
 */
@Service
public class Cobros {

    private static final Logger log = LoggerFactory.getLogger(Cobros.class);

    private final Turnos turnos;
    private final Publicador publicador;
    private final Gestion gestion;
    private final Horarios horarios;
    private final EmbudoWeb embudo;

    public Cobros(Turnos turnos, Publicador publicador, Gestion gestion, Horarios horarios, EmbudoWeb embudo) {
        this.turnos = turnos;
        this.publicador = publicador;
        this.gestion = gestion;
        this.horarios = horarios;
        this.embudo = embudo;
    }

    private Optional<Turno> turno(Long id, String evento) {
        if (id == null) {
            return Optional.empty(); // un documento de la API de conceptos: no es un turno
        }
        Optional<Turno> t = turnos.porIdParaActualizar(id);
        if (t.isEmpty()) {
            log.warn("{} de un turno que no existe: {}", evento, id);
        }
        return t;
    }

    /**
     * Cada pago aprobado es EL pago del turno o se devuelve. El primero confirma el turno. Es un pago de más si el turno ya
     * tuvo otro, o si lo canceló una persona (o no se sabe quién): se devuelve y el turno queda como está. También se devuelve
     * el que no cubre el precio, y el turno sigue esperando el pago. El turno que
     * venció o cuyo pago se abandonó se confirma si el horario sigue libre; si no, queda cancelado con reembolso.
     */
    @Transactional
    public void pagoAprobado(PagoAprobadoData d) {
        turno(d.turnoId(), "pagos.pago.aprobado").ifPresent(t -> {
            boolean yaTuvoPago = t.tienePagoAprobado() || Turno.PAGO_REEMBOLSADO.equals(t.pagoEstado);
            if (yaTuvoPago && (t.pagoTransactionId == null || t.pagoTransactionId.equals(d.mpPaymentId()))) {
                return; // el mismo aviso repetido
            }
            boolean caido = Turno.CANCELADO.equals(t.estado) || Turno.EXPIRADO.equals(t.estado);
            boolean loCanceloUnaPersona = Turno.CANCELADO.equals(t.estado) && !"SISTEMA".equals(t.canceladoPor);
            if (yaTuvoPago || loCanceloUnaPersona) {
                log.warn("Pago {} de más en el turno {} ({}): se devuelve", d.mpPaymentId(), t.id, t.estado);
                publicador.pagoSobrante(t, d.mpPaymentId(), yaTuvoPago ? "El turno ya tenía un pago" : "El turno estaba cancelado", null);
                return;
            }
            if (d.monto() != null && d.monto().compareTo(t.precio) < 0) {
                log.warn("Pago {} menor al precio del turno {}: se devuelve", d.mpPaymentId(), t.id);
                publicador.pagoSobrante(t, d.mpPaymentId(), "El pago no cubría el precio", true);
                return;
            }
            t.pagoTransactionId = d.mpPaymentId();
            t.pagoEstado = Turno.PAGO_APROBADO;
            t.pagoMonto = t.precio;
            t.pagoFecha = LocalDateTime.now();
            if (Turno.CONFIRMADO.equals(t.estado)) { // confirmado sin un pago registrado: es el suyo
                turnos.guardar(t);
                publicador.actualizado(t);
                return;
            }
            if (t.ocupaAgenda && !horarioLibre(t, caido)) {
                t.estado = Turno.CANCELADO;
                t.canceladoPor = "SISTEMA";
                turnos.guardar(t, "SISTEMA", "HORARIO_TOMADO");
                log.warn("Pago aprobado del turno {} cuyo horario ya no está disponible: se reembolsa", t.id);
                publicador.cancelado(t, "SISTEMA", "El horario ya no estaba disponible cuando se acreditó el pago", "EN_PROCESO");
                publicador.actualizado(t);
                return;
            }
            t.estado = Turno.CONFIRMADO;
            t.canceladoPor = null;
            turnos.guardar(t, "SISTEMA", "PAGO_APROBADO");
            String direccion = "ONLINE".equals(t.modalidad) ? null : gestion.direccion(t);
            publicador.confirmado(t, t.ocupaAgenda ? Etiquetas.tipoTurno(t) : null, t.ocupaAgenda ? null : Etiquetas.tipoDocumento(t),
                    direccion);
            publicador.actualizado(t);
            embudo.pagoRealizado(t.id);
        });
    }

    /** Con la fila del turno ya tomada. Una reserva sin pagar deja de ocupar a los 5 minutos: también se controla. */
    private boolean horarioLibre(Turno t, boolean caido) {
        if (caido && LocalDateTime.of(t.fecha, t.horaInicio).isBefore(LocalDateTime.now())) {
            return false;
        }
        turnos.bloquearReservas(t.medicoId, t.pacienteId);
        return !horarios.choca(t, t.fecha, t.horaInicio, t.horaFin);
    }

    /** Un pago por turno: un rechazo no pisa otro intento ni el aprobado. El horario lo libera el vencimiento. */
    @Transactional
    public void pagoRechazado(PagoRechazadoData d) {
        turno(d.turnoId(), "pagos.pago.rechazado").ifPresent(t -> {
            if (t.pagoEstado != null) {
                return;
            }
            t.pagoTransactionId = d.mpPaymentId();
            t.pagoEstado = Turno.PAGO_RECHAZADO;
            t.pagoMonto = t.precio;
            t.pagoFecha = LocalDateTime.now();
            turnos.guardar(t);
            publicador.actualizado(t);
        });
    }

    @Transactional
    public void reembolsado(ReembolsoRealizadoData d) {
        turno(d.turnoId(), "pagos.reembolso.realizado").ifPresent(t -> {
            if (t.pagoEstado == null || Turno.PAGO_REEMBOLSADO.equals(t.pagoEstado)) {
                return;
            }
            if (d.mpPaymentId() != null && !d.mpPaymentId().equals(t.pagoTransactionId)) {
                return; // devolvieron un pago de más: el del turno sigue igual
            }
            t.pagoEstado = Turno.PAGO_REEMBOLSADO;
            turnos.guardar(t);
            publicador.actualizado(t);
        });
    }

    /** El link del checkout, para "Mis turnos" del paciente (solo mientras espera el pago). */
    @Transactional
    public void checkout(CheckoutCreadoData d) {
        turno(d.turnoId(), "pagos.checkout.creado").ifPresent(t -> {
            if (!Turno.PENDIENTE_PAGO.equals(t.estado) || d.checkoutUrl().equals(t.checkoutUrl)) {
                return;
            }
            t.checkoutUrl = d.checkoutUrl();
            turnos.guardar(t);
            publicador.actualizado(t);
        });
    }

    /** El Meet y el evento de Google que creó el calendario para el turno confirmado. */
    @Transactional
    public void meet(MeetCreadoData d) {
        turno(d.turnoId(), "calendario.meet.creado").ifPresent(t -> {
            boolean cambia = false;
            if (d.meetUrl() != null && !d.meetUrl().isBlank() && !d.meetUrl().equals(t.telemedicinaUrl)) {
                t.telemedicinaUrl = d.meetUrl();
                cambia = true;
            }
            if (d.googleEventId() != null && !d.googleEventId().equals(t.googleEventId)) {
                t.googleEventId = d.googleEventId();
                cambia = true;
            }
            if (cambia) {
                turnos.guardar(t);
                publicador.actualizado(t);
            }
        });
    }
}
