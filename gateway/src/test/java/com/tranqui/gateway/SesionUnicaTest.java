package com.tranqui.gateway;

import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.client.ResponseDefinitionBuilder;
import com.github.tomakehurst.wiremock.core.WireMockConfiguration;
import com.tranqui.eventos.jwt.EmisorJwtUsuario;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.reactive.AutoConfigureWebTestClient;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.reactive.server.WebTestClient;

import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.interfaces.RSAPrivateKey;
import java.time.Duration;
import java.util.Base64;
import java.util.UUID;

import static com.github.tomakehurst.wiremock.client.WireMock.aResponse;
import static com.github.tomakehurst.wiremock.client.WireMock.any;
import static com.github.tomakehurst.wiremock.client.WireMock.equalTo;
import static com.github.tomakehurst.wiremock.client.WireMock.get;
import static com.github.tomakehurst.wiremock.client.WireMock.getRequestedFor;
import static com.github.tomakehurst.wiremock.client.WireMock.postRequestedFor;
import static com.github.tomakehurst.wiremock.client.WireMock.urlPathEqualTo;
import static com.github.tomakehurst.wiremock.client.WireMock.urlPathMatching;

/** Una sola sesión por cuenta: el token de una sesión reemplazada no llega a los servicios. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureWebTestClient
@ActiveProfiles("test")
class SesionUnicaTest {

    private static final KeyPair CLAVES;
    private static final EmisorJwtUsuario EMISOR;

    static {
        try {
            KeyPairGenerator kpg = KeyPairGenerator.getInstance("RSA");
            kpg.initialize(2048);
            CLAVES = kpg.generateKeyPair();
            EMISOR = new EmisorJwtUsuario((RSAPrivateKey) CLAVES.getPrivate(), Duration.ofHours(1));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static final String SESIONES = "/internal/identidad/sesiones/7";

    private static WireMockServer monolito;
    private static WireMockServer identidad;

    @Autowired
    private WebTestClient web;

    @BeforeAll
    static void arrancar() {
        monolito = new WireMockServer(WireMockConfiguration.wireMockConfig().dynamicPort());
        identidad = new WireMockServer(WireMockConfiguration.wireMockConfig().dynamicPort());
        monolito.start();
        identidad.start();
    }

    @AfterAll
    static void parar() {
        monolito.stop();
        identidad.stop();
    }

    @BeforeEach
    void stubs() {
        monolito.resetAll();
        identidad.resetAll();
        monolito.stubFor(any(urlPathMatching("/.*")).willReturn(json("{}")));
        identidad.stubFor(any(urlPathMatching("/api/.*")).willReturn(json("{}")));
    }

    @DynamicPropertySource
    static void propiedades(DynamicPropertyRegistry registry) {
        registry.add("tranqui.services.monolito.uri", () -> "http://localhost:" + monolito.port());
        registry.add("tranqui.services.identidad.uri", () -> "http://localhost:" + identidad.port());
        registry.add("jwt.public-key", () -> Base64.getEncoder().encodeToString(CLAVES.getPublic().getEncoded()));
    }

    private static ResponseDefinitionBuilder json(String cuerpo) {
        return aResponse().withStatus(200).withHeader("Content-Type", "application/json").withBody(cuerpo);
    }

    private static String token(String sesion) {
        return EMISOR.emitir("ana@mail.com", "PACIENTE", "Ana", 7L, sesion);
    }

    /** Una sesión nueva en cada test, para no compartir la caché del gateway. */
    private static String sesion(boolean vigente) {
        String id = UUID.randomUUID().toString();
        identidad.stubFor(get(urlPathEqualTo(SESIONES)).withQueryParam("sesion", equalTo(id))
                .willReturn(json("{\"vigente\":" + vigente + "}")));
        return id;
    }

    private WebTestClient.ResponseSpec pedir(String ruta, String token) {
        return web.get().uri(ruta).cookie("SESSION-TOKEN", token).cookie("SITE-ACCESS", "abc").exchange();
    }

    @Test
    void laSesionVigentePasaConSuTokenYSeRecuerda() {
        String token = token(sesion(true));
        for (int i = 0; i < 2; i++) {
            pedir("/api/turnos/1", token).expectStatus().isOk().expectHeader().doesNotExist("X-Sesion-Cerrada");
        }
        identidad.verify(1, getRequestedFor(urlPathEqualTo(SESIONES)));
        monolito.verify(2, getRequestedFor(urlPathEqualTo("/api/turnos/1")).withCookie("SESSION-TOKEN", equalTo(token)));
    }

    @Test
    void laReemplazadaSigueComoVisitanteAvisaYBorraLaCookie() {
        pedir("/api/turnos/1", token(sesion(false))).expectStatus().isOk()
                .expectHeader().valueEquals("X-Sesion-Cerrada", "1")
                .expectCookie().maxAge("SESSION-TOKEN", Duration.ZERO);
        // Se saca solo la sesión: la cookie del portón del sitio sigue.
        monolito.verify(1, getRequestedFor(urlPathEqualTo("/api/turnos/1"))
                .withHeader("Cookie", equalTo("SITE-ACCESS=abc")));
    }

    @Test
    void elTokenPorAuthorizationTampocoPasa() {
        web.get().uri("/api/turnos/1").header("Authorization", "Bearer " + token(sesion(false))).exchange()
                .expectHeader().valueEquals("X-Sesion-Cerrada", "1");
        monolito.verify(1, getRequestedFor(urlPathEqualTo("/api/turnos/1")).withoutHeader("Authorization"));
    }

    @Test
    void unTokenSinSesionNoVale() {
        pedir("/api/turnos/1", token(null)).expectHeader().doesNotExist("X-Sesion-Cerrada");
        monolito.verify(1, getRequestedFor(urlPathEqualTo("/api/turnos/1")).withHeader("Cookie", equalTo("SITE-ACCESS=abc")));
    }

    @Test
    void enLasRutasDeLaCuentaNoUsaLaCache() {
        String token = token(sesion(true));
        pedir("/api/auth/me", token);
        pedir("/api/auth/me", token);
        identidad.verify(2, getRequestedFor(urlPathEqualTo(SESIONES)));
    }

    @Test
    void siIdentidadFallaDejaPasar() {
        identidad.stubFor(get(urlPathEqualTo(SESIONES)).willReturn(aResponse().withStatus(500)));
        String token = token(UUID.randomUUID().toString());
        pedir("/api/turnos/1", token).expectHeader().doesNotExist("X-Sesion-Cerrada");
        monolito.verify(1, getRequestedFor(urlPathEqualTo("/api/turnos/1")).withCookie("SESSION-TOKEN", equalTo(token)));
    }

    @Test
    void elLoginConLaCookieDeUnaSesionViejaNoSeToca() {
        web.post().uri("/api/auth/login").cookie("SESSION-TOKEN", token(sesion(false))).exchange()
                .expectStatus().isOk().expectCookie().doesNotExist("SESSION-TOKEN");
        identidad.verify(1, postRequestedFor(urlPathEqualTo("/api/auth/login")));
    }
}
