# Spec: Agenda y Pacientes sin scroll de página

- **Fecha:** 2026-12-26
- **Tipo:** style
- **Estado:** implementada
- **Rama / PR:** `feature/front-perfil-profesional-simple`

## Entendimiento del problema

Agenda mide 1253 px en una pantalla de 768: la grilla tiene 46 px fijos por hora. Pacientes entra justo en PC, pero
en la demo sobra el alto de la banda (52 px) y en celular 5 px, porque el alto se calcula con una cabecera fija de 64 px.

## Solución propuesta

- El layout de esas dos pantallas mide exactamente la ventana (menos la banda de la demo) y el contenido ocupa lo que queda.
- **Pacientes:** solo se mueven la lista y el chat.
- **Agenda (más de 1200 px de ancho):** controles en una fila y grilla proporcional al alto disponible. Si los turnos son
  tan cortos que no se leerían (15 o 30 min en pantallas chicas), scrollea solo la grilla. Las notas tienen scroll propio.
- En celular y tablet la Agenda sigue con scroll de página: apilada no entra de forma usable.

## Criterios de aceptación

- [x] Sin scroll de página en 1366×768 y 1920×1080, con cuenta real y en la demo; Pacientes tampoco en celular.
- [x] Elegir horarios y guardarlos sigue funcionando.

## Riesgos e impacto

Solo frontend. No cambian los datos ni lo que se guarda.

## Resultado

Como estaba previsto, salvo que "Copiar horario de … a todos los días" quedó junto al título de la grilla y no en la fila de
controles, porque no entraba. Verificado en el navegador con cuenta real y demo, incluido guardar y recargar.
