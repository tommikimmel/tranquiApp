import { useEffect, useRef, useState, useCallback } from 'react'
import { Client } from '@stomp/stompjs'
import SockJS from 'sockjs-client'
import { api, getBackendOrigin } from '../api/api'
import { estaEnDemo } from '../demo/modoDemo'
import { usePestanaBloqueada } from '../utils/pestanaUnica'

export interface Message {
  id?: number
  remitenteId?: number
  destinatarioId: number
  contenido: string
  fechaEnvio?: string
}

// El mismo límite que aplica el servicio de chat.
export const MAX_MENSAJE = 2000

export function useChat(activeContactId: number | null, onMessageReceived?: (msg: Message) => void) {
  const [messages, setMessages] = useState<Message[]>([])
  // En la demo no hay WebSocket: el chat está "conectado" desde el principio (ver sendMessage).
  const [connected, setConnected] = useState(() => estaEnDemo())
  // Por contacto: lo que se rechaza vuelve a la conversación donde se escribió, aunque ya se esté mirando otra.
  const [borradores, setBorradores] = useState<Record<number, string>>({})
  const [errores, setErrores] = useState<Record<number, string>>({})
  // Enviados que el servidor todavía no confirmó: el aviso de error no trae el texto.
  const sinConfirmarRef = useRef<{ destinatarioId: number; contenido: string }[]>([])
  const stompClientRef = useRef<Client | null>(null)
  const activeContactIdRef = useRef<number | null>(null)
  const onMessageReceivedRef = useRef(onMessageReceived)

  useEffect(() => {
    onMessageReceivedRef.current = onMessageReceived
  }, [onMessageReceived])

  // Keep ref up to date to avoid closures issues in message handler
  useEffect(() => {
    activeContactIdRef.current = activeContactId
  }, [activeContactId])

  // Load chat history when active contact changes
  useEffect(() => {
    if (!activeContactId) {
      setMessages([])
      return
    }

    // Guards against out-of-order responses: if the user switches contacts again
    // before this fetch resolves, a stale reply for the *previous* contact must not
    // overwrite the messages of the one now active.
    let cancelled = false
    setMessages([])
    api.getChatHistorial(activeContactId)
      .then((res: any) => {
        if (cancelled) return
        // Page<Mensaje> is returned by the backend, so we look for res.content
        if (res && res.content) {
          // Backend returns messages sorted DESC (latest first) for pagination,
          // so we reverse them to display chronologically (oldest to newest)
          const history = [...res.content].reverse().map((m: any) => ({
            id: m.id,
            remitenteId: m.remitente.id,
            destinatarioId: m.destinatario.id,
            contenido: m.contenido,
            fechaEnvio: m.fechaEnvio
          }))
          // A message can arrive over the WebSocket for this same contact while this
          // request is still in flight (appended optimistically below). Since the DB
          // snapshot this response reflects may predate that arrival, replacing the
          // array outright would make it vanish again — keep any such live arrival
          // that isn't already part of the fetched history.
          setMessages((prev) => {
            const historyIds = new Set(history.map((m) => m.id).filter((id) => id != null))
            const liveOnly = prev.filter((m) => m.id == null || !historyIds.has(m.id))
            return [...history, ...liveOnly]
          })
        }
      })
      .catch((err) => {
        if (!cancelled) console.error("Error al cargar historial de chat:", err)
      })

    return () => { cancelled = true }
  }, [activeContactId])

  const pestanaBloqueada = usePestanaBloqueada()

  // Connect to STOMP Broker
  useEffect(() => {
    // En la demo el chat no se conecta: los mensajes quedan en memoria (ver sendMessage).
    if (estaEnDemo() || pestanaBloqueada) return
    const socketUrl = `${getBackendOrigin()}/ws-tranqui`;
    const client = new Client({
      // Un SockJS nuevo en cada intento: con el mismo objeto, la reconexión (reconnectDelay) reusaba
      // un socket cerrado y nunca volvía a conectar (por ejemplo, al reiniciarse el servicio de chat).
      webSocketFactory: () => new SockJS(socketUrl, null, { withCredentials: true } as any),
      debug: (str) => {
        console.log('STOMP Debug:', str)
      },
      reconnectDelay: 5000,
      heartbeatIncoming: 4000,
      heartbeatOutgoing: 4000,
    })

    client.onConnect = () => {
      setConnected(true)
      sinConfirmarRef.current = []
      console.log('Conectado a WebSocket de Tranqui')

      // Subscribe to private user queue
      client.subscribe('/user/queue/mensajes', (stompMessage) => {
        try {
          const payload = JSON.parse(stompMessage.body)
          console.log('Mensaje WebSocket recibido:', payload)
          
          // Format message to our local interface
          const newMsg: Message = {
            id: payload.id,
            remitenteId: payload.remitenteId,
            destinatarioId: payload.destinatarioId,
            contenido: payload.contenido,
            fechaEnvio: payload.fechaEnvio
          }

          const confirmado = sinConfirmarRef.current.findIndex((m) => m.destinatarioId === newMsg.destinatarioId && m.contenido === newMsg.contenido)
          if (confirmado >= 0) sinConfirmarRef.current.splice(confirmado, 1)

          if (onMessageReceivedRef.current) {
            onMessageReceivedRef.current(newMsg)
          }

          // If the message belongs to the currently active conversation (either sent or received),
          // append it to the active messages list
          const activeContact = activeContactIdRef.current
          if (
            activeContact && 
            (newMsg.remitenteId === activeContact || newMsg.destinatarioId === activeContact)
          ) {
            setMessages((prev) => {
              // Deduplicate messages by id if present
              if (newMsg.id && prev.some((m) => m.id === newMsg.id)) {
                return prev
              }
              return [...prev, newMsg]
            })
          }
        } catch (e) {
          console.error('Error al procesar mensaje de WebSocket:', e)
        }
      })

      client.subscribe('/user/queue/errores', (stompMessage) => {
        try {
          const { destinatarioId, mensaje }: { destinatarioId: number | null; mensaje: string } = JSON.parse(stompMessage.body)
          const i = sinConfirmarRef.current.findIndex((m) => destinatarioId == null || m.destinatarioId === destinatarioId)
          const rechazado = i >= 0 ? sinConfirmarRef.current.splice(i, 1)[0] : undefined
          const contacto = destinatarioId ?? rechazado?.destinatarioId ?? activeContactIdRef.current
          if (contacto == null) return
          setErrores((prev) => ({ ...prev, [contacto]: mensaje }))
          // Si mientras tanto escribió otra cosa, se conservan las dos.
          if (rechazado) setBorradores((prev) => ({ ...prev, [contacto]: [rechazado.contenido, prev[contacto]].filter(Boolean).join(' ') }))
        } catch (e) {
          console.error('Error al procesar el aviso de error del chat:', e)
        }
      })
    }

    client.onDisconnect = () => {
      setConnected(false)
      console.log('Desconectado de WebSocket de Tranqui')
    }

    client.onStompError = (frame) => {
      console.error('Error de STOMP Broker:', frame.headers['message'])
    }

    client.activate()
    stompClientRef.current = client

    return () => {
      client.deactivate()
    }
  }, [pestanaBloqueada])

  const sendMessage = useCallback((destId: number, content: string) => {
    if (estaEnDemo()) {
      import('../demo/demoApi').then(({ guardarMensajeDemo }) => {
        const msg = guardarMensajeDemo(destId, content)
        onMessageReceivedRef.current?.(msg)
        if (activeContactIdRef.current === destId) setMessages((prev) => [...prev, msg])
      })
      return true
    }
    const client = stompClientRef.current
    if (client && client.connected) {
      const messageBody = {
        destinatarioId: destId,
        contenido: content
      }
      client.publish({
        destination: '/app/chat.enviar',
        body: JSON.stringify(messageBody)
      })
      sinConfirmarRef.current.push(messageBody)
      return true
    } else {
      console.warn('No se pudo enviar mensaje: WebSocket no conectado.')
      return false
    }
  }, [])

  const borrador = (activeContactId && borradores[activeContactId]) || ''
  const setBorrador = (texto: string) => {
    if (activeContactId) setBorradores((prev) => ({ ...prev, [activeContactId]: texto }))
  }
  const enviarBorrador = () => {
    const contenido = borrador.trim()
    if (!activeContactId || !contenido) return
    const enviado = sendMessage(activeContactId, contenido)
    if (enviado) setBorrador('')
    setErrores((prev) => ({ ...prev, [activeContactId]: enviado ? '' : 'No pudimos enviar el mensaje. Revisá tu conexión y probá de nuevo.' }))
  }

  return {
    messages,
    connected,
    sendMessage,
    borrador,
    setBorrador,
    enviarBorrador,
    error: (activeContactId && errores[activeContactId]) || ''
  }
}
