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
    setSelected(null) // sin esto se ve la consulta anterior hasta que carga la nueva
    setView('detail')
    api.getTicket(id)
      .then((res: any) => setSelected(res))
      .catch((err: any) => {
        console.error('Error al cargar el ticket:', err)
        showAlert('No se pudo abrir la consulta.', 'error')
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
      showAlert('Consulta enviada. Te vamos a avisar por mail cuando te respondan.', 'success')
      setAsunto('')
      setMensaje('')
      cargarLista()
      abrirDetalle(nuevo.id)
    } catch (err: any) {
      showAlert(err.message || 'No se pudo enviar la consulta.', 'error')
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

  const volverALista = () => {
    setView('list')
    cargarLista()
  }
  const estado = view === 'detail' && selected ? ESTADO_LABEL[selected.estado] || { label: selected.estado, cls: 'badge--neutral' } : null

  return (
    <div className="dialogo-fondo dialogo-fondo--hoja">
      <div className="hoja tickets" role="dialog" aria-modal="true" aria-labelledby="tickets-titulo">
        <div className="hoja__cabecera tickets__cabecera">
          {view !== 'list' && (
            <button type="button" onClick={volverALista} className="hoja__cerrar" aria-label="Volver a mis consultas"><Icon.ArrowLeft /></button>
          )}
          <div className="tickets__titulos">
            <h3 className="dialogo__titulo" id="tickets-titulo">
              {view === 'detail' ? selected?.asunto ?? 'Consulta' : view === 'new' ? 'Nueva consulta' : 'Soporte'}
            </h3>
            {estado ? <span className={`badge ${estado.cls}`}>{estado.label}</span> : (
              <p className="dialogo__texto">
                {view === 'new' ? 'Te respondemos por acá y te avisamos por mail.' : view === 'list' ? 'Tus consultas y nuestras respuestas.' : ''}
              </p>
            )}
          </div>
          <button type="button" onClick={onClose} className="hoja__cerrar" aria-label="Cerrar"><IconClose /></button>
        </div>

        {view === 'list' && (loading ? (
          <div className="panel-cargando tickets__cuerpo" role="status" aria-label="Cargando"><div className="checkout-spinner" /></div>
        ) : tickets.length === 0 ? (
          <div className="tickets__cuerpo tickets__vacio">
            <span className="dialogo__icono dialogo__icono--exito"><Icon.MessageCircle size={22} /></span>
            <h4 className="dialogo__titulo">¿En qué te ayudamos?</h4>
            <p className="dialogo__texto">Contanos tu duda o el problema que tuviste. Vas a ver la respuesta acá mismo.</p>
            <button type="button" className="btn btn--primary" onClick={() => setView('new')}>Escribir a soporte</button>
          </div>
        ) : (
          <>
            <div className="tickets__cuerpo tickets__lista">
              {tickets.map((t) => {
                const e = ESTADO_LABEL[t.estado] || { label: t.estado, cls: 'badge--neutral' }
                return (
                  <button type="button" key={t.id} onClick={() => abrirDetalle(t.id)} className="tickets__item">
                    <span className="tickets__item-cabecera">
                      <strong className="texto-sm-fuerte">{t.asunto}</strong>
                      <span className={`badge ${e.cls}`}>{e.label}</span>
                    </span>
                    {t.ultimoMensaje && <span className="tickets__ultimo">{t.ultimoMensaje}</span>}
                    <span className="tickets__fecha">{formatFecha(t.fechaActualizacion)}</span>
                  </button>
                )
              })}
            </div>
            <div className="hoja__pie">
              <button type="button" className="btn btn--primary" onClick={() => setView('new')}>Nueva consulta</button>
            </div>
          </>
        ))}

        {view === 'new' && (
          <form className="tickets__form" onSubmit={(e) => { e.preventDefault(); handleCrearTicket() }}>
            <div className="tickets__cuerpo pila pila--3">
              <div>
                <label className="form-label" htmlFor="ticket-asunto">Asunto</label>
                <input id="ticket-asunto" className="form-input" value={asunto} onChange={(e) => setAsunto(e.target.value)} placeholder="Ej: Problema con un pago" />
              </div>
              <div>
                <label className="form-label" htmlFor="ticket-mensaje">Mensaje</label>
                <textarea id="ticket-mensaje" className="form-input textarea-vertical" value={mensaje} onChange={(e) => setMensaje(e.target.value)} rows={5} placeholder="Contanos qué pasó o qué necesitás" />
              </div>
            </div>
            <div className="hoja__pie">
              <button type="button" className="btn btn--secondary" onClick={volverALista}>Cancelar</button>
              <button type="submit" className="btn btn--primary" disabled={sending}>{sending ? 'Enviando...' : 'Enviar'}</button>
            </div>
          </form>
        )}

        {view === 'detail' && !selected && (
          <div className="panel-cargando tickets__cuerpo" role="status" aria-label="Cargando"><div className="checkout-spinner" /></div>
        )}

        {view === 'detail' && selected && (
          <>
            <div className="tickets__cuerpo tickets__mensajes">
              {selected.mensajes.map((m: any) => (
                <div key={m.id} className={`chat-mensaje${m.deAdmin ? '' : ' chat-mensaje--mio'}`}>
                  <div className="chat-mensaje__autor">
                    {m.deAdmin ? `Soporte · ${m.autorNombre}` : 'Vos'} · {formatFecha(m.fechaEnvio)}
                  </div>
                  <div className="chat-mensaje__texto">{m.contenido}</div>
                </div>
              ))}
              <div ref={messagesEndRef} />
            </div>
            <form className="hoja__pie tickets__responder" onSubmit={(e) => { e.preventDefault(); if (!sending) handleResponder() }}>
              {selected.estado === 'RESUELTO' && (
                <p className="nota tickets__resuelto">Esta consulta está resuelta. Si escribís un mensaje, se vuelve a abrir.</p>
              )}
              <input
                className="form-input chat-reply-input crece"
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                placeholder="Escribí tu mensaje"
                aria-label="Mensaje"
              />
              <button type="submit" className="btn btn--primary" disabled={sending || !reply.trim()}>
                {selected.estado === 'RESUELTO' ? 'Reabrir' : 'Enviar'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  )
}
