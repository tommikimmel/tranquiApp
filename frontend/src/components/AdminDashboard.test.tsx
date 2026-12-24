import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AdminDashboard from './AdminDashboard'
import { api } from '../api/api'

vi.mock('../api/api', () => ({
  api: {
    getAdminUsersPagina: vi.fn(),
    getAdminUsersResumen: vi.fn(),
    verifyProfessional: vi.fn().mockResolvedValue({}),
    updateUserRol: vi.fn().mockResolvedValue({}),
  },
}))
vi.mock('../context/AlertContext', () => ({ useAlert: () => ({ showAlert: vi.fn() }) }))
vi.mock('./AdminSubscriptionsView', () => ({ default: () => <div>vista de suscripciones</div> }))
vi.mock('./AdminTicketsView', () => ({ default: () => <div>vista de tickets</div> }))
vi.mock('./AdminObservabilidadView', () => ({ default: () => <div>vista de observabilidad</div> }))

const cuenta = (id: number, rol = 'PACIENTE') => ({ id, nombre: `Persona${id}`, apellido: 'Test', email: `p${id}@test.com`, rol })
const pagina = vi.mocked(api.getAdminUsersPagina)

beforeEach(() => {
  pagina.mockReset().mockResolvedValue({ contenido: [], total: 0 })
  vi.mocked(api.getAdminUsersResumen).mockReset().mockResolvedValue({ total: 312, pendientes: 21, profesionalesVerificados: 40, pacientes: 250 })
})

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

describe('Usuarios paginados desde el servidor', () => {
  const abrir = async (seccion: string) => {
    const user = userEvent.setup()
    render(<AdminDashboard currentUser={{ nombre: 'Admin', rol: 'ADMIN' }} onLogout={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: seccion }))
    return user
  }
  const pedido = (parcial: object) => waitFor(() => expect(pagina).toHaveBeenLastCalledWith(expect.objectContaining(parcial)))

  it('pide solo la página visible y cada filtro vuelve a la primera', async () => {
    pagina.mockImplementation(async () => ({ contenido: [cuenta(1), cuenta(2, 'PSIQUIATRA')], total: 312 }))
    expect(pagina).not.toHaveBeenCalled()
    const user = await abrir('Usuarios')
    expect(await screen.findByText('Mostrando 1 a 20 de 312')).toBeInTheDocument()
    expect(pagina).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(await screen.findByText('Mostrando 21 a 40 de 312')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Anterior' }))
    await pedido({ pagina: 0 })
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await pedido({ pagina: 1, tamano: 20 })

    const rol = within(screen.getByRole('group', { name: 'Rol' }))
    await user.click(rol.getByRole('button', { name: 'Profesionales' }))
    expect(rol.getByRole('button', { name: 'Profesionales' })).toHaveAttribute('aria-pressed', 'true')
    expect(rol.getByRole('button', { name: 'Todos' })).toHaveAttribute('aria-pressed', 'false')
    await pedido({ rol: 'PSIQUIATRA', pagina: 0 })
    await user.click(screen.getByRole('button', { name: 'Verificados' }))
    await pedido({ rol: 'PSIQUIATRA', estado: 'VERIFICADO' })
    await user.selectOptions(screen.getByLabelText('Por página'), '50')
    await pedido({ tamano: 50, pagina: 0 })

    // "Otro": tamaño a elección, entre 1 y 100.
    await user.selectOptions(screen.getByLabelText('Por página'), 'Otro')
    const cantidad = screen.getByLabelText('Cantidad por página')
    await user.clear(cantidad)
    await user.type(cantidad, '500{Enter}')
    expect(screen.getByRole('alert')).toHaveTextContent('Entre 1 y 100')
    expect(pagina).toHaveBeenLastCalledWith(expect.objectContaining({ tamano: 50 }))
    await user.clear(cantidad)
    await user.type(cantidad, '35{Enter}')
    await pedido({ tamano: 35, pagina: 0 })
    expect(await screen.findByText('Mostrando 1 a 35 de 312')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Por página'), '50')
    await pedido({ tamano: 50 })
    expect(screen.queryByLabelText('Cantidad por página')).not.toBeInTheDocument()

    const antes = pagina.mock.calls.length
    await user.type(screen.getByLabelText('Buscar usuarios'), 'ana')
    await pedido({ buscar: 'ana', rol: 'PSIQUIATRA', estado: 'VERIFICADO', tamano: 50 })
    expect(pagina.mock.calls.length).toBe(antes + 1)
  })

  it('los títulos Usuario y Email ordenan ascendente y después descendente', async () => {
    pagina.mockResolvedValue({ contenido: [cuenta(1)], total: 1 })
    const user = await abrir('Usuarios')
    const titulo = await screen.findByRole('columnheader', { name: 'Email' })
    expect(titulo).toHaveAttribute('aria-sort', 'none')
    await user.click(within(titulo).getByRole('button'))
    await pedido({ orden: 'email', direccion: 'asc' })
    expect(titulo).toHaveAttribute('aria-sort', 'ascending')
    await user.click(within(titulo).getByRole('button'))
    await pedido({ orden: 'email', direccion: 'desc' })
    expect(titulo).toHaveAttribute('aria-sort', 'descending')
    await user.click(screen.getByRole('button', { name: 'Usuario' }))
    await pedido({ orden: 'usuario', direccion: 'asc' })
  })

  it('al aprobar al último de la página vuelve a la última que existe', async () => {
    let total = 21
    pagina.mockImplementation(async ({ pagina: n }) => ({ contenido: n * 20 < total ? [cuenta(n + 1, 'PSIQUIATRA')] : [], total }))
    const user = await abrir('Pendientes de verificación')
    await user.click(await screen.findByRole('button', { name: 'Siguiente' }))
    expect(await screen.findByText('Mostrando 21 a 21 de 21')).toBeInTheDocument()
    total = 20
    await user.click(screen.getByRole('button', { name: 'Aceptar' }))
    expect(api.verifyProfessional).toHaveBeenCalledWith(2)
    expect(await screen.findByText('Mostrando 1 a 20 de 20')).toBeInTheDocument()
    expect(pagina).toHaveBeenLastCalledWith(expect.objectContaining({ estado: 'PENDIENTE', pagina: 0 }))
    expect(api.getAdminUsersResumen).toHaveBeenCalledTimes(2)
  })

  it('si falla lo dice y deja reintentar, sin afirmar que no hay cuentas', async () => {
    pagina.mockRejectedValueOnce(new Error('caído'))
    const user = await abrir('Usuarios')
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar las cuentas.')
    expect(screen.queryByText(/No se encontraron usuarios/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText(/No se encontraron usuarios/)).toBeInTheDocument()
  })

  it('una respuesta vieja no pisa a la nueva', async () => {
    let responderVieja: (respuesta: unknown) => void = () => {}
    pagina.mockImplementationOnce(() => new Promise(r => { responderVieja = r }) as never)
    const user = await abrir('Usuarios')
    pagina.mockResolvedValue({ contenido: [cuenta(7, 'ADMIN')], total: 1 })
    await user.click(screen.getByRole('button', { name: 'Admins' }))
    expect(await screen.findByText('p7@test.com')).toBeInTheDocument()
    responderVieja({ contenido: [cuenta(1)], total: 312 })
    await Promise.resolve()
    expect(screen.getByText('p7@test.com')).toBeInTheDocument()
    expect(screen.queryByText('p1@test.com')).not.toBeInTheDocument()
  })
})
