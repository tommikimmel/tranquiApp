import { useEffect, useMemo, useState } from 'react'
import { Icon } from './Icon'
import { api } from '../api/api'
import { useAlert } from '../context/AlertContext'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { getInitials } from '../hooks/usePatients'
import AdminTicketsView from './AdminTicketsView'
import AdminSubscriptionsView from './AdminSubscriptionsView'
import AdminObservabilidadView from './AdminObservabilidadView'

function IconVideoCall({ size = 13 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" width={size} height={size} className="icono-en-linea">
      <polygon points="23 7 16 12 23 17 23 7" /><rect x="1" y="5" width="15" height="14" rx="2" />
    </svg>
  )
}

function IconBuilding({ size = 13 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" width={size} height={size} className="icono-en-linea">
      <rect x="4" y="2" width="16" height="20" rx="1" />
      <line x1="9" y1="7" x2="9" y2="7.01" /><line x1="15" y1="7" x2="15" y2="7.01" />
      <line x1="9" y1="11" x2="9" y2="11.01" /><line x1="15" y1="11" x2="15" y2="11.01" />
      <line x1="9" y1="15" x2="9" y2="15.01" /><line x1="15" y1="15" x2="15" y2="15.01" />
      <path d="M9 22v-4h6v4" />
    </svg>
  )
}

function IconSearch({ size = 15 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width={size} height={size} className="icono-en-linea">
      <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  )
}

function IconUsers({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" width={size} height={size}>
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  )
}

function IconClock({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" width={size} height={size}>
      <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
    </svg>
  )
}

function IconCheckCircle({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" width={size} height={size}>
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" />
    </svg>
  )
}

function IconHeart({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" width={size} height={size}>
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
    </svg>
  )
}

interface User {
  id: number
  nombre: string
  apellido?: string
  email: string
  rol: 'ADMIN' | 'PSIQUIATRA' | 'PACIENTE' | 'VISITADOR'
  profession?: string
  verificadoAdmin?: boolean
  titulo?: string
  specialty?: string
  matricula?: string
  cuit?: string
  cuil?: number
  domicilioAtencion?: string
  matriculaTipo?: string
  matriculaProvincia?: string
  matriculaNumero?: number
  licenseType?: string
  licenseNumber?: string
  licenseJurisdiction?: string
  licenseDocumentUrl?: string
  licenseVerifiedAt?: string
  taxIdType?: string
  taxId?: string
  legalName?: string
  ivaConditionId?: number
  fiscalAddress?: string
  ofreceOnline?: boolean
  ofrecePresencial?: boolean
  telefono?: string
  sexo?: string
  fechaNacimiento?: string
  tipoDocumento?: string
  numeroDocumento?: number
  fotoUrl?: string
  descripcionPerfil?: string
  tags?: string // comma-separated, raw entity shape
  pacientesAtiende?: string // comma-separated, raw entity shape
  institucionFormacion?: string
  aniosExperiencia?: number | null
  experiencia?: string // JSON-stringified work-history array
  fechaRegistro?: string
}

// Mirrors isMedicoVerificado() on the backend and getMissingRequirements() in App.tsx (the
// médico-facing checklist) so all three stay in sync — an admin reviewing "Perfil incompleto"
// sees exactly the same list of missing fields the professional themselves would see.
function getMissingProfileFields(u: User): string[] {
  const missing: string[] = []
  if (!u.nombre?.trim()) missing.push('Nombre')
  if (!u.apellido?.trim()) missing.push('Apellido')
  if (!u.sexo?.trim()) missing.push('Sexo')
  if (!u.fechaNacimiento) missing.push('Fecha de nacimiento')
  if (!u.cuil) missing.push('CUIL')
  if (!u.tipoDocumento?.trim() || !u.numeroDocumento) missing.push('Documento (tipo y número)')
  if (u.ofrecePresencial && !u.domicilioAtencion?.trim()) missing.push('Dirección del consultorio')
  if (!u.matriculaTipo?.trim() || !u.matriculaProvincia?.trim() || !u.matricula) missing.push('Matrícula (tipo, provincia y número)')
  if (!u.titulo?.trim()) missing.push('Título profesional')
  if (!u.specialty?.trim()) missing.push('Especialidad')
  if (!u.fotoUrl?.trim()) missing.push('Foto de perfil')
  if (!u.descripcionPerfil?.trim()) missing.push('Descripción de perfil')
  if (!u.tags?.trim()) missing.push('Tratamientos que atiende')
  if (!u.pacientesAtiende?.trim()) missing.push('Tipo de pacientes que atiende')
  if (!u.institucionFormacion?.trim()) missing.push('Institución de formación')
  if (u.aniosExperiencia === null || u.aniosExperiencia === undefined) missing.push('Años de experiencia')
  if (!u.ofreceOnline && !u.ofrecePresencial) missing.push('Modalidad de consulta (online o presencial)')
  let hasExperienciaLaboral = false
  try {
    const parsed = u.experiencia ? JSON.parse(u.experiencia) : []
    hasExperienciaLaboral = Array.isArray(parsed) && parsed.length > 0
  } catch {
    hasExperienciaLaboral = !!u.experiencia?.trim()
  }
  if (!hasExperienciaLaboral) missing.push('Experiencia laboral')
  return missing
}

