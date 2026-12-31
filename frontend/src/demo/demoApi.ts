/**
 * Responde en el navegador los pedidos que el panel le hace a la API mientras se está en la demo.
 * Nada llega al servidor. Lo que el visitante cambia queda en memoria hasta recargar o salir.
 *
 * Las acciones que en la vida real salen de Tranqui (mails, Mercado Pago, Google, recetas en QBI2,
 * cobros, soporte, contraseña, eliminar la cuenta) se cortan con un aviso claro.
 */
import { avisarDemo, escenarioDemo, salirDemo } from './modoDemo'
import {
  ID_MEDICO_DEMO, PLAN_CLINICO, FINANCIADORES, MEDICAMENTOS,
  crearPacientes, crearTurnos, crearPerfil, crearDisponibilidad, crearUsuario, crearMiCuenta,
  crearSuscripcion, crearEstadisticas, crearNotificaciones, crearMensajes, crearVisitadores,
  crearSeguimientos, crearInformes, fechaHoraLocal,
  crearPerfilNuevo, crearUsuarioNuevo, crearMiCuentaNueva, crearSuscripcionNueva, crearEstadisticasNuevas,
} from './datos'
import { fechaLocal } from '../utils/dashboardHelpers'

type Obj = Record<string, unknown>

function crearEstado() {
  if (escenarioDemo() === 'nueva') return crearEstadoNuevo()
  return crearEstadoCompleto()
}

function crearEstadoNuevo(): ReturnType<typeof crearEstadoCompleto> {
  return {
    ...crearEstadoCompleto(),
    nueva: true,
    usuario: crearUsuarioNuevo() as unknown as ReturnType<typeof crearEstadoCompleto>['usuario'],
    miCuenta: crearMiCuentaNueva() as Obj,
    perfil: crearPerfilNuevo() as Obj,
    disponibilidad: { ONLINE: [], PRESENCIAL: [] },
    pacientes: [],
    turnos: [],
    notificaciones: [],
    mensajes: [],
    mpConectado: false,
    googleConectado: false,
  }
}

function crearEstadoCompleto() {
  const pacientes = crearPacientes()
  return {
    nueva: false,
    usuario: crearUsuario(),
    miCuenta: crearMiCuenta() as Obj,
    perfil: crearPerfil() as Obj,
    disponibilidad: crearDisponibilidad() as Record<string, unknown[]>,
    pacientes,
    turnos: crearTurnos(pacientes),
    notificaciones: crearNotificaciones(),
    mensajes: crearMensajes(pacientes),
    seguimientos: new Map<number, Obj[]>(),
    informes: new Map<number, Obj[]>(),
    mpConectado: true,
    googleConectado: true,
    novedades: true,
    siguienteId: 980001,
  }
}

let estado = crearEstado()

/** Solo para tests: vuelve a los datos iniciales. */
export function reiniciarDemo() {
  estado = crearEstado()
  rutasDesconocidas.clear()
}

/** Rutas que el panel pidió y la demo no sabe responder. Un test exige que quede vacío. */
export const rutasDesconocidas = new Set<string>()

/** Corta una acción que en la vida real sale de Tranqui. */
class AccionBloqueada extends Error {}
function bloquear(mensaje: string): never {
  avisarDemo(mensaje)
  throw new AccionBloqueada(mensaje)
}

function cuerpo(options: RequestInit): Obj {
  const b = options.body
  if (b == null) return {}
  if (typeof b === 'string') {
    try { return JSON.parse(b) } catch { return {} }
  }
  return b as unknown as Obj
}

function turnoPorId(id: string) {
  return estado.turnos.find(t => String(t.id) === id)
}

function listaPorPaciente(mapa: Map<number, Obj[]>, id: number, crear: (id: number) => Obj[]) {
  if (!mapa.has(id)) mapa.set(id, crear(id))
  return mapa.get(id)!
}

function canales() {
  return estado.pacientes
    .map(p => {
      const suyos = estado.mensajes.filter(m =>
        (m.remitente as Obj).id === p.id || (m.destinatario as Obj).id === p.id)
      if (suyos.length === 0) return null
      const ultimo = suyos[suyos.length - 1]
      const sinLeer = suyos.filter(m => (m.remitente as Obj).id === p.id && !m.leido).length
      return { id: p.id, nombre: `${p.nombre} ${p.apellido}`, email: p.email, prioridadClinica: p.prioridadClinica, ultimoMensaje: ultimo.fechaEnvio, mensajesSinLeer: sinLeer }
    })
    .filter((c): c is NonNullable<typeof c> => c != null)
    .sort((a, b) => String(b.ultimoMensaje).localeCompare(String(a.ultimoMensaje)))
}

