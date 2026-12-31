package com.tranqui.eventos.data;

import com.fasterxml.jackson.annotation.JsonFormat;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

import java.time.LocalDate;

/**
 * Datos del evento turnos.pago.sobrante.v1.
 * Un pago aprobado que no es el del turno: el turno no cambia y pagos devuelve ese pago ({@code mpPaymentId}, su id en
 * Mercado Pago). Consumido por pagos. No es una cancelación: por eso no viaja en turnos.turno.cancelado.
 * {@code montoInsuficiente} (opcional): se devuelve porque no cubría el precio del turno.
 */
public record PagoSobranteData(
    @NotNull @Positive Long turnoId,
    @Positive Long pacienteId,
    @Positive Long profesionalId,
    @NotBlank String mpPaymentId,
    String motivo,
    @JsonFormat(shape = JsonFormat.Shape.STRING)
    LocalDate fecha,
    String horaInicio,
    Boolean montoInsuficiente
) {}
