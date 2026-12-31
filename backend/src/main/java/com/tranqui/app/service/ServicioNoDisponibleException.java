package com.tranqui.app.service;

/** Otro servicio no respondió y sin su respuesta no se puede seguir. */
public class ServicioNoDisponibleException extends RuntimeException {
    public ServicioNoDisponibleException(String mensaje, Throwable causa) {
        super(mensaje, causa);
    }
}
