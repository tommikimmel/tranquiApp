# Spec: RabbitMQ no pisa su contraseña en cada arranque

- **Fecha:** 2026-12-30
- **Tipo:** fix
- **Sprint:** sprint-01
- **Estado:** implementada
- **Rama / PR:** `fix/infra-rabbitmq-credenciales` · #132

## Entendimiento del problema

Después de un reinicio del servidor, RabbitMQ rechazó las credenciales de los servicios (`ACCESS_REFUSED`) y el panel
de observabilidad mostró casi todas las partes "Con problemas".

**Causa:** `infra/rabbitmq/rabbitmq.conf` carga `definitions.json` en cada arranque. Ese archivo trae el usuario
`tranqui` con la contraseña del entorno local, y al importarse reemplaza la configurada en el `.env`. La falla aparece
recién al reiniciar RabbitMQ, no al desplegar.

Sacar solo el usuario del archivo no alcanza: si RabbitMQ 3.13 tiene definiciones configuradas, no crea el usuario de
`RABBITMQ_DEFAULT_USER` en una base vacía (`maybe_insert_default_data` en `rabbit.erl`). Se romperían el entorno local,
el CI y cualquier instalación nueva.

El resto del archivo es redundante:

- Los tres exchanges los declaran los servicios al arrancar (`TopologiaConsumo` y `EventosRelayConfig`).
- La política `queue-mode: lazy` se ignora desde RabbitMQ 3.12.
- El vhost y los permisos los crea RabbitMQ junto con el usuario por defecto.

## Solución propuesta

Eliminar `definitions.json` y su carga: `rabbitmq.conf`, los dos Compose y `deploy.js`. El usuario sale siempre de las
variables de entorno. El test que validaba el archivo pasa a impedir que se vuelvan a cargar definiciones.

Descartado:

- **Generar el archivo con la contraseña real en cada deploy:** más piezas y un secreto más en disco.
- **Importar las definiciones con un comando después del arranque:** no aportan nada que los servicios no declaren.

## Criterios de aceptación

- [x] Ningún archivo de `infra/rabbitmq` contiene usuarios ni contraseñas.
- [x] Un test falla si `rabbitmq.conf` vuelve a cargar definiciones.
- [x] `docker compose config` valida los dos archivos.
- [x] El stack local arranca con la base de RabbitMQ vacía y pasa la suite de punta a punta (CI del PR).
- [x] Después del deploy, los servicios siguen conectados tras reiniciar RabbitMQ.

## Riesgos e impacto

- **Requiere un deploy**, que recrea el contenedor de RabbitMQ porque cambia el Compose. Hay un corte breve de eventos;
  los nuevos esperan en el outbox y se publican al reconectar.
- El contenedor no tiene `hostname` fijo, así que al recrearse arranca con una base vacía: se pierden los mensajes que
  estén en colas, reintentos o DLQ. **Antes del deploy hay que comprobar que las colas estén vacías.**
- Hasta ese deploy, cualquier reinicio de RabbitMQ repite la falla.
- Reiniciar RabbitMQ en producción para comprobar el último criterio necesita aprobación aparte del dueño.
- Sin migraciones ni cambios en las bases de la app.

## Preguntas abiertas

- Ninguna.

## Resultado (completar al cerrar)

Se implementó lo propuesto. También se corrigieron las menciones a las colas lazy y al origen de los exchanges en
`docs/arquitectura/microservicios.md`, `docs/entornos/local.md` y `docs/entornos/produccion.md`.

- El test nuevo falla con el `rabbitmq.conf` anterior y pasa con el actual. Pasan los 103 tests de `libs/eventos` que no
  usan Testcontainers.
- `docker compose config` valida los dos archivos con valores ficticios en las variables obligatorias.
- El CI pasó con la base de RabbitMQ vacía y, después del deploy de la v2.3.2, se reinició RabbitMQ con aprobación del
  dueño y los servicios se reconectaron solos.
