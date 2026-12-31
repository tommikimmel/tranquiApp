import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import AdminSubscriptionsView from './AdminSubscriptionsView'
import { api } from '../api/api'

const showAlert = vi.fn()
vi.mock('../context/AlertContext', () => ({ useAlert: () => ({ showAlert }) }))
vi.mock('../api/api', () => ({
  api: {
    getAdminSubscriptionOverview: vi.fn().mockResolvedValue({}),
    getAdminSubscriptionsList: vi.fn().mockResolvedValue([]),
    getAdminSubscriptionPlans: vi.fn().mockResolvedValue([{ id: 1, code: 'clinico', name: 'Clínico', priceArs: 100, isActive: true }]),
    getSubscriptionEvents: vi.fn().mockResolvedValue([]),
    getAdminUsers: vi.fn(),
  },
}))

it('las cuentas se piden recién al abrir el cobro manual, y si fallan avisa', async () => {
  vi.mocked(api.getAdminUsers)
    .mockResolvedValueOnce([{ id: 3, nombre: 'Lucía', apellido: 'Pro', email: 'l@test.com', rol: 'PSIQUIATRA' }, { id: 4, nombre: 'Pablo', apellido: 'Paciente', email: 'p@test.com', rol: 'PACIENTE' }])
    .mockRejectedValueOnce(new Error('caído'))
  const user = userEvent.setup()
  render(<AdminSubscriptionsView />)
  const abrir = await screen.findByRole('button', { name: /manual/i })
  expect(api.getAdminUsers).not.toHaveBeenCalled()

  await user.click(abrir)
  await user.click(await screen.findByText('Lucía Pro'))
  expect(screen.getByText(/Profesional seleccionado/)).toBeInTheDocument()
  expect(screen.queryByText('Pablo Paciente')).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Cerrar' }))
  await user.click(abrir)
  expect(showAlert).toHaveBeenCalledWith('No se pudo cargar la lista de profesionales', 'error')
  expect(screen.queryByText('Cargando profesionales…')).not.toBeInTheDocument()
})

it.each([
  ['23:30', '2027-01-01T02:30:00Z', '2026-12-31', '2027-01-30'],
  ['00:30', '2027-01-01T03:30:00Z', '2027-01-01', '2027-01-31'],
])('a las %s de Argentina, el cobro manual arranca en el día local y vence 30 días después', async (_hora, ahora, hoy, vence) => {
  vi.stubEnv('TZ', 'America/Argentina/Buenos_Aires')
  vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date(ahora) })
  try {
    vi.mocked(api.getAdminUsers).mockResolvedValue([])
    const { container } = render(<AdminSubscriptionsView />)
    fireEvent.click(await screen.findByRole('button', { name: /manual/i }))
    await waitFor(() => expect([...container.ownerDocument.querySelectorAll<HTMLInputElement>('input[type="date"]')].map((i) => i.value)).toEqual([hoy, vence]))
  } finally {
    vi.useRealTimers()
    vi.unstubAllEnvs()
  }
})
