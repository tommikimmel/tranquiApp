function IconClose({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" width={size} height={size} className="icono-en-linea">
      <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  )
}

const formatDateDDMMYYYY = (dateStr?: string) => {
  if (!dateStr) return '';
  if (dateStr.includes('/')) return dateStr;
  const parts = dateStr.trim().split('T')[0].split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return dateStr;
};

// A confirmed (paid) document-only turno isn't waiting on anything scheduled — what matters to
// the patient is whether the médico already sent it. Kept in sync with LandingPage's own
// getTurnoBadge (duplicated rather than shared to keep this extraction self-contained).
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

// "Mis Turnos Reservados" — only real turnos (ocupaAgenda !== false); document-only requests
// (recetas fuera de turno, certificados, informes) live in "Mis Documentos Pendientes" on the
// home page instead, since they have no modalidad/horario to show here.
export default function MisTurnosModal({ appointments, loading, onClose, onCancel }: {
  appointments: any[]
  loading: boolean
  onClose: () => void
  onCancel: (id: number) => void
}) {
  const turnos = appointments.filter(a => a.ocupaAgenda !== false)

  return (
    <div className="app-modal-overlay dialogo-fondo">
      <div className="card app-modal-card u-maxw-600px u-w-100pct u-maxh-85vh u-ovy-auto u-pos-relative u-p-space-6 u-d-flex u-fd-column u-gap-space-4 modal-tarjeta">
        <div className="u-d-flex u-jc-space-between u-ai-center u-bb-1px-solid-color-border u-pb-space-3">
          <h3 className="u-m-0 u-fs-text-lg u-fw-bold">Mis Turnos Reservados</h3>
          <button onClick={onClose} className="btn btn--ghost btn--sm app-modal-close u-fs-16px u-p-4px"><IconClose /></button>
        </div>
        {loading ? (
          <div className="u-ta-center u-p-space-8"><div className="checkout-spinner u-m-auto" /></div>
        ) : turnos.length === 0 ? (
          <p className="u-ta-center u-c-color-text-secondary u-p-space-4">No tenés turnos programados.</p>
        ) : (
          <div className="u-d-flex u-fd-column u-gap-space-3">
            {turnos.map(appt => {
              const isConfirmed = appt.status === 'confirmed';
              return (
                <div key={appt.id} className={`turno-paciente${isConfirmed ? ' turno-paciente--confirmado' : ''}`}>
                  <div className="u-d-flex u-fwr-wrap u-jc-space-between u-ai-center u-gap-space-2">
                    <span className="u-fs-text-xs u-fw-bold u-c-color-text-secondary">
                      {formatDateDDMMYYYY(appt.fecha)} · {appt.horaInicio || appt.hour} hs
                    </span>
                    <div className="u-d-flex u-ai-center u-gap-space-2">
                      {(() => { const b = getTurnoBadge(appt); return (
                        <span className={`u-fs-12px badge ${b.cls}`}>
                          {b.label}
                        </span>
                      ) })()}
                      {appt.status !== 'completed' && (
                        <button
                          className="app-modal-btn u-b-none u-bg-none u-cur-pointer u-c-color-danger u-fs-12px u-fw-bold u-p-0-space-1"
                          onClick={() => onCancel(appt.id)}
                          title="Cancelar Turno"
                        >
                          Cancelar
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="u-fs-text-sm u-fw-bold">
                    Profesional: {appt.patientName}
                  </div>
                  <div className="u-fs-12px u-c-color-text-secondary">
                    Modalidad: {(appt.modalidad ? appt.modalidad === 'ONLINE' : !!appt.meetLink) ? 'Online' : 'Presencial'}
                  </div>
                  {appt.domicilioAtencion && (
                    <div className="u-fs-12px u-c-color-text-secondary u-mt-2px u-d-flex u-fd-column u-gap-4px">
                      <div>Dirección de atención: <strong>{appt.domicilioAtencion}</strong></div>
                      <a
                        href={appt.domicilioLat && appt.domicilioLng
                          ? `https://www.google.com/maps/search/?api=1&query=${appt.domicilioLat},${appt.domicilioLng}`
                          : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(appt.domicilioAtencion)}`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn--ghost btn--sm app-modal-btn u-fs-12px u-p-space-1-space-2 u-w-fit-content u-d-inline-flex u-gap-4px u-ai-center u-b-1px-solid-color-border u-bg-color-surface u-c-color-primary u-fw-bold"
                      >
                        <svg className="u-w-12px u-h-12px" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                          <circle cx="12" cy="10" r="3" />
                        </svg>
                        Ver dirección en Google Maps
                      </a>
                      {appt.domicilioLat != null && appt.domicilioLng != null && (
                        <iframe className="u-b-1px-solid-color-border u-r-radius-md"
                          title={`Ubicación del consultorio - turno ${appt.id}`}
                          width="100%"
                          height="140"
                          loading="lazy"
                          referrerPolicy="no-referrer-when-downgrade"
                          src={`https://www.openstreetmap.org/export/embed.html?bbox=${appt.domicilioLng - 0.006}%2C${appt.domicilioLat - 0.004}%2C${appt.domicilioLng + 0.006}%2C${appt.domicilioLat + 0.004}&layer=mapnik&marker=${appt.domicilioLat}%2C${appt.domicilioLng}`}
                        />
                      )}
                    </div>
                  )}
                  {(appt.modalidad ? appt.modalidad === 'ONLINE' : !!appt.meetLink) && appt.meetLink && isConfirmed && (
                    <a
                      href={appt.meetLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn--primary app-modal-btn u-fs-12px u-p-space-2-space-4 u-w-fit-content u-d-flex u-gap-4px u-ai-center u-mt-space-1"
                    >
                      <svg className="u-w-14px u-h-14px" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polygon points="23 7 16 12 23 17 23 7" /><rect x="1" y="5" width="15" height="14" rx="2" ry="2" /></svg>
                      Unirse a la videollamada
                    </a>
                  )}
                  {(appt.modalidad ? appt.modalidad === 'ONLINE' : false) && !appt.meetLink && isConfirmed && (
                    <span className="u-fs-12px u-c-color-text-secondary u-mt-space-1">
                      El link de la videollamada se está generando. Te avisamos por mail cuando esté listo.
                    </span>
                  )}
                  {!isConfirmed && appt.checkoutUrl && (
                    <a
                      href={appt.checkoutUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn app-modal-btn u-fs-12px u-p-space-2-space-5 u-w-fit-content u-d-flex u-gap-6px u-ai-center u-mt-space-1 u-td-none u-bg-tono-turno u-c-white u-bc-tono-turno u-fw-bold u-r-radius-md u-sh-0-2px-4px-rgba-0-158-227-0_15"
                    >
                      Pagar Turno
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  )
}
