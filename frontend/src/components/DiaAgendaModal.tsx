import { useEffect, useRef } from 'react'
import { Icon } from './Icon'
import { TEXTOS_ASISTENCIA } from '../constants/asistencia'
import type { ExternalEvent } from '../types/dashboard'

// Turno tal como llega a DashboardHome (allAppointments): Appointment más fecha y status 'cancelled'.
export interface TurnoDelDia {
  id: string | number
  patientName: string
  hour: string
  status: string
  fecha: string
  modalidad?: 'PRESENCIAL' | 'ONLINE'
  meetLink?: string
  type?: string
  attendanceStatus?: string
}

const ESTADOS: Record<string, { texto: string; clase: string }> = {
  confirmed: { texto: 'Confirmado', clase: 'turno' },
  pending: { texto: 'Pendiente de pago', clase: 'pendiente' },
  completed: { texto: 'Atendido', clase: 'completado' },
}

const conHs = (hora: string) => (hora.includes(':') ? hora : `${hora} hs`)

function tituloDelDia(fecha: string): string {
  const [a, m, d] = fecha.split('-').map(Number)
  const texto = new Date(a, m - 1, d).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

export default function DiaAgendaModal({
  fecha, turnos, eventos, onCerrar, onVerTurno, onVerDia, onNuevoTurno,
}: {
  fecha: string
  turnos: TurnoDelDia[]
  eventos: ExternalEvent[]
  onCerrar: () => void
  onVerTurno: (turno: TurnoDelDia) => void
  onVerDia: () => void
  onNuevoTurno?: () => void
}) {
  const hoja = useRef<HTMLDivElement>(null)
  const cerrarRef = useRef(onCerrar)
  useEffect(() => { cerrarRef.current = onCerrar })

  useEffect(() => {
    const previo = document.activeElement as HTMLElement | null
    hoja.current?.focus()
    const alTeclear = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrarRef.current() }
    document.addEventListener('keydown', alTeclear)
    const overflowPrevio = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', alTeclear)
      document.body.style.overflow = overflowPrevio
      previo?.focus?.()
    }
  }, [])

  const ordenados = [...turnos].sort((x, y) => x.hour.localeCompare(y.hour))
  const eventosOrdenados = [...eventos].sort((x, y) => Number(y.allDay) - Number(x.allDay) || x.hour.localeCompare(y.hour))
  const vacio = ordenados.length === 0 && eventosOrdenados.length === 0
  const resumen = [
    ordenados.length > 0 && `${ordenados.length} ${ordenados.length === 1 ? 'turno' : 'turnos'}`,
    eventosOrdenados.length > 0 && `${eventosOrdenados.length} ${eventosOrdenados.length === 1 ? 'evento' : 'eventos'}`,
  ].filter(Boolean).join(' · ')

  return (
    <div className="dia-modal" onMouseDown={(e) => { if (e.target === e.currentTarget) onCerrar() }}>
      <div
        ref={hoja}
        className="dia-modal__hoja"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dia-modal-titulo"
        tabIndex={-1}
      >
        <header className="dia-modal__encabezado">
          <div>
            <h2 id="dia-modal-titulo" className="dia-modal__titulo">{tituloDelDia(fecha)}</h2>
            <p className="dia-modal__resumen">{vacio ? 'Sin turnos ni eventos' : resumen}</p>
          </div>
          <button type="button" className="dia-modal__cerrar" aria-label="Cerrar" onClick={onCerrar}>
            <Icon.X />
          </button>
        </header>

        <div className="dia-modal__cuerpo">
          {vacio ? (
            <p className="dia-modal__vacio">No hay nada agendado este día.</p>
          ) : (
            <ul className="dia-modal__lista" role="list">
              {ordenados.map((t) => {
                const estado = ESTADOS[t.status] ?? ESTADOS.confirmed
                const online = t.modalidad ? t.modalidad === 'ONLINE' : !!t.meetLink
                return (
                  <li key={`t-${t.id}`}>
                    <button type="button" className={`dia-modal__item dia-modal__item--${estado.clase}`} onClick={() => onVerTurno(t)}>
                      <span className="dia-modal__hora">{conHs(t.hour)}</span>
                      <span className="dia-modal__texto">
                        <span className="dia-modal__nombre">{t.patientName}</span>
                        <span className="dia-modal__detalle">
                          {online ? 'Online' : 'Presencial'} · <span className="dia-modal__estado">{t.attendanceStatus === 'AUSENTE' ? TEXTOS_ASISTENCIA.AUSENTE : estado.texto}</span>
                        </span>
                      </span>
                      <svg className="dia-modal__flecha" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="9 6 15 12 9 18" /></svg>
                    </button>
                  </li>
                )
              })}
              {eventosOrdenados.map((e) => (
                <li key={`e-${e.id}`}>
                  <div className="dia-modal__item dia-modal__item--evento">
                    <span className="dia-modal__hora">{e.allDay ? 'Todo el día' : conHs(e.hour)}</span>
                    <span className="dia-modal__texto">
                      <span className="dia-modal__nombre">{e.title}</span>
                      <span className="dia-modal__detalle">Evento de Google Calendar{!e.allDay && e.endHour ? ` · hasta ${e.endHour}` : ''}</span>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <footer className="dia-modal__pie">
          {onNuevoTurno && (
            <button type="button" className="btn btn--secondary" onClick={onNuevoTurno}>Nuevo turno</button>
          )}
          <button type="button" className="btn btn--primary" onClick={onVerDia}>Ver el día completo</button>
        </footer>
      </div>
    </div>
  )
}
