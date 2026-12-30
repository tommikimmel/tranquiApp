# Spec: procesador y memoria de cada parte en una sola tabla

- **Fecha:** 2026-12-30
- **Tipo:** style
- **Sprint:** sprint-01
- **Estado:** implementada
- **Rama / PR:** `style/admin-consumo-por-parte`

## Entendimiento del problema

En la pestaña "Servidor" de Observabilidad, los dos gráficos y las dos listas comparten grilla: los gráficos se estiran con un
hueco enorme y "Memoria por parte" queda sola abajo. Cada lista tiene su propio orden y aparecen nombres técnicos, como
`tranqui-cadvisor`.

## Solución propuesta

Solo frontend, en `AdminObservabilidadView.tsx` y `dashboard.css`:

- Los gráficos de procesador y memoria van lado a lado, en su propia grilla.
- Una fila por parte con las dos medidas, en dos tarjetas: "Partes de la app" y "Servicios de apoyo".
- Los contenedores de apoyo tienen nombres claros. Uno desconocido va a "Servicios de apoyo" con su nombre técnico.
- El orden es por memoria, que cambia poco: por procesador las filas saltarían cada 30 segundos.
- Las barras tienen el mismo tope en las dos tarjetas y se aclara que el procesador es porcentaje de un núcleo.

## Criterios de aceptación

- [x] Cada parte aparece una sola vez, con procesador y memoria en la misma fila.
- [x] Las partes de la app y los servicios de apoyo van en tarjetas separadas, ordenadas por memoria.
- [x] Un contenedor desconocido aparece en "Servicios de apoyo" con su nombre técnico.
- [x] Si falta una de las dos mediciones dice "Sin datos".
- [x] Las demás pestañas no cambian.

## Riesgos e impacto

Sin datos ni migraciones. Requiere un deploy del frontend para verse. Los nombres nuevos se buscan por el nombre del contenedor
(`tranqui-…`, `traefik`), que no aparece en rutas ni colas, así que no alteran las otras pestañas.

## Preguntas abiertas

- Ninguna.

## Resultado (completar al cerrar)

Se hizo lo propuesto, con el diseño que el dueño aprobó en una vista previa a 1280 y 390 px. Un test cubre las filas, el reparto,
el orden, el tope de las barras y "Sin datos". No se volvió a recorrer en el navegador.
