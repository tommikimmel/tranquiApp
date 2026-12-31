import { useState, useEffect } from 'react'
import { Icon } from './Icon'
import { api } from '../api/api'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { useAlert } from '../context/AlertContext'
import ChoosePlanView from './ChoosePlanView'
import { GOOGLE_LOGIN_ENABLED, DEMO_ACTIVA, EMBUDO_WEB } from '../constants/features'
import { textoPermisoAnalisis } from '../constants/permisoAnalisis'
import { entrarDemo } from '../demo/modoDemo'

interface LoginPageProps {
  onLoginSuccess: (user: any) => void
  onBack: () => void
}

function IconMail({ size = 36 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" width={size} height={size} aria-hidden="true">
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <path d="M22 6l-10 7L2 6" />
    </svg>
  )
}

function IconKey({ size = 36 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" width={size} height={size} aria-hidden="true">
      <circle cx="7.5" cy="15.5" r="5.5" />
      <path d="M11.5 11.5L21 2M16 7l2 2M19 4l2 2" />
    </svg>
  )
}

function IconLock({ size = 36 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" width={size} height={size} aria-hidden="true">
      <rect x="3" y="11" width="18" height="11" rx="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  )
}

function IconPatient({ size = 26 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" width={size} height={size} aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" />
    </svg>
  )
}

type CampoRegistro = 'profesion' | 'nombre' | 'apellido' | 'email' | 'password' | 'terminos'

// Orden en que aparecen en el formulario: el resumen y el foco siguen este orden.
const CAMPOS_REGISTRO: { campo: CampoRegistro; idCampo: string; nombre: string }[] = [
  { campo: 'profesion', idCampo: 'registro-profesion-psicologo', nombre: 'Profesión' },
  { campo: 'nombre', idCampo: 'registro-nombre', nombre: 'Nombre' },
  { campo: 'apellido', idCampo: 'registro-apellido', nombre: 'Apellido' },
  { campo: 'email', idCampo: 'registro-email', nombre: 'Email' },
  { campo: 'password', idCampo: 'registro-password', nombre: 'Contraseña' },
  { campo: 'terminos', idCampo: 'acceptedTermsRegister', nombre: 'Términos' },
]

// Lista todo lo que le falta a la contraseña (no solo la primera regla), para que se corrija de una vez.
function faltantesPassword(pass: string): string[] {
  const faltan: string[] = []
  if (pass.length < 8) faltan.push(`al menos 8 caracteres (tiene ${pass.length})`)
  if (!/[A-Z]/.test(pass)) faltan.push('una mayúscula')
  if (!/[a-z]/.test(pass)) faltan.push('una minúscula')
  if (!/[0-9]/.test(pass)) faltan.push('un número')
  return faltan
}

function unirConY(partes: string[]): string {
  return partes.length <= 1 ? partes.join('') : `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`
}

function Chevron({ hacia }: { hacia: 'izquierda' | 'derecha' }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points={hacia === 'derecha' ? '9 6 15 12 9 18' : '15 6 9 12 15 18'} />
    </svg>
  );
}

function IconStethoscope({ size = 26 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" width={size} height={size} aria-hidden="true">
      <path d="M4.5 3v6a4.5 4.5 0 0 0 9 0V3" />
      <path d="M8.5 13.5V17a5 5 0 0 0 10 0v-2" />
      <circle cx="18.5" cy="13" r="2" />
    </svg>
  )
}

function IconAlertTriangle({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" width={size} height={size} aria-hidden="true">
      <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      <line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  )
}

