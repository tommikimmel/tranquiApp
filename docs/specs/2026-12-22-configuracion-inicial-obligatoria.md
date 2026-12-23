# Configuración inicial obligatoria en Inicio

- **Fecha:** 2026-12-22
- **Estado:** implementada (aprobada con las recomendaciones: 1a, 2 sí, 3a)
- **Pedido:** "el psiquiatra no va a ir a configurar el perfil con un modalsito… la configuración como es necesaria
  tiene que ser forzada y hasta que no se configure, los datos los pida en el inicio".

## Entendimiento del problema

Hoy una cuenta nueva entra a un panel "normal" vacío. Lo único que le avisa que le falta todo es una ventana amarilla
flotante ("Verificación de perfil pendiente") que tapa el título de cada sección y se cierra con una X. Lo que falta
está repartido en 5 pestañas de Configuración, en Agenda y en Honorarios. Mientras no lo complete, el profesional no
aparece en el buscador ni puede recibir turnos. Al mismo tiempo, nada lo obliga a completarlo.

Además, hay dos listas de requisitos distintas:

- **Backend** (`Perfiles#estaVerificado` y `MedicoService#isMedicoVerificado`): es lo que decide si aparece en el
  buscador.
- **Frontend** (`getMissingRequirements`): suma teléfono, email de contacto, REFEPS, sello y domicilio aunque atienda
  solo online.

## Solución propuesta

Mientras la configuración no esté completa, **Inicio deja de ser el resumen y pasa a ser la configuración**:

- es una página completa, no una ventana;
- va paso a paso;
- guarda solo, como Configuración.

La ventana amarilla flotante desaparece.

### Pasos

Cada paso pide solo lo suyo y muestra el avance ("Paso 2 de 5"). Al completar uno se pasa al siguiente. Se puede
volver atrás y salir: lo cargado queda guardado y al volver se retoma donde quedó.

1. **Tus datos**: sexo, fecha de nacimiento, tipo y número de documento, CUIL.
2. **Matrícula y título**: matrícula (tipo, provincia y número), título y especialidad.
3. **Cómo atendés**: online, presencial o ambas. Si es presencial, la dirección del consultorio.
4. **Tu perfil público** (lo que ven los pacientes en el buscador):
   - foto;
   - descripción;
   - tratamientos que atendés;
   - a quiénes atendés;
   - institución de formación;
   - años de experiencia;
   - al menos una experiencia laboral.

   Al costado, una vista previa de la tarjeta del buscador que se arma mientras escribe.
5. **Agenda y cobro**:
   - horarios de atención: al menos una franja, con plantillas ("Lunes a viernes 9 a 13", etc.);
   - al menos una consulta con precio;
   - Mercado Pago, si los cobros por Mercado Pago están habilitados en el sistema.

   Sin esto, aunque esté verificado, nadie le puede reservar.

**Al terminar**, Inicio muestra un estado de espera claro: "Listo. Estamos verificando tu matrícula". Hoy no se
manda un mail al verificar, así que la tarjeta no lo promete. Abajo, el panel normal (vacío). Cuando el administrador lo verifica, Inicio
vuelve a ser el resumen de siempre.

### Qué se considera "completo"

Se usa la lista del backend, que es la que decide si aparece en el buscador, más agenda y una consulta (pasos 3 a
5). Una sola función (`requisitosConfiguracionInicial`) la usan Inicio, el aviso de Configuración y los tests. No se
cambia el backend.

### Diseño

Estética Apple (`/emil:apple-design`, `/design-taste-frontend`):

- una columna centrada de unos 560 px, con una pregunta grande por paso;
- campos de 44 px;
- barra de progreso fina arriba;
- botones "Continuar" y "Atrás" fijos abajo en el celular.

Errores:

- se valida al tocar "Continuar";
- dice exactamente qué falta, en el campo y en un resumen, como en el registro.

Movimiento:

- entre pasos, deslizamiento corto (240 ms) desde el lado hacia donde se avanza;
- con movimiento reducido, solo fundido.

