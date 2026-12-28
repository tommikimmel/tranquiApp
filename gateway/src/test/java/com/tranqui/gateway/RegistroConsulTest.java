package com.tranqui.gateway;

import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.core.WireMockConfiguration;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.time.Duration;
import java.util.List;

import static com.github.tomakehurst.wiremock.client.WireMock.aResponse;
import static com.github.tomakehurst.wiremock.client.WireMock.equalTo;
import static com.github.tomakehurst.wiremock.client.WireMock.matchingJsonPath;
import static com.github.tomakehurst.wiremock.client.WireMock.put;
import static com.github.tomakehurst.wiremock.client.WireMock.putRequestedFor;
import static com.github.tomakehurst.wiremock.client.WireMock.urlPathEqualTo;
import static com.github.tomakehurst.wiremock.client.WireMock.urlPathMatching;
import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

/**
 * Registro en Consul con la configuración del application.yml principal: el perfil de test apaga Consul y acá solo se
 * vuelve a prender contra uno simulado, que contesta 404 a los latidos como cuando ya dio de baja la instancia.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
@DirtiesContext
class RegistroConsulTest {

    private static final WireMockServer consul =
            new WireMockServer(WireMockConfiguration.wireMockConfig().dynamicPort());

    @DynamicPropertySource
    static void propiedades(DynamicPropertyRegistry registry) {
        consul.start();
        consul.stubFor(put(urlPathMatching("/v1/agent/service/.*")).willReturn(aResponse().withStatus(200)));
        consul.stubFor(put(urlPathMatching("/v1/agent/check/.*")).willReturn(aResponse().withStatus(404)));
        registry.add("spring.cloud.consul.enabled", () -> true);
        registry.add("spring.cloud.consul.discovery.enabled", () -> true);
        registry.add("spring.cloud.consul.host", () -> "localhost");
        registry.add("spring.cloud.consul.port", consul::port);
    }

    @AfterAll
    static void parar() {
        consul.stop();
    }

    @ParameterizedTest
    @ValueSource(strings = {"gateway", "gateway-management"})
    void seRegistraConBajaAutomaticaYVuelveARegistrarseConElLatido(String servicio) {
        // 30 s: alcanza para un segundo latido (cada 20 s).
        await().atMost(Duration.ofSeconds(30)).untilAsserted(() -> assertThat(registros(servicio)).hasSizeGreaterThan(1));

        List<String> registros = registros(servicio);
        assertThat(registros).allSatisfy(registro -> {
            assertThat(JsonPath.<String>read(registro, "$.Check.DeregisterCriticalServiceAfter")).isEqualTo("1m");
            assertThat(JsonPath.<String>read(registro, "$.Check.TTL")).isEqualTo("30s");
        });
        String id = JsonPath.read(registros.get(0), "$.ID");
        assertThat(consul.findAll(putRequestedFor(urlPathMatching("/v1/agent/check/(pass|fail)/service:" + id))))
                .isNotEmpty();
    }

    private static List<String> registros(String servicio) {
        return consul.findAll(putRequestedFor(urlPathEqualTo("/v1/agent/service/register"))
                        .withRequestBody(matchingJsonPath("$.Name", equalTo(servicio))))
                .stream().map(pedido -> pedido.getBodyAsString()).toList();
    }
}
