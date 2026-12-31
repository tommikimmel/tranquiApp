package com.tranqui.turnos.turnos;

import com.tranqui.eventos.data.TarifasProfesionalData.Tarifa;
import com.tranqui.turnos.agenda.Horarios;
import com.tranqui.turnos.datos.EmbudoWeb;
import com.tranqui.turnos.datos.Personas;
import com.tranqui.turnos.datos.Profesionales;
import com.tranqui.turnos.datos.Turno;
import com.tranqui.turnos.datos.Turnos;
import com.tranqui.turnos.interno.ClienteInterno;
import com.tranqui.turnos.seguridad.UsuarioJwt;
import com.tranqui.turnos.web.Dtos;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClientException;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * La reserva: {@code TurnoService#reservarTurno} del monolito con la misma lógica (tarifa, precio por
 * modalidad, horario libre, sobreturno, documentos que no ocupan agenda). El paciente lo busca o crea el
 * monolito (identidad, decisión 1) y el link de pago lo arma el servicio de pagos con {@code turno.reservado}.
 */
@Service
public class Reservas {

    private static final Set<String> TIPOS = Set.of("PARTICULAR", "OSDE", "OBRA_SOCIAL", "RECETA", "CERTIFICADO", "SOBRETUNO");
    private static final Set<String> MODALIDADES = Set.of("PRESENCIAL", "ONLINE");
    private static final Set<String> SERVICIOS_CONOCIDOS = Set.of("particular", "sobreturno", "obra_social", "osde", "receta-fuera",
            "certificado");

    private final Turnos turnos;
    private final Personas personas;
    private final Profesionales profesionales;
    private final Horarios horarios;
    private final ClienteInterno interno;
    private final Publicador publicador;
    private final EmbudoWeb embudo;
    private final TransactionTemplate tx;
    private final boolean mercadoPagoHabilitado;
    private final boolean pagoSimulado;

    public Reservas(Turnos turnos, Personas personas, Profesionales profesionales, Horarios horarios, ClienteInterno interno,
                    Publicador publicador, EmbudoWeb embudo, TransactionTemplate tx,
                    @Value("${mercadopago.enabled:false}") boolean mercadoPagoHabilitado,
                    @Value("${payment.simulation.enabled:false}") boolean pagoSimulado) {
        this.turnos = turnos;
        this.personas = personas;
        this.profesionales = profesionales;
        this.horarios = horarios;
        this.interno = interno;
        this.publicador = publicador;
        this.embudo = embudo;
        this.tx = tx;
        this.mercadoPagoHabilitado = mercadoPagoHabilitado;
        this.pagoSimulado = pagoSimulado;
    }

