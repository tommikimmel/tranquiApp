import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { api } from '../api/api'
import { decidirMedicion, decisionMedicion, seMide } from '../utils/embudo'

const CLAVE_CERRADO = 'tranqui_aviso_analisis'

function cerradoAntes() {
  try { return localStorage.getItem(CLAVE_CERRADO) === '1' } catch { return false }
}

/** Ofrece el permiso de análisis a quien ya tenía cuenta y nunca decidió. Se cierra y no vuelve en este navegador. */
function AvisoPermisoAnalisis({ esProfesional, onCerrar }: { esProfesional: boolean; onCerrar: () => void }) {
  return (
    <section className="aviso-sitio" aria-label="Permiso para estadísticas">
      <p>
        ¿Nos dejás usar los datos de tus turnos para estadísticas? Es opcional: lo elegís en{' '}
        <Link to={esProfesional ? '/panel/settings' : '/mi-cuenta'} onClick={onCerrar}>{esProfesional ? 'Configuración, Avisos y privacidad' : 'Mi Cuenta'}</Link>.
      </p>
      <button type="button" className="btn btn--secondary btn--sm" onClick={onCerrar}>Cerrar</button>
    </section>
  )
}

/** Los avisos del embudo, de a uno: el permiso de análisis de la cuenta y la medición de la navegación. */
export default function AvisosEmbudo({ usuario }: { usuario: { id?: number; rol?: string } | null }) {
  const { pathname } = useLocation()
  const [decidio, setDecidio] = useState(() => decisionMedicion() !== null)
  const [cerrado, setCerrado] = useState(cerradoAntes)
  // La cuenta que nunca decidió: si entra otra, no vale.
  const [sinDecidir, setSinDecidir] = useState<number>()
  const usuarioId = usuario?.id
  const preguntar = !cerrado && (usuario?.rol === 'PACIENTE' || usuario?.rol === 'PSIQUIATRA')

  useEffect(() => {
    if (!preguntar) return
    let vigente = true
    api.obtenerPermisoAnalisis().then((r) => { if (vigente && r.acepta === null) setSinDecidir(usuarioId) }).catch(() => { /* no se ofrece */ })
    return () => { vigente = false }
  }, [preguntar, usuarioId])

  if (preguntar && usuarioId && sinDecidir === usuarioId && pathname !== '/mi-cuenta') {
    return (
      <AvisoPermisoAnalisis
        esProfesional={usuario?.rol === 'PSIQUIATRA'}
        onCerrar={() => {
          try { localStorage.setItem(CLAVE_CERRADO, '1') } catch { /* vale hasta recargar */ }
          setCerrado(true)
        }}
      />
    )
  }
  if (decidio || !seMide(usuario)) return null

  const decidir = (acepta: boolean) => { decidirMedicion(acepta); setDecidio(true) }
  return (
    <section className="aviso-sitio aviso-sitio--decision" aria-label="Medición del sitio">
      <p>
        ¿Nos dejás medir cómo se usa el sitio? Contamos las visitas y los pasos hasta reservar, sin tu nombre, sin publicidad y sin
        terceros. <Link to="/privacidad">Política de Privacidad</Link>
      </p>
      <div className="aviso-sitio__acciones">
        <button type="button" className="btn btn--secondary btn--sm" onClick={() => decidir(false)}>Rechazar</button>
        <button type="button" className="btn btn--secondary btn--sm" onClick={() => decidir(true)}>Aceptar</button>
      </div>
    </section>
  )
}
