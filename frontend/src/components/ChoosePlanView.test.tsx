import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ChoosePlanView from './ChoosePlanView'
import { api } from '../api/api'

vi.mock('../api/api', () => ({ api: { getSubscriptionPlans: vi.fn(), iniciarCheckoutSuscripcion: vi.fn() } }))

const plan = (code: string, name: string, requiresPrescriber: boolean) => ({
  id: code === 'clinico' ? 2 : 1, code, name, description: '', priceArs: 100000, priceArsAnual: null,
  billingPeriod: 'monthly', requiresPrescriber, features: [], isActive: true,
})

describe('ChoosePlanView recién registrado', () => {
  beforeEach(() => {
    vi.mocked(api.getSubscriptionPlans).mockResolvedValue([plan('consultorio', 'Consultorio', false), plan('clinico', 'Clínico', true)])
  })

  it('a un psicólogo le muestra solo el plan sin recetas', async () => {
    render(<ChoosePlanView variant="post-register" profession="psicologo" />)
    expect(await screen.findByText('Consultorio')).toBeInTheDocument()
    expect(screen.queryByText('Clínico')).not.toBeInTheDocument()
  })

  it('a un psiquiatra le muestra solo el plan con recetas', async () => {
    render(<ChoosePlanView variant="post-register" profession="psiquiatra" />)
    expect(await screen.findByText('Clínico')).toBeInTheDocument()
    expect(screen.queryByText('Consultorio')).not.toBeInTheDocument()
  })

  it('si el catálogo no tiene uno que coincida, muestra todos', async () => {
    vi.mocked(api.getSubscriptionPlans).mockResolvedValue([plan('clinico', 'Clínico', true)])
    render(<ChoosePlanView variant="post-register" profession="psicologo" />)
    expect(await screen.findByText('Clínico')).toBeInTheDocument()
  })
})

describe('ChoosePlanView con la cuenta bloqueada', () => {
  const vencida = { status: 'PAST_DUE', currentPeriodEnd: '2026-01-31T00:00:00' }
  beforeEach(() => {
    vi.mocked(api.getSubscriptionPlans).mockResolvedValue([plan('clinico', 'Clínico', true)])
  })

  it('a quien nunca se suscribió le habla de suscribirse, no de reactivar', async () => {
    render(<ChoosePlanView variant="blocked" profession="psiquiatra" subscription={{ status: 'SUBSCRIPTION_PENDING', currentPeriodEnd: null }} />)
    expect(await screen.findByRole('button', { name: /Suscribirme por/ })).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent(/reactiv|vuelve al buscador|volvés al buscador|como los dejaste/i)
  })

  it('muestra el texto de cuenta pausada y un botón para reactivar cada plan', async () => {
    render(<ChoosePlanView variant="blocked" profession="psiquiatra" subscription={vencida} onLogout={() => {}} />)
    expect(await screen.findByRole('button', { name: /Reactivar por/ })).toBeInTheDocument()
    expect(screen.getByText(/Tu suscripción está inactiva/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument()
  })

  it('reactivar lleva a Mercado Pago, y si falla lo dice y deja reintentar', async () => {
    const destino = { href: '' }
    vi.stubGlobal('location', destino)
    vi.mocked(api.iniciarCheckoutSuscripcion).mockRejectedValueOnce(new Error('Mercado Pago no responde'))
      .mockResolvedValueOnce({}).mockResolvedValueOnce({ checkoutUrl: 'https://mp.test/pagar' })
    render(<ChoosePlanView variant="blocked" profession="psiquiatra" subscription={vencida} onLogout={() => {}} />)
    const boton = () => screen.getByRole('button', { name: /Reactivar por/ })
    await screen.findByRole('button', { name: /Reactivar por/ })

    fireEvent.click(boton())
    expect(await screen.findByText('Mercado Pago no responde')).toBeInTheDocument()
    fireEvent.click(boton())
    expect(await screen.findByText('No se pudo iniciar el pago. Intentá de nuevo.')).toBeInTheDocument()
    fireEvent.click(boton())
    await waitFor(() => expect(destino.href).toBe('https://mp.test/pagar'))
    expect(api.iniciarCheckoutSuscripcion).toHaveBeenLastCalledWith(2, 'monthly')
    vi.unstubAllGlobals()
  })
})
