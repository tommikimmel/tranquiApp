import React, { useState, useEffect } from 'react'
import { useAlert } from '../context/AlertContext'
import { Icon } from './Icon'

// La agenda va de 5 a 22 h, con la fila de las 22 incluida (termina a las 23); el profesional puede achicar lo que ve (se recuerda en este navegador).
const HORA_MINIMA = 5
const HORA_MAXIMA = 22
// Los turnos se cuentan desde las 7 hacia los dos lados: con otro origen, los horarios ya guardados dejarían de coincidir y se perderían.
const HORA_ANCLA = 7
const MINIMO_HORAS_VISIBLES = 2
type HorasVisibles = { desde: number; hasta: number }
const TODAS_LAS_HORAS: HorasVisibles = { desde: HORA_MINIMA, hasta: HORA_MAXIMA }
const enHora = (h: number) => `${String(h).padStart(2, '0')}:00`
const rango = (desde: number, hasta: number) => Array.from({ length: hasta - desde + 1 }, (_, i) => desde + i)

function leerHorasVisibles(clave: string): HorasVisibles {
  try {
    const { desde, hasta } = JSON.parse(localStorage.getItem(clave) || '{}')
    const valido = Number.isInteger(desde) && Number.isInteger(hasta) && desde >= HORA_MINIMA && hasta <= HORA_MAXIMA && hasta - desde >= MINIMO_HORAS_VISIBLES
    if (valido) return { desde, hasta }
  } catch { /* sin preferencia legible, se ve todo */ }
  return TODAS_LAS_HORAS
}

type Franja = { diaSemana: number; horaInicio: string; horaFin: string }
// Un día: las franjas tal como están guardadas y los horarios marcados en la grilla. Lo que no se toca se
// guarda idéntico; solo se rearman las franjas donde el profesional agregó o quitó un horario.
type Dia = { franjas: Franja[]; marcados: Set<string> }
type Dias = { [dia: number]: Dia }

type AgendaModalidadGridHandle = {
  getDtos: () => Franja[]
  hasSlots: () => boolean
  applySlots: (dias: Dias) => void
  getSelectedSlots: () => Dias
}

const DIAS_VISIBLES = [1, 2, 3, 4, 5]
const NOMBRES_DIAS = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
const DIA_VACIO: Dia = { franjas: [], marcados: new Set() }

const toMinutes = (t: string) => {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}
const toTimeStr = (mins: number) => `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`

// Los horarios que el servidor ofrece dentro de una franja: desde su inicio, cada duración + intervalo (Horarios.bloques).
function horariosDeFranja(f: Franja, duracion: number, paso: number): string[] {
  const horarios: string[] = []
  for (let t = toMinutes(f.horaInicio); t + duracion <= toMinutes(f.horaFin); t += paso) horarios.push(toTimeStr(t))
  return horarios
}

function diasDesdeFranjas(franjas: Franja[], duracion: number, paso: number): Dias {
  const dias: Dias = {}
  franjas.forEach(({ diaSemana, horaInicio, horaFin }) => {
    const f = { diaSemana, horaInicio, horaFin }
    const dia = (dias[diaSemana] ??= { franjas: [], marcados: new Set() })
    dia.franjas.push(f)
    horariosDeFranja(f, duracion, paso).forEach((h) => dia.marcados.add(h))
  })
  return dias
}

const porInicio = (a: Franja, b: Franja) => toMinutes(a.horaInicio) - toMinutes(b.horaInicio)

// Todos los horarios que se pueden marcar ese día. Siguen a las franjas guardadas (9:00, 9:45…); sin ninguna, a HORA_ANCLA.
function horariosPosibles(franjas: Franja[], duracion: number, paso: number): string[] {
  const propios = [...new Set(franjas.flatMap((f) => horariosDeFranja(f, duracion, paso)))]
  const anclas = franjas.length > 0 ? [...franjas].sort(porInicio).map((f) => toMinutes(f.horaInicio)) : [HORA_ANCLA * 60]
  const candidatos: number[] = []
  for (let t = anclas[0] - paso; t >= HORA_MINIMA * 60; t -= paso) candidatos.push(t)
  anclas.forEach((ancla, i) => {
    const limite = anclas[i + 1] ?? (HORA_MAXIMA + 1) * 60
    for (let t = ancla; t + duracion <= limite; t += paso) if (t >= HORA_MINIMA * 60) candidatos.push(t)
  })
  const libres = candidatos.map(toTimeStr).filter((c) => !propios.some((p) => Math.abs(toMinutes(p) - toMinutes(c)) < duracion))
  return [...propios, ...libres].sort()
}

