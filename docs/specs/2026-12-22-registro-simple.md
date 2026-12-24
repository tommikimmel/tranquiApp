# Spec: registro simple y datos en la primera interacción

- **Fecha:** 2026-12-22
- **Tipo:** feature
- **Sprint:** -
- **Estado:** implementada
- **Rama / PR:** `feat/autoguardado-configuracion` · PR pendiente

## Entendimiento del problema

El alta pedía todo de entrada, en 2 o 3 pasos: DNI, fecha de nacimiento, sexo, teléfono y obra social para
pacientes; matrícula, especialidad, consultorio y datos fiscales para profesionales. Mucha gente abandonaba
antes de terminar. Esos datos hacen falta, pero recién cuando la persona interactúa con un profesional.

Decisiones del dueño del producto:

1. Crear la cuenta pide solo nombre, apellido, email y contraseña (más aceptar los términos), para los dos roles.
2. DNI, fecha de nacimiento y sexo se piden la primera vez que el paciente interactúa con un profesional: primer
   turno, primera receta o primer certificado. Los tres pasan por el mismo checkout.
3. El profesional paga el plan primero, como hasta ahora (el paywall no cambia). Después completa su perfil
   desde el panel.
4. El header de la landing cambia "Ayuda urgente" por "Crear cuenta".

## Solución

### Registro (`LoginPage.tsx`)

- Un solo paso: tipo de cuenta ("Busco atenderme" / "Soy profesional"), nombre, apellido, email y contraseña
  (con botón para verla), más los términos. Se sacan la confirmación de contraseña y todos los pasos siguientes.
- Manda `{ email, password, rol, nombre, apellido, aceptaTerminos }`. El backend ya aceptaba ese pedido mínimo
  (identidad y monolito), así que no cambia.
- `/login?registro` abre directo en el alta (lo usa "Crear cuenta" de la landing).

### Datos en la primera reserva (`CheckoutFlow.tsx`, hook `useDatosFaltantesPaciente`)

- Al abrir el checkout se lee la cuenta (`GET /auth/mi-cuenta`) y se muestran solo los campos que faltan:
  apellido, sexo, fecha de nacimiento, tipo y número de documento. Con la cuenta completa no aparece nada.
- Validación: DNI de 7 u 8 dígitos (otros documentos, de 6 a 12), fecha entre 1900 y hoy. Lo que falta se suma
  a la lista "Para poder pagar, falta: …".
- Al confirmar, primero se guarda en la cuenta (`PUT /auth/mi-cuenta`, junto con el teléfono si no estaba) y
  después se reserva. Si el guardado falla, no se reserva y se muestra el error.
- Con la cuenta cargada, el email de la reserva queda fijo en el de la cuenta: el backend asocia el turno al
  paciente por ese email.
- Sin la cuenta (no se pudo leer), el checkout sigue como antes.

**Validación en el backend** (servicio de turnos): `POST /turnos/reservar` responde 409 con lo que falta si el paciente
no tiene apellido, sexo, fecha de nacimiento, documento o teléfono. La excepción es el profesional que carga un turno
en su propia agenda, que puede hacerlo con un paciente sin cuenta. El monolito no cambia: en producción y en local la
ruta va al servicio de turnos, y volver al monolito vuelve también al comportamiento anterior.

### Google (`GoogleAuthService`, identidad y monolito)

- La cuenta nueva por Google guarda nombre y apellido separados (`given_name` / `family_name`) y nace con
  `perfilCompleto=true`, igual que el alta con email. El modal "Completá tu perfil" ya no aparece en cuentas
  nuevas; el resto se pide en la primera reserva.

### Profesionales

- Sin cambios: después de pagar el plan, el panel ya muestra "Completá tu perfil…" con la lista de lo que falta
  (`getMissingRequirements`) y el botón a Configuración. El buscador ya oculta a los perfiles incompletos.

### Landing y ayuda en crisis

- El header muestra "Crear cuenta" (sin sesión) en lugar de "Ayuda urgente".
- Las líneas de crisis siguen a un toque: "Líneas de ayuda en crisis" en el pie (abre el mismo modal con 135 y
  107) y un aviso fijo arriba de Ayuda / FAQ con los dos números.

## Pruebas

- `LoginPage.test.tsx`: alta en un paso (paciente y profesional), contraseña débil, términos, ver contraseña,
  `?registro`.
- `CheckoutFlow.test.tsx`: cuenta completa (no pide nada, email fijo), primera reserva (pide, valida, guarda antes
  de reservar), error al guardar (no reserva).
- `useDatosFaltantesPaciente.test.ts`: campos faltantes y validación de fecha y documento.
- Backend: `GoogleAuthServiceTest`, `AuthControllerTest`, `AuthControllerUnitTest` (monolito) en verde;
  identidad compila.
- Probado en la app local: alta desde "Crear cuenta", receta con una cuenta nueva (pidió solo sexo, nacimiento y
  DNI, los guardó y reservó), modal de crisis desde el pie, en 1440 y 390 px.
