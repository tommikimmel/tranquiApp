import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import AdminDashboard from './AdminDashboard'

vi.mock('../api/api', () => ({ api: { getAdminUsers: vi.fn().mockResolvedValue([]) } }))
vi.mock('../context/AlertContext', () => ({ useAlert: () => ({ showAlert: vi.fn() }) }))
vi.mock('./AdminSubscriptionsView', () => ({ default: () => <div>vista de suscripciones</div> }))
vi.mock('./AdminTicketsView', () => ({ default: () => <div>vista de tickets</div> }))
vi.mock('./AdminObservabilidadView', () => ({ default: () => <div>vista de observabilidad</div> }))

describe('AdminDashboard', () => {
  it('abre en suscripciones y la entrada Observabilidad del menú muestra su panel', async () => {
    render(<AdminDashboard currentUser={{ nombre: 'Admin', rol: 'ADMIN' }} onLogout={vi.fn()} />)

    expect(await screen.findByText('vista de suscripciones')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Observabilidad' }))
    expect(screen.getByText('vista de observabilidad')).toBeInTheDocument()
    expect(screen.queryByText('vista de suscripciones')).not.toBeInTheDocument()
  })

  it('usa el menú y el encabezado del panel de profesionales, también en pantallas chicas', async () => {
    const salir = vi.fn()
    const { container } = render(<AdminDashboard currentUser={{ nombre: 'Ana', apellido: 'Paz', rol: 'ADMIN' }} onLogout={salir} />)
    expect(await screen.findByText('Ana Paz')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Abrir menú de navegación' }))
    expect(container.querySelector('.sidebar--open')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar menú' }))
    expect(container.querySelector('.sidebar--open')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Abrir menú de navegación' }))
    await userEvent.click(container.querySelector('.sidebar-backdrop')!)
    await userEvent.click(screen.getByRole('button', { name: 'Tickets de soporte' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Tickets de soporte')
    await userEvent.click(screen.getByRole('button', { name: 'Ir al inicio' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Suscripciones')

    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    expect(salir).toHaveBeenCalled()
  })
})
