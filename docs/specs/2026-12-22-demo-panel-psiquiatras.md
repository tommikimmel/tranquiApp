# Spec: botón "Demo" para conocer el panel de psiquiatras

- **Fecha:** 2026-12-22
- **Tipo:** feature
- **Sprint:** -
- **Estado:** implementada
- **Rama / PR:** `feat/autoguardado-configuracion` (prueba local, sin commits)

## Entendimiento del problema

Un psiquiatra que todavía no se registró no puede ver el panel por dentro. Para verlo tiene que crear la
cuenta, verificar el email y pagar el plan (el paywall está en `App.tsx:186-247`, en el gateway
`PortonesGlobalFilter.java:114-119` y en `SubscriptionAccessFilter.java:76-105`). Muchos no llegan a ver lo
que compran.

Cómo está hoy el código que afecta al diseño:

- **No hay ninguna marca de cuenta demo.** Ni el `Usuario` de identidad ni el del monolito tienen `esDemo`.
- **Los datos del panel están repartidos en 7 servicios:** identidad, profesionales, turnos, pagos, chat,
  calendario y notificaciones, más la historia clínica en el monolito. Crear un psiquiatra de verdad por
  visitante significa copiar datos en todos ellos y borrarlos después en todos.
- **Cualquiera puede reservar con cualquier médico por id.** `Reservas.reservar` no valida si el médico está
  verificado, así que un psiquiatra demo real en la base podría recibir turnos.
- **Hay muchas salidas al mundo real:** mails (Resend, unos 30 tipos), Mercado Pago (vincular, cobrar,
  suscripción), Google Calendar y Meet, recetas en QBI2, facturas en ARCA, y cambiar contraseña o eliminar la
  cuenta. Cada una necesitaría su propio bloqueo.
- `LocalDemoSeeder` solo corre en local, escribe solo en el monolito y se saltea con `identidad.externo=true`.
  No sirve tal cual para producción.

## Solución propuesta

### Recomendada: demo en el navegador, sin tocar el servidor

El botón "Demo" abre el panel real de psiquiatra, con los mismos componentes. La diferencia: todos los pedidos
a la API los responde el propio navegador con datos ficticios, en vez de ir al servidor.

- **Interceptor de la API.** `apiFetch` (`frontend/src/api/api.ts:62`) es el único punto por donde salen los
  ~100 pedidos. En modo demo, en lugar de `fetch`, llama a `demoApi(método, ruta, cuerpo)`
  (`frontend/src/demo/`). Ese módulo responde con datos ficticios y guarda en memoria lo que el visitante
  cambia. También se cubren los 4 `fetch` directos que hay en componentes. El chat en vivo (WebSocket) no se
  conecta en la demo.
- **Datos ficticios realistas** (`frontend/src/demo/datos.ts`), con fechas relativas a hoy:
  - la psiquiatra "Dra. Laura Demo", con el perfil completo y la suscripción activa;
  - unos 12 pacientes inventados;
  - turnos pasados, de hoy y futuros, presenciales y online;
  - pagos y estadísticas del mes;
  - conversaciones de chat;
  - historia clínica, recetas y certificados.
  - Nada sale de la base real.
- **Aislamiento total y gratis.** Cada visitante tiene su copia en memoria. Al recargar o salir se borra, y una
  demo no puede ver la de otra porque no existe en ningún servidor. No hay nada que limpiar, ni un endpoint del
  que abusar, ni un límite de pedidos que configurar.
- **Ninguna acción sale de Tranqui, por construcción.** Ningún pedido llega al servidor. Las acciones que en la
  vida real salen afuera muestran el flujo completo y terminan con un aviso claro, por ejemplo "En la demo no se
  envía la receta". Son:
  - enviar receta o certificado (QBI2);
  - vincular Mercado Pago y Google Calendar;
  - facturar (ARCA);
  - mandar mails y cobrar;
  - cambiar la contraseña y eliminar la cuenta.