function isProfileComplete(u: User): boolean {
  return getMissingProfileFields(u).length === 0
}

function splitCsv(value?: string): string[] {
  return (value || '').split(',').map(s => s.trim()).filter(Boolean)
}

// ── Small shared UI pieces ──────────────────────────────────────
function Avatar({ name, fotoUrl, size = 40 }: { name: string; fotoUrl?: string; size?: number }) {
  if (fotoUrl) {
    return (
      <img
        src={fotoUrl}
        alt={name}
        width={size}
        height={size}
        className="admin-avatar admin-avatar--foto"
      />
    )
  }
  return (
    <div className={`admin-avatar${size <= 32 ? ' admin-avatar--chico' : ''}`} style={{ width: size, height: size }}>
      {getInitials(name)}
    </div>
  )
}

function StatCard({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: number; tone: 'primary' | 'warning' | 'success' | 'neutral' }) {
  return (
    <div className="card admin-stat">
      <div className={`admin-stat__icono admin-stat__icono--${tone}`}>
        {icon}
      </div>
      <div>
        <div className="u-fs-text-2xl u-fw-bold u-c-color-text-primary u-lh-1_1">{value}</div>
        <div className="u-fs-text-xs u-c-color-text-secondary">{label}</div>
      </div>
    </div>
  )
}

type Seccion = 'pending' | 'subscriptions' | 'users' | 'tickets' | 'observabilidad'

const SECCIONES: Array<{ id: Seccion; label: string; icono: React.ReactNode }> = [
  { id: 'subscriptions', label: 'Suscripciones', icono: <Icon.CreditCard /> },
  { id: 'pending', label: 'Pendientes de verificación', icono: <IconClock size={20} /> },
  { id: 'users', label: 'Usuarios', icono: <IconUsers size={20} /> },
  { id: 'tickets', label: 'Tickets de soporte', icono: <Icon.MessageCircle size={20} /> },
  { id: 'observabilidad', label: 'Observabilidad', icono: <Icon.Activity size={20} /> },
]

function RoleBadge({ rol }: { rol: User['rol'] }) {
  const cls = rol === 'ADMIN' ? 'badge--warning' : rol === 'PSIQUIATRA' ? 'badge--success' : rol === 'VISITADOR' ? 'badge--info' : 'badge--neutral'
  const label = rol === 'ADMIN' ? 'Administrador' : rol === 'PSIQUIATRA' ? 'Profesional' : rol === 'VISITADOR' ? 'Visitador' : 'Paciente'
  return <span className={`badge ${cls}`}>{label}</span>
}

// Single source of truth for "what does this professional's verification status mean" — used
// both in the users table and the pending list, so the same account never shows two different
// stories depending on which screen you're looking at.
function VerificationStatus({ user }: { user: User }) {
  if (user.rol !== 'PSIQUIATRA') {
    return <span className="u-c-color-text-secondary u-fs-text-xs">No aplica</span>
  }
  if (user.verificadoAdmin === false) {
    return <span className="badge badge--error"><IconClock size={12} /> Rechazado</span>
  }
  if (!user.verificadoAdmin) {
    return <span className="badge badge--warning"><IconClock size={12} /> Pendiente de revisión</span>
  }
  if (isProfileComplete(user)) {
    return <span className="badge badge--success"><IconCheckCircle size={12} /> Verificado</span>
  }
  const missing = getMissingProfileFields(user)
  return (
    <span className="badge badge--warning" title={`Le falta completar: ${missing.join(', ')}`}>
      <IconClock size={12} /> Aprobado, perfil incompleto ({missing.length})
    </span>
  )
}

