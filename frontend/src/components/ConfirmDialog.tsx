import type { ReactNode } from 'react'

// Confirmación genérica con la misma estética que CancelTurnoConfirmModal — reemplaza a
// window.confirm, que no respeta el diseño de la app, no se puede leer bien en mobile y no
// admite formato (fechas destacadas, avisos).
export default function ConfirmDialog({
  title,
  children,
  confirmLabel,
  cancelLabel = 'Volver',
  danger = false,
  busy = false,
  onConfirm,
  onClose,
}: {
  title: string
  children?: ReactNode
  confirmLabel: string
  cancelLabel?: string
  danger?: boolean
  busy?: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <div
      className="app-modal-overlay dialogo-fondo dialogo-fondo--arriba"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onClick={(e) => { if (e.target === e.currentTarget && !busy) onClose() }}
    >
      <div className="app-modal-card dialogo dialogo--confirmar">
        <div className={`dialogo__icono ${danger ? 'dialogo__icono--peligro' : 'dialogo__icono--ambar'}`}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="26" height="26" aria-hidden="true">
            <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
            <line x1="12" y1="9" x2="12" y2="13" />
            <line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
        </div>

        <h3 id="confirm-dialog-title" className="dialogo__titulo">
          {title}
        </h3>

        {children && (
          <div className="dialogo__texto dialogo__texto--izquierda">
            {children}
          </div>
        )}

        <div className="app-modal-actions dialogo__acciones">
          <button
            type="button"
            className="btn btn--secondary app-modal-btn"
            onClick={onClose}
            disabled={busy}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn ${danger ? 'btn--danger' : 'btn--primary'} app-modal-btn`}
            onClick={onConfirm}
            disabled={busy}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
