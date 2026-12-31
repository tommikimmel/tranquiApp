import { useState, useEffect, useRef, useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { MAX_MENSAJE, useChat } from '../hooks/useChat'
import { type Patient, usePatients, documentoPaciente, getMissingPatientFields, getInitials, formatDomicilio } from '../hooks/usePatients'
import { calcAge } from '../utils/dashboardHelpers'
import PatientDirectorySidebar from './PatientDirectorySidebar'
import EditPatientModal from './EditPatientModal'
import { useAlert } from '../context/AlertContext'

export default function PatientsView({ onUnreadChatsChange }: { onUnreadChatsChange?: () => void }) {
  const navigate = useNavigate()
  const { showAlert } = useAlert()
  const { patients, loadingPatients, searchQuery, setSearchQuery, filteredPatients, fetchPatients } = usePatients()
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null)
  const [unreadCounts, setUnreadCounts] = useState<Record<number, number>>({})
  const [showEditModal, setShowEditModal] = useState(false)

  const handleMessageReceived = useCallback((msg: any) => {
    if (msg.remitenteId && msg.remitenteId !== selectedPatient?.id) {
      setUnreadCounts((prev) => ({
        ...prev,
        [msg.remitenteId]: (prev[msg.remitenteId] || 0) + 1
      }))
      onUnreadChatsChange?.()
    }
  }, [selectedPatient, onUnreadChatsChange])

  // Chat states
  const { messages, borrador, setBorrador, enviarBorrador, error } = useChat(selectedPatient ? selectedPatient.id : null, handleMessageReceived)
  const messagesEndRef = useRef<HTMLDivElement | null>(null)

  // Initialize unread badge counts once the patient roster is loaded
  useEffect(() => {
    const initialCounts: Record<number, number> = {}
    patients.forEach((p) => {
      if (p.unreadMessagesCount && p.unreadMessagesCount > 0) {
        initialCounts[p.id] = p.unreadMessagesCount
      }
    })
    setUnreadCounts(initialCounts)
  }, [patients])

  // Desde otra sección se puede pedir abrir el chat de un paciente puntual
  // (navigate('/panel/patients', { state: { chatConPacienteId } })), p. ej. "Mensaje" en Documentos solicitados.
  const location = useLocation()
  const chatPedido: number | undefined = (location.state as { chatConPacienteId?: number } | null)?.chatConPacienteId

  // Auto-select: el paciente pedido si vino uno; si no, el chat más reciente.
  useEffect(() => {
    if (!selectedPatient && filteredPatients.length > 0 && !loadingPatients) {
      const pedido = chatPedido != null ? patients.find(p => p.id === chatPedido) : undefined
      setSelectedPatient(pedido ?? filteredPatients[0])
    }
  }, [filteredPatients, selectedPatient, loadingPatients, chatPedido, patients])

  useEffect(() => {
    if (selectedPatient) {
      setTimeout(() => {
        onUnreadChatsChange?.()
      }, 300)
    }
  }, [selectedPatient, onUnreadChatsChange])

  // Scroll chat to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault()
    enviarBorrador()
  }

  const handleSelectPatient = (patient: Patient) => {
    setSelectedPatient(patient)
    setUnreadCounts((prev) => ({ ...prev, [patient.id]: 0 }))
  }

  return (
    <div className="card patients-master-detail" data-selected={selectedPatient ? 'true' : 'false'}>
      <div className="patients-master-detail__sidebar">
        <PatientDirectorySidebar
          title="Mis Pacientes"
          patients={patients}
          filteredPatients={filteredPatients}
          loadingPatients={loadingPatients}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          selectedPatient={selectedPatient}
          onSelectPatient={handleSelectPatient}
          unreadCounts={unreadCounts}
        />
      </div>

      {/* Main Chat Workspace */}
      <div className="patients-master-detail__main">
        {selectedPatient ? (
          <>
            {/* Header: Patient Bio Details */}
            <div className="patients-chat-header">
              <div className="patients-chat-header__row">
                <div className="patients-chat-header__persona">
                  <button
                    type="button"
                    className="patients-master-detail__back"
                    onClick={() => setSelectedPatient(null)}
                    aria-label="Volver al listado de pacientes"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" width="18" height="18" aria-hidden="true">
                      <polyline points="15 18 9 12 15 6" />
                    </svg>
                  </button>
                  <div className="avatar-iniciales">
                    {getInitials(selectedPatient.apellido ? `${selectedPatient.nombre} ${selectedPatient.apellido}` : selectedPatient.nombre)}
                  </div>
                  <div>
                    <h3 className="patients-chat-header__nombre">
                      {selectedPatient.apellido ? `${selectedPatient.nombre} ${selectedPatient.apellido}` : selectedPatient.nombre}
                    </h3>
                    <span className="patients-chat-header__contacto">
                      {selectedPatient.email} · {selectedPatient.telefono || 'Sin teléfono'}
                    </span>
                  </div>
                </div>

                <div className="patients-chat-header__actions">
                  <button
                    type="button"
                    className="btn btn--sm btn--secondary"
                    onClick={() => setShowEditModal(true)}
                    title="Completar DNI, domicilio y obra social — necesarios para emitir recetas electrónicas válidas"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" width="14" height="14" aria-hidden="true">
                      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                    </svg>
                    Editar datos
                  </button>
                  <button
                    type="button"
                    className="btn btn--sm btn--secondary"
                    onClick={() => navigate('/panel/clinical-history', { state: { patientId: selectedPatient.id } })}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" width="14" height="14" aria-hidden="true">
                      <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
                      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
                      <line x1="9" y1="12" x2="15" y2="12" /><line x1="9" y1="16" x2="13" y2="16" />
                    </svg>
                    Historia Clínica
                  </button>
                  <button
                    type="button"
                    className="btn btn--sm btn--primary"
                    onClick={() => navigate('/panel/prescriptions', { state: { patient: selectedPatient, patientId: selectedPatient.id } })}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" width="14" height="14" aria-hidden="true">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                      <polyline points="14 2 14 8 20 8" />
                      <line x1="12" y1="18" x2="12" y2="12" />
                      <line x1="9" y1="15" x2="15" y2="15" />
                    </svg>
                    Emitir Receta
                  </button>
                </div>
              </div>

              {/* Patient metadata panel — grouped into Identidad / Cobertura / Domicilio instead of
                  a single flat strip, and surfacing fields (sexo, edad, CUIL, tipo de documento,
                  domicilio estructurado) that were already fetched but never shown here. */}
              {(() => {
                const age = calcAge(selectedPatient.fechaNacimiento)
                const domicilio = formatDomicilio(selectedPatient)
                const tieneCobertura = !!selectedPatient.obraSocial && selectedPatient.obraSocial.toLowerCase() !== 'particular'
                const fields: { label: string; value: string }[] = [
                  { label: selectedPatient.tipoDocumento || 'DNI', value: documentoPaciente(selectedPatient) || 'No cargado' },
                  ...(selectedPatient.cuil ? [{ label: 'CUIL', value: String(selectedPatient.cuil) }] : []),
                  ...(selectedPatient.sexo ? [{ label: 'Sexo', value: selectedPatient.sexo }] : []),
                  ...(age != null ? [{ label: 'Edad', value: `${age} años` }] : []),
                ]
                const coberturaFields: { label: string; value: string }[] = [
                  { label: 'Obra Social', value: selectedPatient.obraSocial || 'Particular' },
                  ...(tieneCobertura && selectedPatient.numAfiliado && selectedPatient.numAfiliado !== 'N/A'
                    ? [{ label: 'N° Afiliado', value: selectedPatient.numAfiliado }] : []),
                  ...(tieneCobertura && selectedPatient.credencial?.plan
                    ? [{ label: 'Plan', value: selectedPatient.credencial.plan }] : []),
                ]
                return (
                  <div className="patients-master-detail__meta-panel">
                    <div className="patients-master-detail__meta-group">
                      {fields.map(f => (
                        <div key={f.label} className="patients-master-detail__meta-field">
                          <span className="patients-master-detail__meta-label">{f.label}</span>
                          <span className="patients-master-detail__meta-value">{f.value}</span>
                        </div>
                      ))}
                    </div>
                    <div className="patients-master-detail__meta-group">
                      {coberturaFields.map(f => (
                        <div key={f.label} className="patients-master-detail__meta-field">
                          <span className="patients-master-detail__meta-label">{f.label}</span>
                          <span className="patients-master-detail__meta-value">{f.value}</span>
                        </div>
                      ))}
                    </div>
                    <div className="patients-master-detail__meta-field patients-master-detail__meta-field--wide">
                      <span className="patients-master-detail__meta-label">Dirección</span>
                      <span className="patients-master-detail__meta-value">{domicilio || 'No cargada'}</span>
                    </div>
                  </div>
                )
              })()}

              {/* Cartel de Datos Incompletos para el Profesional / Psiquiatra */}
              {(() => {
                const missing = getMissingPatientFields(selectedPatient)
                if (missing.length === 0) return null
                return (
                  <div className="aviso-panel aviso-panel--ambar aviso-panel--arriba" role="status">
                    <div className="aviso-panel__icono">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="16" height="16" aria-hidden="true">
                        <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                        <line x1="12" y1="9" x2="12" y2="13" />
                        <line x1="12" y1="17" x2="12.01" y2="17" />
                      </svg>
                    </div>
                    <div>
                      <strong className="aviso-panel__titulo">
                        Datos Incompletos del Paciente
                      </strong>
                      <span>El perfil del paciente requiere completar los siguientes campos: <strong>{missing.join(', ')}</strong>.</span>
                    </div>
                  </div>
                )
              })()}
            </div>

            {/* Chat */}
            <div className="chat-panel">
              {/* Chat Messages */}
              <div className="chat-panel__mensajes">
                {messages.length === 0 ? (
                  <div className="chat-panel__vacio">
                    No hay mensajes anteriores. ¡Escribí un mensaje para iniciar la conversación!
                  </div>
                ) : (
                  messages.map((msg, index) => {
                    const isMe = msg.remitenteId !== selectedPatient.id
                    return (
                      <div
                        key={msg.id || index}
                        className={`chat-mensaje${isMe ? ' chat-mensaje--mio' : ''}`}
                      >
                        {msg.contenido}
                      </div>
                    )
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Chat Input */}
              {error && <p className="form-error chat-error" role="alert">{error}</p>}
              <form
                onSubmit={handleSendChat}
                className="chat-panel__form"
              >
                <input
                  type="text"
                  value={borrador}
                  onChange={(e) => setBorrador(e.target.value)}
                  maxLength={MAX_MENSAJE}
                  placeholder="Escribí un mensaje..."
                  aria-label="Mensaje"
                  className="form-input chat-panel__input"
                />
                <button type="submit" className="btn btn--primary">Enviar</button>
              </form>
            </div>
          </>
        ) : (
          <div className="estado-vacio-panel">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" width="48" height="48" aria-hidden="true">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" />
            </svg>
            <h3>
              Chat con Pacientes
            </h3>
            <p>
              Seleccioná un paciente del directorio para chatear con él.
            </p>
          </div>
        )}
      </div>

      {showEditModal && selectedPatient && (
        <EditPatientModal
          patient={selectedPatient}
          onClose={() => setShowEditModal(false)}
          onSaved={(updated) => {
            setSelectedPatient(updated)
            setShowEditModal(false)
            showAlert('Datos del paciente actualizados.', 'success')
            fetchPatients()
          }}
        />
      )}
    </div>
  )
}
