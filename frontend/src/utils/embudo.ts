import { api } from '../api/api'
import { EMBUDO_WEB } from '../constants/features'
import { estaEnDemo } from '../demo/modoDemo'

/**
 * Embudo del sitio: visita, perfil visto y clic en reservar. Sin aceptar el aviso no se crea la sesión ni sale ningún
 * pedido. La sesión es un UUID al azar que dura lo que la pestaña. Nada de esto muestra errores ni frena una reserva.
 */
export type EventoWeb = 'visita' | 'perfil_visto' | 'clic_reservar'

const CLAVE_DECISION = 'tranqui_medicion'
const CLAVE_SESION = 'tranqui_sesion_web'

interface Sesion { id: string; fuente: string; campania?: string; enviados: string[] }

// Se leen al cargar: navegar dentro del sitio borra los parámetros de la dirección.
const entrada = { consulta: window.location.search, origen: document.referrer }

// Lo que pasó antes de que la persona decida: queda en memoria y se manda solo si acepta.
let pendientes: Array<[EventoWeb, number | undefined]> = []

const FUENTES: Array<[string, RegExp]> = [
  ['google', /(^|\.)google(\.|$)/],
  ['instagram', /(^|\.)(instagram(\.|$)|ig$)/],
  ['facebook', /(^|\.)(facebook(\.|$)|fb(\.|$))/],
  ['whatsapp', /(^|\.)(whatsapp(\.|$)|wa(\.|$))/],
  ['mercadopago', /(^|\.)(mercadopago|mercadolibre)(\.|$)/],
]

export function fuenteDe(consulta: string, origen: string): string {
  const utm = new URLSearchParams(consulta).get('utm_source')?.trim().toLowerCase()
  let host = utm
  if (!host) {
    try { host = new URL(origen).hostname } catch { return 'directo' }
    if (host === window.location.hostname) return 'directo'
  }
  return FUENTES.find(([, patron]) => patron.test(host))?.[0] ?? 'otro'
}

export function campaniaDe(consulta: string): string | undefined {
  const campania = new URLSearchParams(consulta).get('utm_campaign') ?? ''
  return /^[A-Za-z0-9_-]{1,60}$/.test(campania) ? campania : undefined
}

/** Las tabletas cuentan como celular. */
const dispositivo = () => (window.matchMedia?.('(pointer: coarse)').matches ? 'celular' : 'computadora')

export function decisionMedicion(): 'si' | 'no' | null {
  try {
    const valor = localStorage.getItem(CLAVE_DECISION)
    return valor === 'si' || valor === 'no' ? valor : null
  } catch { return null }
}

/** No se mide a profesionales, administradores, la demo ni navegadores automatizados. */
export function seMide(usuario: { rol?: string } | null | undefined): boolean {
  return EMBUDO_WEB && !estaEnDemo() && !navigator.webdriver && (!usuario || usuario.rol === 'PACIENTE')
}

function leerSesion(): Sesion | null {
  try { return JSON.parse(sessionStorage.getItem(CLAVE_SESION) ?? 'null') } catch { return null }
}

/** La sesión para la reserva, si existe. */
export function sesionWeb(): string | undefined {
  return EMBUDO_WEB && decisionMedicion() === 'si' ? leerSesion()?.id : undefined
}

export function registrarEvento(evento: EventoWeb, usuario: { rol?: string } | null | undefined, profesionalId?: number) {
  if (!seMide(usuario)) return
  const decision = decisionMedicion()
  if (decision === null) pendientes.push([evento, profesionalId])
  if (decision !== 'si') return
  try {
    const sesion = leerSesion() ?? { id: crypto.randomUUID(), fuente: fuenteDe(entrada.consulta, entrada.origen), campania: campaniaDe(entrada.consulta), enviados: [] }
    const clave = `${evento}:${profesionalId ?? ''}`
    if (sesion.enviados.includes(clave)) return
    sessionStorage.setItem(CLAVE_SESION, JSON.stringify({ ...sesion, enviados: [...sesion.enviados, clave] }))
    api.registrarEventoWeb({ sesion: sesion.id, evento, profesionalId, fuente: sesion.fuente, campania: sesion.campania, dispositivo: dispositivo() })
      .catch(() => { /* perder un evento no importa */ })
  } catch { /* sin almacenamiento o sin randomUUID no se mide */ }
}

export function decidirMedicion(acepta: boolean) {
  try {
    localStorage.setItem(CLAVE_DECISION, acepta ? 'si' : 'no')
    if (!acepta) sessionStorage.removeItem(CLAVE_SESION)
  } catch { /* sin almacenamiento no se mide */ }
  const anteriores = pendientes
  pendientes = []
  if (acepta) anteriores.forEach(([evento, profesionalId]) => registrarEvento(evento, null, profesionalId))
}
