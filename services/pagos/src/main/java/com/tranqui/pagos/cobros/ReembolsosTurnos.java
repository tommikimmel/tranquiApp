package com.tranqui.pagos.cobros;

import com.tranqui.eventos.Topicos;
import com.tranqui.eventos.data.AlertaAdminData;
import com.tranqui.eventos.data.PagoSobranteData;
import com.tranqui.eventos.data.ReembolsoFallidoData;
import com.tranqui.eventos.data.ReembolsoRealizadoData;
import com.tranqui.eventos.data.TurnoCanceladoData;
import com.tranqui.eventos.outbox.OutboxPublisher;
import com.tranqui.pagos.datos.Pagos;
import com.tranqui.pagos.datos.Reembolsos;
import com.tranqui.pagos.mp.MercadoPagoApi;
import com.tranqui.pagos.mp.Vinculacion;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

/**
 * El reembolso de un turno cancelado (decisión 3 de la spec) o de un pago de más. Turnos decide si corresponde con la política
 * de siempre (48 hs, o cancela el profesional) y lo informa en {@code turnos.turno.cancelado}; acá se pide a
 * Mercado Pago con el token del profesional y se avisa con {@code pagos.reembolso.realizado} (el segundo mail
 * al paciente) o {@code pagos.reembolso.fallido} (se revisa a mano). Un reembolso por pago como máximo.
 */
@Service
public class ReembolsosTurnos {

    private static final Logger log = LoggerFactory.getLogger(ReembolsosTurnos.class);
    /** El resultado que manda turnos cuando el reembolso lo hace este servicio (en la vuelta atrás, lo hace él). */
    static final String EN_PROCESO = "EN_PROCESO";

    private final Pagos pagos;
    private final Reembolsos reembolsos;
    private final Vinculacion vinculacion;
    private final MercadoPagoApi mercadoPago;
    private final OutboxPublisher outbox;
    private final boolean habilitado;

    public ReembolsosTurnos(Pagos pagos, Reembolsos reembolsos, Vinculacion vinculacion, MercadoPagoApi mercadoPago,
                            OutboxPublisher outbox, @Value("${mercadopago.enabled:false}") boolean habilitado) {
        this.pagos = pagos;
        this.reembolsos = reembolsos;
        this.vinculacion = vinculacion;
        this.mercadoPago = mercadoPago;
        this.outbox = outbox;
        this.habilitado = habilitado;
    }

    /** El turno, para los avisos. */
    private record DatosTurno(Long id, Long pacienteId, Long profesionalId, LocalDate fecha, String horaInicio) {}

    /** Se cancela con reembolso: se devuelve todo lo que tenga aprobado, también un pago de más que todavía no se devolvió. */
    @Transactional
    public void alCancelar(TurnoCanceladoData d) {
        if (!d.correspondeReembolso() || !EN_PROCESO.equals(d.resultadoReembolso())) {
            return;
        }
        DatosTurno turno = new DatosTurno(d.turnoId(), d.pacienteId(), d.profesionalId(), d.fecha(), d.horaInicio());
        List<Pagos.Pago> aprobados = pagos.aprobadosDeTurno(d.turnoId());
        if (aprobados.isEmpty()) {
            if (!reembolsos.existe(d.turnoId())) {
                log.error("Turno {} cancelado con reembolso pero sin un pago aprobado registrado", d.turnoId());
                fallido(turno, "No hay un pago aprobado registrado para el turno.");
            }
            return;
        }
        String motivo = "PROFESIONAL".equals(d.canceladoPor()) ? "Cancelado por profesional" : "Cancelación con anticipación > 48hs";
        for (Pagos.Pago pago : aprobados) {
            reembolsar(pago, turno, motivo, null, null);
        }
    }

    /** Un pago que no es el del turno: se devuelve ese y el turno no cambia. */
    @Transactional
    public void alSobrar(PagoSobranteData d) {
        DatosTurno turno = new DatosTurno(d.turnoId(), d.pacienteId(), d.profesionalId(), d.fecha(), d.horaInicio());
        Optional<Pagos.Pago> pago = pagos.porTransaccion(d.mpPaymentId()).filter(p -> d.turnoId().equals(p.turnoId()));
        if (pago.isEmpty()) {
            log.error("El pago {} a devolver no está registrado para el turno {}", d.mpPaymentId(), d.turnoId());
            fallido(turno, "El pago a devolver no está registrado para el turno.");
            return;
        }
        if (Pagos.APROBADO.equals(pago.get().estado())) {
            reembolsar(pago.get(), turno, d.motivo(), true, d.montoInsuficiente());
        }
    }

