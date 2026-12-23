import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ChoosePlanView from './ChoosePlanView'
import { api } from '../api/api'

vi.mock('../api/api', () => ({ api: { getSubscriptionPlans: vi.fn() } }))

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
  beforeEach(() => {
    vi.mocked(api.getSubscriptionPlans).mockResolvedValue([plan('clinico', 'Clínico', true)])
  })

  it('muestra el texto de cuenta pausada y un botón para reactivar cada plan', async () => {
    render(<ChoosePlanView variant="blocked" profession="psiquiatra" onLogout={() => {}} />)
    expect(await screen.findByRole('button', { name: /Reactivar por/ })).toBeInTheDocument()
    expect(screen.getByText(/Tu suscripción está inactiva/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument()
  })
})
