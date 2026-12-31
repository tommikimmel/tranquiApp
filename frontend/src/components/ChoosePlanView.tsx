import { useState, useEffect } from 'react'
import type { CSSProperties } from 'react'
import { api } from '../api/api'
import { Icon } from './Icon'
import '../styles/checkout.css'

// Etiquetas legibles para las feature keys que devuelve el backend (PlanService.initDefaultPlansAndFeatures) —
// el DTO solo trae las keys crudas (snake_case), no un nombre para mostrar.
const FEATURE_LABELS: Record<string, string> = {
  recetas_electronicas: 'Recetas Electrónicas QBI2',
  mp_split: 'Cobro anticipado del turno',
  google_meet: 'Google Meet y Calendario',
  historia_clinica: 'Historia Clínica Digital',
  agenda_compartida: 'Agenda y turnero online',
  reportes: 'Reportes y métricas',
}

// Mental accounting (ver doc de diseño adjunto, §A): separar "lo que te trae pacientes" de "lo
// que viene de gestión" en dos cajas rotuladas cambia a qué cuenta mental se imputa el precio.
// Solo agenda_compartida es realmente adquisición (la página pública de reserva); el resto es
// operación del consultorio. recetas_electronicas se trata aparte (ver RECETAS_KEY) porque su
// estado difiere según el plan: ausente en Consultorio, "Próximamente" en Clínico.
const RECETAS_KEY = 'recetas_electronicas'
const FEATURES_PACIENTES = new Set(['agenda_compartida'])

interface PlanLite {
  id: number
  code: string
  name: string
  description: string
  priceArs: number
  priceArsAnual?: number | null
  priceUsdRef: number
  billingPeriod: string
  requiresPrescriber: boolean
  features: string[]
}

const money = (n: number) => `$ ${Math.round(n).toLocaleString('es-AR')}`
const parsePlata = (s: string) => parseInt(String(s).replace(/\D/g, ''), 10) || 0

