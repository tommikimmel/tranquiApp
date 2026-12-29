# Spec: avisar al vincular Google Calendar que los eventos ocultan horarios

- **Fecha:** 2026-12-28
- **Tipo:** feature
- **Sprint:** sprint-01
- **Estado:** implementada (aprobada por el dueño del repositorio)
- **Rama / PR:** `feat/front-aviso-google-calendar`

## Entendimiento del problema

Los eventos propios del profesional en Google Calendar ya ocultan esos horarios a los pacientes
(`TurnoService` y el servicio `calendario`), pero nadie se lo avisa al vincular.

## Solución propuesta

En `GoogleCalendarConnectBanner.tsx`, "Vincular Google Calendar" abre el `ConfirmDialog` existente antes
de llamar a `onConnect`. El componente se usa en Inicio y en Configuración, así que se resuelve una sola vez.

- **Título:** Tus eventos de Google ocupan horarios en tu agenda
- **Texto:** Si tenés eventos cargados en tu Google Calendar, esos horarios no se les van a mostrar a los
  pacientes. Un evento de todo el día oculta el día completo. / Si querés que un evento no oculte horarios,
  marcalo como "Disponible" en Google Calendar.
- **Botones:** "Volver" (cierra sin vincular) y "Entendido, vincular" (cierra y vincula).

El aviso es solo para quienes recién vinculan: no hay nada para los que ya tienen el calendario vinculado
ni al desvincular. No cambian el backend ni el cálculo de horarios.

## Criterios de aceptación

- [x] Tocar "Vincular Google Calendar" muestra el aviso y no vincula.
- [x] "Volver" lo cierra sin vincular; "Entendido, vincular" vincula una sola vez.
- [x] Con el calendario ya vinculado no aparece y desconectar sigue igual.
- [x] El diálogo no queda dentro de un contenedor que lo recorte o descentre (revisado por lectura del CSS).

## Riesgos e impacto

Solo frontend. No toca datos ni migraciones y no requiere deploy coordinado.

## Resultado

El diálogo se dibuja al lado del banner y no adentro, porque `.mp-connect-banner` tiene `overflow: hidden`
y un `transform` al pasar el mouse. Los contenedores de Inicio (`.inicio-integraciones`) y de Configuración
(`.card`, `.settings-content`) no lo recortan. Cubierto por `GoogleCalendarConnectBanner.test.tsx`.
No se probó en el navegador.
