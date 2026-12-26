# Spec: perfil del profesional más simple

- **Fecha:** 2026-12-26
- **Tipo:** feature
- **Sprint:** sprint-01
- **Estado:** implementada (sin PR)
- **Rama / PR:** `feature/front-perfil-profesional-simple`

## Entendimiento del problema

Pedido del usuario: poder armar y modificar el perfil del profesional de manera más sencilla, sin perder datos.

En `frontend/src/components/SettingsView.tsx`:

- Configuración tenía 8 secciones y el perfil estaba repartido en 4 (Perfil profesional, Perfil público, Contacto,
  Presencia y Experiencia).
- "Perfil profesional" tenía 21 campos y mezclaba lo que se carga una vez (documento, CUIL, matrícula) con lo que se cambia.
- El menú decía "Incompleto" sin decir qué dato faltaba.
- Una especialidad guardada que no estaba en `ESPECIALIDADES_GRUPOS` se veía vacía aunque el dato existía.

## Solución propuesta

1. Cuatro secciones: **Mi perfil**, **Cobros y calendario** (antes Integraciones), **Suscripción** y **Avisos y
   privacidad** (antes Notificaciones, y Privacidad y Datos).
2. **Mi perfil** es una página con filas que se despliegan (el patrón ya aprobado en Mi Cuenta). Cerrada, cada fila resume
   lo cargado:

   | Fila | Incluye |
   |---|---|
   | Foto y presentación | foto, descripción |
   | Qué atendés | especialidad, tratamientos, pacientes que atendés |
   | Cómo atendés | online/presencial, domicilio, mapa, torre, piso, depto, barrio |
   | Formación y experiencia | título, institución, años, experiencias laborales, publicaciones |
   | Contacto y redes | mail y teléfono de contacto, Instagram, LinkedIn, sitio web |
   | Datos personales y matrícula | nombre, apellido, sexo, nacimiento, documento, CUIL, matrícula (y REFEPS y sello cuando se activen las recetas) |

3. Arriba, **qué falta**, dato por dato. Tocar uno abre su fila y enfoca el campo.
4. **Especialidad** con un solo buscador, que siempre muestra la guardada.
5. **Vista previa** de cómo lo ven los pacientes, compartida con la configuración inicial.

No cambian el backend, la base, la API, el autoguardado, las validaciones ni lo que se envía al guardar. Fuera de alcance:
el flujo de la configuración inicial, Agenda, Honorarios y Mi Cuenta (solo se extraen piezas, sin cambiar cómo se ven).

Alternativa descartada: `<datalist>` nativo para la especialidad. No encuentra "psiquiatria" sin tilde y, con un valor
cargado, solo ofrece ese.

## Criterios de aceptación

- [x] Lo que se envía al guardar es igual que antes (`SettingsView.contrato.test.tsx`, escrito contra el código anterior).
- [x] Todos los campos siguen estando y se pueden editar.
- [x] Una especialidad fuera de la lista se ve y no se borra.
- [x] Recorrer todo sin editar no guarda nada.
- [x] Tocar un faltante abre su fila y enfoca el campo.
- [x] Se ve bien a 1366x768 y 390x844, sin desbordes horizontales, con teclado y con `prefers-reduced-motion`.
- [x] Suite completa, tipos, lint incremental y cobertura de cambios de al menos 90 %.

## Riesgos e impacto

Solo frontend, sin migraciones ni deploy coordinado. El riesgo principal era perder datos al mover los campos: lo cubre el
test de contrato.

## Preguntas abiertas

- Los mensajes de recetas del backend (`RecetaService`) siguen diciendo "Configuración > Perfil profesional". Las recetas
  están deshabilitadas; hay que cambiarlos cuando se toque el backend.
- El video V-R02 del centro de ayuda muestra la Configuración anterior: conviene revisarlo (ver `docs/centro-de-ayuda.md`).

## Resultado (completar al cerrar)

- `Desplegable` y `VistaPreviaPerfil` salieron de Mi Cuenta y de la configuración inicial; `BuscadorEspecialidad` es nuevo.
- Un error se ve también con la fila cerrada ("Para revisar: ..."). Cerrar la fila de la foto o cambiar de sección apaga la
  cámara. El mapa se vuelve a medir cuando su fila se abre.
- La especialidad ofrece las mismas opciones que la configuración inicial según la profesión (`opcionesEspecialidad`). Antes,
  un psicólogo no encontraba las suyas en Configuración.
- La foto ahora también se puede subir con el teclado.
- Verificado con Vitest y recorriendo la demo (`/demo` y `/demo/nueva`) con Playwright en los dos tamaños.
