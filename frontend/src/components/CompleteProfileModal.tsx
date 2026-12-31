import { useState } from 'react'
import { api } from '../api/api'
import DateInputDDMMYYYY from './DateInputDDMMYYYY'
import { useAlert } from '../context/AlertContext'
import { fechaLocal } from '../utils/dashboardHelpers'

interface CompleteProfileModalProps {
  user: any
  onComplete: (updatedUser: any) => void
  onLogout: () => void
}

// Shown on the main screen after a Google sign-in, which only gives us email+nombre.
// The account stays gated (perfilCompleto=false, see Usuario.java) until this Paso 2 data
// is filled in and saved through /auth/complete-profile.
export default function CompleteProfileModal({ user, onComplete, onLogout }: CompleteProfileModalProps) {
  const { showAlert } = useAlert()
  const [loading, setLoading] = useState(false)

  const [nombre, setNombre] = useState(user?.nombre || '')
  const [apellido, setApellido] = useState('')
  const [sexo, setSexo] = useState('M')
  const [fechaNacimiento, setFechaNacimiento] = useState('')
  const [tipoDocumento, setTipoDocumento] = useState('DNI')
  const [numeroDocumento, setNumeroDocumento] = useState('')
  const [telefono, setTelefono] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!nombre.trim() || !apellido.trim() || !fechaNacimiento || !numeroDocumento.trim() || !telefono.trim()) {
      showAlert('Por favor, completá todos los campos.', 'warning')
      return
    }
    setLoading(true)
    try {
      const updatedUser = await api.completeProfile({
        nombre: nombre.trim(),
        apellido: apellido.trim(),
        sexo,
        fechaNacimiento,
        tipoDocumento,
        numeroDocumento,
        telefono,
      })
      localStorage.setItem('tranqui_user', JSON.stringify(updatedUser))
      onComplete(updatedUser)
    } catch (err: any) {
      showAlert(err.message || 'No se pudo guardar tu perfil. Intentá de nuevo.', 'error')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="app-modal-overlay u-ovy-auto dialogo-fondo">
      <div className="card app-modal-card u-maxw-480px u-w-100pct u-p-space-6 u-m-auto modal-tarjeta">
        <h3 className="u-ff-font-heading u-fs-text-lg u-fw-font-weight-bold u-c-color-text-primary u-m-0-0-space-2">
          ¡Ya casi terminamos!
        </h3>
        <p className="u-fs-text-sm u-c-color-text-secondary u-lh-line-height-relaxed u-m-0-0-space-5">
          Con tu cuenta de Google solo obtuvimos tu email. Completá estos datos para terminar de crear tu cuenta como paciente.
        </p>

        <form className="u-d-flex u-fd-column u-gap-space-3" onSubmit={handleSubmit}>
          <div className="modal-field-grid u-d-grid u-gtc-1fr-1fr u-gap-space-3">
            <div className="form-group">
              <label className="form-label form-label--required">Nombre</label>
              <input
                type="text"
                className="form-input"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label form-label--required">Apellido</label>
              <input
                type="text"
                className="form-input"
                value={apellido}
                onChange={(e) => setApellido(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="modal-field-grid u-d-grid u-gtc-1fr-1fr u-gap-space-3">
            <div className="form-group">
              <label className="form-label form-label--required">Sexo</label>
              <select className="form-select" value={sexo} onChange={(e) => setSexo(e.target.value)}>
                <option value="M">Masculino</option>
                <option value="F">Femenino</option>
                <option value="X">Otro / No especifica</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label form-label--required">Fecha de Nacimiento (DD/MM/AAAA)</label>
              <DateInputDDMMYYYY
                className="form-input"
                min="1900-01-01"
                max={fechaLocal()}
                value={fechaNacimiento}
                onChange={setFechaNacimiento}
                required
              />
            </div>
          </div>

          <div className="modal-field-grid u-d-grid u-gtc-1fr-2fr u-gap-space-3">
            <div className="form-group">
              <label className="form-label form-label--required">Documento</label>
              <select className="form-select" value={tipoDocumento} onChange={(e) => setTipoDocumento(e.target.value)}>
                <option value="DNI">DNI</option>
                <option value="PASAPORTE">Pasaporte</option>
                <option value="LC">LC</option>
                <option value="LE">LE</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label form-label--required">Número</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={8}
                className="form-input"
                placeholder="12345678"
                value={numeroDocumento}
                onChange={(e) => setNumeroDocumento(e.target.value.replace(/[^\d]/g, '').slice(0, 8))}
                required
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label form-label--required">Teléfono móvil</label>
            <div className="u-d-flex u-ai-center">
              <span className="u-p-10px-12px u-bg-var---color-bg-secondary-neutral-100 u-b-1px-solid-color-border u-br-none u-r-radius-md-0-0-radius-md u-fw-bold u-fs-14px u-c-var---color-text-secondary-neutral-700 u-us-none u-d-flex u-ai-center">
                +54
              </span>
              <input
                type="tel"
                className="form-input u-r-0-radius-md-radius-md-0"
                placeholder="1112345678"
                maxLength={11}
                value={telefono.replace(/^\+54\s*/, '')}
                onChange={(e) => setTelefono(e.target.value.replace(/[^\d]/g, '').slice(0, 11))}
                required
              />
            </div>
          </div>

          <button type="submit" disabled={loading} className="btn btn--primary app-modal-btn u-w-100pct u-mt-space-2">
            {loading ? 'Guardando...' : 'Guardar y continuar'}
          </button>
          <button className="u-bg-none u-b-none u-c-color-text-secondary u-fs-text-xs u-cur-pointer u-td-underline u-as-center"
            type="button"
            onClick={onLogout}
          >
            Cerrar sesión
          </button>
        </form>
      </div>
    </div>
  )
}
