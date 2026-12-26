package com.tranqui.turnos.web;

import com.tranqui.turnos.interno.CargaInicial;
import com.tranqui.turnos.datos.Turnos;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** Una lista vacía a mitad de la copia dejaría al servicio que pregunta sin datos para siempre. */
class InternoControllerArranqueTest {

    @Test
    void mientrasCopiaPideQueReintenten_yDespuesResponde() {
        CargaInicial carga = mock(CargaInicial.class);
        InternoController controller = new InternoController(mock(Turnos.class), null, carga);

        assertThatThrownBy(() -> controller.turnos(null))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        e -> org.assertj.core.api.Assertions.assertThat(e.getStatusCode().value()).isEqualTo(503));

        when(carga.listo()).thenReturn(true);
        assertThatCode(() -> controller.turnos(null)).doesNotThrowAnyException();
    }
}
