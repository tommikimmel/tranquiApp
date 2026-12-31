import { useState, useEffect, useRef, Suspense, lazy } from 'react'
import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom'
import './styles/index.css'
import './styles/dashboard.css'
// LandingPage stays a static import — it's what almost every first-time visitor (anonymous
// patients hitting "/") needs immediately, so there's nothing to gain from lazy-loading it.
// Everything below is only needed by a subset of visitors (professionals, admins, someone
// mid-checkout), so splitting them out of the main chunk shrinks what a random patient
// downloads before first paint.
import LandingPage from './components/LandingPage'
import CheckoutRoute from './components/CheckoutRoute'
import Sidebar from './components/Sidebar'
import { requisitosConfiguracionInicial } from './utils/configuracionInicial'
import MPConnectBanner from './components/MPConnectBanner'
import GoogleCalendarConnectBanner from './components/GoogleCalendarConnectBanner'
import StatsOverview from './components/StatsOverview'
import AppointmentCard from './components/AppointmentCard'
import ExternalEventCard from './components/ExternalEventCard'
const AgendaView = lazy(() => import('./components/AgendaView'))
const PrescriptionView = lazy(() => import('./components/PrescriptionView'))
const SettingsView = lazy(() => import('./components/SettingsView'))
const FeesServicesView = lazy(() => import('./components/FeesServicesView'))
const ChoosePlanView = lazy(() => import('./components/ChoosePlanView'))
const BandaDemo = lazy(() => import('./demo/BandaDemo'))
const DashboardHome = lazy(() => import('./components/DashboardHome'))
const ConfiguracionInicial = lazy(() => import('./components/ConfiguracionInicial'))
const TarjetaEnVerificacion = lazy(() => import('./components/TarjetaEnVerificacion'))
const LoginPage = lazy(() => import('./components/LoginPage'))
const PatientsView = lazy(() => import('./components/PatientsView'))
const ClinicalHistoryView = lazy(() => import('./components/ClinicalHistoryView'))
const VisitorsView = lazy(() => import('./components/VisitorsView'))
const AdminDashboard = lazy(() => import('./components/AdminDashboard'))
const NotFoundView = lazy(() => import('./components/NotFoundView'))
const CompleteProfileModal = lazy(() => import('./components/CompleteProfileModal'))
const TermsAcceptanceModal = lazy(() => import('./components/TermsAcceptanceModal'))
const SetNewPasswordModal = lazy(() => import('./components/SetNewPasswordModal'))
const PrivacyPolicyPage = lazy(() => import('./components/PrivacyPolicyPage'))
const TermsPage = lazy(() => import('./components/TermsPage'))
const MiCuentaView = lazy(() => import('./components/MiCuentaView'))
const MyTicketsView = lazy(() => import('./components/MyTicketsView'))
const HelpFaqModal = lazy(() => import('./components/HelpFaqModal'))
import { api, getBackendOrigin, ENDPOINTS_AVISOS_EN_VIVO, EVENTO_SESION_CERRADA, SESION_CERRADA } from './api/api'
import { usePestanaBloqueada, usePestanaUnica } from './utils/pestanaUnica'
import PestanaBloqueada from './components/PestanaBloqueada'
import { useAlert } from './context/AlertContext'
import { useDocumentTitle } from './hooks/useDocumentTitle'
import { Client } from '@stomp/stompjs'
import SockJS from 'sockjs-client'
import { Icon } from './components/Icon'
import type { Appointment, ExternalEvent, NavSection } from './types/dashboard'
import type { CheckoutTarget } from './types/checkout'
import { formatDateDDMMYYYY, getNotificationVisual, getDoctorSlug } from './utils/dashboardHelpers'
import { estaEnDemo } from './demo/modoDemo'
import { DEMO_ACTIVA, EMBUDO_WEB } from './constants/features'
import EntrarDemo from './demo/EntrarDemo'
import AvisoPolitica from './components/AvisoPolitica'
import AvisosEmbudo from './components/AvisosEmbudo'
import { registrarEvento } from './utils/embudo'

// Mirrors the backend's SubscriptionAccessFilter check (status ACTIVE + currentPeriodEnd still
// in the future) — the single source of truth for whether the dashboard should render or the
// paywall (ChoosePlanView) should. Exported as a plain function so it's testable without
// mounting the whole App tree.
export function isSubscriptionAllowed(sub: any): boolean {
  return !!sub && sub.status === 'ACTIVE' && !!sub.currentPeriodEnd && new Date(sub.currentPeriodEnd) > new Date()
}

// Non-blocking "renewal coming up" warning shown a few days before expiry — the real
// enforcement is isSubscriptionAllowed()/SubscriptionAccessFilter above, this is just a heads-up.
export function getDaysUntilSubscriptionExpiry(sub: any): number | null {
  return sub?.currentPeriodEnd
    ? Math.ceil((new Date(sub.currentPeriodEnd).getTime() - Date.now()) / 86400000)
    : null
}

