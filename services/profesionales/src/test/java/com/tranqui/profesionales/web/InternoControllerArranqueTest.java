package com.tranqui.profesionales.web;

import com.tranqui.profesionales.datos.Profesionales;
import com.tranqui.profesionales.interno.CargaInicial;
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
        InternoController controller = new InternoController(mock(Profesionales.class), null, null, carga);

        assertThatThrownBy(() -> controller.profesionales(null))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        e -> org.assertj.core.api.Assertions.assertThat(e.getStatusCode().value()).isEqualTo(503));

        when(carga.profesionalesCopiados()).thenReturn(true);
        assertThatCode(() -> controller.profesionales(null)).doesNotThrowAnyException();
    }
}
