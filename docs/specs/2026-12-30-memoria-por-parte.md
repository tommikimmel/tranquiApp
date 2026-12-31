# Spec: memoria por parte inflada después de un deploy

- **Fecha:** 2026-12-30
- **Tipo:** fix
- **Sprint:** sprint-01
- **Estado:** implementada
- **Rama / PR:** `fix/gateway-memoria-por-parte`

## Entendimiento del problema

`VictoriaMetricsObservabilidadService` pide `container_memory_usage_bytes` sin agrupar. Un contenedor recreado dentro del
período elegido, por ejemplo en un deploy, deja dos series con el mismo nombre. El panel suma el último valor de las dos, así
que muestra más memoria de la que se usa.

## Solución propuesta

Agrupar por nombre, como ya se hace con el procesador: `sum by (name) (container_memory_usage_bytes{name!=""})`. Llega una sola
serie por contenedor y su último valor es el actual.

## Criterios de aceptación

- [x] El gateway pide la memoria agrupada por nombre, con un test que falla con la consulta de antes.
- [ ] Después del deploy, la memoria de cada parte no aumenta por haber recreado los contenedores.

## Riesgos e impacto

Solo una consulta de lectura del gateway, sin datos ni migraciones. Requiere un deploy del gateway.

## Preguntas abiertas

- Un contenedor que ya no existe sigue apareciendo con su último valor mientras esté dentro del período elegido (hasta 7 días):
  el gateway devuelve su serie y el frontend toma el último punto sin mirar de cuándo es. Pasa también con el procesador. No se
  arregla acá: queda a decisión del dueño.

## Resultado (completar al cerrar)

Se hizo lo propuesto. El test fija la consulta que se envía a un VictoriaMetrics simulado; no se probó contra uno real.
