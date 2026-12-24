import { Icon } from './Icon'
import type { EstadoAutoguardado } from '../hooks/useAutoguardado'

/**
 * Muestra en qué anda el autoguardado de un formulario. Reemplaza a los botones "Guardar": anuncia
 * los cambios a lectores de pantalla (aria-live) y, si falla, ofrece reintentar.
 */
export default function EstadoGuardado({
  estado,
  mensajeError,
  onReintentar,
}: {
  estado: EstadoAutoguardado
  mensajeError?: string | null
  onReintentar: () => void
}) {
  return (
    <div className={`estado-guardado estado-guardado--${estado}`} role="status" aria-live="polite">
      {estado === 'inactivo' && <span>Los cambios se guardan solos</span>}
      {(estado === 'pendiente' || estado === 'guardando') && (
        <>
          <span className="estado-guardado__punto" aria-hidden="true" />
          <span>Guardando…</span>
        </>
      )}
      {estado === 'guardado' && (
        <>
          <Icon.Check size={14} />
          <span>Guardado</span>
        </>
      )}
      {estado === 'error' && (
        <>
          <Icon.AlertTriangle size={14} />
          <span>{mensajeError ? `No se pudo guardar: ${mensajeError}` : 'No se pudo guardar'}</span>
          <button type="button" className="estado-guardado__reintentar" onClick={onReintentar}>
            Reintentar
          </button>
        </>
      )}
    </div>
  )
}
