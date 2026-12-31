import { useState, useEffect, useRef } from 'react'
import { useAutoguardado } from '../hooks/useAutoguardado'
import EstadoGuardado from './EstadoGuardado'
import ConfirmDialog from './ConfirmDialog'
import { api } from '../api/api'
import { useAlert } from '../context/AlertContext'
import { usePermisoAnalisis } from '../hooks/usePermisoAnalisis'
import { PERMISO_ANALISIS_TITULO, textoPermisoAnalisis } from '../constants/permisoAnalisis'
import { Icon } from './Icon'
import AddressMapPicker from './AddressMapPicker'
import BuscadorEspecialidad from './BuscadorEspecialidad'
import Desplegable from './Desplegable'
import VistaPreviaPerfil from './VistaPreviaPerfil'
import DateInputDDMMYYYY from './DateInputDDMMYYYY'
import MPConnectBanner from './MPConnectBanner'
import GoogleCalendarConnectBanner from './GoogleCalendarConnectBanner'
import { fechaLocal, normalizeToIsoDate } from '../utils/dashboardHelpers'
import { fileToProfilePhoto, renderProfilePhoto } from '../utils/profilePhoto'
import {
  getMissingRequirements,
  RECETAS_ELECTRONICAS_ACTIVAS,
  PROVINCIAS_ARGENTINA,
  opcionesEspecialidad,
  TRATAMIENTOS_DISPONIBLES,
  PACIENTES_ATIENDE_OPCIONES,
  SETTINGS_TABS,
  type ExperienciaLaboral,
  type Publicacion,
  type SettingsTab,
} from '../utils/medicoProfile'