// The same "everything about this professional" panel is used both inline in the pending list
// and inside the "Ver perfil" modal from the users table, so reviewing an account looks and
// works identically no matter which tab you got there from.
function ProfessionalDetailPanel({ pro }: { pro: User }) {
  const missing = getMissingProfileFields(pro)
  const tags = splitCsv(pro.tags)
  const pacientes = splitCsv(pro.pacientesAtiende)

  const ivaMap: Record<number, string> = {
    1: 'IVA Responsable Inscripto',
    4: 'IVA Sujeto Exento',
    5: 'Consumidor Final',
    6: 'Responsable Monotributo',
  }

  const professionLabel =
    pro.profession === 'psiquiatra'
      ? 'Médico Psiquiatra (Habilitado para Recetas Oficiales QBI2)'
      : pro.profession === 'psicologo'
      ? 'Licenciado en Psicología'
      : pro.profession || (pro.rol === 'PSIQUIATRA' ? 'Médico Psiquiatra' : 'Profesional')

  return (
    <div className="u-d-flex u-fd-column u-gap-space-4">
      {/* Profesión & Matrícula Badge */}
      <div className="u-bg-color-info-bg u-b-1px-solid-neutral-200 u-p-10px-14px u-r-radius-sm u-fs-13px u-d-flex u-jc-space-between u-ai-center u-fwr-wrap u-gap-6px">
        <div>
          <span className="u-c-color-info u-fw-700 u-d-block u-fs-12px">PROFESIÓN</span>
          <strong className="u-c-color-info u-fs-14px">{professionLabel}</strong>
        </div>
        <div className="u-ta-right">
          <span className="u-c-color-info u-fw-700 u-d-block u-fs-12px">MATRÍCULA</span>
          <span className="u-fs-14px u-c-color-info u-fw-900 u-ls-0_03em">
            {pro.licenseType || pro.matriculaTipo || 'MN'} {pro.licenseNumber || pro.matricula || '—'} ({pro.licenseJurisdiction || pro.matriculaProvincia || 'Nacional'})
          </span>
        </div>
      </div>

      {/* Datos Fiscales ARCA RG 5616 (§6) */}
      <div className="u-p-10px-14px u-bg-neutral-50 u-b-1px-solid-color-border u-r-radius-sm u-fs-12px">
        <strong className="u-d-flex u-ai-center u-gap-6px u-mb-6px u-c-color-text-primary">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 21h18M3 10h18M5 10v11M9 10v11M15 10v11M19 10v11M12 2 2 7h20z"/></svg>
          Datos Fiscales ARCA (Facturación Electrónica RG 5616):
        </strong>
        <div className="u-d-grid u-gtc-repeat-auto-fit-minmax-180px-1fr u-gap-8px">
          <div>
            <span className="u-c-color-text-secondary u-d-block">CUIT / CUIL Fiscal:</span>
            <strong>{pro.taxId || pro.cuit || pro.cuil || 'Sin CUIT'}</strong>
          </div>
          <div>
            <span className="u-c-color-text-secondary u-d-block">Razón Social / Nombre Fiscal:</span>
            <strong>{pro.legalName || `${pro.nombre} ${pro.apellido || ''}`}</strong>
          </div>
          <div>
            <span className="u-c-color-text-secondary u-d-block">Condición frente al IVA:</span>
            <strong>{pro.ivaConditionId ? (ivaMap[pro.ivaConditionId] || `Condición #${pro.ivaConditionId}`) : 'Responsable Monotributo'}</strong>
          </div>
          <div>
            <span className="u-c-color-text-secondary u-d-block">Domicilio Fiscal:</span>
            <strong>{pro.fiscalAddress || pro.domicilioAtencion || 'No informado'}</strong>
          </div>
        </div>
      </div>

      {pro.licenseDocumentUrl && (
        <div className="u-fs-12px u-p-6px-10px u-bg-tono-turno-bg u-b-1px-solid-neutral-200 u-r-radius-sm u-d-flex u-ai-center u-gap-6px">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
          <strong>Documento / Carnet de Matrícula:</strong>{' '}
          <a className="u-c-color-primary u-td-underline" href={pro.licenseDocumentUrl} target="_blank" rel="noreferrer">
            Ver comprobante adjunto
          </a>
        </div>
      )}

      <div className="u-d-grid u-gtc-repeat-auto-fit-minmax-180px-1fr u-gap-space-3 u-fs-text-xs">
        <div>
          <span className="u-c-color-text-secondary u-d-block">Título profesional</span>
          <strong>{pro.titulo || '—'}</strong>
        </div>
        <div>
          <span className="u-c-color-text-secondary u-d-block">Especialidad</span>
          <strong>{pro.specialty || '—'}</strong>
        </div>
        <div>
          <span className="u-c-color-text-secondary u-d-block">Documento</span>
          <strong>{pro.tipoDocumento && pro.numeroDocumento ? `${pro.tipoDocumento} ${pro.numeroDocumento}` : '—'}</strong>
        </div>
        <div>
          <span className="u-c-color-text-secondary u-d-block">Años de experiencia</span>
          <strong>{pro.aniosExperiencia ?? '—'}</strong>
        </div>
        <div>
          <span className="u-c-color-text-secondary u-d-block">Institución de formación</span>
          <strong>{pro.institucionFormacion || '—'}</strong>
        </div>
        <div className="u-gcol-span-2">
          <span className="u-c-color-text-secondary u-d-block">Modalidad y consultorio</span>
          <strong className="u-d-inline-flex u-ai-center u-gap-6px u-fwr-wrap">
            {pro.ofreceOnline && <span className="u-d-inline-flex u-ai-center u-gap-3px"><IconVideoCall /> Online</span>}
            {pro.ofreceOnline && pro.ofrecePresencial ? '·' : ''}
            {pro.ofrecePresencial && (
              <span className="u-d-inline-flex u-ai-center u-gap-3px">
                <IconBuilding /> {pro.domicilioAtencion || 'Presencial (sin dirección cargada)'}
              </span>
            )}
            {!pro.ofreceOnline && !pro.ofrecePresencial && '—'}
          </strong>
        </div>
      </div>

      {(tags.length > 0 || pacientes.length > 0) && (
        <div className="u-d-flex u-fd-column u-gap-space-2">
          {tags.length > 0 && (
            <div>
              <span className="u-c-color-text-secondary u-fs-text-xs u-d-block u-mb-4px">Tratamientos</span>
              <div className="u-d-flex u-fwr-wrap u-gap-4px">
                {tags.map(t => <span key={t} className="badge badge--neutral">{t}</span>)}
              </div>
            </div>
          )}
          {pacientes.length > 0 && (
            <div>
              <span className="u-c-color-text-secondary u-fs-text-xs u-d-block u-mb-4px">Atiende a</span>
              <div className="u-d-flex u-fwr-wrap u-gap-4px">
                {pacientes.map(t => <span key={t} className="badge badge--neutral">{t}</span>)}
              </div>
            </div>
          )}
        </div>
      )}

      {pro.descripcionPerfil && (
        <div>
          <span className="u-c-color-text-secondary u-fs-text-xs u-d-block u-mb-2px">Descripción de perfil</span>
          <p className="u-m-0 u-fs-text-sm u-ws-pre-wrap">{pro.descripcionPerfil}</p>
        </div>
      )}

      {missing.length > 0 && (
        <div className="u-d-flex u-ai-flex-start u-gap-10px u-p-12px-14px u-bg-color-warning-bg u-b-1px-solid-tono-pendiente-bg u-r-radius-md u-fs-12_5px u-c-color-warning">
          <IconClock size={16} />
          <div>
            <strong className="u-d-block u-mb-2px">Perfil incompleto — le falta cargar:</strong>
            {missing.join(', ')}
          </div>
        </div>
      )}
    </div>
  )
}

