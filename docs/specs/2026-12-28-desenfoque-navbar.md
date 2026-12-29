# Spec: recuperar el desenfoque del navbar en producción

- **Fecha:** 2026-12-28
- **Tipo:** fix
- **Sprint:** sprint-01
- **Estado:** implementada
- **Rama / PR:** `fix/front-desenfoque-navbar`

## Entendimiento del problema

En la web publicada se lee el contenido que pasa por detrás de `.public-header`: el `backdrop-filter` computado es `none` y
queda solo el fondo blanco al 72 %. Pasa lo mismo en los demás elementos translúcidos.

**Causa, confirmada en producción el 2026-12-28:** Vite 8 comprime el CSS con lightningcss. Si una regla tiene
`backdrop-filter` antes que `-webkit-backdrop-filter` con el mismo valor, deja solo la prefijada, que Chromium ignora. En
desarrollo no pasa porque el CSS no se comprime.

## Solución propuesta

- Sacar `-webkit-backdrop-filter` de las reglas que la tienen después de la estándar, en `landing.css`, `checkout.css`,
  `dashboard.css`, `demo.css`, `index.css` y `privacy.css`. Con solo la estándar, lightningcss emite las dos.
- Test `frontend/src/styles/backdropFilter.test.ts`, que falla si la prefijada vuelve a quedar después de la estándar.

No cambian valores, colores ni los `@supports`. `.dashboard-header` ya tenía el orden correcto y no se toca.

## Criterios de aceptación

- [x] El test falla con el código de antes y pasa con el nuevo.
- [x] En los CSS de `dist/assets` ninguna regla tiene `-webkit-backdrop-filter` sin `backdrop-filter`.
- [x] Tests y build del frontend en verde.
- [ ] Después del deploy, el navbar de la web publicada se ve desenfocado.

## Riesgos e impacto

- Solo frontend, sin datos ni migraciones. Requiere un deploy para verse.
- En desarrollo ya no se escribe la prefijada: un Safari anterior al 18 no muestra el desenfoque en `npm run dev`. El build
  sí la incluye.

## Preguntas abiertas

- Ninguna.

## Resultado (completar al cerrar)

Se hizo lo propuesto. Eran 9 reglas: `.public-header` (dos), `.checkout-header`, `.settings-save-bar`, `.sidebar-backdrop`,
`.config-inicial__pie`, `.banda-demo`, `.tranqui-toast` y `.privacy-page__header`. No había casos en estilos en línea.

Se compararon los builds de antes y de después: las reglas con la prefijada sola pasaron de 9 a 0. En el Chromium de
Playwright, con el CSS compilado sobre elementos sueltos y sin servidor, el `backdrop-filter` computado pasó de `none` al
valor esperado en los 8 selectores. No se recorrieron las pantallas reales de la app.

La entrada del changelog va en la v2.3.1, que reemplaza a la v2.3.0: esa versión no se publica.
