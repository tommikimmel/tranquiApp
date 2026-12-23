import { useState, useEffect, useRef } from 'react'
import { api } from '../api/api'
import { useChat } from '../hooks/useChat'

export default function VisitorsView() {
  const [canales, setCanales] = useState<any[]>([])
  const [selectedCanal, setSelectedCanal] = useState<any | null>(null)
  const [inputText, setInputText] = useState('')
  const [loadingCanales, setLoadingCanales] = useState(true)

  // Real-time WebSocket hook for visitors
  const { messages, sendMessage } = useChat(selectedCanal ? selectedCanal.id : null)
  const messagesEndRef = useRef<HTMLDivElement | null>(null)

  // Fetch active visitador channels
  useEffect(() => {
    setLoadingCanales(true)
    api.getChatCanalesVisitadores()
      .then((res: any) => {
        setCanales(res || [])
      })
      .catch((err) => {
        console.error("Error al cargar canales de visitadores:", err)
      })
      .finally(() => {
        setLoadingCanales(false)
      })
  }, [])

  // Scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault()
    if (!inputText.trim() || !selectedCanal) return

    const sent = sendMessage(selectedCanal.id, inputText.trim())
    if (sent) {
      setInputText('')
    }
  }

  // Color de la píldora según el laboratorio
  const getLabBadgeClass = (lab: string) => {
    const l = (lab || '').toLowerCase()
    if (l.includes('gador')) return 'pildora pildora--azul'
    if (l.includes('roemmers')) return 'pildora pildora--violeta'
    if (l.includes('bagó') || l.includes('bago')) return 'pildora pildora--verde'
    if (l.includes('raffo')) return 'pildora pildora--rojo'
    return 'pildora'
  }

  return (
    <div className="pila pila--6">
      {/* Information Banner */}
      <div className="alert-banner alert-banner--success" role="status">
        <span className="alert-banner__icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" width={20} height={20} aria-hidden="true">
            <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" />
            <path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />
          </svg>
        </span>
        <div className="alert-banner__content">
          <div className="alert-banner__title">Canal Exclusivo para Visitadores Médicos</div>
          <div className="alert-banner__body">
            Este canal está completamente separado de tus pacientes.
            Los laboratorios asociados pueden responderte y enviarte estudios y muestras directamente aquí.
          </div>
        </div>
      </div>

      <div className="card visitors-grid">
        {/* Left Side: Reps List */}
        <div className="visitors-grid__sidebar directorio">
          <div className="directorio__cabecera">
            <h3 className="directorio__titulo">Representantes de Laboratorio</h3>
          </div>

          <div className="directorio__lista">
            {loadingCanales ? (
              <div className="directorio__estado" role="status">
                <div className="checkout-spinner" />
                Cargando representantes...
              </div>
            ) : canales.length === 0 ? (
              <div className="directorio__estado">
                No tenés conversaciones con laboratorios.
              </div>
            ) : (
              canales.map((canal) => {
                const isSelected = selectedCanal?.id === canal.id
                // For visitadores, specialty stores the laboratory name
                const labName = canal.specialty || 'Laboratorio'

                return (
                  <button
                    type="button"
                    key={canal.id}
                    onClick={() => setSelectedCanal(canal)}
                    aria-pressed={isSelected}
                    className={`directorio__fila visitador${isSelected ? ' directorio__fila--activa' : ''}`}
                  >
                    <div className="fila-entre">
                      <span className="directorio__nombre">{canal.nombre}</span>
                      <span className={getLabBadgeClass(labName)}>{labName}</span>
                    </div>
                    <span className="directorio__meta">{canal.email}</span>
                  </button>
                )
              })
            )}
          </div>
        </div>

        {/* Right Side: Chat Box */}
        <div className="chat-panel visitadores-chat">
          {selectedCanal ? (
            <>
              {/* Header */}
              <div className="patients-chat-header">
                <div>
                  <h3 className="patients-chat-header__nombre visitadores-chat__nombre">
                    {selectedCanal.nombre}
                    <span className={getLabBadgeClass(selectedCanal.specialty)}>
                      {selectedCanal.specialty || 'Laboratorio'}
                    </span>
                  </h3>
                  <span className="patients-chat-header__contacto">
                    Contacto verificado · {selectedCanal.email}
                  </span>
                </div>
              </div>

              {/* Message History */}
              <div className="chat-panel__mensajes">
                {messages.length === 0 ? (
                  <div className="chat-panel__vacio">
                    No hay mensajes anteriores.
                  </div>
                ) : (
                  messages.map((msg, index) => {
                    const isMe = msg.remitenteId !== selectedCanal.id
                    return (
                      <div
                        key={msg.id || index}
                        className={`chat-mensaje${isMe ? ' chat-mensaje--mio' : ''}`}
                      >
                        {msg.contenido}
                      </div>
                    )
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Chat Input */}
              <form onSubmit={handleSend} className="chat-panel__form">
                <input
                  type="text"
                  className="form-input chat-panel__input chat-reply-input"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder={`Responder a ${selectedCanal.nombre}...`}
                  aria-label={`Responder a ${selectedCanal.nombre}`}
                />
                <button type="submit" className="btn btn--primary">
                  Enviar
                </button>
              </form>
            </>
          ) : (
            <div className="estado-vacio-panel">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" width={48} height={48} aria-hidden="true">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" />
                <path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>
              <h3 className="estado-vacio-panel__titulo">
                Canal de Laboratorios
              </h3>
              <p className="estado-vacio-panel__texto">
                Seleccioná un visitador médico para responder sus consultas y ver novedades.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
