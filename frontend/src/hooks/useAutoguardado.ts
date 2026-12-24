import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

export type EstadoAutoguardado = 'inactivo' | 'pendiente' | 'guardando' | 'guardado' | 'error'

interface OpcionesAutoguardado<T extends Record<string, unknown>> {
  /** Valores a guardar. Cada vez que cambian respecto de lo último guardado, se programa un guardado. */
  valores: T
  /** Guarda los valores. Si rechaza, el estado pasa a "error" y los valores quedan pendientes. */
  guardar: (valores: T) => Promise<void>
  /** Espera desde el último cambio antes de guardar (texto). Por defecto 800 ms. */
  demoraMs?: number
  /** Claves que se guardan al instante (toggles, selects, listas): si solo cambiaron estas, no se espera. */
  inmediatos?: readonly (keyof T)[]
  /**
   * Mientras sea false (por ejemplo, mientras se cargan los datos del servidor), no se guarda nada y
   * los valores se toman como ya guardados. Por defecto true.
   */
  habilitado?: boolean
}

const serializar = (valor: unknown) => JSON.stringify(valor) ?? 'undefined'

const serializarPorClave = (valores: Record<string, unknown>) => {
  const resultado: Record<string, string> = {}
  for (const clave of Object.keys(valores)) resultado[clave] = serializar(valores[clave])
  return resultado
}

const clavesDistintas = (a: Record<string, string>, b: Record<string, string>) => {
  const claves = new Set([...Object.keys(a), ...Object.keys(b)])
  return [...claves].filter(clave => a[clave] !== b[clave])
}

/**
 * Guarda solo un formulario: espera a que la persona deje de escribir, agrupa los cambios,
 * nunca tiene dos guardados en paralelo (gana el último valor) y, si falla, conserva lo escrito
 * y deja reintentar. No guarda al montar: lo inicial se toma como ya guardado.
 */
export function useAutoguardado<T extends Record<string, unknown>>({
  valores,
  guardar,
  demoraMs = 800,
  inmediatos = [],
  habilitado = true,
}: OpcionesAutoguardado<T>) {
  const [estado, setEstado] = useState<EstadoAutoguardado>('inactivo')
  const [mensajeError, setMensajeError] = useState<string | null>(null)

  const actuales = serializarPorClave(valores)
  const firma = serializar(actuales)

  const valoresRef = useRef(valores)
  const guardarRef = useRef(guardar)
  const guardadoRef = useRef(actuales)
  const anteriorRef = useRef(actuales)
  const temporizadorRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const enCursoRef = useRef<Promise<void> | null>(null)
  const montadoRef = useRef(true)
  const huboExitoRef = useRef(false)
  const inmediatosRef = useRef(inmediatos)
  const habilitadoAnteriorRef = useRef(habilitado)

  // Lo último de cada render, para leerlo desde temporizadores y promesas sin cierres viejos.
  useLayoutEffect(() => {
    valoresRef.current = valores
    guardarRef.current = guardar
    inmediatosRef.current = inmediatos
  })

  const hayCambios = useCallback(
    () => clavesDistintas(serializarPorClave(valoresRef.current), guardadoRef.current).length > 0,
    [],
  )

  const limpiarTemporizador = () => {
    if (temporizadorRef.current) {
      clearTimeout(temporizadorRef.current)
      temporizadorRef.current = null
    }
  }

  const ejecutar = useCallback(async (): Promise<void> => {
    for (;;) {
      // Si ya hay un guardado en curso, se espera y se vuelve a mirar: así nunca hay dos a la vez
      // y lo último que escribió la persona es lo que queda guardado.
      while (enCursoRef.current) {
        await enCursoRef.current
      }
      if (!hayCambios()) return

      const instantanea = valoresRef.current
      const serializada = serializarPorClave(instantanea)
      if (montadoRef.current) setEstado('guardando')

      const intento = (async () => {
        try {
          await guardarRef.current(instantanea)
          guardadoRef.current = serializada
          huboExitoRef.current = true
          if (!montadoRef.current) return
          setMensajeError(null)
          setEstado(hayCambios() ? 'pendiente' : 'guardado')
        } catch (err) {
          if (!montadoRef.current) return
          setMensajeError(err instanceof Error && err.message ? err.message : null)
          setEstado('error')
        }
      })()

      enCursoRef.current = intento
      try {
        await intento
      } finally {
        enCursoRef.current = null
      }

      // Si salió bien y llegaron cambios mientras se guardaba (sin otro guardado programado),
      // se guardan ya. Si falló, se espera a que la persona reintente o vuelva a editar.
      const salioBien = guardadoRef.current === serializada
      if (!montadoRef.current || !salioBien || temporizadorRef.current || !hayCambios()) return
    }
  }, [hayCambios])

  useEffect(() => {
    const cambiosDesdeAnterior = clavesDistintas(actuales, anteriorRef.current)
    anteriorRef.current = actuales
    const recienHabilitado = habilitado && !habilitadoAnteriorRef.current
    habilitadoAnteriorRef.current = habilitado
    // Deshabilitado, o recién habilitado (los datos y el fin de la carga pueden llegar en el mismo
    // render): lo que hay ahora es el punto de partida, no un cambio de la persona.
    if (!habilitado || recienHabilitado) {
      limpiarTemporizador()
      guardadoRef.current = actuales
      return
    }
    if (cambiosDesdeAnterior.length === 0) return

    limpiarTemporizador()
    if (clavesDistintas(actuales, guardadoRef.current).length === 0) {
      // Volvió a lo que ya estaba guardado: no hay nada que hacer.
      if (!enCursoRef.current) setEstado(huboExitoRef.current ? 'guardado' : 'inactivo')
      return
    }

    const soloInmediatos = cambiosDesdeAnterior.every(clave => (inmediatosRef.current as readonly string[]).includes(clave))
    if (!enCursoRef.current) setEstado('pendiente')
    temporizadorRef.current = setTimeout(() => {
      temporizadorRef.current = null
      void ejecutar()
    }, soloInmediatos ? 0 : demoraMs)
    // `firma` resume todos los valores: el efecto solo corre cuando alguno cambió de verdad.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firma, habilitado])

  /** Guarda ya lo pendiente (al salir de un campo, al cambiar de pestaña). */
  const guardarAhora = useCallback(() => {
    limpiarTemporizador()
    return ejecutar()
  }, [ejecutar])

  // Avisar antes de cerrar la página si queda algo sin guardar.
  useEffect(() => {
    const alSalir = (e: BeforeUnloadEvent) => {
      if (hayCambios() || enCursoRef.current) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', alSalir)
    return () => window.removeEventListener('beforeunload', alSalir)
  }, [hayCambios])

  // Al desmontar (por ejemplo, al ir a otra sección de la app), se guarda lo pendiente.
  useEffect(() => {
    montadoRef.current = true
    return () => {
      montadoRef.current = false
      limpiarTemporizador()
      const guardarPendiente = () => {
        if (hayCambios()) void guardarRef.current(valoresRef.current).catch(() => { /* ya no hay dónde mostrarlo */ })
      }
      // Con un guardado en curso se espera a que termine: dos a la vez podrían dejar guardado el valor viejo.
      if (enCursoRef.current) void enCursoRef.current.then(guardarPendiente)
      else guardarPendiente()
    }
  }, [hayCambios])

  return {
    estado,
    mensajeError,
    guardarAhora,
    reintentar: guardarAhora,
  }
}
