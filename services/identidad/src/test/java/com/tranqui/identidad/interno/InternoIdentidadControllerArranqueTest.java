package com.tranqui.identidad.interno;

import com.tranqui.identidad.datos.Usuarios;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** Una lista vacía a mitad de la copia dejaría al servicio que pregunta sin datos para siempre. */
class InternoIdentidadControllerArranqueTest {

    @Test
    void mientrasCopiaPideQueReintenten_yDespuesResponde() {
        CargaInicialIdentidad carga = mock(CargaInicialIdentidad.class);
        InternoIdentidadController controller = new InternoIdentidadController(mock(Usuarios.class), null, null, null, carga);

        assertThatThrownBy(() -> controller.suscriptores(0, 500))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        e -> org.assertj.core.api.Assertions.assertThat(e.getStatusCode().value()).isEqualTo(503));

        when(carga.listo()).thenReturn(true);
        assertThatCode(() -> controller.suscriptores(0, 500)).doesNotThrowAnyException();
    }
}
