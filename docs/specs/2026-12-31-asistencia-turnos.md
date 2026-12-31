# Marcar la asistencia desde la ficha del turno

- **Estado:** aprobada por el usuario el 2026-12-31 (pidió la spec y la versión con los botones para revisarla en local).
- **Versión prevista:** v2.4.4.

## Problema

El profesional no tiene dónde marcar si el paciente vino. Los botones estaban en la ficha del turno y se quitaron el
2026-07-13 al rehacer la agenda. El servidor acepta la asistencia, Inicio la muestra y la ayuda dice que se puede marcar.
Sin ese dato, las inasistencias de las estadísticas no cuentan a quien faltó sin avisar.

## Dónde va

En la **ficha del turno** (`.hoja` de `DashboardHome`), como una sección "Asistencia" justo debajo de "Información del
Paciente": es lo primero que se busca al terminar una sesión y se ve sin bajar. A la ficha se llega desde "Próximo turno",
el calendario semanal y el detalle del día.

Rediseñado el 2026-12-31 por pedido del usuario (la primera versión, un control gris, no diferenciaba las opciones). Usa los
colores que ya existen en el sistema de diseño (`DESIGN.md`):

- título `.ficha__seccion`, como las demás secciones, y tres botones iguales (`.asistencia`) al 100 % del ancho de la ficha,
  con `aria-pressed`, ícono y texto: la diferencia no depende solo del color;
- "Llegó" en verde, "Ausente" en rojo y "Terminado" en azul, también en la píldora de Inicio y el calendario semanal;
- sin marcar, las tres en su tono suave; al elegir una, esa va en color lleno y las otras en gris; las deshabilitadas, sin color;
- 48 px de alto; en el celular, 64 px con el ícono arriba del texto.

## Reglas

1. Se ve en turnos de agenda confirmados o ya pasados. No se ve en documentos, pendientes de pago ni cancelados.
2. Opciones: **Llegó** (`LLEGO`), **Ausente** (`AUSENTE`) y **Terminado** (`COMPLETADA`).
3. "Llegó" se puede usar siempre. "Ausente" y "Terminado", desde la hora de inicio del turno; antes están deshabilitadas y un
   texto dice desde cuándo se pueden usar.
4. Tocar la opción marcada la desmarca (`ESPERANDO`). Se puede corregir en cualquier momento, sin confirmación.
5. La ficha queda abierta y muestra lo guardado. Mientras guarda no se puede tocar de nuevo. Si falla, vuelve a lo anterior y
   se ve el motivo que da el servidor.
6. Inicio, el calendario y las estadísticas se actualizan sin recargar la página.
7. Marcar la asistencia no cambia el pago, no cancela el turno y no le avisa al paciente.
8. Los textos son los mismos en todas las pantallas: "Sin marcar", "Llegó", "Ausente", "Terminado". Nunca el código interno.

## Relacionado

- Detalle del día: un turno pasado marcado ausente dice "Ausente", no "Atendido".
- Reprogramar un turno borra la asistencia marcada: la fecha nueva empieza "Sin marcar".
- Datos de la demo: usan `PRESENTE`, que no es un valor válido; pasan a `COMPLETADA`.

## Fuera de alcance

- Marcar la asistencia de forma automática o desde el paciente, y cobrar o devolver por una inasistencia.

## Criterios de aceptación

- [ ] En la ficha de un turno que ya empezó se puede marcar cada opción, cambiarla y desmarcarla; al volver a abrirla sigue.
- [ ] En un turno futuro solo se puede usar "Llegó".
- [ ] No aparece en documentos, pendientes de pago ni cancelados.
- [ ] Marcar "Ausente" suma una inasistencia y desmarcarlo la resta, sin recargar.
- [ ] No sale ningún mail ni notificación al marcar, y el pago no cambia.
- [ ] Un error del servidor se ve y la ficha vuelve a lo anterior.
- [ ] Se ve bien en escritorio y a 375 px, con teclado y con lector de pantalla.

## Cómo quedó

- Sección nueva `AsistenciaTurno.tsx`, con los textos compartidos en `constants/asistencia.ts`.
- La hora de inicio se compara en hora de Argentina (UTC-3), aunque el navegador esté en otra zona.
- Si un turno que todavía no empezó ya tiene marcado "Ausente" o "Terminado", esa opción queda habilitada para poder desmarcarla.
- En la demo las estadísticas son fijas: marcar "Ausente" ahí no cambia el número de inasistencias.
- Verificado en la demo, en escritorio y a 375 px. Falta probarlo con el stack completo (inasistencias y ausencia de mails) y con un lector de pantalla.
