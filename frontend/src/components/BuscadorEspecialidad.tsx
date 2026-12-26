import { useEffect, useState, type KeyboardEvent } from 'react'
import { getDoctorSlug as sinTildes } from '../utils/dashboardHelpers'

/**
 * Buscador de especialidad. Solo avisa cuando se elige una de la lista: lo escrito a medias se descarta al salir y
 * vuelve la guardada, que se muestra siempre, aunque no esté entre las opciones.
 */
export default function BuscadorEspecialidad({ id, valor, opciones, onElegir }: {
  id: string; valor: string; opciones: string[]; onElegir: (especialidad: string) => void
}) {
  const [texto, setTexto] = useState<string | null>(null) // null: no se está buscando, se ve la guardada
  const [abierto, setAbierto] = useState(false)
  const [activa, setActiva] = useState(0)

  const todas = valor && !opciones.includes(valor) ? [valor, ...opciones] : opciones
  const visibles = texto === null ? todas : todas.filter(o => sinTildes(o).includes(sinTildes(texto)))

  useEffect(() => {
    if (abierto) document.getElementById(`${id}-${activa}`)?.scrollIntoView({ block: 'nearest' })
  }, [abierto, activa, id])

  // Con la guardada a la vista se selecciona entera: escribir la reemplaza en lugar de agregarle letras.
  const abrir = (campo: HTMLInputElement) => {
    if (texto === null) campo.select()
    if (abierto) return
    setActiva(Math.max(0, visibles.indexOf(valor)))
    setAbierto(true)
  }
  const cerrar = () => { setTexto(null); setAbierto(false) }
  const elegir = (especialidad: string) => { onElegir(especialidad); cerrar() }

  const alSalir = () => {
    const exacta = texto && todas.find(o => sinTildes(o) === sinTildes(texto))
    if (exacta) elegir(exacta)
    else cerrar()
  }
  const alTeclear = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!abierto) return abrir(e.currentTarget)
      setActiva(Math.min(Math.max(activa + (e.key === 'ArrowDown' ? 1 : -1), 0), Math.max(visibles.length - 1, 0)))
    } else if (e.key === 'Enter' && abierto && visibles[activa]) {
      e.preventDefault()
      elegir(visibles[activa])
    } else if (e.key === 'Escape') cerrar()
  }

  return (
    <div className="direccion__campo">
      <input id={id} className="form-input" type="text" role="combobox" autoComplete="off" placeholder="Escribí para buscar, ej: psiquiatría"
        aria-expanded={abierto} aria-controls={`${id}-lista`} aria-autocomplete="list"
        aria-activedescendant={abierto && visibles[activa] ? `${id}-${activa}` : undefined}
        value={texto ?? valor}
        onFocus={(e) => abrir(e.currentTarget)} onClick={(e) => abrir(e.currentTarget)} onBlur={alSalir} onKeyDown={alTeclear}
        onChange={(e) => { setTexto(e.target.value); setActiva(0); setAbierto(true) }} />
      {abierto && (
        // Tocar la lista (o su barra de desplazamiento) no saca el foco del campo.
        <div id={`${id}-lista`} className="direccion__sugerencias" role="listbox" aria-label="Especialidades" onMouseDown={(e) => e.preventDefault()}>
          {visibles.map((o, i) => (
            <div key={o} id={`${id}-${i}`} role="option" aria-selected={o === valor}
              className={`direccion__sugerencia${i === activa ? ' direccion__sugerencia--activa' : ''}`} onClick={() => elegir(o)}>
              {o}
            </div>
          ))}
          {visibles.length === 0 && <div className="direccion__buscando">No encontramos esa especialidad. Probá con otra palabra.</div>}
        </div>
      )}
    </div>
  )
}
