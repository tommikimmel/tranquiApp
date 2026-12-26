import { useEffect } from 'react'
import { entrarDemo, type EscenarioDemo } from './modoDemo'

/** /demo y /demo/nueva: enlaces para compartir que entran directo a la demo del panel. */
export default function EntrarDemo({ escenario = 'completa' }: { escenario?: EscenarioDemo }) {
  useEffect(() => { entrarDemo('/panel', escenario) }, [escenario])
  return <p style={{ padding: '48px 16px', textAlign: 'center' }}>Abriendo la demo…</p>
}
