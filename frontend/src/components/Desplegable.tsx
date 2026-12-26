import type { ReactNode, SyntheticEvent } from 'react'
import '../styles/privacy.css'

// Lo que se usa cada tanto queda en una fila que se despliega (<details> nativo): abrir una cierra la que estaba abierta.
export default function Desplegable({ titulo, detalle, peligro, alCerrar, children }: {
  titulo: string; detalle: ReactNode; peligro?: boolean; alCerrar?: () => void; children: ReactNode
}) {
  const alAlternar = (e: SyntheticEvent<HTMLDetailsElement>) => {
    const fila = e.currentTarget
    if (!fila.open) return alCerrar?.()
    // Si se abrió para ir a un campo, ese campo ya quedó a la vista: subir la fila lo podría esconder.
    if (document.activeElement?.closest('.mi-cuenta__contenido')?.parentElement === fila) return
    // Al abrirse, la fila puede quedar cortada abajo: la lleva arriba de todo, debajo de la barra fija.
    const sinMovimiento = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    fila.scrollIntoView({ block: 'start', behavior: sinMovimiento ? 'auto' : 'smooth' })
  }
  return (
    <details className={`mi-cuenta__desplegable${peligro ? ' mi-cuenta__desplegable--peligro' : ''}`} name="desplegable" onToggle={alAlternar}>
      <summary>
        <span><strong>{titulo}</strong><small>{detalle}</small></span>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9" /></svg>
      </summary>
      <div className="mi-cuenta__contenido">{children}</div>
    </details>
  )
}
