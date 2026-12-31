package com.tranqui.profesionales.web;

import com.tranqui.profesionales.config.CuerpoIlegible;
import com.tranqui.profesionales.perfil.NoEncontradoException;
import com.tranqui.profesionales.perfil.ServicioNoDisponibleException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** Las mismas respuestas que {@code GlobalExceptionHandler} del monolito: el mensaje en texto plano. */
@RestControllerAdvice
public class Errores {

    @ExceptionHandler(com.tranqui.profesionales.clinica.ProhibidoException.class)
    public ResponseEntity<String> prohibido(com.tranqui.profesionales.clinica.ProhibidoException e) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(e.getMessage());
    }

    @ExceptionHandler(NoEncontradoException.class)
    public ResponseEntity<String> noEncontrado(NoEncontradoException e) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(e.getMessage());
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<String> invalido(IllegalArgumentException e) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(e.getMessage());
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<String> ilegible(HttpMessageNotReadableException e) {
        return ResponseEntity.badRequest().body(CuerpoIlegible.mensaje(e.getCause()));
    }

    @ExceptionHandler(IllegalStateException.class)
    public ResponseEntity<String> conflicto(IllegalStateException e) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(e.getMessage());
    }

    @ExceptionHandler(com.tranqui.profesionales.recetas.RecetaElectronicaException.class)
    public ResponseEntity<String> recetaElectronica(com.tranqui.profesionales.recetas.RecetaElectronicaException e) {
        return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY).body(e.getMessage());
    }

    @ExceptionHandler(ServicioNoDisponibleException.class)
    public ResponseEntity<String> noDisponible(ServicioNoDisponibleException e) {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(e.getMessage());
    }
}
