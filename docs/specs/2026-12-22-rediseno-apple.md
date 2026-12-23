# Spec: registro por tipo de usuario y rediseño de Tranqui con estética Apple

- **Fecha:** 2026-12-22
- **Tipo:** feature (registro) + style (rediseño)
- **Sprint:** -
- **Estado:** Partes A, A2 y C implementadas; Parte B implementada (B0 a B5), esperando revisión final
- **Rama / PR:** `feat/autoguardado-configuracion` (prueba local, sin commits)

## Entendimiento del problema

### Registro

El alta simple de la Fase 2 (`LoginPage.tsx`) pregunta solo "Busco atenderme" o "Soy profesional". Le falta
preguntar qué tipo de profesional es, y eso tiene consecuencias:

- **Regresión de la Fase 2:** el formulario viejo mandaba `profession` (`psiquiatra`, `psicologo` u `otro`),
  además de `titulo` y `specialty`. El nuevo no los manda. El backend (`AuthController`, identidad L189 y
  monolito L184) completa `profession = "psiquiatra"` cuando falta, así que **hoy un psicólogo que se registra
  queda como psiquiatra**:
  - le toca el plan Clínico (con recetas) en lugar de Consultorio (`AuthController.java:206` del monolito);
  - aparece como psiquiatra en el buscador.
- Además, profesionales y pacientes comparten la misma pantalla con textos genéricos. Al paciente nuevo no le
  habla nadie de lo que le importa (encontrar profesional y reservar). Al profesional tampoco (plan, panel,
  matrícula).

### Diseño

- La estética actual mezcla tipografías de Google Fonts (Sora + Inter), verdes saturados, sombras marcadas y
  muchas tarjetas con borde.
- No hay un sistema que se respete: los componentes tienen unos **1.800 estilos inline** (`style={{…}}`) y **387
  colores hex fijos**. Cambiar solo los tokens de `styles/index.css` no alcanza: cada pantalla hay que migrarla a
  clases que usen los tokens.

## Solución propuesta

### Parte A · Registro separado para pacientes nuevos y para profesionales

La pestaña "Registrarse" arranca con dos caminos grandes y claros:

1. **"Soy paciente"**: "Quiero encontrar un psicólogo o psiquiatra y reservar turno".
2. **"Soy profesional"**: "Quiero atender pacientes con Tranqui".

Después de elegir:

