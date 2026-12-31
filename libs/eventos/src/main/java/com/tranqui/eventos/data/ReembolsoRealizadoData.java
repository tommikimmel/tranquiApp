package com.tranqui.eventos.data;

import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;

import com.fasterxml.jackson.annotation.JsonFormat;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * Datos del evento pagos.reembolso.realizado.v1.
 * Consumido por turnos (marcar reembolso) y notificaciones (envío de comprobante).
 *
 * <p>Campos opcionales agregados en la Fase 4: paciente, profesional y fecha del turno para el mail, y
 * {@code avisarPaciente}. Con el servicio de pagos el reembolso llega después de la cancelación, así que
 * notificaciones manda un segundo mail confirmándolo; el monolito (vuelta atrás) lo hace dentro de la
 * cancelación y su mail ya lo dice, por eso no lo marca.
 *
 * <p>También opcionales: {@code mpPaymentId}, el pago devuelto (sin él, es el del turno), y {@code pagoSobrante}: se
 * devolvió un pago que no era el del turno, así que el turno no cambia. {@code montoInsuficiente}: ese pago no cubría el
 * precio. Sin {@code turnoId}, el pago era de un documento de la API de conceptos.
 */
public record ReembolsoRealizadoData(
    @Positive Long reembolsoId,
    @Positive Long pagoId,
    @Positive Long turnoId,
    @PositiveOrZero BigDecimal monto,
    String motivo,
    @Positive Long pacienteId,
    @Positive Long profesionalId,
    @JsonFormat(shape = JsonFormat.Shape.STRING)
    LocalDate fecha,
    String horaInicio,
    Boolean avisarPaciente,
    String mpPaymentId,
    Boolean pagoSobrante,
    Boolean montoInsuficiente
) {
    /** Sin el pago devuelto (los productores anteriores). */
    public ReembolsoRealizadoData(Long reembolsoId, Long pagoId, Long turnoId, BigDecimal monto, String motivo, Long pacienteId,
                                  Long profesionalId, LocalDate fecha, String horaInicio, Boolean avisarPaciente) {
        this(reembolsoId, pagoId, turnoId, monto, motivo, pacienteId, profesionalId, fecha, horaInicio, avisarPaciente, null, null, null);
    }

    public ReembolsoRealizadoData(Long reembolsoId, Long pagoId, Long turnoId, BigDecimal monto, String motivo) {
        this(reembolsoId, pagoId, turnoId, monto, motivo, null, null, null, null, null, null, null, null);
    }
}
