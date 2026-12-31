package com.tranqui.turnos.turnos;

import com.tranqui.turnos.agenda.Horarios;
import com.tranqui.turnos.config.Fechas;
import com.tranqui.turnos.datos.Personas;
import com.tranqui.turnos.datos.Profesionales;
import com.tranqui.turnos.datos.Turno;
import com.tranqui.turnos.datos.Turnos;
import com.tranqui.turnos.interno.ClienteInterno;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestClientException;

import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeParseException;
import java.util.Set;

/**
 * Lo que pasa con un turno después de reservarlo: cancelar, abandonar el pago, asistencia, reprogramar,
 * documentos y recetas, y los links de los mails. Misma lógica que {@code TurnoService} del monolito; los
 * avisos y mails los manda notificaciones con los eventos, el calendario se entera por los eventos y el
 * reembolso lo hace pagos ({@code turno.cancelado} con {@code EN_PROCESO}).
 */
@Service
public class Gestion {

    private static final Logger log = LoggerFactory.getLogger(Gestion.class);
    private static final Set<String> ASISTENCIAS = Set.of("ESPERANDO", "LLEGO", "AUSENTE", "COMPLETADA");
    // 8MB del archivo decodificado: alcanza para un certificado o informe escaneado.
    private static final long MAX_DOCUMENTO_BYTES = 8L * 1024 * 1024;

    private final Turnos turnos;
    private final Personas personas;
    private final Profesionales profesionales;
    private final Horarios horarios;
    private final Publicador publicador;
    private final ClienteInterno interno;
    private final String publicUrl;
    Clock reloj = Clock.systemUTC(); // los tests lo fijan; se lee en la hora de Argentina

    public Gestion(Turnos turnos, Personas personas, Profesionales profesionales, Horarios horarios, Publicador publicador,
                   ClienteInterno interno, @Value("${app.public-url:http://localhost:8081}") String publicUrl) {
        this.turnos = turnos;
        this.personas = personas;
        this.profesionales = profesionales;
        this.horarios = horarios;
        this.publicador = publicador;
        this.interno = interno;
        this.publicUrl = publicUrl;
    }

    Turno buscar(Long id) {
        return turnos.porIdParaActualizar(id).orElseThrow(() -> new NoEncontradoException("Turno no encontrado"));
    }

    /**
     * La política de cancelación de siempre ({@code ReembolsoService#correspondeReembolso}): corresponde reembolso
     * si cancela el profesional o si faltan más de 48 horas.
     */
    static boolean correspondeReembolso(Turno t, boolean cancelaProfesional) {
        LocalDateTime fechaTurno = LocalDateTime.of(t.fecha, t.horaInicio);
        return cancelaProfesional || !LocalDateTime.now().plusHours(48).isAfter(fechaTurno);
    }

    /**
     * Que el turno sea de quien lo pide: su paciente o su profesional, o solo su profesional. El monolito no lo
     * verificaba en cancelar, asistencia y reprogramar (cualquier usuario con el rol podía con el id).
     */
    private void exigirDuenio(Turno t, String email, boolean soloProfesional) {
        String emailMedico = personas.porId(t.medicoId).map(Personas.Persona::email).orElse(null);
        String emailPaciente = personas.porId(t.pacienteId).map(Personas.Persona::email).orElse(null);
        boolean esProfesional = email != null && email.equalsIgnoreCase(emailMedico);
        boolean esPaciente = email != null && email.equalsIgnoreCase(emailPaciente);
        if (!esProfesional && (soloProfesional || !esPaciente)) {
            throw new ProhibidoException("No tenés permiso para modificar este turno.");
        }
    }

    @Transactional
    public void cancelar(Long turnoId, String emailQuienCancela) {
        cancelar(turnoId, emailQuienCancela, "CANCELACION");
    }

