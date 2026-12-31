# Spec: guardar el turno con la duración que configuró el profesional

- **Fecha:** 2026-12-30
- **Tipo:** fix
- **Sprint:** sprint-01
- **Estado:** implementada
- **Rama / PR:** `fix/turnos-duracion-configurada`

## Entendimiento del problema

Al reservar, `TurnoService#reservarTurno` (monolito) y `Reservas#reservar` (servicio de turnos) guardaban la hora de fin como
hora + 45 minutos, aunque el profesional tuviera otra duración. Con 30 minutos, una reserva a las 9:00 tapaba el turno de las 9:30;
con 60, la hora de fin quedaba mal, también en el evento de Google Calendar.

Además, un sobreturno o una reprogramación que cruza la medianoche se guardaba con el fin anterior al inicio y dejaba de bloquear
el horario.

## Solución propuesta

En los dos lugares:

- La reserva común y el sobreturno usan la duración del profesional, 45 si no la configuró, igual que las reprogramaciones.
- Un sobreturno o una reprogramación que termina a la medianoche o después se rechaza con un 409 y un mensaje claro. El control
  también corre en la reserva común: así no depende de que la lista de horarios ya no ofrezca ese turno (PR #133 y #135).

## Criterios de aceptación

- [x] La hora de fin guardada es la correcta con 30, 45 y 60 minutos y sin configurar.
- [x] Con turnos de 30 minutos, la reserva de las 9:00 no tapa las 9:30.
- [x] Los sobreturnos y las reprogramaciones que terminan a la medianoche o después se rechazan sin guardar nada.

## Riesgos e impacto

Sin migraciones. Solo cambia los turnos nuevos: los ya reservados conservan su hora de fin. Requiere un deploy del backend y del
servicio de turnos.

Los eventos publicados, Google Calendar y la copia de vuelta atrás usan la hora de fin guardada, así que se corrigen solos. Los
mails y el frontend no la calculan. El calendario conserva 45 minutos solo para eventos viejos que no traen la hora de fin.

## Preguntas abiertas

- Un sobreturno solo se rechaza si otro turno empieza a la misma hora: no se controla que se superponga con uno ya empezado. Es
  otra causa y no se toca acá.

## Resultado (completar al cerrar)

Se hizo lo propuesto, con tests de fechas y horas fijas en los dos lugares. La suite completa la corre el CI.
