# Spec: un título largo de Google Calendar no corta la sincronización

- **Fecha:** 2026-12-30
- **Tipo:** fix
- **Sprint:** sprint-01
- **Estado:** aprobada
- **Rama / PR:** `fix/back-titulo-evento-google`

## Entendimiento del problema

Si un profesional tiene en su Google Calendar un evento con un título de más de 500 caracteres, su agenda no se
sincroniza.

**Causa:** `Sincronizacion.aplicarCambio` guarda el título tal como llega y `evento_externo.titulo` es `VARCHAR(500)`.
PostgreSQL rechaza la fila y se deshace la transacción entera, no solo ese evento. Tampoco se guarda el `syncToken`, así
que cada pasada vuelve a empezar de cero y a fallar.

**Efecto para ese profesional:**

- Los demás eventos nuevos o modificados de Google no se reflejan: un horario ocupado puede quedar ofrecido.
- No se llega a `exportarPendientes`, que reintenta los turnos que quedaron sin evento en Google.

## Solución propuesta

Recortar el título a 500 caracteres en `aplicarCambio`, antes de guardarlo y publicarlo. Se corta por puntos de código,
que es como cuenta PostgreSQL, para no partir un emoji.

Descartado:

- **Agrandar la columna:** necesita una migración y nadie lee un título tan largo en el panel.
- **Saltear el evento que falla:** ese horario quedaría libre para reservar.
- **Tocar el monolito:** `GoogleCalendarSyncService` tiene la misma falla, pero solo se usa si se vuelve atrás la
  separación del servicio de calendario.

## Criterios de aceptación

- [ ] Un título de más de 500 caracteres se guarda recortado y no corta la sincronización.
- [x] El recorte no parte un emoji y el evento publicado lleva el mismo título.
- [x] Los títulos de hasta 500 caracteres no cambian.
- [ ] Después del deploy, no hay más errores de largo de título en la sincronización.

## Riesgos e impacto

- Requiere un deploy del servicio de calendario. Sin migraciones ni variables nuevas.
- Se corrige solo: la primera pasada después del deploy hace la sincronización completa.
- En esa pasada se exportan a Google los turnos que hubieran quedado pendientes, como en cualquier reintento.
- El título completo sigue en Google; en Tranqui se ve recortado.

## Preguntas abiertas

- Ninguna.

## Resultado (completar al cerrar)

Se implementó lo propuesto, en `Sincronizacion.aplicarCambio`.

- El test del título largo falla sin el arreglo y pasa con él. Pasan los 53 tests del servicio de calendario que no usan
  Testcontainers.
- Pendiente: el primer criterio está comprobado solo en parte. Los tests verifican el título recortado que se manda a guardar,
  con la base simulada, no una sincronización contra PostgreSQL.
- Pendiente: revisar los errores de la sincronización después del deploy.
