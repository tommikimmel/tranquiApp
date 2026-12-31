const formatDateDDMMYYYY = (dateStr?: string) => {
  if (!dateStr) return '';
  if (dateStr.includes('/')) return dateStr;
  const parts = dateStr.trim().split('T')[0].split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return dateStr;
};

// Patient-side "are you sure?" before cancelling a turno — warns about the 48hs refund policy
// up front so it's never a surprise after confirming. Split out of LandingPage.tsx purely for
// componentization; not lazy-loaded since it depends on no heavy libraries.
export default function CancelTurnoConfirmModal({ appt, onClose, onConfirm }: {
  appt: { patientName: string; fecha: string; hour: string; horaInicio?: string; type: string; status: string }
  onClose: () => void
  onConfirm: () => void
}) {
  // Same 48hs rule enforced server-side in ReembolsoService — computed here purely to warn the
  // patient *before* they confirm, so "no cambia nada en mi plata" doesn't come as a surprise
  // after the fact. `status === 'confirmed'` is the reliable signal the turno was actually paid
  // (PagoWebhookHandler only sets CONFIRMADO after approval).
  const wasPaid = appt.status === 'confirmed'
  let hoursUntilAppt: number | null = null
  if (appt.fecha && appt.hour) {
    const [y, m, d] = appt.fecha.split('-').map(Number)
    const timeStr = appt.horaInicio || `${appt.hour}:00`
    const [hh, mm] = timeStr.split(':').map(Number)
    const apptDate = new Date(y, (m || 1) - 1, d, hh || 0, mm || 0)
    hoursUntilAppt = (apptDate.getTime() - Date.now()) / (1000 * 60 * 60)
  }
  const within48h = hoursUntilAppt !== null && hoursUntilAppt < 48

  return (
    <div className="app-modal-overlay dialogo-fondo--arriba dialogo-fondo">
      <div className="card app-modal-card u-maxw-420px u-w-100pct u-p-space-6 u-d-flex u-fd-column u-gap-space-4 u-ta-center modal-tarjeta">
        <div className="u-w-56px u-h-56px u-r-50pct u-bg-rgba-239-68-68-0_1 u-c-color-danger u-d-flex u-ai-center u-jc-center u-m-0-auto-space-2">
          <svg className="u-w-28px u-h-28px" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
            <line x1="12" y1="9" x2="12" y2="13" />
            <line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
        </div>

        <div>
          <h3 className="u-m-0 u-fs-text-lg u-fw-bold u-c-color-text-primary">
            ¿Cancelar este turno?
          </h3>
          <p className="u-m-space-2-0-0 u-fs-text-sm u-c-color-text-secondary u-lh-1_4">
            Esta acción no se puede deshacer.
          </p>
        </div>

        <div className="u-bg-neutral-50 u-p-space-3-space-4 u-r-radius-md u-b-1px-solid-color-border u-ta-left u-fs-text-sm u-d-flex u-fd-column u-gap-4px">
          <div><strong>Profesional:</strong> {appt.patientName}</div>
          <div><strong>Fecha:</strong> {formatDateDDMMYYYY(appt.fecha)}</div>
          <div><strong>Horario:</strong> {appt.horaInicio || appt.hour} hs</div>
          <div><strong>Modalidad:</strong> {appt.type}</div>
        </div>

        {wasPaid && (
          <div className={`aviso-panel aviso-panel--izquierda ${within48h ? 'aviso-panel--rojo' : 'aviso-panel--verde'}`}>
            {within48h
              ? <><strong>No corresponde reembolso:</strong> este turno es en menos de 48 horas, así que según la política de cancelación tu pago no se devuelve automáticamente.</>
              : <><strong>Se te reembolsará el pago:</strong> como faltan más de 48 horas para el turno, el dinero se devuelve automáticamente a tu medio de pago original al confirmar la cancelación.</>}
          </div>
        )}

        <div className="app-modal-actions u-d-flex u-gap-space-3 u-mt-space-3">
          <button
            type="button"
            className="btn btn--secondary app-modal-btn u-flex-1 u-h-42px u-jc-center"
            onClick={onClose}
          >
            No, mantener
          </button>
          <button
            type="button"
            className="btn btn--danger app-modal-btn u-flex-1 u-h-42px u-jc-center"
            onClick={onConfirm}
          >
            Sí, cancelar
          </button>
        </div>
      </div>
    </div>
  )
}
