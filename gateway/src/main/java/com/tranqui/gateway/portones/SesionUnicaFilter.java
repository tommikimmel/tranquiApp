package com.tranqui.gateway.portones;

import com.tranqui.eventos.jwt.UsuarioToken;
import com.tranqui.gateway.security.UserJwtVerifier;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpCookie;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.http.server.reactive.ServerHttpRequest;
import org.springframework.http.server.reactive.ServerHttpRequestDecorator;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.server.ServerWebExchange;
import org.springframework.web.server.WebFilter;
import org.springframework.web.server.WebFilterChain;
import reactor.core.publisher.Mono;

import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Una sola sesión por cuenta: el token de una sesión que ya no es la vigente se saca del pedido, que sigue como el de
 * un visitante (las rutas públicas responden y las demás dan 401 o 403), y se borra la cookie. El encabezado
 * {@value #ENCABEZADO} le dice al frontend por qué. Es un WebFilter para cubrir también los controllers del gateway.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 100)
public class SesionUnicaFilter implements WebFilter {

    static final String ENCABEZADO = "X-Sesion-Cerrada";

    // Un login con la cookie de una sesión vieja: borrarla acá pisaría la cookie nueva de la respuesta.
    private static final Set<String> LOGIN = Set.of("/api/auth/login", "/api/auth/google");

    private final UserJwtVerifier userJwtVerifier;
    private final SesionVigenteCliente sesiones;

    public SesionUnicaFilter(UserJwtVerifier userJwtVerifier, SesionVigenteCliente sesiones) {
        this.userJwtVerifier = userJwtVerifier;
        this.sesiones = sesiones;
    }

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, WebFilterChain chain) {
        String path = exchange.getRequest().getPath().pathWithinApplication().value();
        if (!sesiones.habilitado() || path.startsWith("/internal/") || LOGIN.contains(path)) {
            return chain.filter(exchange);
        }
        UsuarioToken usuario = userJwtVerifier.verify(exchange).orElse(null);
        if (usuario == null) {
            return chain.filter(exchange);
        }
        // Los tokens de antes de la sesión única no traen sesión: no se pueden cerrar, así que no valen.
        if (usuario.uid() == null || usuario.sesion() == null) {
            return chain.filter(sinSesion(exchange));
        }
        return sesiones.esVigente(usuario.uid(), usuario.sesion(), path.startsWith("/api/auth/"))
                .flatMap(vigente -> {
                    if (vigente) {
                        return chain.filter(exchange);
                    }
                    exchange.getResponse().getHeaders().set(ENCABEZADO, "1");
                    return chain.filter(sinSesion(exchange));
                });
    }

    private static ServerWebExchange sinSesion(ServerWebExchange exchange) {
        ServerHttpRequest original = exchange.getRequest();
        MultiValueMap<String, HttpCookie> cookies = new LinkedMultiValueMap<>(original.getCookies());
        cookies.remove(UserJwtVerifier.SESSION_COOKIE_NAME);
        HttpHeaders headers = new HttpHeaders();
        headers.putAll(original.getHeaders());
        headers.remove(HttpHeaders.AUTHORIZATION);
        headers.remove(HttpHeaders.COOKIE);
        if (!cookies.isEmpty()) {
            headers.set(HttpHeaders.COOKIE, cookies.values().stream().flatMap(List::stream)
                    .map(c -> c.getName() + "=" + c.getValue()).collect(Collectors.joining("; ")));
        }
        exchange.getResponse().addCookie(ResponseCookie.from(UserJwtVerifier.SESSION_COOKIE_NAME, "")
                .path("/").httpOnly(true).maxAge(0).build());
        return exchange.mutate().request(new ServerHttpRequestDecorator(original) {
            @Override
            public HttpHeaders getHeaders() {
                return headers;
            }

            @Override
            public MultiValueMap<String, HttpCookie> getCookies() {
                return cookies;
            }
        }).build();
    }
}
