package com.tranqui.app.service;

import com.tranqui.app.repository.TurnoRepository;
import com.tranqui.eventos.ValidadorEventos;
import com.tranqui.eventos.jwt.ServiceJwt;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.time.LocalDate;
import java.util.UUID;

/**
 * Cuántos turnos vigentes desde hoy tiene un usuario, como paciente o profesional. Con {@code turnos.externo=true} se
 * los pregunta al servicio de turnos: la copia del monolito puede estar atrasada. Si no responde bien, tira la excepción.
 */
@Component
public class TurnosVigentesCliente {

    public record TurnosActivos(@NotNull @PositiveOrZero Long cantidad) {}

    private final TurnoRepository turnoRepository;
    private final boolean externo;
    private final String claveServicio;
    private final RestClient http;

    public TurnosVigentesCliente(TurnoRepository turnoRepository,
                                 @Value("${turnos.externo:false}") boolean externo,
                                 @Value("${tranqui.gateway.url:}") String gatewayUrl,
                                 @Value("${tranqui.jwt.service-secret:}") String claveServicio) {
        this.turnoRepository = turnoRepository;
        this.externo = externo;
        this.claveServicio = claveServicio;
        // Se pide mientras el usuario espera, con la transacción abierta.
        SimpleClientHttpRequestFactory fabrica = new SimpleClientHttpRequestFactory();
        fabrica.setConnectTimeout(2_000);
        fabrica.setReadTimeout(3_000);
        this.http = RestClient.builder().baseUrl(gatewayUrl).requestFactory(fabrica).build();
    }

    public long cantidad(Long usuarioId) {
        if (!externo) {
            return turnoRepository.contarVigentes(usuarioId, LocalDate.now());
        }
        String uri = "/internal/turnos/activos?usuarioId={id}";
        TurnosActivos r = ValidadorEventos.respuesta(http.get().uri(uri, usuarioId)
                .headers(h -> {
                    h.setBearerAuth(new ServiceJwt(claveServicio).emitirToken("monolito"));
                    String correlacion = MDC.get("correlationId");
                    h.set("X-Correlation-Id", correlacion != null ? correlacion : UUID.randomUUID().toString());
                })
                .retrieve().body(TurnosActivos.class), uri);
        if (r == null) {
            throw new IllegalStateException("Respuesta vacía de " + uri);
        }
        return r.cantidad();
    }
}