    private void cancelar(Long turnoId, String emailQuienCancela, String motivo) {
        Turno t = buscar(turnoId);
        exigirDuenio(t, emailQuienCancela, false);
        String emailMedico = personas.porId(t.medicoId).map(Personas.Persona::email).orElse(null);
        boolean cancelaProfesional = emailQuienCancela != null && emailMedico != null && emailMedico.equalsIgnoreCase(emailQuienCancela);
        String canceladoPor = cancelaProfesional ? "PROFESIONAL" : "PACIENTE";
        if (Turno.CANCELADO.equals(t.estado)) {
            if ("SISTEMA".equals(t.canceladoPor)) { // había vencido: un pago tardío ya no lo revive
                t.canceladoPor = canceladoPor;
                turnos.guardar(t);
            }
            return; // ya se avisó
        }
        String resultado = "SIN_PAGO";
        if (t.tienePagoAprobado()) {
            resultado = correspondeReembolso(t, cancelaProfesional) ? "EN_PROCESO" : "SIN_REEMBOLSO";
        }
        t.estado = Turno.CANCELADO;
        t.canceladoPor = canceladoPor;
        turnos.guardar(t, canceladoPor, motivo);
        publicador.cancelado(t, canceladoPor, "Cancelado por usuario", resultado);
        publicador.actualizado(t);
    }

    /** Solo una reserva todavía sin pagar, con el token de la reserva (sin sesión). */
    @Transactional
    public void abandonarPago(Long turnoId, String token) {
        Turno t = buscar(turnoId);
        if (token == null || t.tokenReserva == null || !t.tokenReserva.equals(token)) {
            throw new IllegalStateException("La reserva no corresponde a este token.");
        }
        if (!Turno.PENDIENTE_PAGO.equals(t.estado)) {
            return;
        }
        t.estado = Turno.CANCELADO;
        t.canceladoPor = "SISTEMA"; // un pago tardío todavía lo revive; en la historia figura el paciente
        turnos.guardar(t, "PACIENTE", "PAGO_ABANDONADO");
        publicador.actualizado(t);
    }

    @Transactional
    public void asistencia(Long turnoId, String asistencia, String emailMedico) {
        Turno t = buscar(turnoId);
        exigirDuenio(t, emailMedico, true);
        String valor = asistencia != null ? asistencia.toUpperCase() : null;
        if (valor == null || !ASISTENCIAS.contains(valor)) {
            throw new IllegalArgumentException("Estado de asistencia inválido: " + asistencia);
        }
        if (!"ESPERANDO".equals(valor) && (!t.ocupaAgenda || !Turno.CONFIRMADO.equals(t.estado))) {
            throw new IllegalStateException("Solo se puede marcar la asistencia de un turno confirmado.");
        }
        if (("AUSENTE".equals(valor) || "COMPLETADA".equals(valor))
                && LocalDateTime.now(reloj.withZone(Horarios.ZONA)).isBefore(LocalDateTime.of(t.fecha, t.horaInicio))) {
            throw new IllegalArgumentException("AUSENTE".equals(valor)
                    ? "No podés marcar ausente a un paciente si el turno todavía no empezó."
                    : "No podés marcar un turno como terminado si todavía no empezó.");
        }
        t.asistencia = valor;
        turnos.guardar(t, "PROFESIONAL", "ASISTENCIA");
        publicador.actualizado(t);
    }

