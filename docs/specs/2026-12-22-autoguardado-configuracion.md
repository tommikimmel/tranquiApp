# Spec: autoguardado en la configuración

- **Fecha:** 2026-12-22
- **Tipo:** feature
- **Sprint:** -
- **Estado:** implementada
- **Rama / PR:** `feat/autoguardado-configuracion` · PR pendiente

## Entendimiento del problema

La configuración obliga a tocar un botón para no perder lo escrito:

- **Profesionales** (`frontend/src/components/SettingsView.tsx`): 9 botones "Guardar …" (arriba y abajo de
  cada sección, más una barra flotante) que llaman todos a `handleSave`, que manda el perfil completo. La
  validación era todo o nada: un campo inválido (por ejemplo, el DNI con 6 dígitos) frenaba el guardado de
  todo el formulario y solo lo avisaba con un cartel.
- **Pacientes** (`frontend/src/components/MiCuentaView.tsx`): "Mis datos" con un botón "Guardar cambios"
  (`handleSaveDatos`). Las notificaciones ya se guardaban solas.

Si la persona cambiaba de sección o cerraba la página sin tocar el botón, perdía lo escrito.

## Solución propuesta

1. Hook reutilizable `useAutoguardado` (`frontend/src/hooks/useAutoguardado.ts`):
   - En texto espera 800 ms desde la última tecla; toggles, selects, listas y la foto se guardan al instante.
     Al salir de un campo (blur) se guarda ya.
   - Un solo guardado en curso por vez; los cambios que llegan mientras tanto se agrupan y gana el último.
   - Si falla, conserva lo escrito, muestra el error y deja reintentar (no reintenta solo).
   - No guarda al montar ni mientras se cargan los datos (`habilitado`).
   - Al cambiar de pestaña se guarda lo pendiente; al desmontar se guarda; al cerrar la página con algo
     pendiente, el navegador avisa (`beforeunload`).
2. Componente `EstadoGuardado`: "Los cambios se guardan solos", "Guardando…", "Guardado" o "No se pudo
   guardar: … · Reintentar", con `aria-live`. En Configuración vive en la píldora flotante que antes tenía el
   botón; en "Mis datos", en el encabezado de la tarjeta.
3. Validación por campo en `SettingsView`: mismas reglas que antes (DNI, fecha de nacimiento, CUIL/CUIT,
   matrícula, REFEPS, sello, domicilio, años de experiencia, Instagram, LinkedIn y sitio web). Un campo
   inválido muestra su error debajo (al salir del campo), se marca con `aria-invalid` y no se manda: para ese
   campo se envía el último valor guardado, y el resto del perfil sí se guarda.
4. Se quitan los botones "Guardar …" de Configuración y de "Mis datos". Se quedan "Actualizar contraseña"
   (pide la contraseña actual) y los botones de confirmar de los editores de experiencia y publicaciones
   (lo que cambia en esas listas se autoguarda).

Alternativa descartada: guardar campo por campo con un endpoint por dato. El backend ya recibe el perfil
completo (`PUT /api/medicos/perfil`, `actualizarMiCuenta`) y agruparlo con espera evita pedidos de más.

5. Datos obligatorios (revisión del PR #111): uno que ya estaba cargado no se guarda vacío; queda el valor anterior y
   se ve "Este dato es obligatorio". Tampoco se guardan cero modalidades ni la presencial sin dirección. En "Mis
   datos" solo es obligatorio el nombre, y una fecha a medio escribir no borra la guardada.
6. Sexo, tipo de documento y tipo de matrícula muestran "Seleccioná una opción" si no hay dato, y el sello sugerido
   se aplica con "Usar este sello": antes se grababan con la primera edición sin que nadie los eligiera.
7. Se sacan "Nueva reserva", "Cancelaciones" y "Recordatorio de sesión": no guardaban nada.
8. El perfil del profesional se guarda de a un pedido por vez desde `App.tsx`, y cada pantalla manda solo lo que cambió:
   Configuración, Honorarios y Agenda ya no se pisan. Al salir con un guardado en curso, se espera a que termine.

## Criterios de aceptación

- [x] Editar cualquier campo de Configuración o de "Mis datos" lo guarda sin tocar ningún botón, y se ve el estado.
- [x] Un campo inválido no bloquea a los demás y muestra su error al lado.
- [x] Si el guardado falla, se ve el error y "Reintentar" funciona.
- [x] No guarda al abrir la pantalla ni al cargar los datos, y no hay guardados de más mientras se escribe.
- [x] Tests del hook (espera, agrupado, orden, error, reintento, guardado al salir, carga inicial) y de
      `SettingsView` y `MiCuentaView`. Suite completa en verde.

## Riesgos e impacto

- Solo frontend; no toca backend, datos ni migraciones.
- Más pedidos al guardar que antes (uno por pausa al escribir en vez de uno por botón), acotados por la
  espera de 800 ms y el agrupado.
- La foto de perfil se guarda al elegirla (antes esperaba al botón).

## Preguntas abiertas

-

## Resultado (completar al cerrar)

Implementado como se planeó. Verificación:

- `vitest`: 22 archivos, 380 tests en verde (17 nuevos: 11 del hook, 4 de `SettingsView` y 2 de
  `MiCuentaView`). `tsc` y `eslint` sin errores nuevos.
- Entorno local con `medico.verificado@gmail.com`: al abrir Configuración no hay pedidos; editar el nombre
  hace un solo `PUT /api/medicos/perfil`, el indicador pasa a "Guardado" y el valor sigue después de recargar.
  Un DNI de 3 dígitos muestra "El número de documento debe tener entre 7 y 8 dígitos." y no se envía.
  Revisado en 1440 px y 390 px.
- Desvío: los tests encontraron que "Mis datos" se guardaba una vez al cargar si React agrupaba en un
  mismo render la llegada de los datos y el fin de la carga; el hook toma como punto de partida lo que hay
  al habilitarse.
