import { useNavigate } from 'react-router-dom'
import { useDocumentTitle } from '../hooks/useDocumentTitle'

export default function NotFoundView({ currentUser }: { currentUser?: any }) {
  useDocumentTitle('Página no encontrada — Tranqui')
  const navigate = useNavigate()

  return (
    <div className="u-minh-100vh u-d-flex u-fd-column u-bg-var---color-bg-neutral-50 u-c-var---color-text-primary-neutral-800 u-ff-var---font-body-system-ui-sans-serif">
      {/* Header */}
      <header className="u-p-space-4-space-8 u-bb-1px-solid-var---color-border-neutral-200 u-d-flex u-ai-center u-jc-space-between u-bg-var---color-surface-neutral-0">
        <button className="u-b-none u-bg-none u-ff-var---font-heading-serif u-fs-var---text-xl-20px u-fw-bold u-c-var---color-primary-green-500 u-cur-pointer u-p-0"
          onClick={() => navigate('/')}
        >
          tranqui
        </button>
        <button
          className="btn btn--sm btn--secondary"
          onClick={() => navigate(currentUser ? '/panel' : '/login')}
        >
          {currentUser ? 'Ir a mi Panel' : 'Iniciar Sesión'}
        </button>
      </header>

      {/* 404 Body */}
      <main className="u-flex-1 u-d-flex u-ai-center u-jc-center u-p-space-8-space-4 u-ta-center">
        <div className="u-maxw-520px u-w-100pct u-bg-var---color-surface-neutral-0 u-b-1px-solid-var---color-border-neutral-200 u-r-var---radius-xl-16px u-p-space-8-space-6 u-sh-var---shadow-md-0-4px-6px--1px-rgba-0-0- u-d-flex u-fd-column u-ai-center u-gap-space-4">
          {/* 404 Badge & Graphic */}
          <div className="u-pos-relative">
            <div className="no-encontrado__cifra">
              404
            </div>
            <div className="u-w-48px u-h-48px u-r-50pct u-bg-rgba-0-166-80-0_1 u-d-flex u-ai-center u-jc-center u-c-var---color-primary-green-500 u-m-12px-auto-0">
              <svg className="u-w-26px u-h-26px" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <path d="M16 16s-1.5-2-4-2-4 2-4 2" />
                <line x1="9" y1="9" x2="9.01" y2="9" />
                <line x1="15" y1="9" x2="15.01" y2="9" />
              </svg>
            </div>
          </div>

          <h1 className="u-ff-var---font-heading-serif u-fs-var---text-2xl-24px u-fw-bold u-m-0 u-c-var---color-text-primary-neutral-800">
            Página no encontrada
          </h1>

          <p className="u-fs-var---text-sm-14px u-c-var---color-text-secondary-neutral-500 u-m-0 u-lh-1_6">
            La dirección web que ingresaste no existe, ha sido movida o la ruta especificada es incorrecta.
          </p>

          {/* Buttons */}
          <div className="u-d-flex u-gap-space-3 u-mt-space-4 u-w-100pct u-jc-center u-fwr-wrap">
            <button
              type="button"
              className="btn btn--primary u-p-10px-20px u-minw-160px"
              onClick={() => navigate('/')}
            >
              Volver al Inicio
            </button>

            {currentUser && (
              <button
                type="button"
                className="btn btn--secondary u-p-10px-20px u-minw-160px"
                onClick={() => navigate('/panel')}
              >
                Ir a Mi Panel
              </button>
            )}
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="u-p-space-4 u-ta-center u-fs-var---text-xs-12px u-c-var---color-text-secondary-neutral-400 u-bt-1px-solid-var---color-border-neutral-50">
        © {new Date().getFullYear()} Tranqui App. Todos los derechos reservados.
      </footer>
    </div>
  )
}