// ── Settings: Tariff & Profile ─────────────────────────────────
export default function SettingsView({
  medicoInfo,
  onSave,
  mpConnected,
  mpEnabled,
  onConnect,
  onDisconnect,
  googleConnected,
  onConnectGoogle,
  onDisconnectGoogle,
  initialTab = 'perfil'
}: {
  medicoInfo: any
  onSave: (updated: any) => Promise<void>
  mpConnected: boolean
  mpEnabled?: boolean
  onConnect: () => void
  onDisconnect: () => void
  googleConnected: boolean
  onConnectGoogle: () => void
  onDisconnectGoogle: () => void
  initialTab?: SettingsTab
}) {
  const { showAlert } = useAlert();
  const [showUnmetList, setShowUnmetList] = useState(false);
  const [name, setName] = useState(medicoInfo?.nombre || '')
  const [apellido, setApellido] = useState(medicoInfo?.apellido || '')
  const [sexo, setSexo] = useState(medicoInfo?.sexo || '')
  const [fechaNacimiento, setFechaNacimiento] = useState(normalizeToIsoDate(medicoInfo?.fechaNacimiento))
  const [cuil, setCuil] = useState(medicoInfo?.cuil || '')
  const [tipoDocumento, setTipoDocumento] = useState(medicoInfo?.tipoDocumento || '')
  const [numeroDocumento, setNumeroDocumento] = useState(medicoInfo?.numeroDocumento || '')
  const [domicilioAtencion, setDomicilioAtencion] = useState(medicoInfo?.domicilioAtencion || '')
  const [domicilioLat, setDomicilioLat] = useState<number | null>(medicoInfo?.domicilioLat ?? null)
  const [domicilioLng, setDomicilioLng] = useState<number | null>(medicoInfo?.domicilioLng ?? null)
  const [domicilioAtencionTorre, setDomicilioAtencionTorre] = useState(medicoInfo?.domicilioAtencionTorre || '')
  const [domicilioAtencionPiso, setDomicilioAtencionPiso] = useState(medicoInfo?.domicilioAtencionPiso || '')
  const [domicilioAtencionDepto, setDomicilioAtencionDepto] = useState(medicoInfo?.domicilioAtencionDepto || '')
  const [domicilioAtencionBarrio, setDomicilioAtencionBarrio] = useState(medicoInfo?.domicilioAtencionBarrio || '')

  // MatriculaInfo
  const [matTipo, setMatTipo] = useState(medicoInfo?.matriculaInfo?.tipo || '')
  const [matProvincia, setMatProvincia] = useState(medicoInfo?.matriculaInfo?.provincia || '')

  const [degree, setDegree] = useState(medicoInfo?.degree || '')

  const initialSpecialty = medicoInfo?.specialty || medicoInfo?.matriculaInfo?.especialidad?.textoLibre || '';

  const [specialty, setSpecialty] = useState(initialSpecialty)

  const [matricula, setMatricula] = useState(medicoInfo?.matricula || (medicoInfo?.matriculaInfo?.numero ? String(medicoInfo.matriculaInfo.numero) : ''))
  const [fotoUrl, setFotoUrl] = useState(medicoInfo?.fotoUrl || '')

  // Foto de perfil por cámara — alternativa a "Subir foto" para médicos que no tienen una
  // foto a mano en el dispositivo. Usa getUserMedia; el stream se corta al cerrar el modal
  // (cancelar, capturar, o desmontar el componente) para no dejar la cámara del navegador
  // encendida de fondo.
  const [showCameraModal, setShowCameraModal] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)
  const cameraStreamRef = useRef<MediaStream | null>(null)

  const stopCameraStream = () => {
    cameraStreamRef.current?.getTracks().forEach(track => track.stop())
    cameraStreamRef.current = null
  }

  const handleOpenCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      showAlert('Tu navegador no permite acceder a la cámara. Probá subir una foto desde tu dispositivo.', 'error')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } })
      cameraStreamRef.current = stream
      setShowCameraModal(true)
    } catch (err) {
      console.error(err)
      showAlert('No pudimos acceder a la cámara. Revisá los permisos del navegador para este sitio.', 'error')
    }
  }

  const handleCloseCamera = () => {
    stopCameraStream()
    setShowCameraModal(false)
  }

  const handleCapturePhoto = () => {
    const video = videoRef.current
    if (!video || !video.videoWidth) return
    const dataUrl = renderProfilePhoto(video, video.videoWidth, video.videoHeight)
    if (!dataUrl) return
    setFotoUrl(dataUrl)
    handleCloseCamera()
  }

  // The video element only exists once the modal is open, so attach the already-granted
  // stream after that render instead of inside handleOpenCamera.
  useEffect(() => {
    if (showCameraModal && videoRef.current && cameraStreamRef.current) {
      videoRef.current.srcObject = cameraStreamRef.current
    }
  }, [showCameraModal])

  // Safety net: if the médico navigates away from Configuración with the modal still open,
  // don't leave the browser's camera indicator lit.
  useEffect(() => () => stopCameraStream(), [])
  // Sello y código REFEPS para recetas electrónicas — QBI2 los usa para generar la receta
  // (incluida la firma electrónica, que ahora arma la API automáticamente a partir del REFEPS).
  // El sello sugerido sale de los datos que ya cargó el médico y se aplica con "Usar este sello": con el
  // autoguardado, pre-completarlo lo grababa sin que nadie lo eligiera.
  const [codigoRefeps, setCodigoRefeps] = useState(medicoInfo?.codigoRefeps || '')
  // selloLinea1/2/3 columns are varchar(40)/varchar(40)/varchar(25) — the auto-generated
  // "Dr. {nombre} {apellido}" default bypasses the inputs' maxLength (that HTML attribute only
  // limits typing, not a value set programmatically via React state) and, for médicos with long
  // names, crashed the save with an unhandled Postgres "value too long" 500. Same slice() bound
  // as the input's maxLength and the backend check in MedicoService.actualizarPerfil.
  const [selloLinea1, setSelloLinea1] = useState<string>(medicoInfo?.selloLinea1 || '')
  const [selloLinea2, setSelloLinea2] = useState<string>(medicoInfo?.selloLinea2 || '')
  const [selloLinea3, setSelloLinea3] = useState<string>(medicoInfo?.selloLinea3 || '')
  const usarSelloSugerido = () => {
    setSelloLinea1(`Dr. ${name} ${apellido}`.trim().slice(0, 40))
    setSelloLinea2(specialty.slice(0, 40))
    setSelloLinea3(matricula ? `${matTipo} ${matricula}`.trim().slice(0, 25) : '')
  }
  const [ofreceOnline, setOfreceOnline] = useState(medicoInfo?.ofreceOnline !== undefined ? medicoInfo.ofreceOnline : true)
  const [ofrecePresencial, setOfrecePresencial] = useState(medicoInfo?.ofrecePresencial !== undefined ? medicoInfo.ofrecePresencial : false)
  const [experienciasLaborales, setExperienciasLaborales] = useState<ExperienciaLaboral[]>(() => {
    const raw = medicoInfo?.experiencia || ''
    if (!raw) return []
    try {
      if (raw.trim().startsWith('[')) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) return parsed
      }
    } catch (e) {
      // fallback
    }
    return [{ id: 'exp-1', nombreLugar: 'Experiencia laboral', desde: '', hasta: '', descripcion: raw }]
  })
  const [expForm, setExpForm] = useState<ExperienciaLaboral | null>(null)
  const [showExpModal, setShowExpModal] = useState(false)

  const formatMonthYearInput = (val: string) => {
    if (!val) return ''
    if (val.toLowerCase().startsWith('a')) return 'Actualidad'
    const digits = val.replace(/\D/g, '').slice(0, 6)
    if (!digits) return ''
    if (digits.length <= 2) return digits
    return `${digits.slice(0, 2)}/${digits.slice(2)}`
  }

  const handleSaveExpItem = () => {
    if (!expForm || !expForm.nombreLugar.trim()) return
    if (expForm.id) {
      setExperienciasLaborales(experienciasLaborales.map(item => item.id === expForm.id ? expForm : item))
    } else {
      setExperienciasLaborales([...experienciasLaborales, { ...expForm, id: 'exp-' + Date.now() }])
    }
    setExpForm(null)
    setShowExpModal(false)
  }

  const handleDeleteExpItem = (id: string) => {
    setExperienciasLaborales(experienciasLaborales.filter(item => item.id !== id))
  }

  // Contacto (obligatorio para verificación) — el email es de solo lectura (es la identidad de
  // login), solo el teléfono se edita acá.
  const [telefono, setTelefono] = useState(medicoInfo?.telefono || '')
  const [emailContacto, setEmailContacto] = useState(medicoInfo?.emailContacto || '')

  // Publicaciones (opcional) — mismo patrón de blob JSON que experienciasLaborales arriba.
  const [publicaciones, setPublicaciones] = useState<Publicacion[]>(() => {
    const raw = medicoInfo?.publicaciones || ''
    if (!raw) return []
    try {
      if (raw.trim().startsWith('[')) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) return parsed
      }
    } catch (e) {
      // fallback
    }
    return []
  })
  const [pubForm, setPubForm] = useState<Publicacion | null>(null)
  const [showPubModal, setShowPubModal] = useState(false)

  const handleSavePubItem = () => {
    if (!pubForm || !pubForm.titulo.trim() || !pubForm.link.trim()) return
    if (pubForm.id) {
      setPublicaciones(publicaciones.map(item => item.id === pubForm.id ? pubForm : item))
    } else {
      setPublicaciones([...publicaciones, { ...pubForm, id: 'pub-' + Date.now() }])
    }
    setPubForm(null)
    setShowPubModal(false)
  }

  const handleDeletePubItem = (id: string) => {
    setPublicaciones(publicaciones.filter(item => item.id !== id))
  }

  const [instagram, setInstagram] = useState(medicoInfo?.redesSociales?.instagram || '')
  const [linkedin, setLinkedin] = useState(medicoInfo?.redesSociales?.linkedin || '')
  const [sitioWeb, setSitioWeb] = useState(medicoInfo?.redesSociales?.sitioWeb || '')

  // Public profile info (shown to patients on the booking page, required for account verification)
  const [descripcionPerfil, setDescripcionPerfil] = useState(medicoInfo?.descripcionPerfil || '')
  const [selectedTags, setSelectedTags] = useState<string[]>(medicoInfo?.tags || [])
  const [pacientesAtiende, setPacientesAtiende] = useState<string[]>(medicoInfo?.pacientesAtiende || [])
  const [institucionFormacion, setInstitucionFormacion] = useState(medicoInfo?.institucionFormacion || '')
  const [aniosExperiencia, setAniosExperiencia] = useState(medicoInfo?.aniosExperiencia ?? '')

  const toggleFromList = (list: string[], setList: (l: string[]) => void, value: string) => {
    setList(list.includes(value) ? list.filter(v => v !== value) : [...list, value])
  }

  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab)
  const permisoAnalisis = usePermisoAnalisis()
  // Novedades de Tranqui (Broadcasts de Resend). El estado real vive en Resend.
  const [novedades, setNovedades] = useState(true)
  const [savingNovedades, setSavingNovedades] = useState(false)
  useEffect(() => {
    if (activeTab !== 'avisos') return
    api.obtenerSuscripcionNovedades()
      .then((r) => setNovedades(r.recibir !== false))
      .catch(() => { /* se queda con el valor por defecto */ })
  }, [activeTab])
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

  // Suscripción — mismo endpoint que ya usa Mi Cuenta (paciente), portado
  // acá porque el profesional gestiona su perfil desde Configuración, no desde /mi-cuenta.
  const [mySub, setMySub] = useState<any>(null)
  const [cancellingSub, setCancellingSub] = useState(false)

  useEffect(() => {
    api.getMySubscription().then((s: any) => setMySub(s)).catch(() => {})
  }, [])

  const [showCancelSubDialog, setShowCancelSubDialog] = useState(false);
  // null si no hay un período por delante: entonces cancelar no deja acceso que prometer.
  const fechaFinSuscripcion = mySub?.currentPeriodEnd && new Date(mySub.currentPeriodEnd) > new Date()
    ? new Date(mySub.currentPeriodEnd).toLocaleDateString('es-AR') : null;
  const handleCancelarSuscripcion = () => setShowCancelSubDialog(true);
  const confirmarCancelacionSuscripcion = () => {
    setShowCancelSubDialog(false);
    setCancellingSub(true);
    api.cancelMySubscription()
      .then((res: any) => {
        showAlert(res?.message || 'Suscripción cancelada exitosamente.', 'success');
        return api.getMySubscription();
      })
      .then((s: any) => setMySub(s))
      .catch((err: any) => {
        showAlert(err?.message || 'Error al cancelar la suscripción.', 'error');
      })
      .finally(() => setCancellingSub(false));
  };

  const isValidUrl = (urlStr: string) => {
    try {
      const parsed = new URL(urlStr);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  };

  // ── Autoguardado ───────────────────────────────────────────────
  // Cada campo se valida por separado: uno inválido muestra su error y no se manda (queda el último
  // valor guardado), pero no frena al resto. Las reglas son las mismas que tenía el viejo botón
  // "Guardar" (ver el historial de este archivo para el porqué de cada una).
  const numDocStr = String(numeroDocumento ?? '').trim()
  const cuilStr = String(cuil ?? '').trim()
  const matStr = String(matricula ?? '').trim()
  const refepsStr = String(codigoRefeps ?? '').trim()
  const domicilioStr = String(domicilioAtencion ?? '').trim()
  const hoyIso = fechaLocal()

  const normalizarUrl = (valor: string, dominio?: string): { url: string; valida: boolean } => {
    let url = valor ? valor.trim() : ''
    if (!url) return { url: '', valida: true }
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url
    return { url, valida: isValidUrl(url) && (!dominio || url.toLowerCase().includes(dominio)) }
  }
  const instagramNorm = normalizarUrl(instagram, 'instagram.com')
  const linkedinNorm = normalizarUrl(linkedin, 'linkedin.com')
  const sitioWebNorm = normalizarUrl(sitioWeb)

  const erroresCampos: Partial<Record<string, string>> = {}
  if (numDocStr && !/^\d+$/.test(numDocStr)) erroresCampos.numeroDocumento = 'El número de documento debe contener únicamente dígitos, sin letras, puntos ni guiones.'
  else if (numDocStr && (numDocStr.length < 7 || numDocStr.length > 8)) erroresCampos.numeroDocumento = 'El número de documento debe tener entre 7 y 8 dígitos.'
  if (fechaNacimiento && (fechaNacimiento > hoyIso || fechaNacimiento < '1900-01-01')) erroresCampos.fechaNacimiento = 'La fecha de nacimiento debe ser una fecha verídica (entre 1900 y hoy).'
  if (cuilStr && !/^\d+$/.test(cuilStr)) erroresCampos.cuil = 'El CUIL/CUIT debe ser un número válido, sin letras, guiones ni puntos.'
  if (matStr && !/^\d+$/.test(matStr)) erroresCampos.matricula = 'El número de matrícula debe contener únicamente dígitos.'
  else if (matStr && (matStr.length < 3 || matStr.length > 10)) erroresCampos.matricula = 'El número de matrícula debe tener entre 3 y 10 dígitos.'
  if (refepsStr && !/^\d{12}$/.test(refepsStr)) erroresCampos.codigoRefeps = 'El código REFEPS debe tener exactamente 12 dígitos. Lo podés consultar en sisa.msal.gov.ar.'
  if (selloLinea1.length > 40 || selloLinea2.length > 40 || selloLinea3.length > 25) erroresCampos.sello = 'El sello es demasiado largo. Línea 1 y 2: máx. 40 caracteres. Línea 3: máx. 25.'
  if (domicilioStr && (domicilioStr.length < 8 || domicilioStr.length > 140)) erroresCampos.domicilioAtencion = 'El domicilio debe tener entre 8 y 140 caracteres. Usá el buscador y elegí una sugerencia.'
  if (aniosExperiencia !== '' && (isNaN(Number(aniosExperiencia)) || Number(aniosExperiencia) < 0 || !/^\d+$/.test(String(aniosExperiencia).trim()))) erroresCampos.aniosExperiencia = 'Los años de experiencia deben ser un número entero mayor o igual a 0.'
  if (!instagramNorm.valida) erroresCampos.instagram = 'Tiene que ser una dirección de Instagram (ej: https://instagram.com/tu_usuario).'
  if (!linkedinNorm.valida) erroresCampos.linkedin = 'Tiene que ser una dirección de LinkedIn (ej: https://linkedin.com/in/tu_usuario).'
  if (!sitioWebNorm.valida) erroresCampos.sitioWeb = 'La dirección del sitio web no es válida (ej: https://tu-sitio.com).'

  // Un dato obligatorio que ya estaba cargado no se guarda vacío: el profesional desaparecería del buscador con
  // solo borrarlo para reescribirlo. Queda el valor anterior hasta que haya uno nuevo.
  const vacio = (v: unknown) => v == null || (Array.isArray(v) ? v.length === 0 : ['', '[]'].includes(String(v).trim()))
  const obligatorios: Record<string, [actual: unknown, guardado: unknown]> = {
    nombre: [name, medicoInfo?.nombre],
    apellido: [apellido, medicoInfo?.apellido],
    telefono: [telefono, medicoInfo?.telefono],
    emailContacto: [emailContacto, medicoInfo?.emailContacto],
    fechaNacimiento: [fechaNacimiento, medicoInfo?.fechaNacimiento],
    cuil: [cuilStr, medicoInfo?.cuil],
    numeroDocumento: [numDocStr, medicoInfo?.numeroDocumento],
    degree: [degree, medicoInfo?.degree],
    specialty: [specialty, initialSpecialty],
    matProvincia: [matProvincia, medicoInfo?.matriculaInfo?.provincia],
    matricula: [matStr, medicoInfo?.matricula || medicoInfo?.matriculaInfo?.numero],
    fotoUrl: [fotoUrl, medicoInfo?.fotoUrl],
    tags: [selectedTags, medicoInfo?.tags],
    descripcionPerfil: [descripcionPerfil, medicoInfo?.descripcionPerfil],
    pacientesAtiende: [pacientesAtiende, medicoInfo?.pacientesAtiende],
    institucionFormacion: [institucionFormacion, medicoInfo?.institucionFormacion],
    aniosExperiencia: [aniosExperiencia, medicoInfo?.aniosExperiencia],
    experiencia: [experienciasLaborales, medicoInfo?.experiencia],
  }
  for (const [campo, [actual, guardado]] of Object.entries(obligatorios)) {
    if (vacio(actual) && !vacio(guardado)) erroresCampos[campo] = 'Este dato es obligatorio.'
  }
  if (ofrecePresencial && !domicilioStr) erroresCampos.domicilioAtencion = 'Para atender presencial, cargá la dirección del consultorio.'
  if (!ofreceOnline && !ofrecePresencial) erroresCampos.modalidades = 'Elegí al menos una modalidad.'

  // Los errores se muestran recién cuando la persona sale del campo, para no retarla mientras escribe.
  const [camposTocados, setCamposTocados] = useState<Set<string>>(new Set())
  const errorVisible = (campo: string) => (camposTocados.has(campo) ? erroresCampos[campo] : undefined)
  const CAMPO_POR_INPUT: Record<string, string> = {
    'input-name': 'nombre',
    'input-apellido': 'apellido',
    'input-degree': 'degree',
    'input-descripcion-perfil': 'descripcionPerfil',
    'input-institucion': 'institucionFormacion',
    'input-contacto-email': 'emailContacto',
    'input-contacto-telefono': 'telefono',
    'input-num-doc': 'numeroDocumento',
    'input-nacimiento': 'fechaNacimiento',
    'input-cuil': 'cuil',
    'input-matricula': 'matricula',
    'input-codigo-refeps': 'codigoRefeps',
    'input-sello-1': 'sello',
    'input-sello-2': 'sello',
    'input-sello-3': 'sello',
    'input-anios-experiencia': 'aniosExperiencia',
    'input-instagram': 'instagram',
    'input-linkedin': 'linkedin',
    'input-sitio-web': 'sitioWeb',
  }

  const valido = (campo: string) => !erroresCampos[campo]
  const errorCampo = (mensaje?: string) => mensaje && <span className="form-error" role="alert">{mensaje}</span>
  const domicilioGuardable = valido('domicilioAtencion') ? domicilioAtencion : medicoInfo?.domicilioAtencion
  // Presencial recién se guarda con una dirección; si no quedaría ninguna modalidad, siguen las anteriores.
  const presencialGuardable = ofrecePresencial && !vacio(domicilioGuardable)
  const sinModalidad = !ofreceOnline && !presencialGuardable
  const presencial = sinModalidad ? Boolean(medicoInfo?.ofrecePresencial) : presencialGuardable
  const cambiosPerfil = {
    nombre: valido('nombre') ? name : medicoInfo?.nombre,
    apellido: valido('apellido') ? apellido : medicoInfo?.apellido,
    telefono: valido('telefono') ? telefono.trim() : medicoInfo?.telefono,
    emailContacto: valido('emailContacto') ? emailContacto.trim() : medicoInfo?.emailContacto,
    sexo: sexo || null,
    fechaNacimiento: valido('fechaNacimiento') ? fechaNacimiento : normalizeToIsoDate(medicoInfo?.fechaNacimiento),
    cuil: valido('cuil') ? (cuilStr ? Number(cuilStr) : null) : (medicoInfo?.cuil ?? null),
    cuit: valido('cuil') ? cuilStr : medicoInfo?.cuit,
    tipoDocumento: tipoDocumento || null,
    numeroDocumento: valido('numeroDocumento') ? (numDocStr ? Number(numDocStr) : null) : (medicoInfo?.numeroDocumento ?? null),
    domicilioAtencion: domicilioGuardable,
    domicilioLat: !presencial ? null : valido('domicilioAtencion') ? domicilioLat : medicoInfo?.domicilioLat,
    domicilioLng: !presencial ? null : valido('domicilioAtencion') ? domicilioLng : medicoInfo?.domicilioLng,
    domicilioAtencionTorre: presencial ? domicilioAtencionTorre.trim() : '',
    domicilioAtencionPiso: presencial ? domicilioAtencionPiso.trim() : '',
    domicilioAtencionDepto: presencial ? domicilioAtencionDepto.trim() : '',
    domicilioAtencionBarrio: presencial ? domicilioAtencionBarrio.trim() : '',
    matriculaInfo: {
      tipo: matTipo || null,
      provincia: valido('matProvincia') ? matProvincia : medicoInfo?.matriculaInfo?.provincia,
      numero: valido('matricula') ? (matStr ? Number(matStr) : null) : (medicoInfo?.matriculaInfo?.numero ?? null),
      especialidad: {
        textoLibre: valido('specialty') ? specialty : initialSpecialty
      },
      asociada: {
        tipo: medicoInfo?.matriculaInfo?.asociada?.tipo || 'MN',
        provincia: medicoInfo?.matriculaInfo?.asociada?.provincia || '',
        numero: medicoInfo?.matriculaInfo?.asociada?.numero || null
      }
    },
    degree: valido('degree') ? degree : medicoInfo?.degree,
    specialty: valido('specialty') ? specialty : initialSpecialty,
    matricula: valido('matricula') ? matStr : medicoInfo?.matricula,
    codigoRefeps: valido('codigoRefeps') ? codigoRefeps : medicoInfo?.codigoRefeps,
    selloLinea1: valido('sello') ? selloLinea1 : medicoInfo?.selloLinea1,
    selloLinea2: valido('sello') ? selloLinea2 : medicoInfo?.selloLinea2,
    selloLinea3: valido('sello') ? selloLinea3 : medicoInfo?.selloLinea3,
    fotoUrl: valido('fotoUrl') ? fotoUrl : medicoInfo?.fotoUrl,
    tags: valido('tags') ? selectedTags : medicoInfo?.tags,
    ofreceOnline: sinModalidad ? (medicoInfo?.ofreceOnline ?? true) : ofreceOnline,
    ofrecePresencial: presencial,
    descripcionPerfil: valido('descripcionPerfil') ? descripcionPerfil : medicoInfo?.descripcionPerfil,
    pacientesAtiende: valido('pacientesAtiende') ? pacientesAtiende : medicoInfo?.pacientesAtiende,
    institucionFormacion: valido('institucionFormacion') ? institucionFormacion : medicoInfo?.institucionFormacion,
    aniosExperiencia: valido('aniosExperiencia') ? (aniosExperiencia === '' ? null : Number(aniosExperiencia)) : (medicoInfo?.aniosExperiencia ?? null),
    experiencia: valido('experiencia') ? JSON.stringify(experienciasLaborales) : medicoInfo?.experiencia,
    publicaciones: JSON.stringify(publicaciones),
    redesSociales: {
      instagram: valido('instagram') ? instagramNorm.url : (medicoInfo?.redesSociales?.instagram || ''),
      linkedin: valido('linkedin') ? linkedinNorm.url : (medicoInfo?.redesSociales?.linkedin || ''),
      sitioWeb: valido('sitioWeb') ? sitioWebNorm.url : (medicoInfo?.redesSociales?.sitioWeb || ''),
    }
  }

  const autoguardado = useAutoguardado({
    valores: cambiosPerfil,
    guardar: onSave,
    // Toggles, selects, chips, listas y la foto se guardan al instante; el texto espera a que se deje de escribir.
    inmediatos: ['sexo', 'tipoDocumento', 'fechaNacimiento', 'domicilioLat', 'domicilioLng', 'specialty', 'fotoUrl', 'tags',
      'ofreceOnline', 'ofrecePresencial', 'pacientesAtiende', 'experiencia', 'publicaciones'],
  })

  // Al salir de un campo: se marca como tocado (para mostrar su error) y se guarda lo pendiente ya.
  const handleBlurCampo = (e: React.FocusEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement
    if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return
    const campo = target.classList.contains('address-picker-input') ? 'domicilioAtencion' : CAMPO_POR_INPUT[target.id]
    if (campo && !camposTocados.has(campo)) setCamposTocados(prev => new Set(prev).add(campo))
    void autoguardado.guardarAhora()
  }

  const cambiarTab = (tab: SettingsTab) => {
    void autoguardado.guardarAhora()
    handleCloseCamera()
    setActiveTab(tab)
  }

  // Cada dato de "Mi perfil": en qué fila está, cómo se llega a él, si falta y si hay algo para corregir.
  type Fila = 'foto' | 'atiende' | 'como' | 'formacion' | 'contacto' | 'datos'
  const pideDomicilio = ofrecePresencial || RECETAS_ELECTRONICAS_ACTIVAS
  const errorDomicilio = domicilioStr ? errorVisible('domicilioAtencion') : erroresCampos.domicilioAtencion
  const datosPerfil: { fila: Fila; selector: string; nombre: string; falta?: boolean; error?: string }[] = [
    { fila: 'foto', selector: '#input-foto', nombre: 'foto', falta: vacio(fotoUrl), error: erroresCampos.fotoUrl },
    { fila: 'foto', selector: '#input-descripcion-perfil', nombre: 'descripción', falta: vacio(descripcionPerfil), error: errorVisible('descripcionPerfil') },
    { fila: 'atiende', selector: '#input-specialty', nombre: 'especialidad', falta: vacio(specialty), error: erroresCampos.specialty },
    { fila: 'atiende', selector: '#input-tratamientos input', nombre: 'tratamientos', falta: vacio(selectedTags), error: erroresCampos.tags },
    { fila: 'atiende', selector: '#input-pacientes input', nombre: 'pacientes que atendés', falta: vacio(pacientesAtiende), error: erroresCampos.pacientesAtiende },
    { fila: 'como', selector: '#input-modalidades input', nombre: 'online o presencial', falta: !ofreceOnline && !ofrecePresencial, error: erroresCampos.modalidades },
    { fila: 'como', selector: '.address-picker-input', nombre: 'dirección del consultorio', falta: pideDomicilio && !domicilioStr, error: pideDomicilio ? errorDomicilio : undefined },
    { fila: 'formacion', selector: '#input-degree', nombre: 'título profesional', falta: vacio(degree), error: errorVisible('degree') },
    { fila: 'formacion', selector: '#input-institucion', nombre: 'institución de formación', falta: vacio(institucionFormacion), error: errorVisible('institucionFormacion') },
    { fila: 'formacion', selector: '#input-anios-experiencia', nombre: 'años de experiencia', falta: vacio(aniosExperiencia), error: errorVisible('aniosExperiencia') },
    { fila: 'formacion', selector: '#agregar-experiencia', nombre: 'una experiencia laboral', falta: vacio(experienciasLaborales), error: erroresCampos.experiencia },
    { fila: 'contacto', selector: '#input-contacto-email', nombre: 'mail de contacto', falta: vacio(emailContacto), error: errorVisible('emailContacto') },
    { fila: 'contacto', selector: '#input-contacto-telefono', nombre: 'teléfono de contacto', falta: vacio(telefono), error: errorVisible('telefono') },
    { fila: 'contacto', selector: '#input-instagram', nombre: 'Instagram', error: errorVisible('instagram') },
    { fila: 'contacto', selector: '#input-linkedin', nombre: 'LinkedIn', error: errorVisible('linkedin') },
    { fila: 'contacto', selector: '#input-sitio-web', nombre: 'sitio web', error: errorVisible('sitioWeb') },
    { fila: 'datos', selector: '#input-name', nombre: 'nombre', falta: vacio(name), error: errorVisible('nombre') },
    { fila: 'datos', selector: '#input-apellido', nombre: 'apellido', falta: vacio(apellido), error: errorVisible('apellido') },
    { fila: 'datos', selector: '#input-sexo', nombre: 'sexo', falta: vacio(sexo) },
    { fila: 'datos', selector: '#input-nacimiento', nombre: 'fecha de nacimiento', falta: vacio(fechaNacimiento), error: errorVisible('fechaNacimiento') },
    { fila: 'datos', selector: '#input-tipo-doc', nombre: 'tipo de documento', falta: vacio(tipoDocumento) },
    { fila: 'datos', selector: '#input-num-doc', nombre: 'número de documento', falta: vacio(numDocStr), error: errorVisible('numeroDocumento') },
    { fila: 'datos', selector: '#input-cuil', nombre: 'CUIL', falta: vacio(cuilStr), error: errorVisible('cuil') },
    { fila: 'datos', selector: '#input-mat-tipo', nombre: 'tipo de matrícula', falta: vacio(matTipo) },
    { fila: 'datos', selector: '#input-mat-provincia', nombre: 'provincia de la matrícula', falta: vacio(matProvincia), error: erroresCampos.matProvincia },
    { fila: 'datos', selector: '#input-matricula', nombre: 'número de matrícula', falta: vacio(matStr), error: errorVisible('matricula') },
    ...(RECETAS_ELECTRONICAS_ACTIVAS ? [
      { fila: 'datos' as const, selector: '#input-sello-1', nombre: 'sello', falta: [selloLinea1, selloLinea2, selloLinea3].some(vacio), error: errorVisible('sello') },
      { fila: 'datos' as const, selector: '#input-codigo-refeps', nombre: 'código REFEPS', falta: vacio(refepsStr), error: errorVisible('codigoRefeps') },
    ] : []),
  ]
  const faltantes = datosPerfil.filter(d => d.falta)

  // Con la fila cerrada se ve lo cargado o, si algo quedó mal, qué hay que revisar.
  const detalleFila = (fila: Fila, resumen: unknown[]) => {
    const revisar = datosPerfil.filter(d => d.fila === fila && d.error)
    if (revisar.length > 0) return <span className="texto-error">Para revisar: {revisar.map(d => d.nombre).join(', ')}</span>
    return resumen.filter(Boolean).join(' · ') || 'Sin completar'
  }

  const irACampo = (selector: string) => {
    const campo = document.querySelector<HTMLElement>(selector)
    const fila = campo?.closest('details')
    if (!campo || !fila) return
    fila.open = true
    campo.focus({ preventScroll: true })
    campo.scrollIntoView({ block: 'center' })
  }

  const integracionesPendientes = (mpConnected ? 0 : 1) + (googleConnected ? 0 : 1)

  const tabStatus: Record<SettingsTab, { label: string; tone: 'ok' | 'warn' }> = {
    'perfil': faltantes.length === 0
      ? { label: 'Completo', tone: 'ok' }
      : { label: faltantes.length === 1 ? 'Falta 1 dato' : `Faltan ${faltantes.length} datos`, tone: 'warn' },
    'cobros': integracionesPendientes === 0
      ? { label: 'Completo', tone: 'ok' }
      : { label: `${integracionesPendientes} pendiente${integracionesPendientes > 1 ? 's' : ''}`, tone: 'warn' },
    'suscripcion': mySub?.status === 'ACTIVE' ? { label: 'Activa', tone: 'ok' } : { label: 'Sin activar', tone: 'warn' },
    'avisos': { label: 'Mails y tus datos', tone: 'ok' },
  }

  return (
    <div className="pila">
      <p className="settings-intro">Tu perfil, tus cobros y tu cuenta.</p>

      {/* Verification status banner */}
      {medicoInfo?.verificado ? (
        <div className="settings-verified-strip">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
            <polyline points="22 4 12 14.01 9 11.01" />
          </svg>
          <span>
            <strong className="texto-fuerte">Cuenta verificada:</strong> tu perfil profesional cumple con todos los requisitos y es visible públicamente para reserva de turnos.
          </span>
        </div>
      ) : (
        <div className="verificacion-pendiente">
          <div className="fila-entre fila--envolver">
            <div className="fila fila--centro">
              <svg className="icono-ambar" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                <line x1="12" y1="9" x2="12" y2="13" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
              <strong className="texto-chico-fuerte">Cuenta No Verificada</strong>
            </div>
            
            <button
              onClick={() => setShowUnmetList(!showUnmetList)}
              className="enlace-boton fila-inline"
              aria-expanded={showUnmetList}
            >
              {showUnmetList ? 'Ocultar detalles' : 'Ver requisitos pendientes'}
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" width="12" height="12" aria-hidden="true" className={`chevron${showUnmetList ? ' chevron--abierto' : ''}`}>
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>
          </div>
          
          <div className="nota">
            Para aparecer en la lista de profesionales disponibles de la aplicación y recibir reservas, debés completar todos tus datos de perfil.
          </div>

          {showUnmetList && (
            <div className="verificacion-pendiente__lista">
              {getMissingRequirements(medicoInfo, mpConnected, mpEnabled).map((req, idx) => (
                <div className="fila fila--centro nota-fuerte" key={idx}>
                  <span className="punto-ambar" />
                  <span>{req}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="settings-layout">
        <div className="settings-lateral">
        {/* Sub-navigation within the settings content area (not the app's global sidebar) */}
        <nav className="settings-submenu" aria-label="Secciones de configuración">
          {SETTINGS_TABS.map(({ id, label, Icon: TabIcon }) => {
            const status = tabStatus[id]
            return (
              <button
                key={id}
                type="button"
                className={`settings-submenu-item ${activeTab === id ? 'active' : ''}`}
                onClick={() => cambiarTab(id)}
                aria-current={activeTab === id ? 'true' : undefined}
              >
                <span className="settings-submenu-icon"><TabIcon /></span>
                <span className="settings-submenu-text">
                  <span className="settings-submenu-label">{label}</span>
                  <span className={`settings-submenu-status settings-submenu-status--${status.tone}`}>{status.label}</span>
                </span>
              </button>
            )
          })}
        </nav>
        {activeTab === 'perfil' && (
          <VistaPreviaPerfil foto={fotoUrl} nombre={name} apellido={apellido} especialidad={specialty} anios={String(aniosExperiencia)} descripcion={descripcionPerfil} tags={selectedTags} />
        )}
        </div>

        <div className="settings-content" onBlurCapture={handleBlurCampo}>
      {activeTab === 'perfil' && (
      <div className="card">
        <div className="card__header">
          <h2 className="card__title">Mi perfil</h2>
          <p className="card__subtitle">Tocá una fila para ver o cambiar sus datos. Los datos con asterisco son obligatorios para aparecer en el buscador.</p>
        </div>
        {faltantes.length > 0 && (
          <div className="perfil-faltantes">
            <strong id="perfil-faltantes">Te falta:</strong>
            <ul aria-labelledby="perfil-faltantes">
              {faltantes.map(({ selector, nombre }) => (
                <li key={selector}><button type="button" className="perfil-faltantes__dato" onClick={() => irACampo(selector)}>{nombre}</button></li>
              ))}
            </ul>
          </div>
        )}
        <div className="mi-cuenta__filas perfil-filas">
          <Desplegable titulo="Foto y presentación" detalle={detalleFila('foto', [fotoUrl ? 'Foto cargada' : 'Sin foto', descripcionPerfil])} alCerrar={handleCloseCamera}>
            <div className="pila">
              <p className="nota sin-margen">Tu foto es lo primero que ve un paciente al buscar turno: usá una imagen real y de buena calidad.</p>
                <div className="foto-perfil">
                  <div className="foto-perfil__circulo">
                    {fotoUrl ? (
                      <img className="foto-cubrir" src={fotoUrl} alt="Foto de perfil" />
                    ) : (
                      <span className="icono-tenue"><Icon.User size={28} /></span>
                    )}
                  </div>
                  <div className="pila pila--2">
                    <div className="fila fila--envolver">
                      <label className="btn btn--primary btn--sm archivo-boton">
                        Subir foto
                        <input id="input-foto" className="sr-only"
                          type="file"
                          accept="image/*"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            // Se reduce a 400 px antes de guardarla (utils/profilePhoto), así que el límite solo evita
                            // decodificar archivos enormes en el navegador.
                            const MAX_FOTO_BYTES = 10 * 1024 * 1024
                            if (file.size > MAX_FOTO_BYTES) {
                              showAlert(`La foto pesa ${(file.size / (1024 * 1024)).toFixed(1)}MB — el máximo permitido es 10MB. Elegí una imagen más liviana.`, 'error')
                              e.target.value = ''
                              return
                            }
                            fileToProfilePhoto(file)
                              .then(setFotoUrl)
                              .catch(() => showAlert('No pudimos leer esa imagen. Probá con una foto JPG o PNG.', 'error'))
                              .finally(() => { e.target.value = '' })
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={handleOpenCamera}
                        className="btn btn--secondary btn--sm"
                      >
                        Usar cámara
                      </button>
                    </div>
                    {fotoUrl && (
                      <button 
                        onClick={() => setFotoUrl('')}
                        className="btn btn--ghost btn--sm btn--texto-peligro foto-perfil__quitar"
                      >
                        Eliminar foto
                      </button>
                    )}
                    {errorCampo(erroresCampos.fotoUrl)}
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label form-label--required" htmlFor="input-descripcion-perfil">Descripción de tu perfil</label>
                  <textarea
                    id="input-descripcion-perfil"
                    className="form-input textarea-vertical"
                    rows={4}
                    placeholder="Contales a tus pacientes tu enfoque profesional, experiencia y cómo trabajás..."
                    value={descripcionPerfil}
                    onChange={(e) => setDescripcionPerfil(e.target.value)}
                    aria-invalid={Boolean(errorVisible('descripcionPerfil'))}
                  />
                  {errorCampo(errorVisible('descripcionPerfil'))}
                </div>
            </div>
          </Desplegable>

          <Desplegable titulo="Qué atendés" detalle={detalleFila('atiende', [specialty, selectedTags.join(', '), pacientesAtiende.join(', ')])}>
            <div className="pila">
                <div className="form-group">
                  <label className="form-label form-label--required" htmlFor="input-specialty">Especialidad</label>
                  <BuscadorEspecialidad id="input-specialty" valor={specialty} opciones={opcionesEspecialidad(medicoInfo?.profession)} onElegir={setSpecialty} />
                  {errorCampo(erroresCampos.specialty)}
                </div>
                <div className="form-group">
                  <label className="form-label form-label--required">Principales tratamientos</label>
                  <div id="input-tratamientos" className="fila fila--envolver fila--arriba">
                    {TRATAMIENTOS_DISPONIBLES.map((t) => (
                      <label key={t} className={`check-chip check-chip--auto ${selectedTags.includes(t) ? 'active' : ''}`}>
                        <input
                          type="checkbox"
                          checked={selectedTags.includes(t)}
                          onChange={() => toggleFromList(selectedTags, setSelectedTags, t)}
                        />
                        {t}
                      </label>
                    ))}
                  </div>
                  {errorCampo(erroresCampos.tags)}
                </div>
                <div className="form-group">
                  <label className="form-label form-label--required">Pacientes que atendés</label>
                  <div id="input-pacientes" className="fila fila--envolver fila--arriba">
                    {PACIENTES_ATIENDE_OPCIONES.map((p) => (
                      <label key={p} className={`check-chip check-chip--auto ${pacientesAtiende.includes(p) ? 'active' : ''}`}>
                        <input
                          type="checkbox"
                          checked={pacientesAtiende.includes(p)}
                          onChange={() => toggleFromList(pacientesAtiende, setPacientesAtiende, p)}
                        />
                        {p}
                      </label>
                    ))}
                  </div>
                  {errorCampo(erroresCampos.pacientesAtiende)}
                </div>
            </div>
          </Desplegable>

          <Desplegable titulo="Cómo atendés" detalle={detalleFila('como', [[ofreceOnline && 'Online', ofrecePresencial && 'Presencial'].filter(Boolean).join(' y '), ofrecePresencial && domicilioStr])}>
            <div className="stack-mobile-grid grilla-campos grilla-campos--4">
                {/* Modalities selector */}
                <div className="form-group col-completa">
                  <label className="form-label form-label--required">Modalidades de Consulta</label>
                  <div id="input-modalidades" className="modalities-chips-container fila fila--3 fila--arriba">
                    <label className={`check-chip check-chip--auto ${ofreceOnline ? 'active' : ''}`}>
                      <input
                        type="checkbox"
                        checked={ofreceOnline}
                        onChange={(e) => setOfreceOnline(e.target.checked)}
                      />
                      <span className="check-chip__icon"><Icon.Video /></span>
                      Consulta Online (Videollamada Meet)
                    </label>
                    <label className={`check-chip check-chip--auto ${ofrecePresencial ? 'active' : ''}`}>
                      <input
                        type="checkbox"
                        checked={ofrecePresencial}
                        onChange={(e) => setOfrecePresencial(e.target.checked)}
                      />
                      <span className="check-chip__icon"><Icon.Building /></span>
                      Consulta Presencial (Consultorio)
                    </label>
                  </div>
                  {errorCampo(erroresCampos.modalidades)}
                </div>

                {/* QBI2/Innovamed rechaza toda receta electrónica que no declare un domicilio (error QBI248 "DEBE
                    INFORMAR EL DOMICILIO DONDE SE REALIZÓ LA ATENCIÓN"), sin excepción para médicos 100% online
                    — confirmado contra el ambiente real el 2026-08-06. No hace falta un consultorio físico ni
                    que el paciente lo visite; alcanza con declarar el domicilio profesional (puede ser el
                    particular). Por eso este campo ya no depende de "Consulta Presencial". */}
                {pideDomicilio && (<>
                <p className="nota col-completa sin-margen">
                  {ofrecePresencial
                    ? 'Esta dirección es la que verán los pacientes para ubicar tu consultorio.'
                    : 'Aunque atiendas 100% online, QBI2/Innovamed exige declarar un domicilio profesional para poder emitir recetas electrónicas (puede ser tu domicilio particular — no se muestra a los pacientes).'}
                </p>
                <AddressMapPicker
                  direccion={domicilioAtencion}
                  onDireccionChange={setDomicilioAtencion}
                  lat={domicilioLat}
                  lng={domicilioLng}
                  onLocationChange={(lat, lng) => { setDomicilioLat(lat); setDomicilioLng(lng) }}
                />
                {errorCampo(errorDomicilio)}
                </>)}

                {ofrecePresencial && (
                  <>
                    <div className="form-group">
                      <label className="form-label" htmlFor="input-domicilio-torre">Torre</label>
                      <input id="input-domicilio-torre" className="form-input" type="text" maxLength={50} placeholder="Ej: B" value={domicilioAtencionTorre} onChange={(e) => setDomicilioAtencionTorre(e.target.value)} />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="input-domicilio-piso">Piso</label>
                      <input id="input-domicilio-piso" className="form-input" type="text" maxLength={20} placeholder="Ej: 3" value={domicilioAtencionPiso} onChange={(e) => setDomicilioAtencionPiso(e.target.value)} />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="input-domicilio-depto">Depto</label>
                      <input id="input-domicilio-depto" className="form-input" type="text" maxLength={20} placeholder="Ej: A" value={domicilioAtencionDepto} onChange={(e) => setDomicilioAtencionDepto(e.target.value)} />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="input-domicilio-barrio">Barrio</label>
                      <input id="input-domicilio-barrio" className="form-input" type="text" maxLength={100} placeholder="Ej: Nueva Córdoba" value={domicilioAtencionBarrio} onChange={(e) => setDomicilioAtencionBarrio(e.target.value)} />
                    </div>
                  </>
                )}
            </div>
          </Desplegable>

          <Desplegable
            titulo="Formación y experiencia"
            detalle={detalleFila('formacion', [degree, institucionFormacion, aniosExperiencia !== '' && `${aniosExperiencia} años de experiencia`])}
          >
            <div className="pila pila--6">
              <div className="stack-mobile-grid grilla-campos grilla-campos--4">
                <div className="form-group">
                  <label className="form-label form-label--required" htmlFor="input-degree">Título profesional</label>
                  <input id="input-degree" className={`form-input${errorVisible('degree') ? ' form-input--error' : ''}`} aria-invalid={Boolean(errorVisible('degree'))} type="text" value={degree} onChange={(e) => setDegree(e.target.value)} />
                  {errorCampo(errorVisible('degree'))}
                </div>
                <div className="form-group">
                  <label className="form-label form-label--required" htmlFor="input-institucion">Institución de formación</label>
                  <input
                    id="input-institucion"
                    className="form-input"
                    type="text"
                    placeholder="Ej. Universidad Nacional de Córdoba"
                    value={institucionFormacion}
                    onChange={(e) => setInstitucionFormacion(e.target.value)}
                    aria-invalid={Boolean(errorVisible('institucionFormacion'))}
                  />
                  {errorCampo(errorVisible('institucionFormacion'))}
                </div>
                <div className="form-group">
                  <label className="form-label form-label--required" htmlFor="input-anios-experiencia">Años de experiencia clínica</label>
                  <input
                    id="input-anios-experiencia"
                    className={`form-input${errorVisible('aniosExperiencia') ? ' form-input--error' : ''}`} aria-invalid={Boolean(errorVisible('aniosExperiencia'))}
                    type="number"
                    min={0}
                    placeholder="Ej. 15"
                    value={aniosExperiencia}
                    onChange={(e) => setAniosExperiencia(e.target.value === '' ? '' : Number(e.target.value))}
                  />
                  {errorVisible('aniosExperiencia') && <span className="form-error" role="alert">{errorVisible('aniosExperiencia')}</span>}
                </div>
              </div>
              {/* Experiencias Laborales */}
              <div>
                <div className="fila-entre fila-entre--abajo">
                  <div>
                    <h3 className="subtitulo-seccion">
                      Experiencias laborales
                    </h3>
                    <p className="nota nota--pegada">
                      Agregá los lugares donde trabajaste (clínicas, hospitales, consultorios) con su período y una breve descripción.
                    </p>
                  </div>
                  <button
                    type="button"
                    id="agregar-experiencia"
                    className="btn btn--secondary btn--sm"
                    onClick={() => {
                      setExpForm({ id: '', nombreLugar: '', desde: '', hasta: '', descripcion: '' })
                      setShowExpModal(true)
                    }}
                  >
                    <Icon.Plus /> Agregar experiencia
                  </button>
                </div>

                {errorCampo(erroresCampos.experiencia)}
                {experienciasLaborales.length === 0 ? (
                  <div className="lista-vacia">
                    Aún no agregaste experiencias laborales. Hacé clic en "Agregar experiencia" para sumar tu historial de trabajo.
                  </div>
                ) : (
                  <div className="pila pila--3">
                    {experienciasLaborales.map((exp) => (
                      <div
                        key={exp.id}
                        className="lista-item"
                      >
                        <div className="crece">
                          <div className="fila fila--centro fila--envolver">
                            <strong className="texto-sm-fuerte">{exp.nombreLugar}</strong>
                            {(exp.desde || exp.hasta) && (
                              <span className="pildora">
                                {exp.desde} {exp.hasta ? `– ${exp.hasta}` : ''}
                              </span>
                            )}
                          </div>
                          {exp.descripcion && (
                            <p className="nota nota--arriba">
                              {exp.descripcion}
                            </p>
                          )}
                        </div>
                        <div className="fila">
                          <button
                            type="button"
                            className="btn btn--ghost btn--sm"
                            onClick={() => {
                              setExpForm(exp)
                              setShowExpModal(true)
                            }}
                            title="Editar"
                          >
                            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                            </svg>
                          </button>
                          <button
                            type="button"
                            className="btn btn--ghost btn--sm texto-error"
                            onClick={() => handleDeleteExpItem(exp.id)}
                            title="Eliminar"
                          >
                            <Icon.Trash size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              {/* Publicaciones — medios gráficos, notas de TV, diarios, etc. (opcional) */}
              <div>
                <div className="fila-entre fila-entre--abajo">
                  <div>
                    <h3 className="subtitulo-seccion">
                      Publicaciones
                    </h3>
                    <p className="nota nota--pegada">
                      Opcional. Sumá notas o menciones en medios gráficos, televisión, diarios u otros medios periodísticos.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={() => {
                      setPubForm({ id: '', titulo: '', descripcion: '', link: '' })
                      setShowPubModal(true)
                    }}
                  >
                    <Icon.Plus /> Agregar publicación
                  </button>
                </div>

                {publicaciones.length === 0 ? (
                  <div className="lista-vacia">
                    Aún no agregaste publicaciones. Hacé clic en "Agregar publicación" para sumar una nota o mención en medios.
                  </div>
                ) : (
                  <div className="pila pila--3">
                    {publicaciones.map((pub) => (
                      <div
                        key={pub.id}
                        className="lista-item"
                      >
                        <div className="crece">
                          <div className="fila fila--centro fila--envolver">
                            <Icon.Newspaper size={14} />
                            <strong className="texto-sm-fuerte">{pub.titulo}</strong>
                          </div>
                          {pub.descripcion && (
                            <p className="nota nota--arriba">
                              {pub.descripcion}
                            </p>
                          )}
                          {pub.link && (
                            <a className="enlace-largo"
                              href={pub.link}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {pub.link}
                            </a>
                          )}
                        </div>
                        <div className="fila">
                          <button
                            type="button"
                            className="btn btn--ghost btn--sm"
                            onClick={() => {
                              setPubForm(pub)
                              setShowPubModal(true)
                            }}
                            title="Editar"
                          >
                            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                            </svg>
                          </button>
                          <button
                            type="button"
                            className="btn btn--ghost btn--sm texto-error"
                            onClick={() => handleDeletePubItem(pub.id)}
                            title="Eliminar"
                          >
                            <Icon.Trash size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </Desplegable>

          <Desplegable titulo="Contacto y redes" detalle={detalleFila('contacto', [emailContacto, telefono, instagram && 'Instagram', linkedin && 'LinkedIn', sitioWeb && 'Sitio web'])}>
            <div className="stack-mobile-grid grilla-campos grilla-campos--4">
              <p className="nota col-completa sin-margen">El mail y el teléfono se muestran en tu perfil para que los pacientes puedan contactarte.</p>
                <div className="form-group">
                  <label className="form-label form-label--required" htmlFor="input-contacto-email">
                    <span className="fila-inline"><Icon.Mail size={14} /> Email de contacto</span>
                  </label>
                  <input
                    id="input-contacto-email"
                    className="form-input"
                    type="email"
                    placeholder="Ej: contacto@tuconsultorio.com"
                    value={emailContacto}
                    onChange={(e) => setEmailContacto(e.target.value)}
                    aria-invalid={Boolean(errorVisible('emailContacto'))}
                  />
                  {errorCampo(errorVisible('emailContacto'))}
                  <span className="form-helper">
                    Puede ser distinto al email con el que iniciás sesión ({medicoInfo?.email || 's/d'}) —
                    es el que va a ver el paciente en tu perfil público.
                  </span>
                </div>
                <div className="form-group">
                  <label className="form-label form-label--required" htmlFor="input-contacto-telefono">
                    <span className="fila-inline"><Icon.Phone size={14} /> Número telefónico</span>
                  </label>
                  <input
                    id="input-contacto-telefono"
                    className="form-input"
                    type="tel"
                    placeholder="Ej: +54 9 351 1234567"
                    value={telefono}
                    onChange={(e) => setTelefono(e.target.value)}
                    aria-invalid={Boolean(errorVisible('telefono'))}
                  />
                  {errorCampo(errorVisible('telefono'))}
                  <span className="form-helper">
                    Incluí el código de país (+54) y de área. Lo usamos para que el equipo de Tranqui App
                    pueda contactarte si hace falta.
                  </span>
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="input-instagram">Instagram</label>
                  <input id="input-instagram" className={`form-input${errorVisible('instagram') ? ' form-input--error' : ''}`} aria-invalid={Boolean(errorVisible('instagram'))} type="url" placeholder="https://instagram.com/tu_usuario" value={instagram} onChange={(e) => setInstagram(e.target.value)} />
                  {errorVisible('instagram') && <span className="form-error" role="alert">{errorVisible('instagram')}</span>}
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="input-linkedin">LinkedIn</label>
                  <input id="input-linkedin" className={`form-input${errorVisible('linkedin') ? ' form-input--error' : ''}`} aria-invalid={Boolean(errorVisible('linkedin'))} type="url" placeholder="https://linkedin.com/in/tu_usuario" value={linkedin} onChange={(e) => setLinkedin(e.target.value)} />
                  {errorVisible('linkedin') && <span className="form-error" role="alert">{errorVisible('linkedin')}</span>}
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="input-sitio-web">Sitio web</label>
                  <input id="input-sitio-web" className={`form-input${errorVisible('sitioWeb') ? ' form-input--error' : ''}`} aria-invalid={Boolean(errorVisible('sitioWeb'))} type="url" placeholder="https://tu-sitio.com" value={sitioWeb} onChange={(e) => setSitioWeb(e.target.value)} />
                  {errorVisible('sitioWeb') && <span className="form-error" role="alert">{errorVisible('sitioWeb')}</span>}
                </div>
            </div>
          </Desplegable>

          <Desplegable
            titulo="Datos personales y matrícula"
            detalle={detalleFila('datos', [`${name} ${apellido}`.trim(), numDocStr && `${tipoDocumento} ${numDocStr}`.trim(), matStr && `Matrícula ${matTipo.replace('_', '/')} ${matStr}`])}
          >
            <div className="stack-mobile-grid grilla-campos grilla-campos--4">
                <div className="form-group">
                  <label className="form-label form-label--required" htmlFor="input-name">Nombre</label>
                  <input id="input-name" className={`form-input${errorVisible('nombre') ? ' form-input--error' : ''}`} aria-invalid={Boolean(errorVisible('nombre'))} type="text" value={name} onChange={(e) => setName(e.target.value)} />
                  {errorCampo(errorVisible('nombre'))}
                </div>
                <div className="form-group">
                  <label className="form-label form-label--required" htmlFor="input-apellido">Apellido</label>
                  <input id="input-apellido" className={`form-input${errorVisible('apellido') ? ' form-input--error' : ''}`} aria-invalid={Boolean(errorVisible('apellido'))} type="text" value={apellido} onChange={(e) => setApellido(e.target.value)} />
                  {errorCampo(errorVisible('apellido'))}
                </div>
                <div className="form-group">
                  <label className="form-label form-label--required" htmlFor="input-sexo">Sexo</label>
                  <select id="input-sexo" className="form-input" value={sexo} onChange={(e) => setSexo(e.target.value)}>
                    <option value="" disabled>Seleccioná una opción</option>
                    <option value="M">Masculino (M)</option>
                    <option value="F">Femenino (F)</option>
                    <option value="Otro">Otro</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label form-label--required" htmlFor="input-nacimiento">Fecha de Nacimiento (DD/MM/AAAA)</label>
                  <DateInputDDMMYYYY id="input-nacimiento" className={`form-input${errorVisible('fechaNacimiento') ? ' form-input--error' : ''}`} aria-invalid={Boolean(errorVisible('fechaNacimiento'))} min="1900-01-01" max={hoyIso} value={fechaNacimiento} onChange={setFechaNacimiento} />
                  {errorVisible('fechaNacimiento') && <span className="form-error" role="alert">{errorVisible('fechaNacimiento')}</span>}
                </div>
                <div className="form-group">
                  <label className="form-label form-label--required" htmlFor="input-tipo-doc">Tipo Documento</label>
                  <select id="input-tipo-doc" className="form-input" value={tipoDocumento} onChange={(e) => setTipoDocumento(e.target.value)}>
                    <option value="" disabled>Seleccioná una opción</option>
                    <option value="DNI">DNI</option>
                    <option value="LC">Libreta Cívica (LC)</option>
                    <option value="LE">Libreta de Enrolamiento (LE)</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label form-label--required" htmlFor="input-num-doc">Número de Documento</label>
                  <input id="input-num-doc" className={`form-input${errorVisible('numeroDocumento') ? ' form-input--error' : ''}`} aria-invalid={Boolean(errorVisible('numeroDocumento'))} type="text" inputMode="numeric" maxLength={8} placeholder="Ej. 12345678" value={numeroDocumento} onChange={(e) => setNumeroDocumento(e.target.value.replace(/[^\d]/g, '').slice(0, 8))} />
                  {errorVisible('numeroDocumento') && <span className="form-error" role="alert">{errorVisible('numeroDocumento')}</span>}
                </div>
                <div className="form-group">
                  <label className="form-label form-label--required" htmlFor="input-cuil">CUIL/CUIT</label>
                  <input id="input-cuil" className={`form-input${errorVisible('cuil') ? ' form-input--error' : ''}`} aria-invalid={Boolean(errorVisible('cuil'))} type="text" inputMode="numeric" placeholder="Ej. 27123456780" value={cuil} onChange={(e) => setCuil(e.target.value)} />
                  {errorVisible('cuil') && <span className="form-error" role="alert">{errorVisible('cuil')}</span>}
                </div>
                <div className="form-group">
                  <label className="form-label form-label--required" htmlFor="input-mat-tipo">Tipo de Matrícula</label>
                  <select id="input-mat-tipo" className="form-input" value={matTipo} onChange={(e) => setMatTipo(e.target.value)}>
                    <option value="" disabled>Seleccioná una opción</option>
                    <option value="MN">MN - Matrícula Nacional</option>
                    <option value="MP">MP - Matrícula Provincial</option>
                    <option value="MN_MP">MN / MP - Nacional y Provincial</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label form-label--required" htmlFor="input-mat-provincia">Provincia</label>
                  <select id="input-mat-provincia" className="form-input" value={matProvincia} onChange={(e) => setMatProvincia(e.target.value)}>
                    <option value="">Seleccioná una provincia</option>
                    {PROVINCIAS_ARGENTINA.map(p => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                  {errorCampo(erroresCampos.matProvincia)}
                </div>
                <div className="form-group">
                  <label className="form-label form-label--required" htmlFor="input-matricula">Número de Matrícula</label>
                  <input id="input-matricula" className={`form-input${errorVisible('matricula') ? ' form-input--error' : ''}`} aria-invalid={Boolean(errorVisible('matricula'))} type="text" inputMode="numeric" maxLength={10} value={matricula} onChange={(e) => setMatricula(e.target.value.replace(/[^\d]/g, '').slice(0, 10))} />
                  {errorVisible('matricula') && <span className="form-error" role="alert">{errorVisible('matricula')}</span>}
                  <span className="form-helper fila-inline"><Icon.Check size={12} /> Verificada</span>
                </div>
                {/* Sello y REFEPS: se muestran recién cuando se activen las recetas electrónicas. */}
                {RECETAS_ELECTRONICAS_ACTIVAS && (<>
                <div className="settings-section-label col-completa">Sello y código REFEPS para recetas electrónicas</div>
                <p className="nota col-completa nota--subir">
                  Aparecen en el PDF de tus recetas electrónicas. Podés usar un sello armado con tus datos y ajustarlo. La firma electrónica la genera QBI2/Innovamed automáticamente a partir de tu código REFEPS.
                </p>
                {!selloLinea1 && !selloLinea2 && !selloLinea3 && (
                  <button type="button" className="btn btn--secondary btn--sm" onClick={usarSelloSugerido}>Usar este sello: Dr. {name} {apellido}</button>
                )}
                <div className="form-group">
                  <label className="form-label form-label--required" htmlFor="input-sello-1">Sello — Línea 1</label>
                  <input id="input-sello-1" className="form-input" type="text" maxLength={40} placeholder="Ej: Dr. Juan Pérez" value={selloLinea1} onChange={(e) => setSelloLinea1(e.target.value)} />
                </div>
                <div className="form-group">
                  <label className="form-label form-label--required" htmlFor="input-sello-2">Sello — Línea 2</label>
                  <input id="input-sello-2" className="form-input" type="text" maxLength={40} placeholder="Ej: Psiquiatría" value={selloLinea2} onChange={(e) => setSelloLinea2(e.target.value)} />
                </div>
                <div className="form-group">
                  <label className="form-label form-label--required" htmlFor="input-sello-3">Sello — Línea 3</label>
                  <input id="input-sello-3" className={`form-input${errorVisible('sello') ? ' form-input--error' : ''}`} aria-invalid={Boolean(errorVisible('sello'))} type="text" maxLength={25} placeholder="Ej: MN 12345" value={selloLinea3} onChange={(e) => setSelloLinea3(e.target.value)} />
                  {errorVisible('sello') && <span className="form-error" role="alert">{errorVisible('sello')}</span>}
                </div>

                <div className="form-group col-completa">
                  <label className="form-label">Vista previa del sello</label>
                  <div className="sello-vista">
                    {[selloLinea1, selloLinea2, selloLinea3].map((linea, i) => (
                      <div
                        key={i}
                        className={`sello-vista__linea${linea ? '' : ' sello-vista__linea--vacia'}`}
                      >
                        {linea || '—'}
                      </div>
                    ))}
                  </div>
                  <span className="form-helper">Así se verá el sello impreso en el PDF de tus recetas.</span>
                </div>

                <div className="form-group">
                  <label className="form-label form-label--required" htmlFor="input-codigo-refeps">Código REFEPS</label>
                  <input
                    id="input-codigo-refeps"
                    className={`form-input${errorVisible('codigoRefeps') ? ' form-input--error' : ''}`} aria-invalid={Boolean(errorVisible('codigoRefeps'))}
                    type="text"
                    inputMode="numeric"
                    maxLength={12}
                    placeholder="Ej: 541025987654 (12 dígitos)"
                    value={codigoRefeps}
                    onChange={(e) => setCodigoRefeps(e.target.value.replace(/[^\d]/g, '').slice(0, 12))}
                  />
                  {errorVisible('codigoRefeps') && <span className="form-error" role="alert">{errorVisible('codigoRefeps')}</span>}
                  <span className="form-helper">
                    Código numérico de 12 dígitos que te asigna SISA al matricularte en el Registro Federal de
                    Profesionales de la Salud (REFEPS) — no es un dato que se invente, lo tenés que consultar en{' '}
                    <a href="https://sisa.msal.gov.ar/sisa/" target="_blank" rel="noreferrer">sisa.msal.gov.ar</a>.
                    QBI2/Innovamed lo exige para generar la firma electrónica de tus recetas y rechaza cualquier
                    valor que no tenga exactamente 12 dígitos.
                  </span>
                </div>
                </>)}
            </div>
          </Desplegable>
        </div>
      </div>
      )}

      {/* Notifications */}
      {activeTab === 'avisos' && (
      <div className="card">
        <div className="card__header">
          <h2 className="card__title">Notificaciones</h2>
        </div>
        <div className="pila">
          <div className="fila fila--centro fila--4">
            <label className="toggle">
              <input type="checkbox" checked={novedades} disabled={savingNovedades} onChange={(e) => handleToggleNovedades(e.target.checked)} aria-label="Recibir novedades de Tranqui" />
              <span className="toggle__track" />
            </label>
            <div>
              <div className="texto-sm-medio">Novedades de Tranqui</div>
              <div className="nota">Un mail breve cuando sumamos mejoras a la app. Podés darte de baja cuando quieras.</div>
            </div>
          </div>
          {permisoAnalisis.visible && (
            <div className="fila fila--centro fila--4">
              <label className="toggle">
                <input type="checkbox" checked={permisoAnalisis.acepta} disabled={permisoAnalisis.guardando} onChange={(e) => permisoAnalisis.cambiar(e.target.checked)} aria-label={PERMISO_ANALISIS_TITULO} />
                <span className="toggle__track" />
              </label>
              <div>
                <div className="texto-sm-medio">{PERMISO_ANALISIS_TITULO}</div>
                <div className="nota">{textoPermisoAnalisis(true)}</div>
              </div>
            </div>
          )}
        </div>
      </div>
      )}

      {/* Integrations */}
      {activeTab === 'cobros' && (
      <>
      <div className="card">
        <div className="card__header">
          <h2 className="card__title">Integración con Mercado Pago</h2>
          <p className="card__subtitle">Vinculá tu cuenta para cobrar tus sesiones directamente en tu Mercado Pago, 100% libre de comisiones.</p>
        </div>
        <MPConnectBanner connected={mpConnected} onConnect={onConnect} onDisconnect={onDisconnect} />
      </div>

      <div className="card">
        <div className="card__header">
          <h2 className="card__title">Integración con Google Calendar</h2>
          <p className="card__subtitle">Vinculá tu cuenta para generar automáticamente reuniones de Google Meet en tu agenda.</p>
        </div>
        <GoogleCalendarConnectBanner connected={googleConnected} onConnect={onConnectGoogle} onDisconnect={onDisconnectGoogle} />
      </div>
      </>
      )}

      {activeTab === 'suscripcion' && (
        <div className="card">
          <div className="card__header">
            <h2 className="card__title fila fila--centro">
              <Icon.CreditCard /> Mi Suscripción
            </h2>
            <p className="card__subtitle">
              Gestioná tu membresía profesional.
            </p>
          </div>

          {mySub ? (
            <div className="pila">
              <div className="plan-actual">
                <div>
                  <span className="plan-actual__etiqueta">PLAN PROFESIONAL</span>
                  <strong className="plan-actual__nombre">{mySub.plan?.name || 'Plan Profesional'}</strong>
                  <span className="nota nota--pegada nota--bloque">
                    {mySub.currentPeriodEnd ? `Período cubierto hasta el ${new Date(mySub.currentPeriodEnd).toLocaleDateString('es-AR')}` : 'Sin fecha de vencimiento'}
                  </span>
                </div>
                <span className={`badge--grande badge ${mySub.status === 'ACTIVE' ? 'badge--success' : 'badge--warning'}`}>
                  {mySub.cancelAtPeriodEnd ? (fechaFinSuscripcion ? 'Cancelada — activa hasta el vencimiento' : 'Cancelada') : mySub.status === 'ACTIVE' ? 'Suscripción Activa' : mySub.status}
                </span>
              </div>

              {mySub.cancelAtPeriodEnd ? (
                <div className="aviso-panel aviso-panel--ambar">
                  <span className="icono-fijo"><Icon.AlertTriangle size={18} /></span>
                  <div>
                    <strong>Renovación automática cancelada:</strong> No se realizarán más cobros en Mercado Pago.
                    {fechaFinSuscripcion && <> Mantendrás acceso total a todas las funciones profesionales hasta el <strong>{fechaFinSuscripcion}</strong>.</>}
                  </div>
                </div>
              ) : mySub.status === 'ACTIVE' && (
                <div className="fila fila--fin">
                  <button
                    type="button"
                    className="btn btn--outline-danger btn--sm"
                    onClick={handleCancelarSuscripcion}
                    disabled={cancellingSub}
                  >
                    {cancellingSub ? 'Cancelando...' : 'Cancelar renovación automática'}
                  </button>
                  {showCancelSubDialog && (
                    <ConfirmDialog
                      title="¿Cancelar la renovación automática?"
                      confirmLabel="Sí, cancelar renovación"
                      cancelLabel="No, mantener"
                      danger
                      busy={cancellingSub}
                      onConfirm={confirmarCancelacionSuscripcion}
                      onClose={() => setShowCancelSubDialog(false)}
                    >
                      <p className="parrafo-corto">No se te va a cobrar ningún período nuevo en Mercado Pago.</p>
                      {fechaFinSuscripcion && <p className="parrafo-corto">Mantenés el acceso completo a tu cuenta y tu agenda hasta el <strong>{fechaFinSuscripcion}</strong>.</p>}
                      <p className="sin-margen">{fechaFinSuscripcion ? 'Después de esa fecha, tu' : 'Tu'} perfil deja de aparecer en el buscador.</p>
                    </ConfirmDialog>
                  )}
                </div>
              )}

              {mySub.activeFeatures && mySub.activeFeatures.length > 0 && (
                <div>
                  <strong className="texto-chico-fuerte texto-bloque">Funcionalidades habilitadas:</strong>
                  <div className="fila fila--envolver">
                    {mySub.activeFeatures.map((feat: string) => (
                      <span key={feat} className="badge badge--neutral fila-inline">
                        <Icon.Check /> {feat.replace(/_/g, ' ')}
                      </span>
                    ))}
                  </div>
                </div>
              )}

            </div>
          ) : (
            <div className="inicio-vacio">
              No contás con una suscripción profesional activa.
            </div>
          )}
        </div>
      )}

      {/* Privacidad y Datos personales — derechos ARCO (Ley 25.326) */}
      {activeTab === 'avisos' && (
      <div className="card">
        <div className="card__header">
          <h2 className="card__title">Privacidad y Datos Personales</h2>
          <p className="card__subtitle">Cómo accedemos, usamos, guardamos y compartimos tus datos, y cómo ejercer tus derechos.</p>
        </div>

        <div className="pila pila--4">
          <p className="card__texto sin-margen">
            De acuerdo con la Ley N° 25.326 de Protección de los Datos Personales, tenés derecho a
            acceder, rectificar, actualizar y suprimir tus datos personales, así como a oponerte a su
            tratamiento en los casos que la ley prevé (derechos ARCO). También podés solicitar
            información sobre a quién se los cedimos — el detalle completo está en nuestra{' '}
            <a href="/privacidad" target="_blank" rel="noreferrer">Política de Privacidad</a>.
          </p>

          <div className="grilla-auto grilla-auto--3">
            {[
              { title: 'Acceso', desc: 'Pedir una copia de todos los datos que tenemos sobre vos.' },
              { title: 'Rectificación', desc: 'Corregir datos incompletos o inexactos.' },
              { title: 'Supresión', desc: 'Solicitar la eliminación de tus datos cuando ya no sean necesarios.' },
              { title: 'Oposición', desc: 'Oponerte a un uso puntual de tus datos.' },
            ].map(r => (
              <div className="caja-gris" key={r.title}>
                <strong className="texto-sm-fuerte">{r.title}</strong>
                <p className="nota nota--pegada">{r.desc}</p>
              </div>
            ))}
          </div>

          <div className="fila fila--3 fila--envolver">
            <a
              className="btn btn--secondary btn--sm"
              href="mailto:soporte@tranquisalud.com?subject=Ejercicio%20de%20derechos%20ARCO"
            >
              Solicitar acceso, rectificación o eliminación de mis datos
            </a>
            <a className="btn btn--ghost btn--sm" href="/privacidad" target="_blank" rel="noreferrer">
              Ver Política de Privacidad completa
            </a>
          </div>

          <p className="nota sin-margen">
            La AGENCIA DE ACCESO A LA INFORMACIÓN PÚBLICA (AAIP), Órgano de Control de la Ley N° 25.326,
            tiene la atribución de atender denuncias y reclamos por incumplimiento de las normas de
            protección de datos personales.
          </p>
        </div>
      </div>
      )}

      {/* Modal para Agregar/Editar Experiencia Laboral */}
      {showExpModal && expForm && (
        <div className="dialogo-fondo">
          <div className="card mobile-modal-card dialogo-caja">
            <h3 className="dialogo-caja__titulo">
              {expForm.id ? 'Editar experiencia laboral' : 'Nueva experiencia laboral'}
            </h3>
            <div className="pila pila--4">
              <div className="form-group">
                <label className="form-label form-label--required">Nombre del lugar u organización</label>
                <input
                  className="form-input"
                  type="text"
                  placeholder="Ej. Hospital Italiano, Consultorio Privado"
                  value={expForm.nombreLugar}
                  onChange={(e) => setExpForm({ ...expForm, nombreLugar: e.target.value })}
                />
              </div>
              <div className="stack-mobile-grid grilla-campos">
                <div className="form-group">
                  <label className="form-label">Desde (Mes/Año)</label>
                  <input
                    className="form-input"
                    type="text"
                    placeholder="Ej. 03/2018"
                    value={expForm.desde}
                    onChange={(e) => setExpForm({ ...expForm, desde: formatMonthYearInput(e.target.value) })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Hasta (Mes/Año)</label>
                  <input
                    className="form-input"
                    type="text"
                    placeholder="Ej. 12/2022 o Actualidad"
                    value={expForm.hasta}
                    onChange={(e) => setExpForm({ ...expForm, hasta: formatMonthYearInput(e.target.value) })}
                  />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Breve descripción de lo que hiciste</label>
                <textarea
                  className="form-input"
                  rows={3}
                  placeholder="Describí brevemente tus responsabilidades, rol o tareas..."
                  value={expForm.descripcion}
                  onChange={(e) => setExpForm({ ...expForm, descripcion: e.target.value })}
                />
              </div>
            </div>
            <div className="ajustes-acciones">
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => {
                  setShowExpModal(false)
                  setExpForm(null)
                }}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={handleSaveExpItem}
                disabled={!expForm.nombreLugar.trim()}
              >
                Guardar experiencia
              </button>
            </div>
          </div>
        </div>
      )}

      {showCameraModal && (
        <div className="dialogo-fondo">
          <div className="card mobile-modal-card dialogo-caja dialogo-caja--angosta">
            <h3 className="dialogo-caja__titulo">Sacar foto de perfil</h3>
            <div className="camara-visor">
              <video className="foto-cubrir foto-espejo"
                ref={videoRef}
                autoPlay
                playsInline
                muted
              />
            </div>
            <p className="nota nota--arriba">
              Encuadrá tu rostro y hacé clic en "Capturar foto".
            </p>
            <div className="ajustes-acciones">
              <button type="button" className="btn btn--secondary" onClick={handleCloseCamera}>
                Cancelar
              </button>
              <button type="button" className="btn btn--primary" onClick={handleCapturePhoto}>
                Capturar foto
              </button>
            </div>
          </div>
        </div>
      )}

      {showPubModal && pubForm && (
        <div className="dialogo-fondo">
          <div className="card mobile-modal-card dialogo-caja">
            <h3 className="dialogo-caja__titulo">
              {pubForm.id ? 'Editar publicación' : 'Nueva publicación'}
            </h3>
            <div className="pila pila--4">
              <div className="form-group">
                <label className="form-label form-label--required">Título</label>
                <input
                  className="form-input"
                  type="text"
                  placeholder="Ej. Nota en La Voz del Interior sobre salud mental"
                  value={pubForm.titulo}
                  onChange={(e) => setPubForm({ ...pubForm, titulo: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label form-label--required">Link al medio</label>
                <input
                  className="form-input"
                  type="url"
                  placeholder="https://..."
                  value={pubForm.link}
                  onChange={(e) => setPubForm({ ...pubForm, link: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Breve descripción</label>
                <textarea
                  className="form-input"
                  rows={3}
                  placeholder="Contanos de qué trata la nota o publicación..."
                  value={pubForm.descripcion}
                  onChange={(e) => setPubForm({ ...pubForm, descripcion: e.target.value })}
                />
              </div>
            </div>
            <div className="ajustes-acciones">
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => {
                  setShowPubModal(false)
                  setPubForm(null)
                }}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={handleSavePubItem}
                disabled={!pubForm.titulo.trim() || !pubForm.link.trim()}
              >
                Guardar publicación
              </button>
            </div>
          </div>
        </div>
      )}
        </div>
      </div>

      {/* Estado del autoguardado: flota cerca del borde inferior para verse aunque el formulario sea largo. */}
      <div className={`settings-save-bar settings-save-bar--${autoguardado.estado}`}>
        <EstadoGuardado estado={autoguardado.estado} mensajeError={autoguardado.mensajeError} onReintentar={() => void autoguardado.reintentar()} />
      </div>
    </div>
  )
}
