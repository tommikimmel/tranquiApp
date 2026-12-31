package com.tranqui.turnos.web;

import com.tranqui.turnos.datos.EmbudoWeb;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Los eventos del embudo que manda el navegador, sin sesión. Responde 204 también si está repetido o apagado. */
@RestController
public class EventosWebController {

    public record EventoWebDto(String sesion, String evento, Long profesionalId, String fuente, String campania, String dispositivo) {}

    private final EmbudoWeb embudo;

    public EventosWebController(EmbudoWeb embudo) {
        this.embudo = embudo;
    }

    @PostMapping("/api/eventos-web")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void registrar(@RequestBody EventoWebDto e) {
        embudo.registrar(e.sesion(), e.evento(), e.profesionalId(), e.fuente(), e.campania(), e.dispositivo());
    }
}
