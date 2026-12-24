# Spec: usuarios del panel admin paginados desde el backend

- **Fecha:** 2026-12-23
- **Tipo:** feature
- **Estado:** implementada (aprobada por el usuario el 2026-12-23)
- **Rama / PR:** `feature/front-tranqui-apple-design` · #111

## Entendimiento del problema

`GET /api/admin/users` (`services/identidad`, `AdminController.getUsers`) devuelve **todos** los
usuarios y hace una consulta extra de perfil por cada uno. `AdminDashboard.tsx` busca y filtra en el
navegador, y muestra todas las filas juntas. Con miles de cuentas, la tabla se vuelve inusable.

## Solución propuesta

1. **Endpoint nuevo** `GET /api/admin/users/pagina` (solo ADMIN), con estos parámetros:
   - `buscar`: nombre, apellido, nombre completo, email o rol; sin distinguir mayúsculas.
   - `rol`: `PSIQUIATRA`, `PACIENTE`, `ADMIN` o `VISITADOR`; vacío son todos.
   - `estado`: `PENDIENTE` (profesional sin verificar) o `VERIFICADO`; vacío son todos.
   - `orden`: `usuario`, `email` o `registro`, con `direccion` `asc` o `desc`. Desempata por id.
   - `pagina` (desde 0) y `tamano` (de 1 a 100; por defecto 20). En pantalla: 10, 20, 50, 100 u "Otro".
   Responde `{ contenido, total, pagina, tamano }`. Un `rol`, `estado`, `orden` o `direccion`
   desconocido da 400: el orden sale de una lista fija, nunca se concatena lo que llega.
2. **Endpoint nuevo** `GET /api/admin/users/resumen`: los números de las tarjetas y del menú.
3. Los perfiles de la página se traen en una sola consulta.
4. **Tabla:** clic en "Usuario" o "Email" ordena ascendente y el segundo clic descendente, con flecha
   y `aria-sort`. Filtros de rol y estado, buscador con espera de 300 ms, elementos por página,
   "Mostrando 21 a 40 de 312" y Anterior / Siguiente. Cambiar un filtro vuelve a la primera página.
5. **Pendientes de verificación** usa el mismo endpoint con `estado=PENDIENTE`, también paginado.
6. `GET /api/admin/users` queda como está: lo usa el cobro manual de Suscripciones, que pasa a
   pedirlo recién al abrir ese formulario. Sin migraciones.

## Criterios de aceptación

- [x] La tabla pide solo la página visible y combina buscador, rol, estado, orden y tamaño.
- [x] Ordenar por usuario o email ordena todas las cuentas, no solo la página a la vista.
- [x] Una página que quedó vacía (por ejemplo, tras un cambio de rol) vuelve a la última que existe.
- [x] Sin sesión da 401, sin rol ADMIN 403, con un parámetro inválido 400.

## Riesgos e impacto

No toca datos ni requiere migración. Frontend e identidad tienen que salir en el mismo deploy.
