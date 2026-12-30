# Spec: cAdvisor mide solo procesador y memoria

- **Fecha:** 2026-12-30
- **Tipo:** fix
- **Sprint:** sprint-01
- **Estado:** implementada
- **Rama / PR:** `fix/infra-cadvisor-solo-cpu-memoria`

## Entendimiento del problema

En producción, cAdvisor v0.61.1 llega a los 128 MB de límite y el kernel lo mata (oom-kill, anon-rss de 114 MB): 93
reinicios en menos de dos días. Además usa cerca del 31 % de un núcleo de forma sostenida.

**Causa:** mide disco y otras cosas que el panel no usa. `VictoriaMetricsObservabilidadService` solo consulta
`container_cpu_usage_seconds_total` (rate de 5 minutos) y `container_memory_usage_bytes`.

## Solución propuesta

- `docker-compose.yml` y `docker-compose.local.yml`: `command` con `-enable_metrics=cpu,memory` y
  `-housekeeping_interval=10s`.
- `mem_limit: 128m` y `cpus: 0.3` no cambian: la prueba fue corta. Se corrige el comentario del límite.
- `docs/entornos/produccion.md`: qué mide cAdvisor.

Alternativa descartada: solo `-enable_metrics`, que usa más (25 MB y 3-4 % de CPU).

## Criterios de aceptación

- [x] `docker compose config -q` valida los dos archivos.
- [x] Nada más del repositorio consulta otras métricas `container_*`.
- [ ] Después del deploy, cAdvisor no se reinicia por falta de memoria y el panel sigue mostrando procesador y memoria
  por parte.

## Riesgos e impacto

- **Requiere un deploy.** Sin cambios de datos ni migraciones.
- Las demás métricas de cAdvisor (disco, red, etc.) dejan de guardarse. Hoy no las usa nada.

## Preguntas abiertas

- Ninguna.

## Resultado (completar al cerrar)

Se hizo lo propuesto.

**Prueba en el VPS (la hizo el coordinador de la tarea, antes de este cambio):** contenedor temporal con las dos
opciones, durante 1 minuto. Usó 15 MB, sin llegar al límite ni OOM, y entre 0,25 y 1,2 % de CPU, con las 24 series con
nombre de cada métrica.

El consumo sostenido y el panel quedan para verificar después del deploy.