// Pantalla de selección de plan de suscripción. Se usa en dos contextos:
// - "post-register": inmediatamente después de registrarse como profesional, antes de verificar
//   el email. Todavía no hay cobro automático (Etapa 2 — falta conectar Mercado Pago con la
//   cuenta del admin), así que el botón de pago queda deshabilitado con una aclaración.
// - "blocked": un profesional ya logueado sin suscripción activa, bloqueado por
//   SubscriptionAccessFilter en el backend. Ve el mismo catálogo, más su estado actual.
export default function ChoosePlanView({
  variant,
  onContinue,
  onLogout,
  subscription,
  profession,
}: {
  variant: 'post-register' | 'blocked'
  onContinue?: () => void
  onLogout?: () => void
  subscription?: { status?: string; currentPeriodEnd?: string | null; plan?: { name?: string; code?: string } | null } | null
  profession?: string | null
}) {
  const [todosLosPlanes, setPlans] = useState<PlanLite[]>([])
  const [loading, setLoading] = useState(true)
  const [ciclo, setCiclo] = useState<'monthly' | 'annual'>('monthly')
  const [honorarioInput, setHonorarioInput] = useState('40.000')
  const [payingPlanId, setPayingPlanId] = useState<number | null>(null)
  const [errorPago, setErrorPago] = useState<string | null>(null)
  const bloqueado = variant === 'blocked'
  // Sin período pago nunca hubo una suscripción activa: no hay nada que "reactivar".
  const reactiva = bloqueado && !!subscription?.currentPeriodEnd

  // Solo para la cuenta bloqueada: ya hay sesión, así que se puede iniciar el cobro en Mercado Pago.
  const handlePay = (planId: number) => {
    setPayingPlanId(planId)
    setErrorPago(null)
    api.iniciarCheckoutSuscripcion(planId, ciclo)
      .then((res: { checkoutUrl?: string } | null) => {
        if (res?.checkoutUrl) {
          window.location.href = res.checkoutUrl
        } else {
          setErrorPago('No se pudo iniciar el pago. Intentá de nuevo.')
          setPayingPlanId(null)
        }
      })
      .catch((err: unknown) => {
        setErrorPago((err instanceof Error && err.message) || 'No se pudo iniciar el pago con Mercado Pago.')
        setPayingPlanId(null)
      })
  }

  useEffect(() => {
    api.getSubscriptionPlans()
      .then((res: any) => setPlans(Array.isArray(res) ? res : []))
      .catch(() => setPlans([]))
      .finally(() => setLoading(false))
  }, [])

  // Recién registrado, se muestra el plan que corresponde a su profesión (psicólogo: sin recetas;
  // psiquiatra: con recetas). Si el catálogo no tiene uno que coincida, se muestran todos.
  const profesion = profession?.toLowerCase()
  const planesDeSuProfesion = variant === 'post-register' && (profesion === 'psicologo' || profesion === 'psiquiatra')
    ? todosLosPlanes.filter((p) => !!p.requiresPrescriber === (profesion === 'psiquiatra'))
    : todosLosPlanes
  const plans = planesDeSuProfesion.length > 0 ? planesDeSuProfesion : todosLosPlanes

  const hayCicloAnual = plans.some((p) => !!p.priceArsAnual)
  const honorario = parsePlata(honorarioInput)

  // Precio a cobrar en este ciclo (lo que efectivamente le cobra Mercado Pago).
  const precioCiclo = (p: PlanLite) => (ciclo === 'annual' && p.priceArsAnual ? p.priceArsAnual : p.priceArs)
  // Equivalente mensual, para comparar "peras con peras" contra el plan mensual y contra el
  // honorario que el profesional tipeó.
  const precioMensualEquiv = (p: PlanLite) => (ciclo === 'annual' && p.priceArsAnual ? p.priceArsAnual / 12 : p.priceArs)

  return (
    <div className="elegir-plan">
      <div className="elegir-plan__contenido">

        {/* ── Hero ── */}
        <div className="elegir-plan__hero">
          <div className="elegir-plan__marca">
            <img src="/tranqui-icon.png" alt="Tranqui App" width={27} height={28} />
            <span className="elegir-plan__marca-nombre">
              Tranqui App
            </span>
          </div>
          <h1 className="elegir-plan__titulo">
            {reactiva ? 'Reactivá tu cuenta' : 'Elegí tu plan profesional'}
          </h1>
          <p className="elegir-plan__bajada">
            {reactiva
              ? 'Tu suscripción está inactiva y tu perfil no aparece en el buscador. Elegí un plan para reactivarla; tu agenda, servicios y pacientes siguen como los dejaste.'
              : bloqueado
              ? 'Suscribite para activar tu panel y empezar a recibir pacientes. Elegí un plan y pagalo con Mercado Pago.'
              : 'Este es el catálogo de planes disponibles. Verificá tu email para activar tu cuenta — vas a poder pagar con Mercado Pago apenas inicies sesión por primera vez.'}
          </p>
        </div>

        {/* ── Toggle de ciclo ── */}
        {hayCicloAnual && (
          <div className="elegir-plan__ciclo">
            <div className="segmentado" role="group" aria-label="Ciclo de facturación">
              {(['monthly', 'annual'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCiclo(c)}
                  aria-pressed={ciclo === c}
                  className="segmentado__opcion"
                >
                  {c === 'monthly' ? 'Mensual' : (
                    <>Anual <span className="elegir-plan__ahorro">· 2 meses sin cargo</span></>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {loading ? (
          <p className="inicio-vacio" role="status">Cargando planes...</p>
        ) : (
          <div
            className="plan-grid elegir-plan__grilla"
            style={{ '--plan-cols': Math.min(plans.length || 1, 2) } as CSSProperties}
          >
            {plans.map((plan) => {
              const recomendado = subscription?.plan?.code === plan.code
              const precioMensual = precioMensualEquiv(plan)
              const tieneRecetas = plan.features.includes(RECETAS_KEY)
              const featuresPacientes = plan.features.filter((f) => FEATURES_PACIENTES.has(f))
              const featuresGestion = plan.features.filter((f) => f !== RECETAS_KEY && !FEATURES_PACIENTES.has(f))
              const pacientesPorMes = honorario > 0 ? Math.max(1, Math.ceil(precioMensual / honorario)) : null

              return (
                <div
                  key={plan.id}
                  className={`card plan-card${recomendado ? ' plan-card--actual' : ''}`}
                >
                  {recomendado && (
                    <span className="pildora pildora--verde plan-card__actual">
                      Tu plan
                    </span>
                  )}

                  <div>
                    <span className="pildora">
                      {plan.requiresPrescriber ? 'Psiquiatras / Médicos' : 'Psicólogos'}
                    </span>
                    <h3 className="plan-card__nombre">{plan.name}</h3>
                    <p className="plan-card__descripcion">{plan.description}</p>
                  </div>

                  <div>
                    <strong className="plan-card__precio">{money(precioCiclo(plan))}</strong>
                    <span className="plan-card__periodo">
                      {' '}{ciclo === 'annual' ? 'por año' : 'por mes'} · $ {Math.round(precioMensual / 30).toLocaleString('es-AR')} por día
                    </span>
                    {ciclo === 'annual' && (
                      <div className="plan-card__equivale">
                        Equivale a {money(precioMensual)} por mes — pagando mes a mes serían {money(plan.priceArs * 12)} al año.
                      </div>
                    )}
                  </div>

                  {pacientesPorMes !== null && (
                    <div className="plan-card__cuenta">
                      Con un honorario de {money(honorario)} por consulta, el plan se paga con{' '}
                      <strong>{pacientesPorMes} paciente{pacientesPorMes !== 1 ? 's' : ''} nuevo{pacientesPorMes !== 1 ? 's' : ''} por mes</strong>.
                    </div>
                  )}

                  <div className="plan-card__grupos">
                    <div>
                      <div className="plan-card__grupo-titulo plan-card__grupo-titulo--marca">
                        Te ayuda a conseguir pacientes
                      </div>
                      <ul className="plan-card__lista">
                        <li className="plan-card__item">
                          <span className="plan-card__check plan-card__check--marca"><Icon.Check /></span>
                          Perfil público visible en el buscador de Tranqui
                        </li>
                        {featuresPacientes.map((f) => (
                          <li key={f} className="plan-card__item">
                            <span className="plan-card__check plan-card__check--marca"><Icon.Check /></span>
                            {FEATURE_LABELS[f] || f.replace(/_/g, ' ')}
                          </li>
                        ))}
                      </ul>
                    </div>

                    {(featuresGestion.length > 0 || tieneRecetas) && (
                    <div>
                      <div className="plan-card__grupo-titulo">
                        Gestión del consultorio
                      </div>
                      <ul className="plan-card__lista">
                        {featuresGestion.map((f) => (
                          <li key={f} className="plan-card__item">
                            <span className="plan-card__check"><Icon.Check /></span>
                            {FEATURE_LABELS[f] || f.replace(/_/g, ' ')}
                          </li>
                        ))}
                        {tieneRecetas && (
                          <li className="plan-card__item plan-card__item--tenue">
                            <span className="pildora pildora--ambar">
                              Próximamente
                            </span>
                            {FEATURE_LABELS[RECETAS_KEY]}
                          </li>
                        )}
                      </ul>
                    </div>
                    )}
                  </div>

                  {bloqueado ? (
                    <>
                      <button
                        type="button"
                        className="btn btn--primary btn--lg plan-card__pagar"
                        disabled={payingPlanId !== null}
                        onClick={() => handlePay(plan.id)}
                      >
                        {payingPlanId === plan.id ? 'Redirigiendo a Mercado Pago...' : `${reactiva ? 'Reactivar' : 'Suscribirme'} por ${money(precioCiclo(plan))}`}
                      </button>
                      <p className="plan-card__nota">{reactiva ? 'Tu perfil vuelve al buscador' : 'Tu panel se activa'} apenas Mercado Pago confirma.</p>
                    </>
                  ) : (
                    // Recién registrado todavía no hay sesión (se loguea después de verificar el
                    // email) y /subscriptions/checkout exige estar autenticado: acá el plan es
                    // solo de referencia.
                    <p className="plan-card__nota">
                      Vas a poder pagarlo apenas verifiques tu email e inicies sesión.
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {errorPago && <div className="aviso-panel aviso-panel--rojo" role="alert">{errorPago}</div>}

        {/* ── Calculadora: honorario compartido por las dos tarjetas ── */}
        {!loading && plans.length > 0 && (
          <div className="card calculadora-plan">
            <Icon.DollarSign size={18} />
            <label htmlFor="honorario-plan" className="calculadora-plan__etiqueta">
              Para ver con cuántos pacientes nuevos se paga cada plan, contanos cuánto cobrás por consulta:
            </label>
            <span className="calculadora-plan__campo">
              <span className="calculadora-plan__signo">$</span>
              <input
                id="honorario-plan"
                type="text"
                inputMode="numeric"
                value={honorarioInput}
                onChange={(e) => {
                  const v = parsePlata(e.target.value)
                  setHonorarioInput(v ? v.toLocaleString('es-AR') : '')
                }}
                className="form-input calculadora-plan__input"
              />
            </span>
          </div>
        )}

        {/* ── Confianza ── */}
        <div className="confianza-plan">
          <div className="card confianza-plan__item">
            <Icon.Shield size={18} />
            <strong className="texto-sm-fuerte">Cero comisión por turno</strong>
            <span className="confianza-plan__texto">Vos definís tu precio y te lo quedás entero.</span>
          </div>
          <div className="card confianza-plan__item">
            <Icon.Clock size={18} />
            <strong className="texto-sm-fuerte">{reactiva ? 'Reactivación' : 'Activación'} inmediata</strong>
            <span className="confianza-plan__texto">{reactiva ? 'Volvés al buscador' : 'Entrás a tu panel'} apenas Mercado Pago confirma el pago.</span>
          </div>
          <div className="card confianza-plan__item">
            <Icon.MercadoPago size={18} />
            <strong className="texto-sm-fuerte">Cancelación transparente</strong>
            <span className="confianza-plan__texto">Podés cancelar la renovación automática en cualquier momento con 1 solo clic y mantenés el acceso hasta el fin del período.</span>
          </div>
        </div>

        <div className="elegir-plan__pie">
          {onContinue && (
            <button
              type="button"
              className="btn btn--primary btn--lg elegir-plan__continuar"
              onClick={onContinue}
            >
              Continuar y verificar mi email
            </button>
          )}
        </div>

        {bloqueado && (
          <p className="elegir-plan__enlaces">
            {onLogout && <button type="button" onClick={onLogout}>Cerrar sesión</button>}
            {onLogout && ' · '}
            <a href="mailto:soporte@tranquisalud.com">Hablar con soporte</a>
          </p>
        )}
      </div>
    </div>
  )
}
