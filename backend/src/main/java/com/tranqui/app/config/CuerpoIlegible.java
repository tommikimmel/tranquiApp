package com.tranqui.app.config;

import com.fasterxml.jackson.databind.JsonMappingException;

import java.util.Map;

/** El mensaje para un JSON que no se pudo leer (una fecha mal escrita, un número enorme), nombrando el campo. */
public final class CuerpoIlegible {

    private static final Map<String, String> CAMPOS = Map.of(
            "fechaNacimiento", "fecha de nacimiento",
            "numeroDocumento", "número de documento",
            "matriculaNumero", "número de matrícula",
            "cuil", "CUIL",
            "codEntidad", "obra social",
            "tipoConcepto", "tipo de documento");

    private CuerpoIlegible() {}

    public static String mensaje(Throwable causa) {
        String campo = causa instanceof JsonMappingException e && !e.getPath().isEmpty()
                ? e.getPath().get(e.getPath().size() - 1).getFieldName() : null;
        return campo == null ? "Los datos enviados no son válidos."
                : "Datos inválidos: revisá el campo " + CAMPOS.getOrDefault(campo, campo) + ".";
    }
}
