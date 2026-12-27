# Spec: ver la disponibilidad sin iniciar sesión

- **Fecha:** 2026-12-26
- **Tipo:** feature
- **Sprint:** sprint-01
- **Estado:** aprobada (2026-12-26, con el alcance reducido por el usuario: solo ver)
- **Rama / PR:** `feature/front-reserva-sin-login`

## Entendimiento del problema

Al tocar un profesional sin sesión, `handleBook` (`LandingPage.tsx`, `App.tsx`) manda al login, y `CheckoutRoute.tsx` hace lo mismo con
el link directo. El visitante no llega a ver el perfil ni los horarios. Después de entrar, vuelve al inicio y empieza de nuevo.

Los horarios ya son públicos en el servidor. También lo es `/api/turnos/reservar`: hoy la exigencia de sesión está solo en la pantalla.

## Solución propuesta

- **Sin sesión se puede** ver el perfil, los servicios con su precio, el consultorio y los días y horarios disponibles.
- **No se puede reservar:** los horarios no se eligen, no aparece el formulario y en su lugar están "Iniciar sesión para reservar" y
  "Crear cuenta".
- **Al entrar o registrarse** se vuelve a la página de ese profesional.
- **Servidor:** `POST /api/turnos/reservar` exige sesión, en el servicio de turnos y en el monolito. Los links de los mails
  (confirmar asistencia, no asistiré) siguen sin sesión.

Descartado: completar la reserva y pedir la sesión recién al pagar.

## Criterios de aceptación

- [x] Sin sesión, desde el buscador y por link directo, se ven los días y horarios.
- [x] Sin sesión no se puede reservar, tampoco llamando a la API.
- [x] Después de entrar se vuelve al mismo profesional.

## Riesgos e impacto

Sin migraciones. Turnos y frontend salen juntos.

## Resultado (completar al cerrar)

Implementado con tests y probado en el navegador con el stack local. Cada visita pide 31 días y el gateway corta a los 60 pedidos seguidos (120 por minuto): los pedidos repetidos ahora se comparten, pero abrir varios profesionales muy rápido todavía puede mostrar el calendario vacío.
