import { useState } from 'react'
import { api } from '../api/api'
import { useAlert } from '../context/AlertContext'

interface TermsAcceptanceModalProps {
  onComplete: (updatedUser: any) => void
  onLogout: () => void
}

// Shown after a Google sign-in creates a new account (getOrCreateUsuario never asks for this),
// while currentUser.requiereAceptarTerminos is true — see App.tsx. Blocks use of the app until
// the person explicitly accepts, same gating pattern as CompleteProfileModal.
export default function TermsAcceptanceModal({ onComplete, onLogout }: TermsAcceptanceModalProps) {
  const { showAlert } = useAlert()
  const [loading, setLoading] = useState(false)

  const handleAccept = async () => {
    setLoading(true)
    try {
      const updatedUser = await api.aceptarTerminos()
      localStorage.setItem('tranqui_user', JSON.stringify(updatedUser))
      onComplete(updatedUser)
    } catch (err: any) {
      showAlert(err.message || 'No se pudo registrar la aceptación. Intentá de nuevo.', 'error')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="u-ovy-auto dialogo-fondo">
      <div className="card mobile-modal-card u-maxw-440px u-w-100pct u-p-space-6 u-m-auto modal-tarjeta">
        <h3 className="u-ff-font-heading u-fs-text-lg u-fw-font-weight-bold u-c-color-text-primary u-m-0-0-space-2">
          Antes de continuar
        </h3>
        <p className="u-fs-text-sm u-c-color-text-secondary u-lh-line-height-relaxed u-m-0-0-space-5">
          Para usar Tranqui App necesitamos que aceptes nuestros{' '}
          <a href="/terminos" target="_blank" rel="noreferrer">Términos y Condiciones</a> y nuestra{' '}
          <a href="/privacidad" target="_blank" rel="noreferrer">Política de Privacidad</a>.
        </p>

        <div className="u-d-flex u-fd-column u-gap-space-3">
          <button type="button" onClick={handleAccept} disabled={loading} className="btn btn--primary u-w-100pct">
            {loading ? 'Guardando...' : 'Acepto y continúo'}
          </button>
          <button className="u-bg-none u-b-none u-c-color-text-secondary u-fs-text-xs u-cur-pointer u-td-underline u-as-center"
            type="button"
            onClick={onLogout}
          >
            Cerrar sesión
          </button>
        </div>
      </div>
    </div>
  )
}
