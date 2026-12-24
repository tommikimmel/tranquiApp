import React, { useEffect, useRef, useState, useMemo } from 'react'
import { Icon } from './Icon'
import { api } from '../api/api'
import { useAlert } from '../context/AlertContext'
import type {
  AdminOverviewStatsDto,
  SubscriptionDto,
  PlanDto,
  ManualPaymentRequest,
  SubscriptionEventDto,
} from '../types/subscription'

function IconSearch({ size = 15 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width={size} height={size} className="icono-en-linea">
      <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  )
}

// ── Traducciones para la auditoría: sin esto, el historial muestra códigos internos
// (ACTIVE, MP_PREAPPROVAL_STATUS_CHANGED, MP_WEBHOOK...) que no dicen nada a simple vista. ──
const STATUS_LABELS: Record<string, string> = {
  REGISTERED: 'Registrado (sin verificar)',
  PENDING_VERIFICATION: 'Pendiente de verificación',
  VERIFIED: 'Verificado',
  SUBSCRIPTION_PENDING: 'Pendiente de pago inicial',
  ACTIVE: 'Activa',
  PAST_DUE: 'Vencida (en gracia)',
  SUSPENDED: 'Suspendida',
  CANCELLED: 'Cancelada',
  REJECTED: 'Rechazado',
}

function statusLabel(status?: string | null): string {
  if (!status) return '—'
  return STATUS_LABELS[status] || status
}

type EventTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral'

const EVENT_TYPE_META: Record<string, { label: string; description: string; tone: EventTone }> = {
  MP_CHECKOUT_CREATED: {
    label: 'Checkout de Mercado Pago iniciado',
    description: 'El profesional inició el proceso de pago en Mercado Pago (todavía no se confirmó el cobro).',
    tone: 'info',
  },
  MP_SUBSCRIPTION_PAYMENT: {
    label: 'Cobro de Mercado Pago',
    description: 'Mercado Pago notificó un cobro recurrente de la suscripción (aprobado o rechazado).',
    tone: 'success',
  },
  MP_PREAPPROVAL_STATUS_CHANGED: {
    label: 'Cambio de estado en Mercado Pago',
    description: 'Mercado Pago autorizó, pausó o canceló la suscripción recurrente del profesional.',
    tone: 'info',
  },
  MANUAL_PAYMENT_ACTIVATED: {
    label: 'Pago manual registrado por un admin',
    description: 'Un administrador registró un cobro manual (efectivo, transferencia o cortesía) y activó la suscripción.',
    tone: 'success',
  },
  ADMIN_STATUS_CHANGE: {
    label: 'Estado modificado manualmente',
    description: 'Un administrador cambió a mano el estado de la suscripción desde el panel.',
    tone: 'warning',
  },
  SUBSCRIPTION_SUSPENDED_GRACE_EXPIRED: {
    label: 'Suspendida automáticamente',
    description: 'El sistema suspendió la suscripción porque venció la ventana de gracia sin registrarse un nuevo pago.',
    tone: 'danger',
  },
  MIGRATION_GRACE_PERIOD_GRANTED: {
    label: 'Acceso inicial de gracia otorgado',
    description: 'El sistema le dio acceso temporal a un profesional que ya estaba dado de alta antes de existir el cobro de suscripciones.',
    tone: 'info',
  },
  PROFESSIONAL_VERIFIED: {
    label: 'Profesional verificado',
    description: 'Un administrador aprobó la verificación de matrícula del profesional.',
    tone: 'success',
  },
  PROFESSIONAL_REJECTED: {
    label: 'Verificación rechazada',
    description: 'Un administrador rechazó la verificación de matrícula del profesional.',
    tone: 'danger',
  },
}

function eventMeta(eventType: string): { label: string; description: string; tone: EventTone } {
  return EVENT_TYPE_META[eventType] || { label: eventType, description: '', tone: 'neutral' }
}

function describeActor(actorType?: string, actorId?: string): string {
  const t = (actorType || '').toUpperCase()
  if (t === 'ADMIN') return actorId ? `Administrador (${actorId})` : 'Un administrador'
  if (t === 'SYSTEM') return 'Sistema automático'
  if (t === 'MP_WEBHOOK') return 'Mercado Pago (notificación automática)'
  if (t === 'PROFESSIONAL') return 'El propio profesional'
  return actorId ? `${actorType}: ${actorId}` : (actorType || 'Desconocido')
}

// Píldora y color del estado nuevo según el tono del evento.
const EVENT_TONE_CLASS: Record<EventTone, string> = {
  success: 'verde',
  warning: 'ambar',
  danger: 'rojo',
  info: 'azul',
  neutral: 'gris',
}

// Tarjeta de un evento de auditoría, compartida entre el historial global y el modal por
// suscripción para que el mismo evento se lea igual sin importar desde dónde se lo mire.
function SubscriptionEventCard({ ev, professionalLabel }: { ev: SubscriptionEventDto; professionalLabel?: string }) {
  const meta = eventMeta(ev.eventType)
  const tono = EVENT_TONE_CLASS[meta.tone]
  const hasTransition = !!(ev.previousStatus || ev.newStatus)

  return (
    <div className="evento-auditoria">
      <div className="u-d-flex u-jc-space-between u-ai-flex-start u-fwr-wrap u-gap-6px u-mb-4px">
        <div className="u-d-flex u-ai-center u-gap-8px u-fwr-wrap">
          <span className={`pildora pildora--${tono}`}>
            {meta.label}
          </span>
          {professionalLabel && (
            <span className="u-fs-12px u-c-color-text-secondary">{professionalLabel}</span>
          )}
        </div>
        <span className="u-fs-12px u-c-color-text-secondary u-ws-nowrap" title={new Date(ev.createdAt).toString()}>
          {new Date(ev.createdAt).toLocaleString('es-AR')}
        </span>
      </div>

      {meta.description && (
        <p className="u-m-0-0-6px-0 u-fs-12px u-c-color-text-secondary">{meta.description}</p>
      )}

      {hasTransition && (
        <div className="u-fs-12_5px u-mb-4px">
          Estado: <span className="u-c-color-text-secondary">{statusLabel(ev.previousStatus)}</span>
          {' '}<Icon.ArrowRight size={12} />{' '}
          <strong className={`evento-auditoria__estado evento-auditoria__estado--${tono}`}>{statusLabel(ev.newStatus)}</strong>
        </div>
      )}

      <div className="u-fs-12px u-c-color-text-secondary u-d-flex u-fwr-wrap u-gap-4px-10px">
        <span>Responsable: {describeActor(ev.actorType, ev.actorId)}</span>
      </div>

      {ev.details && (
        <div className="u-fs-12px u-c-color-text-secondary u-mt-4px u-fst-italic">
          {ev.details}
        </div>
      )}
    </div>
  )
}

