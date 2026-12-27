import { afterEach, expect, it, vi } from 'vitest'
import { api } from './api'

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

it('los pedidos de horarios repetidos comparten la respuesta un instante, y los que fallan no', async () => {
  vi.useFakeTimers()
  const ok = () => new Response('["09:00:00"]', { headers: { 'content-type': 'application/json' } })
  const fetchFalso = vi.fn().mockImplementation(async () => ok())
  vi.stubGlobal('fetch', fetchFalso)
  const pedir = () => api.getTurnosDisponibles(1, '2026-12-29', 'ONLINE')

  expect(await Promise.all([pedir(), pedir()])).toEqual([['09:00:00'], ['09:00:00']])
  expect(fetchFalso).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(5001)
  await pedir()
  expect(fetchFalso).toHaveBeenCalledTimes(2)

  await vi.advanceTimersByTimeAsync(5001)
  fetchFalso.mockImplementationOnce(async () => new Response('', { status: 429 }))
  await expect(pedir()).rejects.toThrow()
  await pedir()
  expect(fetchFalso).toHaveBeenCalledTimes(4)
})
