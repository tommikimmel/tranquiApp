package com.tranqui.pagos.mp;

import com.mercadopago.MercadoPagoConfig;
import com.mercadopago.exceptions.MPException;
import com.mercadopago.net.MPHttpClient;
import com.mercadopago.net.MPResponse;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;

import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.assertj.core.api.Assertions.assertThat;

/** El pedido que arma el SDK, por HTTP contra un servidor local: la clave tiene que ser la misma en cada reintento. */
class ReembolsoIdempotenteTest {

    @Test
    void elMismoPagoMandaSiempreLaMismaClave_yOtroPagoOtra() throws Exception {
        List<String> pedidos = new CopyOnWriteArrayList<>();
        HttpServer servidor = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        servidor.createContext("/", x -> {
            pedidos.add(x.getRequestMethod() + " " + x.getRequestURI().getPath() + " " + x.getRequestHeaders().get("X-Idempotency-Key")
                    + " " + x.getRequestHeaders().getFirst("Authorization"));
            byte[] r = "{\"id\":1,\"status\":\"approved\"}".getBytes(StandardCharsets.UTF_8);
            x.sendResponseHeaders(201, r.length);
            x.getResponseBody().write(r);
            x.close();
        });
        servidor.start();
        MPHttpClient anterior = MercadoPagoConfig.getHttpClient();
        HttpClient http = HttpClient.newHttpClient();
        String local = "http://127.0.0.1:" + servidor.getAddress().getPort();
        // El transporte del SDK solo acepta HTTPS: se manda el pedido ya armado, con sus headers, al servidor local.
        MercadoPagoConfig.setHttpClient(p -> {
            HttpRequest.Builder pedido = HttpRequest.newBuilder(URI.create(p.getUri().replace(MercadoPagoConfig.BASE_URL, local)))
                    .method(p.getMethod().name(), HttpRequest.BodyPublishers.ofString(String.valueOf(p.getPayload())));
            p.getHeaders().forEach(pedido::header);
            try {
                HttpResponse<String> r = http.send(pedido.build(), HttpResponse.BodyHandlers.ofString());
                return new MPResponse(r.statusCode(), r.headers().map(), r.body());
            } catch (Exception e) {
                throw new MPException(e);
            }
        });
        try {
            MercadoPagoApiSdk api = new MercadoPagoApiSdk("https://tranqui.test", "https://front.test");
            api.reembolsar("APP_USR-1", 7001);
            api.reembolsar("APP_USR-1", 7001);
            api.reembolsar("APP_USR-1", 7002);
        } finally {
            MercadoPagoConfig.setHttpClient(anterior);
            servidor.stop(0);
        }

        assertThat(pedidos).containsExactly(
                "POST /v1/payments/7001/refunds [reembolso-7001] Bearer APP_USR-1",
                "POST /v1/payments/7001/refunds [reembolso-7001] Bearer APP_USR-1",
                "POST /v1/payments/7002/refunds [reembolso-7002] Bearer APP_USR-1");
    }
}
