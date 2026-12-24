/**
 * Modo demo del panel de psiquiatras (ver docs/specs/2026-12-22-demo-panel-psiquiatras.md).
 *
 * En la demo, todos los pedidos a la API los responde el navegador con datos ficticios
 * (`demoApi.ts`): nada llega al servidor. El modo vive en sessionStorage para sobrevivir a un F5,
 * y se apaga al salir de la demo o al cerrar la pestaña.
 */
import { DEMO_ACTIVA } from '../constants/features'

const CLAVE = 'tranqui_demo'
// El panel guarda el usuario en localStorage; la demo lo pisa con el usuario ficticio, así que el
// real se aparta al entrar y se devuelve al salir.
const CLAVE_USUARIO = 'tranqui_user'
const CLAVE_USUARIO_REAL = 'tranqui_user_antes_de_demo'

export const EVENTO_AVISO_DEMO = 'tranqui-demo-aviso'

/**
 * Escenarios de la demo:
 * - 'completa': consultorio con meses de uso (pacientes, turnos, chats, cobros).
 * - 'nueva': la cuenta como queda apenas paga el plan: sin pacientes ni turnos, sin Mercado Pago ni Google
 *   conectados, perfil a medio completar y matrícula esperando verificación.
 */
export type EscenarioDemo = 'completa' | 'nueva'
const VALOR_ESCENARIO: Record<EscenarioDemo, string> = { completa: '1', nueva: 'nueva' }

export function escenarioDemo(): EscenarioDemo | null {
  if (!DEMO_ACTIVA) return null
  try {
    const v = sessionStorage.getItem(CLAVE)
    return v === '1' ? 'completa' : v === 'nueva' ? 'nueva' : null
  } catch {
    return null
  }
}

export function estaEnDemo(): boolean {
  return escenarioDemo() !== null
}

/** Activa la demo y recarga en el panel, para que la app arranque entera con el usuario ficticio. */
export function entrarDemo(destino = '/panel', escenario: EscenarioDemo = 'completa') {
  sessionStorage.setItem(CLAVE, VALOR_ESCENARIO[escenario])
  const real = localStorage.getItem(CLAVE_USUARIO)
  if (real != null) localStorage.setItem(CLAVE_USUARIO_REAL, real)
  localStorage.removeItem(CLAVE_USUARIO)
  window.location.replace(destino)
}

/** Pasa de un escenario a otro sin salir de la demo (la sesión real sigue apartada). */
export function cambiarEscenarioDemo(escenario: EscenarioDemo) {
  sessionStorage.setItem(CLAVE, VALOR_ESCENARIO[escenario])
  window.location.replace('/panel')
}

/** Apaga la demo, devuelve la sesión real (si había) y recarga en `destino`. */
export function salirDemo(destino = '/') {
  sessionStorage.removeItem(CLAVE)
  const real = localStorage.getItem(CLAVE_USUARIO_REAL)
  if (real != null) localStorage.setItem(CLAVE_USUARIO, real)
  else localStorage.removeItem(CLAVE_USUARIO)
  localStorage.removeItem(CLAVE_USUARIO_REAL)
  window.location.replace(destino)
}

/** Avisa a la banda de la demo que una acción no salió de Tranqui. */
export function avisarDemo(mensaje: string) {
  window.dispatchEvent(new CustomEvent(EVENTO_AVISO_DEMO, { detail: mensaje }))
}
