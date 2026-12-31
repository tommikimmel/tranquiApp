import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeAll, expect, it, vi } from 'vitest'
import App from './App'
import { AlertProvider } from './context/AlertContext'
import { api } from './api/api'

vi.mock('@stomp/stompjs', () => ({ Client: class { activate() {} deactivate() {} } }))
vi.mock('sockjs-client', () => ({ default: class {} }))
vi.mock('./api/api', () => {
  const respuestas: Record<string, unknown> = {}
  const mocks = new Proxy(respuestas, { get: (t, k: string) => (t[k] ??= vi.fn().mockResolvedValue([])) })
  return { api: mocks, getBackendOrigin: () => '', ENDPOINTS_AVISOS_EN_VIVO: [], EVENTO_SESION_CERRADA: 'tranqui:sesion-cerrada', SESION_CERRADA: 'Tu sesión se cerró' }
})
const mock = vi.mocked(api)
const lento = { timeout: 5000 }

beforeAll(() => Promise.all([import('./components/CheckoutFlow'), import('./components/LoginPage')]), 30000)

it('sin sesión se ve la disponibilidad pero no se reserva; al entrar vuelve al mismo profesional', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  localStorage.clear()
  mock.getMe.mockRejectedValue(new Error('Unauthorized'))
  mock.getMedicos.mockResolvedValue([{ id: 2, name: 'Dra. Ana Pérez', degree: 'Médica', specialty: 'Psiquiatría', matricula: 'MP1', price: 20000, duracionTurnoMinutos: 30, ofreceOnline: true, tariffs: [{ id: 'particular', label: 'Consulta', price: 20000, enabled: true }] }])
  mock.getHorariosPorDia.mockImplementation(async (_id, desde) => ({ [desde]: ['23:59:00'] }))
  mock.getMiCuenta.mockResolvedValue({ email: 'pac@test.com', apellido: 'Gómez', sexo: 'F', fechaNacimiento: '1990-01-01', tipoDocumento: 'DNI', numeroDocumento: '30111222' })

  const { container } = render(<AlertProvider><MemoryRouter initialEntries={['/reserva/ana-perez']}><App /></MemoryRouter></AlertProvider>)
  const elegirDia = async () => fireEvent.click(await waitFor(() => {
    const dia = container.querySelector('button.cal-day.free')
    if (!dia) throw new Error('sin días')
    return dia
  }, lento))

  await elegirDia()
  expect(screen.getByText('Consulta estándar de 30 minutos')).toBeInTheDocument()
  expect(screen.getByText('23:59')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '23:59' })).not.toBeInTheDocument()
  expect(screen.queryByText('Tus datos personales')).not.toBeInTheDocument()
  expect(mock.getMiCuenta).not.toHaveBeenCalled()

  mock.login.mockResolvedValue({ id: 9, rol: 'PACIENTE', nombre: 'Juana', email: 'pac@test.com', aceptoTerminos: true, terminosAceptados: true })
  fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión para reservar' }))
  fireEvent.change(await screen.findByLabelText(/correo|email/i, {}, lento), { target: { value: 'pac@test.com' } })
  const clave = container.querySelector('input[type="password"]') as HTMLInputElement
  fireEvent.change(clave, { target: { value: 'Clave1234' } })
  fireEvent.submit(clave.closest('form')!)

  await elegirDia()
  fireEvent.click(screen.getByRole('button', { name: '23:59' }))
  expect(screen.getByText('Tus datos personales')).toBeInTheDocument()
  expect(mock.reservarTurno).not.toHaveBeenCalled()
})
