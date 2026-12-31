import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { AlertProvider } from './context/AlertContext'
import { api } from './api/api'

// El aviso en vivo entra por acá: cada suscripción guarda la función que recibe los mensajes.
const suscripciones = vi.hoisted(() => [] as ((m: { body: string }) => void)[])
const rechazos = vi.hoisted(() => [] as unknown[])
vi.mock('@stomp/stompjs', () => ({
  Client: class {
    config: { onConnect?: () => void }
    constructor(config: { onConnect?: () => void }) { this.config = config }
    activate() { setTimeout(() => this.config.onConnect?.()) }
    deactivate() {}
    subscribe(_canal: string, alRecibir: (m: { body: string }) => void) { suscripciones.push(alRecibir) }
  },
}))
vi.mock('sockjs-client', () => ({ default: class {} }))
vi.mock('./components/AddressMapPicker', () => ({ default: () => null }))
vi.mock('./components/ChoosePlanView', () => ({ default: () => <p>Pantalla de planes</p> }))
vi.mock('./components/DashboardHome', () => ({
  default: ({ externalEvents, allAppointments, onStatsPeriodChange, onUpdateAttendance }: {
    externalEvents: { title: string }[]; allAppointments: { patientName: string }[]; onStatsPeriodChange: (p: string) => void
    onUpdateAttendance: (id: number, asistencia: string) => Promise<void>
  }) => (
    <div>
      <p>Inicio cargado</p>
      {externalEvents.map(e => <p key={e.title}>{e.title}</p>)}
      {allAppointments.map(a => <p key={a.patientName}>{a.patientName}</p>)}
      <button onClick={() => onStatsPeriodChange('SEMANAL')}>Semanal</button>
      <button onClick={() => onUpdateAttendance(7, 'AUSENTE').catch(e => { rechazos.push(e) })}>Marcar ausente</button>
    </div>
  ),
}))
vi.mock('./utils/configuracionInicial', () => ({ requisitosConfiguracionInicial: () => ({ completa: true }) }))
vi.mock('./api/api', () => {
  const respuestas: Record<string, unknown> = {}
  const mocks = new Proxy(respuestas, { get: (t, k: string) => (t[k] ??= vi.fn()) })
  return { api: mocks, getBackendOrigin: () => '', ENDPOINTS_AVISOS_EN_VIVO: ['/ws'], EVENTO_SESION_CERRADA: 'tranqui:sesion-cerrada', SESION_CERRADA: 'Tu sesión se cerró' }
})
const mock = vi.mocked(api)

const activa = () => ({ status: 'ACTIVE', currentPeriodEnd: new Date(Date.now() + 9e9).toISOString() })
const avisar = (datos: object) => act(async () => { suscripciones.forEach(s => s({ body: JSON.stringify(datos) })) })
const abrirPanel = () => render(<AlertProvider><MemoryRouter initialEntries={['/panel']}><App /></MemoryRouter></AlertProvider>)
async function abrirPanelCargado() {
  abrirPanel()
  await screen.findByText('Inicio cargado', {}, { timeout: 5000 })
  await waitFor(() => expect(suscripciones.length).toBeGreaterThan(0))
}

beforeAll(() => Promise.all([import('./components/TarjetaEnVerificacion'), import('./components/LoginPage')]), 30000)

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
  suscripciones.length = 0
  localStorage.clear()
  for (const k of ['getTurnosHoy', 'getTurnos', 'getDisponibilidad', 'getNotificaciones', 'getEventosExternosGoogleCalendar', 'getStats',
    'getMercadoPagoStatus', 'getGoogleCalendarStatus', 'getTieneNoLeidos', 'getMedicos'] as const) {
    mock[k].mockReset().mockResolvedValue([] as never)
  }
  mock.getMe.mockReset().mockResolvedValue({ id: 1, rol: 'PSIQUIATRA', nombre: 'Lucía' })
  mock.getMySubscription.mockReset().mockResolvedValue(activa())
  mock.getPerfil.mockReset().mockResolvedValue({ id: 1, name: 'Lucía Paz', verificadoAdmin: true })
})
afterEach(() => { vi.useRealTimers() })

