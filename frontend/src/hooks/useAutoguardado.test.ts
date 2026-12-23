import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAutoguardado } from './useAutoguardado'

type Valores = { nombre: string; activo: boolean }

function montar(guardar: (v: Valores) => Promise<void>, inicial: Valores = { nombre: 'Ana', activo: false }, habilitado = true) {
  return renderHook(
    ({ valores, habilitado }: { valores: Valores; habilitado: boolean }) =>
      useAutoguardado({ valores, guardar, inmediatos: ['activo'], habilitado }),
    { initialProps: { valores: inicial, habilitado } },
  )
}

describe('useAutoguardado', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('no guarda al montar', async () => {
    const guardar = vi.fn().mockResolvedValue(undefined)
    const { result } = montar(guardar)
    await act(() => vi.advanceTimersByTimeAsync(2000))
    expect(guardar).not.toHaveBeenCalled()
    expect(result.current.estado).toBe('inactivo')
  })

  it('espera a que se deje de escribir y guarda una sola vez con el último valor', async () => {
    const guardar = vi.fn().mockResolvedValue(undefined)
    const { result, rerender } = montar(guardar)

    rerender({ valores: { nombre: 'Ana M', activo: false }, habilitado: true })
    await act(() => vi.advanceTimersByTimeAsync(500))
    rerender({ valores: { nombre: 'Ana María', activo: false }, habilitado: true })
    await act(() => vi.advanceTimersByTimeAsync(500))
    expect(guardar).not.toHaveBeenCalled()
    expect(result.current.estado).toBe('pendiente')

    await act(() => vi.advanceTimersByTimeAsync(300))
    expect(guardar).toHaveBeenCalledTimes(1)
    expect(guardar).toHaveBeenCalledWith({ nombre: 'Ana María', activo: false })
    expect(result.current.estado).toBe('guardado')
  })

  it('guarda al instante cuando solo cambió un campo inmediato', async () => {
    const guardar = vi.fn().mockResolvedValue(undefined)
    const { rerender } = montar(guardar)
    rerender({ valores: { nombre: 'Ana', activo: true }, habilitado: true })
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(guardar).toHaveBeenCalledWith({ nombre: 'Ana', activo: true })
  })

  it('nunca hace dos guardados a la vez y termina guardando lo último', async () => {
    let terminarPrimero: () => void = () => {}
    const guardar = vi.fn()
      .mockImplementationOnce(() => new Promise<void>(resolve => { terminarPrimero = resolve }))
      .mockResolvedValue(undefined)
    const { result, rerender } = montar(guardar)

    rerender({ valores: { nombre: 'Ana', activo: true }, habilitado: true })
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(guardar).toHaveBeenCalledTimes(1)

    // Llega otro cambio mientras el primero sigue en curso.
    rerender({ valores: { nombre: 'Ana', activo: false }, habilitado: true })
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(guardar).toHaveBeenCalledTimes(1)

    await act(async () => { terminarPrimero() })
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(guardar).toHaveBeenCalledTimes(2)
    expect(guardar).toHaveBeenLastCalledWith({ nombre: 'Ana', activo: false })
    expect(result.current.estado).toBe('guardado')
  })

  it('si falla, muestra el error, conserva los valores y deja reintentar', async () => {
    const guardar = vi.fn()
      .mockRejectedValueOnce(new Error('Sin conexión'))
      .mockResolvedValue(undefined)
    const { result, rerender } = montar(guardar)

    rerender({ valores: { nombre: 'Ana', activo: true }, habilitado: true })
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(result.current.estado).toBe('error')
    expect(result.current.mensajeError).toBe('Sin conexión')

    // No reintenta solo.
    await act(() => vi.advanceTimersByTimeAsync(5000))
    expect(guardar).toHaveBeenCalledTimes(1)

    await act(() => result.current.reintentar())
    expect(guardar).toHaveBeenCalledTimes(2)
    expect(guardar).toHaveBeenLastCalledWith({ nombre: 'Ana', activo: true })
    expect(result.current.estado).toBe('guardado')
    expect(result.current.mensajeError).toBeNull()
  })

  it('guardarAhora no espera la demora (al salir del campo o cambiar de pestaña)', async () => {
    const guardar = vi.fn().mockResolvedValue(undefined)
    const { result, rerender } = montar(guardar)
    rerender({ valores: { nombre: 'Beatriz', activo: false }, habilitado: true })
    await act(() => result.current.guardarAhora())
    expect(guardar).toHaveBeenCalledWith({ nombre: 'Beatriz', activo: false })

    // El temporizador que había quedado programado ya no vuelve a guardar.
    await act(() => vi.advanceTimersByTimeAsync(2000))
    expect(guardar).toHaveBeenCalledTimes(1)
  })

  it('volver al valor ya guardado cancela el guardado pendiente', async () => {
    const guardar = vi.fn().mockResolvedValue(undefined)
    const { rerender } = montar(guardar)
    rerender({ valores: { nombre: 'Anaa', activo: false }, habilitado: true })
    rerender({ valores: { nombre: 'Ana', activo: false }, habilitado: true })
    await act(() => vi.advanceTimersByTimeAsync(2000))
    expect(guardar).not.toHaveBeenCalled()
  })

  it('mientras no está habilitado no guarda, y lo que había al habilitarse cuenta como guardado', async () => {
    const guardar = vi.fn().mockResolvedValue(undefined)
    const { rerender } = montar(guardar, { nombre: '', activo: false }, false)

    // Llegan los datos del servidor.
    rerender({ valores: { nombre: 'Ana', activo: true }, habilitado: false })
    rerender({ valores: { nombre: 'Ana', activo: true }, habilitado: true })
    await act(() => vi.advanceTimersByTimeAsync(2000))
    expect(guardar).not.toHaveBeenCalled()

    rerender({ valores: { nombre: 'Ana', activo: false }, habilitado: true })
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(guardar).toHaveBeenCalledWith({ nombre: 'Ana', activo: false })
  })

  it('al desmontar con cambios pendientes, los guarda', async () => {
    const guardar = vi.fn().mockResolvedValue(undefined)
    const { rerender, unmount } = montar(guardar)
    rerender({ valores: { nombre: 'Carla', activo: false }, habilitado: true })
    unmount()
    expect(guardar).toHaveBeenCalledWith({ nombre: 'Carla', activo: false })
  })

  it('al desmontar con un guardado en curso, espera a que termine y recién ahí guarda lo último', async () => {
    let terminarPrimero: () => void = () => {}
    const guardar = vi.fn()
      .mockImplementationOnce(() => new Promise<void>(resolve => { terminarPrimero = resolve }))
      .mockResolvedValue(undefined)
    const { rerender, unmount } = montar(guardar)
    rerender({ valores: { nombre: 'Ana', activo: true }, habilitado: true })
    await act(() => vi.advanceTimersByTimeAsync(0))
    rerender({ valores: { nombre: 'Carla', activo: true }, habilitado: true })
    unmount()
    expect(guardar).toHaveBeenCalledTimes(1)

    terminarPrimero()
    await vi.advanceTimersByTimeAsync(0)
    expect(guardar).toHaveBeenCalledTimes(2)
    expect(guardar).toHaveBeenLastCalledWith({ nombre: 'Carla', activo: true })
  })

  it('avisa antes de cerrar la página si queda algo sin guardar', () => {
    const guardar = vi.fn().mockResolvedValue(undefined)
    const { rerender } = montar(guardar)
    const limpio = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(limpio)
    expect(limpio.defaultPrevented).toBe(false)

    rerender({ valores: { nombre: 'Dana', activo: false }, habilitado: true })
    const sucio = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(sucio)
    expect(sucio.defaultPrevented).toBe(true)
  })
})

describe('useAutoguardado · carga inicial', () => {
  it('si los datos y la habilitación llegan en el mismo render, no lo toma como un cambio', async () => {
    vi.useFakeTimers()
    const guardar = vi.fn().mockResolvedValue(undefined)
    const { rerender } = montar(guardar, { nombre: '', activo: false }, false)
    rerender({ valores: { nombre: 'Ana', activo: true }, habilitado: true })
    await act(() => vi.advanceTimersByTimeAsync(2000))
    expect(guardar).not.toHaveBeenCalled()
    vi.useRealTimers()
  })
})
