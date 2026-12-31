package com.tranqui.identidad.web;

import com.fasterxml.jackson.databind.JsonMappingException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.util.Map;

/**
 * Mapeo uniforme de excepciones de negocio a respuestas HTTP con texto plano,
 * exactamente igual a GlobalExceptionHandler del monolito.
 */
@RestControllerAdvice
public class Errores {

    private static final Map<String, String> CAMPOS = Map.of(
            "fechaNacimiento", "fecha de nacimiento",
            "numeroDocumento", "número de documento",
            "matriculaNumero", "número de matrícula",
            "cuil", "CUIL");

    /** Un valor que no entra en el tipo del campo (una fecha mal escrita, un número enorme). */
    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<String> cuerpoIlegible(HttpMessageNotReadableException e) {
        String campo = e.getCause() instanceof JsonMappingException j && !j.getPath().isEmpty()
                ? j.getPath().get(j.getPath().size() - 1).getFieldName() : null;
        return ResponseEntity.badRequest().body(campo == null ? "Los datos enviados no son válidos."
                : "Datos inválidos: revisá el campo " + CAMPOS.getOrDefault(campo, campo) + ".");
    }

    @ExceptionHandler(ServicioNoDisponibleException.class)
    public ResponseEntity<String> servicioNoDisponible(ServicioNoDisponibleException e) {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(e.getMessage());
    }

    @ExceptionHandler(NoEncontradoException.class)
    public ResponseEntity<String> noEncontrado(NoEncontradoException e) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(e.getMessage());
    }

    @ExceptionHandler(ProhibidoException.class)
    public ResponseEntity<String> accesoDenegado(ProhibidoException e) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(e.getMessage());
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<String> solicitudInvalida(IllegalArgumentException e) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(e.getMessage());
    }

    @ExceptionHandler(IllegalStateException.class)
    public ResponseEntity<String> conflicto(IllegalStateException e) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(e.getMessage());
    }
}