describe('App: activación de la suscripción', () => {
  it('al acreditarse carga el panel solo, aunque al principio el servidor todavía lo rechace', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    mock.getMySubscription.mockResolvedValueOnce({ status: 'SUBSCRIPTION_PENDING' })
    mock.getPerfil.mockRejectedValueOnce(new Error('No se pudo completar la operación.'))
    abrirPanel()
    expect(await screen.findByText('Pantalla de planes', {}, { timeout: 5000 })).toBeInTheDocument()
    expect(mock.getPerfil).not.toHaveBeenCalled()

    await act(() => vi.advanceTimersByTimeAsync(15100))
    expect(mock.getPerfil).toHaveBeenCalledTimes(1)
    await act(() => vi.advanceTimersByTimeAsync(4000))
    expect(await screen.findByText('Inicio cargado')).toBeInTheDocument()
    expect(mock.getTurnos).toHaveBeenCalled()
    expect(localStorage.getItem('tranqui_user')).not.toBeNull()
  })

  it('si la sesión venció mientras carga el panel, vuelve al login', async () => {
    mock.getPerfil.mockRejectedValue(new Error('Unauthorized'))
    abrirPanel()
    expect(await screen.findByText('Tu sesión venció. Volvé a ingresar.', {}, { timeout: 5000 })).toBeInTheDocument()
  })
})

describe('App: sin suscripción', () => {
  it('se llega a Soporte y a las notificaciones, sin cargar el resto del panel', async () => {
    mock.getMySubscription.mockResolvedValue({ status: 'SUBSCRIPTION_PENDING' })
    mock.getNotificaciones.mockResolvedValue([{ id: 1, tipo: 'TICKET', titulo: 'Respondimos tu consulta', mensaje: 'Entrá a verla', leido: false }])
    mock.marcarNotificacionesLeidas.mockReset().mockResolvedValue(undefined)
    mock.getMisTickets.mockReset().mockResolvedValue([])
    abrirPanel()
    expect(await screen.findByText('Pantalla de planes', {}, { timeout: 5000 })).toBeInTheDocument()

    await screen.findByText('1')
    fireEvent.click(screen.getByRole('button', { name: 'Notificaciones' }))
    expect(screen.getByText('Respondimos tu consulta')).toBeInTheDocument()
    expect(mock.marcarNotificacionesLeidas).toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Soporte' }))
    await waitFor(() => expect(mock.getMisTickets).toHaveBeenCalled(), { timeout: 5000 })
    expect(mock.getPerfil).not.toHaveBeenCalled()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })
})

describe('App: verificación de la matrícula', () => {
  const cartel = /Estamos verificando tu matrícula/

  it('el cartel desaparece con el aviso de cuenta verificada', async () => {
    mock.getPerfil.mockResolvedValue({ id: 1, verificadoAdmin: false })
    await abrirPanelCargado()
    expect(await screen.findByText(cartel)).toBeInTheDocument()
    mock.getPerfil.mockResolvedValue({ id: 1, verificadoAdmin: true })
    await avisar({ tipo: 'CUENTA_VERIFICADA', mensaje: '' })
    await waitFor(() => expect(screen.queryByText(cartel)).not.toBeInTheDocument())
  })

  it('también desaparece sin aviso: al volver a la pestaña y con el paso del tiempo', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    mock.getPerfil.mockResolvedValue({ id: 1, verificadoAdmin: false })
    await abrirPanelCargado()
    expect(await screen.findByText(cartel)).toBeInTheDocument()
    const antes = mock.getPerfil.mock.calls.length
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    expect(mock.getPerfil.mock.calls.length).toBe(antes + 1)
    mock.getPerfil.mockResolvedValue({ id: 1, verificadoAdmin: true })
    await act(() => vi.advanceTimersByTimeAsync(61000))
    expect(screen.queryByText(cartel)).not.toBeInTheDocument()
  })
})

