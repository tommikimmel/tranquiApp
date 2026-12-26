import { useEffect, useState, type FocusEvent, type ReactNode, type SyntheticEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/api'
import { useAlert } from '../context/AlertContext'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { useAutoguardado } from '../hooks/useAutoguardado'
import EstadoGuardado from './EstadoGuardado'
import { normalizeToIsoDate } from '../utils/dashboardHelpers'
import '../styles/privacy.css'

// Al abrirse, la fila puede quedar cortada abajo: la lleva arriba de todo, debajo de la barra fija.
function mostrarCompleto(e: SyntheticEvent<HTMLDetailsElement>) {
  if (!e.currentTarget.open) return
  const sinMovimiento = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  e.currentTarget.scrollIntoView({ block: 'start', behavior: sinMovimiento ? 'auto' : 'smooth' })
}

// Lo que se usa cada tanto queda en una fila que se despliega (<details> nativo).
function Desplegable({ titulo, detalle, peligro, children }: { titulo: string; detalle: string; peligro?: boolean; children: ReactNode }) {
  return (
    <details className={`mi-cuenta__desplegable${peligro ? ' mi-cuenta__desplegable--peligro' : ''}`} name="mi-cuenta" onToggle={mostrarCompleto}>
      <summary>
        <span><strong>{titulo}</strong><small>{detalle}</small></span>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9" /></svg>
      </summary>
      <div className="mi-cuenta__contenido">{children}</div>
    </details>
  )
}

function Interruptor({ titulo, detalle, checked, disabled, onChange }: { titulo: string; detalle: string; checked: boolean; disabled?: boolean; onChange: (valor: boolean) => void }) {
  return (
    <label className="mi-cuenta__fila">
      <span><strong>{titulo}</strong><small>{detalle}</small></span>
      <span className="toggle">
        <input type="checkbox" aria-label={titulo} checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
        <span className="toggle__track" />
      </span>
    </label>
  )
}

export default function MiCuentaView({ onLogout, onUserUpdated }: {
  onLogout: () => void
  onUserUpdated?: (user: any) => void
}) {
  useDocumentTitle('Mi Cuenta — Tranqui App')
  const navigate = useNavigate()
  const { showAlert } = useAlert()

  const [loading, setLoading] = useState(true)
  const [cuenta, setCuenta] = useState<any>(null)

  // Datos personales form state
  const [nombre, setNombre] = useState('')
  const [apellido, setApellido] = useState('')
  const [telefono, setTelefono] = useState('')
  const [sexo, setSexo] = useState('')
  const [fechaNacimiento, setFechaNacimiento] = useState('')
  const [tipoDocumento, setTipoDocumento] = useState('')
  const [numeroDocumento, setNumeroDocumento] = useState('')
  const [tieneObraSocial, setTieneObraSocial] = useState(false)
  const [obraSocial, setObraSocial] = useState('')
  const [numAfiliado, setNumAfiliado] = useState('')

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [savingPassword, setSavingPassword] = useState(false)

  // Notificaciones state
  const [notifEmail, setNotifEmail] = useState(true)
  const [savingNotif, setSavingNotif] = useState(false)
  const [novedades, setNovedades] = useState(true)
  const [savingNovedades, setSavingNovedades] = useState(false)

  // Privacidad state
  const [solicitandoCopiaDatos, setSolicitandoCopiaDatos] = useState(false)
  const [copiaDatosSolicitada, setCopiaDatosSolicitada] = useState(false)

  // Eliminar cuenta state
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteConfirmText, setDeleteConfirmText] = useState('')
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    api.getMiCuenta()
      .then((data: any) => {
        setCuenta(data)
        setNombre(data.nombre || '')
        setApellido(data.apellido || '')
        setTelefono((data.telefono || '').replace(/^\+54\s*/, ''))
        setSexo(data.sexo || '')
        setFechaNacimiento(normalizeToIsoDate(data.fechaNacimiento))
        setTipoDocumento(data.tipoDocumento || '')
        setNumeroDocumento(data.numeroDocumento != null ? String(data.numeroDocumento) : '')
        setTieneObraSocial(!!(data.obraSocial || data.numAfiliado))
        setObraSocial(data.obraSocial || '')
        setNumAfiliado(data.numAfiliado || '')
        setNotifEmail(data.notificacionesEmailHabilitadas !== false)
        setNovedades(data.recibirNovedades !== false)
      })
      .catch((err) => {
        console.error('Error al cargar Mi Cuenta:', err)
        showAlert('No pudimos cargar los datos de tu cuenta. Intentá de nuevo.', 'error')
      })
      .finally(() => setLoading(false))

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleToggleObraSocial = (value: boolean) => {
    setTieneObraSocial(value)
    if (!value) {
      // El paciente indicó que no tiene obra social: limpiamos los campos para que
      // no quede guardado un dato que ya no aplica.
      setObraSocial('')
      setNumAfiliado('')
    }
  }

  // "Mis datos" se guarda solo (ver useAutoguardado). No se habilita hasta tener la cuenta cargada:
  // si no, el primer llenado del formulario contaría como un cambio y se mandaría de vuelta.
  const datosPersonales = {
    // El nombre es obligatorio, y una fecha a medio escribir llega vacía: en los dos casos queda lo guardado.
    nombre: nombre.trim() ? nombre : cuenta?.nombre,
    apellido, telefono, sexo,
    fechaNacimiento: fechaNacimiento || normalizeToIsoDate(cuenta?.fechaNacimiento) || null,
    tipoDocumento,
    numeroDocumento: numeroDocumento ? Number(numeroDocumento) : null,
    obraSocial: tieneObraSocial ? obraSocial : null,
    numAfiliado: tieneObraSocial ? numAfiliado : null,
  }
  const autoguardadoDatos = useAutoguardado({
    valores: datosPersonales,
    habilitado: !loading && cuenta != null,
    inmediatos: ['sexo', 'fechaNacimiento', 'tipoDocumento', 'obraSocial', 'numAfiliado'],
    guardar: async (datos) => {
      const updated = await api.actualizarMiCuenta({ ...cuenta, ...datos })
      setCuenta(updated)
      onUserUpdated?.((prev: any) => ({ ...prev, nombre: updated.nombre, telefono: updated.telefono }))
    },
  })

  const handleBlurDatos = (e: FocusEvent<HTMLDivElement>) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
      void autoguardadoDatos.guardarAhora()
    }
  }

  const handleChangePassword = async () => {
    if (newPassword !== confirmPassword) {
      showAlert('Las contraseñas nuevas no coinciden.', 'error')
      return
    }
    setSavingPassword(true)
    try {
      await api.cambiarPassword({ currentPassword: currentPassword || undefined, newPassword })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      showAlert('Contraseña actualizada correctamente', 'success')
    } catch (err: any) {
      showAlert(err.message || 'No pudimos actualizar tu contraseña.', 'error')
    } finally {
      setSavingPassword(false)
    }
  }

  const handleToggleNotifEmail = async (value: boolean) => {
    setNotifEmail(value)
    setSavingNotif(true)
    try {
      await api.actualizarPreferenciasNotificacion({ emailHabilitado: value })
    } catch (err: any) {
      // revert on failure
      setNotifEmail(!value)
      showAlert(err.message || 'No pudimos guardar tu preferencia.', 'error')
    } finally {
      setSavingNotif(false)
    }
  }

  // El estado real vive en Resend (incluye bajas hechas desde el link del mail de novedades).
  useEffect(() => {
    api.obtenerSuscripcionNovedades()
      .then((r) => setNovedades(r.recibir !== false))
      .catch(() => { /* se queda con el valor de Mi Cuenta */ })
  }, [])

  const handleToggleNovedades = async (value: boolean) => {
    setNovedades(value)
    setSavingNovedades(true)
    try {
      await api.actualizarSuscripcionNovedades(value)
    } catch (err) {
      setNovedades(!value)
      showAlert(err instanceof Error && err.message ? err.message : 'No pudimos guardar tu preferencia.', 'error')
    } finally {
      setSavingNovedades(false)
    }
  }

  const handleSolicitarCopiaDatos = async () => {
    setSolicitandoCopiaDatos(true)
    try {
      await api.solicitarCopiaDatos()
      setCopiaDatosSolicitada(true)
      showAlert('Tu solicitud fue enviada. Te responderemos por email dentro de los próximos 10 días hábiles', 'success')
    } catch (err: any) {
      showAlert(err.message || 'No pudimos enviar tu solicitud. Intentá de nuevo.', 'error')
    } finally {
      setSolicitandoCopiaDatos(false)
    }
  }

  const handleDeleteAccount = async () => {
    setDeleting(true)
    try {
      await api.eliminarCuenta({ password: deletePassword || undefined })
      showAlert('Tu cuenta fue eliminada.', 'success')
      onLogout()
      navigate('/')
    } catch (err: any) {
      showAlert(err.message || 'No pudimos eliminar tu cuenta. Intentá de nuevo.', 'error')
    } finally {
      setDeleting(false)
    }
  }

  if (loading) {
    return (
      <div className="privacy-page">
        <div className="privacy-page__main u-ta-center">
          <div className="checkout-spinner u-m-0-auto-space-4" />
        </div>
      </div>
    )
  }

  return (
    <div className="privacy-page">
      <header className="privacy-page__header">
        <a href="/" className="privacy-page__logo" aria-label="Tranqui App - Inicio">
          <img src="/tranqui-icon.png" alt="" aria-hidden="true" className="privacy-page__logo-icon" />
          tranqui
        </a>
        <button className="btn btn--sm btn--secondary" onClick={() => navigate('/')}>
          Volver al Inicio
        </button>
      </header>

      <main className="privacy-page__main">
        <div className="mi-cuenta">
          <div className="mi-cuenta__cabecera">
            <span className="avatar-iniciales mi-cuenta__avatar" aria-hidden="true">{`${nombre.trim().charAt(0)}${apellido.trim().charAt(0)}`.toUpperCase()}</span>
            <div className="mi-cuenta__identidad">
              <h1>Mi Cuenta</h1>
              <p>{cuenta?.email}</p>
            </div>
          </div>

          <section className="card" aria-labelledby="mc-datos" onBlurCapture={handleBlurDatos}>
            <div className="mi-cuenta__titulo">
              <h2 className="card__title" id="mc-datos">Tus datos</h2>
              <EstadoGuardado estado={autoguardadoDatos.estado} mensajeError={autoguardadoDatos.mensajeError} onReintentar={() => void autoguardadoDatos.reintentar()} />
            </div>
            <div className="mi-cuenta__campos">
              <div className="form-group">
                <label className="form-label" htmlFor="mc-nombre">Nombre</label>
                <input id="mc-nombre" className="form-input" type="text" autoComplete="given-name" value={nombre} onChange={(e) => setNombre(e.target.value)} aria-invalid={!nombre.trim()} />
                {!nombre.trim() && <span className="form-error" role="alert">Este dato es obligatorio.</span>}
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="mc-apellido">Apellido</label>
                <input id="mc-apellido" className="form-input" type="text" autoComplete="family-name" value={apellido} onChange={(e) => setApellido(e.target.value)} />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="mc-telefono">Teléfono</label>
                <input id="mc-telefono" className="form-input" type="tel" value={telefono} onChange={(e) => setTelefono(e.target.value.replace(/[^\d]/g, ''))} placeholder="Ej: 3515998822" />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="mc-fecha-nac">Fecha de nacimiento</label>
                <input id="mc-fecha-nac" className="form-input" type="date" value={fechaNacimiento} onChange={(e) => setFechaNacimiento(e.target.value)} />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="mc-tipo-doc">Tipo de documento</label>
                <select id="mc-tipo-doc" className="form-input" value={tipoDocumento} onChange={(e) => setTipoDocumento(e.target.value)}>
                  <option value="">Sin especificar</option>
                  <option value="DNI">DNI</option>
                  <option value="LC">LC</option>
                  <option value="LE">LE</option>
                  <option value="PASAPORTE">Pasaporte</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="mc-num-doc">Número de documento</label>
                <input id="mc-num-doc" className="form-input" type="text" inputMode="numeric" value={numeroDocumento} onChange={(e) => setNumeroDocumento(e.target.value.replace(/[^\d]/g, ''))} />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="mc-sexo">Sexo</label>
                <select id="mc-sexo" className="form-input" value={sexo} onChange={(e) => setSexo(e.target.value)}>
                  <option value="">Sin especificar</option>
                  <option value="M">Masculino (M)</option>
                  <option value="F">Femenino (F)</option>
                  <option value="X">Otro (X)</option>
                </select>
              </div>
            </div>
            <div className="mi-cuenta__cobertura">
              <Interruptor titulo="Tengo obra social o prepaga" detalle="Activalo solo si tenés cobertura médica." checked={tieneObraSocial} onChange={handleToggleObraSocial} />
              {tieneObraSocial && (
                <div className="mi-cuenta__campos">
                  <div className="form-group">
                    <label className="form-label" htmlFor="mc-obra-social">Obra social</label>
                    <input id="mc-obra-social" className="form-input" type="text" value={obraSocial} onChange={(e) => setObraSocial(e.target.value)} placeholder="Ej: OSDE" />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="mc-num-afiliado">Número de afiliado</label>
                    <input id="mc-num-afiliado" className="form-input" type="text" value={numAfiliado} onChange={(e) => setNumAfiliado(e.target.value)} />
                  </div>
                </div>
              )}
            </div>
          </section>

          <section className="card" aria-labelledby="mc-avisos">
            <h2 className="card__title" id="mc-avisos">Avisos por mail</h2>
            <div className="mi-cuenta__filas">
              <Interruptor titulo="Mis turnos" detalle="Confirmaciones y recordatorios." checked={notifEmail} disabled={savingNotif} onChange={handleToggleNotifEmail} />
              <Interruptor titulo="Novedades de Tranqui" detalle="Un mail breve cuando sumamos mejoras." checked={novedades} disabled={savingNovedades} onChange={handleToggleNovedades} />
            </div>
          </section>

          <section className="card" aria-labelledby="mc-seguridad">
            <h2 className="card__title" id="mc-seguridad">Seguridad y privacidad</h2>
            <div className="mi-cuenta__filas">
              <Desplegable
                titulo={cuenta?.tienePassword ? 'Cambiar contraseña' : 'Crear una contraseña'}
                detalle={cuenta?.tienePassword ? 'La que usás para entrar con tu mail.' : 'Hoy entrás con Google. Con una contraseña también podés entrar con tu mail.'}
              >
                <form className="mi-cuenta__form" onSubmit={(e) => { e.preventDefault(); void handleChangePassword() }}>
                  {cuenta?.tienePassword && (
                    <div className="form-group">
                      <label className="form-label" htmlFor="mc-current-password">Contraseña actual</label>
                      <input id="mc-current-password" className="form-input" type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
                    </div>
                  )}
                  <div className="form-group">
                    <label className="form-label" htmlFor="mc-new-password">Nueva contraseña</label>
                    <input id="mc-new-password" className="form-input" type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="mc-confirm-password">Repetí la nueva contraseña</label>
                    <input id="mc-confirm-password" className="form-input" type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
                  </div>
                  <button type="submit" className="btn btn--primary" disabled={savingPassword || !newPassword || !confirmPassword || (cuenta?.tienePassword && !currentPassword)}>
                    {savingPassword ? 'Guardando...' : 'Guardar contraseña'}
                  </button>
                </form>
              </Desplegable>

              <Desplegable titulo="Pedir una copia de mis datos" detalle="Te la mandamos por mail.">
                <p>
                  La Ley N° 25.326 te da derecho a ver, corregir y borrar tus datos personales. Si nos pedís una copia,
                  te respondemos a <strong>{cuenta?.email}</strong> dentro de los 10 días hábiles.
                </p>
                <div className="mi-cuenta__acciones">
                  <button type="button" className="btn btn--primary" onClick={handleSolicitarCopiaDatos} disabled={solicitandoCopiaDatos || copiaDatosSolicitada}>
                    {copiaDatosSolicitada ? 'Solicitud enviada' : solicitandoCopiaDatos ? 'Enviando...' : 'Pedir la copia'}
                  </button>
                  <a className="btn btn--ghost" href="/privacidad" target="_blank" rel="noreferrer">Ver Política de Privacidad</a>
                </div>
              </Desplegable>

              <Desplegable titulo="Eliminar mi cuenta" detalle="Es permanente y no se puede deshacer." peligro>
                <ul>
                  <li>Dejás de tener acceso en el momento y no vas a poder volver a entrar con este mail.</li>
                  <li>Se cancelan los turnos que tengas agendados.</li>
                  <li>Se borran tu nombre, mail, teléfono y documento.</li>
                  <li>Por ley, tu historia clínica y los turnos ya realizados se conservan sin ningún dato que te identifique.</li>
                </ul>
                <form className="mi-cuenta__form" onSubmit={(e) => { e.preventDefault(); void handleDeleteAccount() }}>
                  <div className="form-group">
                    <label className="form-label" htmlFor="mc-delete-confirm-text">Escribí ELIMINAR para confirmar</label>
                    <input id="mc-delete-confirm-text" className="form-input" type="text" value={deleteConfirmText} onChange={(e) => setDeleteConfirmText(e.target.value)} autoComplete="off" />
                  </div>
                  {cuenta?.tienePassword && (
                    <div className="form-group">
                      <label className="form-label" htmlFor="mc-delete-password">Tu contraseña</label>
                      <input id="mc-delete-password" className="form-input" type="password" autoComplete="current-password" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} />
                    </div>
                  )}
                  <button type="submit" className="btn btn--danger" disabled={deleting || deleteConfirmText.trim().toUpperCase() !== 'ELIMINAR' || (cuenta?.tienePassword && !deletePassword)}>
                    {deleting ? 'Eliminando...' : 'Eliminar definitivamente'}
                  </button>
                </form>
              </Desplegable>
            </div>
          </section>
        </div>
      </main>

      <footer className="privacy-page__footer">
        © {new Date().getFullYear()} Tranqui App. Todos los derechos reservados.
      </footer>
    </div>
  )
}
