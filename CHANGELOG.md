# Changelog

Todos los cambios relevantes de Tranqui App. Formato basado en
[Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y versiones
[SemVer](https://semver.org/lang/es/) (ver `docs/flujo/git.md`).

## [Sin publicar]

### Agregado

- **Turnos sin marcar:** Inicio muestra los turnos de los últimos 30 días que terminaron sin la asistencia marcada. El servidor solo la
  acepta en turnos de agenda confirmados, y "Terminado" desde la hora de inicio.
- **Historia de los turnos:** cada cambio de estado, asistencia u horario queda registrado con quién lo hizo y por qué, y también quién
  reservó y cuándo salió el recordatorio.
- **Medio de pago:** cada pago guarda con qué se pagó, el neto que recibió el profesional y cuándo se aprobó. Los anteriores se
  completan con `PAGOS_COMPLETAR_MEDIO`, apagado por defecto.
- **Política de Privacidad:** la sección 3 detalla los datos de turnos y pagos que se guardan. Quien tiene la sesión iniciada ve un aviso.
- **Embudo web (apagado):** con permiso, mide el recorrido desde la visita hasta el pago, sin terceros, IP ni navegador, y lo borra a los
  13 meses. Hay dos permisos opcionales: medir la navegación y usar turnos y pagos para estadísticas. Se cambian en la Política de
  Privacidad, Mi Cuenta y Configuración. Para prenderlo, ver `docs/entornos/produccion.md`.

### Corregido

- **Configuración:** al cambiar de sección apenas se abría, a veces volvía sola a "Mi perfil".

## [v2.4.4] - 2026-12-31

### Agregado

- **Asistencia:** el profesional marca si el paciente llegó, faltó o terminó la sesión desde la ficha del turno. Los ausentes suman
  en las inasistencias y se ven así en el detalle del día. Al reprogramar un turno, la asistencia vuelve a "Sin marcar".

## [v2.4.3] - 2026-12-31

### Corregido

- **Pagos:** un pago menor al precio de un turno o de un documento ya no lo confirma. Se devuelve, el paciente recibe un mail con
  el motivo y puede volver a pagar el total. Si se pagó en partes con dos medios de pago, se devuelven las dos.
- **Fechas:** después de las 21 h, "Hoy" y "Mañana" del buscador, los cobros manuales y el máximo de la fecha de nacimiento usan
  el día correcto.

## [v2.4.2] - 2026-12-31

### Cambiado

- **Chat:** solo hablan un profesional con un paciente o con un visitador, con sesión iniciada. Cada mensaje tiene hasta 2000
  caracteres y, si no se puede enviar, se ve el motivo sin perder el texto.
- **Soporte y notificaciones:** el profesional puede usarlos sin una suscripción activa.
- **Buscador:** muestra solo los datos que el paciente necesita para elegir y contactar al profesional.
- **Administración:** el único administrador no puede quitarse el rol ni eliminar su cuenta, las cuentas eliminadas ya no aparecen
  en los listados y solo se verifica a profesionales. Los precios de los planes tienen que ser mayores a cero.
- **Gateway:** cada ruta de la API tiene su servicio; una que no existe da 404.

### Corregido

- **Documentos:** se cobran según la tarifa del profesional, y suman a los ingresos sin contar como sesiones ni como pacientes.
- **Suscripciones:** el ingreso mensual reparte el plan anual en 12 meses, y al cancelar solo se menciona el acceso si queda un
  período pago.
- **Pacientes:** la ficha y la búsqueda usan el documento cargado, y la edad cambia el día del cumpleaños.
- **Turnos:** se ve la duración que configuró el profesional, y no se puede marcar ausente antes de la hora.
- **Recetas:** funciona la búsqueda de diagnósticos y medicamentos.
- **Cuentas:** se valida el nombre, los mails muestran los datos como texto y varias altas a la vez con el mismo mail dan una sola
  cuenta sin error.
- **Estado de la plataforma:** un servicio caído se cuenta y se ve como caído.

## [v2.4.1] - 2026-12-31

### Cambiado

- **Cuentas, suscripciones e historia clínica** pasan a atenderlas los servicios nuevos (fases 7, 8 y 9). Hay que volver a
  ingresar una vez.

### Corregido

- **Vuelta atrás de las fases:** ya no falla con tablas vacías ni si alguien cambió de plan, y devuelve los checkouts.
- **Guía de los cortes 7 a 9:** fija la versión de las imágenes y suma la copia previa.

## [v2.4.0] - 2026-12-31

### Agregado

- **Avisos en vivo:** el paciente se entera de una reprogramación y el profesional, de que se verificó su cuenta o de que se
  registró su propia cancelación.

### Cambiado

- **Suscripciones:** un débito pausado conserva el acceso hasta el fin del período pago; renovar suma al período vigente; un cambio
  de plan rige cuando se acredita su pago; y rechazar una matrícula corta los cobros. El mail de pago fallido dice hasta cuándo hay
  acceso.
- **Profesional nuevo:** arranca con los servicios sugeridos ocultos y sin horarios cargados.
- **Eliminar la cuenta:** antes hay que cancelar los turnos futuros vigentes.
- **Sobreturnos:** pueden encimarse con otro turno al cargarlos y al reprogramarlos; solo se rechaza la misma hora de inicio.
- **Acceso de cortesía de 14 días:** al arrancar, solo lo reciben los profesionales verificados sin ninguna suscripción.

### Corregido

- **Reservas y turnos:** se ordenaron la reserva, la reprogramación y la cancelación cuando llegan pedidos a la vez o repetidos.
- **Pagos de turnos:** cada turno tiene un solo pago y lo que sobra se devuelve. Pagos y notificaciones se despliegan antes que
  turnos.
- **Suscripciones:** se corrigieron los estados y períodos cuando un pago queda pendiente, se rechaza o se repite.
- **Validaciones:** cuenta, perfil, honorarios, disponibilidad e historia clínica avisan qué dato está mal.
- **Acceso después de pagar:** el panel se habilita en el momento, sin esperar hasta un minuto.
- **Monolito:** cuentas, suscripciones e historia clínica aplican las mismas reglas que los servicios nuevos.
- **Pantallas al día sin recargar:** panel del profesional, buscador, turnos, eventos de Google y link de Meet.
- **Agenda:** guardar la disponibilidad conserva las franjas cargadas, y los turnos muestran la hora con minutos.
- **Reserva:** se muestran solo los servicios que ofrece el profesional.

## [v2.3.4] - 2026-12-31

### Corregido

- **Duración de los turnos:** las reservas se guardaban siempre con 45 minutos. Ahora usan la duración que configuró el profesional: con
  30 minutos, un turno a las 9:00 ya no tapa el de las 9:30. Además, no se aceptan sobreturnos ni reprogramaciones que terminen a la
  medianoche o después (ver `docs/specs/2026-12-30-turnos-duracion-configurada.md`).
- **Turno de más a la medianoche:** el servicio de turnos ofrecía un turno que se pasaba del fin de la franja si terminaba a las 24 h
  o después; por ejemplo, a las 23:00 en una franja hasta las 23:00 con turnos de 60 minutos (ver
  `docs/specs/2026-12-30-turnos-turno-pasa-medianoche.md`).
- **Test de las métricas de la outbox:** fallaba de vez en cuando en el CI porque el recolector de memoria podía llevarse el objeto
  medido antes de leer la métrica. No cambia la app (ver `docs/specs/2026-12-30-test-metricas-outbox.md`).
- **Eventos de Google Calendar con títulos muy largos:** un título de más de 500 caracteres cortaba la sincronización de toda la
  agenda del profesional. Ahora se recorta y el resto se sincroniza. Hace falta un deploy (ver
  `docs/specs/2026-12-30-titulo-evento-google.md`).

## [v2.3.3] - 2026-12-30

### Corregido

- **Horarios cerca de la medianoche:** si la franja de un profesional terminaba cerca de las 24 h, el cálculo de horarios libres no
  terminaba nunca y podía agotar la memoria del servidor. Ahora termina y no ofrece turnos que se pasan del fin de la franja (ver
  `docs/specs/2026-12-30-turnos-bucle-medianoche.md`).
- **Reinicios de cAdvisor:** el medidor de cada parte se quedaba sin memoria y se reiniciaba (93 veces en menos de dos días).
  Ahora mide solo procesador y memoria, que es lo que usa el panel. Hace falta un deploy (ver
  `docs/specs/2026-12-30-cadvisor-solo-cpu-memoria.md`).
- **Memoria por parte en el panel de observabilidad:** después de un deploy se sumaba la memoria del contenedor viejo a la del
  nuevo. Ahora se muestra solo la actual (ver `docs/specs/2026-12-30-memoria-por-parte.md`).

## [v2.3.2] - 2026-12-30

### Cambiado

- **Procesador y memoria en el panel de observabilidad:** la pestaña "Servidor" muestra las dos medidas de cada parte en una sola
  fila, separa las partes de la app de los servicios de apoyo y les pone nombres claros (ver
  `docs/specs/2026-12-30-consumo-por-parte.md`).

### Corregido

- **Contraseña de RabbitMQ:** cada reinicio la reemplazaba por la del entorno local y los servicios quedaban sin conexión a los
  eventos. Ahora sale siempre del `.env`. Hace falta un deploy, con las colas vacías (ver
  `docs/specs/2026-12-30-rabbitmq-credenciales.md`).

## [v2.3.1] - 2026-12-28

### Agregado

- **Aviso al vincular Google Calendar:** antes de vincular, se le explica al profesional que sus eventos de Google ocultan esos
  horarios a los pacientes y cómo evitarlo (ver `docs/specs/2026-12-28-aviso-google-calendar.md`).

### Corregido

- **Desenfoque del navbar:** en la web publicada se leía el contenido que pasa por detrás del encabezado, porque al comprimir los
  estilos se perdía el desenfoque. Vuelve en el navbar y en los demás elementos translúcidos (ver
  `docs/specs/2026-12-28-desenfoque-navbar.md`).
- **Procesador y memoria por parte en el panel de observabilidad:** decían "Todavía no hay mediciones" porque cAdvisor no
  reconocía los contenedores de Docker 29. Se actualiza a v0.61.1, con 128 MB de límite. Hace falta un deploy y las mediciones
  empiezan desde ese momento (ver `docs/specs/2026-12-28-cadvisor-docker-29.md`).

## [v2.2.1] - 2026-12-28

### Corregido

- **Registro del gateway en Consul:** una instancia que muere sin darse de baja se borra sola después de un minuto, en lugar de
  quedar crítica para siempre y mostrar "Entrada a la plataforma: Con problemas" en el panel. Los registros viejos de producción
  hay que darlos de baja una vez a mano (ver `docs/specs/2026-12-28-registro-gateway-consul.md`).
- **Usuarios del panel de administración:** el listado y los totales no cargaban en producción porque el servidor principal no
  tenía esas rutas. Ahora las responde (ver `docs/specs/2026-12-28-usuarios-admin-monolito.md`).

## [v2.2.0] - 2026-12-27

### Agregado

- **Una sola sesión por cuenta:** entrar en otro dispositivo cierra la sesión anterior y avisa por qué. Cerrar sesión y cambiar
  o recuperar la contraseña también invalidan el acceso anterior. En producción empieza a funcionar cuando el login pase al
  servicio de identidad (corte de la Fase 9).
- **Agenda de 5 a 22 h:** antes iba de 7 a 21. El profesional elige qué horas ver y, si deja horarios disponibles afuera, se le avisa.
- **Sin biografías inventadas:** si el profesional no cargó su descripción, la página de reserva ya no muestra un texto de relleno.
- **Ver la disponibilidad sin cuenta:** sin iniciar sesión se abre el perfil del profesional con sus días y horarios. Para
  reservar hay que entrar, y después se vuelve a ese profesional. El servidor ya no acepta reservas sin sesión (ver
  `docs/specs/2026-12-26-reserva-sin-login.md`).
- **Calendario de la reserva en un solo pedido:** carga más rápido y ya no aparece vacío al mirar varios profesionales seguidos.
- **Una sola pestaña activa:** al abrir Tranqui en otra pestaña, la anterior se bloquea y se recupera con "Usar acá" (ver
  `docs/specs/2026-12-26-sesion-unica.md`).

## [v2.1.0] - 2026-12-26

### Agregado

- **Agenda y Pacientes entran en la pantalla:** la página ya no scrollea; se mueven solo la lista de pacientes, el chat y,
  con turnos muy cortos, la grilla de horarios (ver `docs/specs/2026-12-26-agenda-pacientes-sin-scroll.md`).
- **Inicio reordenado:** acciones rápidas al lado del calendario y, debajo, próximos eventos y documentos solicitados, con
  botones y documentos rediseñados. Las notificaciones van separadas por una línea y miden todas lo mismo.
- **Soporte y mapas:** el modal de Soporte de la página principal ya no sale cortado y los mapas no tapan la cabecera.
- **Perfil del profesional más simple:** Configuración pasa de ocho secciones a cuatro y todo el perfil queda en "Mi perfil",
  en filas que se despliegan y resumen lo cargado. Dice dato por dato qué falta y lleva al campo, tiene un solo buscador de
  especialidad (que siempre muestra la guardada) y una vista previa de cómo lo ven los pacientes. Los datos y lo que se
  guarda no cambian (ver `docs/specs/2026-12-26-perfil-profesional-simple.md`).
- **Usuarios del administrador, paginados desde el servidor:** búsqueda por nombre, mail o rol, filtros de rol y estado,
  cantidad por página y orden con un clic en "Usuario" o "Email", siempre sobre todas las cuentas. "Pendientes de
  verificación" también se pagina (ver `docs/specs/2026-12-23-usuarios-admin-paginados.md`).
- **Partes de la plataforma, en Observabilidad:** qué hace cada una, cuánto se usa, cuánto tarda en el período elegido y
  si tiene avisos sin entregar. El resumen general entra en una sola fila.
- **Día de la agenda en Inicio:** tocar un día del calendario mensual abre lo que hay ese día (turnos,
  eventos de Google Calendar) con acceso a cada turno, a crear uno nuevo y a la vista diaria.
- **Íconos nuevos en el menú del panel**, con variante rellena para la sección activa.
- **Configuración inicial obligatoria:** mientras al profesional le falte algo para recibir turnos, Inicio es una
  configuración paso a paso (datos, matrícula, cómo atiende, perfil público, agenda y cobro) en lugar del resumen.
  Reemplaza a la ventana flotante "Verificación de perfil pendiente".
- **Demo de cuenta recién habilitada** (`/demo/nueva`): el panel de un psiquiatra apenas paga el plan, sin
  pacientes ni turnos, sin Mercado Pago ni Google conectados y con la matrícula pendiente de verificación. Desde la
  banda de la demo se pasa de un escenario al otro.
- **Chat desde Documentos solicitados:** botón "Mensaje" en cada documento para escribirle al paciente.
- **Registro que dice exactamente qué falta:** resumen arriba y mensaje en cada campo, con foco en el primero.
- **Tamaños accesibles:** ningún texto menor a 12 px, botones y campos de 44 px en pantallas táctiles y respeto
  del tamaño de letra del navegador.
- **Autoguardado en la configuración:** el perfil del profesional (Configuración) y "Mis datos" del paciente
  (Mi Cuenta) se guardan solos mientras se editan, con un indicador de estado ("Guardando…", "Guardado" o
  "No se pudo guardar · Reintentar") en lugar de los botones "Guardar". Un campo inválido muestra su error al
  lado y ya no frena el guardado del resto. Hook reutilizable `useAutoguardado`
  (ver `docs/specs/2026-12-22-autoguardado-configuracion.md`).
- **Datos del paciente en la primera reserva:** el checkout pide solo lo que falta en la cuenta (apellido, sexo,
  fecha de nacimiento, documento), lo guarda y después reserva. A partir del segundo turno no pide nada. El servicio de
  turnos también rechaza la reserva si faltan, salvo que la cargue el profesional en su propia agenda.
- **Datos obligatorios que no se pierden:** en Configuración, borrar un dato obligatorio ya no lo guarda vacío (el
  profesional desaparecía del buscador), y nada queda elegido sin que la persona lo elija. Configuración, Honorarios y
  Agenda ya no se pisan al guardar.
- **Buscador público:** un profesional sin perfil cargado ya no lo hace fallar para todos.
- **Mails en el primer arranque:** si alguien se registraba mientras notificaciones esperaba para copiar los contactos, no se
  copiaba ninguno y los usuarios existentes no recibían mails.
- **Datos de demo locales:** con los servicios separados, una base nueva quedaba sin cuentas de demo ni planes.
- **Login que se repetía sin fin:** si la sesión no servía, el panel volvía al login y el login al panel, con cientos de
  pedidos por minuto. Ahora vuelve una sola vez y explica por qué.
- **Primer arranque de los servicios:** cada uno espera a que el otro termine de copiar sus datos; antes podía quedar sin
  profesionales, horarios o chats.
- **Textos largos sin espacios:** ya no se salen de su tarjeta.
- **Observabilidad sin mediciones:** muestra "Sin datos" en lugar de valores inventados.
- **Demo del panel de psiquiatras (solo en desarrollo, no sale en producción):** el botón "Probar panel" (landing y login) abre el panel con datos
  ficticios de la "Dra. Laura Demo", sin registrarse. Todo corre en el navegador: nada llega al servidor, y las
  acciones que salen de Tranqui (recetas, Mercado Pago, Google, cobros, soporte) muestran "En la demo no se…"
  (ver `docs/specs/2026-12-22-demo-panel-psiquiatras.md`).

### Cambiado

- **Página principal más ancha:** el contenido llega a 1320 px y la presentación ocupa la mitad de la pantalla.
- **Panel de administrador con el menú y el encabezado del panel de profesionales**, también en celular.
- **Observabilidad en palabras simples:** el resumen dice si todo funciona bien o qué hay que revisar, y entra casi todo en
  una pantalla. Los nombres técnicos se reemplazan por la parte de la app a la que pertenecen.
- **Sistema visual nuevo (rediseño B0):**
  - fuente del sistema en lugar de Sora e Inter, sin cargar Google Fonts;
  - grises neutros y fondo #F5F5F7;
  - botones planos, con el verde 600 como acento para que el texto blanco pase AA;
  - sombras suaves y movimiento corto, que se apaga con `prefers-reduced-motion`.

  Queda documentado en `DESIGN.md` y `PRODUCT.md`.
- **Reserva y pago rediseñados (B3):**
  - perfil, tipo de turno, calendario y horarios en paneles blancos sobre gris;
  - el formulario "Tus datos" usa los campos del sistema; el prefijo +54 queda pegado al teléfono;
  - avisos tintados;
  - la tarjeta del profesional se comparte entre el buscador y la reserva (`tarjeta-profesional.css`).

  Sin estilos en línea ni colores sueltos. Los textos y el flujo no cambian.
- **Panel del paciente y del admin rediseñados (B5):**
  - Mi Cuenta va directo sobre el gris, sin una tarjeta que envuelva a otras;
  - Mis Turnos, Mi Receta, la ficha y la cancelación del turno, completar perfil, nueva
    contraseña, términos y el portón del sitio comparten fondo y tarjeta de diálogo;
  - en el admin, la navegación lateral sigue el estilo del panel del profesional, las
    subpestañas son controles segmentados y los eventos de auditoría usan píldoras de color
    en lugar de un borde lateral;
  - las filas del buscador de pacientes y de los tickets del admin ahora son botones.

  Los estilos en línea fijos pasan a utilidades con tokens (`styles/utilidades.css`); quedan en
  línea solo los que dependen de datos (tamaño del avatar, colores de las series de los gráficos,
  posición del tooltip, ancho de la barra del monotributo).
- **Arreglo:** en celular, el menú de Mi Cuenta y el de Configuración bajaba 84 px y dejaba un
  hueco arriba.
- **La pantalla "Reactivar cuenta" se reemplaza por "Elegí tu plan":** el profesional con la
  suscripción vencida ve la misma pantalla que al registrarse, con el título "Reactivá tu cuenta",
  un texto de cuenta pausada y un botón "Reactivar por $X" en cada plan que lo lleva a Mercado
  Pago. Se van el embudo de búsquedas, el bloque de zona reservada y la calculadora de altas.
- **Panel del profesional y configuración rediseñados (B4):**
  - barra lateral gris con la sección activa en blanco; header translúcido; tarjetas sin borde;
  - el color marca el tipo de cosa: turnos en azul, eventos externos y presenciales en violeta,
    pendientes en ámbar, urgencias en rojo; nada de bordes de color a un costado;
  - agenda semanal y mensual, chat con pacientes y visitadores con burbujas, honorarios,
    configuración, soporte, elegir plan y reactivar cuenta pasan a componentes compartidos
    (`pildora`, `aviso-panel`, `dialogo`, `hoja`, que en celular es una hoja desde abajo);
  - las filas que se tocan (pacientes, visitadores, tickets, alternadores) ahora son botones,
    así que se pueden usar con teclado;

  Sin estilos en línea salvo los que dependen de datos. Los textos y el comportamiento no cambian.
- **El nombre "tranqui" junto al logo vuelve al verde de marca y a Sora Bold** (`--color-marca`,
  #2FA84F; `--font-marca`) en el header, el acceso, la barra lateral, la reserva y las páginas
  legales. Sora 700 es la única fuente que se carga de Google Fonts.
- **Login, registro y banda de la demo rediseñados (B2):**
  - hoja centrada sobre gris (en celular ocupa toda la pantalla);
  - pestañas y profesión con el control segmentado del sistema;
  - campos de 44 px con anillo de foco;
  - avisos tintados, sin la raya al costado;
  - la banda de la demo pasa a ser neutra y translúcida.

  Los campos de formulario de toda la app toman el estilo nuevo. Los textos no cambian.
- **Landing y buscador rediseñados (B1):**
  - header translúcido;
  - título grande y buscador en una sola pieza;
  - controles segmentados para profesión y modalidad;
  - garantías quietas en lugar de la marquesina;
  - resultados sobre gris, con tarjetas sin borde;
  - el próximo turno destacado en azul;
  - las líneas de crisis en rojo en el pie.

  Los textos y el funcionamiento no cambian. Los estilos inline de la landing pasaron a clases.
- **Configuración sin recetas electrónicas por ahora:** se ocultan el sello y el código REFEPS y ya no se exigen.
  La dirección se pide solo a quien atiende presencial. Se reactiva con `RECETAS_ELECTRONICAS_ACTIVAS`.
- **Logo sin fondo negro:** el login, la pantalla de planes y la vista previa al compartir el link usan el
  árbol con fondo transparente (o sobre blanco) en lugar del cuadrado negro.
- **Registro simple:** crear la cuenta arranca eligiendo "Soy paciente" o "Soy profesional" y pide solo
  nombre, apellido, email y contraseña. El profesional elige si es psicólogo/a o psiquiatra, y eso define su plan.
  Las cuentas nuevas por Google ya no pasan por "Completá tu perfil".
- **Landing:** el header muestra "Crear cuenta" en lugar de "Ayuda urgente"; las líneas de crisis pasan al pie y
  a Ayuda / FAQ (ver `docs/specs/2026-12-22-registro-simple.md`).

### Arreglado

- **Clave de cifrado:** el backend usa la clave privada del servidor, como pagos y calendario. Las firmas hechas con la clave
  anterior ya no valen y los tokens de Mercado Pago y Google guardados con ella se vuelven a cifrar solos, sin que nadie
  tenga que reconectar su cuenta (ver `docs/entornos/produccion.md`, "Clave de cifrado").
- **Deploy de la v2.0.0:** Consul ya no se reinicia por su configuración de solo lectura, el monolito tiene la memoria que
  necesita y la verificación del deploy acepta que el sitio esté en mantenimiento. En producción se había corregido a mano.
- **Mantenimiento desde GitHub Actions:** prenderlo y apagarlo fallaba porque las opciones se leían como verdadero o falso.
- **Mi Cuenta del paciente**, en una sola página y sin "Mi Suscripción", que es de los profesionales y sigue en su
  Configuración. Al desplegar una fila, la página baja hasta mostrarla entera.
- **Ventana de Soporte (antes "Mis Tickets")**, reordenada con el mismo armado que las demás; ya no muestra por un momento la
  consulta anterior al abrir otra.
- **Buscador público:** se quitó "Próximo turno: hoy 16:00" de las tarjetas: era un texto fijo, no un turno real.
- **Observabilidad que ocultaba las fallas:** "Fallas de la app" decía siempre "Ninguna" porque buscaba el código de error en
  la etiqueta equivocada, y "Velocidad de respuesta" quedaba sin datos porque la consulta excedía la memoria disponible.
- **La demo completa (`/demo`) abría la configuración inicial en lugar del panel**, porque al perfil de ejemplo le faltaba la foto. Ahora tiene una imagen con sus iniciales y un test lo cuida.

## [v2.0.0] - 2026-12-02

Primera versión con microservicios: notificaciones, chat, calendario, pagos, profesionales y turnos pasan a sus servicios al desplegar (fases 1 a 6); historia clínica, suscripciones e identidad quedan en el monolito hasta su corte (fases 7 a 9, ver `docs/entornos/produccion.md`). Requiere variables nuevas en `/srv/tranqui/.env` y cierra las sesiones abiertas al cargar `JWT_SECRET`.

### Infraestructura y arquitectura

- **Maven multimódulo:** agregador raíz `tranqui-parent` con gestión centralizada de dependencias (BOM de Spring Boot 3.5.15) y Maven wrapper en la raíz.
- **Librería común (`libs/comun`):** filtro servlet para `X-Correlation-Id` con propagación a MDC y cabeceras HTTP, formato estándar de error JSON (`ErrorResponse`) y autoconfiguración Spring Boot.
- **Librería de eventos (`libs/eventos`):** sobre común `EventEnvelope<T>`, catálogo de tópicos tipado (`Topicos`), 25 records de payload para los eventos de la sección 5.4, constantes de topología RabbitMQ (`tranqui.eventos`, `tranqui.reintentos`, `tranqui.dlx`), y componente `ServiceJwt` para autenticación HMAC de llamadas internas (sección 4.2).
- **Backend y Docker:** dependencias internas agregadas en `backend/pom.xml`, `backend/Dockerfile` adaptado para compilar desde la raíz del repositorio (`-pl backend -am`), Compose local y producción actualizados, y workflows de CI/deploy adaptados al multimodulo.
- **Infraestructura local de microservicios (T2):** servicios RabbitMQ 3.13 (`rabbitmq:3.13-management-alpine`), Consul 1.19 (`hashicorp/consul:1.19`) y Redis 7 (`redis:7-alpine`) en `docker-compose.local.yml` con healthchecks, límites de memoria (256m RabbitMQ, 64m Consul, 64m Redis), configuración en `infra/rabbitmq/` y `infra/consul/`, verificación de puertos en `scripts/local.mjs` y test de contrato de topología en `libs/eventos`.
- **API Gateway (T3):** módulo `gateway` con Spring Cloud Gateway WebFlux (Spring Boot 3.5.15, Spring Cloud 2025.0.1), Java 17 y Dockerfile multicapa. Enrutamiento perimetral unificado (`/api/**`, `/ws-tranqui/**`), registro en Consul, rate limiting distribuido con Redis (límites tabla 4.3, respuesta 429 con `Retry-After`, política fail-open ante caídas de Redis), propagación de `X-Correlation-Id`, timeouts diferenciados, reintentos GET con backoff, Circuit Breakers Resilience4j con fallback 503 JSON, seguridad de endpoints `/internal/**` (bloqueo 404 a `X-Forwarded-*` y validación de `ServiceJwt`), healthcheck público y métricas Actuator en puerto interno 8082. Servicio configurado en `docker-compose.local.yml` en puerto 8080 con redirección de frontend.
- **Correcciones API Gateway (F3):** componente unificado `UserJwtVerifier` para extracción y validación criptográfica de tokens de usuario (cookie `SESSION-TOKEN` o `Authorization: Bearer`), resolución de IP real con `RealIpResolver` y lista CIDR `tranqui.gateway.trusted-proxies` para rate limiting correcto tras proxies confiables (Traefik) con descarte de `X-Forwarded-For` no confiable, eliminación de defaults hardcodeados de `jwt.secret` en código de gateway y backend monolito con fallo explícito al arrancar si falta `JWT_SECRET`, y alineación de `JWT_SECRET` en `docker-compose.local.yml`.
- **Outbox, inbox y relay a RabbitMQ (T4):** migración Flyway `V3__outbox_e_inbox.sql` con tablas `outbox` e `eventos_procesados`, índice parcial `outbox_pendientes` (`WHERE published_at IS NULL`) y trigger `trg_outbox_insert` con `pg_notify('outbox', id)`. Publicador transaccional `OutboxPublisher` con `Propagation.MANDATORY`, `EventEnvelope` con `correlationId` desde MDC (`libs/comun`) e inserción a outbox. Relay reactivo `OutboxRelay` con escucha `LISTEN outbox` (conexión JDBC dedicada `PgConnection` con reconexión), barrido de respaldo cada 30 segundos, lotes de 100 con `SELECT ... FOR UPDATE SKIP LOCKED`, publisher confirms y flag mandatory hacia exchange `tranqui.eventos` con routing key del tópico, marcado de `published_at` solo ante confirm del broker, y reintentos con backoff. Helper de idempotencia `InboxHelper` (`INSERT ... ON CONFLICT DO NOTHING`), limpieza programada `OutboxCleanerScheduler` (> 7 días outbox, > 30 días inbox), métricas Micrometer (`tranqui.outbox.pendientes`, `tranqui.outbox.antiguedad.segundos`), flag `eventos.relay.enabled` y configuración en `docker-compose.local.yml`.
- **Correcciones Outbox y Relay (F4):** inspección de `correlationData.getReturned()` en `OutboxRelay` ante mensajes sin cola enlazada (`basic.return`), marcando `published_at` sin bloquear la outbox, emitiendo warning con tópico y `eventId`, e incrementando contador Micrometer `outbox.eventos.sin_ruta` con tag `topico`; conexión JDBC dedicada para `LISTEN outbox` fuera del pool de Hikari (`PGSimpleDataSource`/`DriverManager`), evitando retener una conexión del pool de la aplicación.
- **Publicación de eventos de dominio desde el monolito (T5):** integración del publicador transaccional `OutboxPublisher` en todos los servicios y controladores del monolito cubriendo los 25 tópicos del catálogo de la sección 5.4 (`identidad.*`, `profesionales.*`, `turnos.*`, `pagos.*`, `suscripciones.*`, `calendario.*`, `chat.*`). Migración Flyway `V4__columna_version_en_entidades.sql` con columna `version` e inicialización en modelos (`Usuario`, `Turno`, `Pago`, `Subscription`, `Ticket`, `Mensaje`, `TarifaMedico`, `Disponibilidad`, `GoogleCalendarEventoExterno`) para soporte de `aggregateVersion`. Tests unitarios y de integración (`EventosPublicacionTest`, `EventosCatalogoTest`) verificando cobertura completa del catálogo, estructura de payloads sin datos sensibles ni contraseñas, y verificación local del ciclo de reserva y pago (`turnos.turno.reservado.v1` -> `pagos.pago.aprobado.v1` -> `turnos.turno.confirmado.v1`) hacia RabbitMQ.
- **Correcciones de eventos del monolito (F5):** incremento consistente de `aggregateVersion` en las 9 entidades versionadas (`Usuario`, `Turno`, `Pago`, `Subscription`, `Ticket`, `Mensaje`, `TarifaMedico`, `Disponibilidad`, `GoogleCalendarEventoExterno`) mediante callbacks del ciclo de vida JPA (`@PrePersist` inicializa en 0 y `@PreUpdate` incrementa la versión) y ejecución explícita de flush en repositorios antes de la publicación a outbox, garantizando versiones monótonamente crecientes ($n$, $n+1$) para descarte de eventos obsoletos en consumidores; limpieza de estilo eliminando verificaciones de null e inyectando `OutboxPublisher` como dependencia estándar de Spring, normalizando importaciones e incorporando test de integración `EventosAggregateVersionTest`.
- **Observabilidad: métricas y panel de administrador (T6):** infraestructura de recolección de métricas con VictoriaMetrics single-node en local (`infra/victoriametrics/scrape.yml`, retención 15d, límite 96 MB, scrape 15s de Gateway, Backend, RabbitMQ, node-exporter y cAdvisor), métricas Prometheus y percentiles Micrometer en Gateway y Backend, contador de rechazos 429 (`gateway.requests.429`), endpoints administrativos seguros en el Gateway (`GET /api/admin/salud` y `GET /api/admin/observabilidad/{recursos|trafico|latencia|eventos}?rango=1h|24h|7d` con consultas PromQL fijas y validación de rol `ADMIN`), y panel interactivo de Observabilidad en el frontend con tarjetas de estado de servicios, gráficos vectoriales SVG de recursos (VPS/contenedores/disco), tráfico (req/min, 5xx, 429), latencia (p50/p95/p99, top 10 rutas lentas) y eventos (RabbitMQ, DLQ, outbox), selector de rango 1h/24h/7d y refresco automático cada 30s.
- **Correcciones de observabilidad (F6):** `AdminAuthValidator` usa `UserJwtVerifier` (sin clave propia ni default) y la clave de `ServiceJwt` del gateway ya no tiene default fuera del perfil `local`. CORS en el gateway con `globalcors` (clave nueva `spring.cloud.gateway.server.webflux`) aplicado también a sus controladores: sin esto el navegador no podía loguearse ni abrir el panel a través del gateway en local. Actuator del monolito en el puerto de management 8082 (fuera del puerto público, sin pasar por el gate del sitio) para que VictoriaMetrics lea `/actuator/prometheus`; chequeo de Consul del gateway en `/actuator/health`; `scrape.yml` sin `evaluation_interval` (VictoriaMetrics no arrancaba) y VictoriaMetrics local con 192 MB y `-memory.allowedPercent=30` (con 96 MB lo mataba el OOM).
- **Producción con Gateway e infraestructura (T7):** `docker-compose.yml` de producción actualizado con el API Gateway (`gateway`), RabbitMQ 3.13 con topología de eventos (`tranqui.eventos`, colas lazy), Consul 1.19, Redis 7, VictoriaMetrics, node-exporter y cAdvisor; límites de memoria y CPU según presupuesto de la sección 9 (total Compose ~1,95 GB, VPS ~3,1 GB, dentro del límite de 4,8 GB), arranque escalonado por healthchecks (`depends_on: condition: service_healthy`), aislamiento perimetral sin publicación de puertos internos, transferencia de labels de Traefik de `/api` y `/ws-tranqui` al Gateway, afinación de JVM de 9.2 en el monolito y Gateway (`JAVA_TOOL_OPTIONS`), variables documentadas en `.env.template`, workflows de CI y Deploy adaptados para construir y publicar la imagen del Gateway en GHCR (`tranqui-gateway`), script de deploy en VPS actualizado para pull del Gateway y sincronización de configuraciones de `infra/`, documentación completa en `docs/entornos/produccion.md` y procedimiento de vuelta atrás inmediata.
- **Correcciones de producción (F7):** `JWT_SECRET` obligatoria y la misma para `tranqui-backend` y `gateway` (`${JWT_SECRET:?Falta JWT_SECRET en .env}`, sin fallback a `ENCRYPTION_KEY`): antes el backend de producción no la recibía y firmaba los JWT con el default público. `.env.template` con placeholder evidente y cómo generarla (`openssl rand -base64 48`), y sección "Clave JWT" en `docs/entornos/produccion.md` (cargarla invalida las sesiones abiertas). node-exporter monta `/proc`, `/sys` y `/` del host para medir el VPS y no el contenedor. VictoriaMetrics de producción con 192 MB y `-memory.allowedPercent=30` (presupuesto de Compose ~2,05 GB). Verificado que `eclipse-temurin:17-jre` trae `curl` y `wget`, así que el healthcheck del backend no cambia.
- **Spec Fase 0:** documento `docs/specs/2026-10-14-fase-0-plataforma.md` resumiendo las 7 tareas de la plataforma de microservicios y `docs/arquitectura/gateway.md` con la arquitectura del API Gateway.
- **Fase 1 · consumo de eventos (N1):** `libs/eventos` incorpora el consumo reutilizable de eventos (paquete `consumo`): `ConsumidorEventos` con ack manual y prefetch 10, un registro de inbox por handler en la misma transacción, reintentos por `<servicio>.reintento.{10s,1m,5m}` (vuelven solo a la cola del servicio), DLQ `<servicio>.dlq` con el error y los intentos en encabezados, evento mal formado directo a la DLQ, descarte opcional por `aggregateVersion` (`versiones_aplicadas`) y métrica `eventos.consumidos`. `TopologiaConsumo` declara colas y enlaces al arrancar (idempotente) y el consumo empieza con la aplicación lista, esperando a RabbitMQ con espera creciente. Autoconfiguración activada por `eventos.consumo.servicio`; `InboxHelper` pasa del monolito a la librería. Tests de integración con Testcontainers (PostgreSQL y RabbitMQ). Spec: `docs/specs/2026-10-20-fase-1-notificaciones.md`.
- **Fase 1 · catálogo de eventos para notificaciones (N2):** campos opcionales nuevos (sin cambiar de versión) en `TurnoConfirmado` (agenda o documento, tipo, dirección, Meet y origen pago/OSDE), `TurnoCancelado` (fecha, hora y resultado del reembolso), `TurnoReprogramado`, `TurnoRecordatorio`, `UsuarioActualizado` (rol y preferencia de mails), `MeetCreado` (paciente, fecha y `linkNuevo`) y `CodigoVerificacionGenerado` (nombre); los records conservan el constructor viejo. Tópicos nuevos: `turnos.asistencia.confirmada.v1`, `turnos.documento.enviado.v1`, `identidad.ticket.creado.v1`, `identidad.ticket.mensaje-recibido.v1`, `profesionales.historia-clinica.actualizada.v1` y `suscripciones.aviso.programado.v1` (31 tópicos en total). El monolito los publica por la outbox en los mismos puntos donde manda cada mail o notificación (incluye la preferencia de mails y los cambios de rol, que antes no publicaban nada; `AvisoSuscripcionPublisher` para los 10 avisos de suscripción). Test de contrato que impide contraseñas, tokens o contenido clínico en cualquier `data`.
- **Fase 1 · servicio de notificaciones (N3):** módulo `services/notificaciones` (Spring Boot 3.5, Java 17, base propia `notificaciones` con Flyway, registro en Consul, métricas en el puerto 8082, JVM de la sección 9.2 con `TieredStopAtLevel=1`). Consume `notificaciones.eventos` con el consumo de `libs/eventos`: copia de contactos (`contacto`) alimentada por los eventos de identidad y profesionales, con carga inicial por la ruta interna del gateway si arranca vacía; 20 handlers de mails y avisos en la app con los mismos textos y condiciones que el monolito, un consumidor por aviso para que un reintento no repita los que ya salieron. Las plantillas de `ResendEmailService` se mudaron con el mismo HTML; un envío fallido ahora se reintenta (10 s, 1 min, 5 min, DLQ) y cada mail lleva `Idempotency-Key` (`eventId:consumidor`). Notificaciones en la app con las mismas rutas (`GET /api/notificaciones`, `POST /api/notificaciones/marcar-leidas`) y en vivo por STOMP en `/ws-notificaciones` (solo el dueño puede suscribirse a su canal). El consumidor de `libs/eventos` ahora corre todos los handlers de un evento aunque uno falle. Tests de integración con Testcontainers (duplicados, reintento de un mail, preferencia de mails, contactos con versiones, API y canal en vivo) y de los textos de cada aviso.
- **Fase 1 · el monolito deja de mandar (N4):** flag `notificaciones.envio-directo` (`NOTIFICACIONES_ENVIO_DIRECTO`, por defecto `false`). En `false` los 18 mails con evento (`ResendEmailService`) y las notificaciones en la app (`NotificacionService.crearNotificacion`) no salen del monolito: los manda el servicio de notificaciones a partir de los eventos que ya se publican. En `true` vuelve el envío directo (vuelta atrás). Los mails sin evento (contraseña temporal, copia de datos, documento adjunto, receta, alerta al admin y novedades) siguen saliendo del monolito. Rutas internas `GET /internal/monolito/contactos` (carga inicial de la copia de contactos) y `GET /internal/monolito/turnos/{id}/enlaces-asistencia` (los enlaces con token del mail de asistencia), protegidas con JWT de servicio (`FiltroServicioInterno`, `SERVICE_JWT_KEY`) y fuera del gate de contraseña del sitio.
- **Fase 1 · ruteo de notificaciones (N5):** el gateway deriva `/api/notificaciones/**` y la ruta nueva `/ws-notificaciones/**` al destino de `TRANQUI_SERVICES_NOTIFICACIONES_URI` (`lb://notificaciones` en el compose; sin la variable vuelven al monolito, que es la vuelta atrás). El servicio se registra en Consul por IP. El frontend escucha los avisos en vivo en los dos endpoints (`ENDPOINTS_AVISOS_EN_VIVO` en `api.ts`): `/ws-notificaciones` para las notificaciones guardadas y `/ws-tranqui` para los avisos de chat y de pagos de concepto, que siguen saliendo del monolito.
- **Fase 1 · infraestructura de notificaciones (N6):** contenedor `db-servicios` que crea la base y el usuario de cada servicio en la misma instancia de PostgreSQL (`infra/postgres/crear-bases-servicios.sh`, idempotente, sirve con volúmenes existentes). Servicio `notificaciones` en `docker-compose.local.yml` y en `docker-compose.yml` (224 MB, 0,5 CPU, después del gateway, sin puertos ni labels de Traefik); el gateway apunta a `lb://notificaciones` y el monolito arranca con `NOTIFICACIONES_ENVIO_DIRECTO=false`. Variable nueva `NOTIFICACIONES_DB_PASSWORD` en `.env.template`. Imagen `tranqui-notificaciones` en CI, deploy por tag, `deploy-remoto.sh` y `deploy.js`. Métricas del servicio en VictoriaMetrics. La carga inicial copia también las notificaciones de las últimas 24 h (`/internal/monolito/notificaciones-vigentes`) y `scripts/fase1-comparar-notificaciones.mjs` compara las cantidades entre las dos bases. Documentación en `docs/entornos/produccion.md` y `local.md`, con la vuelta atrás. Presupuesto de memoria de Compose ~2,27 GB.
- **Fase 1 · verificación de punta a punta (N7):** probada en local con el stack completo (reserva y pago, servicio caído y vuelto a prender, avisos en vivo, ticket, registro, DLQ y vuelta atrás; detalle en la spec). Correcciones que salieron: Consul pasa a 128 MB y 30 s de gracia en su healthcheck (con 64 MB se quedaba sin memoria y frenaba el arranque), métricas de RabbitMQ por cola (`prometheus.return_per_object_metrics`) para que el panel muestre la DLQ de cada servicio, procedimiento de vuelta atrás que frena el servicio (si no, los mails salían dos veces) y zona horaria en el script de comparación.
- **Fase 2 · outbox reutilizable (C1):** `libs/eventos` incorpora la outbox para los servicios que publican eventos (paquete `outbox`): `OutboxPublisher` con `JdbcTemplate` dentro de la transacción de negocio, relay con `LISTEN outbox` en una conexión propia, lotes de 100 con `FOR UPDATE SKIP LOCKED`, publisher confirms y conteo de eventos sin cola (`outbox.eventos.sin_ruta`), limpieza a los 7 días y las mismas métricas que el monolito. Se activa con `eventos.outbox.habilitada=true` y no arranca sin publisher confirms. SQL en `db/eventos/outbox.sql`. El monolito sigue con su outbox hasta la Fase 8. Tests de integración con PostgreSQL y RabbitMQ reales. Spec: `docs/specs/2026-10-20-fase-2-chat.md`.
- **Fase 2 · catálogo y monolito para el chat (C2):** tópico nuevo `pagos.concepto.aprobado.v1`: el aviso en vivo de un pago de concepto aprobado lo empuja el servicio de notificaciones (sin guardarlo, como antes), porque `/ws-tranqui` pasa al servicio de chat. Rutas internas nuevas del monolito para la carga inicial del chat: `/internal/monolito/mensajes` (por id, conservando los ids) y `/internal/monolito/turnos-confirmados` (de hoy en adelante). La lista de pacientes del profesional (`ClinicalService`) pide el resumen de chat por `/internal/chat/profesionales/{id}/resumen` a través del gateway (`TRANQUI_GATEWAY_URL`); si el chat no responde sale sin los no leídos, y sin gateway configurado usa las tablas propias. El monolito también responde esa ruta, para la vuelta atrás.
- **Fase 2 · servicio de chat (C3):** módulo `services/chat` (Spring Boot 3.5, Java 17, base propia `chat`, Consul, métricas, JVM de la sección 9.2). Mismas rutas, roles y formatos que el monolito: STOMP en `/ws-tranqui` (`/app/chat.enviar`, `/user/queue/mensajes` y aviso `NUEVO_MENSAJE` en `/topic/notificaciones/{id}`) y `GET /api/chat/historial/{id}`, `/tiene-no-leidos`, `/canales` y `/canales/visitadores`; el historial ya no expone los datos completos del usuario (solo el id, que es lo que lee el frontend). Copias locales de participantes y de turnos confirmados alimentadas por eventos, para la prioridad clínica de los canales. Publica `chat.mensaje.enviado.v1` por su outbox (sin el contenido). Ruta interna `/internal/chat/profesionales/{id}/resumen` para el monolito. Carga inicial en el primer arranque: participantes, turnos confirmados y todos los mensajes del monolito conservando sus ids. Tests de integración con Testcontainers.
- **Fase 2 · ruteo del chat (C4):** el gateway deriva `/api/chat/**`, el WebSocket `/ws-tranqui/**` y la ruta interna nueva `/internal/chat/**` (con circuit breaker y el tope por servicio de la sección 4.3) al destino de `TRANQUI_SERVICES_CHAT_URI` (`lb://chat` en el compose). Sin la variable vuelven al monolito, que responde las mismas rutas: esa es la vuelta atrás. El frontend no cambia.
- **Fase 2 · infraestructura del chat (C5):** servicio `chat` en `docker-compose.local.yml` y `docker-compose.yml` (224 MB, arranca después de notificaciones para no levantar dos JVM juntas), `db-servicios` crea también la base `chat`, el gateway apunta a `lb://chat` y el monolito pide el resumen de chat por el gateway (`TRANQUI_GATEWAY_URL`). Variable nueva `CHAT_DB_PASSWORD`. Imagen `tranqui-chat` en CI, deploy, `deploy-remoto.sh` y `deploy.js`. Métricas del chat en VictoriaMetrics. Script `scripts/fase2-devolver-mensajes.mjs` para la vuelta atrás (devuelve al monolito los mensajes escritos en el servicio, idempotente, con `--prueba`). Docs de producción y local con la vuelta atrás y cómo volver al servicio. Presupuesto de Compose ~2,56 GB.
- **Fase 2 · verificación de punta a punta (C6):** probada en local con el stack completo (carga inicial, mensajes en vivo, canales y no leídos, lista de pacientes del monolito con el chat prendido y apagado, reinicio del servicio con el panel abierto, eventos sin contenido, vuelta atrás con el script y vuelta al servicio). Correcciones: la ruta interna `/internal/monolito/turnos-confirmados` manda la fecha en ISO (el monolito serializa `LocalDate` como `dd/MM/yyyy`); el frontend crea un `SockJS` nuevo en cada reintento (`App.tsx`, `LandingPage.tsx`, `useChat.ts`), antes no se reconectaba al reiniciarse el servicio; notificaciones y chat pasan a 288 MB con heap al 30 % (`MinRAMPercentage` y `MaxRAMPercentage`: con menos de ~250 MB la JVM ignoraba el máximo), metaspace hasta 128 MB y caché de código de 32 MB, medido con Native Memory Tracking (con 224 MB llegaban al tope y usaban swap). Presupuesto de Compose 2.688 MB; plan (sección 9.1) ~5,3 GB en el peor momento.
- **Fase 3 · portones en el gateway (G1):** el gateway aplica a las rutas que van a un servicio los dos filtros que hasta ahora solo tenía el monolito (`PortonesGlobalFilter`): el portón del sitio (`SITE_ACCESS_PASSWORD`, misma cookie `SITE-ACCESS` y mismas excepciones que `SiteAccessFilter`) y el paywall de profesionales (403 `SUBSCRIPTION_REQUIRED`, mismas excepciones que `SubscriptionAccessFilter`). Desde las Fases 1 y 2 un psiquiatra sin suscripción usaba el chat y las notificaciones de los servicios. El estado de la suscripción sale de la ruta interna nueva `/internal/monolito/suscripciones/acceso?email=` (el JWT trae el mail), con caché de 60 s y dejando pasar si el monolito no responde. Las rutas que siguen en el monolito no se chequean dos veces. Además, la regla de Traefik de producción suma `/ws-notificaciones`: el WebSocket de avisos de la Fase 1 no llegaba al gateway.
- **Fase 3 · catálogo y monolito para el calendario (G2):** campos opcionales nuevos `horaFin` en `TurnoConfirmadoData` y `horaFinNueva` en `TurnoReprogramadoData` (sin cambiar de versión). Flag `calendario.externo` (`CALENDARIO_EXTERNO`, por defecto `false`): con `true` el monolito no crea, mueve ni borra eventos de Google, no genera el Meet simulado y apaga sus schedulers de Google. Primer consumidor de eventos del monolito (`ManejadoresCalendario`, se prende con `EVENTOS_CONSUMO_SERVICIO=monolito`): guarda en el turno el link y el id del evento que llegan por `calendario.meet.creado.v1`. La disponibilidad pide los horarios ocupados en Google con `HorariosOcupadosCliente` (con el flag, al calendario por `/internal/calendario/profesionales/{id}/ocupado`; si no responde, la agenda sale sin ese filtro). Rutas internas para la carga inicial del calendario: `/internal/monolito/calendario/cuentas` (tokens cifrados tal cual), `/calendario/eventos-externos` y `/turnos-confirmados` con hora de fin, modalidad, agenda, evento y link.
- **Fase 3 · servicio de calendario (G3):** módulo `services/calendario` (Spring Boot 3.5, Java 17, base propia `calendario` con JDBC y Flyway, sin JPA; Consul, métricas, outbox y consumo de `libs/eventos`). Mismas 7 rutas de `/api/medicos/google-calendar` con los mismos roles, JSON y redirecciones; el callback y el webhook de Google pasan sin sesión y se validan con su firma. Crea, mueve y borra los eventos de Google de los turnos a partir de `turnos.turno.confirmado/reprogramado/cancelado` y avisa el Meet por `calendario.meet.creado.v1` (en local, Meet simulado como el monolito); reintenta cada 5 minutos los turnos sin evento. Sincroniza los eventos propios del profesional (syncToken, completa ante 410, webhook) y los publica como `calendario.horario.bloqueado.v1`; renueva los canales a diario. Ruta interna `/internal/calendario/profesionales/{id}/ocupado` para la disponibilidad (ignora los eventos marcados disponibles y recorta los que cruzan de día). Carga inicial desde el monolito (participantes, cuentas con los tokens cifrados tal cual, eventos externos y turnos con su evento). Cifrado y firmas idénticos a los del monolito. Los Dockerfiles de todos los módulos copian el `pom.xml` nuevo.
- **Fase 3 · ruteo del calendario (G4):** el gateway deriva `/api/medicos/google-calendar/**` (con el callback del OAuth y el webhook de Google, que no cambian de URL) y la ruta interna nueva `/internal/calendario/**` (circuit breaker y tope por servicio) al destino de `TRANQUI_SERVICES_CALENDARIO_URI` (`lb://calendario` en el compose); el resto de `/api/medicos` sigue en el monolito. Vuelta atrás: sacar la variable y `CALENDARIO_EXTERNO=false` en el monolito.
- **Fase 3 · infraestructura del calendario (G5):** servicio `calendario` en `docker-compose.local.yml` y `docker-compose.yml` (288 MB, arranca después del chat), `db-servicios` crea la base `calendario`, el gateway apunta a `lb://calendario` y el monolito arranca con `CALENDARIO_EXTERNO=true` y `EVENTOS_CONSUMO_SERVICIO=monolito`. Variable nueva `CALENDARIO_DB_PASSWORD`; las de Google pasan también al servicio. Imagen `tranqui-calendario` en CI, deploy, `deploy-remoto.sh` y `deploy.js`; métricas en VictoriaMetrics. Script `scripts/fase3-devolver-calendario.mjs` para la vuelta atrás (devuelve las cuentas de Google y los eventos de los turnos, idempotente, con `--prueba`). Presupuesto de Compose ~2,98 GB.
- **Fase 3 · verificación de punta a punta (G6):** probada en local con Meet simulado (carga inicial, panel, turno online con los dos mails, reprogramar y cancelar, disponibilidad con un evento propio, calendario apagado, paywall, vuelta atrás con el script y vuelta al servicio). Corrección: el consumo de eventos espera a la carga inicial (`EsperaAntesDeConsumir` en `libs/eventos`, implementada por `CargaInicial`); antes, al volver al servicio, las confirmaciones encoladas durante la vuelta atrás se procesaban antes de copiar los turnos y creaban un Meet nuevo para un turno que ya tenía uno. El calendario usa ~186 MB de 288. Google real queda para cuando haya credenciales de prueba.
- **Re-registro en Consul (notificaciones, chat y calendario):** el chequeo pasa de HTTP a TTL con la salud del actuator (`heartbeat.enabled`) y `reregister-service-on-failure`. Antes se registraban una sola vez al arrancar: si el chequeo quedaba crítico más de un minuto (base caída, host sin memoria), Consul los daba de baja y, aunque se recuperaran, el gateway respondía 503 hasta reiniciarlos. Ahora el próximo latido los vuelve a registrar (~20 s).
- **Clave de cifrado en el servicio de calendario:** sigue al hotfix de la clave de cifrado del monolito. El servicio recibe la misma `ENCRYPTION_KEY` (los dos compose), cifra los tokens de Google en el formato nuevo (AES-256-GCM, `v2:`), lee también los del formato anterior y acepta las firmas de canales hechas con la clave vieja. No arranca sin la clave o con un valor publicado en el repo.
- **Fase 4 · catálogo y monolito para pagos (P1):** tópicos nuevos `pagos.checkout.creado.v1`, `pagos.reembolso.fallido.v1` y `profesionales.concepto.solicitado.v1`, y campos opcionales en la reserva (título del cobro), el reembolso (paciente, fecha y `avisarPaciente`) y el concepto aprobado. Flag `pagos.externo` (`PAGOS_EXTERNO`, por defecto `false`): con `true` el monolito no crea preferencias ni reembolsa (la cancelación decide si corresponde y lo deja `EN_PROCESO`), sigue rechazando la reserva si el profesional no vinculó Mercado Pago (columna `mp_vinculada`, migración V5) y consume los `pagos.*` del servicio para confirmar turnos, guardar el checkout, marcar reembolsos y documentos y saber qué cuentas están vinculadas. Rutas internas para la carga inicial del servicio y para recibir las notificaciones de suscripciones que el servicio reenvía. Notificaciones suma los mails de reembolso realizado y en revisión.
- **Fase 4 · servicio de pagos (P2):** módulo `services/pagos` (Spring Boot 3.5, Java 17, base propia `pagos` con JDBC y Flyway, Consul, métricas, outbox y consumo de `libs/eventos`, SDK de Mercado Pago 2.1.0). Mismas rutas que el monolito: `/api/payments/webhook` (misma firma HMAC; reenvía al monolito las notificaciones de suscripciones y responde 500 si no pudo procesar, para que Mercado Pago reintente), `/api/payments/verificar` y `/api/medicos/mercadopago/{status,connect,connect-simulado,disconnect,callback}`, más `GET /api/payments/checkout/{referencia}` con el link del cobro. Crea la preferencia a partir de `turnos.turno.reservado` y `profesionales.concepto.solicitado`, registra cada pago una sola vez por `transaction_id`, reembolsa los turnos cancelados que turnos marca `EN_PROCESO` (uno por turno, con el token del profesional) y publica los `pagos.*`. Carga inicial desde el monolito (participantes, cuentas con los tokens cifrados tal cual, pagos, documentos y cobros en curso) antes de empezar a consumir. Los Dockerfiles de todos los módulos copian el `pom.xml` nuevo.
- **Fase 4 · ruteo de pagos (P3):** el gateway deriva `/api/payments/**` (webhook de Mercado Pago, verificar y el link del checkout) y `/api/medicos/mercadopago/**` (incluido el callback del OAuth) al destino de `TRANQUI_SERVICES_PAGOS_URI` (`lb://pagos` en el compose); las suscripciones y el resto de `/api/medicos` siguen en el monolito. Vuelta atrás: sacar la variable y `PAGOS_EXTERNO=false` en el monolito.
- **Fase 4 · checkout en el frontend (P4):** con el servicio de pagos la reserva responde `checkoutPendiente: true` sin link, y `CheckoutFlow` lo pide a `GET /api/payments/checkout/{turnoId}` (`esperarCheckout`, cada segundo hasta 20 veces) antes de abrir Mercado Pago o el simulador; si el servicio informa un error, lo muestra. Sin cambios visuales. Corrección: un pago aprobado después de un intento rechazado reusa el registro del turno (`pago.turno_id` es único); antes la confirmación fallaba y el turno quedaba pendiente.
- **Fase 4 · infraestructura de pagos (P5):** servicio `pagos` en `docker-compose.local.yml` y `docker-compose.yml` (288 MB, arranca después del calendario), `db-servicios` crea la base `pagos`, el gateway apunta a `lb://pagos` y el monolito arranca con `PAGOS_EXTERNO=true`. Variable nueva `PAGOS_DB_PASSWORD`; las de Mercado Pago pasan también al servicio. Imagen `tranqui-pagos` en CI, deploy, `deploy-remoto.sh` y `deploy.js`; métricas en VictoriaMetrics. Scripts `scripts/fase4-devolver-pagos.mjs` (vuelta atrás: cuentas y pagos al monolito, idempotente, con `--prueba`) y `scripts/fase4-conciliar-pagos.mjs` (diferencias entre las dos bases). Presupuesto de Compose ~3,26 GB.
- **Fase 4 · verificación de punta a punta (P6):** probada en local con Mercado Pago simulado (carga inicial, reserva y pago, webhook repetido, cancelaciones con y sin reembolso y sus dos mails, documento pago, cuenta de Mercado Pago, reenvío de suscripciones, servicio caído, bloqueo vencido, vuelta atrás y regreso al servicio, conciliación sin diferencias). Corrección: un reembolso que falla ya no impide cancelar el turno (`ReembolsoService` con `noRollbackFor`; antes la cancelación fallaba con 500).
- **Fase 5 · catálogo y monolito para profesionales (R1):** `profesional.actualizado.v1` suma el intervalo entre turnos y el perfil (opcionales); tópicos nuevos `profesionales.disponibilidad.actualizada.v2` y `profesionales.tarifa.actualizada.v2` con la disponibilidad y las tarifas completas. Con `PROFESIONALES_EXTERNO=true` el monolito no atiende el perfil, la disponibilidad ni el buscador (409), guarda una copia que actualiza con esos eventos y con una resincronización cada `PROFESIONALES_RESINCRONIZACION_MINUTOS` (15), y expone `/internal/monolito/profesionales` (carga inicial, estado e identidad). "Completar perfil" publica `identidad.usuario.actualizado`.
- **Fase 5 · servicio de profesionales (R2):** módulo `services/profesionales` (base propia, JDBC): el buscador, "Mi perfil" y la agenda con las mismas rutas y JSON del monolito. La identidad del perfil se guarda en el monolito (503 si no responde); identidad, verificación, suscripción y Mercado Pago se copian del monolito cada minuto y con los eventos de identidad y de verificación.
- **Fase 5 · ruteo de profesionales (R3):** el gateway deriva `GET /api/medicos`, `/api/medicos/perfil`, `/api/medicos/disponibilidad` y `/api/medicos/disponibilidad-config`, más `/internal/profesionales/**`, al destino de `TRANQUI_SERVICES_PROFESIONALES_URI`; las estadísticas del panel, conceptos, recetas e historia clínica quedan fijas en el monolito. Vuelta atrás: sacar la variable y `PROFESIONALES_EXTERNO=false` en el monolito.
- **Fase 5 · infraestructura de profesionales (R4):** servicio `profesionales` en `docker-compose.yml` y `docker-compose.local.yml` (288 MB, base propia creada por `db-servicios`, `PROFESIONALES_DB_PASSWORD`), `PROFESIONALES_EXTERNO` en el monolito y la ruta del gateway; imagen en CI y en el deploy, métricas en VictoriaMetrics. Scripts `fase5-devolver-profesionales.mjs` (vuelta atrás) y `fase5-conciliar-profesionales.mjs`. Presupuesto: 3.552 MB de límites, ~4,7 GB proyectados en el VPS.
- **Fase 6 · catálogo, monolito y notificaciones para turnos (T1):** tópicos `turnos.turno.actualizado.v1` (el turno completo con el estado de su pago, sin los tokens de los mails) y `profesionales.receta.emitida.v1`. Con `TURNOS_EXTERNO=true` el monolito no atiende las rutas de turnos (409), no vence bloqueos ni manda recordatorios, guarda la copia de `turno` y de su pago con el evento y una resincronización cada `TURNOS_RESINCRONIZACION_MINUTOS` (15), y las recetas avisan por evento. Rutas internas para el servicio: turnos, pacientes y "buscar o crear paciente". Notificaciones manda el documento adjunto por `POST /internal/notificaciones/documentos` y pide los enlaces de asistencia a `/internal/turnos/...` (el monolito atiende las dos URLs en la vuelta atrás). Historia clínica y recetas pasan a ser la Fase 7; suscripciones la 8 e identidad la 9.
- **Fase 6 · servicio de turnos (T2):** módulo `services/turnos` (base propia, JDBC): horarios libres, reserva, cancelación con la política de 48 hs, abandonar el pago, asistencia, reprogramación, documentos, recetas, los links del mail de asistencia, el vencimiento del bloqueo y los recordatorios, con las mismas rutas y JSON que el monolito. El paciente lo busca o crea el monolito (503 si no responde); la agenda llega de profesionales y del monolito; confirma con `pagos.pago.aprobado` y, si el turno ya vencido tenía el horario tomado, lo cancela con reembolso. Carga inicial con los mismos ids, versiones y tokens.
- **Fase 6 · ruteo de turnos (T3):** con `TRANQUI_SERVICES_TURNOS_URI`, el gateway manda al servicio las reglas de turnos que existían desde la Fase 0 (horarios, conteo, reserva, `/api/medicos/turnos/**` y `/api/turnos/**`) más `/api/pacientes/me/turnos` y `/internal/turnos/**`; `/internal/notificaciones/**` va a notificaciones. La historia clínica y las estadísticas siguen en el monolito. Vuelta atrás: sacar la variable y `TURNOS_EXTERNO=false`.
- **Fase 6 · infraestructura de turnos (T4):** servicio `turnos` en `docker-compose.yml` y `docker-compose.local.yml` (288 MB, base propia creada por `db-servicios`, `TURNOS_DB_PASSWORD`), `TURNOS_EXTERNO` en el monolito y la ruta del gateway; imagen en CI y en el deploy, métricas en VictoriaMetrics. Corte con la app en mantenimiento. Scripts `fase6-devolver-turnos.mjs` (vuelta atrás, con los tokens de los mails, el pago, la versión y la secuencia) y `fase6-conciliar-turnos.mjs`. Presupuesto: 3.840 MB de límites, ~5,0 GB proyectados (por encima del techo de 4,8: se mide antes del deploy).
- **Fase 7 · infraestructura de historia clínica y recetas (H4):** sin contenedor nuevo (vive en el servicio `profesionales`, 288 MB). `CLINICA_EXTERNO` en el monolito, `PROFESIONALES_CLINICA` y variables de QBI2 en `profesionales`, y `TRANQUI_SERVICES_CLINICA_URI` en el gateway para `docker-compose.yml` y `docker-compose.local.yml`. Corte en mantenimiento con carga inicial. Scripts `fase7-devolver-clinica.mjs` (vuelta atrás con verificación estricta de conflictos y actualización de secuencias) y `fase7-conciliar-clinica.mjs` (conciliación de las cuatro tablas sin imprimir datos clínicos). Presupuesto de memoria se mantiene en 3.840 MB y ~5,0 GB proyectados.
- **Fase 8 · catálogo de eventos y monolito para suscripciones (S1):** tópicos nuevos en `libs/eventos` (`suscripciones.suscripcion.cambio-estado.v2` con `planCode`, `acceso`, `puedeRecetar`, `periodoHasta` y `graciaHasta`; `identidad.profesional.verificacion-resuelta.v1` con `VERIFICADO`/`RECHAZADO`). Flag `suscripciones.externo` (`SUSCRIPCIONES_EXTERNO`, por defecto `false`): con `true` rechaza `/api/subscriptions/**` y `/api/admin/subscriptions/**` con 409 (`SuscripcionesExternoFilter`), desactiva schedulers de suscripción, inicialización de planes y migración de profesionales, bloquea escrituras directas a `subscriptions` en `AuthController` y `AdminController`, y responde 409 en webhooks de suscripciones y en `/internal/monolito/pagos/notificacion-suscripcion`. Copia local `suscripcion_acceso` (migración Flyway `V6__suscripcion_acceso.sql`) alimentada por eventos v2 y resincronización periódica vía gateway (`GET /internal/suscripciones/estado?pagina=N&tamanio=200`); componente unificado `AccesoSuscripciones` para consultas de acceso y recetas; 8 endpoints internos de carga inicial de tablas de suscripciones en `InternoSuscripcionesController` y endpoints de suscriptores paginados.
- **Fase 8 · infraestructura de suscripciones y facturación (S4):** sin contenedor nuevo (vive en el servicio `pagos`, 288 MB). `SUSCRIPCIONES_EXTERNO` en el monolito, `PAGOS_SUSCRIPCIONES`, `MP_ADMIN_*` y variables de `ARCA_*` en `pagos`, y `TRANQUI_SERVICES_SUSCRIPCIONES_URI` en el gateway para `docker-compose.yml` y `docker-compose.local.yml`. Corte en mantenimiento con carga inicial. Scripts `fase8-devolver-suscripciones.mjs` (vuelta atrás con verificación estricta de conflictos, suscripción única por profesional y actualización de secuencias) y `fase8-conciliar-suscripciones.mjs` (conciliación de las ocho tablas sin imprimir datos fiscales ni PDFs). Presupuesto de memoria se mantiene en 3.840 MB y ~5,0 GB proyectados.
- **Fase 9 · identidad (I1 a I5):** servicio `identidad` (base propia, 288 MB) con registro, login, Mi Cuenta, tickets, soporte, administración de usuarios, portón del sitio y novedades, con el mismo JSON que el monolito. JWT de usuario RS256 (solo identidad firma; gateway, servicios y monolito validan con la clave pública y aceptan los HS256 de hoy durante siete días, `JWT_HS256_ACEPTADO`) con `uid`. Rutas `/internal/identidad/...` y `TRANQUI_FUENTE_IDENTIDAD` en pagos, profesionales y turnos (los datos que no son de identidad salen de su dueño); el paywall pregunta a pagos (`TRANQUI_PAYWALL_FUENTE`); `/api/medicos/stats` en turnos y `/api/health` en el gateway. Los mails de la contraseña temporal y de la solicitud de copia de datos salen por evento desde notificaciones. Arreglos de seguridad (también en el monolito): el login con Google ya no acepta tokens `mock-` salvo con `GOOGLE_SIMULADO`, el registro solo acepta los roles paciente o profesional, y `/api/admin/users` ya no devuelve hashes ni tokens. Infraestructura: contenedor `identidad` (publica `127.0.0.1:8084` para el script de novedades, que vuelve a funcionar), `IDENTIDAD_EXTERNO`, `IDENTIDAD_CARGA`, claves en el `.env`, imagen en el CI y el deploy, corte en mantenimiento, vuelta atrás y conciliación (`scripts/fase9-devolver-identidad.mjs` y `fase9-conciliar-identidad.mjs`). El monolito no se apaga en esta fase. Spec: `docs/specs/2026-10-28-fase-9-identidad.md`.
- **Turnos: solo el dueño del turno puede modificarlo:** cancelar exige ser el paciente o el profesional del turno, y marcar la asistencia y reprogramar, su profesional (antes cualquier usuario logueado con el rol podía hacerlo con el id). En el monolito y en el servicio de turnos; responde 403.
- **Deploy: vuelta atrás segura desde los microservicios:** `scripts/vps/deploy-remoto.sh` baja también la imagen de `identidad` y, si la versión nueva no responde y la anterior no tiene imágenes de los servicios (v1.x), no levanta nada a medias: deja la versión nueva corriendo y avisa en el log que hay que revisarla a mano.


## [v1.1.0] - 2026-10-07

### CI y deploy

- CI en cada PR a `develop` y `main`: tests del backend, typecheck, tests y build del frontend, y lint
  incremental (solo falla si el PR agrega problemas).
- Deploy automático al crear el tag `vX.Y.Z` en `main`: imágenes en GHCR, el VPS solo las baja,
  verificación del sitio y la API, y vuelta automática a la versión anterior si falla.
- Las variables de producción viven en `/srv/tranqui/.env` del VPS; ningún deploy sube un `.env`.
- Deploy y scripts por clave SSH con verificación del servidor; sin contraseñas en el repo.
  `deploy.js` queda como deploy manual de emergencia.
- Botón "Mantenimiento" en GitHub Actions (el link de administrador no se muestra en los logs:
  `npm run mantenimiento -- acceso`).

### Mail de novedades

- Al apagar el mantenimiento se manda a todos los usuarios un mail con lo que cambió (Broadcasts de
  Resend: no consume el cupo de los mails de la app). Un solo texto dividido en "Para todos",
  "Pacientes" y "Profesionales"; vista previa, prueba solo para administradores e idempotencia.
- Link de baja en cada mail (Ley 25.326) e interruptor "Novedades de Tranqui" en Mi Cuenta y en
  Configuración del profesional. Al eliminar una cuenta se borra su contacto en Resend.
- Política de Privacidad actualizada.

### Modo mantenimiento

- `npm run mantenimiento -- on ["mensaje"] | off | estado`: mientras está activo, el sitio muestra
  solo una página de mantenimiento (503), aunque el backend esté apagado. El estado vive fuera de
  `/app`, así que un deploy no lo cambia.
- Acceso de administrador con un link de un solo uso por mantenimiento, para ver el sitio real
  mientras el resto ve el aviso.

### Entorno local

- `npm run local` levanta la app completa en local (`docker-compose.local.yml`): base propia,
  backend con perfil `local`, frontend con Vite y Mailpit para ver los mails. Antes de cada
  rebuild verifica los puertos y pregunta antes de frenar lo que los ocupe. También
  `local:down`, `local:reset` y `local:logs`.
- Perfil `local` del backend: Mercado Pago, Google Calendar, QBI2 y ARCA apagados o simulados;
  mails por SMTP a Mailpit (en producción se sigue usando Resend).
- Datos de demo realistas (`LocalDemoSeeder`): 5 profesionales de distinto tipo, 8 pacientes,
  ~45 turnos, pagos, chats, documentos, notificaciones y tickets. Solo con el perfil `local`.
- Login con Google oculto en local (`VITE_GOOGLE_LOGIN=false`) y vinculación simulada de Google
  Calendar (solo con el perfil `local`).

### Arquitectura

- Plan de migración a microservicios por fases (`docs/arquitectura/microservicios.md`) y ADR 009:
  8 servicios, API Gateway con rate limiting, healthcheck y service discovery (Consul), eventos por
  push con RabbitMQ, outbox, idempotencia, presupuesto de recursos para 8 GB y 2 núcleos, y
  observabilidad en el panel de administrador. La app sale a producción con el monolito.

### Documentación y flujo de trabajo

- `AGENTS.md` y `CLAUDE.md` con las reglas para agentes de IA: SDD obligatorio antes de tocar
  código, nada de commits directos a `main`/`develop`, no tocar producción sin aprobación, sin
  secretos en el repo, sin emojis en la UI.
- Carpeta `docs/`: flujo de Git (ramas `tipo/area-descripcion`, Conventional Commits en español,
  etiquetas, SemVer), SDD con plantilla de spec, releases, hotfix, sprints, entornos, secretos,
  centro de ayuda y bugs conocidos. Se migró el contenido de `.agent/` (ADRs, etapas, diseño de
  base, especificación del MVP, guías técnicas).
- Plantilla de Pull Request.
- Repositorio: quedan solo `main` y `develop`. Se borraron las ramas viejas ya integradas y la
  rama `whatsapp-bot` (bot de WhatsApp, implementación a futuro).

## [v1.0.0] - 2026-10-07

Primera versión numerada: lo que está en producción al 2026-10-07. Resume el desarrollo de junio a
octubre de 2026.

### Pacientes

- Registro con email y contraseña (verificación por código de 6 dígitos) o con Google;
  recuperación de contraseña.
- Buscador de profesionales con filtros por profesión, especialidad, modalidad y motivo de
  consulta, con próxima disponibilidad.
- Reserva de turnos (particular u obra social, online o presencial) con bloqueo del horario por 5
  minutos mientras se paga con Mercado Pago.
- Mis Turnos: pago pendiente, link de Google Meet, dirección con mapa y cancelación con reembolso
  automático si faltan más de 48 horas.
- Confirmación de asistencia desde el mail de recordatorio, sin iniciar sesión.
- Pedido de documentos (certificados, informes) pagos sin ocupar turno.
- Chat con el profesional, Mi Cuenta (datos, obra social, contraseña, notificaciones, copia de
  datos, eliminación de cuenta) y tickets de soporte.
- Centro de ayuda con 43 preguntas frecuentes por rol y 5 videos explicativos narrados y
  subtitulados (ver `docs/centro-de-ayuda.md`).

### Profesionales

- Registro con matrícula y datos fiscales, plan sugerido según la profesión
  (psicólogos/psiquiatras).
- Perfil público, agenda por modalidad con duración e intervalo configurables, notas y pendientes.
- Honorarios y servicios: consultas, tarifas por obra social, documentos, ajuste de precios.
- Inicio con próximo turno, Meet, ficha del turno, reprogramación y cancelación, documentos
  solicitados.
- Integraciones: Mercado Pago (cobros directos, sin comisión) y Google Calendar (sincronización en
  los dos sentidos).
- Suscripciones mensuales o anuales con débito automático de Mercado Pago, cancelación de la
  renovación con acceso hasta el fin del período y pantalla para reactivar.

### Administración

- Panel de administración: verificación de profesionales, suscripciones (pagos manuales,
  cortesías, cambios de estado) y tickets de soporte.

### Cambios de octubre de 2026 incluidos en esta versión

- Centro de ayuda con videos y guías; base de datos con migraciones Flyway; mejoras en
  suscripciones y deploy (`423ab07`).
- Mercado Pago sin modo sandbox para checkouts y suscripciones en producción (`50b1792`).
- Centro de ayuda reducido a los 5 videos más usados, en formato escritorio (`0d1ded1`).
- nginx sirve los subtítulos como `text/vtt` y responde 404 a videos inexistentes (`7d3c0ff`).
- La foto de perfil se reduce a 400 px JPEG antes de guardarse: la respuesta de `/api/medicos`
  bajó de ~506 KB a ~28 KB y la landing carga en menos de 1 s (`28cb217`). La foto que ya estaba
  guardada en producción se convirtió a mano.
- Encabezado público optimizado en celular y calendario al 100% en escritorio (`7de94ae`).
- `deploy.js` compatible con Windows (`3462fde`).
- Agenda responsive y submenú de Configuración unificado (`dcc658f`).
- Se eliminó la pantalla de acceso restringido al sitio (`e08435f`).
- Arranque del backend sin `LazyInitializationException` en el reconciliador de suscripciones
  (`06642fd`).
- Se eliminó WhatsApp (Twilio) de la app; los pacientes reciben por mail las confirmaciones,
  cancelaciones, reprogramaciones y recordatorios.