interface AdminDashboardProps {
  currentUser: any
  onLogout: () => void
}

export default function AdminDashboard({ currentUser, onLogout }: AdminDashboardProps) {
  useDocumentTitle('Panel de Administración — Tranqui App')
  const { showAlert } = useAlert()
  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')
  const [roleFilter, setRoleFilter] = useState<'TODOS' | User['rol']>('TODOS')
  const [activeSection, setActiveSection] = useState<Seccion>('subscriptions')
  const [menuAbierto, setMenuAbierto] = useState(false)
  const [detailUser, setDetailUser] = useState<User | null>(null)
  const [resettingPasswordFor, setResettingPasswordFor] = useState<number | null>(null)
  const [generatedPassword, setGeneratedPassword] = useState<{ email: string; password: string } | null>(null)

  const fetchUsers = async () => {
    setLoading(true)
    try {
      const data = await api.getAdminUsers()
      setUsers(data || [])
    } catch (err: any) {
      console.error(err)
      showAlert('Error al cargar la lista de usuarios', 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchUsers()
  }, [])

  const handleVerify = async (userId: number) => {
    try {
      await api.verifyProfessional(userId)
      showAlert('Profesional verificado y aceptado con éxito.', 'success')
      fetchUsers()
    } catch (err: any) {
      showAlert('Error al verificar profesional', 'error')
    }
  }

  const handleReject = async (userId: number) => {
    if (window.confirm('¿Estás seguro de que deseas rechazar la verificación de este profesional?')) {
      try {
        await api.rejectProfessional(userId)
        showAlert('Profesional rechazado / declinado.', 'warning')
        fetchUsers()
      } catch (err: any) {
        showAlert('Error al rechazar profesional', 'error')
      }
    }
  }

  const handleRoleChange = async (userId: number, newRole: string) => {
    try {
      await api.updateUserRol(userId, newRole)
      showAlert(`Rol actualizado con éxito a ${newRole === 'PSIQUIATRA' ? 'Profesional' : 'Paciente'}.`, 'success')
      fetchUsers()
    } catch (err: any) {
      showAlert('Error al actualizar el rol', 'error')
    }
  }

  const handleResetPassword = async (user: User) => {
    if (!window.confirm(`¿Resetear la contraseña de ${user.nombre} ${user.apellido || ''}? Se le va a mandar una contraseña temporal por mail y va a tener que cambiarla al ingresar.`)) {
      return
    }
    setResettingPasswordFor(user.id)
    try {
      const res: any = await api.resetUserPassword(user.id)
      setGeneratedPassword({ email: res.email, password: res.password })
    } catch (err: any) {
      showAlert(err.message || 'Error al resetear la contraseña', 'error')
    } finally {
      setResettingPasswordFor(null)
    }
  }

  // Pending professionals: role is PSIQUIATRA and verificadoAdmin is not true (false or null)
  const pendingProfessionals = users.filter(
    (u) => u.rol === 'PSIQUIATRA' && u.verificadoAdmin !== true
  )

  const stats = useMemo(() => {
    const profesionales = users.filter(u => u.rol === 'PSIQUIATRA')
    return {
      total: users.length,
      pendientes: pendingProfessionals.length,
      profesionalesVerificados: profesionales.filter(u => u.verificadoAdmin === true).length,
      pacientes: users.filter(u => u.rol === 'PACIENTE').length,
    }
  }, [users, pendingProfessionals.length])

  const filteredUsers = users.filter((u) => {
    const term = searchTerm.toLowerCase()
    const matchesSearch = !term ||
      u.nombre.toLowerCase().includes(term) ||
      (u.apellido && u.apellido.toLowerCase().includes(term)) ||
      u.email.toLowerCase().includes(term) ||
      u.rol.toLowerCase().includes(term)
    const matchesRole = roleFilter === 'TODOS' || u.rol === roleFilter
    return matchesSearch && matchesRole
  })

  const contadores: Partial<Record<Seccion, number>> = { pending: pendingProfessionals.length, users: users.length }
  const nombreAdmin = `${currentUser.nombre || ''} ${currentUser.apellido || ''}`.trim() || 'Administrador'
  const irA = (seccion: Seccion) => {
    setActiveSection(seccion)
    setMenuAbierto(false)
  }

  return (
    <div className="dashboard-layout">
      {menuAbierto && <div className="sidebar-backdrop" onClick={() => setMenuAbierto(false)} />}
      <aside className={`sidebar${menuAbierto ? ' sidebar--open' : ''}`}>
        <div className="sidebar__logo">
          <button type="button" className="sidebar__logo-btn" onClick={() => irA('subscriptions')} aria-label="Ir al inicio">
            <img src="/tranqui-icon.png" alt="" className="sidebar__logo-img" />
            <span className="sidebar__logo-text">tranqui</span>
          </button>
          <button type="button" className="sidebar__mobile-close" onClick={() => setMenuAbierto(false)} aria-label="Cerrar menú">
            <Icon.X />
          </button>
        </div>

        <nav className="sidebar__nav" aria-label="Navegación principal">
          <span className="sidebar__nav-section-title">Administración</span>
          {SECCIONES.map(({ id, label, icono }) => (
            <button
              key={id}
              type="button"
              className={`sidebar__nav-item ${activeSection === id ? 'active' : ''}`}
              onClick={() => irA(id)}
              aria-current={activeSection === id ? 'page' : undefined}
              aria-label={label}
            >
              <span className="nav-icon">{icono}</span>
              <span className="sidebar__nav-label">{label}</span>
              {!!contadores[id] && <span className="admin-nav-item__contador">{contadores[id]}</span>}
            </button>
          ))}
        </nav>

        <div className="sidebar__footer">
          <div className="sidebar__user admin-usuario">
            <div className="sidebar__avatar">{getInitials(nombreAdmin)}</div>
            <div className="sidebar__user-info">
              <div className="sidebar__user-name">{nombreAdmin}</div>
              <div className="sidebar__user-role"><span className="sidebar__user-dot" />Administrador</div>
            </div>
          </div>
        </div>
      </aside>

      <header className="dashboard-header">
        <div className="dashboard-header__inicio">
          <button
            type="button"
            className="btn btn--icon btn--ghost dashboard-mobile-nav-toggle"
            onClick={() => setMenuAbierto(true)}
            aria-label="Abrir menú de navegación"
          >
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          </button>
          <h1 className="dashboard-header__title">{SECCIONES.find(s => s.id === activeSection)!.label}</h1>
        </div>
        <div className="dashboard-header__actions">
          <div className="dashboard-header__profile">
            <div className="sidebar__avatar dashboard-header__avatar admin-usuario" aria-hidden="true">{getInitials(nombreAdmin)}</div>
            <button type="button" onClick={onLogout} className="btn btn--outline btn--sm dashboard-header__action-btn" aria-label="Cerrar sesión">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              <span className="dashboard-header__action-label">Cerrar sesión</span>
            </button>
          </div>
        </div>
      </header>

      <main className="dashboard-main u-minw-0" id="main-content">
        {activeSection !== 'observabilidad' && (
          <div className="u-d-grid u-gtc-repeat-auto-fit-minmax-180px-1fr u-gap-space-3">
            <StatCard icon={<IconUsers size={20} />} label="Usuarios totales" value={stats.total} tone="neutral" />
            <StatCard icon={<IconClock size={20} />} label="Pendientes de verificación" value={stats.pendientes} tone="warning" />
            <StatCard icon={<IconCheckCircle size={20} />} label="Profesionales verificados" value={stats.profesionalesVerificados} tone="success" />
            <StatCard icon={<IconHeart size={20} />} label="Pacientes" value={stats.pacientes} tone="primary" />
          </div>
        )}

        {/* ── SECTION 0: SUBSCRIPTIONS & ARCA INVOICING ── */}
        {activeSection === 'subscriptions' && (
          <AdminSubscriptionsView users={users} />
        )}

        {/* ── SECTION 1: PENDING VERIFICATION ── */}
        {activeSection === 'pending' && (
          <div className="u-d-flex u-fd-column u-gap-space-4">
            <div>
              <h2 className="u-m-0 u-fs-text-lg u-fw-bold u-c-color-text-primary">
                Profesionales Pendientes de Verificación
              </h2>
              <p className="u-m-2px-0-0-0 u-fs-text-xs u-c-color-text-secondary">
                Revisá los datos de cada profesional y aprobá o rechazá su solicitud de registro.
              </p>
            </div>

            {loading ? (
              <div className="u-ta-center u-p-space-8">
                <div className="checkout-spinner u-m-0-auto-space-3" />
                <p className="u-fs-text-sm u-c-color-text-secondary">Cargando profesionales...</p>
              </div>
            ) : pendingProfessionals.length === 0 ? (
              <div className="card u-p-space-8 u-ta-center u-b-1px-solid-color-border">
                <div className="u-w-44px u-h-44px u-r-50pct u-bg-green-50 u-c-color-primary u-d-flex u-ai-center u-jc-center u-m-0-auto-8px">
                  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>
                  </svg>
                </div>
                <p className="u-m-0 u-c-color-text-secondary u-fs-text-sm">
                  No hay profesionales pendientes de verificación en este momento.
                </p>
              </div>
            ) : (
              <div className="u-d-flex u-fd-column u-gap-space-4">
                {pendingProfessionals.map((pro) => (
                  <div
                    key={pro.id}
                    className={`card admin-pendiente${pro.verificadoAdmin === false ? ' admin-pendiente--rechazado' : ''}`}
                  >
                    <div className="u-d-flex u-jc-space-between u-ai-flex-start u-fwr-wrap u-gap-space-3">
                      <div className="u-d-flex u-ai-center u-gap-space-3">
                        <Avatar name={`${pro.nombre} ${pro.apellido || ''}`} fotoUrl={pro.fotoUrl} size={48} />
                        <div>
                          <h3 className="u-m-0 u-fs-text-md u-fw-bold u-c-color-text-primary u-d-flex u-ai-center u-gap-8px u-fwr-wrap">
                            {pro.nombre} {pro.apellido}
                            <span className={`badge ${pro.verificadoAdmin === false ? 'badge--error' : 'badge--warning'}`}>
                              {pro.verificadoAdmin === false ? 'Rechazado' : 'Pendiente'}
                            </span>
                          </h3>
                          <p className="u-m-2px-0-0-0 u-fs-text-xs u-c-color-text-secondary">
                            {pro.email} · {pro.telefono || 'Sin teléfono'}
                          </p>
                        </div>
                      </div>

                      <div className="u-d-flex u-gap-space-2">
                        <button
                          onClick={() => handleVerify(pro.id)}
                          className="btn btn--primary btn--sm u-bg-color-success u-bc-color-success u-c-white u-fw-bold"
                        >
                          Aceptar
                        </button>
                        <button
                          onClick={() => handleReject(pro.id)}
                          className="btn btn--danger btn--sm u-bg-color-danger u-bc-color-danger u-c-white u-fw-bold"
                        >
                          Rechazar
                        </button>
                      </div>
                    </div>

                    <div className="u-bg-neutral-50 u-p-space-4 u-r-radius-md u-b-1px-solid-color-border">
                      <ProfessionalDetailPanel pro={pro} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── SECTION: TICKETS DE SOPORTE ── */}
        {activeSection === 'tickets' && <AdminTicketsView />}

        {/* ── SECTION: OBSERVABILIDAD DE LA PLATAFORMA ── */}
        {activeSection === 'observabilidad' && <AdminObservabilidadView onLogout={onLogout} />}

        {/* ── SECTION 2: TODOS LOS USUARIOS ── */}
        {activeSection === 'users' && (
          <div className="card u-p-space-6 u-b-1px-solid-color-border u-r-radius-lg u-bg-color-surface u-d-flex u-fd-column u-gap-space-4">
            <div>
              <h2 className="u-m-0 u-fs-text-lg u-fw-bold u-c-color-text-primary">
                Gestión de Usuarios
              </h2>
              <p className="u-m-2px-0-0-0 u-fs-text-xs u-c-color-text-secondary">
                Buscá cualquier cuenta, revisá su perfil completo y cambiá su rol de Paciente a Profesional (o viceversa).
              </p>
            </div>

            <div className="u-d-flex u-jc-space-between u-ai-center u-fwr-wrap u-gap-space-3">
              <div className="u-d-flex u-gap-6px u-fwr-wrap">
                {(['TODOS', 'PSIQUIATRA', 'PACIENTE', 'ADMIN'] as const).map(r => (
                  <button
                    key={r}
                    onClick={() => setRoleFilter(r)}
                    className={`btn btn--sm ${roleFilter === r ? 'btn--primary' : 'btn--ghost'}`}
                  >
                    {r === 'TODOS' ? 'Todos' : r === 'PSIQUIATRA' ? 'Profesionales' : r === 'PACIENTE' ? 'Pacientes' : 'Admins'}
                  </button>
                ))}
              </div>

              <div className="u-pos-relative">
                <span className="u-pos-absolute u-left-10px u-top-50pct u-tf-translateY--50pct u-c-color-text-secondary">
                  <IconSearch />
                </span>
                <input
                  type="text"
                  className="admin-dashboard__search-input u-p-8px-12px-8px-34px u-r-radius-md u-b-1px-solid-color-border u-fs-text-sm u-minw-260px"
                  placeholder="Buscar por nombre, email o rol..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
            </div>

            {loading ? (
              <div className="u-ta-center u-p-space-8">
                <div className="checkout-spinner u-m-0-auto-space-3" />
                <p className="u-fs-text-sm u-c-color-text-secondary">Cargando usuarios...</p>
              </div>
            ) : (
              <div className="u-ovx-auto">
                <table className="u-w-100pct u-bcol-collapse u-fs-text-sm u-ta-left">
                  <thead>
                    <tr className="u-bb-2px-solid-color-border u-c-color-text-secondary">
                      <th className="u-p-12px-space-2">Usuario</th>
                      <th className="u-p-12px-space-2">Email</th>
                      <th className="u-p-12px-space-2">Rol</th>
                      <th className="u-p-12px-space-2">Estado</th>
                      <th className="u-p-12px-space-2 u-ta-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.map((user) => (
                      <tr className="u-bb-1px-solid-color-border u-tr-background-color-0_2s" key={user.id}>
                        <td className="u-p-12px-space-2">
                          <div className="u-d-flex u-ai-center u-gap-10px">
                            <Avatar name={`${user.nombre} ${user.apellido || ''}`} fotoUrl={user.fotoUrl} size={32} />
                            <div>
                              <div className="u-fw-bold">{user.nombre} {user.apellido || ''}</div>
                              <div className="u-fs-12px u-c-color-text-secondary">#{user.id}</div>
                            </div>
                          </div>
                        </td>
                        <td className="u-p-12px-space-2">{user.email}</td>
                        <td className="u-p-12px-space-2">
                          <RoleBadge rol={user.rol} />
                        </td>
                        <td className="u-p-12px-space-2">
                          <VerificationStatus user={user} />
                        </td>
                        <td className="u-p-12px-space-2 u-ta-right">
                          <div className="u-d-flex u-gap-8px u-jc-flex-end u-ai-center">
                            {user.rol === 'PSIQUIATRA' && (
                              <button className="btn btn--ghost btn--sm" onClick={() => setDetailUser(user)}>
                                Ver perfil
                              </button>
                            )}
                            {user.rol !== 'ADMIN' && (
                              <button
                                className="btn btn--ghost btn--sm"
                                disabled={resettingPasswordFor === user.id}
                                onClick={() => handleResetPassword(user)}
                                title="Generar una contraseña temporal y mandársela por mail"
                              >
                                {resettingPasswordFor === user.id ? 'Reseteando...' : 'Resetear contraseña'}
                              </button>
                            )}
                            {user.rol === 'ADMIN' ? (
                              <span className="u-fs-text-xs u-c-color-text-secondary">No modificable</span>
                            ) : (
                              <select className="u-p-4px-8px u-r-radius-sm u-b-1px-solid-color-border u-fs-12px u-bg-neutral-0 u-fw-600 u-cur-pointer"
                                value={user.rol}
                                onChange={(e) => handleRoleChange(user.id, e.target.value)}
                              >
                                <option value="PACIENTE">Paciente</option>
                                <option value="PSIQUIATRA">Profesional</option>
                              </select>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                    {filteredUsers.length === 0 && (
                      <tr>
                        <td className="u-ta-center u-p-space-8 u-c-color-text-secondary" colSpan={5}>
                          No se encontraron usuarios que coincidan con la búsqueda.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Modal: full professional profile, opened from "Ver perfil" in the users table */}
      {detailUser && (
        <div className="u-pos-fixed u-top-0 u-left-0 u-right-0 u-bottom-0 u-bg-rgba-0-0-0-0_5 u-bf-blur-4px u-d-flex u-ai-center u-jc-center u-z-9999 u-p-space-4"
          onClick={(e) => e.target === e.currentTarget && setDetailUser(null)}
        >
          <div className="card mobile-modal-card u-maxw-640px u-w-100pct u-maxh-85vh u-ovy-auto u-p-space-6 u-d-flex u-fd-column u-gap-space-4">
            <div className="u-d-flex u-jc-space-between u-ai-center u-bb-1px-solid-color-border u-pb-space-3">
              <div className="u-d-flex u-ai-center u-gap-space-3">
                <Avatar name={`${detailUser.nombre} ${detailUser.apellido || ''}`} fotoUrl={detailUser.fotoUrl} size={44} />
                <div>
                  <h3 className="u-m-0 u-fs-text-lg u-fw-bold">{detailUser.nombre} {detailUser.apellido}</h3>
                  <span className="u-fs-text-xs u-c-color-text-secondary">{detailUser.email}</span>
                </div>
              </div>
              <button className="btn btn--ghost btn--sm mobile-modal-close" onClick={() => setDetailUser(null)} aria-label="Cerrar"><Icon.X /></button>
            </div>
            <ProfessionalDetailPanel pro={detailUser} />
          </div>
        </div>
      )}

      {/* Resultado del reseteo de contraseña — la única vez que este texto plano existe fuera
          del mail que ya se le mandó al usuario. */}
      {generatedPassword && (
        <div className="u-pos-fixed u-top-0 u-left-0 u-right-0 u-bottom-0 u-bg-rgba-0-0-0-0_5 u-bf-blur-4px u-d-flex u-ai-center u-jc-center u-z-9999 u-p-space-4"
        >
          <div className="card mobile-modal-card u-maxw-420px u-w-100pct u-p-space-6 u-d-flex u-fd-column u-gap-space-3 u-ta-center">
            <h3 className="u-m-0 u-fs-text-lg u-fw-bold">Contraseña reseteada</h3>
            <p className="u-m-0 u-fs-text-sm u-c-color-text-secondary">
              Se le mandó un mail a <strong>{generatedPassword.email}</strong> con esta contraseña temporal. Es solo por si lo necesitás como respaldo:
            </p>
            <div className="u-bg-neutral-50 u-b-1px-solid-color-border u-r-radius-md u-p-space-3 u-fs-20px u-fw-bold u-ls-2px u-ff-monospace">
              {generatedPassword.password}
            </div>
            <button className="btn btn--primary" onClick={() => setGeneratedPassword(null)}>
              Listo
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
