package com.tranqui.pagos.mp;

import com.tranqui.pagos.datos.Pagos;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.longThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class CompletarMedioPagoTest {

    private static final MercadoPagoApi.Medio TARJETA = new MercadoPagoApi.Medio("credit_card", "visa", BigDecimal.TEN, null);

    private final Pagos pagos = mock(Pagos.class);
    private final Vinculacion vinculacion = mock(Vinculacion.class);
    private final MercadoPagoApi mercadoPago = mock(MercadoPagoApi.class);

    private static Pagos.Pago pago(long id, long profesional) {
        return new Pagos.Pago(id, "r-" + id, id, null, profesional, 1L, String.valueOf(id), Pagos.APROBADO, BigDecimal.TEN, LocalDateTime.now());
    }

    @Test
    void siUnoFallaSigueConElResto_yNoPreguntaSinCuentaReal() throws Exception {
        when(pagos.sinMedio()).thenReturn(List.of(pago(1, 7), pago(2, 7), pago(3, 8), pago(4, 9), pago(5, 7)));
        when(vinculacion.accessTokenValido(7L)).thenReturn(Optional.of("tok"));
        when(vinculacion.accessTokenValido(8L)).thenReturn(Optional.of("dummy-1"));
        when(vinculacion.accessTokenValido(9L)).thenReturn(Optional.empty());
        when(mercadoPago.obtenerPago("tok", 1)).thenThrow(new IllegalStateException("caído"));
        when(mercadoPago.obtenerPago("tok", 2)).thenReturn(new MercadoPagoApi.PagoMp(2L, "approved", "otra", BigDecimal.TEN, TARJETA));
        when(mercadoPago.obtenerPago("tok", 5)).thenReturn(new MercadoPagoApi.PagoMp(5L, "approved", "r-5", BigDecimal.TEN, TARJETA));

        new CompletarMedioPago(pagos, vinculacion, mercadoPago, true, true).alArrancar();

        verify(pagos, timeout(5000)).guardarMedio(5L, TARJETA);
        verify(pagos, never()).guardarMedio(longThat(id -> id != 5L), any());
        verify(mercadoPago, never()).obtenerPago(anyString(), longThat(id -> id == 3 || id == 4));
    }

    @Test
    void apagada_noHaceNada() {
        new CompletarMedioPago(pagos, vinculacion, mercadoPago, false, true).alArrancar();
        new CompletarMedioPago(pagos, vinculacion, mercadoPago, true, false).alArrancar();
        verifyNoInteractions(pagos, vinculacion, mercadoPago);
    }
}