- **No aparece en el buscador ni recibe turnos**, porque la cuenta demo no existe en la base.
- **No se hacen cambios en el backend, el gateway ni la base, ni hay migraciones ni deploy coordinado.** Es solo
  frontend.

**Entrada y salida:**

- Botón "Demo" en el header de la landing (al lado de "Crear cuenta" e "Iniciar sesión") y en el login,
  debajo del formulario. Lleva a `/demo`, que activa el modo y abre `/panel`.
- Banda fija arriba del panel: "Estás viendo una demo con datos ficticios", con los botones "Crear mi cuenta"
  (va a `/login?registro` con "Soy profesional" ya elegido) y "Salir de la demo" (vuelve a la landing y borra
  el estado).
- El modo demo vive en memoria (y en `sessionStorage`, para que sobreviva a un F5). Si alguien ya tiene una
  sesión real abierta, la demo no la toca: no se mezclan cookies ni usuarios.

**Contra de esta opción:** si mañana cambia la forma de un endpoint del panel, hay que actualizar los datos
ficticios. Lo cubre un test que recorre todas las secciones del panel en modo demo y falla si alguna pide una
ruta que la demo no conoce.

### Alternativa descartada (salvo que la prefieras): psiquiatra efímero real en el servidor

Hacerlo con un `POST /api/auth/demo` que cree un usuario con `esDemo` y una sesión corta, copie una plantilla
de datos en los 7 servicios y lo borre a las 24 h. Requiere:

- migraciones en identidad, monolito, profesionales, turnos y pagos;
- bloqueos de `esDemo` en cada salida (mails, MP, Google, QBI2, ARCA, cuenta) y en reservas, buscador y paywall;
- un límite de pedidos nuevo en el gateway y un trabajo de limpieza que borre en todos los servicios.

Es varias veces más trabajo y deja muchos lugares donde un descuido manda un mail o un cobro de verdad desde la
demo. La única ventaja real es que muestra el comportamiento exacto del servidor.

### Mínimo aceptable del prompt: cuenta demo compartida

Descartada: los visitantes verían lo que escriben los otros. Tiene los mismos riesgos de salidas al mundo real
que la anterior.

## Criterios de aceptación

- [ ] El botón "Demo" está en la landing (sin sesión) y en el login. Con un clic se entra al panel de
      psiquiatra sin registrarse ni escribir contraseña.
- [ ] El panel muestra datos ficticios en todas sus secciones:
  - [ ] inicio y estadísticas;
  - [ ] agenda y turnos;
  - [ ] pacientes e historia clínica;
  - [ ] recetas y certificados;
  - [ ] chat;
  - [ ] pagos;
  - [ ] configuración.
- [ ] La banda "Estás viendo una demo con datos ficticios" está siempre visible, con "Crear mi cuenta" y "Salir
      de la demo".
- [ ] En modo demo, ningún pedido sale al servidor. Un test lo verifica: `fetch` no se llama nunca.
- [ ] Enviar receta, vincular Mercado Pago o Google, facturar, cambiar la contraseña y eliminar la cuenta
      muestran "En la demo no se envía…" y no hacen nada.
- [ ] Lo que se edita en la demo se ve mientras dura la visita y desaparece al salir.
- [ ] Salir de la demo no afecta a una sesión real abierta en el mismo navegador.
- [ ] Un test recorre todas las secciones en modo demo y falla si alguna pide una ruta sin respuesta ficticia.
- [ ] Probado en la app local a 1440 y 390 px.

## Riesgos e impacto

- Solo frontend: no toca producción, datos ni migraciones.
- **Riesgo principal:** que el modo demo quede activo por error para un usuario real. Se mitiga así:
  - solo se activa entrando por `/demo`;
  - la banda está siempre visible;
  - "Salir" limpia todo;
  - iniciar sesión de verdad apaga la demo.
