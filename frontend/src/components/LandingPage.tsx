import { useState, useMemo, useEffect, useRef, lazy, Suspense } from 'react'
import { Icon } from './Icon'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { entrarDemo } from '../demo/modoDemo'
import { DEMO_ACTIVA } from '../constants/features'
import '../styles/tarjeta-profesional.css'
import '../styles/landing.css'
import { api, getBackendOrigin, ENDPOINTS_AVISOS_EN_VIVO } from '../api/api'
import { MAX_MENSAJE, useChat } from '../hooks/useChat'
import { useAlert } from '../context/AlertContext'
import { Client } from '@stomp/stompjs'
import SockJS from 'sockjs-client'
import { usePestanaBloqueada } from '../utils/pestanaUnica'
import DateInputDDMMYYYY from './DateInputDDMMYYYY'
import CancelTurnoConfirmModal from './CancelTurnoConfirmModal'

// Modals that aren't needed for first paint (only shown after a click) are lazy-loaded so their
// code doesn't ship in the initial landing-page bundle — LandingPage itself stays a static import
// (see App.tsx) since almost every first-time visitor needs it immediately.
const HelpFaqModal = lazy(() => import('./HelpFaqModal'))
const MisTurnosModal = lazy(() => import('./MisTurnosModal'))
const TurnoDetailModal = lazy(() => import('./TurnoDetailModal'))
const PrescriptionsModal = lazy(() => import('./PrescriptionsModal'))
const MyTicketsView = lazy(() => import('./MyTicketsView'))

const formatDateDDMMYYYY = (dateStr?: string) => {
  if (!dateStr) return '';
  if (dateStr.includes('/')) return dateStr;
  const parts = dateStr.trim().split('T')[0].split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return dateStr;
};

// A confirmed (paid) document-only turno (receta/certificado/informe, see Turno.ocupaAgenda)
// isn't waiting on anything scheduled — what matters to the patient is whether the médico
// already sent it, so it gets its own "Documento pendiente/enviado" label instead of "Confirmado".
const getTurnoBadge = (appt: { status?: string; ocupaAgenda?: boolean; documentoEnviado?: boolean }) => {
  const isConfirmed = appt.status === 'confirmed';
  if (isConfirmed && appt.ocupaAgenda === false) {
    return appt.documentoEnviado
      ? { label: 'Documento enviado', cls: 'badge--success' }
      : { label: 'Documento pendiente', cls: 'badge--warning' };
  }
  return isConfirmed
    ? { label: 'Confirmado', cls: 'badge--success' }
    : { label: 'Pendiente', cls: 'badge--warning' };
};