// Las franjas sin cambios: siguen marcados todos sus horarios y no se agregó otro encima.
function franjasIntactas({ franjas, marcados }: Dia, duracion: number, paso: number): Franja[] {
  const propios = new Set(franjas.flatMap((f) => horariosDeFranja(f, duracion, paso)))
  const agregados = [...marcados].filter((h) => !propios.has(h)).map(toMinutes)
  return franjas.filter((f) =>
    horariosDeFranja(f, duracion, paso).every((h) => marcados.has(h)) &&
    !agregados.some((a) => a < toMinutes(f.horaFin) && a + duracion > toMinutes(f.horaInicio)))
}

function franjasDelDia(diaSemana: number, dia: Dia, duracion: number, paso: number): Franja[] {
  const intactas = franjasIntactas(dia, duracion, paso)
  const cubiertos = new Set(intactas.flatMap((f) => horariosDeFranja(f, duracion, paso)))
  // Los horarios seguidos se juntan en una sola franja, que el servidor vuelve a dividir igual.
  const nuevas: Franja[] = []
  let ultimo = NaN
  ;[...dia.marcados].filter((h) => !cubiertos.has(h)).sort().forEach((h) => {
    const inicio = toMinutes(h)
    const horaFin = toTimeStr(inicio + duracion)
    if (inicio === ultimo + paso) nuevas[nuevas.length - 1].horaFin = horaFin
    else nuevas.push({ diaSemana, horaInicio: h, horaFin })
    ultimo = inicio
  })
  return [...intactas, ...nuevas].sort(porInicio)
}

