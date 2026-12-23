package com.tranqui.pagos.web;

import com.tranqui.pagos.datos.CuentasMp;
import com.tranqui.pagos.interno.CargaInicial;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** Una lista vacía a mitad de la copia dejaría al servicio que pregunta sin datos para siempre. */
class PagosInternoControllerArranqueTest {

    @Test
    void mientrasCopiaPideQueReintenten_yDespuesResponde() {
        CargaInicial carga = mock(CargaInicial.class);
        PagosInternoController controller = new PagosInternoController(mock(CuentasMp.class), carga);

        assertThatThrownBy(() -> controller.cuentasMp(0, 500))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        e -> org.assertj.core.api.Assertions.assertThat(e.getStatusCode().value()).isEqualTo(503));

        when(carga.listo()).thenReturn(true);
        assertThatCode(() -> controller.cuentasMp(0, 500)).doesNotThrowAnyException();
    }
}
