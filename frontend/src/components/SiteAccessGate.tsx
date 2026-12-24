import { useEffect, useState, type ReactNode, type FormEvent } from 'react'
import { api } from '../api/api'

// Temporary site-wide password gate ("por el momento... para que clientes externos no accedan a
// la página"). Wraps the whole app in main.tsx so nothing — landing page, login, dashboard —
// renders until the visitor's browser has the SITE-ACCESS cookie the backend's SiteAccessFilter
// checks on every request. If SITE_ACCESS_PASSWORD isn't set on the backend, /estado always
// reports autorizado:true and this component just renders children immediately.
export default function SiteAccessGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<'checking' | 'locked' | 'unlocked'>('checking')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    api.getSiteAccessStatus()
      .then((res: any) => setStatus(res?.autorizado ? 'unlocked' : 'locked'))
      .catch(() => setStatus('locked'))
  }, [])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!password.trim() || submitting) return
    setSubmitting(true)
    setError('')
    try {
      await api.verificarSiteAccess(password.trim())
      setStatus('unlocked')
    } catch {
      setError('Contraseña incorrecta.')
    } finally {
      setSubmitting(false)
    }
  }

  if (status === 'unlocked') return <>{children}</>

  if (status === 'checking') {
    return (
      <div className="u-minh-100vh u-d-flex u-ai-center u-jc-center u-bg-neutral-50">
        <div className="checkout-spinner" />
      </div>
    )
  }

  return (
    <div className="u-minh-100vh u-d-flex u-ai-center u-jc-center u-bg-neutral-50 u-p-24px">
      <form
        onSubmit={handleSubmit}
        className="site-access-card u-w-100pct u-maxw-360px u-bg-neutral-0 u-b-1px-solid-neutral-200 u-r-12px u-sh-0-4px-16px-rgba-0-0-0-0_06 u-p-32px-28px u-d-flex u-fd-column u-gap-16px u-ta-center"
      >
        <img className="u-w-40px u-h-40px u-m-0-auto" src="/tranqui-icon.png" alt="" aria-hidden="true" />
        <div>
          <h1 className="u-m-0 u-fs-18px u-fw-700 u-c-neutral-800">Acceso restringido</h1>
          <p className="u-m-6px-0-0 u-fs-13px u-c-neutral-500">
            Este sitio está temporalmente disponible solo para personas autorizadas.
          </p>
        </div>
        <input className="u-p-10px-14px u-r-8px u-b-1_5px-solid-neutral-200 u-fs-14px u-ol-none"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Contraseña de acceso"
          autoFocus
        />
        {error && <p className="u-m-0 u-fs-13px u-c-color-error">{error}</p>}
        <button
          type="submit"
          disabled={submitting || !password.trim()}
          className="btn btn--primary u-w-100pct u-jc-center"
        >
          {submitting ? 'Verificando...' : 'Ingresar'}
        </button>
      </form>
    </div>
  )
}
