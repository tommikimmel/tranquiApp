import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import LandingPage from './LandingPage'

vi.mock('../context/AlertContext', () => ({ useAlert: () => ({ showAlert: vi.fn() }) }))
vi.mock('../api/api', () => ({ getBackendOrigin: () => '', api: new Proxy({}, { get: () => () => Promise.resolve([]) }) }))

// El backdrop-filter del header encierra a cualquier position: fixed que tenga adentro.
it('Soporte se abre fuera del header, para que quede centrado en la pantalla', async () => {
  const user = userEvent.setup()
  render(<LandingPage currentUser={{ nombre: 'Martina', rol: 'PACIENTE' }} onNavigateToDashboard={() => {}} onLogout={() => {}} onGoToDashboard={() => {}} />)

  await user.click(screen.getByRole('button', { name: 'Menú de usuario' }))
  await user.click(screen.getAllByRole('button', { name: 'Soporte' })[0])

  const modal = await screen.findByRole('dialog', { name: 'Soporte' })
  expect(modal.closest('header')).toBeNull()
})
