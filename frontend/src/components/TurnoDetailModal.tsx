import { formatDetalleDomicilio } from '../utils/dashboardHelpers'

function IconClose({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" width={size} height={size} className="icono-en-linea">
      <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  )
}

function IconCalendar({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" width={size} height={size} className="icono-en-linea">
      <rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  )
}

function IconLocationPin({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" width={size} height={size} className="icono-en-linea">
      <path d="M12 21s-7-6.1-7-11a7 7 0 0 1 14 0c0 4.9-7 11-7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  )
}

function IconVideoCam({ size = 15 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" width={size} height={size} className="icono-en-linea">
      <rect x="2" y="6" width="14" height="12" rx="2" />
      <path d="M16 10l6-3v10l-6-3" />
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

// Opened by clicking a row in "Mis Próximos Turnos" / "Mis Documentos Pendientes" on the home
// page. Handles both a real turno and a document-only one (recetas fuera de turno, certificados,
// informes) — those have no modalidad/horario/domicilio, only a booking timestamp.
export default function TurnoDetailModal({ appt, onClose, onCancel }: {
  appt: any
  onClose: () => void
  onCancel: (id: number) => void
}) {
  const isConfirmed = appt.status === 'confirmed';
  const isDocumentOnly = appt.ocupaAgenda === false;
  const isOnline = appt.modalidad ? appt.modalidad === 'ONLINE' : !!appt.meetLink;
  const detalleDomicilio = formatDetalleDomicilio(appt);

  return (
    <div
      className="app-modal-overlay dialogo-fondo"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="card app-modal-card u-maxw-480px u-w-100pct u-maxh-85vh u-ovy-auto u-pos-relative u-p-space-6 u-d-flex u-fd-column u-gap-space-4 modal-tarjeta">
        <div className="u-d-flex u-jc-space-between u-ai-center u-bb-1px-solid-color-border u-pb-space-3">
          <h3 className="u-m-0 u-fs-text-lg u-fw-bold">Detalle del turno</h3>
          <button onClick={onClose} className="btn btn--ghost btn--sm app-modal-close u-fs-16px u-p-4px"><IconClose /></button>
        </div>

        <div className="u-d-flex u-fd-column u-gap-space-3">
          <div className="u-d-flex u-ai-center u-gap-space-2">
            <span className="u-c-color-text-secondary"><IconCalendar size={18} /></span>
            <span className="u-fs-text-md u-fw-bold">
              {isDocumentOnly ? `Solicitado el ${formatDateDDMMYYYY(appt.fecha)}` : `${formatDateDDMMYYYY(appt.fecha)} · ${appt.horaInicio || appt.hour} hs`}
            </span>
            {(() => { const b = getTurnoBadge(appt); return (
              <span className={`u-fs-12px u-ml-auto badge ${b.cls}`}>
                {b.label}
              </span>
            ) })()}
          </div>

          <div className="u-fs-text-sm">
            <div>Profesional: <strong>{appt.patientName}</strong></div>
            <div className="u-c-color-text-secondary u-mt-2px">{appt.type}</div>
            {!isDocumentOnly && (
              <div className="u-c-color-text-secondary u-mt-2px">
                Modalidad: {isOnline ? 'Online (videollamada)' : 'Presencial'}
              </div>
            )}
          </div>

          {!isDocumentOnly && !isOnline && appt.domicilioAtencion && (
            <div className="u-d-flex u-fd-column u-gap-8px">
              <div className="u-fs-text-sm">
                <div>Dirección de atención: <strong>{appt.domicilioAtencion}</strong></div>
                {detalleDomicilio && (
                  <div className="u-fs-text-xs u-c-color-text-secondary u-mt-2px">{detalleDomicilio}</div>
                )}
              </div>
              <a
                href={appt.domicilioLat && appt.domicilioLng
                  ? `https://www.google.com/maps/search/?api=1&query=${appt.domicilioLat},${appt.domicilioLng}`
                  : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(appt.domicilioAtencion)}`
                }
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn--ghost btn--sm app-modal-btn u-fs-12px u-p-space-1-space-2 u-w-fit-content u-d-inline-flex u-gap-4px u-ai-center u-b-1px-solid-color-border u-bg-color-surface u-c-color-primary u-fw-bold"
              >
                <IconLocationPin size={13} />
                Ver dirección en Google Maps
              </a>
              {appt.domicilioLat != null && appt.domicilioLng != null && (
                <iframe className="u-b-1px-solid-color-border u-r-radius-md"
                  title={`Ubicación del consultorio - turno ${appt.id}`}
                  width="100%"
                  height="180"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  src={`https://www.openstreetmap.org/export/embed.html?bbox=${appt.domicilioLng - 0.006}%2C${appt.domicilioLat - 0.004}%2C${appt.domicilioLng + 0.006}%2C${appt.domicilioLat + 0.004}&layer=mapnik&marker=${appt.domicilioLat}%2C${appt.domicilioLng}`}
                />
              )}
            </div>
          )}

          {!isDocumentOnly && isOnline && appt.meetLink && isConfirmed && (
            <a
              href={appt.meetLink}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn--primary app-modal-btn u-fs-13px u-p-space-2-space-4 u-w-fit-content u-d-flex u-gap-6px u-ai-center"
            >
              <IconVideoCam size={15} /> Unirse a la videollamada
            </a>
          )}

          {appt.checkoutUrl && !isConfirmed && (
            <a
              href={appt.checkoutUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn app-modal-btn u-fs-13px u-p-space-2-space-5 u-w-fit-content u-d-flex u-gap-6px u-ai-center u-td-none u-bg-tono-turno u-c-white u-bc-tono-turno u-fw-bold u-r-radius-md"
            >
              {isDocumentOnly ? 'Pagar' : (appt.type === 'Copago OSDE' || appt.type === 'Obra Social' ? 'Pagar Copago' : 'Pagar Consulta')}
            </a>
          )}

          {appt.status !== 'completed' && (
            <button
              className="app-modal-btn u-bg-transparent u-b-1px-solid-color-border u-c-color-danger u-fs-text-xs u-fw-600 u-p-8px-14px u-r-radius-md u-cur-pointer u-w-fit-content"
              onClick={() => { onClose(); onCancel(appt.id) }}
            >
              Cancelar turno
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
