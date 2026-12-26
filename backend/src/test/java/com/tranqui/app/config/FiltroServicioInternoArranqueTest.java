package com.tranqui.app.config;

import com.tranqui.eventos.jwt.ServiceJwt;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.assertj.core.api.Assertions.assertThat;

/** Ninguna carga inicial de los servicios recibe datos hasta que el monolito terminó de sembrarlos. */
class FiltroServicioInternoArranqueTest {

    private static final String CLAVE = "clave-servicio-test-de-32-bytes-ok";

    private final FiltroServicioInterno filtro = new FiltroServicioInterno(CLAVE);

    @Test
    void antesDelArranqueCompleto_503_yDespuesAtiende() throws Exception {
        assertThat(pedirContactos()).isEqualTo(503);
        filtro.alArrancar();
        assertThat(pedirContactos()).isEqualTo(200);
    }

    private int pedirContactos() throws Exception {
        MockHttpServletRequest pedido = new MockHttpServletRequest("GET", "/internal/monolito/contactos");
        pedido.addHeader("Authorization", "Bearer " + new ServiceJwt(CLAVE).emitirToken("chat"));
        MockHttpServletResponse respuesta = new MockHttpServletResponse();
        filtro.doFilter(pedido, respuesta, new MockFilterChain());
        return respuesta.getStatus();
    }
}
