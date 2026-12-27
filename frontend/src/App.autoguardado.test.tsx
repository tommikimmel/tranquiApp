import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { AlertProvider } from './context/AlertContext'
import { api } from './api/api'

vi.mock('@stomp/stompjs', () => ({ Client: class { activate() {} deactivate() {} } }))
vi.mock('sockjs-client', () => ({ default: class {} }))
vi.mock('./components/AddressMapPicker', () => ({ default: () => null }))
vi.mock('./components/AgendaView', () => ({
  default: ({ onSaveConfig }: { onSaveConfig: (config: object) => void }) => (
    <button onClick={() => onSaveConfig({ duracionTurnoMinutos: 30, intervaloEntreTurnosMinutos: 0 })}>Guardar agenda</button>
  ),
}))
vi.mock('./api/api', () => {
  const respuestas: Record<string, unknown> = {}
  // Cualquier pedido que el panel haga al abrir y no importe acá devuelve una lista vacía.
  const mocks = new Proxy(respuestas, {
    get: (t, k: string) => (t[k] ??= vi.fn().mockResolvedValue([])),
  })
  return { api: mocks, getBackendOrigin: () => '', ENDPOINTS_AVISOS_EN_VIVO: [], EVENTO_SESION_CERRADA: 'tranqui:sesion-cerrada', SESION_CERRADA: 'Tu sesión se cerró' }
})
const mock = vi.mocked(api)

let servidor: Record<string, unknown>
const enElMenu = (nombre: RegExp) => within(document.querySelector('.sidebar') as HTMLElement).getByText(nombre)

async function abrirConfiguracion() {
  render(<AlertProvider><MemoryRouter initialEntries={['/panel/settings']}><App /></MemoryRouter></AlertProvider>)
  await waitFor(() => expect(enElMenu(/Configuración/)).toBeInTheDocument(), { timeout: 5000 })
  await waitFor(() => expect(mock.getPerfil).toHaveBeenCalled())
  fireEvent.click(enElMenu(/Configuración/))
  return screen.findByLabelText('Nombre', {}, { timeout: 5000 })
}

// Las pantallas se cargan aparte: con toda la suite en paralelo, importarlas en medio del test se comía el tiempo de espera.
beforeAll(() => Promise.all([import('./components/FeesServicesView'), import('./components/SettingsView'), import('./components/DashboardHome')]), 30000)

describe('App: panel que no puede cargar', () => {
  it('si la sesión no vale, vuelve al login una sola vez y no queda pidiendo en bucle', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mock.getMe.mockResolvedValue({ id: 1, rol: 'PSIQUIATRA', nombre: 'Lucía', aceptoTerminos: true, terminosAceptados: true })
    mock.getMySubscription.mockReset().mockRejectedValue(new Error('Unauthorized'))
    render(<AlertProvider><MemoryRouter initialEntries={['/panel']}><App /></MemoryRouter></AlertProvider>)
    expect(await screen.findByText('Tu sesión venció. Volvé a ingresar.', {}, { timeout: 5000 })).toBeInTheDocument()
    await new Promise(r => setTimeout(r, 300))
    expect(mock.getMySubscription).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem('tranqui_user')).toBeNull()
  })
})

describe('App: sesión única', () => {
  it('si la cuenta entró en otro lado, vuelve al login y dice por qué', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mock.getMe.mockResolvedValue({ id: 1, rol: 'PSIQUIATRA', nombre: 'Lucía', aceptoTerminos: true, terminosAceptados: true })
    mock.getMySubscription.mockReset().mockImplementation(async () => {
      window.dispatchEvent(new Event('tranqui:sesion-cerrada'))
      throw new Error('Tu sesión se cerró')
    })
    localStorage.setItem('tranqui_user', JSON.stringify({ id: 1, rol: 'PSIQUIATRA' }))
    render(<AlertProvider><MemoryRouter initialEntries={['/panel']}><App /></MemoryRouter></AlertProvider>)
    expect(await screen.findAllByText('Tu sesión se cerró', {}, { timeout: 5000 })).toHaveLength(1)
    expect(localStorage.getItem('tranqui_user')).toBeNull()
  })
})

describe('App: sesión única con la pantalla quieta', () => {
  it('se entera sola de que la cuenta entró en otro navegador', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      mock.getMe.mockResolvedValue({ id: 9, rol: 'PACIENTE', nombre: 'Juana', aceptoTerminos: true, terminosAceptados: true })
      render(<AlertProvider><MemoryRouter initialEntries={['/']}><App /></MemoryRouter></AlertProvider>)
      await waitFor(() => expect(localStorage.getItem('tranqui_user')).not.toBeNull())
      mock.getMe.mockImplementation(async () => {
        window.dispatchEvent(new Event('tranqui:sesion-cerrada'))
        throw new Error('Tu sesión se cerró')
      })
      await vi.advanceTimersByTimeAsync(5100)
      expect(await screen.findByText('Tu sesión se cerró')).toBeInTheDocument()
      expect(localStorage.getItem('tranqui_user')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('App: guardado del perfil profesional', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    servidor = {
      id: 1, nombre: 'Lucía', apellido: 'Paz', name: 'Lucía Paz', ofreceOnline: true, verificado: true,
      tariffs: [{ id: 'particular', label: 'Consulta', price: 100, enabled: true, requiereAgenda: true }],
    }
    mock.getMe.mockResolvedValue({ id: 1, rol: 'PSIQUIATRA', nombre: 'Lucía', aceptoTerminos: true, terminosAceptados: true })
    mock.getMySubscription.mockResolvedValue({ status: 'ACTIVE', currentPeriodEnd: new Date(Date.now() + 9e9).toISOString() })
    mock.getPerfil.mockImplementation(async () => servidor)
    mock.actualizarPerfil.mockReset().mockImplementation(async (datos: object) => (servidor = { ...datos }))
    mock.actualizarConfigAgenda.mockImplementation(async (datos: object) => (servidor = { ...servidor, ...datos }))
  })

  it('editar en Configuración y guardar enseguida en Honorarios o Agenda conserva todo', async () => {
    fireEvent.change(await abrirConfiguracion(), { target: { value: 'Lucila' } })
    fireEvent.click(enElMenu(/Honorarios/))
    fireEvent.click((await screen.findAllByRole('button', { name: /Guardar/ }, { timeout: 15000 }))[0])
    await waitFor(() => expect(mock.actualizarPerfil).toHaveBeenCalledTimes(2))
    expect(mock.actualizarPerfil.mock.calls[0][0]).toMatchObject({ nombre: 'Lucila', tariffs: servidor.tariffs })
    expect(mock.actualizarPerfil.mock.calls[1][0]).toMatchObject({ nombre: 'Lucila', tariffs: [{ id: 'particular' }] })

    fireEvent.click(enElMenu(/Agenda/))
    fireEvent.click(await screen.findByText('Guardar agenda'))
    await waitFor(() => expect(servidor).toMatchObject({ nombre: 'Lucila', duracionTurnoMinutos: 30 }))
  })
})