interface UserLite {
  id: number
  nombre: string
  apellido?: string
  email: string
  rol: string
  profession?: string
  taxId?: string
  cuit?: string
  cuil?: number
  legalName?: string
  ivaConditionId?: number
  fiscalAddress?: string
  verificadoAdmin?: boolean
}

export default function AdminSubscriptionsView() {
  const { showAlert } = useAlert()
  // Las cuentas solo hacen falta para el cobro manual: se piden al abrir ese formulario.
  const [users, setUsers] = useState<UserLite[]>([])
  const [cargandoUsers, setCargandoUsers] = useState(false)
  const aperturaCobro = useRef(0)
  const [loading, setLoading] = useState(true)
  const [subTab, setSubTab] = useState<'overview' | 'subscriptions' | 'plans' | 'events'>('overview')

  const [overview, setOverview] = useState<AdminOverviewStatsDto | null>(null)
  const [subscriptions, setSubscriptions] = useState<SubscriptionDto[]>([])
  const [plans, setPlans] = useState<PlanDto[]>([])
  const [allEvents, setAllEvents] = useState<SubscriptionEventDto[]>([])
  const [eventTypeFilter, setEventTypeFilter] = useState<string>('TODOS')
  const [eventSearch, setEventSearch] = useState('')

  // Modal manual payment state
  const [showManualModal, setShowManualModal] = useState(false)
  const [manualProfSearch, setManualProfSearch] = useState('')
  const [selectedProf, setSelectedProf] = useState<UserLite | null>(null)
  const [selectedPlanId, setSelectedPlanId] = useState<number | ''>('')
  const [manualAmount, setManualAmount] = useState<number>(0)
  const [manualMethod, setManualMethod] = useState<'MANUAL_TRANSFER' | 'MANUAL_CASH' | 'COURTESY'>('MANUAL_TRANSFER')
  const [manualStartDate, setManualStartDate] = useState(new Date().toISOString().split('T')[0])
  const [manualEndDate, setManualEndDate] = useState(
    new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
  )
  const [manualReference, setManualReference] = useState('')
  const [manualNotes, setManualNotes] = useState('')
  const [manualIdempotencyKey, setManualIdempotencyKey] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Modal Edit Plan / Base Price state
  const [editingPlan, setEditingPlan] = useState<PlanDto | null>(null)
  const [editPlanName, setEditPlanName] = useState('')
  const [editPlanPriceArs, setEditPlanPriceArs] = useState<number>(0)
  const [editPlanPriceUsdRef, setEditPlanPriceUsdRef] = useState<number>(0)
  const [editPlanPriceArsAnual, setEditPlanPriceArsAnual] = useState<number>(0)
  const [editPlanDesc, setEditPlanDesc] = useState('')
  const [editPlanIsActive, setEditPlanIsActive] = useState(true)
  const [isSubmittingPlan, setIsSubmittingPlan] = useState(false)

  // Modal Subscription Audit Events state
  const [selectedSubForAudit, setSelectedSubForAudit] = useState<SubscriptionDto | null>(null)
  const [subEvents, setSubEvents] = useState<SubscriptionEventDto[]>([])
  const [loadingSubEvents, setLoadingSubEvents] = useState(false)

  // Modal Change Subscription Status state
  const [selectedSubForStatus, setSelectedSubForStatus] = useState<SubscriptionDto | null>(null)
  const [newSubStatus, setNewSubStatus] = useState<string>('ACTIVE')
  const [isSubmittingStatus, setIsSubmittingStatus] = useState(false)

  const fetchData = async () => {
    setLoading(true)
    try {
      const [overviewData, subsData, plansData, eventsData] = await Promise.all([
        api.getAdminSubscriptionOverview(),
        api.getAdminSubscriptionsList(),
        // Catálogo completo (activos + ocultos) — con getSubscriptionPlans() (solo activos, el
        // mismo endpoint público que usa ChoosePlanView) un plan desactivado desaparecía de acá
        // sin forma de volver a activarlo.
        api.getAdminSubscriptionPlans(),
        api.getSubscriptionEvents().catch(() => []),
      ])
      setOverview(overviewData)
      setSubscriptions(subsData)
      setPlans(plansData)
      setAllEvents(Array.isArray(eventsData) ? eventsData : [])
    } catch (err: any) {
      showAlert('Error al cargar datos de suscripciones: ' + err.message, 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchData()
  }, [])

  const openManualModal = async (professionalId?: number) => {
    const newIdemKey = 'ADM-' + Date.now() + '-' + Math.random().toString(36).substring(2, 9)
    setManualIdempotencyKey(newIdemKey)
    setSelectedProf(null)
    setManualProfSearch('')
    setSelectedPlanId(visiblePlans.length > 0 ? visiblePlans[0].id : '')
    setManualAmount(visiblePlans.length > 0 ? visiblePlans[0].priceArs : 0)
    setManualMethod('MANUAL_TRANSFER')
    setManualStartDate(new Date().toISOString().split('T')[0])
    setManualEndDate(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0])
    setManualReference('')
    setManualNotes('')
    setShowManualModal(true)

    // Si se cierra y se abre para otro profesional, la respuesta vieja no puede preseleccionar al anterior.
    const apertura = ++aperturaCobro.current
    setUsers([])
    setCargandoUsers(true)
    try {
      const lista: UserLite[] = (await api.getAdminUsers()) || []
      if (apertura !== aperturaCobro.current) return
      setUsers(lista)
      const elegido = lista.find((u) => u.id === professionalId)
      if (elegido) handleSelectProf(elegido)
    } catch {
      if (apertura === aperturaCobro.current) showAlert('No se pudo cargar la lista de profesionales', 'error')
    } finally {
      if (apertura === aperturaCobro.current) setCargandoUsers(false)
    }
  }

  const handlePlanChange = (planId: number) => {
    setSelectedPlanId(planId)
    const p = visiblePlans.find((x) => x.id === planId)
    if (p) {
      setManualAmount(p.priceArs)
    }
  }

  const handleSelectProf = (u: UserLite) => {
    setSelectedProf(u)
    setManualProfSearch(`${u.nombre} ${u.apellido || ''}`)
    // Auto-sugiere el plan según profession — el rol "PSIQUIATRA" lo comparten psicólogos y
    // psiquiatras en este sistema (no sirve para distinguirlos), así que no se lo usa acá.
    if (u.profession === 'psicologo') {
      const consultorio = visiblePlans.find((p) => p.code === 'consultorio')
      if (consultorio) {
        setSelectedPlanId(consultorio.id)
        setManualAmount(consultorio.priceArs)
      }
    } else {
      const clinico = visiblePlans.find((p) => p.code === 'clinico')
      if (clinico) {
        setSelectedPlanId(clinico.id)
        setManualAmount(clinico.priceArs)
      }
    }
  }

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedProf) {
      showAlert('Seleccioná un profesional de la lista', 'warning')
      return
    }
    if (!selectedPlanId) {
      showAlert('Seleccioná un plan', 'warning')
      return
    }
    if (!manualAmount || manualAmount <= 0) {
      showAlert('El monto debe ser mayor a 0', 'warning')
      return
    }

    setIsSubmitting(true)
    try {
      const payload: ManualPaymentRequest = {
        professionalId: selectedProf.id,
        planId: Number(selectedPlanId),
        amountArs: manualAmount,
        method: manualMethod,
        periodStart: manualStartDate + 'T00:00:00',
        periodEnd: manualEndDate + 'T23:59:59',
        receiptReference: manualReference,
        notes: manualNotes,
        // Facturación electrónica ARCA todavía no habilitada: no se emite comprobante.
        emitInvoice: false,
        idempotencyKey: manualIdempotencyKey,
      }

      await api.registerAdminManualPayment(payload)
      showAlert('Pago manual registrado y suscripción activada correctamente.', 'success')
      setShowManualModal(false)
      fetchData()
    } catch (err: any) {
      showAlert('Error al registrar pago manual: ' + err.message, 'error')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleRunReconciliation = async () => {
    try {
      await api.ejecutarReconciliacionAdmin()
      showAlert('Reconciliación y chequeo de topes ejecutados con éxito.', 'success')
      fetchData()
    } catch (err: any) {
      showAlert('Error en reconciliación: ' + err.message, 'error')
    }
  }

  // Open Edit Plan Modal
  const openEditPlanModal = (plan: PlanDto) => {
    setEditingPlan(plan)
    setEditPlanName(plan.name)
    setEditPlanPriceArs(plan.priceArs)
    setEditPlanPriceUsdRef(plan.priceUsdRef || 0)
    setEditPlanPriceArsAnual(plan.priceArsAnual || plan.priceArs * 10)
    setEditPlanDesc(plan.description || '')
    setEditPlanIsActive(plan.isActive !== false)
  }

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingPlan) return
    setIsSubmittingPlan(true)
    try {
      await api.updateSubscriptionPlan(editingPlan.id, {
        name: editPlanName,
        priceArs: editPlanPriceArs,
        priceUsdRef: editPlanPriceUsdRef,
        priceArsAnual: editPlanPriceArsAnual,
        description: editPlanDesc,
        isActive: editPlanIsActive,
      })
      showAlert(`Plan "${editPlanName}" actualizado exitosamente. Nuevo precio base: ${formatCurrency(editPlanPriceArs)} ARS`, 'success')
      setEditingPlan(null)
      fetchData()
    } catch (err: any) {
      showAlert('Error al actualizar plan: ' + err.message, 'error')
    } finally {
      setIsSubmittingPlan(false)
    }
  }

  // Open Subscription Audit Events Modal
  const openSubAuditModal = async (sub: SubscriptionDto) => {
    setSelectedSubForAudit(sub)
    setLoadingSubEvents(true)
    try {
      const events = await api.getSubscriptionEvents(sub.id)
      setSubEvents(Array.isArray(events) ? events : [])
    } catch (err: any) {
      showAlert('Error al cargar historial de auditoría: ' + err.message, 'error')
    } finally {
      setLoadingSubEvents(false)
    }
  }

  // Handle Subscription Status Change
  const handleChangeStatus = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedSubForStatus) return
    setIsSubmittingStatus(true)
    try {
      await api.updateSubscriptionStatus(selectedSubForStatus.id, newSubStatus)
      showAlert(`Estado de suscripción modificado a ${newSubStatus} exitosamente.`, 'success')
      setSelectedSubForStatus(null)
      fetchData()
    } catch (err: any) {
      showAlert('Error al cambiar estado: ' + err.message, 'error')
    } finally {
      setIsSubmittingStatus(false)
    }
  }

  // El alta manual solo debe ofrecer planes que un profesional puede contratar hoy — no el plan
  // "equipo" oculto (ver PlanService: no se ofrece por ahora), que sigue en `plans` para que la
  // pestaña "Planes y Precios Base" pueda mostrarlo y reactivarlo.
  const visiblePlans = useMemo(() => plans.filter((p) => p.isActive !== false), [plans])

  const eligibleProfessionals = useMemo(() => {
    const search = manualProfSearch.toLowerCase().trim()
    return users
      // Antes también dejaba pasar cualquier usuario con `profession` o `verificadoAdmin` en
      // true — ambos campos pueden estar presentes en pacientes también, así que colaban
      // pacientes en el buscador de "Profesional de la Salud". El rol es la única señal
      // confiable de que un usuario es profesional (mismo criterio que el resto del admin).
      .filter((u) => u.rol === 'PSIQUIATRA')
      .filter((u) => {
        if (!search) return true
        const full = `${u.nombre} ${u.apellido || ''} ${u.email} ${u.cuit || ''} ${u.taxId || ''}`.toLowerCase()
        return full.includes(search)
      })
  }, [users, manualProfSearch])

  // Para mostrar "Dr. Juan Pérez" en vez de "Suscripción #45" en el historial global.
  const subscriptionsById = useMemo(() => {
    const map = new Map<number, SubscriptionDto>()
    subscriptions.forEach((s) => map.set(s.id, s))
    return map
  }, [subscriptions])

  const eventTypesPresent = useMemo(() => {
    const types = new Set<string>()
    allEvents.forEach((ev) => types.add(ev.eventType))
    return Array.from(types)
  }, [allEvents])

  const filteredEvents = useMemo(() => {
    const term = eventSearch.toLowerCase().trim()
    return allEvents.filter((ev) => {
      if (eventTypeFilter !== 'TODOS' && ev.eventType !== eventTypeFilter) return false
      if (!term) return true
      const sub = subscriptionsById.get(ev.subscriptionId)
      const haystack = `${sub?.professionalName || ''} ${sub?.professionalEmail || ''} #${ev.subscriptionId} ${ev.details || ''}`.toLowerCase()
      return haystack.includes(term)
    })
  }, [allEvents, eventTypeFilter, eventSearch, subscriptionsById])

  const formatCurrency = (val?: number) => {
    if (val === undefined || val === null) return '$ 0'
    return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(val)
  }

  return (
    <div className="u-d-flex u-fd-column u-gap-space-6">
      {/* ── Top Bar: Header & Actions ── */}
      <div className="u-d-flex u-jc-space-between u-ai-flex-start u-fwr-wrap u-gap-space-4">
        <div>
          <h2 className="u-m-0 u-fs-text-xl u-fw-bold u-c-color-text-primary">
            Suscripciones
          </h2>
          <p className="u-m-4px-0-0-0 u-fs-text-sm u-c-color-text-secondary">
            Administración completa de planes, precios base de cupo, altas manuales, auditoría de eventos y comprobantes ARCA.
          </p>
        </div>

        <div className="u-d-flex u-gap-space-3 u-fwr-wrap">
          <button onClick={handleRunReconciliation} className="btn btn--secondary btn--sm u-d-inline-flex u-ai-center u-gap-5px" title="Ejecutar cron diario de control de vencimientos y topes">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>
            </svg>
            Reconciliación
          </button>
          <button onClick={() => setSubTab('plans')} className="btn btn--secondary btn--sm u-fw-600 u-d-inline-flex u-ai-center u-gap-5px">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
            </svg>
            Precios Base de Planes
          </button>
          <button onClick={() => openManualModal()} className="btn btn--primary btn--sm u-fw-bold u-d-inline-flex u-ai-center u-gap-5px">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
            Registrar Cobro / Alta Manual
          </button>
        </div>
      </div>

      {/* ── Monotributo Tracker Banner & Alert (§3) ── */}
      {overview && (
        <div
          className={`card monotributo${overview.alertaMonotributo80 ? ' monotributo--alerta' : ''}`}
        >
          <div className="u-d-flex u-jc-space-between u-ai-center u-fwr-wrap u-gap-space-2">
            <div className="u-d-flex u-ai-center u-gap-8px">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="monotributo__icono">
                <line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>
              </svg>
              <strong className="monotributo__titulo">
                Control de Facturación Rodante Monotributo (Últimos 12 Meses)
              </strong>
              {overview.alertaMonotributo80 && (
                <span className="badge badge--error u-fs-12px u-fw-bold u-d-inline-flex u-ai-center u-gap-4px">
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
                  </svg>
                  ALERTA: Superó el 80% del tope de Categoría A
                </span>
              )}
            </div>
            <span className="u-fs-13px u-c-color-text-secondary">
              Acumulado: <strong>{formatCurrency(overview.totalFacturado12Meses)}</strong> / Tope Cat A:{' '}
              <strong>{formatCurrency(overview.topeCategoriaA)}</strong> ({overview.porcentajeUsoCategoriaA?.toFixed(1)}%)
            </span>
          </div>

          {/* Progress Bar */}
          <div className="monotributo__pista">
            <div
              className="monotributo__barra"
              style={{ width: `${Math.min(overview.porcentajeUsoCategoriaA || 0, 100)}%` }}
            />
          </div>

          <div className="u-d-flex u-jc-space-between u-fs-12px u-c-color-text-secondary">
            <span>Tope Cat A: $ 12.009.410</span>
            <span>Tope Cat B: $ 17.595.183</span>
            <span>Tope Cat K (Máximo de Servicios): $ 126.610.839</span>
          </div>
        </div>
      )}

      {/* ── KPI Summary Cards ── */}
      {overview && (
        <div className="u-d-grid u-gtc-repeat-auto-fit-minmax-200px-1fr u-gap-space-4">
          <div className="card u-p-space-4 u-b-1px-solid-color-border u-r-radius-md">
            <span className="u-fs-12px u-c-color-text-secondary u-d-block">Suscriptores Activos</span>
            <strong className="u-fs-24px u-c-color-primary">{overview.suscriptoresActivos ?? 0}</strong>
          </div>

          <div className="card u-p-space-4 u-b-1px-solid-color-border u-r-radius-md">
            <span className="u-fs-12px u-c-color-text-secondary u-d-block">En Período de Gracia</span>
            <strong className="u-fs-24px u-c-color-warning">{overview.suscriptoresEnGracia ?? 0}</strong>
          </div>

          <div className="card u-p-space-4 u-b-1px-solid-color-border u-r-radius-md">
            <span className="u-fs-12px u-c-color-text-secondary u-d-block">MRR (Ingreso Mensual Recurrente)</span>
            <strong className="u-fs-24px u-c-color-success">{formatCurrency(overview.mrr ?? 0)}</strong>
          </div>
        </div>
      )}

      {/* ── Sub Navigation Tabs ── */}
      <div className="segmentado admin-subtabs" role="group" aria-label="Secciones de suscripciones">
        <button
          type="button"
          onClick={() => setSubTab('overview')}
          aria-pressed={subTab === 'overview'}
          className="segmentado__opcion"
        >
          <span className="u-d-inline-flex u-ai-center u-gap-6px">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>
            </svg>
            Suscripciones Activas ({subscriptions.length})
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('plans')}
          aria-pressed={subTab === 'plans'}
          className="segmentado__opcion"
        >
          <span className="u-d-inline-flex u-ai-center u-gap-6px">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
            </svg>
            Planes y Precios Base ({plans.length})
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('events')}
          aria-pressed={subTab === 'events'}
          className="segmentado__opcion"
        >
          <span className="u-d-inline-flex u-ai-center u-gap-6px">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/>
            </svg>
            Historial y Auditoría ({allEvents.length})
          </span>
        </button>
      </div>

      {/* ── SubTab 1: Subscriptions Table ── */}
      {subTab === 'overview' && (
        <div className="card u-p-space-5 u-b-1px-solid-color-border u-r-radius-lg">
          {loading ? (
            <div className="u-ta-center u-p-space-8">
              <div className="checkout-spinner u-m-0-auto-space-3" />
              <p>Cargando suscripciones...</p>
            </div>
          ) : subscriptions.length === 0 ? (
            <div className="u-ta-center u-p-space-8 u-c-color-text-secondary">
              No hay suscripciones registradas todavía. Podés dar de alta la primera con el botón "+ Registrar Cobro / Alta Manual".
            </div>
          ) : (
            <div className="u-ovx-auto">
              <table className="u-w-100pct u-bcol-collapse u-fs-13px u-ta-left">
                <thead>
                  <tr className="u-bb-2px-solid-color-border u-c-color-text-secondary">
                    <th className="u-p-10px">Profesional</th>
                    <th className="u-p-10px">Plan</th>
                    <th className="u-p-10px">Monto ARS</th>
                    <th className="u-p-10px">Origen de Cobro</th>
                    <th className="u-p-10px">Período Cubierto</th>
                    <th className="u-p-10px">Estado</th>
                    <th className="u-p-10px u-ta-right">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {subscriptions.map((sub) => {
                    const statusBadge =
                      sub.status === 'ACTIVE'
                        ? 'badge--success'
                        : sub.status === 'PAST_DUE'
                        ? 'badge--warning'
                        : sub.status === 'SUSPENDED' || sub.status === 'CANCELLED'
                        ? 'badge--error'
                        : 'badge--info'

                    const billingSourceLabel =
                      sub.billingSource === 'MERCADOPAGO'
                        ? 'Mercado Pago'
                        : sub.billingSource === 'MANUAL_CASH'
                        ? 'Efectivo'
                        : sub.billingSource === 'MANUAL_TRANSFER'
                        ? 'Transferencia'
                        : 'Cortesía'

                    return (
                      <tr className="u-bb-1px-solid-color-border" key={sub.id}>
                        <td className="u-p-10px">
                          <strong className="u-d-block u-c-color-text-primary">{sub.professionalName}</strong>
                          <span className="u-fs-12px u-c-color-text-secondary">{sub.professionalEmail}</span>
                        </td>
                        <td className="u-p-10px">
                          <span className="u-fw-600">{sub.plan ? sub.plan.name : '—'}</span>
                          {sub.plan?.code === 'clinico' && (
                            <span className="u-d-inline-flex u-ai-center u-gap-3px u-fs-12px u-c-color-primary u-mt-2px">
                              <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
                              </svg>
                              Con Recetas QBI2
                            </span>
                          )}
                        </td>
                        <td className="u-p-10px u-fw-bold">
                          {formatCurrency(sub.amountArs)}
                          {sub.billingCycle === 'annual' && (
                            <span className="u-d-block u-fs-12px u-fw-normal u-c-color-text-secondary">ciclo anual</span>
                          )}
                        </td>
                        <td className="u-p-10px">
                          <span className="badge badge--neutral">{billingSourceLabel}</span>
                        </td>
                        <td className="u-p-10px u-fs-12px">
                          {sub.currentPeriodStart ? (
                            <>
                              Hasta: <strong>{new Date(sub.currentPeriodEnd || '').toLocaleDateString('es-AR')}</strong>
                              {sub.graceUntil && (
                                <span className="u-d-block u-fs-12px u-c-color-text-secondary">
                                  Gracia: {new Date(sub.graceUntil).toLocaleDateString('es-AR')}
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="u-c-color-text-secondary">Sin período</span>
                          )}
                        </td>
                        <td className="u-p-10px">
                          <span className={`badge ${statusBadge}`} title={sub.status}>{statusLabel(sub.status)}</span>
                        </td>
                        <td className="u-p-10px u-ta-right">
                          <div className="u-d-flex u-gap-6px u-jc-flex-end u-fwr-wrap">
                            <button
                              className="btn btn--secondary btn--sm u-d-inline-flex u-ai-center u-gap-4px"
                              onClick={() => openSubAuditModal(sub)}
                              title="Ver historial de eventos y transiciones"
                            >
                              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                              </svg>
                              Auditoría
                            </button>
                            <button
                              className="btn btn--outline btn--sm u-d-inline-flex u-ai-center u-gap-4px"
                              onClick={() => {
                                setSelectedSubForStatus(sub)
                                setNewSubStatus(sub.status)
                              }}
                              title="Cambiar estado de suscripción"
                            >
                              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
                              </svg>
                              Estado
                            </button>
                            <button
                              className="btn btn--primary btn--sm"
                              onClick={() => openManualModal(sub.professionalId)}
                            >
                              Cobro / Renovar
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── SubTab 2: Plans and Base Prices Management ── */}
      {subTab === 'plans' && (
        <div className="u-d-flex u-fd-column u-gap-space-4">
          <div className="u-d-flex u-jc-space-between u-ai-center u-fwr-wrap u-gap-space-3">
            <div>
              <h3 className="u-m-0 u-fs-text-lg u-fw-bold">Catálogo de Planes y Precios Base</h3>
              <p className="u-m-2px-0-0 u-fs-text-xs u-c-color-text-secondary">
                Modificá los precios base en ARS, precios de referencia en USD y disponibilidad para nuevos cupos y profesionales.
              </p>
            </div>
          </div>

          <div className="sub-plans-grid u-d-grid u-gtc-repeat-auto-fit-minmax-320px-1fr u-gap-space-4">
            {plans.map((p) => (
              <div
                key={p.id}
                className={`card plan-admin${p.isActive === false ? ' plan-admin--inactivo' : ''}`}
              >
                <div className="u-d-flex u-jc-space-between u-ai-flex-start">
                  <div>
                    <span className="u-fs-12px u-fw-bold u-c-color-primary u-tt-uppercase">
                      CÓDIGO: {p.code}
                    </span>
                    <h4 className="u-m-2px-0-0 u-fs-18px u-fw-bold u-c-color-text-primary">
                      {p.name}
                    </h4>
                  </div>
                  <span className={`badge ${p.isActive !== false ? 'badge--success' : 'badge--warning'}`} title={p.isActive !== false ? undefined : 'Los profesionales no lo ven ni pueden elegirlo, pero podés reactivarlo cuando quieras desde "Modificar Precio Base / Plan".'}>
                    {p.isActive !== false ? 'Visible para profesionales' : 'Oculto para profesionales'}
                  </span>
                </div>

                <div className="u-p-space-3 u-bg-neutral-50 u-r-radius-md u-b-1px-solid-color-border">
                  <div className="u-d-flex u-ai-baseline u-gap-8px">
                    <strong className="u-fs-24px u-c-color-primary">{formatCurrency(p.priceArs)}</strong>
                    <span className="u-fs-12px u-c-color-text-secondary">/ mes ARS</span>
                  </div>
                  {p.priceUsdRef && (
                    <span className="u-d-block u-fs-12px u-c-color-text-secondary u-mt-2px">
                      Ref. Internacional: <strong>${p.priceUsdRef} USD</strong>
                    </span>
                  )}
                  {p.priceArsAnual && (
                    <span className="u-d-block u-fs-12px u-c-color-text-secondary u-mt-2px">
                      Ciclo anual: <strong>{formatCurrency(p.priceArsAnual)}</strong>
                    </span>
                  )}
                </div>

                <p className="u-fs-13px u-c-color-text-secondary u-m-0 u-minh-36px u-lh-1_4">
                  {p.description}
                </p>

                <div>
                  <strong className="u-fs-12px u-d-block u-mb-6px u-c-color-text-primary">
                    Herramientas Incluidas:
                  </strong>
                  <div className="u-d-flex u-fwr-wrap u-gap-4px">
                    {p.features?.map((f) => (
                      <span key={f} className="badge badge--neutral u-fs-12px u-d-inline-flex u-ai-center u-gap-4px">
                        <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="var(--color-primary)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="20 6 9 17 4 12"/>
                        </svg>
                        {f.replace(/_/g, ' ')}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="u-mt-auto u-pt-space-3 u-bt-1px-solid-color-border">
                  <button
                    className="btn btn--primary btn--sm u-w-100pct u-fw-bold u-d-inline-flex u-ai-center u-jc-center u-gap-6px"
                    onClick={() => openEditPlanModal(p)}
                  >
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                    </svg>
                    Modificar Precio Base / Plan
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── SubTab 4: Global Event Audit Trail ── */}
      {subTab === 'events' && (
        <div className="card u-p-space-5 u-b-1px-solid-color-border u-r-radius-lg">
          <div className="u-d-flex u-jc-space-between u-ai-flex-start u-fwr-wrap u-gap-space-3 u-mb-space-4">
            <div>
              <h3 className="u-m-0 u-fs-text-lg u-fw-bold">Historial y Auditoría</h3>
              <p className="u-m-2px-0-0 u-fs-text-xs u-c-color-text-secondary u-maxw-520px">
                Cada vez que una suscripción cambia de estado —por un pago, una acción de un administrador o una
                suspensión automática— queda un registro acá que no se puede borrar ni editar. Es el "quién hizo qué y cuándo".
              </p>
            </div>
          </div>

          {allEvents.length === 0 ? (
            <p className="u-ta-center u-p-space-8 u-c-color-text-secondary">
              No hay eventos de auditoría registrados todavía.
            </p>
          ) : (
            <>
              <div className="u-d-flex u-gap-space-3 u-fwr-wrap u-mb-space-4">
                <select
                  value={eventTypeFilter}
                  onChange={(e) => setEventTypeFilter(e.target.value)}
                  className="form-select u-minw-220px"
                >
                  <option value="TODOS">Todos los tipos de evento</option>
                  {eventTypesPresent.map((t) => (
                    <option key={t} value={t}>{eventMeta(t).label}</option>
                  ))}
                </select>
                <div className="u-pos-relative u-flex-1 u-minw-220px">
                  <span className="u-pos-absolute u-left-10px u-top-50pct u-tf-translateY--50pct u-c-color-text-secondary">
                    <IconSearch />
                  </span>
                  <input
                    type="text"
                    placeholder="Buscar por profesional, email o suscripción..."
                    value={eventSearch}
                    onChange={(e) => setEventSearch(e.target.value)}
                    className="form-input u-w-100pct u-pl-34px"
                  />
                </div>
              </div>

              {filteredEvents.length === 0 ? (
                <p className="u-ta-center u-p-space-6 u-c-color-text-secondary">
                  Ningún evento coincide con el filtro aplicado.
                </p>
              ) : (
                <div className="u-d-flex u-fd-column u-gap-space-2 u-maxh-640px u-ovy-auto u-pr-4px">
                  {filteredEvents.map((ev) => {
                    const sub = subscriptionsById.get(ev.subscriptionId)
                    const professionalLabel = sub
                      ? `${sub.professionalName} (${sub.professionalEmail})`
                      : `Suscripción #${ev.subscriptionId}`
                    return <SubscriptionEventCard key={ev.id} ev={ev} professionalLabel={professionalLabel} />
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ── Modal: Editar Plan / Precios Base ── */}
      {editingPlan && (
        <div className="u-pos-fixed u-top-0 u-left-0 u-right-0 u-bottom-0 u-bg-rgba-0-0-0-0_5 u-bf-blur-4px u-d-flex u-ai-center u-jc-center u-z-9999 u-p-space-4"
          onClick={(e) => e.target === e.currentTarget && setEditingPlan(null)}
        >
          <div className="card mobile-modal-card u-maxw-520px u-w-100pct u-p-space-6 u-d-flex u-fd-column u-gap-space-4">
            <div className="u-d-flex u-jc-space-between u-ai-center u-bb-1px-solid-color-border u-pb-space-3">
              <div>
                <h3 className="u-m-0 u-fs-text-lg u-fw-bold">Modificar Precio Base / Plan</h3>
                <span className="u-fs-12px u-c-color-text-secondary">Código: {editingPlan.code}</span>
              </div>
              <button className="btn btn--ghost btn--sm mobile-modal-close" onClick={() => setEditingPlan(null)} aria-label="Cerrar"><Icon.X /></button>
            </div>

            <form className="u-d-flex u-fd-column u-gap-space-4" onSubmit={handleSavePlan}>
              <div>
                <label className="u-d-block u-fs-12px u-fw-bold u-mb-4px">
                  Nombre del Plan *
                </label>
                <input
                  type="text"
                  value={editPlanName}
                  onChange={(e) => setEditPlanName(e.target.value)}
                  className="form-input u-w-100pct"
                  required
                />
              </div>

              <div className="stack-mobile-grid u-d-grid u-gtc-1fr-1fr u-gap-space-3">
                <div>
                  <label className="u-d-block u-fs-12px u-fw-bold u-mb-4px">
                    Precio Base Mensual (ARS) *
                  </label>
                  <input
                    type="number"
                    value={editPlanPriceArs}
                    onChange={(e) => setEditPlanPriceArs(Number(e.target.value))}
                    className="form-input u-w-100pct u-fw-bold"
                    min="0"
                    step="100"
                    required
                  />
                </div>

                <div>
                  <label className="u-d-block u-fs-12px u-fw-bold u-mb-4px">
                    Precio Ref. Internacional (USD)
                  </label>
                  <input
                    type="number"
                    value={editPlanPriceUsdRef}
                    onChange={(e) => setEditPlanPriceUsdRef(Number(e.target.value))}
                    className="form-input u-w-100pct"
                    min="0"
                    step="1"
                  />
                </div>
              </div>

              <div>
                <label className="u-d-block u-fs-12px u-fw-bold u-mb-4px">
                  Precio Total del Ciclo Anual (ARS) *
                </label>
                <input
                  type="number"
                  value={editPlanPriceArsAnual}
                  onChange={(e) => setEditPlanPriceArsAnual(Number(e.target.value))}
                  className="form-input u-w-100pct u-fw-bold"
                  min="0"
                  step="100"
                  required
                />
                <span className="u-fs-12px u-c-color-text-secondary">
                  Es el monto único que se cobra al elegir el ciclo anual (Mercado Pago factura esto una sola vez, cada 12 meses).
                  Sugerido "2 meses sin cargo": {formatCurrency(editPlanPriceArs * 10)}.
                </span>
              </div>

              <div>
                <label className="u-d-block u-fs-12px u-fw-bold u-mb-4px">
                  Descripción Comercial
                </label>
                <textarea
                  value={editPlanDesc}
                  onChange={(e) => setEditPlanDesc(e.target.value)}
                  className="form-input u-w-100pct u-minh-70px u-rs-vertical"
                />
              </div>

              <div className="u-d-flex u-ai-center u-gap-8px u-p-8px-12px u-bg-neutral-50 u-r-radius-sm">
                <input className="u-w-16px u-h-16px u-cur-pointer"
                  type="checkbox"
                  id="activePlanToggle"
                  checked={editPlanIsActive}
                  onChange={(e) => setEditPlanIsActive(e.target.checked)}
                />
                <label className="u-fs-13px u-cur-pointer u-fw-600" htmlFor="activePlanToggle">
                  Plan activo en el catálogo de suscripciones públicas
                </label>
              </div>

              <div className="u-d-flex u-jc-flex-end u-gap-space-3 u-mt-space-2">
                <button type="button" onClick={() => setEditingPlan(null)} className="btn btn--secondary">
                  Cancelar
                </button>
                <button type="submit" disabled={isSubmittingPlan} className="btn btn--primary u-fw-bold">
                  {isSubmittingPlan ? 'Guardando...' : 'Guardar Nuevo Precio Base'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Modal: Historial de Auditoría de Suscripción Específica ── */}
      {selectedSubForAudit && (
        <div className="u-pos-fixed u-top-0 u-left-0 u-right-0 u-bottom-0 u-bg-rgba-0-0-0-0_5 u-bf-blur-4px u-d-flex u-ai-center u-jc-center u-z-9999 u-p-space-4"
          onClick={(e) => e.target === e.currentTarget && setSelectedSubForAudit(null)}
        >
          <div className="card mobile-modal-card u-maxw-600px u-w-100pct u-maxh-80vh u-ovy-auto u-p-space-6 u-d-flex u-fd-column u-gap-space-4">
            <div className="u-d-flex u-jc-space-between u-ai-center u-bb-1px-solid-color-border u-pb-space-3">
              <div>
                <h3 className="u-m-0 u-fs-text-lg u-fw-bold">
                  Auditoría de Suscripción #{selectedSubForAudit.id}
                </h3>
                <span className="u-fs-12px u-c-color-text-secondary">
                  {selectedSubForAudit.professionalName} ({selectedSubForAudit.professionalEmail})
                </span>
              </div>
              <button className="btn btn--ghost btn--sm mobile-modal-close" onClick={() => setSelectedSubForAudit(null)} aria-label="Cerrar"><Icon.X /></button>
            </div>

            {loadingSubEvents ? (
              <p className="u-ta-center u-p-space-6">Cargando eventos...</p>
            ) : subEvents.length === 0 ? (
              <p className="u-ta-center u-c-color-text-secondary u-p-space-6">
                No hay eventos registrados para esta suscripción.
              </p>
            ) : (
              <div className="u-d-flex u-fd-column u-gap-space-3">
                {subEvents.map((ev) => (
                  <SubscriptionEventCard key={ev.id} ev={ev} />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Modal: Cambiar Estado de Suscripción ── */}
      {selectedSubForStatus && (
        <div className="u-pos-fixed u-top-0 u-left-0 u-right-0 u-bottom-0 u-bg-rgba-0-0-0-0_5 u-bf-blur-4px u-d-flex u-ai-center u-jc-center u-z-9999 u-p-space-4"
          onClick={(e) => e.target === e.currentTarget && setSelectedSubForStatus(null)}
        >
          <div className="card mobile-modal-card u-maxw-480px u-w-100pct u-p-space-6 u-d-flex u-fd-column u-gap-space-4">
            <h3 className="u-m-0 u-fs-text-lg u-fw-bold">
              Modificar Estado de Suscripción
            </h3>
            <p className="u-m-0 u-fs-13px u-c-color-text-secondary">
              Profesional: <strong>{selectedSubForStatus.professionalName}</strong> · Estado actual: <strong>{statusLabel(selectedSubForStatus.status)}</strong>
            </p>

            <form className="u-d-flex u-fd-column u-gap-space-3" onSubmit={handleChangeStatus}>
              <div>
                <label className="u-d-block u-fs-12px u-fw-bold u-mb-4px">
                  Nuevo Estado *
                </label>
                <select
                  value={newSubStatus}
                  onChange={(e) => setNewSubStatus(e.target.value)}
                  className="form-select u-w-100pct"
                >
                  <option value="ACTIVE">ACTIVE (Activa / Habilitada)</option>
                  <option value="PAST_DUE">PAST_DUE (Vencida / En Gracia)</option>
                  <option value="SUSPENDED">SUSPENDED (Suspendida por falta de pago)</option>
                  <option value="CANCELLED">CANCELLED (Cancelada)</option>
                  <option value="PENDING_VERIFICATION">PENDING_VERIFICATION (Pendiente de Verificación)</option>
                  <option value="SUBSCRIPTION_PENDING">SUBSCRIPTION_PENDING (Pendiente de Pago Inicial)</option>
                </select>
              </div>

              <div className="u-d-flex u-jc-flex-end u-gap-space-3 u-mt-space-2">
                <button type="button" onClick={() => setSelectedSubForStatus(null)} className="btn btn--secondary">
                  Cancelar
                </button>
                <button type="submit" disabled={isSubmittingStatus} className="btn btn--primary u-fw-bold">
                  {isSubmittingStatus ? 'Guardando...' : 'Confirmar Cambio de Estado'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Modal: Registrar Cobro / Alta Manual (§8) ── */}
      {showManualModal && (
        <div className="u-pos-fixed u-top-0 u-left-0 u-right-0 u-bottom-0 u-bg-rgba-0-0-0-0_5 u-bf-blur-4px u-d-flex u-ai-center u-jc-center u-z-9999 u-p-space-4"
          onClick={(e) => e.target === e.currentTarget && setShowManualModal(false)}
        >
          <div
            className="card mobile-modal-card u-maxw-640px u-w-100pct u-maxh-90vh u-ovy-auto u-p-space-6 u-d-flex u-fd-column u-gap-space-4"
          >
            <div className="u-d-flex u-jc-space-between u-ai-center u-bb-1px-solid-color-border u-pb-space-3">
              <div>
                <h3 className="u-m-0 u-fs-text-lg u-fw-bold">Alta / Cobro de Suscripción Manual</h3>
                <span className="u-fs-12px u-c-color-text-secondary">
                  Registrá cobros en efectivo o transferencia.
                </span>
              </div>
              <button className="btn btn--ghost btn--sm mobile-modal-close" onClick={() => setShowManualModal(false)} aria-label="Cerrar"><Icon.X /></button>
            </div>

            <form className="u-d-flex u-fd-column u-gap-space-4" onSubmit={handleManualSubmit}>
              {/* 1. Selector de Profesional */}
              <div>
                <label className="u-d-block u-fs-12px u-fw-bold u-mb-4px">
                  1. Profesional de la Salud *
                </label>
                <input
                  type="text"
                  placeholder="Buscar por nombre, email o CUIT..."
                  value={manualProfSearch}
                  onChange={(e) => {
                    setManualProfSearch(e.target.value)
                    setSelectedProf(null)
                  }}
                  className="form-input u-w-100pct"
                />

                {cargandoUsers && <span className="form-helper" role="status">Cargando profesionales…</span>}
                {!selectedProf && eligibleProfessionals.length > 0 && (
                  <div className="u-maxh-160px u-ovy-auto u-b-1px-solid-color-border u-r-radius-sm u-mt-4px u-bg-neutral-0"
                  >
                    {eligibleProfessionals.slice(0, 10).map((u) => (
                      <div className="fila-elegible u-p-8px-12px u-bb-1px-solid-neutral-100 u-cur-pointer u-d-flex u-jc-space-between u-ai-center u-fs-12px"
                        key={u.id}
                        onClick={() => handleSelectProf(u)}
                      >
                        <div>
                          <strong>{u.nombre} {u.apellido}</strong> ({u.profession || u.rol})
                          <span className="u-d-block u-c-color-text-secondary u-fs-12px">{u.email}</span>
                        </div>
                        <span className="u-fs-12px u-c-color-primary u-fw-bold">
                          CUIT: {u.cuit || u.taxId || 'Sin CUIT'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {selectedProf && (
                  <div className="u-mt-6px u-p-8px-12px u-bg-green-50 u-b-1px-solid-green-200 u-r-radius-sm u-fs-12px u-d-flex u-ai-center u-gap-6px">
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="var(--color-success)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12"/>
                    </svg>
                    <span>Profesional seleccionado: <strong>{selectedProf.nombre} {selectedProf.apellido}</strong> · CUIT: {selectedProf.cuit || selectedProf.taxId || 'Sin CUIT'}</span>
                  </div>
                )}
              </div>

              {/* 2. Selector de Plan */}
              <div>
                <label className="u-d-block u-fs-12px u-fw-bold u-mb-4px">
                  2. Plan Contratado *
                </label>
                <select
                  value={selectedPlanId}
                  onChange={(e) => handlePlanChange(Number(e.target.value))}
                  className="form-select u-w-100pct"
                >
                  {visiblePlans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({formatCurrency(p.priceArs)}/mes) — {p.requiresPrescriber ? 'Psiquiatras / Médicos' : 'Psicólogos'}
                    </option>
                  ))}
                </select>
              </div>

              {/* 3. Monto y Método */}
              <div className="stack-mobile-grid u-d-grid u-gtc-1fr-1fr u-gap-space-3">
                <div>
                  <label className="u-d-block u-fs-12px u-fw-bold u-mb-4px">
                    Monto Cobrado (ARS) *
                  </label>
                  <input
                    type="number"
                    value={manualAmount}
                    onChange={(e) => setManualAmount(Number(e.target.value))}
                    className="form-input u-w-100pct u-fw-bold"
                    min="0"
                    step="100"
                  />
                </div>

                <div>
                  <label className="u-d-block u-fs-12px u-fw-bold u-mb-4px">
                    Método de Cobro *
                  </label>
                  <select
                    value={manualMethod}
                    onChange={(e) => setManualMethod(e.target.value as any)}
                    className="form-select u-w-100pct"
                  >
                    <option value="MANUAL_TRANSFER">Transferencia Bancaria</option>
                    <option value="MANUAL_CASH">Efectivo en Mano</option>
                    <option value="COURTESY">Cortesía (sin cobro)</option>
                  </select>
                </div>
              </div>

              {/* 4. Fechas del Período */}
              <div className="stack-mobile-grid u-d-grid u-gtc-1fr-1fr u-gap-space-3">
                <div>
                  <label className="u-d-block u-fs-12px u-fw-bold u-mb-4px">
                    Fecha Inicio *
                  </label>
                  <input
                    type="date"
                    value={manualStartDate}
                    onChange={(e) => setManualStartDate(e.target.value)}
                    className="form-input u-w-100pct"
                  />
                </div>

                <div>
                  <label className="u-d-block u-fs-12px u-fw-bold u-mb-4px">
                    Fecha Vencimiento *
                  </label>
                  <input
                    type="date"
                    value={manualEndDate}
                    onChange={(e) => setManualEndDate(e.target.value)}
                    className="form-input u-w-100pct"
                  />
                </div>
              </div>

              {/* 5. Referencia y Notas */}
              <div>
                <label className="u-d-block u-fs-12px u-fw-bold u-mb-4px">
                  Comprobante / Referencia de Pago
                </label>
                <input
                  type="text"
                  placeholder="Ej: Transf #9182374 o Recibo #0012"
                  value={manualReference}
                  onChange={(e) => setManualReference(e.target.value)}
                  className="form-input u-w-100pct"
                />
              </div>

              {/* Idempotency key badge */}
              <div className="u-fs-12px u-c-color-text-secondary">
                Clave de idempotencia única: <code className="u-bg-neutral-100 u-p-2px-4px">{manualIdempotencyKey}</code>
              </div>

              {/* Submit Buttons */}
              <div className="u-d-flex u-jc-flex-end u-gap-space-3 u-mt-space-2">
                <button type="button" onClick={() => setShowManualModal(false)} className="btn btn--secondary">
                  Cancelar
                </button>
                <button type="submit" disabled={isSubmitting || !selectedProf} className="btn btn--primary u-fw-bold">
                  {isSubmitting ? 'Registrando...' : 'Confirmar alta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  )
}