Sin emojis, y con el lenguaje de la app.

### Demo

`/demo/nueva` arranca en el paso 1 para poder probarlo sin cuenta real.

## Criterios de aceptación

- Una cuenta con algún requisito faltante ve la configuración en Inicio, no el resumen ni la ventana flotante.
- Cada paso guarda en el perfil real (mismos endpoints que Configuración) y al recargar se retoma en el primer paso
  incompleto.
- Al completar todo, Inicio muestra el estado "en verificación". Cuando `verificadoAdmin` pasa a true, muestra el
  resumen normal.
- Las cuentas ya completas y verificadas no notan ningún cambio.
- Funciona en 390, 768 y 1440 px, con teclado y con lector de pantalla.
- Tests de la función de requisitos y del flujo de pasos.

## Riesgos e impacto

- Solo frontend, sin cambios en la base ni en el backend.
- La foto se sube con el mismo flujo que Configuración.
- La dirección usa el mismo buscador de direcciones.

## Preguntas abiertas

1. **¿Qué tan forzado?**
   - (a) Solo Inicio se reemplaza; el resto del menú sigue disponible.
   - (b) Se bloquea todo el menú salvo Inicio y Configuración hasta completar.

   Recomiendo (a): Agenda y Honorarios son parte de la configuración, y bloquear secciones vacías no suma.
2. **REFEPS y sello de recetas:** hoy el aviso los pide, pero el backend no los exige y las recetas están en
   "Próximamente".
   - Recomiendo no pedirlos en la configuración inicial y pedirlos recién cuando se habiliten las recetas.
   - Teléfono y email de contacto: iguales, opcionales en este flujo y editables en Configuración.
3. **La espera de verificación del administrador:**
   - (a) Inicio muestra el resumen normal con una tarjeta tranquila de "en verificación".
   - (b) Inicio sigue en una pantalla de espera hasta que lo verifiquen.

   Recomiendo (a).

## Resultado

- `utils/configuracionInicial.ts`: `requisitosConfiguracionInicial` devuelve, por paso, exactamente qué falta.
  Tiene la misma lista que el backend, más horarios, una consulta con precio y Mercado Pago si está habilitado.
  No pide REFEPS, sello, teléfono ni email de contacto, ni la dirección si atiende solo online.
- `components/ConfiguracionInicial.tsx`: los 5 pasos. Cada "Continuar" valida, dice qué falta (resumen y campo),
  guarda con los mismos handlers que Configuración (`actualizarPerfil`), Agenda (`actualizarDisponibilidad`) y
  Honorarios (`tariffs` en el perfil), y avanza. Arranca en el primer paso incompleto. La barra de pasos deja
  volver a cualquiera. En celular, "Continuar" queda fijo abajo con fondo translúcido.
- `App.tsx`: Inicio muestra la configuración mientras falte algo. Con todo completo y sin verificar, muestra el
  resumen con `TarjetaEnVerificacion`. Se eliminó la ventana flotante "Verificación de perfil pendiente", que
  además reaparecía cada 2 minutos al cerrarla.
- Configuración sigue mostrando su propia lista larga (`getMissingRequirements`). Unificarla queda para después.
- Después: con `RECETAS_ELECTRONICAS_ACTIVAS = false` (en `utils/medicoProfile.ts`), Configuración ya no muestra ni
  pide el sello ni el código REFEPS. La dirección se pide solo a quien atiende presencial, igual que el backend.
  Para activar las recetas alcanza con pasarlo a true; los datos guardados no se tocan.
- Tests: `configuracionInicial.test.ts` (5) y `ConfiguracionInicial.test.tsx` (4).
- Recorrido completo en `/demo/nueva` en 390 y 1440 px. Los horarios elegidos aparecen en Agenda (20 franjas) y
  al terminar se ve el resumen con la tarjeta de verificación. Sin desbordes, sin errores y sin pedidos al
  servidor.

