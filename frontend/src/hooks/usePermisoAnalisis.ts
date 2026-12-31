import { useEffect, useState } from 'react'
import { api } from '../api/api'
import { useAlert } from '../context/AlertContext'
import { EMBUDO_WEB } from '../constants/features'

/** El permiso de análisis de la cuenta, para el interruptor de Mi Cuenta y de Configuración. */
export function usePermisoAnalisis() {
  const { showAlert } = useAlert()
  const [acepta, setAcepta] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [cargado, setCargado] = useState(false)

  useEffect(() => {
    if (!EMBUDO_WEB) return
    api.obtenerPermisoAnalisis()
      .then((r) => { setAcepta(r.acepta === true); setCargado(true) })
      .catch(() => { /* sin saber qué eligió, no se muestra */ })
  }, [])

  const cambiar = async (valor: boolean) => {
    setAcepta(valor)
    setGuardando(true)
    try {
      await api.decidirPermisoAnalisis(valor)
    } catch (err) {
      setAcepta(!valor)
      showAlert(err instanceof Error && err.message ? err.message : 'No pudimos guardar tu preferencia.', 'error')
    } finally {
      setGuardando(false)
    }
  }

  return { visible: EMBUDO_WEB && cargado, acepta, guardando, cambiar }
}
