# Spec: elegir turno sin iniciar sesión

- **Fecha:** 2026-12-26
- **Tipo:** feature
- **Sprint:** sprint-01
- **Estado:** borrador
- **Rama / PR:** `feature/front-reserva-sin-login`

## Entendimiento del problema

Al tocar un profesional sin sesión, `handleBook` (`LandingPage.tsx`, `App.tsx`) manda al login, y `CheckoutRoute.tsx` hace lo mismo con
el link directo. El visitante no llega a ver el perfil ni los horarios. Después de entrar, vuelve al inicio y empieza de nuevo.

Los horarios ya son públicos en el servidor. También lo es `/api/turnos/reservar`: hoy la exigencia de sesión está solo en la pantalla.

## Solución propuesta

- **Sin sesión se puede** ver el perfil, elegir modalidad, día y horario, y completar los datos del formulario.
- **Al final**, el botón dice "Iniciá sesión para pagar" y lleva al login, con la opción de crear la cuenta.
- **Al volver** (login, Google, o registro con verificación del mail) se abre la misma reserva con lo elegido y lo escrito. Se guarda solo en
  esa pestaña (`sessionStorage`), vence a la hora y se borra al recuperarlo.
- **El horario no queda reservado mientras tanto.** Si otro lo tomó, se avisa y se elige otro con los datos ya cargados.
- Si a la cuenta le faltan datos obligatorios (documento, fecha de nacimiento), se piden después de entrar, como hoy.
- **Servidor:** `/api/turnos/reservar` exige sesión. Los links de los mails (confirmar asistencia, no asistiré) siguen sin sesión.
- El chat sigue pidiendo iniciar sesión.

## Criterios de aceptación

- [ ] Sin sesión, desde el buscador y por link directo, se llega a los horarios y al formulario.
- [ ] Sin sesión no se puede pagar ni reservar, tampoco llamando a la API.
- [ ] Después de entrar o registrarse, la reserva sigue con el horario y los datos cargados.
- [ ] Si el horario se ocupó, avisa y no pierde los datos.

## Riesgos e impacto

Sin migraciones. Turnos y frontend salen juntos.

## Preguntas abiertas

Ninguna.

## Resultado (completar al cerrar)
