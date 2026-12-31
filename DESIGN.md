# DESIGN.md — sistema visual de Tranqui (rediseño B, estética Apple)

Tokens en `frontend/src/styles/index.css`. Spec: `docs/specs/2026-12-22-rediseno-apple.md`.

## Principios

- **Calma por restricción.** Mucho aire, pocos bordes y un solo acento. Lo que no informa algo
  queda en gris.
- **Color con significado.** El verde (`--color-primary`, verde 600) es para acciones y marca. Los
  tonos `--tono-*` marcan lo que hay que mirar: turno en azul, pendiente en ámbar, evento en
  violeta, urgente en rojo. El rojo también es para las líneas de crisis.
- **Nombre de marca.** La palabra "tranqui" junto al logo usa `--color-marca` (verde 500,
  `#2FA84F`) en Sora Bold, más claro que el verde de los botones. Solo para el nombre, nunca para texto chico.
- **Superficies.** Blanco para la tarea principal y gris `#F5F5F7` (`--neutral-50`) para comparar o
  hacer de fondo. Tarjetas blancas sin borde, con radios de 16 a 20 px y `--shadow-sm`.
- **Material.** Lo translúcido (`backdrop-filter`, con respaldo sólido) queda solo para el header y
  las hojas modales.

## Tipografía

- **Fuente:** pila del sistema (`--font-system`). La única fuente externa es Sora 700, solo para
  el nombre "tranqui" junto al logo (`--font-marca`, tracking −0,03 em).
- **Escala:** 12 / 14 / 16 / 20 / 28 / 40 / 56 (`--text-xs` … `--text-display`). El piso es 12 px.
- **Tracking:**
  - negativo en títulos: `--tracking-display` −0,03 em y `--tracking-title` −0,02 em;
  - el cuerpo va en 0.
- **Números:** `font-variant-numeric: tabular-nums` en precios, horas y matrículas.

## Controles

- **Botones:** planos, sin degradés.
  - El lleno (`.btn--primary`) es para la acción principal.
  - El tintado (`.btn--secondary`) es para la secundaria.
  - El fantasma (`.btn--ghost`) es para lo terciario.
  - Al presionar, `scale(.97)`.
- **Filtros excluyentes:** controles segmentados (`.segmentado`), con pista gris y la opción
  elegida en blanco.
- **Opciones de estado (`.asistencia`):** botones de igual ancho, cada uno con el color de su estado: suave sin
  elegir y lleno al elegirlo (las demás pasan a gris). Siempre con ícono y texto.
- **Píldoras (`.pildora`):** etiquetas cortas de estado. Variantes `--verde`, `--azul`
  (turnos), `--violeta` (eventos y presencial), `--ambar` (pendiente, próximamente) y `--rojo`
  (urgente). El texto ámbar usa `--color-warning-texto` para pasar AA.
- **Avisos (`.aviso-panel`):** fondo tintado del mismo set de colores, sin borde lateral.
- **Diálogos y hojas:** `.dialogo` para confirmaciones cortas; `.hoja` para fichas largas, que
  en pantallas de hasta 640 px se abre desde abajo.
- **Utilidades (`u-*`, `styles/utilidades.css`):** clases de una sola propiedad con tokens,
  generadas al sacar estilos en línea fijos. Para componentes nuevos, preferí una clase con nombre.
- **Objetivos táctiles:** 44 px en pantallas táctiles. Foco visible con un anillo verde.

## Movimiento

- **Curvas:** `--ease-out` (0.23, 1, 0.32, 1).
- **Duraciones:**
  - 150 a 220 ms en la UI;
  - hasta 260 ms en las hojas.
- Los menús y popovers crecen desde su disparador.
- Nada se mueve en bucle.
- `prefers-reduced-motion` reduce todo a cambios casi instantáneos.