    /**
     * @param sesion quien reserva. El profesional puede cargar a cualquier paciente en su propia agenda, aunque no tenga
     *     cuenta; todos los demás reservan para sí mismos y necesitan sus datos completos.
     */
    public Dtos.TurnoResponseDto reservar(Dtos.ReservaTurnoDto dto, UsuarioJwt.Usuario sesion) {
        if (dto.tipo() != null && !TIPOS.contains(dto.tipo())) {
            throw new IllegalArgumentException("Tipo de turno inválido: " + dto.tipo());
        }
        if (dto.modalidad() != null && !MODALIDADES.contains(dto.modalidad())) {
            throw new IllegalArgumentException("Modalidad inválida: " + dto.modalidad());
        }
        if (dto.idFinanciador() != null && dto.idFinanciador().length() > 50) {
            throw new IllegalArgumentException("El financiador supera los 50 caracteres.");
        }
        Long medicoId = dto.medicoId();
        Profesionales.Agenda agenda = medicoId != null ? profesionales.porId(medicoId).orElse(null) : null;
        Personas.Persona medico = medicoId != null ? personas.porId(medicoId).orElse(null) : null;
        if (agenda == null || medico == null) {
            throw new NoEncontradoException("Médico no encontrado");
        }
        if (vacio(dto.emailPaciente())) {
            throw new IllegalArgumentException("Falta el mail del paciente.");
        }
        String emailPaciente = dto.emailPaciente().trim().toLowerCase();
        boolean enSuAgenda = "PSIQUIATRA".equals(sesion.rol()) && sesion.email().equalsIgnoreCase(medico.email());
        if (!enSuAgenda && !emailPaciente.equalsIgnoreCase(sesion.email())) {
            throw new ProhibidoException("Solo podés reservar con el mail de tu cuenta.");
        }

        // La tarifa se resuelve primero: si el servicio ocupa agenda o no decide el resto.
        String tipo = dto.tipo() != null ? dto.tipo() : "PARTICULAR";
        boolean esServicioCustom = !vacio(dto.servicioId()) && !SERVICIOS_CONOCIDOS.contains(dto.servicioId());
        boolean esObraSocial = !esServicioCustom && ("OBRA_SOCIAL".equals(tipo) || "OSDE".equals(tipo));
        String servicioId = esServicioCustom ? dto.servicioId() : switch (tipo) {
            case "OBRA_SOCIAL", "OSDE" -> "obra_social";
            case "RECETA" -> "receta-fuera";
            case "CERTIFICADO" -> "certificado";
            case "SOBRETUNO" -> "sobreturno";
            default -> "particular";
        };
        Optional<Tarifa> ofrecida = profesionales.tarifa(medicoId, servicioId).filter(Tarifa::habilitado);
        if (ofrecida.isEmpty() && esObraSocial) {
            ofrecida = profesionales.tarifa(medicoId, "osde").filter(Tarifa::habilitado);
        }
        Tarifa tarifa = ofrecida.orElseThrow(() -> new IllegalStateException("El profesional no ofrece ese servicio."));
        boolean requiereAfiliado = esObraSocial || tarifa.requiereObraSocial();
        boolean requiereAgenda = tarifa.requiereAgenda();

        String modalidad;
        LocalDate fecha;
        LocalTime horaInicio;
        LocalTime horaFin;
        if (!requiereAgenda) {
            // Un documento: sin consultorio ni videollamada, no reserva horario (la fecha y hora son las de la compra).
            modalidad = null;
            fecha = LocalDate.now();
            horaInicio = LocalTime.now();
            horaFin = horaInicio;
        } else {
            if (dto.fecha() == null) {
                throw new IllegalArgumentException("Falta la fecha del turno.");
            }
            if (dto.hora() == null) {
                throw new IllegalArgumentException("Falta la hora del turno.");
            }
            Horarios.exigirFuturo(dto.fecha(), dto.hora());
            exigirSinTurnoActivo(emailPaciente);
            modalidad = dto.modalidad();
            if (modalidad == null) {
                if (agenda.ofrecePresencial() && agenda.ofreceOnline()) {
                    throw new IllegalArgumentException("Debés indicar si el turno es presencial u online.");
                }
                modalidad = agenda.ofrecePresencial() ? "PRESENCIAL" : "ONLINE";
            }
            if (!"SOBRETUNO".equals(tipo)) {
                List<LocalTime> libres = horarios.disponibles(medicoId, dto.fecha(), modalidad);
                if (!libres.contains(dto.hora())) {
                    throw new IllegalStateException("El horario seleccionado ya no está disponible");
                }
            } else {
                exigirSobreturnoLibre(medicoId, dto.fecha(), dto.hora());
            }
            fecha = dto.fecha();
            horaInicio = dto.hora();
            horaFin = dto.hora().plusMinutes(horarios.duracion(medicoId));
            if (!horaFin.isAfter(horaInicio)) {
                throw new IllegalStateException("El turno terminaría a la medianoche o después. Elegí un horario más temprano.");
            }
        }

        BigDecimal precio = precioPorModalidad(tarifa, modalidad);
        if (requiereAfiliado && (dto.metadataAfiliado() == null || dto.metadataAfiliado().isBlank())) {
            throw new IllegalStateException("Este servicio requiere número de afiliado.");
        }
        // Fase 4: sin la cuenta vinculada se corta acá, con el mismo 409 de siempre (el monolito lo hacía
        // después de guardar, dentro de la misma transacción: no quedaba nada).
        if (mercadoPagoHabilitado && !pagoSimulado && !medico.mpVinculada()) {
            throw new IllegalStateException("El profesional todavía no vinculó su cuenta de Mercado Pago.");
        }

        String metaAfiliado = dto.metadataAfiliado();
        if (dto.obraSocial() != null && !dto.obraSocial().isBlank()) {
            if (metaAfiliado != null && !metaAfiliado.isBlank() && !metaAfiliado.startsWith(dto.obraSocial())) {
                metaAfiliado = dto.obraSocial() + " - " + metaAfiliado;
            } else if (metaAfiliado == null || metaAfiliado.isBlank()) {
                metaAfiliado = dto.obraSocial();
            }
        }
        if (metaAfiliado != null && metaAfiliado.length() > 100) {
            throw new IllegalArgumentException("La obra social y el número de afiliado superan los 100 caracteres.");
        }

        // El paciente es de identidad (el monolito): lo busca o lo crea, y guarda la obra social y el afiliado.
        ClienteInterno.PacienteMonolito paciente;
        try {
            if (!enSuAgenda) {
                exigirDatosCompletos(sesion, dto.telefonoPaciente());
            }
            paciente = interno.buscarOCrearPaciente(new ClienteInterno.BuscarOCrearPaciente(emailPaciente, dto.nombrePaciente(),
                    dto.telefonoPaciente(), dto.obraSocial(), dto.metadataAfiliado()));
        } catch (HttpClientErrorException.BadRequest e) {
            // Identidad valida el mail, el nombre y el teléfono, y dice cuál está mal.
            throw new IllegalArgumentException(e.getResponseBodyAsString(StandardCharsets.UTF_8));
        } catch (RestClientException e) {
            throw new ServicioNoDisponibleException("No se pudo reservar el turno en este momento. Probá de nuevo en unos minutos.", e);
        }

        Turno t = new Turno();
        t.medicoId = medicoId;
        t.pacienteId = paciente.id();
        t.fecha = fecha;
        t.horaInicio = horaInicio;
        t.horaFin = horaFin;
        t.tipo = tipo;
        t.modalidad = modalidad;
        t.estado = Turno.PENDIENTE_PAGO;
        t.tokenReserva = UUID.randomUUID().toString();
        t.precio = precio;
        t.metadataAfiliado = metaAfiliado;
        t.servicioId = servicioId;
        t.idFinanciador = dto.idFinanciador();
        t.ocupaAgenda = requiereAgenda;
        t.esReceta = tarifa.esReceta();
        t.canalReserva = enSuAgenda ? "PROFESIONAL" : "PACIENTE_WEB";
        Turno reservado = tx.execute(estado -> {
            // Los controles de arriba no alcanzan con pedidos simultáneos: se repiten de a una reserva por vez.
            turnos.bloquearReservas(t.medicoId, t.pacienteId);
            personas.guardar(paciente.persona(personas.porId(paciente.id()).map(Personas.Persona::mpVinculada).orElse(false)));
            if (t.ocupaAgenda) {
                exigirSinTurnoActivo(emailPaciente);
                if ("SOBRETUNO".equals(tipo)) {
                    exigirSobreturnoLibre(t.medicoId, t.fecha, t.horaInicio);
                } else if (horarios.ocupado(t.medicoId, t.fecha, t.horaInicio, t.horaFin, null)) {
                    throw new IllegalStateException("El horario seleccionado ya no está disponible");
                }
            } else {
                Optional<Turno> repetido = turnos.documentoRepetido(t, LocalDateTime.now().minusMinutes(5));
                if (repetido.isPresent()) {
                    return repetido.get();
                }
            }
            Turno nuevo = turnos.crear(t);
            if ("PACIENTE".equals(sesion.rol())) {
                embudo.turnoReservado(nuevo.id, dto.sesionWeb());
            }
            publicador.reservado(nuevo, Etiquetas.tituloCobro(medico.nombre()));
            publicador.actualizado(nuevo);
            return nuevo;
        });
        return new Dtos.TurnoResponseDto(reservado.id, reservado.estado, reservado.asistencia, reservado.fecha, reservado.horaInicio,
                reservado.precio, "", Boolean.TRUE, reservado.tokenReserva, null);
    }

