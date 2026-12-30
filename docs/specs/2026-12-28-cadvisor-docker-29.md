# Spec: cAdvisor reconoce los contenedores del Docker de producción

- **Fecha:** 2026-12-28
- **Tipo:** fix
- **Sprint:** sprint-01
- **Estado:** implementada
- **Rama / PR:** `fix/infra-cadvisor-docker-29`
- **Continúa en:** `2026-12-30-cadvisor-solo-cpu-memoria.md` (con 128 MB también se quedó sin memoria)

## Entendimiento del problema

En el panel de observabilidad, "Procesador por parte" y "Memoria por parte" dicen "Todavía no hay mediciones".

**Causa, confirmada en producción el 2026-12-28:** el VPS usa Docker 29.4.0 con storage driver `overlayfs` (containerd
image store) y cAdvisor v0.49.1 no lo soporta. Registra `failed to identify the read-write layer ID for container ...` y
publica 42 series de `container_memory_usage_bytes`, ninguna con `name`. `VictoriaMetricsObservabilidadService` filtra
por `name!=""`, así que no encuentra nada. Issue: https://github.com/google/cadvisor/issues/3643 (soporte desde v0.54.0).

## Solución propuesta

- `docker-compose.yml` y `docker-compose.local.yml`: imagen `ghcr.io/google/cadvisor:v0.61.1` (desde la v0.53 se publica
  en ghcr.io) y `mem_limit` de 64 a 128 MB.
- Los volúmenes no cambian: la versión nueva necesita `/run/containerd/containerd.sock` y ya lo ve por el montaje de
  `/var/run`.
- `docs/entornos/produccion.md`: versión, límite y totales del presupuesto.

No cambian el gateway, el frontend ni `scrape.yml`.

## Criterios de aceptación

- [x] `docker compose config` valida los dos archivos.
- [x] El presupuesto de memoria de `docs/entornos/produccion.md` coincide con los límites del Compose.
- [ ] Después del deploy, el panel muestra procesador y memoria por parte.

## Riesgos e impacto

- **Requiere un deploy.** Las mediciones empiezan desde ese momento: no se recupera la historia anterior.
- El límite suma 64 MB al presupuesto del VPS. Con 128 MB no se probó.
- Riesgo conocido: puede haber avisos en el log sobre el disco de cada contenedor
  (https://github.com/google/cadvisor/issues/3976). El panel no usa ese dato.
- Sin cambios de datos ni migraciones.

## Preguntas abiertas

- Ninguna.

## Resultado (completar al cerrar)

Se hizo lo propuesto. Al rehacer los totales se corrigió también el límite del monolito en `produccion.md`: decía 512 MB
y el Compose usa 768 MB desde el PR #110.

**Prueba en el VPS (la hizo el coordinador de la tarea, antes de este cambio):** contenedor temporal con v0.61.1, los
mismos volúmenes, 64 MB y 0,3 CPU, unos dos minutos y medio, ya borrado. Dio 23 series con nombre en
`container_memory_usage_bytes` y 23 en `container_cpu_usage_seconds_total`, para los 23 contenedores activos, con el
healthcheck en verde, sin reinicios ni OOM. La memoria quedó pegada al tope (63,7 de 64 MB); por eso el límite sube a
128 MB.

La verificación en el panel queda para después del deploy.
