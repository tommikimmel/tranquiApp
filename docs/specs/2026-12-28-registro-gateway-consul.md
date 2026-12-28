# Spec: el gateway se da de baja solo en Consul cuando una instancia muere

- **Fecha:** 2026-12-28
- **Tipo:** fix
- **Sprint:** sprint-01
- **Estado:** implementada
- **Rama / PR:** `fix/back-registro-gateway-consul`

## Entendimiento del problema

El panel de observabilidad muestra "Entrada a la plataforma: Con problemas" (`gateway` y `gateway-management`) aunque
el gateway responde bien. `ConsulSaludService` marca DEGRADADO si alguna instancia registrada está crítica.

**Causa más probable, sin confirmar en producción:** el gateway se registra con un `instance-id` aleatorio en cada
arranque, Consul guarda los registros en un volumen y el gateway, a diferencia de los demás servicios, no tenía
`health-check-critical-timeout`. Una instancia que muere sin darse de baja queda crítica para siempre.

## Solución propuesta

En `gateway/src/main/resources/application.yml`, el mismo patrón que los demás servicios:
`health-check-critical-timeout: 1m` y `heartbeat` (TTL de 30 s, con re-registro). Van juntos: con el timeout solo, una
baja transitoria dejaría al gateway sin registrar hasta reiniciarlo (commit 59964cf).

Se sacan `health-check-path` y `health-check-interval` (también de `application-local.yml`): con heartbeat no se usan.

Revisado en las fuentes de spring-cloud-consul 4.3.1 y spring-cloud-commons 4.3.1:

- `ConsulAutoRegistration.createCheck` devuelve el chequeo TTL, con el timeout, antes de leer el path y el intervalo.
- `gateway-management` usa ese mismo `createCheck` y pasa por `ConsulServiceRegistry.register`, que lo suma al
  `TtlScheduler`: tiene su propio latido y su propio re-registro.
- `ConsulHeartbeatAutoConfiguration` no depende de servlet: en modo reactivo funciona igual.

## Criterios de aceptación

- [x] Un test sin Docker falla si se pierde el critical-timeout o el heartbeat del `application.yml` principal.
- [x] `gateway` y `gateway-management` se registran con TTL, laten y se vuelven a registrar.
- [x] Suite completa del módulo `gateway` en verde.

## Riesgos e impacto

- **Los registros viejos de producción NO se borran con este cambio:** se registraron sin timeout. Hay que darlos de
  baja una vez, a mano, en el VPS, después del deploy y **con OK aparte del dueño**. Comandos (no ejecutados):

  ```bash
  # 1. Listar los chequeos críticos y anotar el ServiceID de los de gateway y gateway-management
  docker exec tranqui-consul wget -qO- 'http://127.0.0.1:8500/v1/health/state/critical?pretty'
  # 2. Dar de baja cada uno (solo los críticos, nunca la instancia activa)
  docker exec tranqui-consul consul services deregister -id=<ServiceID>
  ```

  El paso 1 también confirma o descarta la causa: si no hay instancias críticas del gateway, el problema es otro.
- La salud que se manda es la del actuator, que incluye Redis. Con Redis caído más de un minuto, el gateway sale de
  Consul y vuelve a entrar con cada latido, como los demás servicios con su base caída. El tráfico no se corta:
  Traefik llega al gateway por Docker, no por Consul.
- Requiere deploy del gateway. Sin cambios de datos ni migraciones.

## Preguntas abiertas

- Confirmar la causa en producción (paso 1 de arriba).

## Resultado (completar al cerrar)

Se hizo lo propuesto y se actualizó `docs/arquitectura/gateway.md`. `RegistroConsulTest` arranca el gateway contra un
Consul simulado con WireMock; se comprobó que falla al sacar el timeout, el heartbeat o el re-registro. Suite del
gateway: 137 tests, sin fallas. No se probó contra un Consul real ni en el navegador (el dueño pidió no levantar el
entorno local), así que la baja automática después de un minuto la hace Consul y no está probada acá.
