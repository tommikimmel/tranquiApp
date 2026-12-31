package com.tranqui.pagos.mp;

import com.tranqui.pagos.datos.Pagos;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Tarea única, apagada por defecto: le pregunta a Mercado Pago cómo se cobraron los pagos registrados antes de guardar ese
 * dato. Corre al arrancar, de a uno y en su propio hilo. Se puede cortar y repetir: toma solo los que faltan. No cambia
 * estados ni montos y no publica eventos.
 */
@Component
public class CompletarMedioPago {

    private static final Logger log = LoggerFactory.getLogger(CompletarMedioPago.class);

    private final Pagos pagos;
    private final Vinculacion vinculacion;
    private final MercadoPagoApi mercadoPago;
    private final boolean habilitado;

    public CompletarMedioPago(Pagos pagos, Vinculacion vinculacion, MercadoPagoApi mercadoPago,
                              @Value("${pagos.completar-medio:false}") boolean pedido,
                              @Value("${mercadopago.enabled:false}") boolean mercadoPagoHabilitado) {
        this.pagos = pagos;
        this.vinculacion = vinculacion;
        this.mercadoPago = mercadoPago;
        this.habilitado = pedido && mercadoPagoHabilitado;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void alArrancar() {
        if (!habilitado) {
            return;
        }
        Thread hilo = new Thread(this::completar, "completar-medio-pago");
        hilo.setDaemon(true);
        hilo.start();
    }

    public void completar() {
        int completos = 0;
        int fallidos = 0;
        for (Pagos.Pago p : pagos.sinMedio()) {
            try {
                String token = vinculacion.accessTokenValido(p.profesionalId()).orElse(null);
                if (token == null || Vinculacion.esDePrueba(token)) {
                    continue;
                }
                MercadoPagoApi.PagoMp mp = mercadoPago.obtenerPago(token, Long.parseLong(p.transactionId()));
                if (mp == null || mp.medio() == null || !p.referencia().equals(mp.referencia())) {
                    throw new IllegalStateException("Mercado Pago no devolvió ese pago");
                }
                pagos.guardarMedio(p.id(), mp.medio());
                completos++;
            } catch (Exception e) {
                fallidos++;
                log.warn("No se pudo completar el medio del pago {}: {}", p.id(), e.getMessage());
            }
        }
        log.info("Medio de pago de los pagos anteriores: {} completados, {} fallidos", completos, fallidos);
    }
}
