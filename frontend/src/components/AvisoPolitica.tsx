import { useState } from 'react'
import { Link } from 'react-router-dom'

// Cambiar la fecha vuelve a mostrar el aviso a todos: hacerlo solo cuando cambia algo importante de la política.
const VERSION = '2026-12-31'
const CLAVE = 'tranqui_aviso_politica'

function visto() {
  try { return localStorage.getItem(CLAVE) === VERSION } catch { return false }
}

/** Avisa que cambió la política de privacidad, hasta que la persona lo cierra en este navegador. */
export default function AvisoPolitica() {
  const [cerrado, setCerrado] = useState(visto)
  if (cerrado) return null

  const cerrar = () => {
    try { localStorage.setItem(CLAVE, VERSION) } catch { /* sin almacenamiento, vale hasta recargar */ }
    setCerrado(true)
  }

  return (
    <section className="aviso-sitio" aria-label="Cambios en la Política de Privacidad">
      <p>
        Actualizamos la <Link to="/privacidad" onClick={cerrar}>Política de Privacidad</Link>: detallamos qué datos
        guardamos de tus turnos y tus pagos.
      </p>
      <button type="button" className="btn btn--primary btn--sm" onClick={cerrar}>Entendido</button>
    </section>
  )
}