- Los datos ficticios pueden quedar desactualizados respecto de la API (ver el test de cobertura de rutas).

## Preguntas abiertas

Resueltas con el dueño del producto:

1. Demo en el navegador.
2. La psiquiatra demo se llama "Dra. Laura Demo".
3. El botón dice "Probar panel".

## Resultado

Qué se hizo:

- `frontend/src/demo/`:
  - `modoDemo.ts`: entrar, salir y avisos. Al entrar aparta la sesión real guardada y al salir la devuelve.
  - `datos.ts`: datos ficticios con fechas relativas a hoy.
  - `demoApi.ts`: responde unas 60 rutas y guarda en memoria lo que se edita.
  - `BandaDemo.tsx`: la banda fija arriba del panel.
  - `EntrarDemo.tsx`: la ruta `/demo`.
- **Interceptor:** `apiFetch` desvía a la demo con una importación diferida, así los datos (unos 7 KB) solo se
  descargan al entrar a la demo.
- **Sin conexiones en vivo:** los WebSocket del panel y del chat no se conectan. En el chat, los mensajes que se
  mandan quedan en memoria.
- **Botón "Probar panel"** en el header de la landing (sin sesión) y en el login, debajo del formulario.
- **"Crear mi cuenta"** desde la demo abre el alta con "Soy profesional" ya elegido (`/login?registro&profesional`).
- **Avisos:** las acciones que salen de Tranqui se cortan y lo dicen en la banda (receta, documento, Mercado Pago,
  Google, plan, contraseña, eliminar la cuenta, soporte). Cancelar o reprogramar un turno funciona en memoria y
  avisa que en la cuenta real el paciente recibe el aviso.

Desvíos respecto del plan:

- `/demo` quedó fuera del guardia de rutas: con una sesión real abierta, el guardia mandaba al panel real antes
  de entrar a la demo.
- La banda corre el header y el menú lateral, que son sticky, según su alto real, porque en celular cambia.
- En celular, el header de la landing deja "Iniciar sesión" solo con el ícono, para que entren los tres botones.

Cómo se verificó:

- `demo/demoApi.test.ts`, 18 tests:
  - cubre todas las rutas que usa el panel;
  - comprueba que `fetch` nunca se llama;
  - prueba las 10 acciones bloqueadas, con su aviso;
  - comprueba que lo editado dura solo la visita;
  - comprueba que la demo no aparece en el buscador;
  - prueba entrar y salir sin pisar la sesión real.
- Suite completa: 414 tests en verde. tsc y build de producción sin errores.
- App local:
  - se recorrieron las 9 secciones con 0 pedidos al servidor;
  - funcionan el chat, la receta bloqueada con su aviso y "Crear mi cuenta";
  - una sesión real abierta sigue intacta después de entrar y salir de la demo;
  - se probó en 1440, 390 y 360 px.
- Historia Clínica y Recetas muestran "Próximamente" en la demo porque así están hoy en la app real.

## Agregado posterior: escenario "cuenta recién habilitada"

- `/demo/nueva` abre la demo como queda la cuenta apenas se paga el plan. Tiene solo los datos del registro;
  no hay pacientes, turnos, mensajes, notificaciones, horarios ni servicios. Mercado Pago y Google están sin
  conectar, la matrícula está sin verificar y las métricas en cero.
- La banda tiene un botón para pasar de un escenario al otro ("Ver cuenta recién creada" / "Ver con pacientes").
- `sessionStorage['tranqui_demo']` vale `'1'` (completa) o `'nueva'`. Test en `demoApi.test.ts`.


## Agregado posterior: solo en desarrollo (2026-12-23)

Por pedido del dueño del producto, la demo no sale en producción: `DEMO_ACTIVA` (`frontend/src/constants/features.ts`)
vale `import.meta.env.DEV` y controla los botones "Probar panel", las rutas `/demo` y el interceptor de la API.
