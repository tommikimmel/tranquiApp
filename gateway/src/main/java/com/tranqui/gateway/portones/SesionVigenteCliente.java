package com.tranqui.gateway.portones;

import com.fasterxml.jackson.databind.JsonNode;
import com.tranqui.eventos.jwt.ServiceJwt;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.core.publisher.Mono;

import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Pregunta a identidad si la sesión de un token es la vigente de la cuenta, con caché de 15 s por sesión. Si identidad
 * no responde deja pasar (el token igual tiene firma válida): una caída breve no tiene que sacar a todos.
 *
 * <p>Con identidad en el monolito (vuelta atrás de la Fase 9) no se controla: el monolito no maneja sesiones.
 */
@Component
public class SesionVigenteCliente {

    private static final Logger log = LoggerFactory.getLogger(SesionVigenteCliente.class);
    private static final Duration VIGENCIA = Duration.ofSeconds(15);
    private static final Duration TIEMPO_MAXIMO = Duration.ofSeconds(2);
    private static final int TAMANIO_MAXIMO_CACHE = 10_000;

    private record Entrada(boolean vigente, long venceEn) {}

    private final WebClient webClient;
    private final ServiceJwt serviceJwt;
    private final boolean habilitado;
    private final Map<String, Entrada> cache = new ConcurrentHashMap<>();

    public SesionVigenteCliente(
            WebClient.Builder builder,
            @Qualifier("loadBalancedWebClientBuilder") ObjectProvider<WebClient.Builder> balanceado,
            ServiceJwt serviceJwt,
            @Value("${tranqui.services.identidad.uri}") String identidadUri,
            @Value("${tranqui.services.monolito.uri}") String monolitoUri) {
        this.serviceJwt = serviceJwt;
        this.habilitado = !identidadUri.equals(monolitoUri);
        this.webClient = AccesoSuscripcionCliente.clientePara(identidadUri, builder, balanceado);
    }

    public boolean habilitado() {
        return habilitado;
    }

    /** {@code sinCache}: para las rutas de la cuenta, donde una sesión recién cerrada no puede valer ni 15 s. */
    public Mono<Boolean> esVigente(Long uid, String sesion, boolean sinCache) {
        Entrada entrada = cache.get(sesion);
        if (!sinCache && entrada != null && entrada.venceEn() > System.currentTimeMillis()) {
            return Mono.just(entrada.vigente());
        }
        return webClient.get()
                .uri(b -> b.path("/internal/identidad/sesiones/{uid}").queryParam("sesion", sesion).build(uid))
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + serviceJwt.emitirToken("gateway"))
                .retrieve()
                .bodyToMono(JsonNode.class)
                .timeout(TIEMPO_MAXIMO)
                .map(cuerpo -> {
                    if (!cuerpo.path("vigente").isBoolean()) {
                        throw new IllegalStateException("Respuesta sin campo booleano 'vigente'");
                    }
                    return cuerpo.get("vigente").asBoolean();
                })
                .doOnNext(vigente -> guardar(sesion, vigente))
                .onErrorResume(e -> {
                    log.warn("No se pudo consultar la sesión del usuario {}; se deja pasar: {}", uid, e.toString());
                    return Mono.just(true);
                });
    }

    private void guardar(String sesion, boolean vigente) {
        if (cache.size() >= TAMANIO_MAXIMO_CACHE) {
            long ahora = System.currentTimeMillis();
            cache.values().removeIf(e -> e.venceEn() <= ahora);
            if (cache.size() >= TAMANIO_MAXIMO_CACHE) {
                cache.clear();
            }
        }
        cache.put(sesion, new Entrada(vigente, System.currentTimeMillis() + VIGENCIA.toMillis()));
    }
}
