import { useEffect, useRef, useState } from 'react'
import { type Patient, documentoPaciente, getInitials } from '../hooks/usePatients'

// Search-first patient finder used only by ClinicalHistoryView: a single input
// (name or DNI) with a live autocomplete dropdown of matches. Nothing is shown
// until the user explicitly clicks a result — no auto-navigation on typing.
// Distinct from PatientDirectorySidebar (the always-visible full list used by
// PatientsView), which stays untouched. They share only the initials helper
// from usePatients.ts.
export default function PatientSearchBar({
  compact = false,
  placeholder = 'Buscar paciente por nombre o DNI...',
  patients,
  filteredPatients,
  loadingPatients,
  searchQuery,
  onSearchQueryChange,
  selectedPatient,
  onSelectPatient,
}: {
  compact?: boolean
  placeholder?: string
  patients: Patient[]
  filteredPatients: Patient[]
  loadingPatients: boolean
  searchQuery: string
  onSearchQueryChange: (q: string) => void
  selectedPatient: Patient | null
  onSelectPatient: (p: Patient) => void
}) {
  const [isFocused, setIsFocused] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  // Close the dropdown on outside click.
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsFocused(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const trimmedQuery = searchQuery.trim()
  const showDropdown = isFocused && trimmedQuery !== ''

  const handleSelect = (patient: Patient) => {
    onSelectPatient(patient)
    onSearchQueryChange('')
    setIsFocused(false)
  }

  return (
    // `width: 100%` (rather than a hard-coded compact px width) with maxWidth keeps this from
    // overflowing its container on narrow phones (~360px) where a fixed 360px box wouldn't fit
    // beside its own padding/margins.
    <div ref={containerRef} className={`buscador-pacientes${compact ? ' buscador-pacientes--compacto' : ''}`}>
      <div className="u-pos-relative">
        <svg className="u-w-16px u-h-16px u-pos-absolute u-left-space-3 u-top-50pct u-tf-translateY--50pct u-c-color-text-secondary u-pe-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        <input
          type="text"
          placeholder={placeholder}
          value={searchQuery}
          onChange={(e) => onSearchQueryChange(e.target.value)}
          onFocus={() => setIsFocused(true)}
          className="form-input patient-search-input buscador-pacientes__input"
          aria-label={placeholder}
        />
      </div>

      {showDropdown && (
        <div className="buscador-pacientes__lista">
          {loadingPatients ? (
            <div className="u-p-space-4 u-ta-center u-c-color-text-secondary u-fs-text-xs">
              Cargando pacientes...
            </div>
          ) : patients.length === 0 ? (
            <div className="u-p-space-4 u-ta-center u-c-color-text-secondary u-fs-text-xs">
              No hay pacientes cargados.
            </div>
          ) : filteredPatients.length === 0 ? (
            <div className="u-p-space-4 u-ta-center u-c-color-text-secondary u-fs-text-xs">
              No se encontraron pacientes.
            </div>
          ) : (
            filteredPatients.map((patient) => {
              const isSelected = selectedPatient?.id === patient.id
              const isHighPriority = patient.prioridadClinica === 'PRIORIDAD_ALTA'
              return (
                <button
                  type="button"
                  key={patient.id}
                  onClick={() => handleSelect(patient)}
                  aria-pressed={isSelected}
                  className={`buscador-pacientes__fila${isSelected ? ' buscador-pacientes__fila--activa' : ''}`}
                >
                  <div className={`buscador-pacientes__avatar${isHighPriority ? ' buscador-pacientes__avatar--urgente' : ''}`}>
                    {getInitials(patient.nombre)}
                  </div>
                  <div className="u-flex-1 u-minw-0">
                    <div className="u-fs-text-sm u-fw-font-weight-semi u-c-color-text-primary u-ws-nowrap u-ov-hidden u-tov-ellipsis">
                      {patient.nombre}
                      {isHighPriority && (
                        <span className="pildora pildora--ambar u-ml-space-2">
                          Urgente
                        </span>
                      )}
                    </div>
                    <div className="u-d-flex u-gap-space-2 u-fs-12px u-c-color-text-secondary">
                      <span>DNI: {documentoPaciente(patient) || 'No cargado'}</span>
                      <span>·</span>
                      <span>Última visita: {patient.ultimaVisita || 'Ninguna'}</span>
                    </div>
                  </div>
                </button>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}
