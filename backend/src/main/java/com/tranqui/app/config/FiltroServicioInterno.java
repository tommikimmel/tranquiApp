package com.tranqui.app.config;

import com.tranqui.eventos.jwt.ServiceJwt;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

/**
 * Rutas {@code /internal/**} (sección 4.2): solo otros servicios, a través del gateway, con un JWT
 * de servicio válido. El gateway ya lo valida y bloquea lo que llega de afuera; este filtro es la
 * segunda barrera por si alguien llega al monolito sin pasar por el gateway. Sin clave configurada,
 * las rutas internas quedan cerradas (401).
 *
 * <p>Hasta que el monolito terminó de arrancar, 503: el servidor web atiende antes de que terminen los
 * CommandLineRunner (LocalDemoSeeder, DataInitializer) y cada servicio copia los datos una sola vez, así que una
 * lista a medio sembrar lo dejaba sin usuarios. Con el 503, reintentan.
 */
@Component
public class FiltroServicioInterno extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(FiltroServicioInterno.class);

    private final ServiceJwt serviceJwt;
    private volatile boolean listo;

    public FiltroServicioInterno(@Value("${tranqui.jwt.service-secret:}") String clave) {
        this.serviceJwt = clave == null || clave.isBlank() ? null : new ServiceJwt(clave);
    }

    @EventListener(ApplicationReadyEvent.class)
    void alArrancar() {
        listo = true;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !request.getRequestURI().startsWith("/internal/");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String autorizacion = request.getHeader("Authorization");
        if (serviceJwt == null || autorizacion == null || !autorizacion.startsWith("Bearer ")
                || !serviceJwt.esValido(autorizacion.substring(7).trim())) {
            log.warn("Ruta interna {} rechazada: falta un JWT de servicio válido", request.getRequestURI());
            response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
            return;
        }
        if (!listo) {
            response.setStatus(HttpServletResponse.SC_SERVICE_UNAVAILABLE);
            return;
        }
        chain.doFilter(request, response);
    }
}