    /**
     * Solo para documentos que no son recetas (certificados, informes): el archivo sale como adjunto por mail
     * (lo manda notificaciones, decisión 3) y no se guarda; solo cambia {@code documentoEnviado}.
     */
    @Transactional
    public void documentoEnviado(Long turnoId, String emailMedico, String archivo, String nombreArchivo) {
        Turno t = buscar(turnoId);
        Personas.Persona medico = personas.porId(t.medicoId).orElseThrow(() -> new NoEncontradoException("Turno no encontrado"));
        if (medico.email() == null || !medico.email().equalsIgnoreCase(emailMedico)) {
            throw new IllegalStateException("No tenés permiso para modificar este turno.");
        }
        if (t.ocupaAgenda) {
            throw new IllegalStateException("Este turno no corresponde a un documento.");
        }
        if (!Turno.CONFIRMADO.equals(t.estado)) {
            throw new IllegalStateException("El documento todavía no fue pagado.");
        }
        if (t.esDeReceta()) {
            throw new IllegalStateException("Las recetas se marcan como enviadas automáticamente al generarlas en Recetas Electrónicas.");
        }
        if (t.documentoEnviado) {
            throw new IllegalStateException("Este documento ya fue enviado al paciente.");
        }
        if (archivo == null || archivo.isBlank()) {
            throw new IllegalArgumentException("Adjuntá el archivo del documento para poder enviarlo por mail.");
        }
        if (bytesDecodificados(archivo) > MAX_DOCUMENTO_BYTES) {
            throw new IllegalArgumentException("El archivo pesa demasiado: el máximo permitido es 8MB.");
        }
        Personas.Persona paciente = personas.porId(t.pacienteId).orElse(null);
        if (paciente == null || paciente.email() == null || paciente.email().isBlank()) {
            throw new IllegalStateException("El paciente no tiene un email registrado: no se puede enviar el documento.");
        }
        try {
            interno.enviarDocumento(new ClienteInterno.DocumentoAdjunto(paciente.email(), paciente.nombre(), medico.nombre(),
                    Etiquetas.tipo(t), archivo, nombreArchivo));
        } catch (RestClientException e) {
            log.error("No se pudo mandar el documento del turno {}: {}", turnoId, e.getMessage());
            throw new IllegalStateException("No se pudo enviar el mail con el documento. Intentá de nuevo en unos minutos.");
        }
        t.documentoEnviado = true;
        turnos.guardar(t);
        publicador.documentoEnviado(t, Etiquetas.tipo(t), "ADJUNTO");
        publicador.actualizado(t);
    }

    /**
     * El profesional emitió recetas al paciente (evento del monolito, que tiene las recetas): sus "receta fuera
     * de turno" pagas para ese paciente se dan por enviadas, como {@code marcarRecetasEnviadasParaPaciente}.
     */
    @Transactional
    public void recetasEmitidas(Long medicoId, Long pacienteId) {
        for (Turno t : turnos.recetasPendientes(medicoId, pacienteId)) {
            t.documentoEnviado = true;
            turnos.guardar(t);
            publicador.documentoEnviado(t, Etiquetas.tipo(t), "RECETA");
            publicador.actualizado(t);
        }
    }

    @Transactional
    public void reprogramar(Long turnoId, String fechaTexto, String horaTexto, String emailMedico) {
        Turno t = buscar(turnoId);
        exigirDuenio(t, emailMedico, true);
        LocalDate fechaAnterior = t.fecha;
        LocalTime horaAnterior = t.horaInicio;
        LocalDate nuevaFecha = Fechas.leer(fechaTexto);
        if (nuevaFecha == null) {
            throw new IllegalArgumentException("Falta la fecha del turno.");
        }
        LocalTime nuevaHora = hora(horaTexto);
        Horarios.exigirFuturo(nuevaFecha, nuevaHora);
        boolean vigente = Turno.CONFIRMADO.equals(t.estado) || Turno.PENDIENTE_PAGO.equals(t.estado);
        if (!vigente || !t.ocupaAgenda || t.fecha.isBefore(LocalDate.now())) {
            throw new IllegalStateException("Solo se puede reprogramar un turno vigente.");
        }
        LocalTime nuevaHoraFin = nuevaHora.plusMinutes(horarios.duracion(t.medicoId));
        if (!nuevaHoraFin.isAfter(nuevaHora)) {
            throw new IllegalStateException("El turno terminaría a la medianoche o después. Elegí un horario más temprano.");
        }
        // El sobreturno es fuera de la agenda por definición y puede encimarse: solo se le exige no empezar a la misma hora que otro.
        boolean sobreturno = "SOBRETUNO".equals(t.tipo);
        boolean entra = sobreturno || horarios.enDisponibilidad(t.medicoId, nuevaFecha, nuevaHora, nuevaHoraFin, t.modalidad);
        if (!entra) {
            throw new IllegalStateException("Ese horario está fuera de tu disponibilidad.");
        }
        turnos.bloquearReservas(t.medicoId, t.pacienteId);
        if (sobreturno ? horarios.choca(t, nuevaFecha, nuevaHora, nuevaHoraFin)
                : horarios.ocupado(t.medicoId, nuevaFecha, nuevaHora, nuevaHoraFin, t.id)) {
            throw new IllegalStateException("Ya tenés otro turno en ese horario.");
        }
        t.fecha = nuevaFecha;
        t.horaInicio = nuevaHora;
        t.horaFin = nuevaHoraFin;
        // La fecha nueva invalida el recordatorio y la confirmación de la fecha vieja: se vuelve a mandar.
        t.confirmacionAsistenciaEmailEnviado = false;
        t.asistenciaConfirmadaPaciente = false;
        t.recordatorioEnviadoEn = null;
        t.tokenConfirmacionAsistencia = null;
        t.asistencia = "ESPERANDO";
        turnos.guardar(t, "PROFESIONAL", "REPROGRAMACION");
        publicador.reprogramado(t, fechaAnterior, horaAnterior, "ONLINE".equals(t.modalidad) ? null : direccion(t));
        publicador.actualizado(t);
    }