    private void exigirSinTurnoActivo(String emailPaciente) {
        if (turnos.tieneTurnoActivo(emailPaciente, LocalDate.now())) {
            throw new IllegalStateException("Ya tenés un turno activo o pendiente de pago. No podés reservar más de un turno a la vez.");
        }
    }

    private void exigirSobreturnoLibre(Long medicoId, LocalDate fecha, LocalTime hora) {
        if (turnos.delDia(medicoId, fecha).stream().anyMatch(t -> t.ocupaAgenda && t.horaInicio.equals(hora))) {
            throw new IllegalStateException("El horario del sobreturno seleccionado ya se encuentra ocupado por otro turno");
        }
    }

    /**
     * Los mismos datos que pide el checkout ({@code useDatosFaltantesPaciente}): la receta y el turno los necesitan. Si la
     * copia no los tiene se le pregunta a identidad: el checkout los guarda un instante antes de reservar.
     */
    private void exigirDatosCompletos(UsuarioJwt.Usuario sesion, String telefono) {
        Personas.Persona copia = personas.porEmail(sesion.email()).orElse(null);
        if (copia != null && faltantes(copia, telefono).isEmpty()) {
            return;
        }
        Long id = copia != null ? copia.id() : sesion.uid();
        if (id == null) {
            throw new ServicioNoDisponibleException("Todavía estamos preparando tu cuenta. Probá de nuevo en unos minutos.", null);
        }
        List<String> faltan = faltantes(interno.paciente(id).persona(false), telefono);
        if (!faltan.isEmpty()) {
            throw new IllegalStateException("Para reservar, completá tus datos: " + String.join(", ", faltan) + ".");
        }
    }

    private static List<String> faltantes(Personas.Persona p, String telefono) {
        List<String> faltan = new ArrayList<>();
        if (vacio(p.apellido())) faltan.add("apellido");
        if (vacio(p.sexo())) faltan.add("sexo");
        if (p.fechaNacimiento() == null) faltan.add("fecha de nacimiento");
        if (vacio(p.tipoDocumento()) || p.numeroDocumento() == null) faltan.add("documento");
        if (vacio(p.telefono()) && vacio(telefono)) faltan.add("teléfono");
        return faltan;
    }

    private static boolean vacio(String valor) {
        return valor == null || valor.isBlank();
    }

    /** Un precio por modalidad solo pisa el precio si el profesional lo cargó para esa modalidad. */
    private static BigDecimal precioPorModalidad(Tarifa tarifa, String modalidad) {
        if ("ONLINE".equals(modalidad) && tarifa.precioOnline() != null) {
            return tarifa.precioOnline();
        }
        if ("PRESENCIAL".equals(modalidad) && tarifa.precioPresencial() != null) {
            return tarifa.precioPresencial();
        }
        return tarifa.precio();
    }
}
