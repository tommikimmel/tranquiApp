package com.tranqui.profesionales.config;

import com.fasterxml.jackson.databind.JsonMappingException;

import java.util.Map;
import java.util.stream.Collectors;

/** El mensaje para un JSON que no se pudo leer, nombrando el campo como lo ve la persona. */
public final class CuerpoIlegible {

    private static final String MATRICULA = "El número de matrícula tiene que tener solo números, hasta 9 dígitos.";
    private static final Map<String, String> NOMBRES = Map.of(
            "fechaNacimiento", "fecha de nacimiento",
            "numeroDocumento", "número de documento",
            "aniosExperiencia", "años de experiencia",
            "cuil", "CUIL",
            "price", "precio",
            "diaSemana", "día de la semana",
            "codEntidad", "obra social");

    private CuerpoIlegible() {}

    public static String mensaje(Throwable causa) {
        if (!(causa instanceof JsonMappingException e) || e.getPath().isEmpty()) {
            return "Los datos enviados no tienen un formato válido.";
        }
        String ruta = e.getPath().stream().map(JsonMappingException.Reference::getFieldName)
                .filter(c -> c != null).collect(Collectors.joining("."));
        if (ruta.startsWith("matriculaInfo.") && ruta.endsWith("numero")) {
            return MATRICULA;
        }
        String campo = ruta.substring(ruta.lastIndexOf('.') + 1);
        return "El campo " + NOMBRES.getOrDefault(campo, campo) + " no tiene un valor válido.";
    }
}
