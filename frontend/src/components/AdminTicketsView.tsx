import { useState, useEffect, useRef } from 'react'
import { Icon } from './Icon'
import { api } from '../api/api'
import { useAlert } from '../context/AlertContext'

const ESTADO_LABEL: Record<string, { label: string; cls: string }> = {
  PENDIENTE: { label: 'Pendiente', cls: 'badge--warning' },
  ACTIVO: { label: 'En curso', cls: 'badge--info' },
  RESUELTO: { label: 'Resuelto', cls: 'badge--success' },
}

const formatFecha = (iso?: string) => {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return iso
  return d.toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

// Lado admin del sistema de tickets — lista todos los tickets de todos los usuarios (con quién
// lo abrió) y permite responder / cambiar el estado. El detalle y la respuesta pegan a los
// mismos endpoints /api/tickets/* que usa MyTicketsView (autorizados también para ADMIN), solo
// el listado (todos vs. propios) y el cambio de estado son exclusivos de /api/admin/tickets.
export default function AdminTicketsView() {
  const { showAlert } = useAlert()
  const [tickets, setTickets] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [filtroEstado, setFiltroEstado] = useState<'TODOS' | 'PENDIENTE' | 'ACTIVO' | 'RESUELTO'>('TODOS')
  const [selected, setSelected] = useState<any | null>(null)
  const [reply, setReply] = useState('')
  const [sending, setSending] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement | null>(null)

  const cargarLista = () => {
    setLoading(true)
    api.getAdminTickets()
      .then((res: any) => setTickets(Array.isArray(res) ? res : []))
      .catch((err: any) => console.error('Error al cargar tickets:', err))
      .finally(() => setLoading(false))
  }

  useEffect(() => { cargarLista() }, [])

  const abrirDetalle = (id: number) => {
    api.getTicket(id)
      .then((res: any) => setSelected(res))
      .catch((err: any) => {
        console.error('Error al abrir el ticket:', err)
        showAlert('No se pudo abrir el ticket.', 'error')
      })
  }

  useEffect(() => {
    if (!selected?.id) return
    const interval = setInterval(() => {
      api.getTicket(selected.id).then((res: any) => setSelected(res)).catch(() => {})
    }, 8000)
    return () => clearInterval(interval)
  }, [selected?.id])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [selected?.mensajes])

  const handleResponder = async () => {
    if (!reply.trim() || !selected) return
    setSending(true)
    try {
      const actualizado = await api.responderTicket(selected.id, reply.trim())
      setSelected(actualizado)
      setReply('')
      cargarLista()
    } catch (err: any) {
      showAlert(err.message || 'No se pudo enviar el mensaje.', 'error')
    } finally {
      setSending(false)
    }
  }

  const handleCambiarEstado = async (estado: 'PENDIENTE' | 'ACTIVO' | 'RESUELTO') => {
    if (!selected) return
    try {
      await api.cambiarEstadoTicket(selected.id, estado)
      setSelected({ ...selected, estado })
      cargarLista()
    } catch (err: any) {
      showAlert(err.message || 'No se pudo cambiar el estado.', 'error')
    }
  }

  const ticketsFiltrados = filtroEstado === 'TODOS' ? tickets : tickets.filter(t => t.estado === filtroEstado)

  return (
    <div className="card u-p-space-6 u-b-1px-solid-color-border u-r-radius-lg u-bg-color-surface u-d-flex u-fd-column u-gap-space-4">
      <div>
        <h2 className="u-m-0 u-fs-text-lg u-fw-bold u-c-color-text-primary">
          Tickets de Soporte
        </h2>
        <p className="u-m-2px-0-0-0 u-fs-text-xs u-c-color-text-secondary">
          Consultas de pacientes y profesionales. Respondé desde acá — se les avisa por mail.
        </p>
      </div>

      <div className="u-d-flex u-gap-6px u-fwr-wrap">
        {(['TODOS', 'PENDIENTE', 'ACTIVO', 'RESUELTO'] as const).map(f => (
          <button
            key={f}
            onClick={() => setFiltroEstado(f)}
            className={`btn btn--sm ${filtroEstado === f ? 'btn--primary' : 'btn--ghost'}`}
          >
            {f === 'TODOS' ? 'Todos' : ESTADO_LABEL[f].label}
          </button>
        ))}
      </div>

      <div className="ticket-columns u-d-flex u-gap-space-4 u-minh-400px u-fwr-wrap">
        {/* Lista */}
        <div className="ticket-list-panel u-flex-1-1-280px u-d-flex u-fd-column u-gap-space-2 u-maxh-520px u-ovy-auto">
          {loading ? (
            <div className="u-ta-center u-p-space-6"><div className="checkout-spinner u-m-auto" /></div>
          ) : ticketsFiltrados.length === 0 ? (
            <p className="u-ta-center u-c-color-text-secondary u-fs-text-sm u-p-space-6">
              No hay tickets{filtroEstado !== 'TODOS' ? ' en este estado' : ''}.
            </p>
          ) : (
            ticketsFiltrados.map((t) => {
              const e = ESTADO_LABEL[t.estado] || { label: t.estado, cls: 'badge--neutral' }
              const activo = selected?.id === t.id
              return (
                <button
                  type="button"
                  key={t.id}
                  onClick={() => abrirDetalle(t.id)}
                  aria-pressed={activo}
                  className={`tickets__item${activo ? ' tickets__item--activo' : ''}`}
                >
                  <div className="u-d-flex u-jc-space-between u-ai-center">
                    <strong className="u-fs-text-sm">{t.asunto}</strong>
                    <span className={`u-fs-12px badge ${e.cls}`}>{e.label}</span>
                  </div>
                  <div className="u-fs-12px u-c-color-text-secondary u-d-flex u-fd-column u-gap-2px">
                    <span className="u-fw-600 u-c-color-text-primary">
                      {t.creadorNombre} <span className="u-fw-normal u-c-color-text-secondary">({t.creadorRol === 'PSIQUIATRA' ? 'Profesional' : 'Paciente'})</span>
                    </span>
                    {t.creadorEmail && (
                      <span className="u-c-color-primary u-d-inline-flex u-ai-center u-gap-4px u-fs-12px">
                        <Icon.Mail size={12} /> <strong>{t.creadorEmail}</strong>
                      </span>
                    )}
                  </div>
                  {t.ultimoMensaje && (
                    <div className="u-fs-text-xs u-c-color-text-secondary u-ov-hidden u-tov-ellipsis u-ws-nowrap">
                      {t.ultimoMensaje}
                    </div>
                  )}
                  <div className="u-fs-12px u-c-color-text-secondary">{formatFecha(t.fechaActualizacion)}</div>
                </button>
              )
            })
          )}
        </div>

        {/* Detalle / chat */}
        <div className="ticket-detail-panel u-flex-2-1-340px u-d-flex u-fd-column u-b-1px-solid-color-border u-r-radius-md u-minh-400px u-maxh-520px">
          {!selected ? (
            <div className="u-flex-1 u-d-flex u-ai-center u-jc-center u-c-color-text-secondary u-fs-text-sm">
              Elegí un ticket para ver la conversación.
            </div>
          ) : (
            <>
              <div className="u-p-space-3-space-4 u-bb-1px-solid-color-border u-d-flex u-jc-space-between u-ai-center u-fwr-wrap u-gap-8px">
                <div>
                  <strong className="u-fs-text-sm u-d-block">{selected.asunto}</strong>
                  <div className="u-fs-12px u-c-color-text-secondary u-d-flex u-ai-center u-gap-6px u-fwr-wrap u-mt-2px">
                    <span><strong>{selected.creadorNombre}</strong> ({selected.creadorRol === 'PSIQUIATRA' ? 'Profesional' : 'Paciente'})</span>
                    {selected.creadorEmail && (
                      <a className="u-c-color-primary u-fw-bold u-td-underline u-d-inline-flex u-ai-center u-gap-4px" href={`mailto:${selected.creadorEmail}`}>
                        <Icon.Mail size={14} /> {selected.creadorEmail}
                      </a>
                    )}
                  </div>
                </div>
                <select className="u-p-4px-8px u-r-radius-sm u-b-1px-solid-color-border u-fs-12px u-fw-600 u-cur-pointer"
                  value={selected.estado}
                  onChange={(e) => handleCambiarEstado(e.target.value as any)}
                >
                  <option value="PENDIENTE">Pendiente</option>
                  <option value="ACTIVO">En curso</option>
                  <option value="RESUELTO">Resuelto</option>
                </select>
              </div>
              <div className="u-flex-1 u-ovy-auto u-d-flex u-fd-column u-gap-space-2 u-p-space-3">
                {selected.mensajes.map((m: any) => (
                  <div key={m.id} className={`chat-mensaje${m.deAdmin ? ' chat-mensaje--mio' : ''}`}>
                    <div>
                      <div className="chat-mensaje__autor">
                        {m.deAdmin ? `Vos (soporte) · ${m.autorNombre}` : m.autorNombre} · {formatFecha(m.fechaEnvio)}
                      </div>
                      <div className="chat-mensaje__texto">{m.contenido}</div>
                    </div>
                  </div>
                ))}
                <div ref={messagesEndRef} />
              </div>
              <div className="u-d-flex u-gap-space-2 u-p-space-3 u-bt-1px-solid-color-border">
                <input
                  className="form-input chat-reply-input u-flex-1"
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !sending) handleResponder() }}
                  placeholder="Responder..."
                />
                <button className="btn btn--primary btn--sm" disabled={sending || !reply.trim()} onClick={handleResponder}>
                  Enviar
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
