import { useEffect, useRef } from 'react'
import { usarEstaPestana } from '../utils/pestanaUnica'

/** Tapa la pestaña que dejó de ser la activa. Es un <dialog> modal: queda sobre todo y nada de atrás recibe foco. */
export default function PestanaBloqueada() {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal?.() }, [])

  return (
    <dialog
      ref={ref}
      className="dialogo pestana-bloqueada"
      aria-labelledby="pestana-bloqueada-titulo"
      onCancel={(e) => e.preventDefault()}
      onClose={() => ref.current?.showModal?.()}
    >
      <h2 id="pestana-bloqueada-titulo" className="pestana-bloqueada__titulo">Tranqui está abierto en otra pestaña</h2>
      <p className="pestana-bloqueada__texto">Por seguridad, tu cuenta se usa en una sola pestaña a la vez. Lo que tenías acá sigue como lo dejaste.</p>
      <button type="button" className="btn btn--primary u-w-100pct" onClick={usarEstaPestana}>Usar acá</button>
    </dialog>
  )
}
