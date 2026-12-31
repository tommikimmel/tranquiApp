import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { EMBUDO_WEB } from '../constants/features'

// Cambiar la fecha vuelve a mostrar el aviso a todos: hacerlo solo cuando cambia algo importante de la política.
// Prender el embudo publica otra política.
const VERSION = EMBUDO_WEB ? '2026-12-31-medicion' : '2026-12-31'
const CLAVE = 'tranqui_aviso_politica'

function visto() {
  try { return localStorage.getItem(CLAVE) === VERSION } catch { return false }
}

/** Avisa que cambió la política de privacidad, hasta que la persona lo cierra en este navegador. Después muestra children. */
export default function AvisoPolitica({ children }: { children?: ReactNode }) {
  const [cerrado, setCerrado] = useState(visto)
  if (cerrado) return <>{children}</>

  const cerrar = () => {
    try { localStorage.setItem(CLAVE, VERSION) } catch { /* sin almacenamiento, vale hasta recargar */ }
    setCerrado(true)
  }

  return (
    <section className="aviso-sitio" aria-label="Cambios en la Política de Privacidad">
      <p>
        Actualizamos la <Link to="/privacidad" onClick={cerrar}>Política de Privacidad</Link>: detallamos qué datos
        guardamos de tus turnos y tus pagos{EMBUDO_WEB && ', y cómo medimos el uso del sitio si lo aceptás'}.
      </p>
      <button type="button" className="btn btn--primary btn--sm" onClick={cerrar}>Entendido</button>
    </section>
  )
}