export default function LoginPage({ onLoginSuccess, onBack }: LoginPageProps) {
  useDocumentTitle('Iniciar sesión — Tranqui App')
  const { showAlert } = useAlert()
  // "Crear cuenta" en la landing llega con ?registro: abre directo en el alta.
  const [activeTab, setActiveTab] = useState<'login' | 'register' | 'verify' | 'forgot' | 'reset' | 'choose-plan'>(
    () => new URLSearchParams(window.location.search).has('registro') ? 'register' : 'login'
  )
  // El alta arranca eligiendo el camino (paciente o profesional). Los enlaces directos
  // ?registro&profesional (el "Crear mi cuenta" de la demo) y ?registro&paciente lo saltean.
  const [role, setRole] = useState<'PACIENTE' | 'PSIQUIATRA'>(
    () => new URLSearchParams(window.location.search).has('profesional') ? 'PSIQUIATRA' : 'PACIENTE'
  )
  const [pasoRegistro, setPasoRegistro] = useState<'elegir' | 'datos'>(() => {
    const q = new URLSearchParams(window.location.search)
    return q.has('profesional') || q.has('paciente') ? 'datos' : 'elegir'
  })
  const [profesion, setProfesion] = useState<'psicologo' | 'psiquiatra' | null>(null)
  const elegirCamino = (camino: 'PACIENTE' | 'PSIQUIATRA') => {
    setRole(camino)
    setPasoRegistro('datos')
  }
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  
  const [mostrarPassword, setMostrarPassword] = useState(false)

  // Login form state
  const [loginEmail, setLoginEmail] = useState('')
  const [loginPassword, setLoginPassword] = useState('')

  // Signup form state
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [nombre, setNombre] = useState('')
  const [apellido, setApellido] = useState('')
  const [acceptedTerms, setAcceptedTerms] = useState(false)
  const [aceptaAnalisis, setAceptaAnalisis] = useState(false)
  const [erroresReg, setErroresReg] = useState<Partial<Record<CampoRegistro, string>>>({})
  const limpiarError = (campo: CampoRegistro) =>
    setErroresReg(prev => (prev[campo] ? { ...prev, [campo]: undefined } : prev))

  // Email Verification State
  const [pendingEmail, setPendingEmail] = useState('')
  const [verifyCode, setVerifyCode] = useState('')

  // Forgot / Reset Password State
  const [forgotEmail, setForgotEmail] = useState('')
  const [resetCode, setResetCode] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmNewPassword, setConfirmNewPassword] = useState('')

  const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  const validatePassword = (pass: string): string | null => {
    if (pass.length < 8) return 'La contraseña debe tener al menos 8 caracteres.'
    if (!/[A-Z]/.test(pass)) return 'La contraseña debe incluir al menos una letra mayúscula.'
    if (!/[a-z]/.test(pass)) return 'La contraseña debe incluir al menos una letra minúscula.'
    if (!/[0-9]/.test(pass)) return 'La contraseña debe incluir al menos un número.'
    return null
  }

  const handleGoogleLogin = async (token: string) => {
    setLoading(true)
    setError(null)
    try {
      const user = await api.loginGoogle(token)
      localStorage.setItem('tranqui_user', JSON.stringify(user));
      onLoginSuccess(user)
    } catch (err: any) {
      console.error('Error de autenticación Google:', err)
      setError((err.message !== 'Unauthorized' && err.message) || 'No se pudo iniciar sesión. Por favor, intentá de nuevo.')
    } finally {
      setLoading(false)
    }
  }

  // Load Google Identity Services and (re)render the button every time the login tab's
  // <div id="google-signin-btn"> mounts. That div only exists while activeTab === 'login' —
  // switching to "Registrarse" unmounts it (destroying the GSI iframe inside), and GSI never
  // redraws it on its own when the div reappears, so this must re-run on every switch back to
  // "Iniciar Sesión", not just once on the component's first mount.
  useEffect(() => {
    if (activeTab !== 'login' || !GOOGLE_LOGIN_ENABLED) return

    const scriptId = 'google-gsi-client'
    const renderGoogleButton = () => {
      // @ts-ignore
      if (window.google) {
        // @ts-ignore
        window.google.accounts.id.initialize({
          // Must match the backend's GOOGLE_CLIENT_ID (google.client-id) — otherwise the ID
          // token's audience won't match what GoogleAuthService verifies and every Google
          // sign-in attempt is rejected with 401 "Token de Google inválido".
          client_id: "468339217921-8i4vi6uhsu09rf87f1sovgiltd9rdc61.apps.googleusercontent.com",
          callback: (response: any) => {
            handleGoogleLogin(response.credential)
          }
        })
        // @ts-ignore
        window.google.accounts.id.renderButton(
          document.getElementById("google-signin-btn"),
          { theme: "outline", size: "large", width: 376 }
        )
      }
    }

    if (!document.getElementById(scriptId)) {
      const script = document.createElement('script')
      script.id = scriptId
      script.src = 'https://accounts.google.com/gsi/client'
      script.async = true;
      script.defer = true;
      script.onload = renderGoogleButton
      document.body.appendChild(script)
    } else {
      setTimeout(renderGoogleButton, 100)
    }
  }, [activeTab])

  const handleFormLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!loginEmail || !loginPassword) {
      showAlert('Por favor, completá todos los campos.', 'warning')
      return
    }
    setLoading(true)
    try {
      const user = await api.login({ email: loginEmail.trim().toLowerCase(), password: loginPassword })
      localStorage.setItem('tranqui_user', JSON.stringify(user));
      onLoginSuccess(user)
    } catch (err: any) {
      // En el login, el 401 de la API ("Unauthorized") es un email o una contraseña equivocados.
      const errMsg = err.message === 'Unauthorized'
        ? 'El email o la contraseña no son correctos.'
        : err.message || 'Credenciales no válidas.'
      showAlert(errMsg, 'error')
      if (errMsg.includes('verificar tu correo')) {
        setPendingEmail(loginEmail.trim().toLowerCase())
        setActiveTab('verify')
      }
    } finally {
      setLoading(false)
    }
  }

  const handleFormRegister = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanEmail = email.trim().toLowerCase()
    const errores: Partial<Record<CampoRegistro, string>> = {}
    if (role === 'PSIQUIATRA' && !profesion) errores.profesion = 'Elegí si sos psicólogo/a o psiquiatra.'
    if (!nombre.trim()) errores.nombre = 'Falta tu nombre.'
    if (!apellido.trim()) errores.apellido = 'Falta tu apellido.'
    if (!cleanEmail) errores.email = 'Falta tu email.'
    else if (!EMAIL_REGEX.test(cleanEmail)) errores.email = 'El email no es válido: tiene que tener @ y un dominio, por ejemplo nombre@gmail.com.'
    if (!password) errores.password = 'Falta la contraseña.'
    else {
      const faltan = faltantesPassword(password)
      if (faltan.length > 0) errores.password = `A la contraseña le falta ${unirConY(faltan)}.`
    }
    if (!acceptedTerms) errores.terminos = 'Tenés que aceptar los términos de servicio y la política de privacidad.'

    setErroresReg(errores)
    const primero = CAMPOS_REGISTRO.find(c => errores[c.campo])
    if (primero) {
      document.getElementById(primero.idCampo)?.focus()
      return
    }

    setLoading(true)
    try {
      await api.register({
        email: cleanEmail,
        password,
        rol: role,
        nombre: nombre.trim(),
        apellido: apellido.trim(),
        aceptaTerminos: true,
        ...(EMBUDO_WEB ? { aceptaAnalisis } : {}),
        // Define el plan (psicólogo: Consultorio; psiquiatra: Clínico, con recetas) y cómo aparece en el
        // buscador. Sin esto el backend asume psiquiatra.
        ...(role === 'PSIQUIATRA' && profesion ? {
          profession: profesion,
          titulo: profesion === 'psiquiatra' ? 'Médico/a Psiquiatra' : 'Lic. en Psicología',
          specialty: profesion === 'psiquiatra' ? 'Psiquiatría' : 'Psicología Clínica',
        } : {}),
      })
      setPendingEmail(cleanEmail)
      if (role === 'PSIQUIATRA') {
        // Los profesionales ven el catálogo de planes antes que nada — recién al continuar pasan
        // a verificar el email (ver ChoosePlanView, variant "post-register").
        setActiveTab('choose-plan')
      } else {
        showAlert('¡Registro exitoso! Enviamos un código de 6 dígitos a tu correo para activar tu cuenta.', 'success')
        setActiveTab('verify')
      }
    } catch (err: any) {
      showAlert(err.message || 'Error al intentar registrarse.', 'error')
    } finally {
      setLoading(false)
    }
  }

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault()
    const targetEmail = (pendingEmail || loginEmail || email).trim().toLowerCase()
    if (!verifyCode || verifyCode.trim().length !== 6) {
      showAlert('Ingresá el código de 6 dígitos recibido por correo.', 'warning')
      return
    }
    setLoading(true)
    try {
      await api.verifyEmail({ email: targetEmail, codigo: verifyCode.trim() })
      showAlert('¡Email verificado con éxito! Ya podés iniciar sesión.', 'success')
      setLoginEmail(targetEmail)
      setLoginPassword(password)
      setActiveTab('login')
      setVerifyCode('')
    } catch (err: any) {
      showAlert(err.message || 'Código de verificación incorrecto o expirado.', 'error')
    } finally {
      setLoading(false)
    }
  }

  const handleResendCode = async (e?: React.MouseEvent) => {
    e?.preventDefault()
    const targetEmail = (pendingEmail || loginEmail || email).trim().toLowerCase()
    if (!targetEmail) {
      showAlert('No se encontró una dirección de correo válida para reenviar el código.', 'error')
      return
    }
    setLoading(true)
    try {
      await api.resendCode({ email: targetEmail })
      showAlert('Se envió un nuevo código de verificación a tu correo.', 'success')
    } catch (err: any) {
      showAlert(err.message || 'No se pudo reenviar el código.', 'error')
    } finally {
      setLoading(false)
    }
  }

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    const targetEmail = forgotEmail.trim().toLowerCase()
    if (!targetEmail || !EMAIL_REGEX.test(targetEmail)) {
      showAlert('Ingresá un formato de email válido.', 'warning')
      return
    }
    setLoading(true)
    try {
      await api.forgotPassword({ email: targetEmail })
      showAlert('Si el correo está registrado, recibirás un código de 6 dígitos.', 'success')
      setActiveTab('reset')
    } catch (err: any) {
      showAlert(err.message || 'Error al solicitar la recuperación de contraseña.', 'error')
    } finally {
      setLoading(false)
    }
  }

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    const targetEmail = forgotEmail.trim().toLowerCase()
    if (!resetCode || resetCode.trim().length !== 6) {
      showAlert('Ingresá el código de 6 dígitos enviado a tu correo.', 'warning')
      return
    }
    const passErr = validatePassword(newPassword)
    if (passErr) {
      showAlert(passErr, 'warning')
      return
    }
    if (newPassword !== confirmNewPassword) {
      showAlert('Las contraseñas no coinciden.', 'warning')
      return
    }

    setLoading(true)
    try {
      await api.resetPassword({
        email: targetEmail,
        codigo: resetCode.trim(),
        newPassword
      })
      showAlert('¡Tu contraseña fue actualizada con éxito! Ya podés iniciar sesión.', 'success')
      setActiveTab('login')
      setLoginEmail(targetEmail)
      setLoginPassword(newPassword)
      setResetCode('')
      setNewPassword('')
      setConfirmNewPassword('')
    } catch (err: any) {
      showAlert(err.message || 'No se pudo restablecer la contraseña.', 'error')
    } finally {
      setLoading(false)
    }
  }

  if (activeTab === 'choose-plan') {
    return (
      <ChoosePlanView
        variant="post-register"
        profession={profesion}
        onContinue={() => {
          showAlert('¡Registro exitoso! Enviamos un código de 6 dígitos a tu correo para activar tu cuenta.', 'success')
          setActiveTab('verify')
        }}
      />
    )
  }

  const irA = (tab: typeof activeTab) => { setActiveTab(tab); setError(null); setSuccess(null); }

  return (
    <div className="login-container acceso">
      <div className="acceso__tarjeta">
        {/* Back button */}
        <button type="button" onClick={onBack} className="acceso__volver">
          <Icon.ArrowLeft /> Volver a la página principal
        </button>

        <div className="acceso__marca">
          <img src="/tranqui-icon.png" alt="" width={48} height={50} className="acceso__logo" />
          <span className="acceso__nombre">Tranqui App</span>
          <p className="acceso__sub">
            {activeTab === 'login' && 'Ingresá a tu cuenta profesional o paciente'}
            {activeTab === 'register' && 'Creá tu cuenta en un minuto'}
            {activeTab === 'verify' && 'Verificá tu correo electrónico'}
            {activeTab === 'forgot' && 'Recuperá el acceso a tu cuenta'}
            {activeTab === 'reset' && 'Creá tu nueva contraseña'}
          </p>
        </div>

        {(activeTab === 'login' || activeTab === 'register') && (
          <div className="segmentado acceso__pestanas" role="group" aria-label="Iniciar sesión o registrarse">
            <button
              type="button"
              className="segmentado__opcion"
              aria-pressed={activeTab === 'login'}
              onClick={() => irA('login')}
            >
              Iniciar Sesión
            </button>
            <button
              type="button"
              className="segmentado__opcion"
              aria-pressed={activeTab === 'register'}
              onClick={() => irA('register')}
            >
              Registrarse
            </button>
          </div>
        )}

        {error && (
          <div role="alert" className="aviso-acceso aviso-acceso--error">
            <IconAlertTriangle size={18} />
            <div className="aviso-acceso__cuerpo">
              <div>{error}</div>
              {error.includes('verificar tu correo') && (
                <button
                  type="button"
                  className="btn btn--sm btn--primary aviso-acceso__accion"
                  onClick={() => irA('verify')}
                >
                  Ingresar código de verificación
                </button>
              )}
            </div>
          </div>
        )}

        {success && (
          <div role="status" className="aviso-acceso aviso-acceso--exito">
            {success}
          </div>
        )}

        {/* ── TAB 1: LOGIN ── */}
        {activeTab === 'login' && (
          <form onSubmit={handleFormLogin} className="acceso__form">
            <div className="form-group">
              <label className="form-label" htmlFor="login-email">Email</label>
              <input
                id="login-email"
                type="email"
                className="form-input"
                placeholder="ejemplo@correo.com"
                autoComplete="email"
                inputMode="email"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <div className="acceso__fila-label">
                <label className="form-label" htmlFor="login-password">Contraseña</label>
                <button type="button" className="acceso__link" onClick={() => irA('forgot')}>
                  ¿Olvidaste tu contraseña?
                </button>
              </div>
              <input
                id="login-password"
                type="password"
                className="form-input"
                placeholder="********"
                autoComplete="current-password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                required
              />
            </div>
            <button type="submit" disabled={loading} className="btn btn--primary btn--bloque">
              {loading ? 'Iniciando sesión...' : 'Iniciar Sesión'}
            </button>

            {GOOGLE_LOGIN_ENABLED && (
              <>
                <div className="acceso__separador"><span>o ingresar con</span></div>
                <div id="google-signin-btn" className="acceso__google" />
                <p className="acceso__legal">
                  Al continuar con Google, aceptás nuestra{' '}
                  <a href="/privacidad" target="_blank" rel="noreferrer">Política de Privacidad</a>.
                </p>
              </>
            )}

            {DEMO_ACTIVA && (
              <p className="login-demo">
                ¿Sos profesional y querés ver el panel antes de registrarte?{' '}
                <button type="button" className="login-demo__boton" onClick={() => entrarDemo()}>Probar panel</button>
              </p>
            )}
          </form>
        )}

        {/* ── TAB 2: REGISTER ── */}
        {activeTab === 'register' && pasoRegistro === 'elegir' && (
          <div className="registro-paso registro-paso--elegir">
            <h2 className="registro-titulo">¿Cómo vas a usar Tranqui?</h2>
            <div className="registro-caminos">
              <button type="button" className="registro-camino" onClick={() => elegirCamino('PACIENTE')}>
                <span className="registro-camino__icono"><IconPatient size={22} /></span>
                <span className="registro-camino__texto">
                  <span className="registro-camino__nombre">Soy paciente</span>
                  <span className="registro-camino__detalle">Busco un profesional y reservo turnos.</span>
                </span>
                <span className="registro-camino__flecha"><Chevron hacia="derecha" /></span>
              </button>
              <button type="button" className="registro-camino" onClick={() => elegirCamino('PSIQUIATRA')}>
                <span className="registro-camino__icono"><IconStethoscope size={22} /></span>
                <span className="registro-camino__texto">
                  <span className="registro-camino__nombre">Soy profesional</span>
                  <span className="registro-camino__detalle">Atiendo pacientes con Tranqui.</span>
                </span>
                <span className="registro-camino__flecha"><Chevron hacia="derecha" /></span>
              </button>
            </div>
          </div>
        )}

        {activeTab === 'register' && pasoRegistro === 'datos' && (
          <form onSubmit={handleFormRegister} noValidate className="registro-paso registro-paso--datos">
            <div className="registro-encabezado">
              <h2 className="registro-titulo">{role === 'PACIENTE' ? 'Cuenta de paciente' : 'Cuenta de profesional'}</h2>
              <button type="button" className="registro-volver" onClick={() => setPasoRegistro('elegir')}>
                <Chevron hacia="izquierda" />Cambiar
              </button>
            </div>

            {CAMPOS_REGISTRO.some(c => erroresReg[c.campo]) && (
              <div className="registro-resumen-errores" role="alert">
                <p className="registro-resumen-errores__titulo">Para crear la cuenta falta corregir:</p>
                <ul>
                  {CAMPOS_REGISTRO.filter(c => erroresReg[c.campo]).map(c => (
                    <li key={c.campo}>
                      <a href={`#${c.idCampo}`} onClick={(ev) => { ev.preventDefault(); document.getElementById(c.idCampo)?.focus() }}>
                        <strong>{c.nombre}:</strong> {erroresReg[c.campo]}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {role === 'PSIQUIATRA' && (
              <div className="form-group">
                <span className="form-label form-label--required" id="registro-profesion-label">Profesión</span>
                <div className={`registro-profesion${erroresReg.profesion ? ' registro-profesion--error' : ''}`} role="radiogroup"
                  aria-labelledby="registro-profesion-label" aria-invalid={!!erroresReg.profesion || undefined}
                  aria-describedby={erroresReg.profesion ? 'registro-profesion-error' : undefined}>
                  {([
                    ['psicologo', 'Psicólogo/a'],
                    ['psiquiatra', 'Psiquiatra'],
                  ] as const).map(([valor, nombreProfesion]) => (
                    <button
                      key={valor}
                      id={`registro-profesion-${valor}`}
                      type="button"
                      role="radio"
                      aria-checked={profesion === valor}
                      className={`registro-profesion__opcion ${profesion === valor ? 'registro-profesion__opcion--activa' : ''}`}
                      onClick={() => { setProfesion(valor); limpiarError('profesion') }}
                    >
                      {nombreProfesion}
                    </button>
                  ))}
                </div>
                {erroresReg.profesion && <span id="registro-profesion-error" className="registro-error-campo">{erroresReg.profesion}</span>}
              </div>
            )}

            <div className="registro-nombre-apellido">
              <div className="form-group">
                <label className="form-label form-label--required" htmlFor="registro-nombre">Nombre</label>
                <input id="registro-nombre" aria-invalid={!!erroresReg.nombre || undefined} aria-describedby={erroresReg.nombre ? 'registro-nombre-error' : undefined} type="text" className="form-input" autoComplete="given-name"
                  value={nombre} onChange={(e) => { setNombre(e.target.value); limpiarError('nombre') }} required />
                {erroresReg.nombre && <span id="registro-nombre-error" className="registro-error-campo">{erroresReg.nombre}</span>}
              </div>
              <div className="form-group">
                <label className="form-label form-label--required" htmlFor="registro-apellido">Apellido</label>
                <input id="registro-apellido" aria-invalid={!!erroresReg.apellido || undefined} aria-describedby={erroresReg.apellido ? 'registro-apellido-error' : undefined} type="text" className="form-input" autoComplete="family-name"
                  value={apellido} onChange={(e) => { setApellido(e.target.value); limpiarError('apellido') }} required />
                {erroresReg.apellido && <span id="registro-apellido-error" className="registro-error-campo">{erroresReg.apellido}</span>}
              </div>
            </div>

            <div className="form-group">
              <label className="form-label form-label--required" htmlFor="registro-email">Email</label>
              <input id="registro-email" aria-invalid={!!erroresReg.email || undefined} aria-describedby={erroresReg.email ? 'registro-email-error' : undefined} type="email" className="form-input" autoComplete="email" inputMode="email"
                placeholder="ejemplo@correo.com" value={email} onChange={(e) => { setEmail(e.target.value); limpiarError('email') }} required />
              {erroresReg.email && <span id="registro-email-error" className="registro-error-campo">{erroresReg.email}</span>}
            </div>

            <div className="form-group">
              <label className="form-label form-label--required" htmlFor="registro-password">Contraseña</label>
              <div className="registro-password">
                <input id="registro-password" aria-invalid={!!erroresReg.password || undefined} aria-describedby={erroresReg.password ? 'registro-password-error registro-password-ayuda' : 'registro-password-ayuda'} type={mostrarPassword ? 'text' : 'password'} className="form-input form-input--con-boton"
                  autoComplete="new-password"
                  value={password} onChange={(e) => { setPassword(e.target.value); limpiarError('password') }} required />
                <button type="button" className="registro-ver-password"
                  aria-label={mostrarPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  aria-pressed={mostrarPassword} onClick={() => setMostrarPassword(v => !v)}>
                  {mostrarPassword ? <Icon.EyeOff /> : <Icon.Eye />}
                </button>
              </div>
              {erroresReg.password && <span id="registro-password-error" className="registro-error-campo">{erroresReg.password}</span>}
              <span id="registro-password-ayuda" className="form-helper">Mínimo 8 caracteres, con una mayúscula, una minúscula y un número.</span>
            </div>

            <div className="form-group form-group--checkbox registro-terminos">
              <input
                id="acceptedTermsRegister"
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => { setAcceptedTerms(e.target.checked); limpiarError('terminos') }}
                aria-invalid={!!erroresReg.terminos || undefined}
                aria-describedby={erroresReg.terminos ? 'registro-terminos-error' : undefined}
              />
              <label htmlFor="acceptedTermsRegister">
                Acepto los <a href="/terminos" target="_blank" rel="noreferrer">términos de servicio</a> y la{' '}
                <a href="/privacidad" target="_blank" rel="noreferrer">política de privacidad</a> de Tranqui App.<span className="registro-requerido" aria-hidden="true"> *</span>
              </label>
            </div>
            {erroresReg.terminos && <span id="registro-terminos-error" className="registro-error-campo registro-error-campo--terminos">{erroresReg.terminos}</span>}

            {EMBUDO_WEB && (
              <div className="form-group form-group--checkbox registro-terminos">
                <input id="aceptaAnalisisRegister" type="checkbox" checked={aceptaAnalisis} onChange={(e) => setAceptaAnalisis(e.target.checked)} />
                <label htmlFor="aceptaAnalisisRegister">{textoPermisoAnalisis(role === 'PSIQUIATRA')}</label>
              </div>
            )}

            <button type="submit" disabled={loading} className="btn btn--primary btn--bloque">
              {loading ? 'Creando cuenta...' : 'Crear cuenta'}
            </button>

            {role === 'PACIENTE' ? (
              <p className="form-helper registro-pie">
                Tu DNI y tu obra social te los pedimos recién cuando reserves tu primer turno.
              </p>
            ) : (
              <p className="form-helper registro-pie">
                Después elegís tu plan y completás tu matrícula y tu perfil desde el panel.{' '}
                {DEMO_ACTIVA && <button type="button" className="login-demo__boton" onClick={() => entrarDemo()}>Probar panel</button>}
              </p>
            )}
          </form>
        )}

        {/* ── TAB 3: VERIFY EMAIL ── */}
        {activeTab === 'verify' && (
          <form onSubmit={handleVerifyEmail} className="acceso__form">
            <div className="acceso__cabecera">
              <span className="acceso__icono acceso__icono--azul"><IconMail size={28} /></span>
              <h3 className="acceso__titulo">Confirmación de Email</h3>
              <p className="acceso__texto">Ingresá el código de 6 dígitos enviado a tu casilla:</p>
              <div className="acceso__email">
                {pendingEmail || loginEmail || email || 'tu casilla de correo'}
              </div>
            </div>

            <div className="form-group">
              <label className="form-label form-label--required" htmlFor="verify-code">Código de Verificación</label>
              <input
                id="verify-code"
                type="text"
                className="form-input form-input--codigo"
                placeholder="123456"
                maxLength={6}
                inputMode="numeric"
                autoComplete="one-time-code"
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value)}
                required
              />
            </div>

            <button type="submit" disabled={loading} className="btn btn--primary btn--bloque">
              {loading ? 'Verificando...' : 'Verificar y Activar Cuenta'}
            </button>

            <div className="acceso__links">
              <button type="button" onClick={handleResendCode} disabled={loading} className="acceso__link">
                {loading ? 'Enviando...' : 'Reenviar código'}
              </button>
              <button type="button" onClick={() => { setActiveTab('login'); }} className="acceso__link acceso__link--gris">
                Volver a Iniciar Sesión
              </button>
            </div>
          </form>
        )}

        {/* ── TAB 4: FORGOT PASSWORD ── */}
        {activeTab === 'forgot' && (
          <form onSubmit={handleForgotPassword} className="acceso__form">
            <div className="acceso__cabecera">
              <span className="acceso__icono acceso__icono--azul"><IconKey size={28} /></span>
              <h3 className="acceso__titulo">Recuperar Contraseña</h3>
              <p className="acceso__texto">
                Ingresá la dirección de correo con la que te registraste para enviarte un código de recuperación.
              </p>
            </div>

            <div className="form-group">
              <label className="form-label form-label--required" htmlFor="forgot-email">Email Registrado</label>
              <input
                id="forgot-email"
                type="email"
                className="form-input"
                placeholder="ejemplo@correo.com"
                autoComplete="email"
                inputMode="email"
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                required
              />
            </div>

            <button type="submit" disabled={loading} className="btn btn--primary btn--bloque">
              {loading ? 'Enviando...' : 'Enviar Código de Recuperación'}
            </button>

            <button type="button" onClick={() => { setActiveTab('login'); }} className="acceso__link acceso__link--gris acceso__link--centro">
              <Icon.ArrowLeft /> Volver a Iniciar Sesión
            </button>
          </form>
        )}

        {/* ── TAB 5: RESET PASSWORD ── */}
        {activeTab === 'reset' && (
          <form onSubmit={handleResetPassword} className="acceso__form">
            <div className="acceso__cabecera">
              <span className="acceso__icono"><IconLock size={28} /></span>
              <h3 className="acceso__titulo">Restablecer Contraseña</h3>
              <p className="acceso__texto">Ingresá el código de 6 dígitos recibido y definí tu nueva clave.</p>
            </div>

            <div className="form-group">
              <label className="form-label form-label--required" htmlFor="reset-code">Código de 6 dígitos</label>
              <input
                id="reset-code"
                type="text"
                className="form-input form-input--codigo"
                placeholder="123456"
                maxLength={6}
                inputMode="numeric"
                autoComplete="one-time-code"
                value={resetCode}
                onChange={(e) => setResetCode(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label form-label--required" htmlFor="reset-password">Nueva Contraseña</label>
              <input
                id="reset-password"
                type="password"
                className="form-input"
                placeholder="********"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label form-label--required" htmlFor="reset-password-confirmar">Confirmar Nueva Contraseña</label>
              <input
                id="reset-password-confirmar"
                type="password"
                className="form-input"
                placeholder="********"
                autoComplete="new-password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                required
              />
            </div>

            <p className="acceso__nota">
              <strong>Requisitos:</strong> Mínimo 8 caracteres, al menos una mayúscula, una minúscula y un número.
            </p>

            <button type="submit" disabled={loading} className="btn btn--primary btn--bloque">
              {loading ? 'Restableciendo...' : 'Restablecer Contraseña'}
            </button>

            <button type="button" onClick={() => { setActiveTab('login'); }} className="acceso__link acceso__link--gris acceso__link--centro">
              <Icon.ArrowLeft /> Cancelar y volver a Iniciar Sesión
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