    private static LocalTime hora(String texto) {
        try {
            return LocalTime.parse(texto);
        } catch (DateTimeParseException e) {
            throw new IllegalArgumentException("La hora del turno no es válida: tiene que ser HH:MM.");
        }
    }

    /** El botón "Confirmar asistencia" del recordatorio (sin sesión, con el token del mail). */
    @Transactional
    public void confirmarAsistencia(Long turnoId, String token) {
        Turno t = buscar(turnoId);
        validarToken(t, token);
        if (!Turno.CONFIRMADO.equals(t.estado)) {
            throw new IllegalStateException("Este turno ya no está disponible para confirmar.");
        }
        t.asistenciaConfirmadaPaciente = true;
        turnos.guardar(t);
        publicador.asistenciaConfirmada(t);
        publicador.actualizado(t);
    }

    /** El botón "No podré asistir": una cancelación del paciente, con la misma política de reembolso. */
    @Transactional
    public void noAsistira(Long turnoId, String token) {
        Turno t = buscar(turnoId);
        validarToken(t, token);
        if (Turno.CANCELADO.equals(t.estado)) {
            return;
        }
        cancelar(turnoId, personas.porId(t.pacienteId).map(Personas.Persona::email).orElse(null), "CANCELACION_MAIL");
    }

    /** Los enlaces del recordatorio, para notificaciones (el token no viaja en el evento). */
    public java.util.Optional<String[]> enlacesAsistencia(Long turnoId) {
        return turnos.porId(turnoId)
                .filter(t -> t.tokenConfirmacionAsistencia != null)
                .map(t -> new String[]{
                        publicUrl + "/api/turnos/" + t.id + "/confirmar-asistencia?token=" + t.tokenConfirmacionAsistencia,
                        publicUrl + "/api/turnos/" + t.id + "/no-asistira?token=" + t.tokenConfirmacionAsistencia});
    }

    String direccion(Turno t) {
        return profesionales.porId(t.medicoId).map(Profesionales.Agenda::domicilioAtencion).orElse(null);
    }

    private static void validarToken(Turno t, String token) {
        if (token == null || token.isBlank() || t.tokenConfirmacionAsistencia == null || !t.tokenConfirmacionAsistencia.equals(token)) {
            throw new IllegalStateException("El enlace no es válido o ya venció.");
        }
    }

    /** El tamaño del archivo de un data: URI sin decodificarlo. */
    static long bytesDecodificados(String dataUri) {
        int coma = dataUri.indexOf(',');
        String b64 = coma >= 0 ? dataUri.substring(coma + 1) : dataUri;
        int relleno = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
        return (long) (b64.length() / 4.0 * 3) - relleno;
    }
}
