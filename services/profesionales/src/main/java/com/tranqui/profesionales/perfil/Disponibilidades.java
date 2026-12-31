package com.tranqui.profesionales.perfil;

import com.tranqui.eventos.data.DisponibilidadProfesionalData.Franja;
import com.tranqui.profesionales.datos.Agendas;
import com.tranqui.profesionales.datos.Profesionales;
import com.tranqui.profesionales.datos.Profesionales.Profesional;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** La grilla de "Agenda", con las mismas reglas que {@code DisponibilidadService} del monolito. */
@Service
public class Disponibilidades {

    private final Profesionales profesionales;
    private final Agendas agendas;
    private final Perfiles perfiles;
    private final Publicador publicador;
    private final TransactionTemplate tx;

    public Disponibilidades(Profesionales profesionales, Agendas agendas, Perfiles perfiles, Publicador publicador,
                            TransactionTemplate tx) {
        this.profesionales = profesionales;
        this.agendas = agendas;
        this.perfiles = perfiles;
        this.publicador = publicador;
        this.tx = tx;
    }

    public List<MedicoDto.DisponibilidadDto> obtener(String email, String modalidad) {
        Profesional p = perfiles.buscar(email);
        List<Franja> propias = agendas.franjas(p.id(), modalidad);
        if (!propias.isEmpty()) {
            return dtos(propias);
        }
        // Sin nada para esta modalidad: la grilla por defecto solo la primera vez que no tiene ninguna, y
        // solo en su modalidad prioritaria (la otra arranca vacía para ofrecer "copiar de la otra agenda").
        if (!agendas.franjas(p.id()).isEmpty()) {
            return List.of();
        }
        // Un profesional nuevo elige sus horarios: no se le ofrece a nadie una grilla que no cargó.
        if (profesionales.sugeridosOcultos(p.id())) {
            return List.of();
        }
        String prioritaria = p.perfil().ofrecePresencial() ? "PRESENCIAL" : "ONLINE";
        if (!prioritaria.equals(modalidad)) {
            return List.of();
        }
        List<Franja> porDefecto = new ArrayList<>();
        for (int dia = 1; dia <= 5; dia++) {
            porDefecto.add(new Franja(dia, "09:00", "12:00", prioritaria));
            porDefecto.add(new Franja(dia, "14:00", "17:00", prioritaria));
        }
        guardarYAvisar(p.id(), prioritaria, porDefecto, "POR_DEFECTO");
        return dtos(porDefecto);
    }

    public List<MedicoDto.DisponibilidadDto> guardar(String email, String modalidad, List<MedicoDto.DisponibilidadDto> dtos) {
        Profesional p = perfiles.buscar(email);
        validar(dtos);
        List<Franja> franjas = dtos.stream()
                .map(d -> new Franja(d.diaSemana(), d.horaInicio(), d.horaFin(), modalidad))
                .toList();
        guardarYAvisar(p.id(), modalidad, franjas, "PROFESIONAL");
        return dtos;
    }

    private static void validar(List<MedicoDto.DisponibilidadDto> franjas) {
        Map<Integer, List<LocalTime[]>> porDia = new HashMap<>();
        for (MedicoDto.DisponibilidadDto f : franjas) {
            if (f == null) {
                throw new IllegalArgumentException("Hay una franja vacía en la agenda.");
            }
            if (f.diaSemana() == null || f.diaSemana() < 1 || f.diaSemana() > 7) {
                throw new IllegalArgumentException("El día de la franja tiene que ser de 1 (lunes) a 7 (domingo).");
            }
            LocalTime inicio = hora(f.horaInicio());
            LocalTime fin = hora(f.horaFin());
            if (!inicio.isBefore(fin)) {
                throw new IllegalArgumentException("La hora de inicio de cada franja tiene que ser anterior a la de fin.");
            }
            List<LocalTime[]> delDia = porDia.computeIfAbsent(f.diaSemana(), d -> new ArrayList<>());
            if (delDia.stream().anyMatch(o -> inicio.isBefore(o[1]) && o[0].isBefore(fin))) {
                throw new IllegalArgumentException("Hay franjas del mismo día que se superponen.");
            }
            delDia.add(new LocalTime[]{inicio, fin});
        }
    }

    private static LocalTime hora(String valor) {
        try {
            return LocalTime.parse(valor != null ? valor : "");
        } catch (DateTimeParseException e) {
            throw new IllegalArgumentException("Cada franja necesita una hora de inicio y una de fin válidas (HH:mm).");
        }
    }

    private void guardarYAvisar(Long id, String modalidad, List<Franja> franjas, String origen) {
        tx.executeWithoutResult(estado -> {
            agendas.reemplazar(id, modalidad, franjas);
            int version = profesionales.subirVersionDisponibilidad(id); // toma la fila: dos guardados a la vez van de a uno
            profesionales.registrarAgenda(id, origen);
            publicador.disponibilidad(id, version, agendas.franjas(id));
        });
    }

    private static List<MedicoDto.DisponibilidadDto> dtos(List<Franja> franjas) {
        return franjas.stream().map(f -> new MedicoDto.DisponibilidadDto(f.diaSemana(), f.horaInicio(), f.horaFin())).toList();
    }
}
