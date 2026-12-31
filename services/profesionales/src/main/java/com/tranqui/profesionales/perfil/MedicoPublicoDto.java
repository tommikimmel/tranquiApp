package com.tranqui.profesionales.perfil;

import java.math.BigDecimal;
import java.util.List;

/**
 * Lo que ve cualquiera en el buscador. Los campos se eligen uno por uno: un dato nuevo de {@link MedicoDto} no
 * queda público si no se agrega acá.
 */
public record MedicoPublicoDto(
        Long id,
        String name,
        String nombre,
        String emailContacto,
        String telefono,
        String initials,
        String degree,
        String specialty,
        String profession,
        String matricula,
        BigDecimal price,
        List<String> tags,
        String color,
        String fotoUrl,
        boolean ofreceOnline,
        boolean ofrecePresencial,
        List<MedicoDto.TarifaDto> tariffs,
        String apellido,
        String domicilioAtencion,
        Double domicilioLat,
        Double domicilioLng,
        String domicilioAtencionTorre,
        String domicilioAtencionPiso,
        String domicilioAtencionDepto,
        String domicilioAtencionBarrio,
        MedicoDto.MatriculaInfoDto matriculaInfo,
        boolean verificado,
        Boolean verificadoAdmin,
        String experiencia,
        String publicaciones,
        MedicoDto.RedesSocialesDto redesSociales,
        String descripcionPerfil,
        List<String> pacientesAtiende,
        String institucionFormacion,
        Integer aniosExperiencia,
        Integer duracionTurnoMinutos,
        Integer intervaloEntreTurnosMinutos
) {

    static MedicoPublicoDto de(MedicoDto m) {
        return new MedicoPublicoDto(
                m.id(), m.name(), m.nombre(), m.emailContacto(), m.telefono(), m.initials(), m.degree(),
                m.specialty(), m.profession(), m.matricula(), m.price(), m.tags(), m.color(), m.fotoUrl(),
                m.ofreceOnline(), m.ofrecePresencial(), m.tariffs(), m.apellido(), m.domicilioAtencion(),
                m.domicilioLat(), m.domicilioLng(), m.domicilioAtencionTorre(), m.domicilioAtencionPiso(),
                m.domicilioAtencionDepto(), m.domicilioAtencionBarrio(), m.matriculaInfo(), m.verificado(),
                m.verificadoAdmin(), m.experiencia(), m.publicaciones(), m.redesSociales(), m.descripcionPerfil(),
                m.pacientesAtiende(), m.institucionFormacion(), m.aniosExperiencia(), m.duracionTurnoMinutos(),
                m.intervaloEntreTurnosMinutos());
    }
}
