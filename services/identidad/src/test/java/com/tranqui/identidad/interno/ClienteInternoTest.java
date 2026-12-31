package com.tranqui.identidad.interno;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Los turnos vigentes que identidad le pregunta a turnos antes de eliminar una cuenta (contrato C1). */
class ClienteInternoTest {

    private final List<String> pedidos = new CopyOnWriteArrayList<>();
    private volatile int estado = 200;
    private volatile String cuerpo = "{\"cantidad\":2}";
    private HttpServer servidor;
    private ClienteInterno cliente;

    @BeforeEach
    void levantar() throws Exception {
        servidor = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        servidor.createContext("/", ex -> {
            pedidos.add(ex.getRequestURI() + " " + ex.getRequestHeaders().getFirst("Authorization").startsWith("Bearer "));
            byte[] bytes = cuerpo.getBytes(StandardCharsets.UTF_8);
            ex.getResponseHeaders().add("Content-Type", "application/json");
            ex.sendResponseHeaders(estado, bytes.length);
            ex.getResponseBody().write(bytes);
            ex.close();
        });
        servidor.start();
        cliente = new ClienteInterno("http://127.0.0.1:" + servidor.getAddress().getPort(), "clave-servicio-test-de-32-bytes-ok");
    }

    @AfterEach
    void bajar() {
        servidor.stop(0);
    }

    @Test
    void turnosActivos_pideConElTokenDeServicio() {
        assertThat(cliente.turnosActivos(7L)).isEqualTo(2);
        assertThat(pedidos).containsExactly("/internal/turnos/activos?usuarioId=7 true");
    }

    @Test
    void turnosActivos_unaRespuestaInvalidaOUnErrorNoCuentanComoCero() {
        for (String invalido : new String[] {"null", "{}", "{\"cantidad\":-1}"}) {
            cuerpo = invalido;
            assertThatThrownBy(() -> cliente.turnosActivos(7L)).as(invalido).isInstanceOf(RuntimeException.class);
        }
        estado = 404;
        assertThatThrownBy(() -> cliente.turnosActivos(7L)).isInstanceOf(RuntimeException.class);
    }
}
