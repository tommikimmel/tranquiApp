# Spec: Apple design en el front, sin cambiar el diseño actual

- **Fecha:** 2026-12-20
- **Tipo:** style
- **Sprint:** a definir
- **Estado:** implementada
- **Rama / PR:** `style/front-apple-design`

## Entendimiento del problema

La identidad visual (colores, Sora/Inter, layout, componentes) está resuelta, pero falta la
"sensación" de las interfaces de Apple (*Designing Fluid Interfaces*, WWDC 2018 y relacionadas):
los botones no responden al presionarlos, los modales aparecen sin materializarse, las barras
fijas son opacas, el tracking tipográfico es fijo y no hay variantes para quien pide menos
movimiento, menos transparencia o más contraste.

## Solución

Una sola capa nueva, `frontend/src/styles/apple.css`, importada en `App.tsx` después de
`dashboard.css`. No cambia colores, tipografías, espaciados, layout ni textos.

1. **Respuesta:** `scale: .97` en el `:active` de botones (`.btn`, `button`, `[role=button]`),
   ítems del menú y accesos rápidos. Se usa la propiedad `scale` para componerse con cualquier
   `transform` existente. Entra en 90 ms y vuelve con el resorte. `touch-action: manipulation`
   saca la demora del doble toque en mobile.
2. **Movimiento con física:** `--ease-spring`, un `linear()` muestreado de un resorte
   críticamente amortiguado (sin rebote). Los tokens `--transition-*` pasan a usarlo.
3. **Materiales:** headers sticky (`.public-header`, `.dashboard-header`, `.checkout-header`,
   `.privacy-page__header`, `.admin-dashboard__header`), la barra "Guardar cambios" y la tab bar
   inferior de mobile pasan a material translúcido (`backdrop-filter: blur(20px) saturate(180%)`).
4. **Modales:** todos los overlays (incluidos los inline alrededor de `.mobile-modal-card`, vía
   `:has()`) comparten el mismo atenuado con desenfoque. Las tarjetas entran materializándose
   (opacidad, escala y blur juntos). El popover de disponibilidad nace desde su disparador.
5. **Tipografía:** tracking negativo y leading ajustado en `h1`–`h3` genéricos, con selectores
   de elemento para que los títulos con clase propia (p. ej. `.hero__title`) conserven el suyo.
   `text-wrap: balance/pretty`.
6. **Foco visible** verde en botones y links.
7. **Accesibilidad:** `prefers-reduced-motion` (sin escala, fundidos cortos, feedback por
   opacidad), `prefers-reduced-transparency` (superficies sólidas) y `prefers-contrast: more`.

Fuera de alcance: gestos de arrastre con resortes en JS (no hay drawers arrastrables; no se
suma `motion` como dependencia).

## Criterios de aceptación

- [x] En reposo la app se ve igual: mismos colores, fuentes, tamaños y layout.
- [x] Presionar un botón da respuesta inmediata (medido: `scale` ≈ 0,97 durante el `:active`).
- [x] Headers sticky y tab bar de mobile translúcidos.
- [x] Los modales se materializan y el fondo se atenúa.
- [x] Con reduced motion no hay escala ni desplazamientos, solo fundidos.
- [x] Tests (`apple.test.ts` + suite), typecheck y build en verde.
- [x] Dos pasadas completas en el navegador (landing, login, paciente, profesional, admin;
  escritorio y mobile; con y sin reduced motion).

## Lo que encontraron las pasadas

- **Pasada 1:** la escala al presionar seguía activa con reduced motion (especificidad); el
  header del admin y la tab bar de mobile seguían opacos (estilos inline / `!important`); los
  overlays inline tenían otro atenuado; `:root h1` pisaba el tracking del hero. Todo corregido.
- **Pasada 2:** sin hallazgos nuevos.
- **Preexistente, sin tocar:** en la landing el header no es sticky y queda por encima del
  overlay del modal de crisis (pasa igual sin esta capa).