- **Paciente nuevo:**
  - pide nombre, apellido, email, contraseña y términos, como hoy;
  - el texto del costado habla de reservar ("Tu DNI y tu obra social te los pedimos cuando reserves tu primer
    turno").
- **Profesional:**
  - primero elige **"Psicólogo/a"** o **"Psiquiatra"**, solo con el nombre y sin descripción (las funciones
    que las diferenciaban todavía no están todas habilitadas);
  - después, los mismos campos mínimos;
  - el texto del costado cuenta qué sigue: elegir el plan y completar matrícula y perfil desde el panel. Incluye
    el link "Probar panel" a la demo.
- **Volver:** un link "Cambiar" vuelve a la elección inicial sin perder lo escrito.
- **Diseño (ajuste posterior):** la elección es una lista agrupada estilo iOS (filas de igual alto, ícono en
  cuadrado gris, flecha); la profesión es un control segmentado igual a las pestañas; el encabezado del paso dos
  es un título con un botón "Cambiar"; sin asteriscos (todo es obligatorio); transición corta entre pasos que
  entra desde el lado de donde se viene, solo fundido con movimiento reducido.
- **Envío:** `profession` (`psicologo` o `psiquiatra`), `titulo` ("Lic. en Psicología" o "Médico/a
  Psiquiatra") y `specialty` ("Psicología Clínica" o "Psiquiatría"), como mandaba el formulario viejo. El
  backend ya los acepta (`RegisterRequestDto`), así que **no cambia el backend**.
- **Enlaces directos:**
  - `?registro&profesional` (el "Crear mi cuenta" de la demo) abre en el camino profesional;
  - `?registro&paciente` abre en el de paciente;
  - `?registro` solo muestra la elección.
- **Tests:** los dos caminos, el payload con `profession` correcto para psicólogo y psiquiatra, "Cambiar" sin
  perder datos, y los enlaces directos.

**Resultado de la Parte A (hecha):**

- Solo "Psicólogo/a" y "Psiquiatra", como pidió el dueño del producto. La opción "Otro" no va.
- **Elección inicial:** la pestaña "Registrarse" arranca con "Soy paciente" y "Soy profesional".
- **Arriba de los campos:** "Cuenta de paciente" o "Cuenta de profesional", con el link "Cambiar", que vuelve sin
  perder lo escrito.
- **Profesionales:** se exige elegir "¿Qué sos?" antes de crear la cuenta. Se mandan `profession`, `titulo` y
  `specialty`.
- **Pantalla de planes tras el alta:** ahora muestra el plan de su profesión (`requiresPrescriber`). Si el
  catálogo no tiene uno que coincida, muestra todos. En el entorno local solo está activo el plan Clínico, así
  que ahí se ve ese.
- **Verificado:**
  - 24 tests del login y 3 nuevos de la pantalla de planes; la suite completa (423) en verde;
  - un alta real de psicólogo en local quedó con `profession = psicologo` en la base de identidad;
  - capturas a 390 y 1440 px.

### Parte A2 · Logo sin fondo negro (hecho)

`public/logoTranquiApp.webp` es el árbol sobre un cuadrado negro sólido (sin transparencia). Se usaba en:

- el encabezado del login (`LoginPage.tsx:402`);
- la pantalla de planes (`ChoosePlanView.tsx:104`);
- la vista previa al compartir el link (`og:image` en `index.html`).

Cambios:

- El login y la pantalla de planes pasan a `tranqui-icon.png`, el mismo árbol con fondo transparente, que ya usan
  la landing, el panel y los demás.
- Para compartir se generó `public/og-tranqui.png` (1200 × 630, el árbol sobre fondo blanco) y se agregaron
  `og:image:width` y `og:image:height`.
- El favicon ya era transparente. `logoTranquiApp.webp` queda sin uso en el código. No se borra, por si algún
  mail o link externo lo pide.

### Parte B · Rediseño con estética Apple

Antes de diseñar se cargan y se siguen `/impeccable`, `/taste-skill:design-taste-frontend`, `/emil:apple-design`
y `/emil:emil-design-eng`.

**B0. Sistema** (`PRODUCT.md`, `DESIGN.md` y los tokens en `styles/index.css`):

- **Tipografía:** pila del sistema (`-apple-system`, `BlinkMacSystemFont`, "SF Pro", "Segoe UI", Roboto,
  sans-serif), con escala clara (12 / 14 / 16 / 20 / 28 / 40 / 56) y tracking negativo en títulos. Se sacan Sora
  e Inter de Google Fonts: carga más rápido y no hay salto de fuente.
- **Color:**
  - fondo blanco y gris muy claro (#F5F5F7);
  - texto casi negro (#1D1D1F) y gris (#6E6E73);
  - un solo color de acento para las acciones;
  - el estado (error, aviso, éxito) solo donde informa algo.
- **Superficies:**
  - menos bordes y más aire;
  - radios de 12 a 20 px;
  - sombras suaves y casi invisibles;
  - material translúcido (`backdrop-filter`) solo en el header y en las hojas modales, con un fondo sólido de
    respaldo.
- **Movimiento:**
  - transiciones cortas (150 a 250 ms) con curvas tipo resorte, que se pueden interrumpir;
  - nada que anime al tipear;
  - `prefers-reduced-motion` las apaga.
- **Accesibilidad:** contraste AA, foco visible, objetivos táctiles de 44 px, teclado. Textos en español
  rioplatense y sin emojis, como hoy.

**B1 a B5. Una superficie por vez**, en este orden, cada una con capturas antes y después en 390, 768 y 1440 px
y con tu OK antes de pasar a la siguiente:

1. Landing y buscador.
2. Login, registro (con la Parte A ya hecha) y la banda de la demo.
3. Checkout y "Tus datos".
4. Panel del profesional y configuración. Por la demo, se puede revisar sin una cuenta real.
5. Panel del paciente (Mi cuenta, Mis turnos) y panel del admin.

En cada superficie, los `style={{…}}` y los hex fijos de esos componentes pasan a clases que usan los tokens. No
cambian la funcionalidad ni los textos (salvo los del registro de la Parte A).

### Parte C · Panel del profesional: día de la agenda, movimiento homogéneo e íconos del menú

**C1. Tocar un día del calendario de Inicio abre el día.**

- Hoy, en la vista mensual de `DashboardHome.tsx`, tocar un día no hace nada: no hay `onClick` por día.
- Al tocarlo se abre una hoja modal con lo de ese día:
  - los turnos ordenados por hora, con paciente, modalidad, estado y asistencia;
  - los pedidos de receta o certificado;
  - los eventos personales de Google Calendar.
- Cada turno abre su ficha (`TurnoDetailModal`). El día vacío dice "No tenés nada este día".
- En celular sale como hoja desde abajo (se cierra arrastrando o con el botón) y en compu como diálogo centrado.
- Cierra con Esc y al tocar afuera, y el foco vuelve al día tocado.
- Se navega al día anterior o siguiente sin cerrar.
- Funciona igual en la demo.

**C2. `/emil:apple-design` en todo el panel y fuera las "bolitas titilantes".**

Hoy hay puntos que laten sin parar:

- `pulseDot` en "Mercado Pago conectado" (`dashboard.css:1078`);
- `badgePulse` en el aviso de chats sin leer del menú (`dashboard.css:3617`);
- `estado-guardado-pulso` en el "Guardando…" del autoguardado, que agregué en la Fase 1 (`dashboard.css:2340`);
- en la landing, `pulse-red` y `chatFabPulse`.

Cambios:

- Ningún indicador late en bucle. El estado se muestra quieto: un punto o un ícono fijo.
- "Guardando…" usa un indicador discreto que no titila.
- Los avisos nuevos entran con una sola transición corta.
- Se unifica el movimiento de todo el panel: los mismos tokens de duración y curva (150 a 250 ms, curva tipo
  resorte), modales y hojas que se pueden interrumpir, y nada que anime al tipear.
- `prefers-reduced-motion` apaga todo.
- Se unifican también los estados de botones, tarjetas y foco, para que el panel se sienta una sola app.

**C3. Íconos nuevos para el menú lateral** (`Icon.tsx`, usados en `Sidebar.tsx`).

- Inicio, Agenda, Pacientes, Historia clínica, Recetas, Honorarios y Configuración se redibujan como una familia
  coherente, al estilo de las apps conocidas por su buen diseño (Apple Salud y Calendario, Linear, Things):
  - grilla de 24 px y trazo de 1,5 px;
  - puntas y uniones redondeadas;
  - formas simples con el mismo peso visual;
  - el ítem activo pasa a la versión rellena del ícono, como en la barra de pestañas de iOS.
- Se dibujan propios, inspirados en ese estilo. No se copian SF Symbols: su licencia no permite usarlos fuera de
  las plataformas de Apple.
- Lucide (licencia ISC) y Phosphor (licencia MIT) sirven de referencia de proporciones.
- Se mantienen el `aria-hidden` y la etiqueta de texto de cada ítem, y la barra inferior de celular usa los
  mismos íconos.

## Criterios de aceptación

- [ ] **Parte A:** un psicólogo que se registra queda con `profession=psicologo` y le corresponde el plan
      Consultorio. Un psiquiatra queda con `profession=psiquiatra`.
- [ ] **Parte A:** paciente y profesional ven cada uno su camino con textos propios, y "Cambiar" vuelve sin
      perder lo escrito.
- [ ] **Parte A:** "Crear mi cuenta" desde la demo abre directo en el camino profesional.
- [ ] Existen `PRODUCT.md` y `DESIGN.md`, y los tokens nuevos están en `styles/index.css`.
- [ ] Cada superficie rediseñada no tiene colores hex fijos ni estilos inline de diseño. Los inline que dependen
      de datos, como un ancho calculado, pueden quedar.
- [ ] Contraste AA y foco visible en todo lo rediseñado. Con `prefers-reduced-motion` no hay animaciones.
- [ ] **C1:** tocar un día del calendario de Inicio abre el modal del día con turnos, documentos y eventos.
      Funciona con teclado (Enter, Esc y foco que vuelve) y en celular como hoja. Tiene tests.
- [ ] **C2:** ningún elemento del panel tiene una animación infinita (`infinite`) salvo los spinners de carga.
      Duraciones y curvas salen de tokens.
- [ ] **C3:** los íconos del menú son una familia coherente (24 px, trazo 1,5), con variante rellena para el
      ítem activo.
- [ ] La suite de tests sigue en verde y el lint no empeora.
- [ ] Capturas antes y después en 390, 768 y 1440 px por superficie.

## Riesgos e impacto

- Solo frontend: no toca producción, datos ni backend.
- El rediseño toca muchos archivos (sobre todo `LandingPage.tsx`, `App.tsx` y `SettingsView.tsx`) y puede chocar
  con otros trabajos en paralelo sobre las mismas pantallas, como la sesión "Flujo de registro en Tranquisalud".
  Por eso va de a una superficie.
- Cambiar la tipografía cambia el ancho de los textos y puede romper diseños ajustados. Se revisa en las capturas
  de cada superficie.

## Preguntas abiertas

1. ~~Color de acento~~ Respondida: no todo verde. El verde queda para la marca y las acciones principales; los
   turnos, pendientes, eventos y avisos importantes usan colores propios (tokens `--tono-*` en `index.css`).
2. En el registro de profesional, ¿solo "Psicólogo/a" y "Psiquiatra", o mantenemos la tercera opción "Otro
   profesional de salud mental" que tenía el formulario viejo?
3. ¿Hacemos la Parte A primero, que corrige la regresión de la Fase 2, y después el rediseño, o todo junto en la
   superficie 2?

## Resultado (completar al cerrar)

- **Parte C (hecha):**
  - C1: cada día del calendario mensual de Inicio es un botón que abre `DiaAgendaModal`. Muestra los turnos
    ordenados por hora con modalidad y estado, los eventos de Google Calendar, y los botones "Nuevo turno" y "Ver
    el día completo". Tocar un turno abre su ficha. Se cierra con Escape, con la X o tocando afuera. En el
    celular es una hoja que sube desde abajo. Tests en `DiaAgendaModal.test.tsx`.
  - C2: se sacaron las animaciones infinitas decorativas (`pulseDot`, `badgePulse`, `estado-guardado-pulso`,
    `pulse-red`, `chatFabPulse`). Quedan los spinners y el shimmer de carga, que indican una espera real.
  - C3: íconos propios del menú en `NavIcons.tsx` (grilla de 24, trazo 1,75); el activo suma un relleno suave.
    El ítem activo usa fondo gris y el verde solo en el ícono.
  - Paleta: tokens `--tono-turno` (azul), `--tono-pendiente` (ámbar), `--tono-evento` (violeta),
    `--tono-completado` (gris) y `--tono-urgente` (rojo). Ya los usan el calendario y el modal del día.
- **Tamaños accesibles (toda la app):** criterio tomado de las guías de Apple (HIG: área táctil de 44 pt; el
  estilo de texto más chico es 11 pt), de Material Design (48 dp, texto de 12 sp o más) y de WCAG 2.2 (2.5.8 AA:
  24 px como mínimo; 2.5.5 AAA: 44 px; 1.4.12: interlineado de 1,5; 1.4.4: respetar el tamaño de letra elegido).
  - Texto: nada por debajo de 12 px. Se subieron 178 tamaños de 8 a 11,5 px en CSS y estilos en línea.
  - Botones y campos: 40 px con mouse (botón chico 36 px), 44 px en pantallas táctiles; campos 44 px.
  - `html` pasa de 16 px fijos a 100 % para respetar el tamaño de letra del navegador.
  - Con la letra más grande, dos tarjetas ensanchaban la página en el celular (Documentos solicitados en Inicio y
    la grilla semanal de Agenda). Ahora la fila baja de línea y la grilla scrollea dentro de su tarjeta.
    Verificado en 390 px y 1440 px: sin desborde y sin texto menor a 12 px en landing, Inicio, Agenda,
    Pacientes, Honorarios y Configuración.
- **Documentos solicitados:** cada documento tiene un botón "Mensaje" que abre Pacientes con el chat de ese
  paciente ya elegido (`navigate('/panel/patients', { state: { chatConPacienteId } })`).
- **Errores del registro:** se valida todo junto. Arriba aparece un resumen con cada campo y lo que le falta
  (con enlace al campo), y abajo de cada campo el mismo mensaje en rojo con `aria-invalid`. El foco va al
  primer campo con error. A la contraseña se le dice todo lo que le falta, no solo la primera regla.
  "Crear cuenta" ya no queda deshabilitado sin explicación.
- **Registro:** vuelven los asteriscos rojos en los campos obligatorios, incluidos la profesión y los términos.