/** Agrega un mensaje enviado desde el chat de la demo (el chat real va por WebSocket). */
export function guardarMensajeDemo(destinatarioId: number, contenido: string) {
  const m = {
    id: estado.siguienteId++,
    remitente: { id: ID_MEDICO_DEMO },
    destinatario: { id: destinatarioId },
    contenido,
    fechaEnvio: fechaHoraLocal(),
    leido: true,
  }
  estado.mensajes.push(m)
  return { id: m.id, remitenteId: ID_MEDICO_DEMO, destinatarioId, contenido, fechaEnvio: m.fechaEnvio }
}

type Manejador = (m: RegExpMatchArray, body: Obj, query: URLSearchParams) => unknown

const RUTAS: Array<[string, RegExp, Manejador]> = [
  // ── Sesión y cuenta ──
  ['GET', /^\/auth\/me$/, () => estado.usuario],
  ['POST', /^\/auth\/logout$/, () => { salirDemo('/'); return null }],
  ['POST', /^\/auth\/aceptar-terminos$/, () => null],
  ['GET', /^\/auth\/mi-cuenta$/, () => estado.miCuenta],
  ['PUT', /^\/auth\/mi-cuenta$/, (_m, b) => (estado.miCuenta = { ...estado.miCuenta, ...b, email: estado.miCuenta.email })],
  ['PUT', /^\/auth\/mi-cuenta\/notificaciones$/, (_m, b) => (estado.miCuenta = { ...estado.miCuenta, notificacionesEmailHabilitadas: b.emailHabilitado })],
  ['GET', /^\/auth\/mi-cuenta\/novedades$/, () => ({ recibir: estado.novedades })],
  ['PUT', /^\/auth\/mi-cuenta\/novedades$/, (_m, b) => ({ recibir: (estado.novedades = !!b.recibir) })],
  ['GET', /^\/auth\/mi-cuenta\/analisis$/, () => ({ acepta: false })],
  ['PUT', /^\/auth\/mi-cuenta\/analisis$/, (_m, b) => ({ acepta: !!b.acepta })],
  ['POST', /^\/auth\/mi-cuenta\/password$/, () => bloquear('En la demo no se puede cambiar la contraseña.')],
  ['POST', /^\/auth\/set-new-password$/, () => bloquear('En la demo no se puede cambiar la contraseña.')],
  ['POST', /^\/auth\/mi-cuenta\/eliminar$/, () => bloquear('En la demo no se puede eliminar la cuenta.')],

  // ── Suscripción ──
  ['GET', /^\/subscriptions\/my-subscription$/, () => (estado.nueva ? crearSuscripcionNueva() : crearSuscripcion())],
  ['GET', /^\/subscriptions\/plans$/, () => [PLAN_CLINICO]],
  ['POST', /^\/subscriptions\/checkout$/, () => bloquear('En la demo no se cobra el plan. Creá tu cuenta para elegirlo.')],
  ['POST', /^\/subscriptions\/cancel$/, () => bloquear('En la demo no se puede cancelar el plan.')],

  // ── Perfil, agenda y estadísticas ──
  ['GET', /^\/medicos\/perfil$/, () => estado.perfil],
  ['PUT', /^\/medicos\/perfil$/, (_m, b) => (estado.perfil = { ...estado.perfil, ...b, id: ID_MEDICO_DEMO, email: estado.perfil.email })],
  ['PUT', /^\/medicos\/disponibilidad-config$/, (_m, b) => (estado.perfil = { ...estado.perfil, duracionTurnoMinutos: b.duracionTurnoMinutos, intervaloEntreTurnosMinutos: b.intervaloEntreTurnosMinutos })],
  ['GET', /^\/medicos\/disponibilidad$/, (_m, _b, q) => estado.disponibilidad[q.get('modalidad') || 'ONLINE'] ?? []],
  ['PUT', /^\/medicos\/disponibilidad$/, (_m, b, q) => (estado.disponibilidad[q.get('modalidad') || 'ONLINE'] = b as unknown as unknown[])],
  ['GET', /^\/medicos\/stats$/, (_m, _b, q) => (estado.nueva ? crearEstadisticasNuevas() : crearEstadisticas(q.get('periodo') || 'MENSUAL'))],
  ['GET', /^\/medicos\/turnos\/hoy$/, () => estado.turnos.filter(t => t.fecha === fechaLocal())],
  ['GET', /^\/medicos\/turnos$/, () => estado.turnos],
  ['GET', /^\/medicos$/, () => []],

  // ── Integraciones (se ven conectadas; vincular o desvincular no sale de la demo) ──
  ['GET', /^\/medicos\/mercadopago\/status$/, () => ({ connected: estado.mpConectado, mpUserId: 'demo', mercadopagoEnabled: false })],
  ['GET', /^\/medicos\/mercadopago\/connect$/, () => bloquear('En la demo no se vincula Mercado Pago.')],
  ['POST', /^\/medicos\/mercadopago\/(connect-simulado|disconnect)$/, () => bloquear('En la demo no se vincula ni desvincula Mercado Pago.')],
  ['GET', /^\/medicos\/google-calendar\/status$/, () => ({ connected: estado.googleConectado, simulated: false })],
  ['GET', /^\/medicos\/google-calendar\/connect$/, () => bloquear('En la demo no se vincula Google Calendar.')],
  ['POST', /^\/medicos\/google-calendar\/(connect-simulado|disconnect)$/, () => bloquear('En la demo no se vincula ni desvincula Google Calendar.')],
  ['GET', /^\/medicos\/google-calendar\/eventos$/, () => []],

  // ── Turnos ──
  ['POST', /^\/turnos\/(\d+)\/cancelar$/, m => {
    estado.turnos = estado.turnos.filter(t => String(t.id) !== m[1])
    avisarDemo('Turno cancelado en la demo. En tu cuenta real, el paciente recibe el aviso y el reintegro.')
    return null
  }],
  ['PUT', /^\/turnos\/(\d+)\/asistencia$/, (m, _b, q) => {
    const t = turnoPorId(m[1]); if (t) t.attendanceStatus = q.get('asistencia') || t.attendanceStatus
    return t ?? null
  }],
  ['PUT', /^\/turnos\/(\d+)\/reprogramar$/, (m, _b, q) => {
    const t = turnoPorId(m[1])
    if (t) { t.fecha = q.get('fecha') || t.fecha; const h = (q.get('hora') || t.horaInicio).slice(0, 5); t.horaInicio = h; t.hour = h.slice(0, 2); t.attendanceStatus = 'ESPERANDO' }
    avisarDemo('Turno reprogramado en la demo. En tu cuenta real, el paciente recibe el aviso.')
    return t ?? null
  }],
  ['POST', /^\/turnos\/(\d+)\/documento-enviado$/, () => bloquear('En la demo no se envía el documento al paciente.')],

  // ── Recetas ──
  ['POST', /^\/recetas\/enviar$/, () => bloquear('En la demo no se envía la receta. En tu cuenta real llega al paciente con firma digital.')],
  ['GET', /^\/recetas\/me$/, () => []],
  ['GET', /^\/recetas\/medicamentos$/, (_m, _b, q) => {
    const texto = (q.get('texto') || '').toLowerCase()
    return { medicamentos: MEDICAMENTOS.filter(x => (x.nombreProducto + x.nombreDroga).toLowerCase().includes(texto)) }
  }],
  ['GET', /^\/recetas\/financiadores$/, () => ({ financiadores: FINANCIADORES })],

  // ── Chat y notificaciones ──
  ['GET', /^\/chat\/canales$/, () => canales()],
  ['GET', /^\/chat\/canales\/visitadores$/, () => crearVisitadores()],
  ['GET', /^\/chat\/tiene-no-leidos$/, () => estado.mensajes.some(m => (m.destinatario as Obj).id === ID_MEDICO_DEMO && !m.leido)],
  ['GET', /^\/chat\/historial\/(\d+)$/, m => {
    const id = Number(m[1])
    const suyos = estado.mensajes.filter(x => (x.remitente as Obj).id === id || (x.destinatario as Obj).id === id)
    suyos.forEach(x => { if ((x.remitente as Obj).id === id) x.leido = true })
    return { content: [...suyos].reverse() }
  }],
  ['GET', /^\/notificaciones$/, () => estado.notificaciones],
  ['POST', /^\/notificaciones\/marcar-leidas$/, () => { estado.notificaciones.forEach(n => { n.leido = true }); return null }],

  // ── Pacientes e historia clínica ──
  ['GET', /^\/pacientes\/atendidos$/, () => estado.pacientes],
  ['PUT', /^\/pacientes\/(\d+)$/, (m, b) => {
    const i = estado.pacientes.findIndex(p => String(p.id) === m[1])
    if (i >= 0) estado.pacientes[i] = { ...estado.pacientes[i], ...b, id: estado.pacientes[i].id }
    return i >= 0 ? estado.pacientes[i] : null
  }],
  ['GET', /^\/pacientes\/(\d+)\/seguimientos$/, m => listaPorPaciente(estado.seguimientos, Number(m[1]), crearSeguimientos)],
  ['POST', /^\/pacientes\/(\d+)\/seguimientos$/, (m, b) => {
    const nuevo = { id: estado.siguienteId++, fecha: b.fecha || fechaLocal(), estadoAnimo: b.estadoAnimo, sintomas: b.sintomas, notas: b.notas, fechaCreacion: fechaHoraLocal(), estado: 'ACTIVO', motivo: null, hashIntegridad: 'demo', nombreMedico: 'Dra. Laura Demo' }
    listaPorPaciente(estado.seguimientos, Number(m[1]), crearSeguimientos).push(nuevo)
    return nuevo
  }],
  ['DELETE', /^\/pacientes\/(\d+)\/seguimientos\/(\d+)$/, m => {
    const l = listaPorPaciente(estado.seguimientos, Number(m[1]), crearSeguimientos)
    estado.seguimientos.set(Number(m[1]), l.filter(s => String(s.id) !== m[2]))
    return null
  }],
  ['GET', /^\/pacientes\/(\d+)\/informes$/, m => listaPorPaciente(estado.informes, Number(m[1]), crearInformes)],
  ['POST', /^\/pacientes\/(\d+)\/informes$/, (m, b) => {
    const nuevo = { id: estado.siguienteId++, fecha: fechaLocal(), tipoInforme: b.tipoInforme, planTrabajo: b.planTrabajo ?? null, contenido: b.contenido ?? null, nombreArchivo: b.nombreArchivo ?? null, fechaCreacion: fechaHoraLocal(), estado: 'ACTIVO', informeOriginalId: null, motivo: null, hashIntegridad: 'demo', nombreMedico: 'Dra. Laura Demo' }
    listaPorPaciente(estado.informes, Number(m[1]), crearInformes).push(nuevo)
    return nuevo
  }],
  ['PUT', /^\/pacientes\/(\d+)\/informes\/(\d+)$/, (m, b) => {
    const l = listaPorPaciente(estado.informes, Number(m[1]), crearInformes)
    const i = l.findIndex(x => String(x.id) === m[2])
    if (i >= 0) l[i] = { ...l[i], ...b }
    return i >= 0 ? l[i] : null
  }],
  ['DELETE', /^\/pacientes\/(\d+)\/informes\/(\d+)$/, m => {
    const l = listaPorPaciente(estado.informes, Number(m[1]), crearInformes)
    estado.informes.set(Number(m[1]), l.filter(x => String(x.id) !== m[2]))
    return null
  }],

  // ── Soporte (el equipo real no recibe tickets de la demo) ──
  ['GET', /^\/tickets\/mios$/, () => []],
  ['POST', /^\/tickets(\/\d+\/mensajes)?$/, () => bloquear('En la demo no se envían consultas a soporte. Escribinos desde tu cuenta real.')],
  ['POST', /^\/soporte\/solicitud-datos$/, () => bloquear('En la demo no se envían pedidos a soporte.')],
]

/** Respuesta ficticia para `apiFetch`. Las acciones bloqueadas rechazan con el aviso de la demo. */
export async function responderDemo(endpoint: string, options: RequestInit = {}): Promise<unknown> {
  const metodo = (options.method || 'GET').toUpperCase()
  const [ruta, consulta = ''] = endpoint.split('?')
  const query = new URLSearchParams(consulta)
  for (const [m, patron, manejador] of RUTAS) {
    if (m !== metodo) continue
    const coincide = ruta.match(patron)
    if (coincide) return structuredCloneSeguro(manejador(coincide, cuerpo(options), query))
  }
  rutasDesconocidas.add(`${metodo} ${ruta}`)
  if (metodo === 'GET') return null
  bloquear('Esta acción no está disponible en la demo.')
}

// Copia lo que se devuelve, para que la pantalla no pueda modificar el estado de la demo sin pasar
// por un pedido (igual que con el servidor real).
function structuredCloneSeguro<T>(valor: T): T {
  return valor == null ? valor : JSON.parse(JSON.stringify(valor))
}
