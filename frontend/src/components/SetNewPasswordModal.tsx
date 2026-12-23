import { useState } from 'react'
import { api } from '../api/api'
import { useAlert } from '../context/AlertContext'

interface SetNewPasswordModalProps {
  onComplete: (updatedUser: any) => void
  onLogout: () => void
}

// Shown while currentUser.mustChangePassword is true — an admin reset this account's password
// and emailed a temporary one (AdminController#resetPassword). Blocks use of the app until a
// real password is set, same gating pattern as TermsAcceptanceModal/CompleteProfileModal (see
// App.tsx). Doesn't ask for the temporary password itself: reaching this screen already proves
// the person has it (they just logged in with it).
export default function SetNewPasswordModal({ onComplete, onLogout }: SetNewPasswordModalProps) {
  const { showAlert } = useAlert()
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)

  const passwordValida = newPassword.length >= 8 && /[A-Z]/.test(newPassword) && /[a-z]/.test(newPassword) && /[0-9]/.test(newPassword)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!passwordValida) {
      showAlert('La contraseña debe tener al menos 8 caracteres, con una mayúscula, una minúscula y un número.', 'error')
      return
    }
    if (newPassword !== confirmPassword) {
      showAlert('Las contraseñas no coinciden.', 'error')
      return
    }
    setLoading(true)
    try {
      const updatedUser = await api.setNewPassword(newPassword)
      localStorage.setItem('tranqui_user', JSON.stringify(updatedUser))
      showAlert('Contraseña actualizada correctamente.', 'success')
      onComplete(updatedUser)
    } catch (err: any) {
      showAlert(err.message || 'No se pudo actualizar la contraseña. Intentá de nuevo.', 'error')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="u-ovy-auto dialogo-fondo">
      <div className="card mobile-modal-card u-maxw-440px u-w-100pct u-p-space-6 u-m-auto modal-tarjeta">
        <h3 className="u-ff-font-heading u-fs-text-lg u-fw-font-weight-bold u-c-color-text-primary u-m-0-0-space-2">
          Elegí tu nueva contraseña
        </h3>
        <p className="u-fs-text-sm u-c-color-text-secondary u-lh-line-height-relaxed u-m-0-0-space-5">
          Tu contraseña fue reseteada por un administrador. Elegí una nueva antes de continuar usando Tranqui App.
        </p>

        <form className="u-d-flex u-fd-column u-gap-space-3" onSubmit={handleSubmit}>
          <div>
            <label className="u-d-block u-fs-text-xs u-c-color-text-secondary u-mb-4px">
              Contraseña nueva
            </label>
            <input
              type="password"
              className="form-input u-w-100pct"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Mínimo 8 caracteres, mayúscula, minúscula y número"
              autoFocus
            />
          </div>
          <div>
            <label className="u-d-block u-fs-text-xs u-c-color-text-secondary u-mb-4px">
              Repetir contraseña nueva
            </label>
            <input
              type="password"
              className="form-input u-w-100pct"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </div>

          <div className="u-d-flex u-fd-column u-gap-space-3 u-mt-space-2">
            <button type="submit" disabled={loading} className="btn btn--primary u-w-100pct">
              {loading ? 'Guardando...' : 'Guardar y continuar'}
            </button>
            <button className="u-bg-none u-b-none u-c-color-text-secondary u-fs-text-xs u-cur-pointer u-td-underline u-as-center"
              type="button"
              onClick={onLogout}
            >
              Cerrar sesión
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
