import { useState } from 'react'
import { Icon } from './Icon'
import { textoAsistencia } from '../constants/asistencia'
import { formatDateDDMMYYYY } from '../utils/dashboardHelpers'

const OPCIONES = [
  { valor: 'LLEGO', Icono: Icon.User },
  { valor: 'AUSENTE', Icono: Icon.X },
  { valor: 'COMPLETADA', Icono: Icon.Check },
]

/** Sección "Asistencia" de la ficha del turno. `onMarcar` falla si no se guardó; el motivo lo muestra quien guarda. */
export default function AsistenciaTurno({ turno, ahora, onMarcar }: {
  turno: { fecha: string; hour: string; attendanceStatus?: string }
  ahora: Date
  onMarcar: (asistencia: string) => Promise<void>
}) {
  const [guardando, setGuardando] = useState<string | null>(null)
  const actual = guardando ?? turno.attendanceStatus
  // Los turnos son en hora de Argentina (UTC-3 todo el año), esté donde esté el navegador.
  const empezo = ahora >= new Date(`${turno.fecha}T${turno.hour}-03:00`)

  const marcar = async (valor: string) => {
    if (guardando) return
    setGuardando(valor === actual ? 'ESPERANDO' : valor)
    try {
      await onMarcar(valor === actual ? 'ESPERANDO' : valor)
    } catch {
      // Al dejar de guardar vuelve a verse lo anterior.
    } finally {
      setGuardando(null)
    }
  }

  return (
    <div>
      <span className="ficha__seccion" id="ficha-asistencia-titulo">Asistencia</span>
      <div className="ficha__caja">
        <div className="segmentado ficha__asistencia" role="group" aria-labelledby="ficha-asistencia-titulo" aria-busy={!!guardando}>
          {OPCIONES.map(({ valor, Icono }) => (
            <button
              key={valor}
              type="button"
              className="segmentado__opcion"
              aria-pressed={actual === valor}
              // Mientras guarda no usa `disabled`: el botón perdería el foco del teclado.
              aria-disabled={!!guardando}
              disabled={!empezo && valor !== 'LLEGO' && actual !== valor}
              aria-describedby={!empezo && valor !== 'LLEGO' ? 'ficha-asistencia-desde' : undefined}
              onClick={() => marcar(valor)}
            >
              <Icono size={14} /> {textoAsistencia(valor)}
            </button>
          ))}
        </div>
        {!empezo && (
          <p className="ficha__nota" id="ficha-asistencia-desde">
            "Ausente" y "Terminado" se pueden usar desde el {formatDateDDMMYYYY(turno.fecha)} a las {turno.hour} hs.
          </p>
        )}
      </div>
    </div>
  )
}
