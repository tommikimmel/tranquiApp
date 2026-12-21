import { describe, expect, it, vi } from 'vitest'
import { getDaysUntilSubscriptionExpiry, isSubscriptionAllowed } from './App'
import { esErrorDeSesion, manejarErrorDelPanel } from './api/api'

// App.tsx itself is a 1200+ line root component wired to react-router hooks, WebSocket
// (stomp/sockjs) connections and ~15 API calls fired from nested useEffects — not something a
// unit test can exercise safely/cheaply. isSubscriptionAllowed/getDaysUntilSubscriptionExpiry
// are the two pieces of *pure* business logic in it (mirroring the backend's
// SubscriptionAccessFilter gate), extracted here specifically so they're testable in isolation.
describe('isSubscriptionAllowed', () => {
  it('allows an ACTIVE subscription whose currentPeriodEnd is still in the future', () => {
    const future = new Date(Date.now() + 10 * 86400000).toISOString()
    expect(isSubscriptionAllowed({ status: 'ACTIVE', currentPeriodEnd: future })).toBe(true)
  })

  it('blocks an ACTIVE subscription whose currentPeriodEnd already passed', () => {
    const past = new Date(Date.now() - 86400000).toISOString()
    expect(isSubscriptionAllowed({ status: 'ACTIVE', currentPeriodEnd: past })).toBe(false)
  })

  it('blocks a non-ACTIVE subscription even with a future currentPeriodEnd', () => {
    const future = new Date(Date.now() + 10 * 86400000).toISOString()
    expect(isSubscriptionAllowed({ status: 'PAST_DUE', currentPeriodEnd: future })).toBe(false)
    expect(isSubscriptionAllowed({ status: 'CANCELED', currentPeriodEnd: future })).toBe(false)
  })

  it('blocks when currentPeriodEnd is missing', () => {
    expect(isSubscriptionAllowed({ status: 'ACTIVE' })).toBe(false)
    expect(isSubscriptionAllowed({ status: 'ACTIVE', currentPeriodEnd: null })).toBe(false)
  })

  it('blocks null/undefined subscriptions (e.g. a professional who never subscribed)', () => {
    expect(isSubscriptionAllowed(null)).toBe(false)
    expect(isSubscriptionAllowed(undefined)).toBe(false)
  })
})

describe('getDaysUntilSubscriptionExpiry', () => {
  it('returns null when there is no subscription or no currentPeriodEnd', () => {
    expect(getDaysUntilSubscriptionExpiry(null)).toBeNull()
    expect(getDaysUntilSubscriptionExpiry({})).toBeNull()
  })

  it('rounds up to the nearest whole day remaining', () => {
    const in2point5Days = new Date(Date.now() + 2.5 * 86400000).toISOString()
    expect(getDaysUntilSubscriptionExpiry({ currentPeriodEnd: in2point5Days })).toBe(3)
  })

  it('returns a negative number once the period has already ended', () => {
    const yesterday = new Date(Date.now() - 1.5 * 86400000).toISOString()
    expect(getDaysUntilSubscriptionExpiry({ currentPeriodEnd: yesterday })).toBeLessThan(0)
  })
})

// Mandar a /login ante cualquier error rebotaba /login → /panel en loop cuando el gateway respondía 429.
describe('esErrorDeSesion', () => {
  it('vuelve al login solo con un 401 (Unauthorized)', () => {
    expect(esErrorDeSesion(new Error('Unauthorized'))).toBe(true)
  })

  it('no vuelve al login ante un 429, un 5xx o un error de red', () => {
    expect(esErrorDeSesion(new Error('Too Many Requests'))).toBe(false)
    expect(esErrorDeSesion(new Error('Ocurrió un inconveniente temporal en el servidor.'))).toBe(false)
    expect(esErrorDeSesion(new TypeError('Failed to fetch'))).toBe(false)
    expect(esErrorDeSesion(undefined)).toBe(false)
  })
})

describe('manejarErrorDelPanel', () => {
  const acciones = () => ({ setCurrentUser: vi.fn(), navigate: vi.fn(), showAlert: vi.fn() })

  it('ante un 401 olvida el usuario cacheado y vuelve al login sin dejarlo rebotar al panel', () => {
    localStorage.setItem('tranqui_user', '{"id":1}')
    const a = acciones()
    manejarErrorDelPanel(new Error('Unauthorized'), a)
    expect(a.setCurrentUser).toHaveBeenCalledWith(null)
    expect(localStorage.getItem('tranqui_user')).toBeNull()
    expect(a.navigate).toHaveBeenCalledWith('/login', { replace: true })
    expect(a.showAlert).toHaveBeenCalledWith('Tu sesión no es válida. Iniciá sesión de nuevo.', 'warning')
  })

  it('ante un 429 avisa y no toca la sesión ni navega', () => {
    localStorage.setItem('tranqui_user', '{"id":1}')
    const a = acciones()
    manejarErrorDelPanel(new Error('Too Many Requests'), a)
    expect(a.setCurrentUser).not.toHaveBeenCalled()
    expect(a.navigate).not.toHaveBeenCalled()
    expect(localStorage.getItem('tranqui_user')).toBe('{"id":1}')
    expect(a.showAlert).toHaveBeenCalledTimes(1)
  })
})
