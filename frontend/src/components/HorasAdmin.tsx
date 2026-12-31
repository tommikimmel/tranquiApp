import { useEffect, useState } from 'react'
import { api } from '../api/api'
import { useAutoguardado } from '../hooks/useAutoguardado'
import EstadoGuardado from './EstadoGuardado'

/** "6", "6,5" o "6.5", de 0 a 100. Null si no es un valor válido. */
function leerHoras(texto: string) {
  const limpio = texto.trim().replace(',', '.')
  const horas = Number(limpio)
  return /^\d{1,3}(\.\d)?$/.test(limpio) && horas <= 100 ? horas : null
}

/** Dato opcional para estadísticas: cuántas horas por semana dedica a tareas administrativas. */
export default function HorasAdmin() {
  const [texto, setTexto] = useState('')
  const [guardadas, setGuardadas] = useState<number | null>(null)
  const [carga, setCarga] = useState<'cargando' | 'lista' | 'error'>('cargando')

  useEffect(() => {
    let vigente = true
    api.getHorasAdmin()
      .then(({ horasSemana }) => {
        if (!vigente) return
        setGuardadas(horasSemana)
        setTexto(horasSemana == null ? '' : String(horasSemana).replace('.', ','))
        setCarga('lista')
      })
      .catch(() => { if (vigente) setCarga('error') })
    return () => { vigente = false }
  }, [])

  const horas = leerHoras(texto)
  const invalido = texto.trim() !== '' && horas == null
  const autoguardado = useAutoguardado({
    valores: { horas: horas ?? guardadas }, // vacío o inválido: queda lo último guardado
    guardar: async valores => {
      if (valores.horas == null) return
      await api.guardarHorasAdmin(valores.horas)
      setGuardadas(valores.horas)
    },
    habilitado: carga === 'lista',
  })

  return (
    <div className="card">
      <div className="card__header">
        <h2 className="card__title">Tareas administrativas</h2>
        <p className="card__subtitle">Es opcional. Lo usamos para estadísticas y no se muestra en tu perfil.</p>
      </div>
      {carga === 'error' ? (
        <p className="card__texto" role="alert">No pudimos cargar este dato. Probá de nuevo en unos minutos.</p>
      ) : (
        <div className="form-group">
          <label className="form-label" htmlFor="input-horas-admin">¿Cuántas horas por semana dedicás a tareas administrativas?</label>
          <input
            id="input-horas-admin"
            className="form-input"
            inputMode="decimal"
            placeholder="Por ejemplo, 5"
            value={texto}
            disabled={carga === 'cargando'}
            aria-invalid={invalido}
            aria-describedby={invalido ? 'error-horas-admin' : undefined}
            onChange={e => setTexto(e.target.value)}
            onBlur={() => void autoguardado.guardarAhora()}
          />
          {invalido && <span className="form-error" id="error-horas-admin" role="alert">Escribí un número de 0 a 100, con un decimal como máximo.</span>}
          <EstadoGuardado estado={autoguardado.estado} mensajeError={autoguardado.mensajeError} onReintentar={() => void autoguardado.reintentar()} />
        </div>
      )}
    </div>
  )
}
