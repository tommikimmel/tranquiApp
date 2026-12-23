// Íconos del menú lateral del panel. Una sola familia: grilla de 24, trazo 1,75, puntas redondeadas.
// Inactivos van en línea; el activo suma un relleno suave de la figura principal (como las barras de
// pestañas de iOS, pero con dibujo propio).
import type { ReactNode } from 'react'

type Props = { activo?: boolean }

function Base({ activo, children }: Props & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" strokeWidth="1.75"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
      className={activo ? 'nav-svg nav-svg--activo' : 'nav-svg'}
    >
      {children}
    </svg>
  )
}

export function Inicio({ activo }: Props) {
  return (
    <Base activo={activo}>
      <path className="nav-svg__relleno" d="M3.75 10.4 12 3.9l8.25 6.5v8.6a1.75 1.75 0 0 1-1.75 1.75H15v-5.5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v5.5H5.5A1.75 1.75 0 0 1 3.75 19z" />
    </Base>
  )
}
export function Agenda({ activo }: Props) {
  return (
    <Base activo={activo}>
      <rect className="nav-svg__relleno" x="3.75" y="5" width="16.5" height="15.25" rx="3" />
      <path d="M3.75 9.75h16.5M8.25 3v3.75M15.75 3v3.75" />
      <circle cx="8.5" cy="14" r="0.4" fill="currentColor" strokeWidth="1.5" />
      <circle cx="12" cy="14" r="0.4" fill="currentColor" strokeWidth="1.5" />
      <circle cx="8.5" cy="17" r="0.4" fill="currentColor" strokeWidth="1.5" />
    </Base>
  )
}
export function Pacientes({ activo }: Props) {
  return (
    <Base activo={activo}>
      <circle className="nav-svg__relleno" cx="9.25" cy="8.25" r="3.5" />
      <path className="nav-svg__relleno" d="M3.25 19.75c.5-3.4 2.9-5.5 6-5.5s5.5 2.1 6 5.5z" />
      <path d="M15.25 4.9a3.5 3.5 0 0 1 0 6.7M17.5 14.6c1.8.7 2.9 2.4 3.25 5.15" />
    </Base>
  )
}
export function HistoriaClinica({ activo }: Props) {
  return (
    <Base activo={activo}>
      <path className="nav-svg__relleno" d="M7 3.25h6.75l4.75 4.75v11A1.75 1.75 0 0 1 16.75 20.75H7A1.75 1.75 0 0 1 5.25 19V5A1.75 1.75 0 0 1 7 3.25z" />
      <path d="M13.5 3.5V8.25h4.75M9 12.75h6M9 16.25h4" />
    </Base>
  )
}
export function Recetas({ activo }: Props) {
  return (
    <Base activo={activo}>
      <rect className="nav-svg__relleno" x="2.75" y="8.25" width="18.5" height="7.5" rx="3.75" transform="rotate(-45 12 12)" />
      <path d="m9.35 9.35 5.3 5.3" />
    </Base>
  )
}
export function Honorarios({ activo }: Props) {
  return (
    <Base activo={activo}>
      <rect className="nav-svg__relleno" x="2.75" y="6" width="18.5" height="12" rx="2.75" />
      <circle cx="12" cy="12" r="2.5" />
      <path d="M6.25 12h.01M17.75 12h.01" strokeWidth="2.25" />
    </Base>
  )
}
export function Configuracion({ activo }: Props) {
  return (
    <Base activo={activo}>
      <path d="M4 7.5h3M11.5 7.5H20M4 16.5h9M17.5 16.5H20" />
      <circle className="nav-svg__relleno" cx="9.25" cy="7.5" r="2.25" />
      <circle className="nav-svg__relleno" cx="15.25" cy="16.5" r="2.25" />
    </Base>
  )
}
