package com.tranqui.turnos.datos;

import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** Lo que no necesita la base: el embudo apagado y las fallas. El resto, en TurnosIntegracionTest. */
class EmbudoWebTest {

    private static final String SESION = "11111111-2222-4333-8444-555555555555";

    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final PlatformTransactionManager transacciones = mock(PlatformTransactionManager.class);

    @Test
    void apagado_noGuardaNadaNiValida() {
        EmbudoWeb embudo = new EmbudoWeb(jdbc, transacciones, false);
        embudo.registrar("cualquiera", "cualquiera", null, null, null, null);
        embudo.turnoReservado(1L, SESION);
        embudo.pagoRealizado(1L);
        verifyNoInteractions(jdbc, transacciones);
    }

    @Test
    void siFalla_laReservaYElPagoSiguen() {
        when(jdbc.update(anyString(), any(Object[].class))).thenThrow(new DataAccessResourceFailureException("base caída"));
        EmbudoWeb embudo = new EmbudoWeb(jdbc, transacciones, true);
        assertThatCode(() -> embudo.turnoReservado(1L, SESION)).doesNotThrowAnyException();
        assertThatCode(() -> embudo.pagoRealizado(1L)).doesNotThrowAnyException();
        verify(transacciones, org.mockito.Mockito.times(2)).rollback(any());
    }

    @Test
    void unaSesionQueNoEsUnUuid_seIgnoraEnLaReservaYSeRechazaEnLaRuta() {
        EmbudoWeb embudo = new EmbudoWeb(jdbc, transacciones, true);
        embudo.turnoReservado(1L, "1-1-1-1-1");
        embudo.turnoReservado(1L, null);
        verifyNoInteractions(jdbc);
        assertThatThrownBy(() -> embudo.registrar("1-1-1-1-1", "visita", null, "directo", null, "celular"))
                .isInstanceOf(IllegalArgumentException.class).hasMessage("El campo sesion no es válido.");
    }
}
