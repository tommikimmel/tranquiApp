import { useEffect, useRef, useState } from 'react'
import { Icon } from '../components/Icon'
import { EVENTO_AVISO_DEMO, cambiarEscenarioDemo, escenarioDemo, salirDemo } from './modoDemo'
import '../styles/demo.css'

/** Banda fija arriba del panel mientras se está en la demo. */
export default function BandaDemo() {
  const [aviso, setAviso] = useState<string | null>(null)
  const nueva = escenarioDemo() === 'nueva'
  const ref = useRef<HTMLDivElement>(null)

  // Publica el alto real de la banda para correr el header y el menú (ver demo.css).
  useEffect(() => {
    const raiz = document.documentElement
    raiz.classList.add('con-banda-demo')
    const el = ref.current
    const medir = () => { if (el) raiz.style.setProperty('--alto-banda-demo', `${el.offsetHeight}px`) }
    medir()
    const observador = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(medir) : null
    if (el) observador?.observe(el)
    return () => {
      observador?.disconnect()
      raiz.classList.remove('con-banda-demo')
      raiz.style.removeProperty('--alto-banda-demo')
    }
  }, [])

  useEffect(() => {
    let timer: number | undefined
    const alAvisar = (e: Event) => {
      setAviso((e as CustomEvent<string>).detail)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setAviso(null), 6000)
    }
    window.addEventListener(EVENTO_AVISO_DEMO, alAvisar)
    return () => {
      window.removeEventListener(EVENTO_AVISO_DEMO, alAvisar)
      window.clearTimeout(timer)
    }
  }, [])

  return (
    <div ref={ref} className="banda-demo" role="region" aria-label="Demo del panel">
      <div className="banda-demo__fila">
        <p className="banda-demo__texto">
          <span className="banda-demo__icono" aria-hidden="true"><Icon.Eye /></span>
          {nueva ? (
            <>
              <span className="banda-demo__largo">Demo: así queda tu cuenta apenas pagás el plan. Nada de lo que hagas acá se envía ni se guarda.</span>
              <span className="banda-demo__corto">Demo: tu cuenta recién habilitada.</span>
            </>
          ) : (
            <>
              <span className="banda-demo__largo">Estás viendo una demo con datos ficticios. Nada de lo que hagas acá se envía ni se guarda.</span>
              <span className="banda-demo__corto">Demo con datos ficticios. Nada se envía.</span>
            </>
          )}
        </p>
        <div className="banda-demo__acciones">
          <button type="button" className="banda-demo__escenario" onClick={() => cambiarEscenarioDemo(nueva ? 'completa' : 'nueva')}>
            <span className="banda-demo__largo">{nueva ? 'Ver con pacientes' : 'Ver cuenta recién creada'}</span>
            <span className="banda-demo__corto">{nueva ? 'Con pacientes' : 'Cuenta nueva'}</span>
          </button>
          <button type="button" className="banda-demo__crear" onClick={() => salirDemo('/login?registro&profesional')}>
            Crear mi cuenta
          </button>
          <button type="button" className="banda-demo__salir" onClick={() => salirDemo('/')}>
            <span className="banda-demo__largo">Salir de la demo</span>
            <span className="banda-demo__corto">Salir</span>
          </button>
        </div>
      </div>
      <p className="banda-demo__aviso" role="status" aria-live="polite">{aviso}</p>
    </div>
  )
}
