import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AlertProvider } from '../context/AlertContext'
import { api } from '../api/api'
import LoginPage from './LoginPage'
import MiCuentaView from './MiCuentaView'
import SettingsView from './SettingsView'

// Con el embudo prendido: la casilla del registro y el interruptor de Mi Cuenta y de Configuración.
vi.mock('../constants/features', () => ({ EMBUDO_WEB: true, GOOGLE_LOGIN_ENABLED: false, DEMO_ACTIVA: false }))
vi.mock('./AddressMapPicker', () => ({ default: () => null }))
vi.mock('./HorasAdmin', () => ({ default: () => null }))
vi.mock('../api/api', () => {
  const respuestas: Record<string, unknown> = {}
  return { api: new Proxy(respuestas, { get: (t, k: string) => (t[k] ??= vi.fn().mockResolvedValue({})) }), getBackendOrigin: () => '' }
})
const mock = vi.mocked(api)
const TITULO = 'Usar mis datos para estadísticas'

const envolver = (hijo: React.ReactNode) => render(<AlertProvider><MemoryRouter>{hijo}</MemoryRouter></AlertProvider>)

describe('permiso de análisis', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mock.obtenerPermisoAnalisis.mockResolvedValue({ acepta: null })
    mock.decidirPermisoAnalisis.mockResolvedValue({ acepta: true })
  })

  it('en el registro la casilla no viene marcada, no es obligatoria y manda lo que se eligió', async () => {
    window.history.pushState({}, '', '/login?registro&paciente')
    envolver(<LoginPage onLoginSuccess={() => {}} onBack={() => {}} />)
    const casilla = screen.getByRole('checkbox', { name: /Permito que Tranqui use/ })
    expect(casilla).not.toBeChecked()
    fireEvent.change(screen.getByLabelText(/^Nombre/), { target: { value: 'Ana' } })
    fireEvent.change(screen.getByLabelText(/^Apellido/), { target: { value: 'Paz' } })
    fireEvent.change(document.querySelector('input[type="email"]')!, { target: { value: 'ana@mail.com' } })
    fireEvent.change(document.querySelector('input[type="password"]')!, { target: { value: 'Clave1234' } })
    fireEvent.click(screen.getByRole('checkbox', { name: /Acepto los/ }))
    fireEvent.submit(casilla.closest('form')!)
    await waitFor(() => expect(mock.register).toHaveBeenCalledWith(expect.objectContaining({ aceptaAnalisis: false })))
  })

  it('Mi Cuenta guarda el cambio y, si falla, vuelve atrás', async () => {
    mock.getMiCuenta.mockResolvedValue({ id: 3, nombre: 'Ana', email: 'ana@mail.com' })
    envolver(<MiCuentaView onLogout={() => {}} />)
    const interruptor = await screen.findByRole('checkbox', { name: TITULO })
    expect(interruptor).not.toBeChecked()
    fireEvent.click(interruptor)
    await waitFor(() => expect(mock.decidirPermisoAnalisis).toHaveBeenCalledWith(true))
    await waitFor(() => expect(interruptor).toBeEnabled())
    expect(interruptor).toBeChecked()

    mock.decidirPermisoAnalisis.mockRejectedValue(new Error('No se pudo'))
    fireEvent.click(interruptor)
    expect(await screen.findByText('No se pudo')).toBeInTheDocument()
    expect(interruptor).toBeChecked()
  })

  it('Configuración lo muestra al profesional, con su texto', async () => {
    mock.obtenerPermisoAnalisis.mockResolvedValue({ acepta: true })
    envolver(
      <SettingsView medicoInfo={{ id: 2, name: 'Dra. Ana Paz' }} onSave={vi.fn()} mpConnected={false} onConnect={() => {}} onDisconnect={() => {}}
        googleConnected={false} onConnectGoogle={() => {}} onDisconnectGoogle={() => {}} initialTab="avisos" />,
    )
    const interruptor = await screen.findByRole('checkbox', { name: TITULO })
    expect(interruptor).toBeChecked()
    expect(screen.getByText(/lo que hablo con mis pacientes/)).toBeInTheDocument()
    fireEvent.click(interruptor)
    await waitFor(() => expect(mock.decidirPermisoAnalisis).toHaveBeenCalledWith(false))
  })

  it('no se muestra si no se pudo saber qué eligió', async () => {
    mock.getMiCuenta.mockResolvedValue({ id: 3, nombre: 'Ana', email: 'ana@mail.com' })
    mock.obtenerPermisoAnalisis.mockRejectedValue(new Error('404'))
    envolver(<MiCuentaView onLogout={() => {}} />)
    expect(await screen.findByRole('checkbox', { name: 'Mis turnos' })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: TITULO })).not.toBeInTheDocument()
  })
})