    /** El segundo pago de un documento de la API de conceptos (sin turno: lo decide pagos). */
    @Transactional
    public void documentoDuplicado(String transactionId) {
        pagos.porTransaccion(transactionId).ifPresent(p -> reembolsar(p, null, "El documento ya estaba pago", true, null));
    }

    /** Un pago que no cubre el precio de un documento (sin turno: lo decide pagos). */
    @Transactional
    public void documentoInsuficiente(String transactionId) {
        pagos.porTransaccion(transactionId).ifPresent(p -> reembolsar(p, null, "El pago no cubría el precio", true, true));
    }

    /** Con la fila del pago tomada: una vez por pago aunque el evento se repita o lleguen dos a la vez. */
    private void reembolsar(Pagos.Pago pago, DatosTurno turno, String motivo, Boolean sobrante, Boolean insuficiente) {
        if (reembolsos.existeDelPago(pago.id())) {
            return;
        }
        Long turnoId = turno != null ? turno.id() : null;
        try {
            pedirAMercadoPago(pago);
        } catch (Exception e) {
            log.error("Mercado Pago no aceptó el reembolso de {} (pago {})", pago.referencia(), pago.transactionId(), e);
            reembolsos.registrar(pago.id(), turnoId, Reembolsos.FALLIDO, pago.monto(), motivo, e.getMessage());
            if (turno != null) {
                fallido(turno, e.getMessage());
            } else {
                outbox.publicar(Topicos.PAGOS_ALERTA_ADMIN_V1, "alerta", "reembolso:" + pago.id(), 1, new AlertaAdminData(
                        "Reembolso para revisar", "No se pudo devolver el pago " + pago.transactionId() + " de Mercado Pago ("
                        + pago.referencia() + "). Motivo de la devolución: " + motivo + ". Hay que devolverlo a mano."));
            }
            return;
        }
        Long reembolsoId = reembolsos.registrar(pago.id(), turnoId, Reembolsos.REALIZADO, pago.monto(), motivo, null)
                .orElseThrow();
        pagos.cambiarEstado(pago.id(), Pagos.REEMBOLSADO);
        if (turno != null) {
            outbox.publicar(Topicos.PAGOS_REEMBOLSO_REALIZADO_V1, "pago", String.valueOf(pago.id()), 2,
                    new ReembolsoRealizadoData(reembolsoId, pago.id(), turno.id(), pago.monto(), motivo, turno.pacienteId(),
                            turno.profesionalId(), turno.fecha(), turno.horaInicio(), true, pago.transactionId(), sobrante, insuficiente));
        } else if (Boolean.TRUE.equals(insuficiente)) {
            outbox.publicar(Topicos.PAGOS_REEMBOLSO_REALIZADO_V1, "pago", String.valueOf(pago.id()), 2,
                    new ReembolsoRealizadoData(reembolsoId, pago.id(), null, pago.monto(), motivo, pago.pacienteId(),
                            pago.profesionalId(), null, null, true, pago.transactionId(), sobrante, true));
        }
    }

    private void pedirAMercadoPago(Pagos.Pago pago) throws Exception {
        if (!habilitado) {
            log.info("Reembolso del pago {} sin pedirlo a Mercado Pago (simulación o local).", pago.transactionId());
            return;
        }
        String token = vinculacion.accessTokenValido(pago.profesionalId())
                .orElseThrow(() -> new IllegalStateException("El profesional desvinculó su cuenta de Mercado Pago."));
        if (Vinculacion.esDePrueba(token)) {
            log.info("Reembolso del pago {} sin pedirlo a Mercado Pago (cuenta de prueba).", pago.transactionId());
            return;
        }
        long paymentId = Long.parseLong(pago.transactionId());
        try {
            mercadoPago.reembolsar(token, paymentId);
        } catch (Exception e) {
            if (!yaDevuelto(token, paymentId)) {
                throw e;
            }
            log.warn("El pago {} ya estaba devuelto en Mercado Pago", paymentId);
        }
    }

    /** Un intento anterior que no llegó a guardarse, o lo devolvió el profesional desde Mercado Pago. */
    private boolean yaDevuelto(String token, long paymentId) {
        try {
            MercadoPagoApi.PagoMp pago = mercadoPago.obtenerPago(token, paymentId);
            return pago != null && "refunded".equals(pago.estado());
        } catch (Exception e) {
            log.warn("No se pudo consultar el pago {} en Mercado Pago: {}", paymentId, e.getMessage());
            return false;
        }
    }

    private void fallido(DatosTurno d, String motivo) {
        outbox.publicar(Topicos.PAGOS_REEMBOLSO_FALLIDO_V1, "turno", String.valueOf(d.id()), 1,
                new ReembolsoFallidoData(d.id(), d.pacienteId(), d.profesionalId(), d.fecha(), d.horaInicio(), motivo));
    }
}
