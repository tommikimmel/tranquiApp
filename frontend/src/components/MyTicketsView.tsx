import { useState, useEffect, useRef } from 'react'
import { Icon } from './Icon'
import { api } from '../api/api'
import { useAlert } from '../context/AlertContext'

function IconClose({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" width={size} height={size} aria-hidden="true">
      <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  )
}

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

// "Mis Tickets" — reemplaza el viejo ComplaintModal ("Quejas y Soporte", que solo mandaba un
// mail fijo sin poder ver la respuesta). Mismo componente para paciente y profesional: ambos
// abren tickets con el mismo shape, solo cambia desde dónde se monta (LandingPage / App.tsx).
export default function MyTicketsView({ onClose }: { onClose: () => void }) {
  const { showAlert } = useAlert()
  const [view, setView] = useState<'list' | 'new' | 'detail'>('list')
  const [loading, setLoading] = useState(true)
  const [tickets, setTickets] = useState<any[]>([])
  const [selected, setSelected] = useState<any | null>(null)
  const [asunto, setAsunto] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [reply, setReply] = useState('')
  const [sending, setSending] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement | null>(null)

  const cargarLista = () => {
    setLoading(true)
    api.getMisTickets()
      .then((res: any) => setTickets(Array.isArray(res) ? res : []))
      .catch((err: any) => console.error('Error al cargar tickets:', err))
      .finally(() => setLoading(false))
  }

  useEffect(() => { cargarLista() }, [])

  const abrirDetalle = (id: number) => {
    setView('detail')
    api.getTicket(id)
      .then((res: any) => setSelected(res))
      .catch((err: any) => {
        console.error('Error al cargar el ticket:', err)
        showAlert('No se pudo abrir el ticket.', 'error')
        setView('list')
      })
  }

  // Sin WebSocket dedicado para el chat de tickets (reutiliza el canal general de
  // notificaciones para avisar in-app/mail) — este poll liviano mientras el detalle está
  // abierto es lo que le da la sensación de "en vivo" a la respuesta de soporte.
  useEffect(() => {
    if (view !== 'detail' || !selected?.id) return
    const interval = setInterval(() => {
      api.getTicket(selected.id).then((res: any) => setSelected(res)).catch(() => {})
    }, 8000)
    return () => clearInterval(interval)
  }, [view, selected?.id])

  useEffect(() => {
    if (view === 'detail') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [selected?.mensajes, view])

  const handleCrearTicket = async () => {
    if (!asunto.trim() || !mensaje.trim()) {
      showAlert('Completá el asunto y el mensaje.', 'error')
      return
    }
    setSending(true)
    try {
      const nuevo: any = await api.crearTicket({ asunto: asunto.trim(), mensaje: mensaje.trim() })
      showAlert('Ticket enviado. Te vamos a avisar por mail cuando te respondan.', 'success')
      setAsunto('')
      setMensaje('')
      cargarLista()
      abrirDetalle(nuevo.id)
    } catch (err: any) {
      showAlert(err.message || 'No se pudo crear el ticket.', 'error')
    } finally {
      setSending(false)
    }
  }

  const handleResponder = async () => {
    if (!reply.trim() || !selected) return
    setSending(true)
    try {
      const actualizado = await api.responderTicket(selected.id, reply.trim())
      setSelected(actualizado)
      setReply('')
    } catch (err: any) {
      showAlert(err.message || 'No se pudo enviar el mensaje.', 'error')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="dialogo-fondo">
      <div className="mobile-modal-card tickets" role="dialog" aria-modal="true" aria-labelledby="tickets-titulo">
        <div className="modal-form__cabecera">
          <h3 className="dialogo__titulo" id="tickets-titulo">
            {view === 'detail' && selected ? selected.asunto : view === 'new' ? 'Nuevo ticket' : 'Mis Tickets'}
          </h3>
          <button onClick={onClose} className="hoja__cerrar mobile-modal-close" aria-label="Cerrar"><IconClose /></button>
        </div>

        {view === 'list' && (
          <>
            <button
              type="button"
              className="btn btn--primary btn--sm alinear-inicio"
              onClick={() => setView('new')}
            >
              + Nuevo ticket
            </button>
            {loading ? (
              <div className="panel-cargando" role="status"><div className="checkout-spinner" /></div>
            ) : tickets.length === 0 ? (
              <p className="inicio-vacio">
                No tenés tickets abiertos. Si tenés una consulta o un problema, creá uno nuevo.
              </p>
            ) : (
              <div className="tickets__lista">
                {tickets.map((t) => {
                  const e = ESTADO_LABEL[t.estado] || { label: t.estado, cls: 'badge--neutral' }
                  return (
                    <button
                      type="button"
                      key={t.id}
                      onClick={() => abrirDetalle(t.id)}
                      className="tickets__item"
                    >
                      <div className="fila-entre">
                        <strong className="texto-sm-fuerte">{t.asunto}</strong>
                        <span className={`badge ${e.cls}`}>{e.label}</span>
                      </div>
                      {t.ultimoMensaje && (
                        <div className="tickets__ultimo">
                          {t.ultimoMensaje}
                        </div>
                      )}
                      <div className="tickets__fecha">{formatFecha(t.fechaActualizacion)}</div>
                    </button>
                  )
                })}
              </div>
            )}
          </>
        )}

        {view === 'new' && (
          <div className="pila pila--3">
            <button className="btn btn--ghost btn--sm alinear-inicio" onClick={() => setView('list')}><Icon.ArrowLeft /> Volver</button>
            <div>
              <label className="form-label" htmlFor="ticket-asunto">Asunto</label>
              <input id="ticket-asunto" className="form-input" value={asunto} onChange={(e) => setAsunto(e.target.value)} placeholder="Ej: Problema con un pago" />
            </div>
            <div>
              <label className="form-label" htmlFor="ticket-mensaje">Mensaje</label>
              <textarea id="ticket-mensaje" className="form-input textarea-vertical" value={mensaje} onChange={(e) => setMensaje(e.target.value)} rows={5} placeholder="Contanos qué necesitás..." />
            </div>
            <button className="btn btn--primary" disabled={sending} onClick={handleCrearTicket}>
              {sending ? 'Enviando...' : 'Enviar ticket'}
            </button>
          </div>
        )}

        {view === 'detail' && selected && (
          <div className="tickets__detalle">
            <div className="fila-entre">
              <button className="btn btn--ghost btn--sm" onClick={() => { setView('list'); cargarLista() }}><Icon.ArrowLeft /> Volver</button>
              {(() => { const e = ESTADO_LABEL[selected.estado] || { label: selected.estado, cls: 'badge--neutral' }; return (
                <span className={`badge ${e.cls}`}>{e.label}</span>
              ) })()}
            </div>
            <div className="tickets__mensajes">
              {selected.mensajes.map((m: any) => (
                <div key={m.id} className={`chat-mensaje${m.deAdmin ? '' : ' chat-mensaje--mio'}`}>
                  <div>
                    <div className="chat-mensaje__autor">
                      {m.deAdmin ? `Soporte · ${m.autorNombre}` : 'Vos'} · {formatFecha(m.fechaEnvio)}
                    </div>
                    <div className="chat-mensaje__texto">{m.contenido}</div>
                  </div>
                </div>
              ))}
              <div ref={messagesEndRef} />
            </div>
            {selected.estado === 'RESUELTO' && (
              <p className="nota tickets__resuelto">
                Este ticket está resuelto. Si escribís un mensaje, se vuelve a abrir.
              </p>
            )}
            <div className="fila">
              <input
                className="form-input chat-reply-input crece"
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !sending) handleResponder() }}
                placeholder={selected.estado === 'RESUELTO' ? 'Reabrir con un nuevo mensaje...' : 'Escribí tu mensaje...'}
                aria-label="Mensaje"
              />
              <button className="btn btn--primary btn--sm" disabled={sending || !reply.trim()} onClick={handleResponder}>
                {selected.estado === 'RESUELTO' ? 'Reabrir' : 'Enviar'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
