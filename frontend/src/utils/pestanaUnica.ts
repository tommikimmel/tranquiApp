import { useEffect, useSyncExternalStore } from 'react'

// Con sesión iniciada, una sola pestaña activa por navegador: la última que se abre avisa y las demás se bloquean.
const CANAL = 'tranqui_pestana'
const CLAVE_USUARIO = 'tranqui_user'

let canal: BroadcastChannel | null = null
let bloqueada = false
let usuarioAlBloquear: string | null = null
const oyentes = new Set<() => void>()

function cambiar(valor: boolean) {
  bloqueada = valor
  oyentes.forEach((avisar) => avisar())
}

/** Si otra pestaña tomó el lugar de esta. */
export function usePestanaBloqueada(): boolean {
  return useSyncExternalStore((avisar) => {
    oyentes.add(avisar)
    return () => { oyentes.delete(avisar) }
  }, () => bloqueada)
}

export function usePestanaUnica(conSesion: boolean) {
  useEffect(() => {
    if (!conSesion || typeof BroadcastChannel === 'undefined') return
    const propio = new BroadcastChannel(CANAL)
    canal = propio
    propio.onmessage = () => {
      if (!bloqueada) usuarioAlBloquear = localStorage.getItem(CLAVE_USUARIO)
      cambiar(true)
    }
    propio.postMessage('activa')
    return () => {
      propio.close()
      canal = null
      cambiar(false)
    }
  }, [conSesion])
}

/** "Usar acá": sigue donde estaba, salvo que en la otra pestaña hayan cambiado de cuenta o cerrado la sesión. */
export function usarEstaPestana() {
  if (localStorage.getItem(CLAVE_USUARIO) !== usuarioAlBloquear) {
    window.location.reload()
    return
  }
  canal?.postMessage('activa')
  cambiar(false)
}
