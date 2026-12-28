# Spec: listado paginado de usuarios del panel admin en el monolito

- **Fecha:** 2026-12-28
- **Tipo:** fix
- **Sprint:** sprint-01
- **Estado:** implementada (aprobada por el dueño del repositorio)
- **Rama / PR:** `fix/back-usuarios-admin-paginados`

## Entendimiento del problema

El panel pide `GET /api/admin/users/pagina` y `GET /api/admin/users/resumen`, que solo existen en
`services/identidad`. En producción el gateway manda `/api/admin/users/**` al monolito, porque el corte
de la Fase 9 no se hizo, y ahí esas rutas no existen: el listado de usuarios no carga.

## Solución propuesta

Agregar las dos rutas a `AdminController` del monolito, con los mismos parámetros, límites, orden y JSON que
identidad (ver [la spec original](2026-12-23-usuarios-admin-paginados.md)). La consulta está en
`repository/UsuariosAdmin.java`: filtra, ordena y pagina en la base. No cambian el frontend, el gateway,
identidad, la configuración ni la base.

## Criterios de aceptación

- [x] Página y total, búsqueda literal, filtros de rol y estado, orden con nulos al final y resumen.
- [x] `verificadoAdmin` null cuenta como pendiente.
- [x] Un parámetro inválido da 400 y sin rol ADMIN da 403.
- [x] `GET /api/admin/users` queda igual.

## Riesgos e impacto

Solo lectura, sin migraciones. Alcanza con desplegar el backend.

## Resultado (completar al cerrar)

- Los tests del backend usan H2, que no tiene `COLLATE`. La colación `es-x-icu` (ordena sin que molesten las
  tildes, igual que identidad) es el valor por defecto en el código y se anula solo en el test con H2.
- `AdminUsuariosPaginadosPostgresTest` corre los mismos casos contra PostgreSQL 15 con esa colación.
  Necesita Docker, así que corre en el CI.
- Sin verificación en el navegador, por pedido del dueño del repositorio.