// ── Icons ────────────────────────────────────────────────────────
function IconCheck({ size = 12 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" width={size} height={size} className="icono-linea" aria-hidden="true">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  )
}

function IconClose({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" width={size} height={size} className="icono-linea" aria-hidden="true">
      <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  )
}

function IconSend({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width={size} height={size} className="icono-linea" aria-hidden="true">
      <line x1="22" y1="2" x2="11" y2="13" /><polygon points="22 2 15 22 11 13 2 9 22 2" />
    </svg>
  )
}

function IconCalendar({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" width={size} height={size} className="icono-linea" aria-hidden="true">
      <rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  )
}

function IconLocationPin({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" width={size} height={size} className="icono-linea" aria-hidden="true">
      <path d="M12 21s-7-6.1-7-11a7 7 0 0 1 14 0c0 4.9-7 11-7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  )
}

function IconVideoCam({ size = 15 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" width={size} height={size} className="icono-linea" aria-hidden="true">
      <rect x="2" y="6" width="14" height="12" rx="2" />
      <path d="M16 10l6-3v10l-6-3" />
    </svg>
  )
}

function IconPhone({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" width={size} height={size} className="icono-linea" aria-hidden="true">
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
    </svg>
  )
}

function IconMailSmall({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" width={size} height={size} className="icono-linea" aria-hidden="true">
      <rect x="2" y="4" width="20" height="16" rx="2" /><polyline points="2 6 12 13 22 6" />
    </svg>
  )
}

function IconClipboard({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" width={size} height={size} className="icono-linea" aria-hidden="true">
      <path d="M9 4h6a1 1 0 0 1 1 1v1H8V5a1 1 0 0 1 1-1Z" />
      <rect x="5" y="6" width="14" height="16" rx="2" />
      <line x1="8" y1="12" x2="16" y2="12" /><line x1="8" y1="16" x2="16" y2="16" />
    </svg>
  )
}

function IconTicket({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" width={size} height={size} className="icono-linea" aria-hidden="true">
      <path d="M21 12a2 2 0 0 0-2-2V7a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v3a2 2 0 0 1 0 4v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2z" />
      <line x1="12" y1="6" x2="12" y2="18" strokeDasharray="1.5 2" />
    </svg>
  )
}

function IconChevronRight({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width={size} height={size} className="icono-linea" aria-hidden="true">
      <path d="M9 18l6-6-6-6" />
    </svg>
  )
}

function IconHelp({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width={size} height={size} className="icono-linea" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  )
}

// ── Types ──────────────────────────────────────────────────────
interface Tariff {
  id: string
  label: string
  price: number
  enabled: boolean
  requiereObraSocial?: boolean
  obraSocial?: string
  precioOnline?: number | null
  precioPresencial?: number | null
  requiereAgenda?: boolean
}

interface RedesSociales {
  instagram?: string
  linkedin?: string
  sitioWeb?: string
}

interface Professional {
  id: string
  name: string
  initials: string
  specialty: string
  profession?: string
  degree: string
  matricula: string
  tags: string[]
  price: number
  tariffs: Tariff[]
  fotoUrl?: string
  online: boolean
  color: string
  ofreceOnline?: boolean
  ofrecePresencial?: boolean
  domicilioAtencion?: string
  domicilioLat?: number | null
  domicilioLng?: number | null
  domicilioAtencionTorre?: string
  domicilioAtencionPiso?: string
  domicilioAtencionDepto?: string
  domicilioAtencionBarrio?: string
  descripcionPerfil?: string
  pacientesAtiende?: string[]
  institucionFormacion?: string
  aniosExperiencia?: number | null
  duracionTurnoMinutos?: number | null
  experiencia?: string
  redesSociales?: RedesSociales
  telefono?: string
  emailContacto?: string
  publicaciones?: string
}

// PROFESSIONALS mock array removed since values are loaded from API

// Tipo de profesional: única segmentación fija del buscador (coincide con los dos planes de
// suscripción: Psicólogos / Psiquiatras). Los tratamientos/motivos de consulta NO van acá — esos
// se arman dinámicamente más abajo a partir de los tags que cada profesional cargó en su perfil,
// para no mostrar chips de motivos que ningún profesional activo atiende (o esconder los que sí).
const PROFESSION_TYPES: { id: 'Todos' | 'psicologo' | 'psiquiatra'; label: string }[] = [
  { id: 'Todos', label: 'Todos' },
  { id: 'psicologo', label: 'Psicólogos' },
  { id: 'psiquiatra', label: 'Psiquiatras' },
]

function esPsiquiatra(pro: { profession?: string; specialty: string }): boolean {
  if (pro.profession) return pro.profession.toLowerCase() === 'psiquiatra'
  return pro.specialty.includes('Psiquiatra') || pro.specialty.includes('Psiquiatría')
}

// ── Crisis Modal ───────────────────────────────────────────────
function CrisisModal({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="crisis-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="crisis-modal-title"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="crisis-modal">
        <h2 className="crisis-modal__title" id="crisis-modal-title">
          ¿Estás en crisis ahora mismo?
        </h2>
        <p className="crisis-modal__body">
          Si estás en peligro o atravesando una crisis aguda, no esperes un turno.
          Comunicáte de forma gratuita con estos servicios, las 24 horas:
        </p>

        <div className="crisis-modal__numbers">
          <a href="tel:135" className="crisis-number" id="crisis-call-135">
            <div className="crisis-number__num">135</div>
            <div>
              <div className="crisis-number__label">Centro de Asistencia al Suicida</div>
              <div className="crisis-number__sublabel">Gratuito · 24hs · Todo el país</div>
            </div>
          </a>
          <a href="tel:107" className="crisis-number" id="crisis-call-107">
            <div className="crisis-number__num">107</div>
            <div>
              <div className="crisis-number__label">Emergencias Médicas</div>
              <div className="crisis-number__sublabel">SAME · Atención inmediata</div>
            </div>
          </a>
        </div>

        <button className="btn btn--ghost crisis-modal__volver" onClick={onClose}>
          Volver a buscar turno
        </button>
      </div>
    </div>
  )
}

// ── Skeleton Card ──────────────────────────────────────────────
function SkeletonCard() {
  return (
    <div className="pro-card pro-card--skeleton" aria-hidden="true">
      <div className="pro-card__header">
        <div className="skeleton skeleton--avatar" />
        <div className="skeleton-stack">
          <div className="skeleton skeleton--linea skeleton--w70" />
          <div className="skeleton skeleton--linea-sm skeleton--w50" />
          <div className="skeleton skeleton--pill skeleton--w40" />
        </div>
      </div>
      <div className="skeleton-fila">
        <div className="skeleton skeleton--pill skeleton--chip" />
        <div className="skeleton skeleton--pill skeleton--chip" />
        <div className="skeleton skeleton--pill skeleton--chip" />
      </div>
      <div className="skeleton-fila skeleton-fila--pie">
        <div className="skeleton skeleton--precio" />
        <div className="skeleton skeleton--boton" />
      </div>
    </div>
  )
}

// ── Professional Card ──────────────────────────────────────────
function ProCard({ pro, onBook, onChat, currentUser, availabilityDateLabel, availabilityCount }: { pro: Professional; onBook: (p: Professional) => void; onChat: (p: Professional) => void; currentUser: any; availabilityDateLabel?: string | null; availabilityCount?: number }) {
  const proBio = pro.descripcionPerfil?.trim() || pro.experiencia?.trim() || (
    esPsiquiatra(pro)
      ? "Médico especialista con enfoque integral combinando psicoterapia y abordaje farmacológico de forma personalizada."
      : "Profesional con enfoque clínico integral y seguimiento cercano del paciente para tratamientos de ansiedad, depresión y regulación emocional."
  );

  return (
    <article
      className="doc-card"
      role="article"
      aria-label={`${pro.name}, ${pro.specialty}`}
      onClick={() => onBook(pro)}
    >
      <div className="doc-row">
        <div
          className={`avatar${pro.fotoUrl ? ' avatar--foto' : ''}`}
          style={pro.fotoUrl ? undefined : { background: pro.color }}
          aria-hidden="true"
        >
          {pro.fotoUrl ? (
            <img src={pro.fotoUrl} alt={pro.name} />
          ) : (
            pro.initials
          )}
        </div>

        <div className="doc-info">
          <div className="doc-name-row">
            <h3 className="doc-name">{pro.name}</h3>
            <span className="badge-mn">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true"><polyline points="20 6 9 17 4 12" /></svg>
              {pro.matricula}
            </span>
          </div>
          <div className="doc-spec">{pro.degree} · {pro.specialty}</div>

          <p className="doc-bio">{proBio}</p>
          
          <div className="doc-tags">
            {pro.ofreceOnline && <span className="tag online">Online</span>}
            {pro.ofrecePresencial && <span className="tag presencial">Presencial</span>}
          </div>

          {(pro.telefono || pro.emailContacto) && (
            <div className="doc-contacto">
              {pro.telefono && (
                <a
                  href={`tel:${pro.telefono.replace(/\s+/g, '')}`}
                  onClick={(e) => e.stopPropagation()}
                  className="doc-contacto__link"
                >
                  <IconPhone size={14} /> {pro.telefono}
                </a>
              )}
              {pro.emailContacto && (
                <a
                  href={`mailto:${pro.emailContacto}`}
                  onClick={(e) => e.stopPropagation()}
                  className="doc-contacto__link"
                >
                  <IconMailSmall size={14} /> {pro.emailContacto}
                </a>
              )}
            </div>
          )}
        </div>

        <div className="doc-side">
          <div className="price">
            <div className="label">Consulta</div>
            <div className="val">Desde ${pro.price.toLocaleString('es-AR')}</div>
            <div className="per">{pro.duracionTurnoMinutos ?? 45} min · {pro.ofreceOnline ? 'Online' : 'Presencial'}</div>
          </div>
          <div className="doc-acciones">
            <button
              className="btn btn--secondary btn--sm doc-acciones__chat"
              onClick={(e) => { e.stopPropagation(); onChat(pro) }}
            >
              Chatear
            </button>
            <span className="go" id={`btn-book-${pro.id}`}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>
              Pedir turno
            </span>
          </div>
        </div>
      </div>

      <div className="card-hint">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>
        Tocá para elegir día y horario
      </div>
    </article>
  )
}

// ── Public Header ──────────────────────────────────────────────
// ── Public Header ──────────────────────────────────────────────
function PublicHeader({ 
  currentUser, 
  onCrearCuenta, 
  onProLogin,
  onLogout,
  onGoToDashboard,
  onOpenMyAppointments,
  onOpenMyClinicalHistory,
  onOpenHelp
}: { 
  currentUser: any; 
  onCrearCuenta: () => void; 
  onProLogin: () => void;
  onLogout: () => void;
  onGoToDashboard: () => void;
  onOpenMyAppointments?: () => void;
  onOpenMyClinicalHistory?: () => void;
  onOpenHelp?: () => void;
}) {
  const isDoctor = currentUser?.rol === 'PSIQUIATRA' || currentUser?.rol === 'MEDICO'
  const [showDropdown, setShowDropdown] = useState(false);
  const [showTicketsView, setShowTicketsView] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  return (
    <>
    <header className="public-header" role="banner">
      <div className="public-header__inner">
        <a href="/" className="public-header__logo" aria-label="Tranqui App - Inicio">
          <img src="/tranqui-icon.png" alt="" aria-hidden="true" className="public-header__logo-icon" />
          tranquiApp
        </a>
        <span className="public-header__tagline">por Tranqui Neurociencias</span>
        <div className="public-header__spacer" />
        <div className="public-header__actions">
          
          {/* Help Button */}
          <button
            className="btn btn--ghost btn--sm btn-faq"
            onClick={onOpenHelp}
            title="Ayuda y preguntas frecuentes"
            aria-label="Ayuda y preguntas frecuentes"
          >
            <IconHelp />
            <span className="btn-faq-text">Ayuda / FAQ</span>
          </button>

          {currentUser ? (
            isDoctor ? (
              <div className="header-pro-actions">
                <span className="header-pro-name">
                  {currentUser.nombre}
                </span>
                <button 
                  className="btn btn--secondary btn--sm" 
                  onClick={onGoToDashboard}
                >
                  Panel
                </button>
                <button 
                  className="btn btn--ghost btn--sm" 
                  onClick={onLogout}
                >
                  Salir
                </button>
              </div>
            ) : (
              /* Patient Profile Dropdown / ComboBox */
              <div ref={dropdownRef} className="header-user-menu">
                <button
                  onClick={() => setShowDropdown(!showDropdown)}
                  className="header-user-btn"
                  aria-label="Menú de usuario"
                  aria-expanded={showDropdown}
                  title={currentUser.nombre}
                >
                  <div className="header-user-avatar">
                    {currentUser.nombre.substring(0, 2).toUpperCase()}
                  </div>
                  <span className="header-user-name">{currentUser.nombre}</span>
                  <svg className="header-user-chevron" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                </button>

                {showDropdown && (
                  <div className="header-user-dropdown">
                    <button
                      onClick={() => {
                        setShowDropdown(false);
                        onOpenMyAppointments?.();
                      }}
                      className="header-user-dropdown__item"
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="header-user-dropdown__icon" aria-hidden="true">
                        <rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" />
                      </svg>
                      Mis Turnos
                    </button>
                    <button
                      onClick={() => {
                        setShowDropdown(false);
                        onOpenMyClinicalHistory?.();
                      }}
                      className="header-user-dropdown__item"
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="header-user-dropdown__icon" aria-hidden="true">
                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                        <polyline points="14 2 14 8 20 8" />
                        <path d="M9 15l2 2 4-4" />
                      </svg>
                      Mi Receta
                    </button>
                    <a
                      href="/mi-cuenta"
                      onClick={() => setShowDropdown(false)}
                      className="header-user-dropdown__item"
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="header-user-dropdown__icon" aria-hidden="true">
                        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" />
                      </svg>
                      Mi Cuenta
                    </a>
                    <a
                      href="/privacidad"
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => setShowDropdown(false)}
                      className="header-user-dropdown__item"
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="header-user-dropdown__icon" aria-hidden="true">
                        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                      </svg>
                      Privacidad y mis datos
                    </a>
                    <button
                      onClick={() => {
                        setShowDropdown(false);
                        setShowTicketsView(true);
                      }}
                      className="header-user-dropdown__item"
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="header-user-dropdown__icon" aria-hidden="true">
                        <rect x="2" y="4" width="20" height="16" rx="2" /><path d="M22 6l-10 7L2 6" />
                      </svg>
                      Soporte
                    </button>
                    <button
                      onClick={() => {
                        setShowDropdown(false);
                        onLogout();
                      }}
                      className="header-user-dropdown__item header-user-dropdown__item--peligro"
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="header-user-dropdown__icon" aria-hidden="true">
                        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" />
                      </svg>
                      Cerrar sesión
                    </button>
                  </div>
                )}
              </div>
            )
          ) : (
            <>
            {DEMO_ACTIVA && (
              <button
                className="btn-probar-panel"
                onClick={() => entrarDemo()}
                id="btn-probar-panel"
                title="Mirá el panel de profesionales con datos ficticios, sin registrarte"
              >
                Probar panel
              </button>
            )}
            <button
              className="btn-crear-cuenta"
              onClick={onCrearCuenta}
              id="btn-crear-cuenta"
            >
              Crear cuenta
            </button>
            <button
              className="btn-pro-login"
              onClick={onProLogin}
              id="btn-pro-access"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" />
              </svg>
              <span className="btn-pro-login__texto">Iniciar sesión</span>
            </button>
            </>
          )}
        </div>
      </div>
    </header>
    {/* Fuera del header: su backdrop-filter encerraría al modal (position: fixed) dentro de la barra. */}
    {showTicketsView && (
      <Suspense fallback={null}>
        <MyTicketsView onClose={() => setShowTicketsView(false)} />
      </Suspense>
    )}
    </>
  )
}

// ── Trust Strip ────────────────────────────────────────────────
const TRUST_ITEMS = [
  { icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="16" height="16" aria-hidden="true"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" /></svg>, text: 'Profesionales con matrícula verificada' },
  { icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="16" height="16" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>, text: 'Transacciones 100% encriptadas' },
  { icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="16" height="16" aria-hidden="true"><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>, text: 'Turnos disponibles en menos de 24hs' },
]

function TrustStrip() {
  // Antes era una marquesina que se movía sin parar; ahora las tres garantías quedan quietas.
  return (
    <ul className="trust-strip" aria-label="Garantías de servicio">
      {TRUST_ITEMS.map((item) => (
        <li className="trust-strip__item" key={item.text}>
          <span className="trust-strip__icon" aria-hidden="true">{item.icon}</span>
          <span>{item.text}</span>
        </li>
      ))}
    </ul>
  )
}

// ── Landing Page ───────────────────────────────────────────────
interface BookTarget {
  id: string
  name: string
  degree: string
  specialty: string
  matricula: string
  price: number
  fotoUrl?: string
  telefono?: string
  emailContacto?: string
  publicaciones?: string
  domicilioAtencion?: string
  domicilioLat?: number | null
  domicilioLng?: number | null
  domicilioAtencionTorre?: string
  domicilioAtencionPiso?: string
  domicilioAtencionDepto?: string
  domicilioAtencionBarrio?: string
  ofreceOnline?: boolean
  ofrecePresencial?: boolean
  descripcionPerfil?: string
  pacientesAtiende?: string[]
  institucionFormacion?: string
  aniosExperiencia?: number | null
  duracionTurnoMinutos?: number | null
  tags?: string[]
  experiencia?: string
  redesSociales?: RedesSociales
  tariffs?: Tariff[]
}

export default function LandingPage({
  currentUser, 
  onNavigateToDashboard, 
  onBook,
  onLogout,
  onGoToDashboard,
  onCrearCuenta
}: { 
  currentUser: any; 
  onNavigateToDashboard: () => void; 
  onCrearCuenta?: () => void; 
  onBook?: (pro: BookTarget) => void;
  onLogout: () => void;
  onGoToDashboard: () => void;
}) {
  useDocumentTitle('Tranqui App — Turnos con psicólogos y psiquiatras')
  const { showAlert } = useAlert()
  const [query, setQuery] = useState('')
  const [activeProfession, setActiveProfession] = useState<'Todos' | 'psicologo' | 'psiquiatra'>('Todos')
  const [activeSpecialty, setActiveSpecialty] = useState('Todos')
  const [activeModality, setActiveModality] = useState<'Todos' | 'Online' | 'Presencial'>('Todos')

  const [professionals, setProfessionals] = useState<Professional[]>([])

  // Chips de motivo/tratamiento: se arman con los tags reales que los profesionales cargados
  // eligieron en su perfil (ver TRATAMIENTOS_DISPONIBLES en medicoProfile.ts) — nunca hardcodeados,
  // así que nunca muestran un motivo que nadie atiende ni esconden uno nuevo que se agregue.
  const dynamicTags = useMemo(() => {
    const set = new Set<string>()
    professionals.forEach((p) => (p.tags || []).forEach((t) => t && set.add(t)))
    return ['Todos', ...Array.from(set).sort((a, b) => a.localeCompare(b, 'es'))]
  }, [professionals])
  const [loading, setLoading] = useState(true)
  const [showCrisis, setShowCrisis] = useState(false)

  // Patient Portal states
  const [myAppointments, setMyAppointments] = useState<any[]>([])
  const [myPrescriptions, setMyPrescriptions] = useState<any[]>([])
  const [loadingPortal, setLoadingPortal] = useState(false)
  const [showAppointmentsModal, setShowAppointmentsModal] = useState(false)
  const [showPrescriptionsModal, setShowPrescriptionsModal] = useState(false)
  const [showTicketsView, setShowTicketsView] = useState(false)
  // null = auto (defaults to 'documentos' only when there are no upcoming turnos but there are
  // pending documents); once the patient clicks a tab explicitly it sticks to that choice.
  const [homeCardView, setHomeCardView] = useState<'turnos' | 'documentos' | null>(null)
  const [showHelpModal, setShowHelpModal] = useState(false)
  const [cancelTurnoId, setCancelTurnoId] = useState<number | null>(null)
  const [detailTurnoId, setDetailTurnoId] = useState<number | null>(null)
  // Se busca en la lista, para que el detalle abierto también se actualice.
  const detailTurno = myAppointments.find(a => a.id === detailTurnoId)

  useEffect(() => {
    if (showPrescriptionsModal) {
      api.getMisRecetas()
        .then((res: any) => {
          setMyPrescriptions(Array.isArray(res) ? res : [])
        })
        .catch((err: any) => console.error("Error al obtener recetas:", err))
    }
  }, [showPrescriptionsModal])

  // Portal inner tabs
  const [activeDoctorId, setActiveDoctorId] = useState<number | null>(null)
  
  // Custom states for availability filter and chat
  const [availabilityDate, setAvailabilityDate] = useState('')
  const [availabilityMap, setAvailabilityMap] = useState<Record<string, number>>({})
  const [checkingAvailability, setCheckingAvailability] = useState(false)
  const [showDatePicker, setShowDatePicker] = useState(false)
  const availabilityPopoverRef = useRef<HTMLDivElement | null>(null)
  const [showFloatingChat, setShowFloatingChat] = useState(false)
  const [chatSubView, setChatSubView] = useState<'list' | 'chat'>('list')
  const [chatChannels, setChatChannels] = useState<any[]>([])

  // Close the availability date-picker popover when clicking outside of it
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (availabilityPopoverRef.current && !availabilityPopoverRef.current.contains(event.target as Node)) {
        setShowDatePicker(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Check real availability for every visible professional on the selected date — one batched
  // request instead of one request per professional (used to fire N parallel HTTP calls every
  // time the date filter changed).
  const fechaConsultada = useRef('')
  useEffect(() => {
    if (!availabilityDate || professionals.length === 0) {
      fechaConsultada.current = ''
      setAvailabilityMap({})
      setCheckingAvailability(false)
      return
    }
    let cancelled = false
    // Con la misma fecha es un refresco del listado: los conteos anteriores siguen a la vista hasta que lleguen los nuevos.
    const esRefresco = fechaConsultada.current === availabilityDate
    fechaConsultada.current = availabilityDate
    if (!esRefresco) setCheckingAvailability(true)
    api.getConteosDisponibilidad(professionals.map(p => p.id), availabilityDate)
      .then((counts: Record<string, number>) => {
        if (cancelled) return
        setAvailabilityMap(counts || {})
      })
      .catch(() => {
        if (!cancelled && !esRefresco) setAvailabilityMap({})
      })
      .finally(() => {
        if (!cancelled) setCheckingAvailability(false)
      })
    return () => { cancelled = true }
  }, [availabilityDate, professionals])

  const refreshChatChannels = () => {
    if (currentUser && currentUser.rol === 'PACIENTE') {
      api.getChatCanales()
        .then((res: any) => {
          setChatChannels(res || []);
        })
        .catch(err => console.error("Error loading chat channels:", err));
    }
  }

  // La conversación que el paciente está mirando ahora, si hay una.
  const chatALaVista = showFloatingChat && chatSubView === 'chat' ? activeDoctorId : null

  // Al entrar (para avisar los no leídos con el chat cerrado), al abrir la lista y al salir de una conversación.
  useEffect(() => {
    if (chatALaVista === null) refreshChatChannels()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser, showFloatingChat, chatALaVista])

  // Also refresh on every message this patient receives over the WebSocket — regardless of
  // which chat (if any) is currently open — so a new conversation or a new last message
  // shows up in the list without having to close and reopen the widget.
  const { messages: chatMessages, borrador, setBorrador, enviarBorrador, error: errorChat } = useChat(chatALaVista, (msg) => {
    if (chatALaVista !== null && msg.remitenteId === chatALaVista) {
      // Ya lo está leyendo: pedir el historial lo marca como leído en el servidor.
      api.getChatHistorial(chatALaVista)
        .catch((err) => console.error('Error al marcar el mensaje como leído:', err))
        .finally(refreshChatChannels)
    } else {
      refreshChatChannels()
    }
  })
  const chatMessagesEndRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (showFloatingChat && chatSubView === 'chat') {
      chatMessagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [chatMessages, showFloatingChat, chatSubView])



  const pestanaBloqueada = usePestanaBloqueada()

  const cargarPortal = () => Promise.all([api.getMisTurnos(), api.getMisRecetas()]).then(([turnos, recetas]) => {
    setMyAppointments(turnos || [])
    setMyPrescriptions(recetas || [])
    return turnos || []
  })

  // Patient WebSocket Live Notifications Handler
  useEffect(() => {
    if (pestanaBloqueada || !currentUser || currentUser.rol !== 'PACIENTE') return

    const clients: Client[] = [];

    // Mismo canal en los dos endpoints: ver ENDPOINTS_AVISOS_EN_VIVO.
    if (currentUser.id) for (const endpoint of ENDPOINTS_AVISOS_EN_VIVO) {
      const socketUrl = `${getBackendOrigin()}${endpoint}`;
      const client: Client = new Client({
        // Un SockJS nuevo en cada intento: con el mismo objeto, la reconexión (reconnectDelay) reusaba
        // un socket cerrado y nunca volvía a conectar (por ejemplo, al reiniciarse el servicio de chat).
        webSocketFactory: () => new SockJS(socketUrl, null, { withCredentials: true } as any),
        reconnectDelay: 5000,
        onConnect: () => {
          console.log("WebSocket de Notificaciones conectado para Paciente ID:", currentUser.id)
          client?.subscribe(`/topic/notificaciones/${currentUser.id}`, (stompMsg) => {
            try {
              const data = JSON.parse(stompMsg.body)
              console.log("Paciente WebSocket notification received:", data)
              
              // Refresh patient portal data in real time
              cargarPortal().catch((err) => console.error("Error refreshing patient portal data via WS:", err))

            } catch (e) {
              console.error("Error processing websocket notification for patient:", e)
            }
          })
        },
        debug: (str) => {
          console.log('Patient WS Debug:', str)
        }
      })
      client.activate()
      clients.push(client)
    }

    return () => {
      clients.forEach((c) => c.deactivate())
    }
    // Deliberately keyed on the stable id/rol pair, not the whole `currentUser` object (a new
    // reference on every parent re-render) or the unrelated `loading` state (the médicos list
    // fetch below, which used to toggle shortly after mount and tear the socket down mid-handshake
    // — the exact "WebSocket is closed before the connection is established" error in prod).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, currentUser?.rol, pestanaBloqueada])

  const cargarMedicos = () => {
    return api.getMedicos()
      .then((res: any) => {
        const mapped = res.map((m: any) => ({
          ...m,
          id: String(m.id),
          online: m.online !== undefined ? m.online : true,
          ofreceOnline: m.ofreceOnline !== undefined ? m.ofreceOnline : true,
          ofrecePresencial: m.ofrecePresencial !== undefined ? m.ofrecePresencial : false,
          tariffs: m.tariffs.map((t: any) => ({
            id: t.id,
            label: t.label,
            price: t.price,
            enabled: t.enabled,
            requiereObraSocial: t.requiereObraSocial,
            obraSocial: t.obraSocial,
            precioOnline: t.precioOnline,
            precioPresencial: t.precioPresencial,
            requiereAgenda: t.requiereAgenda,
          })),
        }))
        setProfessionals(mapped)
      })
      .catch((err) => console.error("Error al cargar médicos:", err))
  }

  useEffect(() => {
    setLoading(true)
    cargarMedicos().finally(() => setLoading(false))
  }, [currentUser])

  // Lo que cambia fuera de esta pantalla se actualiza solo, sin indicador de carga: al volver a la pestaña y cada minuto.
  useEffect(() => {
    if (pestanaBloqueada) return
    let ultimo = 0
    const refrescar = () => {
      // Volver a la pestaña dispara focus y visibilitychange juntos: con uno alcanza.
      if (document.visibilityState === 'hidden' || Date.now() - ultimo < 2000) return
      ultimo = Date.now()
      cargarMedicos()
      if (currentUser?.rol === 'PACIENTE') {
        cargarPortal().catch((err) => console.error("Error al actualizar los turnos:", err))
        refreshChatChannels()
      }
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
  }, [currentUser, pestanaBloqueada])

  const refreshPatientData = () => {
    if (currentUser && currentUser.rol === 'PACIENTE') {
      setLoadingPortal(true)
      cargarPortal()
        .then(reconciliarTurnosPendientes)
        .catch((err) => console.error("Error loading patient data:", err))
        .finally(() => setLoadingPortal(false))
    }
  }

  // Self-heals turnos stuck showing "Pendiente" despite already being paid — Mercado Pago's
  // webhook isn't 100% reliable (delayed/dropped deliveries, or the patient closing the tab
  // before the return-from-checkout redirect ever fires, so the other reconciliation path below
  // never runs either). Every time "Mis Turnos" loads, re-checks each still-pending turno with a
  // real (non-mock) payment attempt directly against Mercado Pago — see WebhookController#
  // verificarPago — and silently reloads the list again if anything got confirmed.
  const reconciliarTurnosPendientes = (turnos: any[]) => {
    const pendientes = turnos.filter(t => t.status === 'pending' && t.checkoutUrl && !t.checkoutUrl.includes('mock'))
    if (pendientes.length === 0) return
    Promise.allSettled(pendientes.map(t => api.verificarPagoTurno(t.id)))
      .then(() => api.getMisTurnos())
      .then((turnos2: any) => { if (turnos2) setMyAppointments(turnos2) })
      .catch((err) => console.error('Error al reconciliar turnos pendientes:', err))
  }

  useEffect(() => {
    refreshPatientData()
  }, [currentUser])

  // Handle the return redirect from Mercado Pago Checkout Pro after a patient pays for a turno.
  // MP appends collection_status/status (approved/pending/rejected) to the back_url instead of
  // calling us — without this the patient just lands back on a bare homepage with no feedback
  // at all about whether the payment went through, pending, or failed.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const mpStatus = params.get('collection_status') || params.get('status')
    if (!mpStatus) return

    if (mpStatus === 'approved') {
      showAlert('¡Pago acreditado! Tu turno quedó confirmado.', 'success')
    } else if (mpStatus === 'pending' || mpStatus === 'in_process') {
      showAlert('Tu pago está siendo procesado. Te avisaremos cuando se acredite.', 'warning')
    } else {
      showAlert('El pago no pudo completarse. Podés reintentarlo desde "Mis Turnos".', 'error')
    }

    // Mercado Pago's async webhook is what normally confirms the turno server-side, but webhook
    // delivery isn't guaranteed — when it's delayed or dropped, the turno used to stay stuck
    // showing "Pendiente" forever even though the patient already paid. Since MP already told us
    // right here (via these same query params) that the payment was approved, verify it directly
    // against Mercado Pago's API as a fallback instead of just trusting the webhook to eventually
    // show up — see WebhookController#verificarPago. Safe to call even if the webhook already
    // processed it (idempotent no-op).
    const externalReference = params.get('external_reference')
    const paymentId = params.get('payment_id') || params.get('collection_id')
    if (mpStatus === 'approved' && externalReference && paymentId) {
      api.verificarPagoTurno(externalReference, paymentId)
        .catch(err => console.error('Error al verificar el pago manualmente:', err))
        .finally(refreshPatientData)
    } else {
      refreshPatientData()
    }

    ;['collection_status', 'status', 'payment_id', 'collection_id', 'external_reference', 'payment_type', 'merchant_order_id', 'preference_id', 'site_id', 'processing_mode', 'merchant_account_id']
      .forEach(key => params.delete(key))
    const newSearch = params.toString()
    window.history.replaceState({}, '', window.location.pathname + (newSearch ? `?${newSearch}` : ''))
  }, [])

  const handleCancelAppointmentByPatient = (turnoId: number) => {
    setCancelTurnoId(turnoId)
  }

  const confirmCancelAppointmentByPatient = (turnoId: number) => {
    api.cancelarTurno(turnoId)
      .then(() => {
        showAlert("Turno cancelado con éxito.", "success")
        refreshPatientData()
      })
      .catch(err => {
        console.error(err)
        showAlert("Error al cancelar el turno.", "error")
      })
      .finally(() => {
        setCancelTurnoId(null)
      })
  }



  const filtered = useMemo(() => {
    return professionals.filter((pro) => {
      const matchesQuery = query === '' ||
        pro.name.toLowerCase().includes(query.toLowerCase()) ||
        (pro.degree && pro.degree.toLowerCase().includes(query.toLowerCase())) ||
        (pro.matricula && pro.matricula.toLowerCase().includes(query.toLowerCase())) ||
        pro.tags.some((t) => t.toLowerCase().includes(query.toLowerCase())) ||
        pro.specialty.toLowerCase().includes(query.toLowerCase())

      const matchesProfession = activeProfession === 'Todos' ||
        (activeProfession === 'psiquiatra' ? esPsiquiatra(pro) : !esPsiquiatra(pro))

      const matchesSpecialty = activeSpecialty === 'Todos' || pro.tags.includes(activeSpecialty)

      const matchesAvailability = !availabilityDate || checkingAvailability || (availabilityMap[pro.id] ?? 0) > 0

      const matchesModality = activeModality === 'Todos' ||
        (activeModality === 'Online' && pro.ofreceOnline) ||
        (activeModality === 'Presencial' && pro.ofrecePresencial)

      return matchesQuery && matchesProfession && matchesSpecialty && matchesAvailability && matchesModality
    })
  }, [query, activeProfession, activeSpecialty, activeModality, availabilityDate, availabilityMap, checkingAvailability, professionals])

  const availabilityDateLabel = useMemo(() => {
    if (!availabilityDate) return null
    const [y, m, d] = availabilityDate.split('-').map(Number)
    const date = new Date(y, m - 1, d)
    return date.toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })
  }, [availabilityDate])

  const handleBook = (pro: Professional) => {
    if (onBook) {
      onBook({
        id: pro.id,
        name: pro.name,
        degree: pro.degree,
        specialty: pro.specialty,
        matricula: pro.matricula,
        price: pro.price,
        fotoUrl: pro.fotoUrl,
        domicilioAtencion: pro.domicilioAtencion,
        domicilioLat: pro.domicilioLat,
        domicilioLng: pro.domicilioLng,
        domicilioAtencionTorre: pro.domicilioAtencionTorre,
        domicilioAtencionPiso: pro.domicilioAtencionPiso,
        domicilioAtencionDepto: pro.domicilioAtencionDepto,
        domicilioAtencionBarrio: pro.domicilioAtencionBarrio,
        ofreceOnline: pro.ofreceOnline,
        ofrecePresencial: pro.ofrecePresencial,
        descripcionPerfil: pro.descripcionPerfil,
        pacientesAtiende: pro.pacientesAtiende,
        institucionFormacion: pro.institucionFormacion,
        aniosExperiencia: pro.aniosExperiencia,
        duracionTurnoMinutos: pro.duracionTurnoMinutos,
        tags: pro.tags,
        experiencia: pro.experiencia,
        redesSociales: pro.redesSociales,
        telefono: pro.telefono,
        emailContacto: pro.emailContacto,
        publicaciones: pro.publicaciones,
        tariffs: pro.tariffs
      })
    }
  }

  const handleStartChat = (pro: Professional) => {
    if (!currentUser) {
      showAlert("Para chatear con un profesional, debes iniciar sesión primero.", "warning")
      onNavigateToDashboard()
      return
    }
    setActiveDoctorId(Number(pro.id))
    setChatSubView('chat')
    setShowFloatingChat(true)
  }

  const handleSendPatientChat = (e: React.FormEvent) => {
    e.preventDefault()
    enviarBorrador()
  }



  return (
    <>
      {showCrisis && <CrisisModal onClose={() => setShowCrisis(false)} />}

      <PublicHeader
        currentUser={currentUser}
        onCrearCuenta={onCrearCuenta ?? onNavigateToDashboard}
        onProLogin={onNavigateToDashboard}
        onLogout={onLogout}
        onGoToDashboard={onGoToDashboard}
        onOpenMyAppointments={() => setShowAppointmentsModal(true)}
        onOpenMyClinicalHistory={() => setShowPrescriptionsModal(true)}
        onOpenHelp={() => setShowHelpModal(true)}
      />

      {/* Hero with Search box directly visible for everyone */}
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero__inner">
          <h1 className="hero__title" id="hero-title">
            Encontrá tu espacio<br />para estar <em>tranqui</em>
          </h1>
          <p className="hero__subtitle">
            {currentUser
              ? `Hola, ${currentUser.nombre}. Elegí un profesional y agendá tu próxima sesión.`
              : 'Elegí un psicólogo o psiquiatra, mirá su disponibilidad real y reservá en minutos.'
            }
          </p>
          <p className="hero__lugar">
            <IconLocationPin size={16} />
            Psicólogos y psiquiatras en Córdoba
          </p>

          {/* Search box directly in Hero */}
          <div
            className="search-box"
            role="search"
            aria-label="Buscar profesionales de salud mental"
          >
            <span className="search-box__icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </span>
            <input
              type="search"
              className="search-box__input"
              placeholder="¿Qué estás buscando? (ansiedad, depresión, pareja...)"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Buscar por especialidad o motivo de consulta"
              id="search-professionals"
              autoComplete="off"
            />
            <div className="search-box__divider" aria-hidden="true" />
            <div className="availability-filter" ref={availabilityPopoverRef}>
              <button
                type="button"
                onClick={() => setShowDatePicker(v => !v)}
                className={`search-box__filter${availabilityDate ? ' search-box__filter--activo' : ''}`}
                aria-label="Filtrar por disponibilidad en una fecha"
                aria-expanded={showDatePicker}
              >
                <IconCalendar />
                {checkingAvailability ? 'Buscando...' : availabilityDateLabel ? `Disponibles el ${availabilityDateLabel}` : 'Disponibilidad'}
                {availabilityDate && (
                  <span
                    role="button"
                    aria-label="Quitar filtro de fecha"
                    onClick={(e) => { e.stopPropagation(); setAvailabilityDate(''); setShowDatePicker(false) }}
                    className="availability-filter__clear"
                  >
                    <IconClose size={12} />
                  </span>
                )}
              </button>
              {showDatePicker && (
                <div className="availability-popover" role="dialog" aria-label="Elegir fecha de disponibilidad">
                  <div className="availability-popover__header">
                    <IconCalendar size={15} />
                    <span>Ver disponibilidad</span>
                  </div>
                  <div className="availability-popover__quick">
                    {[
                      { label: 'Hoy', offset: 0 },
                      { label: 'Mañana', offset: 1 },
                    ].map(({ label, offset }) => {
                      const d = new Date()
                      d.setDate(d.getDate() + offset)
                      const iso = d.toISOString().split('T')[0]
                      return (
                        <button
                          key={label}
                          type="button"
                          className={`availability-popover__quick-btn ${availabilityDate === iso ? 'active' : ''}`}
                          onClick={() => { setAvailabilityDate(iso); setShowDatePicker(false) }}
                        >
                          {label}
                        </button>
                      )
                    })}
                  </div>
                  <label className="availability-popover__label" htmlFor="availability-date-input">O elegí otra fecha (DD/MM/AAAA):</label>
                  <DateInputDDMMYYYY
                    id="availability-date-input"
                    className="availability-popover__input"
                    min={new Date().toISOString().split('T')[0]}
                    value={availabilityDate}
                    onChange={(iso) => { setAvailabilityDate(iso); setShowDatePicker(false) }}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Profession type chips: Psicólogos / Psiquiatras — segmentación fija del buscador */}
          <div className="profession-chips" role="group" aria-label="Filtrar por tipo de profesional">
            {PROFESSION_TYPES.map(({ id, label }) => (
              <button
                key={id}
                className={`profession-chip ${activeProfession === id ? 'active' : ''}`}
                onClick={() => setActiveProfession(id)}
                aria-pressed={activeProfession === id}
                id={`chip-profession-${id}`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Motivo/tratamiento chips — dinámicos, según lo que los profesionales cargados eligieron */}
          {dynamicTags.length > 1 && (
            <div className="specialty-chips" role="group" aria-label="Filtrar por motivo de consulta">
              {dynamicTags.map((s) => (
                <button
                  key={s}
                  className={`specialty-chip ${activeSpecialty === s ? 'active' : ''}`}
                  onClick={() => setActiveSpecialty(s)}
                  aria-pressed={activeSpecialty === s}
                  id={`chip-${s.toLowerCase().replace(/\s/g, '-')}`}
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          {/* Quick access to the patient's own appointments and clinical history */}
          {currentUser && currentUser.rol === 'PACIENTE' && (
            <div className="quick-access-grid">
              <button
                type="button"
                className="quick-access-card"
                onClick={() => setShowAppointmentsModal(true)}
              >
                <span className="quick-access-card__icon"><IconCalendar size={22} /></span>
                <span className="quick-access-card__body">
                  <span className="quick-access-card__title">Mis Turnos</span>
                  <span className="quick-access-card__subtitle">Ver y gestionar tus sesiones agendadas</span>
                </span>
                <span className="quick-access-card__arrow"><IconChevronRight /></span>
              </button>
              <button
                type="button"
                className="quick-access-card"
                onClick={() => setShowPrescriptionsModal(true)}
              >
                <span className="quick-access-card__icon"><IconClipboard size={22} /></span>
                <span className="quick-access-card__body">
                  <span className="quick-access-card__title">Mi Receta</span>
                  <span className="quick-access-card__subtitle">Consultá tus recetas médicas prescritas</span>
                </span>
                <span className="quick-access-card__arrow"><IconChevronRight /></span>
              </button>
              <button
                type="button"
                className="quick-access-card"
                onClick={() => setShowTicketsView(true)}
              >
                <span className="quick-access-card__icon"><IconTicket size={22} /></span>
                <span className="quick-access-card__body">
                  <span className="quick-access-card__title">Soporte</span>
                  <span className="quick-access-card__subtitle">Consultas y problemas — te respondemos por acá</span>
                </span>
                <span className="quick-access-card__arrow"><IconChevronRight /></span>
              </button>
            </div>
          )}

          <TrustStrip />
        </div>
      </section>

      {/* Today's Appointments Reminder Card on Home Page (directly visible) */}
      {currentUser && currentUser.rol === 'PACIENTE' && (() => {
        const isToday = (dateStr: string) => {
          if (!dateStr) return false;
          const todayStr = new Date().toISOString().split('T')[0];
          const cleanDateStr = dateStr.trim();
          if (cleanDateStr === todayStr) return true;
          const todayLocal = new Date().toLocaleDateString('es-AR');
          if (cleanDateStr === todayLocal) return true;
          const d = new Date();
          const day = String(d.getDate()).padStart(2, '0');
          const month = String(d.getMonth() + 1).padStart(2, '0');
          const year = String(d.getFullYear());
          const f1 = `${day}/${month}/${year}`;
          const f2 = `${year}-${month}-${day}`;
          return cleanDateStr === f1 || cleanDateStr === f2 || cleanDateStr.includes(f1) || cleanDateStr.includes(f2);
        };
        // Documents (ocupaAgenda === false) are purchases, not scheduled sessions — they never
        // belong in "Mis Próximos Turnos" (no modalidad, no real horario). Once documentoEnviado
        // is true there's nothing left to track either, so they drop out entirely instead of
        // lingering here forever (unlike a real turno, a document-only turno never flips to
        // "completed" on its own — see TurnoService's status computation).
        const upcomingTurnos = myAppointments.filter(appt => appt.ocupaAgenda !== false && appt.status !== 'completed');
        const pendingDocuments = myAppointments.filter(appt => appt.ocupaAgenda === false && !appt.documentoEnviado);

        if (upcomingTurnos.length === 0 && pendingDocuments.length === 0) return null;

        const activeView = homeCardView ?? (upcomingTurnos.length === 0 && pendingDocuments.length > 0 ? 'documentos' : 'turnos');

        const cancelar = (appt: { id: number }) => (
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={(e) => { e.stopPropagation(); handleCancelAppointmentByPatient(appt.id) }}
          >
            Cancelar
          </button>
        );
        const abrirConTeclado = (appt: (typeof myAppointments)[number]) => (e: React.KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ') setDetailTurnoId(appt.id)
        };

        return (
          <section className="mis-turnos" aria-labelledby="mis-turnos-titulo">
            <div className="mis-turnos__tarjeta">
              <div className="mis-turnos__encabezado">
                <div>
                  <h2 className="mis-turnos__titulo" id="mis-turnos-titulo">
                    {activeView === 'turnos' ? 'Mis Próximos Turnos' : 'Mis Documentos Pendientes'}
                  </h2>
                  <p className="mis-turnos__texto">
                    {activeView === 'turnos'
                      ? 'Tenés turnos programados en Tranqui App. Podés pagar consultas pendientes o unirte a la videollamada el día de la sesión.'
                      : 'Recetas fuera de turno, certificados e informes que solicitaste y todavía no recibiste.'}
                  </p>
                </div>
                {pendingDocuments.length > 0 && upcomingTurnos.length > 0 && (
                  <div className="segmentado" role="group" aria-label="Qué mostrar">
                    <button
                      type="button"
                      onClick={() => setHomeCardView('turnos')}
                      className="segmentado__opcion"
                      aria-pressed={activeView === 'turnos'}
                    >
                      Turnos ({upcomingTurnos.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setHomeCardView('documentos')}
                      className="segmentado__opcion"
                      aria-pressed={activeView === 'documentos'}
                    >
                      Documentos Pendientes ({pendingDocuments.length})
                    </button>
                  </div>
                )}
              </div>

              <div className="mis-turnos__lista">
                {activeView === 'turnos' ? upcomingTurnos.map(appt => {
                  const isTodayAppt = isToday(appt.fecha);
                  const isConfirmed = appt.status === 'confirmed';
                  const isOnline = appt.modalidad ? appt.modalidad === 'ONLINE' : !!appt.meetLink;
                  const b = getTurnoBadge(appt);
                  return (
                    <div
                      key={appt.id}
                      className="mis-turnos__fila"
                      onClick={() => setDetailTurnoId(appt.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={abrirConTeclado(appt)}
                    >
                      <div className="mis-turnos__datos">
                        <span className="mis-turnos__cuando">
                          <IconCalendar size={16} />
                          {formatDateDDMMYYYY(appt.fecha)} · {appt.horaInicio || appt.hour} hs
                        </span>
                        <span className="mis-turnos__detalle">
                          <strong>{appt.patientName}</strong>
                          {' · '}
                          {isOnline ? 'Consulta virtual' : 'Consulta presencial'}
                        </span>
                        {!isOnline && appt.domicilioAtencion && (
                          <span className="mis-turnos__detalle mis-turnos__direccion">
                            <IconLocationPin size={16} />
                            {appt.domicilioAtencion}
                          </span>
                        )}
                      </div>

                      <div className="mis-turnos__acciones">
                        <span className={`badge ${b.cls}`}>{b.label}</span>

                        {isOnline && appt.meetLink && isConfirmed && isTodayAppt && (
                          <a
                            href={appt.meetLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="btn btn--primary btn--sm"
                          >
                            <IconVideoCam size={15} /> Unirse
                          </a>
                        )}

                        {appt.checkoutUrl && !isConfirmed && (
                          <a
                            href={appt.checkoutUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="btn btn--primary btn--sm"
                          >
                            {appt.type === 'Copago OSDE' || appt.type === 'Obra Social' ? 'Pagar Copago' : 'Pagar Consulta'}
                          </a>
                        )}

                        {cancelar(appt)}
                      </div>
                    </div>
                  );
                }) : pendingDocuments.map(appt => {
                  const isConfirmed = appt.status === 'confirmed';
                  const b = getTurnoBadge(appt);
                  return (
                    <div
                      key={appt.id}
                      className="mis-turnos__fila"
                      onClick={() => setDetailTurnoId(appt.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={abrirConTeclado(appt)}
                    >
                      <div className="mis-turnos__datos">
                        <span className="mis-turnos__cuando">
                          <IconClipboard size={16} />
                          {appt.type}
                        </span>
                        <span className="mis-turnos__detalle">
                          Profesional: <strong>{appt.patientName}</strong>
                          {' · '}Solicitado el {formatDateDDMMYYYY(appt.fecha)}
                        </span>
                      </div>

                      <div className="mis-turnos__acciones">
                        <span className={`badge ${b.cls}`}>{b.label}</span>

                        {appt.checkoutUrl && !isConfirmed && (
                          <a
                            href={appt.checkoutUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="btn btn--primary btn--sm"
                          >
                            Pagar
                          </a>
                        )}

                        {cancelar(appt)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        );
      })()}

      {/* Results (Displayed to everyone) */}
      {(!currentUser || currentUser.rol === 'PACIENTE') && (
        <section className="results-section" aria-labelledby="results-heading">
          <div className="results-section__inner">
          <div className="results-header">
            <h2 id="results-heading" className="results-count">
              {loading ? 'Buscando profesionales...' : (
                <><strong>{filtered.length} profesional{filtered.length !== 1 ? 'es' : ''}</strong> disponible{filtered.length !== 1 ? 's' : ''}</>
              )}
            </h2>
            <div className="results-sort">
              <span>Ordenar por:</span>
              <button className="btn btn--ghost btn--sm" id="btn-sort">Próxima disponibilidad <Icon.ArrowDown /></button>
            </div>
          </div>

          {/* Modality Filter segmented buttons */}
          <div className="modality-filter-row segmentado" role="group" aria-label="Filtrar por modalidad">
            {(['Todos', 'Online', 'Presencial'] as const).map((mode) => {
              const isActive = activeModality === mode;
              const label = mode === 'Todos' ? 'Todas las modalidades' : mode === 'Online' ? 'Citas Online' : 'Citas Presenciales';
              const icon = mode === 'Online' ? <IconVideoCam size={14} /> : mode === 'Presencial' ? <IconLocationPin size={14} /> : null;
              return (
                <button
                  key={mode}
                  type="button"
                  className="modality-chip segmentado__opcion"
                  onClick={() => setActiveModality(mode)}
                  aria-pressed={isActive}
                >
                  {icon}
                  {label}
                </button>
              );
            })}
          </div>

          <div className="results-grid" role="list" aria-label="Profesionales disponibles">
            {loading
              ? Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)
              : filtered.length === 0
                ? (
                  <div className="empty-state" role="status" aria-live="polite">
                    <img src="/empty-state-sprout.png" alt="" aria-hidden="true" className="empty-state__emoji" />
                    <span className="empty-state__brand" aria-hidden="true">tranqui</span>
                    <h3 className="empty-state__title">No encontramos resultados</h3>
                    <p className="empty-state__body">
                      No hay profesionales con esa especialidad disponibles ahora.
                      Probá con otro término o explorá todas las especialidades.
                    </p>
                    <button
                      className="btn btn--secondary"
                      onClick={() => { setQuery(''); setActiveProfession('Todos'); setActiveSpecialty('Todos'); setActiveModality('Todos') }}
                      id="btn-clear-filters"
                    >
                      Ver todos los profesionales
                    </button>
                  </div>
                )
                : filtered.map((pro) => (
                  <div role="listitem" key={pro.id}>
                    <ProCard
                      pro={pro}
                      onBook={handleBook}
                      onChat={handleStartChat}
                      currentUser={currentUser}
                      availabilityDateLabel={availabilityDateLabel}
                      availabilityCount={availabilityMap[pro.id]}
                    />
                  </div>
                ))
            }
          </div>
          </div>
        </section>
      )}

      <footer className="site-footer">
        <div className="site-footer__inner">
          <span>© {new Date().getFullYear()} Tranqui App — por Tranqui Neurociencias</span>
          <div className="site-footer__links">
            <button type="button" className="site-footer__crisis" id="btn-crisis-trigger" onClick={() => setShowCrisis(true)}>
              Líneas de ayuda en crisis
            </button>
            <a href="/privacidad">Política de Privacidad</a>
            <a href="/terminos">Términos y Condiciones</a>
          </div>
        </div>
      </footer>

      {/* Mis Turnos Modal */}
      {showAppointmentsModal && (
        <Suspense fallback={null}>
          <MisTurnosModal
            appointments={myAppointments}
            loading={loadingPortal}
            onClose={() => setShowAppointmentsModal(false)}
            onCancel={handleCancelAppointmentByPatient}
          />
        </Suspense>
      )}

      {/* Detalle de un turno puntual, abierto al hacer click en una fila de "Mis Próximos Turnos" */}
      {detailTurno && (
        <Suspense fallback={null}>
          <TurnoDetailModal
            appt={detailTurno}
            onClose={() => setDetailTurnoId(null)}
            onCancel={handleCancelAppointmentByPatient}
          />
        </Suspense>
      )}

      {/* Mi Historia Clinica Modal */}
      {showPrescriptionsModal && (
        <Suspense fallback={null}>
          <PrescriptionsModal prescriptions={myPrescriptions} onClose={() => setShowPrescriptionsModal(false)} />
        </Suspense>
      )}

      {/* Soporte / Tickets */}
      {showTicketsView && (
        <Suspense fallback={null}>
          <MyTicketsView onClose={() => setShowTicketsView(false)} />
        </Suspense>
      )}

      {/* Ayuda / FAQ Modal */}
      {showHelpModal && (
        <Suspense fallback={null}>
          <HelpFaqModal
            onClose={() => setShowHelpModal(false)}
            defaultAudience={currentUser && currentUser.rol !== 'PACIENTE' ? 'profesional' : 'paciente'}
          />
        </Suspense>
      )}

      {/* Cancellation Confirmation Modal */}
      {cancelTurnoId !== null && (() => {
        const appt = myAppointments.find(a => a.id === cancelTurnoId)
        if (!appt) return null;
        return (
          <CancelTurnoConfirmModal
            appt={appt}
            onClose={() => setCancelTurnoId(null)}
            onConfirm={() => confirmCancelAppointmentByPatient(cancelTurnoId)}
          />
        )
      })()}
      {/* Floating Chat Widget (chat interno con profesionales) */}
      {currentUser && currentUser.rol === 'PACIENTE' && (
        <>
          {/* Floating Action Button (FAB) */}
          <button
            onClick={() => {
              const opening = !showFloatingChat;
              setShowFloatingChat(opening);
              if (opening) {
                setChatSubView('list');
              }
            }}
            className="chat-fab"
            aria-label="Abrir chat con profesionales"
          >
            {/* Tranqui chat icon: speech bubble with a calm pulse, not a borrowed brand mark */}
            <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z" />
              <circle cx="8.5" cy="11.5" r="1" fill="currentColor" stroke="none" />
              <circle cx="12" cy="11.5" r="1" fill="currentColor" stroke="none" />
              <circle cx="15.5" cy="11.5" r="1" fill="currentColor" stroke="none" />
            </svg>
            {chatChannels.some((c: any) => (c.mensajesSinLeer || 0) > 0 && Number(c.id) !== chatALaVista) && (
              <span
                className="aviso-no-leido aviso-no-leido--fab"
                role="status"
                aria-label="Tenés mensajes nuevos"
                title="Tenés mensajes nuevos"
              />
            )}
          </button>

          {/* Chat Window */}
          {showFloatingChat && (
            <div className="chat-window" role="dialog" aria-label="Chat con profesionales">
              {/* Header */}
              <div className="chat-window__encabezado">
                {chatSubView === 'chat' && (
                  <button
                    type="button"
                    onClick={() => setChatSubView('list')}
                    className="chat-window__icono-btn"
                    aria-label="Volver a la lista de chats"
                  >
                    <Icon.ArrowLeft size={16} />
                  </button>
                )}

                {chatSubView === 'chat' && activeDoctorId ? (
                  // Chat view header
                  (() => {
                    const activeDoc = professionals.find(p => Number(p.id) === activeDoctorId) || {
                      name: "María Paula Rossi",
                      specialty: "Psiquiatra de Cabecera"
                    };
                    const initials = activeDoc.name.split(' ').map(n => n[0]).join('').slice(0, 2);
                    return (
                      <div className="chat-window__persona">
                        <div className="chat-window__avatar" aria-hidden="true">{initials}</div>
                        <div className="chat-window__titulos">
                          <span className="chat-window__nombre">{activeDoc.name}</span>
                          <span className="chat-window__sub">Disponible</span>
                        </div>
                      </div>
                    )
                  })()
                ) : (
                  // List view header
                  <div className="chat-window__titulos">
                    <span className="chat-window__nombre chat-window__nombre--lista">Mis Chats</span>
                    <span className="chat-window__sub">Conversación segura y cifrada</span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setShowFloatingChat(false)}
                  className="chat-window__icono-btn"
                  aria-label="Cerrar chat"
                >
                  <IconClose />
                </button>
              </div>

              {/* Body */}
              {chatSubView === 'list' ? (
                // Chat List View
                <div className="chat-window__cuerpo">
                  {chatChannels.length === 0 ? (
                    <p className="chat-window__vacio">
                      No tenés chats activos aún. ¡Iniciá un chat desde el perfil de un profesional!
                    </p>
                  ) : (
                    <div className="chat-window__canales">
                      {chatChannels.map((chan) => {
                        const initials = chan.nombre.split(' ').map((n: string) => n[0]).join('').slice(0, 2);
                        const tieneNuevos = (chan.mensajesSinLeer || 0) > 0;
                        return (
                          <button
                            type="button"
                            key={chan.id}
                            className={`chat-canal${tieneNuevos ? ' chat-canal--nuevo' : ''}`}
                            onClick={() => {
                              setActiveDoctorId(Number(chan.id));
                              setChatSubView('chat');
                            }}
                          >
                            <span className="chat-canal__avatar-wrap">
                              <span className="chat-canal__avatar" aria-hidden="true">{initials}</span>
                              {tieneNuevos && (
                                <span
                                  className="aviso-no-leido"
                                  role="status"
                                  aria-label="Mensaje nuevo"
                                  title="Mensaje nuevo"
                                />
                              )}
                            </span>
                            <span className="chat-canal__texto">
                              <span className="chat-canal__nombre">{chan.nombre}</span>
                              <span className="chat-canal__email">{chan.email}</span>
                            </span>
                            <span className="chat-canal__ir">Chat <Icon.ArrowRight size={12} /></span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                // Chat conversation view
                <>
                  {/* Messages Area */}
                  <div className="chat-window__mensajes">
                    {chatMessages.length === 0 ? (
                      <div className="chat-window__aviso">
                        Las conversaciones en Tranqui están cifradas. Escribí un mensaje para iniciar la consulta.
                      </div>
                    ) : (
                      chatMessages.map((msg, index) => {
                        const isMe = msg.remitenteId === currentUser?.id;
                        return (
                          <div
                            key={msg.id || index}
                            className={`chat-burbuja${isMe ? ' chat-burbuja--mia' : ''}`}
                          >
                            {msg.contenido}
                          </div>
                        );
                      })
                    )}
                    <div ref={chatMessagesEndRef} />
                  </div>

                  {/* Input form */}
                  {errorChat && <p className="form-error chat-error" role="alert">{errorChat}</p>}
                  <form onSubmit={handleSendPatientChat} className="chat-window__form">
                    <input
                      type="text"
                      value={borrador}
                      onChange={(e) => setBorrador(e.target.value)}
                      maxLength={MAX_MENSAJE}
                      placeholder="Escribí un mensaje..."
                      aria-label="Mensaje"
                      className="chat-window__input"
                    />
                    <button type="submit" className="chat-window__enviar" aria-label="Enviar">
                      <IconSend />
                    </button>
                  </form>
                </>
              )}
            </div>
          )}
        </>
      )}
    </>
  )
}