// One weekly grid of bookable slots for a single modalidad (presencial o online). Extracted
// out of AgendaView so a médico who offers both modalidades can have two of these mounted at
// once (see AgendaView) — each keeps its own dias, but duracionTurno/intervaloTurno
// are shared settings passed down as props since they're the same underlying médico setting
// regardless of modalidad. Exposes getDtos/applySlots via ref so AgendaView's single "Guardar
// cambios" button and "copiar de la otra agenda" action can reach into whichever grid(s) are
// mounted without lifting all of dias up.
const AgendaModalidadGrid = React.forwardRef(function AgendaModalidadGrid(
  { initialAvailability, duracionTurno, intervaloTurno, horas, onCambiarHoras }: {
    initialAvailability: Franja[]
    duracionTurno: number
    intervaloTurno: number
    horas: HorasVisibles
    onCambiarHoras: (horas: HorasVisibles) => void
  },
  ref: React.Ref<AgendaModalidadGridHandle>
) {
  const paso = duracionTurno + intervaloTurno
  const weekdays = [
    { name: 'Lunes', abbr: 'Lun', num: 1 },
    { name: 'Martes', abbr: 'Mar', num: 2 },
    { name: 'Miércoles', abbr: 'Mié', num: 3 },
    { name: 'Jueves', abbr: 'Jue', num: 4 },
    { name: 'Viernes', abbr: 'Vie', num: 5 },
  ]
  // Each slot is duracionTurno minutes long; consecutive slots are spaced `paso` minutes apart. There's no
  // separate "franja horaria" editor: the grid below IS the editor.
  const [dias, setDias] = useState<Dias>(() => diasDesdeFranjas(initialAvailability, duracionTurno, paso))

  // ── Bookable-slot grid geometry ──────────────────────────────────────────
  // The grid shows `horas` (05:00–22:00 by default); los horarios de afuera se avisan más abajo.
  const GRID_START_HOUR = horas.desde
  const GRID_END_HOUR = horas.hasta + 1 // la última hora elegida también se ve
  const GRID_MINUTES = (GRID_END_HOUR - GRID_START_HOUR) * 60
  // Posiciones en % para que la grilla se adapte al alto disponible; el mínimo deja leer la hora de cada turno.
  const enPorcentaje = (mins: number) => `${(mins / GRID_MINUTES) * 100}%`
  const altoMinimo = `${Math.ceil((GRID_MINUTES / duracionTurno) * 15)}px`
  const gridHours = Array.from({ length: GRID_END_HOUR - GRID_START_HOUR }, (_, i) => GRID_START_HOUR + i)

  const esVisible = (inicio: string) => toMinutes(inicio) >= GRID_START_HOUR * 60 && toMinutes(inicio) + duracionTurno <= GRID_END_HOUR * 60

  const getDtos = (duracion = duracionTurno, cada = paso) =>
    Object.entries(dias).flatMap(([num, dia]) => franjasDelDia(Number(num), dia, duracion, cada))

  // Al cambiar duración o intervalo, las franjas quedan como estaban y se vuelven a dividir en horarios.
  const [grilla, setGrilla] = useState({ duracion: duracionTurno, paso })
  if (grilla.duracion !== duracionTurno || grilla.paso !== paso) {
    setGrilla({ duracion: duracionTurno, paso })
    setDias(diasDesdeFranjas(getDtos(grilla.duracion, grilla.paso), duracionTurno, paso))
  }

  const toggleSlot = (dayNum: number, slotStart: string) => {
    setDias((prev) => {
      const { franjas, marcados } = prev[dayNum] ?? DIA_VACIO
      const nuevos = new Set(marcados)
      if (nuevos.has(slotStart)) nuevos.delete(slotStart)
      else nuevos.add(slotStart)
      return { ...prev, [dayNum]: { franjas, marcados: nuevos } }
    })
  }

  // Franjas guardadas que la grilla no puede mostrar (fin de semana, más cortas que un turno, fuera de 5 a 23 h):
  // se conservan, se avisan y solo se borran si el profesional lo pide.
  const noMostrables = Object.values(dias).flatMap((dia) => franjasIntactas(dia, duracionTurno, paso)).filter((f) => {
    const horarios = horariosDeFranja(f, duracionTurno, paso)
    return !DIAS_VISIBLES.includes(f.diaSemana) || horarios.length === 0 ||
      horarios.some((h) => toMinutes(h) < HORA_MINIMA * 60 || toMinutes(h) + duracionTurno > (HORA_MAXIMA + 1) * 60)
  })
  const quitarFranja = (franja: Franja) => {
    setDias((prev) => ({
      ...prev,
      [franja.diaSemana]: diasDesdeFranjas(
        franjasDelDia(franja.diaSemana, prev[franja.diaSemana], duracionTurno, paso).filter((f) => f !== franja),
        duracionTurno, paso,
      )[franja.diaSemana] ?? DIA_VACIO,
    }))
  }

  // "Copiar horario a todos los días": overwrites every weekday's selection with a copy of the
  // given day's selected slots — a one-click way to avoid re-toggling the same schedule 5 times.
  // Distinct from AgendaView's "copiar de la otra agenda" (between modalidades) — this one only
  // ever touches days within THIS grid.
  const copiarDia = ({ franjas, marcados }: Dia, diaSemana: number): Dia =>
    ({ franjas: franjas.map((f) => ({ ...f, diaSemana })), marcados: new Set(marcados) })
  const copySlotsToAllDays = (dayNum: number) => {
    setDias((prev) => ({ ...prev, ...Object.fromEntries(DIAS_VISIBLES.map((d) => [d, copiarDia(prev[dayNum], d)])) }))
  }

  const cantidad = (dia: number) => dias[dia]?.marcados.size ?? 0

  // The day whose slots the "copy to all days" action would use — the first weekday (in
  // Lun→Vie order) that already has a schedule defined, defaulting to Lunes.
  const copySourceDay = weekdays.find((d) => cantidad(d.num) > 0) || weekdays[0]

  // Achicar la vista no borra horarios: los que quedan afuera se siguen ofreciendo, así que se avisa.
  const fueraDeVista = weekdays.reduce((n, d) => n + [...(dias[d.num]?.marcados ?? [])].filter((s) => !esVisible(s)).length, 0)

  React.useImperativeHandle(ref, () => ({
    getDtos: () => getDtos(),
    hasSlots: () => DIAS_VISIBLES.some((d) => (dias[d]?.franjas.length ?? 0) + cantidad(d) > 0),
    applySlots: (origen) => {
      setDias((prev) => ({ ...prev, ...Object.fromEntries(DIAS_VISIBLES.map((d) => [d, copiarDia(origen[d] ?? DIA_VACIO, d)])) }))
    },
    getSelectedSlots: () => dias,
  }))

  return (
    <>
      <div className="agenda-view-preview">
        <div className="agenda-view-preview-head">
          <div className="agenda-view-preview-title">Horarios reservables</div>
          <div className="agenda-view-horas" role="group" aria-label="Horas que se ven en la agenda">
            <span>Ver de</span>
            <select aria-label="Ver desde" value={horas.desde} onChange={(e) => onCambiarHoras({ ...horas, desde: Number(e.target.value) })}>
              {rango(HORA_MINIMA, horas.hasta - MINIMO_HORAS_VISIBLES).map((h) => <option key={h} value={h}>{enHora(h)}</option>)}
            </select>
            <span>a</span>
            <select aria-label="Ver hasta" value={horas.hasta} onChange={(e) => onCambiarHoras({ ...horas, hasta: Number(e.target.value) })}>
              {rango(horas.desde + MINIMO_HORAS_VISIBLES, HORA_MAXIMA).map((h) => <option key={h} value={h}>{enHora(h)}</option>)}
            </select>
          </div>
          {copySourceDay && cantidad(copySourceDay.num) > 0 && (
            <button type="button" className="agenda-view-copy-btn" onClick={() => copySlotsToAllDays(copySourceDay.num)}>
              Copiar horario de {copySourceDay.name} a todos los días
            </button>
          )}
          <div className="agenda-view-preview-legend">
            <span className="agenda-view-preview-legend-item">
              <span className="agenda-view-preview-legend-swatch agenda-view-preview-legend-swatch--on" /> Disponible
            </span>
            <span className="agenda-view-preview-legend-item">
              <span className="agenda-view-preview-legend-swatch" /> Clic para agregar
            </span>
          </div>
        </div>
        {fueraDeVista > 0 && (
          <div className="agenda-view-fuera" role="status">
            <span>{fueraDeVista === 1 ? 'Hay 1 horario disponible que no estás viendo.' : `Hay ${fueraDeVista} horarios disponibles que no estás viendo.`} Se siguen ofreciendo a los pacientes.</span>
            <button type="button" className="agenda-view-copy-btn" onClick={() => onCambiarHoras(TODAS_LAS_HORAS)}>Ver todo el día</button>
          </div>
        )}
        {noMostrables.map((f) => {
          const texto = `${NOMBRES_DIAS[f.diaSemana] ?? `Día ${f.diaSemana}`} de ${f.horaInicio.slice(0, 5)} a ${f.horaFin.slice(0, 5)}`
          return (
            <div key={texto} className="agenda-view-fuera" role="status">
              <span>{texto}: esta franja está guardada pero no entra completa en la grilla. Se conserva como está.</span>
              <button type="button" className="agenda-view-copy-btn" onClick={() => quitarFranja(f)} aria-label={`Quitar ${texto}`}>Quitar</button>
            </div>
          )
        })}
        <div className="agenda-view-agenda">
          <div className="agenda-view-agenda-headrow">
            <div className="agenda-view-agenda-corner" />
            <div className="agenda-view-agenda-daynames">
              {weekdays.map((day) => <div key={day.num}>{day.abbr}</div>)}
            </div>
          </div>
          <div className="agenda-view-agenda-body" style={{ '--alto-minimo': altoMinimo } as React.CSSProperties}>
            <div className="agenda-view-agenda-hours">
              {gridHours.map((h) => (
                <div key={h} className="agenda-view-agenda-hour-label" style={{ top: enPorcentaje((h - GRID_START_HOUR) * 60) }}>
                  {enHora(h)}
                </div>
              ))}
            </div>
            <div className="agenda-view-agenda-days">
              {weekdays.map((day) => {
                const { franjas, marcados: daySet } = dias[day.num] ?? DIA_VACIO
                return (
                  <div
                    key={day.num}
                    className="agenda-view-agenda-day-col"
                    style={{ backgroundSize: `100% ${enPorcentaje(60)}` }}
                  >
                    {horariosPosibles(franjas, duracionTurno, paso).filter(esVisible).map((slotStart) => {
                      const isSelected = daySet.has(slotStart)
                      return (
                        <button
                          key={slotStart}
                          type="button"
                          className={`agenda-view-agenda-slot${isSelected ? '' : ' agenda-view-agenda-slot--empty'}`}
                          style={{
                            top: enPorcentaje(toMinutes(slotStart) - GRID_START_HOUR * 60),
                            height: enPorcentaje(duracionTurno)
                          }}
                          onClick={() => toggleSlot(day.num, slotStart)}
                          aria-pressed={isSelected}
                          aria-label={`${isSelected ? 'Quitar' : 'Agregar'} horario ${slotStart} de ${day.name}`}
                        >
                          <div className="agenda-view-agenda-slot-time">{slotStart}</div>
                        </button>
                      )
                    })}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </>
  )
})

export default function AgendaView({ medicoInfo, initialAvailabilityPresencial, initialAvailabilityOnline, onSave, onSaveConfig }: {
  medicoInfo: any
  initialAvailabilityPresencial: any[]
  initialAvailabilityOnline: any[]
  onSave: (modalidad: 'PRESENCIAL' | 'ONLINE', data: any[]) => Promise<void>
  onSaveConfig: (config: { duracionTurnoMinutos: number; intervaloEntreTurnosMinutos: number }) => Promise<void>
}) {
  const { showAlert } = useAlert();

  // Same detection the backend uses (Usuario.isOfrecePresencial/isOfreceOnline): ofrecePresencial
  // defaults to false, ofreceOnline defaults to true, when the médico never set them explicitly.
  const ofrecePresencial = !!medicoInfo?.ofrecePresencial
  const ofreceOnline = medicoInfo?.ofreceOnline !== false
  const ofreceAmbasModalidades = ofrecePresencial && ofreceOnline

  // Sin intervalo por defecto: la mayoría de los médicos prefiere agenda corrida, y quien
  // quiera un colchón entre turnos lo agrega explícitamente.
  const [duracionTurno, setDuracionTurno] = useState(medicoInfo?.duracionTurnoMinutos ?? 45)
  const [intervaloTurno, setIntervaloTurno] = useState(medicoInfo?.intervaloEntreTurnosMinutos ?? 0)
  const [activeModalidad, setActiveModalidad] = useState<'PRESENCIAL' | 'ONLINE'>(ofrecePresencial ? 'PRESENCIAL' : 'ONLINE')

  // shortcut: la preferencia vive en el navegador; si la quieren igual en todos sus equipos, guardarla en el perfil.
  const claveHoras = `tranqui_agenda_horas_${medicoInfo?.id ?? ''}`
  const [horas, setHoras] = useState(() => leerHorasVisibles(claveHoras))
  const cambiarHoras = (nuevas: HorasVisibles) => {
    setHoras(nuevas)
    try { localStorage.setItem(claveHoras, JSON.stringify(nuevas)) } catch { /* sin almacenamiento, vale hasta recargar */ }
  }

  const presencialGridRef = React.useRef<AgendaModalidadGridHandle>(null)
  const onlineGridRef = React.useRef<AgendaModalidadGridHandle>(null)

  // Copies the slots already loaded into the OTHER modalidad's grid onto the currently active
  // one, in memory only — nothing is persisted until "Guardar cambios" is pressed, so it's a
  // reversible starting point rather than a permanent link between the two agendas.
  const handleCopyFromOtherAgenda = () => {
    const sourceRef = activeModalidad === 'PRESENCIAL' ? onlineGridRef : presencialGridRef
    const targetRef = activeModalidad === 'PRESENCIAL' ? presencialGridRef : onlineGridRef
    const source = sourceRef.current
    if (!source || !source.hasSlots()) return
    targetRef.current?.applySlots(source.getSelectedSlots())
  }

  // To-Do List state and hooks
  const [tasks, setTasks] = useState<{ id: string; text: string; completed: boolean; category: 'clinical' | 'admin' | 'urgent' }[]>(() => {
    try {
      const saved = localStorage.getItem('tranqui_medico_tasks');
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error("Error reading tasks from localStorage", e);
    }
    return [];
  });

  const [newTaskText, setNewTaskText] = useState('');
  const [newTaskCategory, setNewTaskCategory] = useState<'clinical' | 'admin' | 'urgent'>('clinical');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 5;

  const sortedTasks = React.useMemo(() => {
    return [...tasks].sort((a, b) => {
      if (a.category === 'urgent' && b.category !== 'urgent') return -1;
      if (a.category !== 'urgent' && b.category === 'urgent') return 1;
      return 0;
    });
  }, [tasks]);

  const totalPages = Math.ceil(sortedTasks.length / itemsPerPage);
  const validCurrentPage = Math.min(currentPage, Math.max(1, totalPages));
  const startIndex = (validCurrentPage - 1) * itemsPerPage;
  const paginatedTasks = sortedTasks.slice(startIndex, startIndex + itemsPerPage);

  // Persist tasks on change
  useEffect(() => {
    try {
      localStorage.setItem('tranqui_medico_tasks', JSON.stringify(tasks));
    } catch (e) {
      console.error("Error saving tasks to localStorage", e);
    }
  }, [tasks]);

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskText.trim()) return;
    const newTask = {
      id: String(Date.now()),
      text: newTaskText.trim(),
      completed: false,
      category: newTaskCategory,
    };
    setTasks([...tasks, newTask]);
    setNewTaskText('');
  };

  const handleToggleTask = (id: string) => {
    setTasks(tasks.map(t => t.id === id ? { ...t, completed: !t.completed } : t));
  };

  const handleDeleteTask = (id: string) => {
    setTasks(tasks.filter(t => t.id !== id));
  };

  const [saving, setSaving] = useState(false)

  const handleSave = async () => {
    setSaving(true)
    try {
      const saves: Promise<any>[] = [
        onSaveConfig({ duracionTurnoMinutos: duracionTurno, intervaloEntreTurnosMinutos: intervaloTurno })
      ]
      if (ofrecePresencial) saves.push(onSave('PRESENCIAL', presencialGridRef.current?.getDtos() || []))
      if (ofreceOnline) saves.push(onSave('ONLINE', onlineGridRef.current?.getDtos() || []))
      await Promise.all(saves)
      showAlert("Disponibilidad guardada correctamente", "success")
    } catch (err) {
      console.error(err)
      showAlert(err instanceof Error && err.message ? `Error al guardar disponibilidad: ${err.message}` : "Error al guardar disponibilidad", "error")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="agenda-view">
      {/* Weekly availability panel */}
      <div className="agenda-view-panel agenda-view-panel--availability">
        <div className="agenda-view-panel__head">
          <div>
            <div className="agenda-view-panel__title">Disponibilidad semanal</div>
            <p className="agenda-view-panel__subtitle">Definí tus franjas horarias y la duración del turno. Los horarios reservables se calculan solos.</p>
          </div>
          <button className="agenda-view-btn-primary" onClick={handleSave} disabled={saving} id="btn-save-availability">
            {saving ? 'Guardando...' : 'Guardar cambios'}
          </button>
        </div>

        <div className="agenda-view-controles">
        <div className="agenda-view-settings-row">
          <div className="agenda-view-setting">
            <label>Duración de turno</label>
            <div className="agenda-view-select-wrap">
              <select value={duracionTurno} onChange={(e) => setDuracionTurno(Number(e.target.value))}>
                <option value={15}>15 min</option>
                <option value={30}>30 min</option>
                <option value={45}>45 min</option>
                <option value={50}>50 min</option>
                <option value={60}>60 min</option>
              </select>
            </div>
          </div>
          <div className="agenda-view-setting">
            <label>Intervalo entre turnos</label>
            <div className="agenda-view-select-wrap">
              <select value={intervaloTurno} onChange={(e) => setIntervaloTurno(Number(e.target.value))}>
                <option value={0}>Sin intervalo</option>
                <option value={5}>5 min</option>
                <option value={10}>10 min</option>
                <option value={15}>15 min</option>
              </select>
            </div>
          </div>
        </div>

        {ofreceAmbasModalidades && (
          <div className="agenda-view-copy-row">
            <div className="segmentado" role="group" aria-label="Agenda">
              <button
                type="button"
                className="segmentado__opcion"
                aria-pressed={activeModalidad === 'PRESENCIAL'}
                onClick={() => setActiveModalidad('PRESENCIAL')}
              >
                Presencial
              </button>
              <button
                type="button"
                className="segmentado__opcion"
                aria-pressed={activeModalidad === 'ONLINE'}
                onClick={() => setActiveModalidad('ONLINE')}
              >
                Online
              </button>
            </div>
            <button type="button" className="agenda-view-copy-btn" onClick={handleCopyFromOtherAgenda}>
              Copiar horarios de la agenda {activeModalidad === 'PRESENCIAL' ? 'online' : 'presencial'}
            </button>
          </div>
        )}

        </div>

        {ofrecePresencial && (
          <div className="agenda-view-modalidad" style={ofreceAmbasModalidades && activeModalidad !== 'PRESENCIAL' ? { display: 'none' } : undefined}>
            <AgendaModalidadGrid
              ref={presencialGridRef}
              initialAvailability={initialAvailabilityPresencial}
              duracionTurno={duracionTurno}
              intervaloTurno={intervaloTurno}
              horas={horas}
              onCambiarHoras={cambiarHoras}
            />
          </div>
        )}
        {ofreceOnline && (
          <div className="agenda-view-modalidad" style={ofreceAmbasModalidades && activeModalidad !== 'ONLINE' ? { display: 'none' } : undefined}>
            <AgendaModalidadGrid
              ref={onlineGridRef}
              initialAvailability={initialAvailabilityOnline}
              duracionTurno={duracionTurno}
              intervaloTurno={intervaloTurno}
              horas={horas}
              onCambiarHoras={cambiarHoras}
            />
          </div>
        )}
      </div>

      {/* Notes / pendientes panel */}
      <div className="agenda-view-panel agenda-view-panel--notes">
        <div className="agenda-view-panel__head">
          <div>
            <div className="agenda-view-panel__title">Notas y pendientes</div>
            <p className="agenda-view-panel__subtitle">Recordatorios clínicos y administrativos</p>
          </div>
        </div>

        <form onSubmit={handleAddTask}>
          <div className="agenda-view-field">
            <label>Descripción de la nota</label>
            <input
              type="text"
              placeholder="Ej. Llamar a prepaga Rossi..."
              value={newTaskText}
              onChange={(e) => setNewTaskText(e.target.value)}
            />
          </div>
          <div className="agenda-view-row-inline">
            <div className="agenda-view-field agenda-view-field--crece">
              <label>Categoría</label>
              <div className="agenda-view-select-wrap">
                <select value={newTaskCategory} onChange={(e: any) => setNewTaskCategory(e.target.value)}>
                  <option value="clinical">Nota Clínica</option>
                  <option value="admin">Nota Administrativa</option>
                  <option value="urgent">Prioridad Urgente</option>
                </select>
              </div>
            </div>
            <button type="submit" className="agenda-view-btn-primary">Añadir</button>
          </div>
        </form>

        <div className="agenda-view-notes-list">
          {tasks.length === 0 ? (
            <div className="agenda-view-empty">
              <Icon.FileText size={24} />
              <p>No tenés notas pendientes.</p>
            </div>
          ) : (
            paginatedTasks.map((task) => {
              const isUrgent = task.category === 'urgent';
              const isAdmin = task.category === 'admin';
              const BadgeIcon = isUrgent ? Icon.AlertTriangle : isAdmin ? Icon.Clipboard : Icon.Activity;
              const badgeLabel = isUrgent ? 'Urgente' : isAdmin ? 'Admin' : 'Clínica';
              const categoryClass = isUrgent ? 'agenda-view-note-item--urgent' : isAdmin ? 'agenda-view-note-item--admin' : 'agenda-view-note-item--clinical';

              return (
                <div
                  key={task.id}
                  className={`agenda-view-note-item ${categoryClass} ${task.completed ? 'agenda-view-note-item--done' : ''}`}
                >
                  <input
                    type="checkbox"
                    className="agenda-view-note-check"
                    checked={task.completed}
                    onChange={() => handleToggleTask(task.id)}
                  />
                  <div className="agenda-view-note-body">
                    <span className="agenda-view-note-title">{task.text}</span>
                    <div className="agenda-view-note-meta">
                      <span className="agenda-view-note-tag"><BadgeIcon size={10} /> {badgeLabel}</span>
                    </div>
                  </div>
                  <span className="agenda-view-note-del" onClick={() => handleDeleteTask(task.id)} title="Eliminar nota">
                    <Icon.Trash size={14} />
                  </span>
                </div>
              );
            })
          )}
        </div>

        {totalPages > 1 && (
          <div className="agenda-view-pagination">
            <button
              onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
              disabled={validCurrentPage === 1}
              className="agenda-view-page-btn"
            >
              ◀ Anterior
            </button>
            <span>Página {validCurrentPage} de {totalPages}</span>
            <button
              onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
              disabled={validCurrentPage === totalPages}
              className="agenda-view-page-btn"
            >
              Siguiente ▶
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
