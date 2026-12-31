package com.tranqui.chat.mensaje;

import com.tranqui.chat.copias.Copias;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/** Lógica del chat: solo hablan un profesional con un paciente o con un visitador. */
@Service
public class MensajeService {

    private static final int MAXIMO_CARACTERES = 2000;

    /** El mensaje no se acepta. El texto lo lee el remitente. */
    public static class MensajeRechazadoException extends RuntimeException {
        public MensajeRechazadoException(String motivo) {
            super(motivo);
        }
    }

    private final MensajeRepository mensajes;
    private final Copias copias;

    public MensajeService(MensajeRepository mensajes, Copias copias) {
        this.mensajes = mensajes;
        this.copias = copias;
    }

    /** Según el rol de los dos en la copia de participantes. Pedir roles distintos descarta a uno mismo. */
    public boolean puedenHablar(Copias.Participante usuario, Long otroId) {
        return copias.participante(otroId)
                .filter(otro -> !usuario.eliminado() && !otro.eliminado())
                .filter(otro -> hablaConProfesional(usuario.rol(), otro.rol()) || hablaConProfesional(otro.rol(), usuario.rol()))
                .isPresent();
    }

    private static boolean hablaConProfesional(String rol, String otroRol) {
        return "PSIQUIATRA".equals(otroRol) && ("PACIENTE".equals(rol) || "VISITADOR".equals(rol));
    }

    @Transactional
    public Mensaje guardar(Copias.Participante remitente, Long destinatarioId, String contenido) {
        if (contenido == null || contenido.isBlank()) {
            throw new MensajeRechazadoException("El mensaje no puede estar vacío.");
        }
        if (contenido.length() > MAXIMO_CARACTERES) {
            throw new MensajeRechazadoException("El mensaje no puede superar los " + MAXIMO_CARACTERES + " caracteres.");
        }
        if (!puedenHablar(remitente, destinatarioId)) {
            throw new MensajeRechazadoException("No podés enviarle mensajes a este usuario.");
        }
        return mensajes.saveAndFlush(new Mensaje(remitente.id(), destinatarioId, contenido));
    }

    /** Historial de una conversación (más nuevos primero) y marca como leídos los del otro. */
    @Transactional
    public Page<Mensaje> historial(Long usuarioId, Long otroId, Pageable pagina) {
        mensajes.marcarLeidos(otroId, usuarioId);
        return mensajes.historial(usuarioId, otroId, pagina);
    }

    @Transactional(readOnly = true)
    public boolean tieneNoLeidos(Long usuarioId) {
        return mensajes.tieneNoLeidos(usuarioId);
    }

    /** Pacientes de un profesional, primero los que tienen turno confirmado en los próximos 3 días. */
    @Transactional(readOnly = true)
    public List<MensajeRepository.Canal> canalesDelProfesional(Long profesionalId) {
        LocalDate hoy = LocalDate.now();
        LocalTime ahora = LocalTime.now();
        return mensajes.canalesPrioritarios(profesionalId, hoy, ahora, hoy.plusDays(3), ahora);
    }

    @Transactional(readOnly = true)
    public List<MensajeRepository.Canal> canalesConRol(Long usuarioId, String rol) {
        return mensajes.canalesConRol(usuarioId, rol);
    }

    /** Resumen para la lista de pacientes del profesional (ruta interna para el monolito). */
    @Transactional(readOnly = true)
    public Resumen resumen(Long profesionalId) {
        Map<Long, Integer> noLeidos = mensajes.noLeidosPorRemitente(profesionalId).stream()
                .collect(Collectors.toMap(MensajeRepository.NoLeidosPorRemitente::getRemitenteId,
                        MensajeRepository.NoLeidosPorRemitente::getCantidad));
        return new Resumen(mensajes.pacientesConChat(profesionalId), noLeidos);
    }

    /** Mismo formato que {@code ResumenChat} del monolito. */
    public record Resumen(List<Long> pacientesConChat, Map<Long, Integer> noLeidosPorPaciente) {}
}
