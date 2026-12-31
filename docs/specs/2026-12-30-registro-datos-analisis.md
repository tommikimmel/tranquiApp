# Spec: registrar los datos para el análisis (turnos, pagos, agenda y embudo web)

- **Fecha:** 2026-12-30 · **Actualizada:** 2026-12-31, contra la v2.4.3 y el PR #151 (asistencia, mergeado ese día)
- **Tipo:** feature
- **Sprint:** a definir
- **Estado:** aprobada por el usuario el 2026-12-31; en curso
- **Rama / PR:** cinco PRs independientes a `develop`, ver "Orden de trabajo"

## Entendimiento del problema

El usuario quiere hacer ciencia de datos desde el panel de administración, con los datos que pide
`datos-para-ciencia-de-datos.md`. El objetivo es ayudar a los profesionales a atender menos pacientes ganando lo mismo o más.
El primer proyecto es estimar qué turnos tienen más riesgo de ausencia y cuánta plata se pierde.

### Qué cambió desde la primera versión

| Cambio | Versión | Efecto en esta spec |
|---|---|---|
| Los turnos se guardan con la duración configurada | v2.3.4 (#138) | Sale de la Parte 1: ya está hecho |
| `turno.cancelado_por` (PACIENTE, PROFESIONAL o SISTEMA) | v2.4.0 (#141) | Resuelve quién canceló, pero no el motivo ni la hora |
| Un turno vencido puede revivir si se acredita el pago | v2.4.0 (#141) | La historia tiene que registrar `CANCELADO` a `CONFIRMADO` |
| Un turno puede tener varios pagos y devoluciones | v2.4.0 (#141) | Hay que distinguir el pago del turno de los que sobran |
| El profesional nuevo arranca sin horarios | v2.4.0 (#141) | `POR_DEFECTO` solo vale para profesionales anteriores |
| "Inasistencias" no cuenta las reservas sin pagar | v2.4.0 (#141) | Se quita de "fuera de alcance": está corregido |
| El gateway no tiene regla general `/api/**` | v2.4.2 (#145) | Una ruta nueva sin regla da 404; hay que sumarla también a `rutas-api.txt` |
| Un pago menor al precio no confirma y se devuelve | v2.4.3 (#148) | No cuenta como `pago_realizado` |
| Clínica, suscripciones y cuentas pasaron a los servicios | cortes del 2026-12-31 | El monolito queda solo como vuelta atrás |
| Botones Llegó, Ausente y Terminado en la ficha del turno | PR #151 | La Parte 1 queda reducida a lo que falta |

### Qué falta hoy

El relevamiento se hizo sobre el código y los esquemas, sin consultar la base de producción:

| Dato | Qué pasa hoy | Dónde |
|---|---|---|
| Asistencia | Se marca desde la ficha (PR #151), pero nada avisa qué turnos quedaron sin marcar | `AsistenciaTurno.tsx`, `DashboardHome.tsx` |
| Cambios de estado | Cada cambio pisa el anterior: no queda cuándo se canceló, el horario original ni la asistencia corregida | `Turnos.guardar` |
| Motivo de la cancelación | `cancelado_por` = `SISTEMA` junta la reserva vencida, el pago abandonado y el horario ya tomado | `Programadas`, `Gestion`, `Cobros` |
| Canal de la reserva | Se sabe si la cargó el profesional, pero no se guarda | `Reservas.reservar` |
| Hora del recordatorio | Solo un sí/no, que se reinicia al reprogramar | `Programadas.recordatorios` |
| Medio de pago | Mercado Pago lo informa y se descarta | `MercadoPagoApiSdk.pago` |
| Agenda ofrecida | Guardar la grilla borra la anterior | `Agendas.reemplazar` |
| Horas administrativas | No se preguntan | — |
| Embudo web | No existe. La política de privacidad dice que no se usa "analítica de comportamiento" | `PrivacyPolicyPage.tsx`, sección 14 |

**Lo que no se guarda hoy no se recupera después.** Por eso el registro va antes que la pantalla.

### Fuera de esta spec

- La pantalla de análisis y la exportación: van en otra spec, como pidió el usuario. Ahí se definen los seudónimos, la clave,
  la zona normalizada y los campos que se calculan (`es_primera_vez`, `cobertura`, `pago_anticipado`).
- Datos clínicos, nombres, documentos, teléfonos y mails: esta spec no los copia a ninguna tabla nueva.

## Solución propuesta

Cada servicio guarda la historia de sus datos en su propia base. No hay un servicio nuevo, porque el VPS tiene la memoria justa,
y el único evento que cambia es `identidad.usuario.actualizado`, que suma un campo opcional (Parte 4B). Las migraciones solo agregan tablas y columnas que admiten nulos.

### Parte 1. Completar la asistencia

Los botones, los textos, la ayuda y la demo salen con el PR #151 (`2026-12-31-asistencia-turnos.md`). Acá va solo lo que falta para
que el dato sirva:

- **"Turnos sin marcar" en Inicio:** los turnos de agenda confirmados de los últimos 30 días que ya terminaron y siguen en
  `ESPERANDO`, con **Terminado** y **Ausente** en cada uno. Al marcarlo sale de la lista; se corrige desde la ficha. Sin
  pendientes, el bloque no se muestra. Usa los textos y colores del PR #151 y los turnos que Inicio ya tiene cargados.
- **Validación en el servidor (`Gestion.asistencia`):** hoy solo rechaza "Ausente" antes de la hora. Se suman las otras reglas que ya
  aplica la pantalla: turno de agenda y confirmado, y "Terminado" desde la hora de inicio. Desmarcar se permite siempre.

**Cómo se lee el dato en el análisis**

- `LLEGO` y `COMPLETADA` cuentan como asistió; `AUSENTE`, como faltó. "Llegó" alcanza aunque nadie toque "Terminado" después.
- `ESPERANDO` es **"sin dato"**. Nunca se completa solo como asistido, porque arruinaría la tasa de ausencias.
- La tasa de ausencias no va a coincidir con "Inasistencias" del panel, que además suma los turnos pagos que se cancelaron.
- La **duración** es confiable en los turnos reservados o reprogramados desde el deploy de la v2.3.4. Los anteriores se guardaban
  siempre con 45 minutos al reservar y no se corrigen.

### Parte 2. Historia de los turnos y medio de pago

**Turnos: migración `V3__historial_turnos.sql`**

```sql
CREATE TABLE turno_historial (
  id                   BIGSERIAL    PRIMARY KEY,
  turno_id             BIGINT       NOT NULL REFERENCES turno (id),
  estado_anterior      VARCHAR(30),            -- NULL: es el alta
  estado_nuevo         VARCHAR(30)  NOT NULL,
  asistencia_anterior  VARCHAR(30),
  asistencia_nueva     VARCHAR(30)  NOT NULL,
  inicio_anterior      TIMESTAMP,
  inicio_nuevo         TIMESTAMP    NOT NULL,
  actor                VARCHAR(20)  NOT NULL,  -- PACIENTE | PROFESIONAL | SISTEMA
  motivo               VARCHAR(30)  NOT NULL,
  cambiado_en          TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_turno_historial_turno ON turno_historial (turno_id, id);

ALTER TABLE turno ADD COLUMN canal_reserva            VARCHAR(20);  -- PACIENTE_WEB | PROFESIONAL
ALTER TABLE turno ADD COLUMN recordatorio_enviado_en  TIMESTAMPTZ;
```

- Los cambios de estado, asistencia u horario se graban con una nueva variante `Turnos.guardar(turno, actor, motivo)`. Inserta la
  fila de historial leyendo los valores previos y después actualiza el turno, en la misma transacción. Si no cambió ninguno de los
  tres datos, no agrega nada.
- La versión actual, `guardar(turno)`, queda para lo que no toca esos datos (Meet, link de pago, pago rechazado, reembolso, documento enviado). Si detecta
  que alguno cambió, **falla**, para que un camino nuevo no se olvide de registrar la historia.
- `Turnos.crear` graba la fila de alta. La carga inicial (`copiar`) no graba historia.

| Acción | Actor | Motivo |
|---|---|---|
| Reservar | PACIENTE o PROFESIONAL | `RESERVA` |
| Pago aprobado, también si revive un turno vencido | SISTEMA | `PAGO_APROBADO` |
| Pago acreditado con el horario ya tomado | SISTEMA | `HORARIO_TOMADO` |
| Venció el bloqueo de 5 minutos | SISTEMA | `PAGO_VENCIDO` |
| El paciente abandonó el pago | PACIENTE | `PAGO_ABANDONADO` |
| Cancelar desde el sitio | PACIENTE o PROFESIONAL | `CANCELACION` |
| "No podré asistir" del mail | PACIENTE | `CANCELACION_MAIL` |
| Reprogramar (la asistencia vuelve a `ESPERANDO` en la misma fila) | PROFESIONAL | `REPROGRAMACION` |
| Marcar o corregir la asistencia | PROFESIONAL | `ASISTENCIA` |

- **`turno.cancelado_por` no se toca:** decide si un pago tardío revive el turno. Por eso el pago abandonado sigue siendo `SISTEMA`
  ahí, aunque en la historia el actor sea `PACIENTE`. Además, si alguien cancela un turno que ya había vencido, esa columna pasa a
  la persona sin cambiar el estado: no agrega fila. Para el análisis valen el actor y el motivo de la historia.
- La historia es una secuencia: un turno puede tener una cancelación y después una confirmación. **La cancelación que cuenta es la
  última, y solo si el turno terminó cancelado.**
- `reprogramado` sale de esta tabla. No se agrega como estado, porque obligaría a cambiar todas las consultas y consumidores.
- "No podré asistir" termina en `Gestion.cancelar`: el motivo se le pasa como parámetro.
- `HORARIO_TOMADO` puede no cambiar el estado, si el turno ya estaba `CANCELADO`. En ese caso no agrega fila: el cobro y la
  devolución quedan en pagos.
- `canal_reserva`: `PROFESIONAL` si reserva el dueño de la agenda con su sesión; si no, `PACIENTE_WEB`. Los turnos viejos quedan
  en `NULL`.
- `recordatorio_enviado_en`: la hora en que turnos ordena el mail; no confirma que el paciente lo haya recibido. Al reprogramar
  vuelve a `NULL`, junto con el sí/no actual.
- La migración **no inventa historia** para los turnos existentes. Un turno sin filas significa "anterior al registro".

**Pagos: migración `V6__medio_de_pago.sql`**

```sql
ALTER TABLE pago ADD COLUMN medio_pago          VARCHAR(30);    -- payment_type_id: credit_card, debit_card, account_money...
ALTER TABLE pago ADD COLUMN medio_pago_detalle  VARCHAR(50);    -- payment_method_id: visa, master...
ALTER TABLE pago ADD COLUMN monto_neto          NUMERIC(12,2);  -- net_received_amount: lo que recibió el profesional
ALTER TABLE pago ADD COLUMN aprobado_en         TIMESTAMPTZ;    -- date_approved: la hora real del cobro
```

- `PagoMp` suma esos cuatro datos y `Aprobaciones.aplicar` recibe el pago entero. La referencia se sigue pasando aparte, como hoy.
  Los pagos simulados los dejan en `NULL`.
- **Un turno puede tener varios pagos:** rechazados, de más o menores al precio. El que vale es el de `turno.pago_transaction_id`,
  que coincide con `pago.transaction_id`, cuando `turno.pago_estado` es `APROBADO` o `REEMBOLSADO` (un rechazo también deja su id
  ahí). Los otros se guardan igual, con su medio, y no suman a lo cobrado.
- **Política de privacidad, en este mismo PR:** la sección 3 se amplía para nombrar monto, neto, medio, hora y estado del pago, y la historia de cambios del turno. Se publica
  antes o junto con el deploy, con aviso dentro de la app.
- `monto_neto` responde al "monto efectivamente cobrado" del documento: el `monto` actual no descuenta la comisión de Mercado Pago.
- **Pagos anteriores:** una tarea única, apagada por defecto (`PAGOS_COMPLETAR_MEDIO=true`), le consulta a Mercado Pago los pagos
  aprobados o reembolsados sin medio, de los profesionales que siguen vinculados. Va de a uno, se puede cortar y repetir, y si uno falla lo registra y sigue.
  No cambia estados ni montos y no publica eventos. Corre al arrancar el servicio.

### Parte 3. Historia de la agenda ofrecida

**Profesionales: migración `V5__agenda_historial.sql`**

```sql
CREATE TABLE agenda_historial (
  id                 BIGSERIAL    PRIMARY KEY,
  profesional_id     BIGINT       NOT NULL REFERENCES profesional (id) ON DELETE CASCADE,
  vigente_desde      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  origen             VARCHAR(20)  NOT NULL,  -- INICIAL | POR_DEFECTO | PROFESIONAL
  duracion_minutos   INT,
  intervalo_minutos  INT,
  ofrece_online      BOOLEAN      NOT NULL,
  ofrece_presencial  BOOLEAN      NOT NULL,
  franjas            JSONB        NOT NULL   -- [{diaSemana, horaInicio, horaFin, modalidad}]
);
CREATE INDEX idx_agenda_historial ON agenda_historial (profesional_id, vigente_desde);
```

- Cada fila es una foto completa de la agenda semanal. Vale hasta la siguiente, así se puede reconstruir qué se ofrecía cualquier
  día, incluidos los horarios que quedaron vacíos.
- La foto se guarda en la misma transacción que el cambio y **solo si difiere de la última** (la configuración tiene autoguardado).
  Se llama desde los lugares que escriben la agenda: `Disponibilidades.guardarYAvisar`, `Perfiles.actualizarConfigAgenda`,
  `Perfiles.actualizarPerfil` y el alta de `SincronizacionMonolito`.
- `INICIAL` es la primera foto: la de la migración para los que ya están, o la del alta para los nuevos. No dice nada del pasado.
  Un profesional nuevo arranca con `franjas` vacías: no ofrece horarios hasta que los carga.
- `POR_DEFECTO` marca la grilla de lunes a viernes que el sistema crea al abrir Agenda sin horarios. Desde la v2.4.0 solo les pasa
  a los profesionales anteriores (`sugeridos_ocultos = false`). Esos
  horarios se ofrecen de verdad, pero conviene poder separarlos de los que eligió.

**Límites conocidos de la ocupación**

- **Google Calendar no se descuenta.** Los eventos personales ocultan horarios, pero la política promete usarlos solo para evitar
  superposiciones y no "para ningún otro fin". Guardarlos para análisis la incumpliría.
- No queda registrado desde cuándo un profesional estuvo visible en el buscador (verificación y suscripción). La spec de la
  pantalla decide si hace falta.

### Parte 4. Horas administrativas y embudo web

**4A. Horas administrativas (profesionales, gateway y frontend)**

```sql
-- V6__horas_admin.sql
CREATE TABLE horas_admin (
  id              BIGSERIAL    PRIMARY KEY,
  profesional_id  BIGINT       NOT NULL REFERENCES profesional (id) ON DELETE CASCADE,
  horas_semana    NUMERIC(4,1) NOT NULL CHECK (horas_semana BETWEEN 0 AND 100),
  informado_en    TIMESTAMPTZ  NOT NULL DEFAULT now()
);
```

- En Configuración, un campo opcional: "¿Cuántas horas por semana dedicás a tareas administrativas?", con la aclaración de que se
  usa para estadísticas y no se muestra en el perfil. Usa el autoguardado existente.
- `GET` y `PUT /api/medicos/horas-admin`, solo para el profesional con sesión. Cada valor distinto es una fila nueva.
- Hay que sumar la ruta a la regla `profesionales` del gateway y a `rutas-api.txt` (`RutasApiTest`); si no, da 404. En la vuelta atrás
  al monolito no existe: el campo muestra el error del autoguardado y el resto de Configuración sigue andando.

**4B. Embudo web (frontend, gateway y turnos)**

Los eventos se guardan en la base de turnos, porque ahí están la reserva y la confirmación del pago.

```sql
-- turnos, V4__embudo_web.sql
CREATE TABLE evento_web (
  id              BIGSERIAL    PRIMARY KEY,
  sesion_id       UUID         NOT NULL,
  evento          VARCHAR(20)  NOT NULL,
  ocurrido_en     TIMESTAMPTZ  NOT NULL DEFAULT now(),
  profesional_id  BIGINT,
  turno_id        BIGINT,
  fuente          VARCHAR(20),
  campania        VARCHAR(60),
  dispositivo     VARCHAR(12),
  variante_ab     VARCHAR(40),
  UNIQUE NULLS NOT DISTINCT (sesion_id, evento, profesional_id, turno_id)
);
CREATE INDEX idx_evento_web_ocurrido ON evento_web (ocurrido_en);
ALTER TABLE turno ADD COLUMN sesion_web UUID;
```

| Evento | Cuándo | Quién lo registra |
|---|---|---|
| `visita` | Primera página pública de la sesión | Navegador |
| `perfil_visto` | Se abre `/reserva/:proId`, una vez por profesional y sesión | Navegador |
| `clic_reservar` | Botón de reservar y pagar o, sin cuenta, "Iniciar sesión para reservar" o "Crear cuenta" | Navegador |
| `turno_reservado` | Se guarda la reserva | Servidor |
| `pago_realizado` | El pago confirma el turno; no cuentan los de más ni los menores al precio | Servidor |

- **Sesión:** un UUID al azar en `sessionStorage`. No es una cookie, se borra al cerrar la pestaña y no identifica al dispositivo.
  Sobrevive a la ida y vuelta de Mercado Pago en la misma pestaña.
- **Fuente:** una categoría cerrada (`directo`, `google`, `instagram`, `facebook`, `whatsapp`, `mercadopago`, `otro`), según
  `utm_source` o el dominio de origen. No se guarda la dirección completa. `campania` sale de `utm_campaign`: hasta 60
  caracteres, solo letras, números, guion y guion bajo.
- **Dispositivo:** `celular` o `computadora`; las tabletas cuentan como celular. No se guardan la IP ni el navegador.
- **`variante_ab`:** queda la columna, en `NULL`. Hoy no hay ningún test A/B; el reparto de versiones se hace con el primero.
- **Ruta:** `POST /api/eventos-web`, pública, con regla propia hacia turnos, límite por IP y su línea en `rutas-api.txt`. Acepta solo los tres eventos del navegador y valida
  cada campo contra su lista. Responde 204 también si el evento está repetido. El navegador no puede enviar `turno_reservado` ni
  `pago_realizado`.
- **Reserva:** `ReservaTurnoDto` suma `sesionWeb`, opcional. Si falta o no es un UUID se ignora: **el embudo nunca puede impedir una
  reserva ni un pago**. El envío del navegador tampoco espera respuesta ni muestra errores.
- **No se mide** a profesionales, administradores, la demo ni navegadores automatizados.
- **Conservación:** 13 meses, para comparar un mes con el mismo del año anterior. Una tarea diaria borra lo más viejo y pone en
  `NULL` el `sesion_web` de los turnos de esa antigüedad.
- **Apagado por defecto**, con dos llaves: `VITE_EMBUDO_WEB` al compilar el frontend y `EMBUDO_WEB_HABILITADO` en turnos. Con el
  servidor apagado, la ruta responde 204 sin guardar nada y las reservas no guardan la sesión.

**Permisos de la Parte 4B.** Son dos, separados, y ninguno condiciona el uso de la app (ver "Criterio legal", pregunta 5):

| Permiso | Dónde se pide | Qué habilita | Sin él |
|---|---|---|---|
| Navegación | Aviso en el sitio, con "Aceptar" y "Rechazar" del mismo tamaño | Los tres eventos del navegador, sin saber quién es | No se crea la sesión ni sale ningún pedido |
| Análisis | Casilla aparte y sin marcar al registrarse, y en Mi Cuenta | Vincular la sesión con el turno, guardar `turno_reservado` y `pago_realizado`, y entrar en la exportación fila por fila | El turno solo cuenta en los totales |

- El permiso de análisis se pide a la cuenta porque hay que poder probar quién lo dio; el aviso del sitio no lo permite. A quienes ya
  tienen cuenta se les ofrece en Mi Cuenta y con un aviso en la app que se puede cerrar.
- Texto propuesto: "Permito que Tranqui use los datos de mis turnos y pagos (fechas, asistencia, montos y cómo llegué al sitio) para
  estadísticas y para mejorar el servicio. No incluye mi historia clínica ni lo que hablo con mi profesional. Es opcional y puedo
  cambiarlo cuando quiera en Mi Cuenta."
- **Identidad, `V5__consentimiento_analisis.sql`:** una fila por cada decisión (usuario, sí o no, versión del texto y fecha), para poder
  probarla. La última es la que vale. `UsuarioActualizadoData` suma `analisisAceptado`, opcional, y turnos lo guarda en su copia
  de la persona, igual que `emailHabilitado`. Sin el dato, es que no.
- **Si lo retira o elimina la cuenta:** turnos borra sus eventos vinculados y pone `sesion_web` en `NULL`.
- La conversión del embudo se calcula solo entre quienes dieron los dos permisos, y la pantalla lo aclara.
- El mismo PR actualiza las secciones 3, 4, 5, 6, 10 y 14 de la política: qué se mide, para qué, cuánto se guarda y que no hay
  publicidad ni terceros. La política nueva se publica al prender el embudo, no antes.

### Alternativas descartadas

- **Google Analytics u otro servicio externo:** mandaría a un tercero qué perfiles de salud mental mira cada persona, y no se
  podría cruzar con los turnos.
- **Reconstruir la historia con los eventos de la outbox:** se borran a los 7 días y no incluyen la hora de cada dato.
- **Un trigger en la base para la historia de turnos:** no sabe quién hizo el cambio ni por qué.
- **Un servicio de analítica con su base:** suma un contenedor a un VPS con poca memoria y duplica datos sensibles.
- **Una foto diaria de los horarios libres:** ocupa mucho más y se puede calcular con `agenda_historial` y los turnos.

## Orden de trabajo

| PR | Contenido | Sale con | Depende de |
|---|---|---|---|
| — | PR #151: botones de asistencia (v2.4.4, spec propia) | turnos y frontend | hecho |
| 1 | "Turnos sin marcar" y validación | turnos y frontend | PR #151 |
| 2 | Historia de turnos y medio de pago | turnos y pagos | PR #151, porque toca los mismos métodos |
| 3 | Historia de la agenda | profesionales | — |
| 4 | Horas administrativas | profesionales, gateway y frontend | PR 3, por el número de la migración |
| 5 | Permisos y embudo web (apagado) | identidad, turnos, gateway y frontend | PR 2, por el número de la migración |

Los PR 1 a 3 conviene publicarlos cuanto antes: cada día sin ellos es un día sin datos. Prender el embudo y completar los pagos
viejos son acciones aparte en producción, cada una con su aprobación explícita.

Últimas migraciones en `develop` al 2026-12-31: turnos V2, pagos V5, profesionales V4 e identidad V4. Antes de empezar hay que confirmar que los
números de esta spec sigan libres: ya hubo que correrlos una vez.

## Criterios de aceptación

**Parte 1**

- [ ] Un turno confirmado que terminó sin marcar aparece en "Turnos sin marcar"; al marcarlo sale de la lista sin recargar.
- [ ] No aparecen documentos, cancelados, pendientes de pago, futuros ni de hace más de 30 días.
- [ ] La API rechaza marcar un documento o un turno sin confirmar, y "Terminado" antes de la hora. Desmarcar siempre se puede.
- [ ] Un turno que nadie marcó sigue en `ESPERANDO`.

**Parte 2**

- [ ] Cada acción de la tabla deja una fila con el estado anterior, el nuevo, el actor y el motivo.
- [ ] Se distingue una reserva vencida, un pago abandonado y una cancelación, y se calcula con cuánta anticipación se canceló.
- [ ] Un turno vencido que se confirma por un pago tardío deja las dos filas y no se cuenta como cancelado.
- [ ] `cancelado_por` y el pago tardío siguen funcionando igual que en la v2.4.3.
- [ ] Al reprogramar quedan el horario original y el nuevo.
- [ ] Si falla el guardado del turno, tampoco queda la fila de historia, y al revés.
- [ ] `guardar(turno)` falla si cambió el estado, la asistencia o el horario.
- [ ] Un evento de pago repetido no duplica historia.
- [ ] Con un pago de más o uno menor al precio, se identifica cuál es el pago del turno.
- [ ] Un pago nuevo guarda medio, detalle, neto y hora de aprobación. Uno sin esos datos se registra igual.
- [ ] La tarea de pagos viejos se puede correr dos veces sin cambiar estados, montos ni publicar eventos.

**Parte 3**

- [ ] Después de migrar, cada profesional tiene una foto `INICIAL` igual a su agenda.
- [ ] Cambiar franjas, duración, intervalo o modalidades agrega una foto; guardar sin cambios, no.
- [ ] Un profesional nuevo tiene su foto `INICIAL` sin franjas, y otra cuando carga sus horarios.
- [ ] Se puede obtener la agenda vigente en una fecha dada, con los horarios vacíos incluidos.

**Parte 4**

- [ ] Las horas administrativas se guardan, se pueden cambiar y conservan los valores anteriores.
- [ ] Sin aceptar el aviso, o si se rechaza, no se crea la sesión ni sale ningún pedido. Se puede reservar y pagar igual.
- [ ] Sin el permiso de análisis, la reserva no guarda `sesion_web` ni los eventos del servidor. La casilla nunca viene marcada.
- [ ] Cada sí o no queda con versión y fecha. Al retirarlo o eliminar la cuenta se borra el vínculo.
- [ ] Con las llaves apagadas no sale ningún pedido del navegador y no se guarda nada.
- [ ] Con las llaves prendidas y los dos permisos, un recorrido completo deja los cinco eventos con la misma sesión, una vez cada uno.
- [ ] Las rutas nuevas están en `rutas-api.txt` y `RutasApiTest` pasa.
- [ ] Un evento, una fuente o un dispositivo fuera de la lista se rechaza con 400.
- [ ] Con la ruta caída o un `sesionWeb` inválido, se puede reservar y pagar.
- [ ] En `evento_web` no hay IP, navegador, dirección completa, mail ni nombre.
- [ ] Los eventos de más de 13 meses se borran.

**General**

- [ ] Las suites de los módulos tocados, lint y typecheck pasan, y los cambios visibles se prueban en el navegador.
- [ ] Las migraciones corren sobre una base con datos, no solo sobre una vacía.
- [ ] Ninguna tabla nueva se puede leer desde una ruta pública o de profesional, salvo sus propias horas administrativas.

## Riesgos e impacto

- **Producción:** todas las migraciones agregan tablas o columnas. El deploy y cada llave necesitan aprobación explícita.
- **Reservas y pagos:** la Parte 2 toca el guardado de cada turno. Es el cambio más delicado: un error en la historia haría fallar la
  acción. Se acepta para no perder datos en silencio y se cubre con un test por cada fila de la tabla de acciones.
- **Vuelta atrás al monolito:** mientras dure, no se registra historia. El monolito no la implementa, porque quedó solo como
  respaldo; si se usa, hay que anotar el hueco.
- **Datos incompletos:** la tasa de ausencias depende de que los profesionales marquen. La pantalla debe mostrar qué porcentaje de
  turnos tiene el dato.
- **Privacidad:** las tablas nuevas tienen ids internos, no seudónimos. Siguen siendo datos personales y no se exportan así.
- **Cuentas eliminadas:** el turno y su historia se conservan, como hoy, con la persona anonimizada. Los eventos web vinculados se
  borran.
- **Tamaño:** la historia suma unas pocas filas por turno. El embudo crece con las visitas y por eso tiene vencimiento.

## Criterio legal

Investigado el 2026-12-31 sobre los textos oficiales, por pedido del usuario. **No es un dictamen de abogado.** Se tomó siempre la
lectura más prudente. No se encontró un pronunciamiento de la AAIP sobre turnos de salud mental ni sobre analítica propia: esos dos
puntos son interpretación.

**Punto de partida.** La Ley 25.326 sigue vigente: hay proyectos de reforma, pero no se encontró ninguno sancionado. Un turno con un
psiquiatra o un psicólogo, unido a una persona, se trata como **dato sensible**, porque revela información de salud (arts. 2 y 7).

### 4. ¿Los textos actuales permiten usar turnos y pagos para análisis?

**Para totales, sí. Para analizar fila por fila, no.**

- La política ya informa el "uso agregado y no identificado individualmente" (sección 5), y la ley admite la estadística con datos
  sensibles cuando no se puede identificar a los titulares (art. 7 inc. 2; art. 28).
- La misma política dice que los datos sensibles se usan "con la única finalidad de brindar el servicio" (sección 4). Estudiar o
  predecir la conducta de cada paciente es otra finalidad (art. 4 inc. 3), y la AAIP dijo que usar información de un paciente con
  fines incompatibles con su tratamiento requiere su consentimiento.
- Ese consentimiento tiene que ser libre, expreso e informado, y figurar "en forma expresa y destacada" si va junto a otras
  declaraciones (art. 5). El "acepto los términos" actual no alcanza.
- **Registrar** los datos de las Partes 1 a 3 no necesita un permiso nuevo: son datos de la relación contractual y sirven para operar
  turnos, cobros y reclamos (art. 5 inc. 2.d). Sí hay que informarlos (art. 6); por eso el PR 2 amplía la política.

### 5. ¿Medir la navegación requiere consentimiento o alcanza con informar?

**Se pide consentimiento previo.** Para vincularla con un turno es necesario: une la navegación con un dato sensible y no hace falta
para prestar el servicio. Para la navegación sin vincular, la ley no nombra las cookies ni la analítica; se pide igual, porque la
página que se mira ya sugiere un interés en salud mental y hoy prometemos no medir. El que lo da tiene que poder identificarse
(Res. AAIP 4/2019, criterio 5) y puede retirarlo cuando quiera (Decreto 1558/2001, art. 5). De ahí salen los dos permisos.

### 6. ¿Se puede exportar una fila por turno con seudónimos? ¿Quién accede?

**Sí, solo con los turnos de quienes dieron el permiso de análisis, y para uso interno.** Mientras exista la clave, los seudónimos
siguen siendo datos personales: solo dejan de serlo si identificar a la persona exige medios desproporcionados (criterio 3).

Reglas para la spec de la pantalla y la exportación:

1. **La pantalla y la exportación común muestran totales** de todos los turnos. Un grupo con menos de 10 pacientes no se muestra. El
   número es decisión nuestra; la ley no fija uno.
2. **La exportación fila por fila** incluye solo a mayores de 18 con el permiso vigente. No entran los pacientes que cargó el
   profesional y no tienen cuenta. El profesional también tiene que aceptarlo, porque con pocos profesionales el seudónimo se adivina.
3. **Accede solo el administrador**, con su cuenta. Cada descarga queda registrada: quién, cuándo, qué período y para qué. El archivo
   va cifrado y se borra a los 90 días (plazo propuesto).
4. **La clave de los seudónimos** queda en el servidor, fuera de la exportación y del panel.
5. **No sale a terceros.** Pasarlo a un analista externo, a una planilla en la nube o a una IA es una cesión o una prestación con
   contrato (arts. 11 y 25), y puede ser una transferencia internacional (art. 12). Se decide caso por caso.
6. **No se toman decisiones automáticas sobre un paciente** (negarle un turno, pedirle seña) a partir de estos datos.

El primer proyecto (tasa de ausencias y plata perdida) **se puede hacer con totales**, sin esperar permisos. Predecir el riesgo de cada
turno necesita filas con permiso.

### Pendientes que no resuelve el código

- Revisión de un abogado antes de **prender el embudo** y de **habilitar la exportación fila por fila**. No frena las Partes 1 a 3, las
  horas administrativas ni los totales.

### Fuentes

- [Ley 25.326](https://www.argentina.gob.ar/normativa/nacional/64790/texto) y [Decreto 1558/2001](https://www.argentina.gob.ar/normativa/nacional/norma-70368/texto)
- [Resolución AAIP 4/2019, criterios orientadores](https://argentina.gob.ar/normativa/318874_res4AAIP_pdf/archivo)
- [Resolución AAIP 47/2018, medidas de seguridad recomendadas](https://www.argentina.gob.ar/normativa/nacional/norma-312662/texto)
- [AAIP, tratamiento de datos de salud (2020)](https://www.argentina.gob.ar/noticias/tratamiento-de-datos-personales-ante-el-coronavirus)
- [Estado de la reforma (sitio de uno de los proyectos)](https://leydedatospersonales.tech/)

## Decisiones

Respondidas por el usuario el 2026-12-31:

1. "Turnos sin marcar" va en Inicio, con los últimos 30 días.
2. Los pagos viejos se completan consultando a Mercado Pago, después de publicar el PR 2. Correrlo en producción necesita su OK.
3. Los eventos web se guardan 13 meses.

Las preguntas 4 a 6 las delegó: valen las respuestas de "Criterio legal".

## Resultado (completar al cerrar)

Implementada el 2026-12-31, sin deploy. Falta anotar la fecha de deploy de cada parte: desde ahí cada dato es confiable.

| Parte | PR | Se mergea después de |
|---|---|---|
| 1. Turnos sin marcar | #155 | — |
| 2. Historia de turnos y medio de pago | #156 | #155 |
| 3. Historia de la agenda | #157 | — |
| 4A. Horas administrativas | #158 | #157 |
| 4B. Permisos y embudo web, apagado | rama `feature/full-embudo-web` | #156 |

Precisiones de la 4B:

- Lo que pasa antes de responder el aviso del sitio queda en memoria: se manda si la persona acepta y se descarta si rechaza.
- La decisión sobre la navegación se guarda en `localStorage` y se cambia en la sección 14 de la política.
- Los profesionales tienen el permiso de análisis en Configuración, con el texto adaptado. Solo se vincula al embudo la reserva que hace un
  paciente con su sesión.
- La casilla del registro se guarda al confirmar el mail, cuando la cuenta empieza a existir.
- Falta en producción, cada cosa con su OK: publicar, completar los pagos viejos (`PAGOS_COMPLETAR_MEDIO`) y prender el embudo
  (`docs/entornos/produccion.md`), que además espera la revisión de un abogado.

| Dato | Confiable desde |
|---|---|
| Duración | deploy de la v2.3.4 |
| `cancelado_por` | deploy de la v2.4.0 |
| Asistencia | deploy del PR #151 (pendiente) |
