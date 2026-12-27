# Spec: una sola sesión y una sola pestaña por cuenta

- **Fecha:** 2026-12-26
- **Tipo:** feature
- **Sprint:** sprint-01
- **Estado:** aprobada (2026-12-26)
- **Rama / PR:** `feature/identidad-sesion-unica`

## Entendimiento del problema

El usuario pidió, como medida de seguridad, que no se pueda tener la misma sesión en dos pestañas. Hoy:

- Las pestañas de un navegador comparten la cookie `SESSION-TOKEN`: la segunda entra sin iniciar sesión.
- Nada limita cuántos dispositivos usan la misma cuenta. El token dura 7 días y ningún servicio sabe si
  se reemplazó: solo miran la firma y el vencimiento.
- Por lo mismo, cerrar sesión borra la cookie pero no invalida el token (`AuthController`, `/logout`), y
  cambiar la contraseña tampoco cierra las otras sesiones.

Bloquear pestañas ordena el uso, pero no frena a quien robó una contraseña o un token: ese entra desde otro
navegador. Para eso hace falta la sesión única en el servidor.

## Solución propuesta

**A. Una pestaña activa por navegador (frontend).** Con sesión iniciada, la última pestaña abierta queda
activa y avisa a las demás (`BroadcastChannel`). Las otras muestran "Tranqui está abierto en otra pestaña",
con el botón "Usar acá", y cortan sus conexiones en vivo. Gana la última para que los links de los mails
y la vuelta de Mercado Pago o Google funcionen. Términos, Privacidad y las páginas sin sesión quedan afuera, y la demo también.

**B. Una sesión por cuenta (servidor).**
- Cada login genera un id de sesión, que va en el token y se guarda en `usuario` (identidad). El login nuevo
  reemplaza al anterior.
- El gateway, por donde entra todo, compara el id del token con el vigente. Si no coincide, saca el token del pedido
  y sigue como visitante: las rutas públicas responden, las demás rechazan, y un encabezado le avisa al panel.
  Se lo pregunta a identidad y lo recuerda 15 segundos, como ya hace con las suscripciones. La sesión vieja
  se corta en ese plazo como máximo.
- El panel vuelve al login con "Iniciaste sesión en otro dispositivo". Las conexiones en vivo (chat y
  avisos) de la sesión vieja las cierra el panel al recibir ese aviso.
- Cerrar sesión, y cambiar o recuperar la contraseña, invalidan las demás sesiones.
- Si identidad no responde, el gateway deja pasar los tokens con firma válida: una caída breve no saca a todos.

Descartado: impedir el login nuevo mientras haya otra sesión. Quien cerró el navegador sin salir quedaría
afuera hasta 7 días.

## Criterios de aceptación

- [ ] Con sesión iniciada, abrir otra pestaña bloquea la primera; "Usar acá" las invierte.
- [ ] Términos y Privacidad se abren en otra pestaña sin bloquear nada.
- [ ] Entrar desde otro navegador corta la sesión anterior en 15 segundos o menos, con el motivo.
- [ ] Después de cerrar sesión o cambiar la contraseña, un token copiado antes ya no sirve.
- [ ] Con identidad caída, quien ya tenía sesión sigue usando el resto.

## Riesgos e impacto

- Migración nueva en identidad (una columna que admite nulos).
- Al desplegar, todos inician sesión una vez. Identidad, gateway y frontend salen juntos.
- **La parte B necesita el corte de la Fase 9** (login en el servicio de identidad). Con el login en el monolito el
  gateway no controla sesiones. El 2026-12-26 producción respondía `/api/auth/**` con los encabezados del monolito.
- Quien use la computadora y el celular a la vez va a tener que volver a entrar cada vez que cambie.

## Preguntas abiertas

Resueltas por el usuario el 2026-12-26: van A y B, con una sola sesión por cuenta en total (computadora y
celular incluidos), y sale en la v2.2.0, después de publicar la v2.1.0.

## Resultado (completar al cerrar)

Implementada el 2026-12-26 como se propuso, salvo que el gateway no responde 401 sino que trata al pedido como de un
visitante (así una sesión vieja no rompe el buscador público). En las rutas de la cuenta (`/api/auth/**`) no usa la caché de
15 segundos. Un chat ya conectado de una sesión reemplazada sigue abierto hasta que se corta la conexión: el panel lo
cierra al recibir el aviso, pero el servidor no lo fuerza.

**Corrección del 2026-12-26:** el navegador anterior solo se enteraba al hacer un pedido, así que una pantalla quieta seguía
mostrando los datos. Ahora el panel verifica su sesión cada 5 segundos y al volver a la ventana. Con la pestaña oculta
hace mucho, el navegador puede espaciar esa verificación hasta un minuto.

Verificado con las suites de gateway, identidad y `libs/eventos`, la del frontend y los e2e contra el stack local
(`frontend/e2e/sesion.spec.ts`: dos pestañas, dos navegadores y una copia del token después de cerrar sesión).
