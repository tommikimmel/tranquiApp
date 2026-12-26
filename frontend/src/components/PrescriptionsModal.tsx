import { useState } from 'react'
import { Icon } from './Icon'
import { openOfficialPrescriptionPdf } from '../utils/pdfGenerator'
import { useAlert } from '../context/AlertContext'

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

// "Mis Recetas Médicas" — list + detail view for the patient's own recetas electrónicas (QBI2).
// `selectedPrescriptionDetail` is local to this modal (resets naturally on unmount when the
// modal closes) rather than lifted to LandingPage, since nothing outside this view needs it.
export default function PrescriptionsModal({ prescriptions, onClose }: {
  prescriptions: any[]
  onClose: () => void
}) {
  const { showAlert } = useAlert()
  const [selectedPrescriptionDetail, setSelectedPrescriptionDetail] = useState<any | null>(null)

  const handleViewPdf = (rx: any) =>
    openOfficialPrescriptionPdf(rx, () => showAlert('Esta receta todavía no tiene el documento oficial de QBI2/Innovamed disponible. Contactá a tu médico.', 'error'))

  return (
    <div className="dialogo-fondo">
      <div className="card mobile-modal-card u-maxw-650px u-w-100pct u-maxh-85vh u-ovy-auto u-pos-relative u-p-space-6 u-d-flex u-fd-column u-gap-space-4 modal-tarjeta">
        <div className="u-d-flex u-jc-space-between u-ai-center u-bb-1px-solid-color-border u-pb-space-3">
          <h3 className="u-m-0 u-fs-text-lg u-fw-bold">Mis Recetas Médicas</h3>
          <button onClick={onClose} className="btn btn--ghost btn--sm mobile-modal-close u-fs-16px u-p-4px"><IconClose /></button>
        </div>

        {selectedPrescriptionDetail ? (
          <div className="u-d-flex u-fd-column u-gap-space-4">
            <button
              className="btn btn--ghost btn--sm u-as-flex-start"
              onClick={() => setSelectedPrescriptionDetail(null)}
            >
              <Icon.ArrowLeft /> Volver al listado
            </button>
            <div className="u-p-space-4 u-bg-neutral-50 u-r-radius-md u-b-1px-solid-color-border">
              <div className="u-fs-text-xs u-c-color-text-secondary u-mb-space-2">
                Emisión: {formatDateDDMMYYYY(selectedPrescriptionDetail.fechaEmision || selectedPrescriptionDetail.fecha)}
              </div>
              <h4 className="u-m-0-0-space-1 u-c-color-primary">
                Médico Prescriptor: {selectedPrescriptionDetail.medico ? `${selectedPrescriptionDetail.medico.nombre} ${selectedPrescriptionDetail.medico.apellido || ''}` : 'Médico Tratante'}
              </h4>
              {selectedPrescriptionDetail.medico?.matricula && (
                <div className="u-fs-text-xs u-c-color-text-secondary u-mb-space-3">
                  Matrícula: {selectedPrescriptionDetail.medico.matricula}
                </div>
              )}

              {selectedPrescriptionDetail.diagnostico && (
                <div className="u-mb-space-3">
                  <strong>Diagnóstico (CIE-10):</strong>
                  <div className="u-fs-text-sm">{selectedPrescriptionDetail.diagnostico}</div>
                </div>
              )}

              <div className="u-mb-space-3">
                <strong>Medicación prescrita:</strong>
                <pre className="u-ff-inherit u-ws-pre-wrap u-bg-neutral-0 u-p-space-3 u-r-radius-sm u-b-1px-solid-color-border u-mt-4px u-fs-text-sm">
                  {selectedPrescriptionDetail.medicamentos}
                </pre>
              </div>

              {selectedPrescriptionDetail.indicaciones && (
                <div className="u-mb-space-3">
                  <strong>Indicaciones para el paciente:</strong>
                  <div className="u-fs-text-sm u-c-color-text-secondary u-mt-2px">
                    {selectedPrescriptionDetail.indicaciones}
                  </div>
                </div>
              )}

              <button
                className="btn btn--primary btn--sm u-mt-space-2 u-d-inline-flex u-ai-center u-gap-6px"
                onClick={() => handleViewPdf(selectedPrescriptionDetail)}
              >
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                  <line x1="12" y1="18" x2="12" y2="12" />
                  <polyline points="9 15 12 18 15 15" />
                </svg>
                Ver PDF oficial de Receta
              </button>
              {selectedPrescriptionDetail.pdfUrl && (
                <div className="u-fs-12px u-c-color-text-secondary u-mt-space-2 u-wb-break-all">
                  <strong>Link del documento (QBI2/Innovamed):</strong>{' '}
                  <a className="u-c-color-primary" href={selectedPrescriptionDetail.pdfUrl} target="_blank" rel="noopener noreferrer">
                    {selectedPrescriptionDetail.pdfUrl}
                  </a>
                </div>
              )}
            </div>
          </div>
        ) : prescriptions.length > 0 ? (
          <div className="u-d-flex u-fd-column u-gap-space-3">
            {prescriptions.map((rx, idx) => (
              <div className="u-p-space-4 u-b-1px-solid-color-border u-r-radius-md u-d-flex u-fd-column u-gap-space-2" key={rx.id || idx}>
                <div className="u-d-flex u-jc-space-between u-ai-center">
                  <strong className="u-fs-text-sm u-c-color-primary">
                    {rx.medico ? `${rx.medico.nombre} ${rx.medico.apellido || ''}` : 'Receta Médica'}
                  </strong>
                  <span className="u-fs-text-xs u-c-color-text-secondary">
                    {formatDateDDMMYYYY(rx.fechaEmision || rx.fecha)}
                  </span>
                </div>
                <div className="texto-dos-lineas">
                  {rx.medicamentos}
                </div>
                <div className="u-d-flex u-gap-space-2 u-mt-space-2">
                  <button
                    className="btn btn--secondary btn--sm u-d-inline-flex u-ai-center u-gap-6px"
                    onClick={() => setSelectedPrescriptionDetail(rx)}
                  >
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                    Ver detalle
                  </button>
                  <button
                    className="btn btn--ghost btn--sm u-d-inline-flex u-ai-center u-gap-6px"
                    onClick={() => handleViewPdf(rx)}
                  >
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                      <polyline points="14 2 14 8 20 8" />
                      <line x1="12" y1="18" x2="12" y2="12" />
                      <polyline points="9 15 12 18 15 15" />
                    </svg>
                    Ver PDF oficial
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="u-ta-center u-c-color-text-secondary u-p-space-6">
            No tenés recetas médicas registradas actualmente.
          </p>
        )}
      </div>
    </div>
  )
}
