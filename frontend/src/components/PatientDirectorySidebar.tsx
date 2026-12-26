import { type Patient, getInitials } from '../hooks/usePatients'

// Patient directory sidebar: search by nombre/email/dni + selectable list.
// Shared between PatientsView (chat) and ClinicalHistoryView (ficha/seguimiento/informes)
// so both entry points list/search patients identically.
export default function PatientDirectorySidebar({
  title = 'Mis Pacientes',
  searchPlaceholder = 'Buscar por nombre, email, DNI...',
  patients,
  filteredPatients,
  loadingPatients,
  searchQuery,
  onSearchQueryChange,
  selectedPatient,
  onSelectPatient,
  unreadCounts,
}: {
  title?: string
  searchPlaceholder?: string
  patients: Patient[]
  filteredPatients: Patient[]
  loadingPatients: boolean
  searchQuery: string
  onSearchQueryChange: (q: string) => void
  selectedPatient: Patient | null
  onSelectPatient: (p: Patient) => void
  unreadCounts?: Record<number, number>
}) {
  return (
    <div className="directorio">
      <div className="directorio__cabecera">
        <div className="directorio__titulo">
          {title}
        </div>
        <input
          type="text"
          className="patient-directory-search-input"
          placeholder={searchPlaceholder}
          value={searchQuery}
          onChange={(e) => onSearchQueryChange(e.target.value)}
          aria-label={searchPlaceholder}
        />
      </div>

      <div className="directorio__lista">
        {loadingPatients ? (
          <div className="directorio__estado" role="status">
            <div className="checkout-spinner" />
            Cargando pacientes...
          </div>
        ) : filteredPatients.length === 0 ? (
          <div className="directorio__estado">
            No se encontraron pacientes.
          </div>
        ) : (
          filteredPatients.map((patient) => {
            const isSelected = selectedPatient?.id === patient.id
            const isHighPriority = patient.prioridadClinica === 'PRIORIDAD_ALTA'
            const unread = unreadCounts?.[patient.id] || 0

            return (
              <button
                type="button"
                key={patient.id}
                onClick={() => onSelectPatient(patient)}
                aria-pressed={isSelected}
                className={`directorio__fila${isSelected ? ' directorio__fila--activa' : ''}`}
              >
                <div className={`directorio__avatar${isHighPriority ? ' directorio__avatar--urgente' : ''}`}>
                  {getInitials(patient.nombre)}
                </div>
                <div className="directorio__info">
                  <div className="directorio__nombre-fila">
                    <span className="directorio__nombre">{patient.nombre}</span>
                    {unread > 0 && (
                      <span className="contador-rojo">
                        {unread}
                      </span>
                    )}
                  </div>
                  <div className="directorio__meta">
                    {patient.sinTurno && (
                      <span className="pildora">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="10" height="10" aria-hidden="true">
                          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                        </svg>
                        Sin Turno
                      </span>
                    )}
                    {isHighPriority && (
                      <span className="pildora pildora--rojo">
                        Urgente
                      </span>
                    )}
                    <span className="directorio__ultima">
                      Última: {patient.ultimaVisita || 'Ninguna'}
                    </span>
                  </div>
                </div>
              </button>
            )
          })
        )}
      </div>
    </div>
  )
}
