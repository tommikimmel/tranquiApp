# Spec: test estable de las métricas de la outbox

- **Fecha:** 2026-12-30
- **Tipo:** test
- **Sprint:** sprint-01
- **Estado:** implementada
- **Rama / PR:** `test/eventos-metricas-outbox`

## Entendimiento del problema

`InboxYMantenimientoTest.mantenimiento_metricasYLimpieza` (`libs/eventos`) falló una vez en el CI del PR #133: esperaba 4.0
y dio NaN. Al repetirlo pasó.

**Causa, comprobada:** el gauge de Micrometer guarda una referencia débil al objeto que mide. El test creaba el
`OutboxMantenimiento` sin retenerlo; si el recolector de memoria corría antes de leer la métrica, el objeto ya no estaba y
el gauge devolvía NaN.

## Solución propuesta

El test guarda el objeto en una variable y lo mantiene vivo con `Reference.reachabilityFence` hasta después de leer las
métricas. La variable sola no alcanza: la JVM puede liberar un objeto que ya no se vuelve a usar.

Descartado: reintentar el test o aflojar la aserción, porque esconden la causa.

## Criterios de aceptación

- [x] Con `System.gc()` forzado antes de leer las métricas, el test falla sin el arreglo y pasa con él.
- [x] Las aserciones no cambian.

## Riesgos e impacto

Solo cambia un test: no toca producción, datos ni migraciones, y no requiere deploy.

En producción la métrica no se pierde por esto: `OutboxMantenimiento` (servicios) y `OutboxMetrics` (monolito) son beans
singleton y Spring los retiene mientras la aplicación está en marcha. Son los únicos gauges propios del repositorio.

## Preguntas abiertas

- Ninguna.

## Resultado (completar al cerrar)

Se hizo lo propuesto. El `System.gc()` fue temporal y no quedó en el test. Sin el arreglo dio el mismo error que el CI
(`expected: 4.0 but was: NaN`); con el arreglo pasaron los 7 tests de la clase, con y sin GC forzado.
