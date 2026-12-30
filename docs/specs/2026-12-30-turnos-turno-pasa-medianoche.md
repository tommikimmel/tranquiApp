# Spec: el servicio de turnos no ofrece un turno que se pasa de la medianoche

- **Fecha:** 2026-12-30
- **Tipo:** fix
- **Sprint:** sprint-01
- **Estado:** implementada
- **Rama / PR:** `fix/turnos-turno-pasa-medianoche`

## Entendimiento del problema

`Horarios#bloques` compara `inicio + duración` con el fin de la franja, y `LocalTime` da la vuelta a las 24 h. En una franja hasta
las 23:00 con turnos de 60 minutos, 23:00 + 60 da 00:00, que es "anterior" a las 23:00: se ofrecía un turno a las 23:00, cuando la
franja ya terminó. Es el mismo error que se corrige en el monolito (`AgendaService`, PR #133).

## Solución propuesta

En `Horarios.java`, un turno que termina a la medianoche o después no entra en la franja. La reserva común valida contra esa misma
lista, así que también deja de aceptarlo.

## Criterios de aceptación

- [x] Una franja hasta las 23:00 con turnos de 60 minutos no ofrece las 23:00.
- [x] Lo mismo con franjas que terminan a las 23:50 y 23:59.
- [x] Los horarios de las franjas normales no cambian.

## Riesgos e impacto

Sin datos ni migraciones. Requiere un deploy del servicio de turnos. Los turnos ya reservados no cambian. Una franja con fin a las
00:00 no ofrece horarios; la pantalla de agenda no deja cargarla.

## Preguntas abiertas

Otros cálculos con la misma suma, vistos por lectura del código y fuera de este cambio:

- Un sobreturno (`Reservas.java`) o una reprogramación (`Gestion.java`) no validan la franja. Si el turno cruza la medianoche, se
  guarda con un fin anterior al inicio y deja de bloquear ese horario.

## Resultado (completar al cerrar)

Se hizo lo propuesto. Sin el arreglo fallan cinco de los seis casos nuevos, todos por ofrecer un turno de más. Un test existente
daba por bueno el error (23:30 en una franja hasta las 23:59) y se corrigió. La suite completa la corre el CI.
