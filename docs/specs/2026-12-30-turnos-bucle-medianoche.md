# Spec: el cálculo de horarios del monolito termina también cerca de la medianoche

- **Fecha:** 2026-12-30
- **Tipo:** fix
- **Sprint:** sprint-01
- **Estado:** implementada
- **Rama / PR:** `fix/turnos-bucle-medianoche`

## Entendimiento del problema

`AgendaService#calcularBloquesDisponibles` recorre cada franja con `LocalTime.plusMinutes`, que da la vuelta a las 24 h. Si la
franja termina cerca de la medianoche, el recorrido vuelve a empezar desde las 00:00, no corta nunca y acumula horarios hasta
agotar la memoria. `AgendaServiceTest` arma una franja con la hora real, y por eso colgaba el CI (30 minutos) entre las 23 y las
24 h de Argentina.

También alcanza a datos reales: la agenda deja cargar franjas hasta las 23:00 y, con turnos de 60 minutos, 23:00 + 60 da 00:00.

La condición de corte tiene el mismo defecto: 23:15 + 45 minutos da 00:00, que es "anterior" a las 23:50, así que se ofrecía un
turno que se pasa del fin de la franja.

## Solución propuesta

En `AgendaService.java`:

- Cortar si el siguiente inicio no es posterior al actual, el mismo freno que ya tiene `Horarios.java` del servicio de turnos.
- Un turno que termina a la medianoche o después no entra en la franja.

## Criterios de aceptación

- [x] Con franjas que terminan a las 23:50 y 23:59 el cálculo termina, aunque el paso cruce la medianoche.
- [x] No se ofrece un turno que termina después del fin de la franja.
- [x] Los horarios de las franjas normales no cambian.
- [x] El test que usa la hora real falla por tiempo en lugar de colgarse.

## Riesgos e impacto

Sin datos ni migraciones. Requiere un deploy del backend. Una franja cargada con fin a las 00:00 no ofrece horarios; antes solo
ofrecía uno si el primer turno terminaba justo a esa hora. La pantalla de agenda no deja cargarla: llega hasta las 23:00.

## Preguntas abiertas

- `Horarios.java` del servicio de turnos tiene el freno, pero no la segunda corrección: por lectura del código, también ofrece el
  turno que se pasa del fin de la franja. No se toca en este cambio.

## Resultado (completar al cerrar)

Se hizo lo propuesto. Los tests nuevos usan horas fijas y un límite de 2 segundos: sin el arreglo, los cuatro
casos de 23:50 y 23:59 fallan por tiempo; solo con el freno, tres siguen fallando porque ofrecen el turno que se pasa del fin.
El caso de las 23:00 se agregó después y se corrió solo con el arreglo completo. La suite completa la corre el CI.
