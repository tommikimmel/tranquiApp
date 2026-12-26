import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PestanaBloqueada from '../components/PestanaBloqueada'
import { usePestanaBloqueada, usePestanaUnica } from './pestanaUnica'

class CanalFalso {
  static abiertos: CanalFalso[] = []
  onmessage: (() => void) | null = null
  postMessage = vi.fn()
  constructor() { CanalFalso.abiertos.push(this) }
  close() { CanalFalso.abiertos = CanalFalso.abiertos.filter((c) => c !== this) }
}

function Pestana({ conSesion = true }: { conSesion?: boolean }) {
  usePestanaUnica(conSesion)
  return usePestanaBloqueada() ? <PestanaBloqueada /> : <p>contenido</p>
}

const usarAca = () => screen.queryByText('Usar acá')
const seAbreOtra = () => act(() => CanalFalso.abiertos[0].onmessage?.())

describe('una sola pestaña activa', () => {
  beforeEach(() => {
    CanalFalso.abiertos = []
    vi.stubGlobal('BroadcastChannel', CanalFalso)
    localStorage.setItem('tranqui_user', '{"id":1}')
  })
  afterEach(() => { vi.unstubAllGlobals(); localStorage.clear() })

  it('al entrar avisa, se bloquea cuando se abre otra y "Usar acá" la recupera', () => {
    render(<Pestana />)
    const canal = CanalFalso.abiertos[0]
    expect(canal.postMessage).toHaveBeenCalledTimes(1)
    expect(usarAca()).toBeNull()
    seAbreOtra()
    fireEvent.click(usarAca()!)
    expect(usarAca()).toBeNull()
    expect(canal.postMessage).toHaveBeenCalledTimes(2)
  })

  it('sin sesión no participa y al cerrarla se desbloquea', () => {
    const { rerender } = render(<Pestana conSesion={false} />)
    expect(CanalFalso.abiertos).toHaveLength(0)
    rerender(<Pestana />)
    seAbreOtra()
    expect(usarAca()).not.toBeNull()
    rerender(<Pestana conSesion={false} />)
    expect(usarAca()).toBeNull()
    expect(CanalFalso.abiertos).toHaveLength(0)
  })

  it('si en la otra pestaña cambió la cuenta, recarga en vez de seguir con los datos de antes', () => {
    const reload = vi.fn()
    vi.stubGlobal('location', { ...window.location, reload })
    render(<Pestana />)
    seAbreOtra()
    localStorage.setItem('tranqui_user', '{"id":2}')
    fireEvent.click(usarAca()!)
    expect(reload).toHaveBeenCalledTimes(1)
  })
})
