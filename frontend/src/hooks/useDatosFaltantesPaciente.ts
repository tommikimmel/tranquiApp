import { useEffect, useMemo, useState } from 'react'
import { api } from '../api/api'

/**
 * Datos que el registro simple ya no pide y que hacen falta la primera vez que el paciente
 * interactúa con un profesional (primer turno, receta o certificado). Carga la cuenta,
 * detecta qué falta y lo guarda en la cuenta antes de reservar. Si ya está todo, no pide nada.
 */
export type CampoFaltante = 'apellido' | 'sexo' | 'fechaNacimiento' | 'documento'

export interface DatosPaciente {
  apellido: string
  sexo: string
  fechaNacimiento: string
  tipoDocumento: string
  numeroDocumento: string
}

type Cuenta = Record<string, unknown>

const vacio = (v: unknown) => v == null || String(v).trim() === ''

export function camposFaltantes(cuenta: Cuenta | null): CampoFaltante[] {
  if (!cuenta) return []
  const faltan: CampoFaltante[] = []
  if (vacio(cuenta.apellido)) faltan.push('apellido')
  if (vacio(cuenta.sexo)) faltan.push('sexo')
  if (vacio(cuenta.fechaNacimiento)) faltan.push('fechaNacimiento')
  if (vacio(cuenta.numeroDocumento) || vacio(cuenta.tipoDocumento)) faltan.push('documento')
  return faltan
}

/** Mensaje de error por campo, o nada si el valor es válido. `hoy` se inyecta para los tests. */
export function validarDatos(datos: DatosPaciente, faltan: CampoFaltante[], hoy = new Date()): Partial<Record<CampoFaltante, string>> {
  const errores: Partial<Record<CampoFaltante, string>> = {}
  if (faltan.includes('apellido') && datos.apellido.trim().length < 2) errores.apellido = 'tu apellido'
  if (faltan.includes('sexo') && !datos.sexo) errores.sexo = 'tu sexo'
  if (faltan.includes('fechaNacimiento')) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datos.fechaNacimiento)
    const fecha = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null
    if (!fecha || Number(m![1]) < 1900 || fecha > hoy) errores.fechaNacimiento = 'tu fecha de nacimiento'
  }
  if (faltan.includes('documento')) {
    const n = datos.numeroDocumento
    const ok = datos.tipoDocumento === 'DNI' ? /^\d{7,8}$/.test(n) : /^\d{6,12}$/.test(n)
    if (!datos.tipoDocumento || !ok) errores.documento = 'tu número de documento'
  }
  return errores
}

export function useDatosFaltantesPaciente(haySesion = true) {
  const [cuenta, setCuenta] = useState<Cuenta | null>(null)
  const [datos, setDatos] = useState<DatosPaciente>({
    apellido: '', sexo: '', fechaNacimiento: '', tipoDocumento: 'DNI', numeroDocumento: '',
  })

  useEffect(() => {
    if (!haySesion) return
    let vivo = true
    api.getMiCuenta()
      .then((c: Cuenta) => {
        if (!vivo || !c) return
        setCuenta(c)
        setDatos(d => ({ ...d, tipoDocumento: vacio(c.tipoDocumento) ? 'DNI' : String(c.tipoDocumento) }))
      })
      // Sin cuenta legible no se sabe qué falta: si falta algo, el backend rechaza la reserva y lo dice.
      .catch(() => {})
    return () => { vivo = false }
  }, [haySesion])

  // Se calcula sobre la cuenta tal como vino del servidor: lo que el paciente escribe acá no
  // hace desaparecer los campos mientras tipea.
  const faltan = useMemo(() => camposFaltantes(cuenta), [cuenta])
  const errores = useMemo(() => validarDatos(datos, faltan), [datos, faltan])

  const cambiar = (campo: keyof DatosPaciente, valor: string) => setDatos(d => ({ ...d, [campo]: valor }))

  /** Guarda lo que faltaba en la cuenta. Tira error si el servidor lo rechaza. */
  const guardar = async (telefono: string) => {
    if (!cuenta || (faltan.length === 0 && !vacio(cuenta.telefono))) return
    const cambios: Cuenta = {}
    if (faltan.includes('apellido')) cambios.apellido = datos.apellido.trim()
    if (faltan.includes('sexo')) cambios.sexo = datos.sexo
    if (faltan.includes('fechaNacimiento')) cambios.fechaNacimiento = datos.fechaNacimiento
    if (faltan.includes('documento')) {
      cambios.tipoDocumento = datos.tipoDocumento
      cambios.numeroDocumento = Number(datos.numeroDocumento)
    }
    if (vacio(cuenta.telefono)) cambios.telefono = telefono
    const actualizada = await api.actualizarMiCuenta({ ...cuenta, ...cambios })
    setCuenta(actualizada ?? { ...cuenta, ...cambios })
  }

  return { cuenta, faltan, datos, errores, cambiar, guardar }
}
