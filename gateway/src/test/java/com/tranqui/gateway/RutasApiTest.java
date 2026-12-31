package com.tranqui.gateway;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvFileSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.autoconfigure.web.reactive.AutoConfigureWebTestClient;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.cloud.gateway.route.Route;
import org.springframework.cloud.gateway.route.RouteLocator;
import org.springframework.mock.http.server.reactive.MockServerHttpRequest;
import org.springframework.mock.web.server.MockServerWebExchange;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.reactive.server.WebTestClient;
import reactor.core.publisher.Mono;

import java.net.URI;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Cada ruta /api tiene su regla en el gateway y lo que no existe da 404 sin salir del gateway.
 * rutas-api.txt: las rutas de los controladores de backend/ y services/ y las que llama el frontend, con la regla que
 * las toma (las lista scripts/comparacion/inventario.mjs; los {id} van como 7). Acá todos los servicios apuntan al
 * monolito, como en la vuelta atrás.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureWebTestClient
@ActiveProfiles("test")
class RutasApiTest {

    @Autowired
    private RouteLocator rutas;

    @Autowired
    private WebTestClient webTestClient;

    @Value("${tranqui.services.monolito.uri}")
    private URI monolito;

    @ParameterizedTest
    @CsvFileSource(resources = "/rutas-api.txt", delimiter = ' ')
    void cadaRuta_laTomaSuReglaYEnLaVueltaAtrasVaAlMonolito(String ruta, String regla) {
        MockServerWebExchange pedido = MockServerWebExchange.from(MockServerHttpRequest.get(ruta));
        Route tomada = rutas.getRoutes().filterWhen(r -> Mono.from(r.getPredicate().apply(pedido))).blockFirst();

        assertThat(tomada).isNotNull();
        assertThat(tomada.getId()).isEqualTo(regla);
        assertThat(tomada.getUri()).isEqualTo(monolito);
    }

    @ParameterizedTest
    @ValueSource(strings = {"/api/no-existe", "/api/medicos/no-existe", "/api/medicos/7", "/api/ticketsX", "/api"})
    void rutaInexistente_404(String ruta) {
        webTestClient.get().uri(ruta).exchange().expectStatus().isNotFound();
        webTestClient.post().uri(ruta).exchange().expectStatus().isNotFound();
    }

    /** Las que responde el propio gateway. */
    @Test
    void rutasDelGateway_noDanNotFound() {
        webTestClient.get().uri("/api/health").exchange().expectStatus().isOk();
        webTestClient.get().uri("/api/admin/salud").exchange().expectStatus().isUnauthorized();
        webTestClient.get().uri("/api/admin/observabilidad/recursos").exchange().expectStatus().isUnauthorized();
    }
}
