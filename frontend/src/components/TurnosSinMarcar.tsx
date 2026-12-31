import { useState } from 'react'
import { Icon } from './Icon'
import { textoAsistencia } from '../constants/asistencia'
import { formatDateDDMMYYYY } from '../utils/dashboardHelpers'

const DIAS = 30
const POR_VEZ = 5
const OPCIONES = [
  { valor: 'AUSENTE', Icono: Icon.X, clase: 'ausente' },
  { valor: 'COMPLETADA', Icono: Icon.Check, clase: 'terminado' },
]

type Turno = {
  id: number; fecha: string; hour: string; patientName: string
  status?: string; ocupaAgenda?: boolean; attendanceStatus?: string | null
}

/** Turnos de agenda confirmados que ya terminaron, de los últimos 30 días, sin la asistencia marcada. */
export default function TurnosSinMarcar({ turnos, ahora, duracionMinutos, onMarcar }: {
  turnos: Turno[]
  ahora: Date
  duracionMinutos: number
  onMarcar: (id: number, asistencia: string) => Promise<void>
}) {
  const [guardando, setGuardando] = useState<number[]>([])
  const [visibles, setVisibles] = useState(POR_VEZ)

  const pendientes = turnos
    .filter(t => {
      if (t.ocupaAgenda === false || (t.status !== 'confirmed' && t.status !== 'completed')) return false
      if (t.attendanceStatus && t.attendanceStatus !== 'ESPERANDO') return false
      // Los turnos son en hora de Argentina (UTC-3 todo el año), esté donde esté el navegador.
      const minutos = (ahora.getTime() - new Date(`${t.fecha}T${t.hour}-03:00`).getTime()) / 60000
      return minutos >= duracionMinutos && minutos <= DIAS * 24 * 60
    })
    .sort((a, b) => `${b.fecha} ${b.hour}`.localeCompare(`${a.fecha} ${a.hour}`))

  if (pendientes.length === 0) return null

  const marcar = async (id: number, valor: string) => {
    if (guardando.includes(id)) return
    setGuardando(ids => [...ids, id])
    try {
      await onMarcar(id, valor)
    } catch {
      // El motivo lo muestra quien guarda; el turno sigue en la lista.
    } finally {
      setGuardando(ids => ids.filter(i => i !== id))
    }
  }

  return (
    <section className="card sin-marcar" aria-labelledby="sin-marcar-titulo">
      <h2 className="card__title" id="sin-marcar-titulo">Turnos sin marcar ({pendientes.length})</h2>
      <p className="card__subtitle">Contanos si el paciente vino. Si te equivocás, lo corregís desde la ficha del turno.</p>
      <ul className="sin-marcar__lista" role="list">
        {pendientes.slice(0, visibles).map(t => (
          <li key={t.id} className="sin-marcar__turno" aria-busy={guardando.includes(t.id)}>
            <div>
              <strong>{t.patientName}</strong>
              <span>{formatDateDDMMYYYY(t.fecha)} · {t.hour} hs</span>
            </div>
            <div className="sin-marcar__opciones">
              {OPCIONES.map(({ valor, Icono, clase }) => (
                <button
                  key={valor}
                  type="button"
                  className={`asistencia__opcion asistencia__opcion--${clase}`}
                  aria-disabled={guardando.includes(t.id)}
                  aria-label={`${textoAsistencia(valor)}: ${t.patientName}, ${formatDateDDMMYYYY(t.fecha)} a las ${t.hour}`}
                  onClick={() => marcar(t.id, valor)}
                >
                  <Icono size={18} /> {textoAsistencia(valor)}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
      {pendientes.length > visibles && (
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setVisibles(v => v + POR_VEZ)}>Ver más</button>
      )}
    </section>
  )
}