describe('App: eventos de Google Calendar', () => {
  const evento = (title: string) => [{ id: title, title, fecha: '2026-12-30', hour: '10:00', endHour: '11:00', allDay: false }]

  it('se actualizan al volver a la pestaña, con un aviso de turno y con el paso del tiempo', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    await abrirPanelCargado()
    mock.getEventosExternosGoogleCalendar.mockResolvedValue(evento('Al volver'))
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    expect(await screen.findByText('Al volver')).toBeInTheDocument()
    mock.getEventosExternosGoogleCalendar.mockResolvedValue(evento('Con aviso'))
    await avisar({ tipo: 'TURNO_RESERVADO', mensaje: '' })
    expect(await screen.findByText('Con aviso')).toBeInTheDocument()
    mock.getEventosExternosGoogleCalendar.mockResolvedValue(evento('Por tiempo'))
    await act(() => vi.advanceTimersByTimeAsync(61000))
    expect(await screen.findByText('Por tiempo')).toBeInTheDocument()
  })
})

describe('App: asistencia', () => {
  it('al marcarla se actualizan los turnos y las estadísticas del período elegido', async () => {
    mock.actualizarAsistencia.mockReset().mockResolvedValue(null)
    await abrirPanelCargado()
    fireEvent.click(screen.getByText('Semanal'))
    mock.getStats.mockClear()
    mock.getTurnos.mockResolvedValue([{ id: 7, patientName: 'Turno actualizado' }])
    fireEvent.click(screen.getByText('Marcar ausente'))
    expect(await screen.findByText('Turno actualizado')).toBeInTheDocument()
    expect(mock.actualizarAsistencia).toHaveBeenCalledWith(7, 'AUSENTE')
    expect(mock.getStats).toHaveBeenCalledWith('SEMANAL')
  })

  it('si el servidor la rechaza, muestra su motivo y le avisa a la ficha', async () => {
    const error = new Error('No podés marcar ausente a un paciente si el turno todavía no empezó.')
    mock.actualizarAsistencia.mockReset().mockRejectedValue(error)
    await abrirPanelCargado()
    fireEvent.click(screen.getByText('Marcar ausente'))
    expect(await screen.findByText(error.message)).toBeInTheDocument()
    expect(rechazos).toEqual([error])
  })
})

describe('App: avisos de turnos en vivo', () => {
  it('un turno nuevo se anuncia como turno, con su fecha y hora reales', async () => {
    await abrirPanelCargado()
    await avisar({ tipo: 'TURNO_RESERVADO', mensaje: 'El paciente Ana Gómez ha reservado un turno para el día 2027-01-05 a las 15:30hs.' })
    const cartel = await screen.findByRole('alertdialog')
    expect(cartel).toHaveTextContent('Nuevo turno reservado')
    expect(cartel).toHaveTextContent('Ana Gómez')
    expect(cartel).toHaveTextContent('05/01/2027 a las 15:30 hs')
    expect(cartel).not.toHaveTextContent('Paciente Registrado')
  })

  it('si el aviso no trae fecha ni hora, no las inventa', async () => {
    await abrirPanelCargado()
    await avisar({ tipo: 'TURNO_RESERVADO', mensaje: 'Turno nuevo' })
    expect(await screen.findByRole('alertdialog')).not.toHaveTextContent(/\d/)
  })

  it('si canceló el profesional, actualiza los turnos sin decir que canceló el paciente', async () => {
    await abrirPanelCargado()
    mock.getTurnos.mockResolvedValue([{ id: 7, patientName: 'Turno actualizado' }])
    await avisar({ tipo: 'TURNO_CANCELADO_PROPIO', mensaje: 'El turno del 2027-01-05 a las 15:30 hs con el paciente Ana Gómez ha sido cancelado.' })
    expect(await screen.findByText('Turno actualizado')).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('las métricas se actualizan con el período elegido, no con el que había al conectarse', async () => {
    await abrirPanelCargado()
    fireEvent.click(screen.getByText('Semanal'))
    mock.getStats.mockClear()
    await avisar({ tipo: 'TURNO_RESERVADO', mensaje: '' })
    await waitFor(() => expect(mock.getStats).toHaveBeenCalledWith('SEMANAL'))
    expect(mock.getStats).not.toHaveBeenCalledWith('MENSUAL')
  })
})
