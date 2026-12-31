package com.tranqui.eventos;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.tranqui.eventos.consumo.ConsumidorEventos;
import com.tranqui.eventos.consumo.InboxHelper;
import com.tranqui.eventos.consumo.ManejadorEvento;
import com.tranqui.eventos.data.ReembolsoRealizadoData;
import com.rabbitmq.client.Channel;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * El reembolso con versiones distintas de la librería a los dos lados. Turnos, notificaciones y el monolito lo leen con
 * este mismo consumidor y este mapper.
 */
class CompatibilidadReembolsoTest {

    private final ObjectMapper mapper = EventObjectMapperFactory.create();

    /** El record como era antes de agregar el pago devuelto. */
    public record ReembolsoAnterior(Long reembolsoId, Long pagoId, Long turnoId, BigDecimal monto, String motivo, Long pacienteId,
                                    Long profesionalId, String fecha, String horaInicio, Boolean avisarPaciente) {}

    private static final String VIEJO = "\"reembolsoId\":1,\"pagoId\":2,\"turnoId\":30,\"monto\":60000,\"motivo\":\"x\",\"pacienteId\":4,"
            + "\"profesionalId\":5,\"fecha\":\"2026-11-03\",\"horaInicio\":\"10:00\",\"avisarPaciente\":true";

    private <T> T consumir(Class<T> tipo, String data) throws Exception {
        InboxHelper inbox = mock(InboxHelper.class);
        when(inbox.registrar(any(), anyString())).thenReturn(true);
        TransactionTemplate tx = mock(TransactionTemplate.class);
        doAnswer(i -> { i.<Consumer<Object>>getArgument(0).accept(null); return null; }).when(tx).executeWithoutResult(any());
        List<T> recibidos = new ArrayList<>();
        Channel canal = mock(Channel.class);
        new ConsumidorEventos("prueba", List.of(ManejadorEvento.de("prueba", Topicos.PAGOS_REEMBOLSO_REALIZADO_V1, tipo,
                e -> recibidos.add(e.data()))), inbox, tx, mapper, null)
                .onMessage(new Message(("{\"eventId\":\"" + UUID.randomUUID() + "\",\"eventType\":\"pagos.reembolso.realizado\",\"version\":1,"
                        + "\"data\":{" + data + "}}").getBytes(StandardCharsets.UTF_8), new MessageProperties()), canal);
        verify(canal).basicAck(anyLong(), org.mockito.ArgumentMatchers.eq(false));
        assertThat(recibidos).hasSize(1);
        return recibidos.get(0);
    }

    @Test
    void elConsumidorActual_leeUnReembolsoSinLosCamposNuevos() throws Exception {
        ReembolsoRealizadoData d = consumir(ReembolsoRealizadoData.class, VIEJO);
        assertThat(d.turnoId()).isEqualTo(30L);
        assertThat(d.avisarPaciente()).isTrue();
        assertThat(d.mpPaymentId()).isNull();
        assertThat(d.pagoSobrante()).isNull();
        assertThat(d.montoInsuficiente()).isNull();
    }

    @Test
    void elReembolsoDeUnDocumento_llegaSinTurno() throws Exception {
        ReembolsoRealizadoData d = consumir(ReembolsoRealizadoData.class,
                "\"reembolsoId\":1,\"pagoId\":2,\"monto\":1,\"pacienteId\":4,\"montoInsuficiente\":true");
        assertThat(d.turnoId()).isNull();
        assertThat(d.montoInsuficiente()).isTrue();
    }

    @Test
    void unConsumidorAnterior_ignoraLosCamposQueNoConoce() throws Exception {
        ReembolsoAnterior d = consumir(ReembolsoAnterior.class, VIEJO + ",\"mpPaymentId\":\"9\",\"pagoSobrante\":true,\"montoInsuficiente\":true");
        assertThat(d.turnoId()).isEqualTo(30L);
        assertThat(d.avisarPaciente()).isTrue();
    }
}