// ── Root App ───────────────────────────────────────────────────
export default function App() {
  const { showAlert } = useAlert()
  const navigate = useNavigate()
  const location = useLocation()
  // Derived from the URL instead of local state, so every "page" the SPA
  // shows has its own real route (/, /login, /reserva/:proId, /panel/...).
  const view: 'landing' | 'checkout' | 'dashboard' | 'login' =
    location.pathname.startsWith('/panel') ? 'dashboard'
    : location.pathname.startsWith('/reserva/') ? 'checkout'
    : location.pathname === '/login' ? 'login'
    : 'landing'
  const activeNav = (location.pathname.startsWith('/panel')
    ? (location.pathname.split('/')[2] || 'dashboard')
    : 'dashboard') as NavSection
  // LandingPage/LoginPage/AdminDashboard/CheckoutFlow each set their own title — this covers
  // the remaining case, the professional dashboard shell rendered directly here in App().
  useDocumentTitle(view === 'dashboard' ? 'Panel Profesional — Tranqui App' : 'Tranqui App')
  const [showTicketsView, setShowTicketsView] = useState(false)
  const [showHelpModal, setShowHelpModal] = useState(false)
  const [mpConnected, setMpConnected] = useState(false)
  const [googleConnected, setGoogleConnected] = useState(false)
  // true solo en el entorno local: "Vincular Google Calendar" se simula sin pasar por Google.
  const [googleSimulated, setGoogleSimulated] = useState(false)
  const [mpEnabled, setMpEnabled] = useState(false)

  // API states
  const [currentUser, setCurrentUser] = useState<any>(null)
  const [medicoInfo, setMedicoInfo] = useState<any>(null)
  const medicoInfoRef = useRef<Record<string, unknown> | null>(null)
  const colaPerfilRef = useRef<Promise<void>>(Promise.resolve())
  useEffect(() => { medicoInfoRef.current = medicoInfo }, [medicoInfo])
  const [todayAppointments, setTodayAppointments] = useState<any[]>([])
  const [allAppointments, setAllAppointments] = useState<any[]>([])
  const [externalEvents, setExternalEvents] = useState<ExternalEvent[]>([])
  const [notifications, setNotifications] = useState<any[]>([])
  const [showNotifications, setShowNotifications] = useState(false)
  const [newPatientAlert, setNewPatientAlert] = useState<{ nombre: string; fecha: string; hora: string; tipo: 'RESERVADO' | 'CANCELADO' } | null>(null)
  const [cancelConfirm, setCancelConfirm] = useState<{ turnoId: number; refundNote: string } | null>(null)
  const [availabilityPresencial, setAvailabilityPresencial] = useState<any[]>([])
  const [availabilityOnline, setAvailabilityOnline] = useState<any[]>([])
  const [stats, setStats] = useState<any>(null)
  const [statsPeriod, setStatsPeriod] = useState<'DIARIO' | 'SEMANAL' | 'MENSUAL'>('MENSUAL')
  // Los avisos en vivo y los refrescos leen el período de acá: su función queda armada desde que se conectan.
  const statsPeriodRef = useRef(statsPeriod)
  const [loadingDashboard, setLoadingDashboard] = useState(true)
  const [loadingSession, setLoadingSession] = useState(true)

  // Embudo: la primera página pública de la pestaña (registrarEvento manda cada evento una sola vez).
  useEffect(() => {
    if (!loadingSession && !/^\/(panel|mi-cuenta|demo)/.test(location.pathname)) registrarEvento('visita', currentUser)
  }, [loadingSession, location.pathname, currentUser])
  const [hasUnreadChats, setHasUnreadChats] = useState(false)
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)

  // Paywall de suscripciones (Etapa 1) — 'checking' evita mostrar el dashboard (o la pantalla de
  // planes) por un instante antes de saber el estado real. Espejo en el frontend del chequeo que
  // hace SubscriptionAccessFilter en el backend: status ACTIVE + currentPeriodEnd futuro.
  const [mySubscription, setMySubscription] = useState<any>(null)
  const [subscriptionAccess, setSubscriptionAccess] = useState<'checking' | 'allowed' | 'blocked'>('checking')

  // Recetas Electrónicas: gate espejo del Gate 1 del backend (SubscriptionService.hasFeature).
  // Psicólogos (plan Consultorio) no tienen 'recetas_electronicas' entre sus activeFeatures — la
  // sección ni se les muestra. Psiquiatras (plan Clínico) sí la tienen, pero la integración
  // oficial con QBI2 todavía no está en producción, así que aparece marcada "Próximamente".
  const canUseRecetas = !!mySubscription?.activeFeatures?.includes('recetas_electronicas')

  const refreshUnreadChatsStatus = () => {
    if (currentUser && (currentUser.rol === 'PSIQUIATRA' || currentUser.rol === 'MEDICO')) {
      api.getTieneNoLeidos()
        .then((status) => setHasUnreadChats(!!status))
        .catch((err) => console.error("Error refreshing unread chats status:", err))
    }
  }

  // Check user session on app load (Recovery from localStorage)
  useEffect(() => {
    const cachedUser = localStorage.getItem('tranqui_user')
    if (cachedUser) {
      try {
        setCurrentUser(JSON.parse(cachedUser))
      } catch (e) {
        localStorage.removeItem('tranqui_user')
      }
    }

    api.getMe()
      .then((user) => {
        if (user) {
          setCurrentUser(user)
          localStorage.setItem('tranqui_user', JSON.stringify(user))
        } else {
          setCurrentUser(null)
          localStorage.removeItem('tranqui_user')
        }
      })
      .catch(() => {
        setCurrentUser(null)
        localStorage.removeItem('tranqui_user')
      })
      .finally(() => {
        setLoadingSession(false)
      })
  }, [])

  // Términos y Privacidad se abren en otra pestaña desde los formularios: no le sacan el lugar a la que los abrió.
  usePestanaUnica(!!currentUser && !estaEnDemo() && !['/terminos', '/privacidad'].includes(location.pathname))
  const pestanaBloqueada = usePestanaBloqueada()

  useEffect(() => {
    const alCerrarse = () => {
      // Varios pedidos a la vez avisan lo mismo: con el primero alcanza.
      if (!localStorage.getItem('tranqui_user')) return
      localStorage.removeItem('tranqui_user')
      setCurrentUser(null)
      setMedicoInfo(null)
      navigate('/login', { replace: true })
      showAlert(SESION_CERRADA, 'warning')
    }
    window.addEventListener(EVENTO_SESION_CERRADA, alCerrarse)
    return () => window.removeEventListener(EVENTO_SESION_CERRADA, alCerrarse)
  }, [navigate, showAlert])

  // Si la cuenta entra en otro navegador, esta pantalla se cierra aunque nadie la toque: la respuesta dispara el evento de arriba.
  const controlaSesion = !!currentUser && !estaEnDemo() && !pestanaBloqueada
  useEffect(() => {
    if (!controlaSesion) return
    const verificar = () => { api.getMe().catch(() => {}) }
    const alVolver = () => { if (document.visibilityState === 'visible') verificar() }
    const reloj = setInterval(verificar, 5000)
    window.addEventListener('focus', verificar)
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      clearInterval(reloj)
      window.removeEventListener('focus', verificar)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [controlaSesion])

  // Route protection guard
  useEffect(() => {
    // /demo entra solo a la demo, aunque haya una sesión real abierta.
    if (loadingSession || location.pathname.startsWith('/demo')) return

    if (currentUser) {
      const isPro = currentUser.rol === 'PSIQUIATRA' || currentUser.rol === 'MEDICO' || currentUser.rol === 'ADMIN'
      if (isPro && (view === 'landing' || view === 'login')) {
        navigate('/panel', { replace: true })
      } else if (!isPro && view === 'dashboard') {
        navigate('/', { replace: true })
      }
    }
  }, [currentUser, view, loadingSession])

  const volverAlLogin = (mensaje: string) => {
    // Sin olvidar al usuario, /login lo devolvía al panel y el panel a /login, sin fin y con cientos de pedidos.
    setCurrentUser(null)
    setMedicoInfo(null)
    localStorage.removeItem('tranqui_user')
    navigate('/login', { replace: true })
    showAlert(mensaje, 'error')
  }

  // Fetch Dashboard details
  useEffect(() => {
    if (loadingSession) return

    if (view === 'dashboard') {
      if (currentUser?.rol === 'ADMIN') {
        setLoadingDashboard(false)
        return
      }
      const isPro = currentUser && (currentUser.rol === 'PSIQUIATRA' || currentUser.rol === 'MEDICO')
      if (!isPro) {
        navigate('/', { replace: true })
        return
      }
      // Chequeo de suscripción PRIMERO — /subscriptions/my-subscription es la única ruta que el
      // SubscriptionAccessFilter del backend deja pasar siempre. El resto de estas llamadas
      // (turnos, disponibilidad, stats, etc.) el backend las corta con 403 si la suscripción no
      // está activa, así que ni las intentamos en ese caso (evita que el .catch() de abajo termine
      // interpretando el bloqueo por falta de pago como una sesión inválida y mande a /login).
      api.getMySubscription()
        .then((sub: any) => {
          setMySubscription(sub)
          const allowed = isSubscriptionAllowed(sub)
          setSubscriptionAccess(allowed ? 'allowed' : 'blocked')
        })
        .catch((err) => {
          // Ya se avisó y se volvió al login (EVENTO_SESION_CERRADA).
          if (err instanceof Error && err.message === SESION_CERRADA) return
          console.error("Error al inicializar dashboard:", err)
          volverAlLogin(err instanceof Error && err.message === 'Unauthorized'
            ? 'Tu sesión venció. Volvé a ingresar.'
            : 'No pudimos cargar tu panel. Probá ingresar de nuevo en unos minutos.')
        })
    }
  }, [view, currentUser, loadingSession])

  const esProfesional = currentUser?.rol === 'PSIQUIATRA' || currentUser?.rol === 'MEDICO'
  const panelHabilitado = !loadingSession && view === 'dashboard' && esProfesional && subscriptionAccess === 'allowed'

  // Carga del panel: apenas la suscripción pasa a permitida, sea al entrar o al acreditarse el pago.
  useEffect(() => {
    if (!panelHabilitado) return
    let vigente = true
    let reintento: ReturnType<typeof setTimeout> | undefined
    const cargar = (intento: number) => {
      Promise.all([
        api.getPerfil(),
        api.getTurnosHoy(),
        api.getDisponibilidad('PRESENCIAL'),
        api.getDisponibilidad('ONLINE'),
        api.getStats(statsPeriodRef.current),
        api.getTurnos(),
        api.getNotificaciones(),
        api.getMercadoPagoStatus().catch(() => ({ connected: false })),
        api.getGoogleCalendarStatus().catch(() => ({ connected: false, simulated: false })),
        api.getTieneNoLeidos().catch(() => false),
        api.getEventosExternosGoogleCalendar().catch((err) => {
          console.error("Error al obtener eventos externos de Google Calendar:", err)
          return []
        })
      ]).then(([perfil, turnos, dispPresencial, dispOnline, statsData, allTurnos, notifData, mpStatus, googleStatus, noLeidos, eventosExternos]) => {
        if (!vigente) return
        setMedicoInfo(perfil)
        setTodayAppointments(turnos || [])
        setAvailabilityPresencial(dispPresencial || [])
        setAvailabilityOnline(dispOnline || [])
        setStats(statsData)
        setAllAppointments(allTurnos || [])
        setNotifications(notifData || [])
        setMpConnected(!!mpStatus?.connected)
        setMpEnabled(!!(mpStatus as any)?.mercadopagoEnabled)
        setGoogleConnected(!!googleStatus?.connected)
        setGoogleSimulated(!!googleStatus?.simulated)
        setHasUnreadChats(!!noLeidos)
        setExternalEvents((eventosExternos as ExternalEvent[]) || [])
        setLoadingDashboard(false)
      }).catch((err) => {
        if (!vigente || (err instanceof Error && err.message === SESION_CERRADA)) return
        if (err instanceof Error && err.message === 'Unauthorized') {
          volverAlLogin('Tu sesión venció. Volvé a ingresar.')
          return
        }
        // Recién acreditado el pago, los demás servicios pueden tardar en enterarse y rechazar el pedido: se insiste.
        console.error("Error al cargar el panel, se reintenta:", err)
        if (intento === 4) showAlert('Tu panel está tardando más de lo normal en cargar. Seguimos intentando.', 'warning')
        reintento = setTimeout(() => cargar(intento + 1), Math.min(2000 * intento, 15000))
      })
    }
    cargar(1)
    return () => {
      vigente = false
      clearTimeout(reintento)
      setLoadingDashboard(true)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelHabilitado, currentUser])

  // Re-chequeo periódico de la suscripción mientras el profesional está adentro del panel.
  // Dos casos, con distinta urgencia:
  // - 'allowed': una sesión larga que cruza la medianoche del vencimiento — no hay apuro,
  //   re-chequea cada 5 min y lo manda a ChoosePlanView si venció (en vez de dejarlo con
  //   pantallas rotas por 403s silenciosos de ahí en más).
  // - 'blocked': el profesional está viendo ChoosePlanView y puede volver de haber pagado en
  //   Mercado Pago (backUrl = /panel) antes de que llegue el webhook que activa la suscripción —
  //   sin este polling se quedaría mirando la pantalla de bloqueo hasta recargar a mano.
  useEffect(() => {
    const isProUser = currentUser && (currentUser.rol === 'PSIQUIATRA' || currentUser.rol === 'MEDICO')
    if (loadingSession || view !== 'dashboard' || !isProUser || subscriptionAccess === 'checking') return

    const intervalMs = subscriptionAccess === 'blocked' ? 15 * 1000 : 5 * 60 * 1000
    const interval = setInterval(() => {
      api.getMySubscription()
        .then((sub: any) => {
          setMySubscription(sub)
          const allowed = isSubscriptionAllowed(sub)
          setSubscriptionAccess(allowed ? 'allowed' : 'blocked')
        })
        .catch(() => {})
    }, intervalMs)

    return () => clearInterval(interval)
  }, [loadingSession, view, currentUser, subscriptionAccess])

  // Sin suscripción no se carga el panel, pero las notificaciones se pueden ver igual.
  const eligiendoPlan = !loadingSession && view === 'dashboard' && esProfesional && subscriptionAccess === 'blocked'
  useEffect(() => {
    if (!eligiendoPlan) return
    const cargar = () => {
      api.getNotificaciones()
        .then((res) => setNotifications(res || []))
        .catch((err) => console.error("Error al cargar las notificaciones:", err))
    }
    cargar()
    const reloj = setInterval(cargar, 60 * 1000)
    return () => clearInterval(reloj)
  }, [eligiendoPlan])

  // Un guardado del perfil por vez, en el orden en que se pidieron.
  const guardarEnPerfil = (guardar: (perfil: Record<string, unknown> | null) => Promise<Record<string, unknown>>) => {
    const turno = colaPerfilRef.current.then(async () => {
      const updated = await guardar(medicoInfoRef.current)
      medicoInfoRef.current = updated
      setMedicoInfo(updated)
    })
    colaPerfilRef.current = turno.catch(() => { /* el error lo muestra quien guardó */ })
    return turno
  }

  const refreshDashboardAppointments = () => {
    const periodo = statsPeriodRef.current
    Promise.all([
      api.getTurnosHoy(),
      api.getTurnos(),
      api.getStats(periodo)
    ]).then(([turnos, allTurnos, statsData]) => {
      setTodayAppointments(turnos || [])
      setAllAppointments(allTurnos || [])
      if (statsPeriodRef.current === periodo) setStats(statsData)
    }).catch(err => console.error("Error refreshing appointments:", err));
  }

  const refrescarEventosExternos = () => {
    api.getEventosExternosGoogleCalendar()
      .then((eventos) => setExternalEvents((eventos as ExternalEvent[]) || []))
      .catch((err) => console.error("Error al actualizar los eventos de Google Calendar:", err))
  }

  // Solo se cambia el perfil cuando ya está verificado, y en la cola de guardados: no puede pisar lo que se está editando.
  const refrescarVerificacion = () => {
    guardarEnPerfil(async (actual) => {
      const perfil = await api.getPerfil()
      return perfil?.verificadoAdmin || !actual ? perfil : actual
    }).catch((err) => console.error("Error al consultar la verificación de la cuenta:", err))
  }

  // Lo que cambia fuera de esta pantalla se actualiza solo: al volver a la pestaña y cada minuto.
  const panelEnVivo = panelHabilitado && !loadingDashboard && !pestanaBloqueada && !estaEnDemo()
  const enVerificacion = !!medicoInfo && !medicoInfo.verificadoAdmin
  useEffect(() => {
    if (!panelEnVivo) return
    let ultimo = 0
    const refrescar = () => {
      // Volver a la pestaña dispara focus y visibilitychange juntos: con uno alcanza.
      if (document.visibilityState === 'hidden' || Date.now() - ultimo < 2000) return
      ultimo = Date.now()
      refrescarEventosExternos()
      refreshDashboardAppointments()
      if (enVerificacion) refrescarVerificacion()
    }
    const reloj = setInterval(refrescar, 60 * 1000)
    window.addEventListener('focus', refrescar)
    document.addEventListener('visibilitychange', refrescar)
    return () => {
      clearInterval(reloj)
      window.removeEventListener('focus', refrescar)
      document.removeEventListener('visibilitychange', refrescar)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelEnVivo, enVerificacion])

  // WebSocket Live Notifications Handler
  useEffect(() => {
    if (loadingSession) return

    // El canal lleva el id del perfil: se conecta recién cuando el panel lo cargó.
    // En la demo no hay avisos en vivo: nada se conecta al servidor.
    if (!pestanaBloqueada && !estaEnDemo() && currentUser && currentUser.rol === 'PSIQUIATRA' && view === 'dashboard' && subscriptionAccess === 'allowed' && medicoInfo?.id) {
      const idPerfil = medicoInfo.id
      const clients: Client[] = [];
          // Mismo canal en los dos endpoints: ver ENDPOINTS_AVISOS_EN_VIVO.
          for (const endpoint of ENDPOINTS_AVISOS_EN_VIVO) {
          const socketUrl = `${getBackendOrigin()}${endpoint}`;
          const client: Client = new Client({
            // Un SockJS nuevo en cada intento: con el mismo objeto, la reconexión (reconnectDelay) reusaba
            // un socket cerrado y nunca volvía a conectar (por ejemplo, al reiniciarse el servicio de chat).
            webSocketFactory: () => new SockJS(socketUrl, null, { withCredentials: true } as any),
            reconnectDelay: 5000,
            onConnect: () => {
              console.log("WebSocket de Notificaciones conectado para ID:", idPerfil)
              client?.subscribe(`/topic/notificaciones/${idPerfil}`, (stompMsg) => {
                try {
                  const data = JSON.parse(stompMsg.body)
                  console.log("WebSocket notification received:", data)
                  
                  // Refresh notification list from API to get full history
                  api.getNotificaciones().then((res) => {
                    setNotifications(res || [])
                  })

                  if (data.tipo === 'NUEVO_MENSAJE') {
                    setHasUnreadChats(true)
                  }

                  if (data.tipo === 'CUENTA_VERIFICADA') {
                    refrescarVerificacion()
                  }

                  if (data.tipo?.startsWith('TURNO_') || data.tipo === 'DOCUMENTO_PENDIENTE') {
                    refreshDashboardAppointments()
                    refrescarEventosExternos()
                  }

                  // TURNO_CANCELADO_PROPIO (lo canceló el profesional) actualiza la agenda, sin cartel.
                  if (data.tipo === 'TURNO_RESERVADO' || data.tipo === 'TURNO_CANCELADO') {
                    // Parse patient name from message
                    let name = "Paciente"
                    let msg = data.mensaje || ""
                    const reservaMatch = msg.match(/El paciente (.*?) (?:ha|reservó)/)
                    const cancelacionMatch = msg.match(/con el paciente (.*?) ha sido cancelado/)
                    if (reservaMatch) {
                      name = reservaMatch[1]
                    } else if (cancelacionMatch) {
                      name = cancelacionMatch[1]
                    }
                    const cuando = msg.match(/(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4}) a las (\d{1,2}:\d{2})/)
                    setNewPatientAlert({
                      nombre: name,
                      fecha: cuando ? formatDateDDMMYYYY(cuando[1]) : '',
                      hora: cuando ? cuando[2] : '',
                      tipo: data.tipo === 'TURNO_CANCELADO' ? 'CANCELADO' : 'RESERVADO'
                    })
                  }
                } catch (e) {
                  console.error("Error parsing WebSocket notification:", e)
                }
              })
            }
          })
          client.activate()
          clients.push(client)
          }

      return () => {
        clients.forEach((c) => c.deactivate())
      }
    }
    // Keyed on the stable id/rol pair, not the whole `currentUser` object — a new object
    // reference on an unrelated re-render would tear the socket down and recreate it mid-handshake
    // ("WebSocket is closed before the connection is established"), same bug fixed in LandingPage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, currentUser?.rol, view, loadingSession, subscriptionAccess, pestanaBloqueada, medicoInfo?.id])

  const handleStatsPeriodChange = async (periodo: 'DIARIO' | 'SEMANAL' | 'MENSUAL') => {
    setStatsPeriod(periodo)
    statsPeriodRef.current = periodo
    try {
      const updated = await api.getStats(periodo)
      if (statsPeriodRef.current === periodo) setStats(updated)
    } catch (err) {
      console.error("Error al obtener las métricas del período seleccionado:", err)
    }
  }

  const handleSaveAvailability = async (modalidad: 'PRESENCIAL' | 'ONLINE', data: any[]) => {
    const updated = await api.actualizarDisponibilidad(modalidad, data)
    if (modalidad === 'PRESENCIAL') setAvailabilityPresencial(updated || data)
    else setAvailabilityOnline(updated || data)
  }

  // Bugfix: AgendaView used to call api.actualizarConfigAgenda directly, so the backend saved
  // duracionTurnoMinutos/intervaloEntreTurnosMinutos correctly but medicoInfo here in App state
  // never picked up the new values. AgendaView reads its initial duración/intervalo from the
  // medicoInfo prop, so navigating away from Agenda and back (which remounts it) showed the old
  // values again — and worse, re-imported the saved availability slots against the stale
  // duración, silently dropping slots that no longer "fit" the mismatched grid. Routing the save
  // through here and updating medicoInfo keeps the two in sync.
  const handleSaveAgendaConfig = async (config: { duracionTurnoMinutos: number; intervaloEntreTurnosMinutos: number }) => {
    await guardarEnPerfil(() => api.actualizarConfigAgenda(config))
  }

  // Recibe solo lo que cambió: el PUT reemplaza el perfil entero, así que se completa con el último que
  // devolvió el servidor y no con el que tenía la pantalla (Configuración y Honorarios se pisaban).
  const handleSaveSettings = (cambios: Record<string, unknown>) =>
    guardarEnPerfil((perfil) => api.actualizarPerfil({ ...perfil, ...cambios }))

  const handleSendPrescription = async (data: any) => {
    await api.enviarReceta(data)
  }

  const handleConnect = async () => {
    // In local/dev environments (no real Mercado Pago credentials configured on the
    // backend) we simulate the link instead of redirecting to the real OAuth flow,
    // which would otherwise always fail with an empty client_id.
    if (!mpEnabled) {
      try {
        await api.simularConexionMercadoPago()
        setMpConnected(true)
        showAlert('Conexión simulada (modo desarrollo): tu cuenta de Mercado Pago quedó vinculada para pruebas locales.', 'success')
      } catch (err) {
        console.error("Error al simular la conexión de Mercado Pago:", err)
        showAlert('No se pudo simular la conexión con Mercado Pago.', 'error')
      }
      return
    }

    try {
      const { url } = await api.getMercadoPagoConnectUrl()
      window.location.href = url
    } catch (err) {
      console.error("Error al obtener la URL de conexión de Mercado Pago:", err)
      showAlert('No se pudo iniciar la conexión con Mercado Pago. Intentá de nuevo.', 'error')
    }
  }

  const handleDisconnectMercadoPago = async () => {
    try {
      await api.desconectarMercadoPago()
      setMpConnected(false)
      showAlert('Desvinculaste tu cuenta de Mercado Pago.', 'success')
    } catch (err) {
      console.error("Error al desvincular Mercado Pago:", err)
      showAlert('No se pudo desvincular la cuenta. Intentá de nuevo.', 'error')
    }
  }

  // Handle the ?mp=success / ?mp=error redirect coming back from the Mercado Pago OAuth callback
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const mpResult = params.get('mp')
    if (!mpResult) return

    if (mpResult === 'success') {
      showAlert('¡Tu cuenta de Mercado Pago quedó vinculada! Ya podés recibir pagos.', 'success')
      setMpConnected(true)
    } else if (mpResult === 'error') {
      showAlert('No se pudo vincular tu cuenta de Mercado Pago. Intentá de nuevo.', 'error')
    }

    params.delete('mp')
    params.delete('reason')
    const newSearch = params.toString()
    window.history.replaceState({}, '', window.location.pathname + (newSearch ? `?${newSearch}` : ''))
  }, [])

  const handleConnectGoogle = async () => {
    if (googleSimulated) {
      try {
        await api.simularConexionGoogleCalendar()
        setGoogleConnected(true)
        showAlert('Conexión simulada (entorno local): tu Google Calendar quedó vinculado para pruebas.', 'success')
      } catch (err) {
        console.error("Error al simular la conexión de Google Calendar:", err)
        showAlert('No se pudo simular la conexión con Google Calendar.', 'error')
      }
      return
    }

    try {
      const { url } = await api.getGoogleCalendarConnectUrl()
      window.location.href = url
    } catch (err) {
      console.error("Error al obtener la URL de conexión de Google Calendar:", err)
      showAlert('No se pudo iniciar la conexión con Google Calendar. Intentá de nuevo.', 'error')
    }
  }

  const handleDisconnectGoogle = async () => {
    try {
      await api.desconectarGoogleCalendar()
      setGoogleConnected(false)
      showAlert('Desvinculaste tu Google Calendar.', 'success')
    } catch (err) {
      console.error("Error al desvincular Google Calendar:", err)
      showAlert('No se pudo desvincular la cuenta. Intentá de nuevo.', 'error')
    }
  }

  // Handle the ?googleCalendar=success / ?googleCalendar=error redirect coming back from the Google OAuth callback
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const googleResult = params.get('googleCalendar')
    if (!googleResult) return

    if (googleResult === 'success') {
      showAlert('¡Tu Google Calendar quedó vinculado!', 'success')
      setGoogleConnected(true)
      // The backend seeds the eventos externos cache during the OAuth callback, so pull it
      // now instead of waiting for the next dashboard mount/reload.
      api.getEventosExternosGoogleCalendar()
        .then((eventos) => setExternalEvents((eventos as ExternalEvent[]) || []))
        .catch((err) => console.error("Error al obtener eventos de Google Calendar tras vincular:", err))
    } else if (googleResult === 'error') {
      showAlert('No se pudo vincular tu Google Calendar. Intentá de nuevo.', 'error')
    }

    params.delete('googleCalendar')
    params.delete('reason')
    const newSearch = params.toString()
    window.history.replaceState({}, '', window.location.pathname + (newSearch ? `?${newSearch}` : ''))
  }, [])

  const handleBook = (pro: CheckoutTarget) => {
    const slug = getDoctorSlug(pro.name) || String(pro.id);
    navigate(`/reserva/${slug}`, { state: pro });
  }

  const handleLogout = async () => {
    try {
      await api.logout()
    } catch (err) {
      console.error("Error al cerrar sesión:", err)
    }
    setCurrentUser(null)
    setMedicoInfo(null)
    localStorage.removeItem('tranqui_user')
    navigate('/')
  }

  const handleMarkNotificationsRead = () => {
    api.marcarNotificacionesLeidas()
      .then(() => {
        setNotifications(notifications.map(n => ({ ...n, leido: true })))
      })
      .catch((err) => console.error("Error al marcar notificaciones como leídas:", err))
  }

  const handleCancelAppointment = (turnoId: number) => {
    // When the médico is the one cancelling, ReembolsoService always refunds in full regardless
    // of the 48hs window (that policy only withholds the automatic refund when the PATIENT cancels
    // last-minute — it doesn't make sense to penalize the patient for the médico's own decision).
    const appt = allAppointments.find(a => a.id === turnoId)
    const refundNote = appt?.status === 'confirmed'
      ? 'Este turno ya fue pagado: al cancelarlo se reembolsa automáticamente en Mercado Pago.'
      : ''
    setCancelConfirm({ turnoId, refundNote })
  }

  const confirmCancelAppointment = () => {
    if (!cancelConfirm) return
    const { turnoId } = cancelConfirm
    setCancelConfirm(null)
    api.cancelarTurno(turnoId)
      .then(() => {
        showAlert("Turno cancelado con éxito.", "success");
        refreshDashboardAppointments();
      })
      .catch(err => {
        console.error(err);
        showAlert("Error al cancelar el turno.", "error");
      });
  }

  const handleUpdateAttendance = (turnoId: number, asistencia: string) => {
    return api.actualizarAsistencia(turnoId, asistencia)
      .then(() => {
        refreshDashboardAppointments();
      })
      .catch(err => {
        console.error(err);
        showAlert(err instanceof Error && err.message ? err.message : "Error al actualizar la asistencia.", "error");
        throw err; // la ficha vuelve a lo anterior
      });
  }

  const handleMarcarDocumentoEnviado = (turnoId: string, archivo: { data: string; nombre: string }) => {
    api.marcarDocumentoEnviado(turnoId, archivo)
      .then(() => {
        refreshDashboardAppointments();
      })
      .catch(err => {
        console.error(err);
        showAlert("Error al marcar el documento como enviado.", "error");
      });
  }

  const handleRescheduleAppointment = (turnoId: number, fecha: string, hora: string) => {
    api.reprogramarTurno(turnoId, fecha, hora)
      .then(() => {
        showAlert("Turno reprogramado con éxito.", "success");
        refreshDashboardAppointments();
      })
      .catch(err => {
        console.error(err);
        showAlert(err instanceof Error && err.message ? err.message : "Error al reprogramar el turno.", "error");
      });
  }

  const pageTitle: Record<NavSection, string> = {
    dashboard: 'Inicio',
    agenda: 'Mi agenda',
    patients: 'Pacientes',
    'clinical-history': 'Historia Clínica',
    prescriptions: 'Recetas',
    visitors: 'Visitadores médicos',
    payments: 'Cobros y liquidaciones',
    honorarios: 'Honorarios y servicios',
    settings: 'Configuración',
  }

  const renderContent = () => {
    if (loadingDashboard) {
      return (
        <div className="panel-cargando" role="status">
          <div className="checkout-spinner" />
          <p>Cargando panel de control...</p>
        </div>
      )
    }

    switch (activeNav) {
      case 'dashboard': {
        // Configuración inicial obligatoria: hasta que no esté todo lo necesario para recibir turnos,
        // Inicio es la configuración (docs/specs/2026-12-22-configuracion-inicial-obligatoria.md).
        const configuracion = requisitosConfiguracionInicial(medicoInfo, {
          disponibilidad: { ONLINE: availabilityOnline, PRESENCIAL: availabilityPresencial },
          mpConectado: mpConnected,
          mpHabilitado: mpEnabled,
        })
        if (medicoInfo && !configuracion.completa) {
          return (
            <ConfiguracionInicial
              medicoInfo={medicoInfo}
              disponibilidad={{ ONLINE: availabilityOnline, PRESENCIAL: availabilityPresencial }}
              mpConectado={mpConnected}
              mpHabilitado={mpEnabled}
              onGuardarPerfil={handleSaveSettings}
              onGuardarDisponibilidad={handleSaveAvailability}
              onConectarMp={handleConnect}
            />
          )
        }
        return (
          <>
          {medicoInfo && !medicoInfo.verificadoAdmin && <TarjetaEnVerificacion />}
          <DashboardHome
            mpConnected={mpConnected}
            mpEnabled={mpEnabled}
            onConnect={handleConnect}
            onDisconnect={handleDisconnectMercadoPago}
            googleConnected={googleConnected}
            onConnectGoogle={handleConnectGoogle}
            onDisconnectGoogle={handleDisconnectGoogle}
            appointments={todayAppointments}
            allAppointments={allAppointments}
            externalEvents={externalEvents}
            availability={[...availabilityPresencial, ...availabilityOnline]}
            stats={stats}
            statsPeriod={statsPeriod}
            onStatsPeriodChange={handleStatsPeriodChange}
            onCancelAppointment={handleCancelAppointment}
            onUpdateAttendance={handleUpdateAttendance}
            onRescheduleAppointment={handleRescheduleAppointment}
            onMarcarDocumentoEnviado={handleMarcarDocumentoEnviado}
            medicoInfo={medicoInfo}
            onNavigate={(section, state) => navigate('/panel/' + section, { state })}
          />
          </>
        )
      }
      case 'agenda':
        return (
          <AgendaView
            medicoInfo={medicoInfo}
            initialAvailabilityPresencial={availabilityPresencial}
            initialAvailabilityOnline={availabilityOnline}
            onSave={handleSaveAvailability}
            onSaveConfig={handleSaveAgendaConfig}
          />
        )
      case 'patients':
        return <PatientsView onUnreadChatsChange={refreshUnreadChatsStatus} />
      case 'clinical-history':
        return <ClinicalHistoryView />
      case 'prescriptions':
        // Un psicólogo no debe poder llegar acá ni por URL directa — el nav item ya está oculto,
        // pero esto cierra el gate también del lado del render (misma condición que Sidebar).
        if (!canUseRecetas) {
          return (
            <div className="card">
              <div className="card__header"><h2 className="card__title">Recetas Electrónicas</h2></div>
              <p className="card__texto">
                Tu plan actual no incluye recetas electrónicas. Esta función es parte del plan Clínico, para psiquiatras y médicos.
              </p>
            </div>
          )
        }
        // Todavía no se habilita el flujo real de emisión (integración oficial con QBI2 en curso)
        // — se muestra solo el cartel de aviso, sin exponer el formulario funcional, para que
        // nadie pueda emitir una receta de prueba. Mismo tratamiento que Historia Clínica.
        return (
          <div className="card">
            <div className="card__header"><h2 className="card__title">Recetas Electrónicas</h2></div>
            <div className="aviso-panel aviso-panel--ambar">
              <span className="pildora pildora--ambar">
                Próximamente
              </span>
              <span className="aviso-panel__texto">
                Estamos terminando la integración oficial con QBI2/Innovamed para la emisión de recetas electrónicas con validez legal.
              </span>
            </div>
          </div>
        )
      case 'visitors': 
        return <VisitorsView />
      case 'payments': return (
        <div className="card">
          <div className="card__header"><h2 className="card__title">Cobros y liquidaciones</h2></div>
          <p className="card__texto">Próximamente — historial de pagos recibidos (Tranqui es 100% libre de comisiones).</p>
        </div>
      )
      case 'honorarios':
        return (
          <FeesServicesView
            medicoInfo={medicoInfo}
            onSave={handleSaveSettings}
            canUseRecetas={canUseRecetas}
          />
        )
      case 'settings': 
        return (
          <SettingsView
            medicoInfo={medicoInfo}
            onSave={handleSaveSettings}
            mpConnected={mpConnected}
            mpEnabled={mpEnabled}
            onConnect={handleConnect}
            onDisconnect={handleDisconnectMercadoPago}
            googleConnected={googleConnected}
            onConnectGoogle={handleConnectGoogle}
            onDisconnectGoogle={handleDisconnectGoogle}
          />
        )
    }
  }

  const isPro = currentUser && (currentUser.rol === 'PSIQUIATRA' || currentUser.rol === 'MEDICO')
  const unreadCount = notifications.filter(n => !n.leido).length

  // Aviso (no bloqueante) de vencimiento próximo — el bloqueo real ya lo maneja
  // subscriptionAccess/SubscriptionAccessFilter; esto es solo para avisar con anticipación.
  const daysUntilSubscriptionExpiry = getDaysUntilSubscriptionExpiry(mySubscription)
  const showExpiryWarning = view === 'dashboard' && subscriptionAccess === 'allowed'
    && daysUntilSubscriptionExpiry !== null && daysUntilSubscriptionExpiry <= 3 && daysUntilSubscriptionExpiry >= 0

  const landingElement = (
    <LandingPage
      currentUser={currentUser}
      onNavigateToDashboard={() => navigate('/login')}
      onCrearCuenta={() => navigate('/login?registro')}
      onBook={handleBook}
      onLogout={handleLogout}
      onGoToDashboard={() => navigate('/panel')}
    />
  )

  // Se usan en el panel y también sin suscripción, junto a los planes.
  const campanaNotificaciones = (
    <div className="notificaciones">
      <button
        className="btn btn--ghost btn--sm dashboard-header__action-btn"
        onClick={() => {
          const opening = !showNotifications
          setShowNotifications(opening)
          if (opening && unreadCount > 0) {
            handleMarkNotificationsRead()
          }
        }}
        aria-label="Notificaciones"
        aria-expanded={showNotifications}
      >
        <Icon.Bell hasUnread={unreadCount > 0} />
        <span className="dashboard-header__action-label">Notificaciones</span>
        {unreadCount > 0 && (
          <span className="contador-rojo">
            {unreadCount}
          </span>
        )}
      </button>

      {showNotifications && (
        <div className="notificaciones__panel">
          <div className="notificaciones__cabecera">
            <strong>Historial de Notificaciones</strong>
          </div>

          {notifications.length === 0 ? (
            <p className="notificaciones__vacio">
              No tenés notificaciones.
            </p>
          ) : (
            <div className="notificaciones__lista">
              {notifications.map((n) => {
                const { Icon: NotifIcon, color: notifColor } = getNotificationVisual(n.tipo)
                return (
                  <div key={n.id} className={`notificacion${n.leido ? '' : ' notificacion--nueva'}`}>
                    <div className="notificacion__titulo">
                      <span className="notificacion__icono" style={{ color: notifColor }}>
                        <NotifIcon size={14} />
                      </span>
                      {n.titulo}
                    </div>
                    <div className="notificacion__mensaje">
                      {n.mensaje}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )

  const botonSoporte = (
    <button
      onClick={() => setShowTicketsView(true)}
      className="btn btn--ghost btn--sm dashboard-header__action-btn"
      title="Ver mis tickets de soporte"
    >
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
      <span className="dashboard-header__action-label">Soporte</span>
    </button>
  )

  const ventanaSoporte = showTicketsView && (
    <Suspense fallback={null}>
      <MyTicketsView onClose={() => setShowTicketsView(false)} />
    </Suspense>
  )

  const proDashboardElement = (
    <>
    {estaEnDemo() && <Suspense fallback={null}><BandaDemo /></Suspense>}
    <div className="dashboard-layout">
      <Sidebar
        activeNav={activeNav}
        onNavChange={(section) => navigate('/panel/' + section)}
        medicoInfo={medicoInfo}
        hasUnreadChats={hasUnreadChats}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        canUseRecetas={canUseRecetas}
      />

      <header className="dashboard-header" role="banner">
        <div className="dashboard-header__inicio">
          <button
            className="btn btn--icon btn--ghost dashboard-mobile-nav-toggle"
            onClick={() => setMobileSidebarOpen(!mobileSidebarOpen)}
            aria-label="Abrir menú de navegación"
          >
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          </button>
          <h1 className="dashboard-header__title">{pageTitle[activeNav]}</h1>
        </div>

        <div className="dashboard-header__actions">
          
          {/* Interactive Notifications Bell */}
          {campanaNotificaciones}

          <button
            onClick={() => setShowHelpModal(true)}
            className="btn btn--ghost btn--sm dashboard-header__action-btn"
            title="Ayuda y preguntas frecuentes, con videos explicativos"
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
            Ayuda
          </button>

          {botonSoporte}

          <div className="dashboard-header__divider" />

          <div className="dashboard-header__profile">
            {medicoInfo?.fotoUrl ? (
              <img
                src={medicoInfo.fotoUrl}
                alt={medicoInfo.name}
                className="sidebar__avatar dashboard-header__avatar dashboard-header__avatar--foto"
                aria-label="Ir a Configuración"
                role="button"
                tabIndex={0}
                onClick={() => navigate('/panel/settings')}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate('/panel/settings'); } }}
              />
            ) : (
              <div
                aria-label="Ir a Configuración"
                role="button"
                tabIndex={0}
                className="sidebar__avatar dashboard-header__avatar"
                onClick={() => navigate('/panel/settings')}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate('/panel/settings'); } }}
              >
                {medicoInfo?.initials || 'LP'}
              </div>
            )}
            <button
              onClick={handleLogout}
              className="btn btn--outline btn--sm dashboard-header__action-btn"
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
            >
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              <span className="dashboard-header__action-label">Cerrar sesión</span>
            </button>
          </div>
        </div>
      </header>
      {ventanaSoporte}
      {showHelpModal && (
        <Suspense fallback={null}>
          <HelpFaqModal onClose={() => setShowHelpModal(false)} defaultAudience="profesional" />
        </Suspense>
      )}

      <main
        className={`dashboard-main${activeNav === 'patients' ? ' dashboard-main--pacientes' : activeNav === 'agenda' ? ' dashboard-main--agenda' : ''}`}
        role="main"
        id="main-content"
      >
        {showExpiryWarning && (
          <div className="aviso-panel aviso-panel--ambar" role="status">
            <div className="aviso-panel__icono">
              <Icon.AlertTriangle size={16} />
            </div>
            <div>
              <strong>
                {daysUntilSubscriptionExpiry === 0
                  ? 'Tu suscripción vence hoy'
                  : `Tu suscripción vence en ${daysUntilSubscriptionExpiry} día${daysUntilSubscriptionExpiry === 1 ? '' : 's'}`}
              </strong>
              {' — '}
              {new Date(mySubscription.currentPeriodEnd).toLocaleDateString('es-AR')}. Renovala para no perder el acceso al panel.
            </div>
          </div>
        )}
        {renderContent()}
      </main>

      {newPatientAlert && (
        <div className="dialogo-fondo">
          <div className="dialogo" role="alertdialog" aria-modal="true">
            <div className={`dialogo__icono ${newPatientAlert.tipo === 'CANCELADO' ? 'dialogo__icono--peligro' : 'dialogo__icono--exito'}`}>
              {newPatientAlert.tipo === 'CANCELADO' ? (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" width="24" height="24" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" /><path d="M15 9l-6 6M9 9l6 6" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" width="24" height="24" aria-hidden="true">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" />
                </svg>
              )}
            </div>
            <h3 className="dialogo__titulo">
              {newPatientAlert.tipo === 'CANCELADO' ? 'Turno Cancelado' : 'Nuevo turno reservado'}
            </h3>
            <p className="dialogo__texto">
              {newPatientAlert.tipo === 'CANCELADO'
                ? <>El paciente <strong>{newPatientAlert.nombre}</strong> canceló su turno{newPatientAlert.fecha && ` del ${newPatientAlert.fecha} a las ${newPatientAlert.hora} hs`}.</>
                : <>El paciente <strong>{newPatientAlert.nombre}</strong> reservó un turno{newPatientAlert.fecha && ` para el ${newPatientAlert.fecha} a las ${newPatientAlert.hora} hs`} y el pago fue aprobado.</>}
            </p>
            <button
              className="btn btn--primary btn--bloque dialogo__accion"
              onClick={() => setNewPatientAlert(null)}
            >
              Entendido
            </button>
          </div>
        </div>
      )}

      {cancelConfirm && (
        <div className="dialogo-fondo">
          <div className="dialogo" role="alertdialog" aria-modal="true">
            <div className="dialogo__icono dialogo__icono--peligro">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" width="24" height="24" aria-hidden="true">
                <circle cx="12" cy="12" r="9" /><path d="M15 9l-6 6M9 9l6 6" />
              </svg>
            </div>
            <h3 className="dialogo__titulo">
              ¿Cancelar este turno?
            </h3>
            <p className="dialogo__texto">
              Esta acción no se puede deshacer y se le va a avisar al paciente.
              {cancelConfirm.refundNote && <><br /><br />{cancelConfirm.refundNote}</>}
            </p>
            <div className="dialogo__acciones">
              <button
                className="btn btn--secondary"
                onClick={() => setCancelConfirm(null)}
              >
                Volver
              </button>
              <button
                className="btn btn--danger"
                onClick={confirmCancelAppointment}
              >
                Cancelar turno
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    </>
  )

  const avisosEmbudo = EMBUDO_WEB && <AvisosEmbudo usuario={currentUser} />

  return (
    <Suspense fallback={
      <div className="app-suspense">
        <div className="app-suspense-spinner" />
      </div>
    }>
      <Routes>
        <Route path="/" element={landingElement} />
        <Route
          path="/login"
          element={
            <LoginPage
              onLoginSuccess={(user) => {
                setCurrentUser(user)
                if (user.rol === 'PSIQUIATRA' || user.rol === 'MEDICO' || user.rol === 'ADMIN') {
                  navigate('/panel')
                } else {
                  navigate(location.state?.volverA ?? '/')
                }
              }}
              onBack={() => navigate(location.state?.volverA ?? '/')}
            />
          }
        />
        <Route path="/reserva/:proId" element={<CheckoutRoute currentUser={currentUser} loadingSession={loadingSession} />} />
        <Route path="/privacidad" element={<PrivacyPolicyPage currentUser={currentUser} />} />
        <Route path="/terminos" element={<TermsPage currentUser={currentUser} />} />
        {DEMO_ACTIVA && <Route path="/demo" element={<EntrarDemo />} />}
        {DEMO_ACTIVA && <Route path="/demo/nueva" element={<EntrarDemo escenario="nueva" />} />}
        <Route
          path="/mi-cuenta"
          element={
            loadingSession ? null : currentUser?.rol === 'PACIENTE' ? (
              <MiCuentaView onLogout={handleLogout} onUserUpdated={setCurrentUser} />
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route
          path="/panel/*"
          element={
            currentUser?.rol === 'ADMIN' ? (
              <AdminDashboard currentUser={currentUser} onLogout={handleLogout} />
            ) : !isPro ? (
              <Navigate to="/" replace />
            ) : subscriptionAccess === 'checking' ? (
              null
            ) : subscriptionAccess === 'blocked' ? (
              <Suspense fallback={null}>
                <div className="elegir-plan__acciones">
                  {botonSoporte}
                  {campanaNotificaciones}
                </div>
                {ventanaSoporte}
                <ChoosePlanView variant="blocked" subscription={mySubscription} onLogout={handleLogout} profession={currentUser?.profession} />
              </Suspense>
            ) : (
              proDashboardElement
            )
          }
        />
        <Route path="*" element={<NotFoundView currentUser={currentUser} />} />
      </Routes>
      {!loadingSession && !currentUser?.requiereAceptarTerminos && !estaEnDemo() && location.pathname !== '/privacidad' && (
        currentUser ? <AvisoPolitica>{avisosEmbudo}</AvisoPolitica> : avisosEmbudo
      )}
      {pestanaBloqueada && <PestanaBloqueada />}
      {currentUser && currentUser.mustChangePassword ? (
        <SetNewPasswordModal
          onComplete={(updatedUser) => setCurrentUser(updatedUser)}
          onLogout={handleLogout}
        />
      ) : currentUser && currentUser.requiereAceptarTerminos ? (
        <TermsAcceptanceModal
          onComplete={(updatedUser) => setCurrentUser(updatedUser)}
          onLogout={handleLogout}
        />
      ) : (
        currentUser && currentUser.rol === 'PACIENTE' && currentUser.perfilCompleto === false && (
          <CompleteProfileModal
            user={currentUser}
            onComplete={(updatedUser) => setCurrentUser(updatedUser)}
            onLogout={handleLogout}
          />
        )
      )}
    </Suspense>
  )
}
