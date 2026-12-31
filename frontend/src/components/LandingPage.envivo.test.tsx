import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import LandingPage from './LandingPage'
import { api } from '../api/api'

const ws = vi.hoisted(() => ({ avisos: [] as ((m: { body: string }) => void)[], mensajes: [] as ((m: { body: string }) => void)[] }))
vi.mock('@stomp/stompjs', () => ({
  Client: class {
    onConnect?: () => void
    constructor(opciones: { onConnect?: () => void }) { this.onConnect = opciones.onConnect }
    subscribe(destino: string, alLlegar: (m: { body: string }) => void) {
      (destino.startsWith('/topic') ? ws.avisos : ws.mensajes).push(alLlegar)
    }
    activate() { setTimeout(() => this.onConnect?.()) }
    deactivate() {}
  },
}))
vi.mock('sockjs-client', () => ({ default: class {} }))
vi.mock('../context/AlertContext', () => ({ useAlert: () => ({ showAlert: vi.fn() }) }))
vi.mock('../api/api', () => {
  const mocks = new Proxy({} as Record<string, unknown>, { get: (t, k: string) => (t[k] ??= vi.fn()) })
  return { api: mocks, getBackendOrigin: () => '', ENDPOINTS_AVISOS_EN_VIVO: ['/ws-notificaciones'] }
})
const mock = vi.mocked(api)

const medico = (id: number, name: string) => ({
  id, name, initials: 'XX', specialty: 'Psicología', degree: 'Lic.', matricula: `MP${id}`, tags: [], price: 1000, tariffs: [],
})
const turno = (extra = {}) => ({
  id: 5, patientName: 'Lic. Uno', hour: '10', horaInicio: '10:30', fecha: '2027-01-10', type: 'Consulta', status: 'confirmed',
  modalidad: 'ONLINE', ocupaAgenda: true, ...extra,
})
const PACIENTE = { id: 1, nombre: 'Martina', rol: 'PACIENTE' }
const abrir = () => render(<LandingPage currentUser={PACIENTE} onNavigateToDashboard={() => {}} onLogout={() => {}} onGoToDashboard={() => {}} />)
const volverALaPestana = () => act(async () => { window.dispatchEvent(new Event('focus')) })

beforeEach(() => {
  ws.avisos.length = 0
  ws.mensajes.length = 0
  Element.prototype.scrollIntoView = vi.fn()
  vi.spyOn(console, 'log').mockImplementation(() => {})
  mock.getMedicos.mockReset().mockResolvedValue([medico(1, 'Lic. Uno')])
  mock.getMisTurnos.mockReset().mockResolvedValue([])
  mock.getMisRecetas.mockReset().mockResolvedValue([])
  mock.getChatCanales.mockReset().mockResolvedValue([])
  mock.getChatHistorial.mockReset().mockResolvedValue({ content: [] })
  mock.getConteosDisponibilidad.mockReset().mockResolvedValue({ '1': 2, '2': 1 })
})
afterEach(() => { vi.useRealTimers() })

it('al volver a la pestaña aparece el profesional recién publicado, con los filtros puestos y sin esqueletos', async () => {
  const { container } = abrir()
  await screen.findByRole('heading', { name: 'Lic. Uno' })
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'dos' } })
  expect(screen.queryByRole('heading', { name: 'Lic. Uno' })).not.toBeInTheDocument()

  let responder!: (v: unknown) => void
  mock.getMedicos.mockReturnValueOnce(new Promise((r) => { responder = r }))
  await volverALaPestana()
  expect(container.querySelector('.pro-card--skeleton')).toBeNull()
  await act(async () => responder([medico(1, 'Lic. Uno'), medico(2, 'Lic. Dos')]))

  expect(screen.getByRole('heading', { name: 'Lic. Dos' })).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Lic. Uno' })).not.toBeInTheDocument()
  expect(screen.getByRole('searchbox')).toHaveValue('dos')
})

it('el listado se actualiza solo cada minuto y un pedido que falla no lo vacía', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  abrir()
  await screen.findByRole('heading', { name: 'Lic. Uno' })
  mock.getMedicos.mockRejectedValueOnce(new Error('caído'))
  await act(() => vi.advanceTimersByTimeAsync(60_000))
  expect(screen.getByRole('heading', { name: 'Lic. Uno' })).toBeInTheDocument()

  mock.getMedicos.mockResolvedValue([medico(1, 'Lic. Uno'), medico(2, 'Lic. Dos')])
  await act(() => vi.advanceTimersByTimeAsync(60_000))
  expect(screen.getByRole('heading', { name: 'Lic. Dos' })).toBeInTheDocument()
})

it('con el filtro de fecha puesto, el refresco no muestra por un momento a quien no tiene lugar', async () => {
  mock.getMedicos.mockResolvedValue([medico(1, 'Lic. Uno'), medico(2, 'Lic. Dos')])
  mock.getConteosDisponibilidad.mockResolvedValue({ '1': 2, '2': 0 })
  abrir()
  await screen.findByRole('heading', { name: 'Lic. Dos' })
  fireEvent.click(screen.getByRole('button', { name: 'Filtrar por disponibilidad en una fecha' }))
  fireEvent.click(screen.getByRole('button', { name: 'Hoy' }))
  await waitFor(() => expect(screen.queryByRole('heading', { name: 'Lic. Dos' })).not.toBeInTheDocument())

  mock.getConteosDisponibilidad.mockReturnValue(new Promise(() => {}))
  await volverALaPestana()
  await waitFor(() => expect(mock.getConteosDisponibilidad).toHaveBeenCalledTimes(2))
  expect(screen.queryByRole('heading', { name: 'Lic. Dos' })).not.toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Lic. Uno' })).toBeInTheDocument()
})

it('el aviso de turno reprogramado cambia la fecha en el Inicio y en el detalle abierto', async () => {
  mock.getMisTurnos.mockResolvedValue([turno()])
  abrir()
  fireEvent.click(await screen.findByText(/10\/01\/2027 · 10:30 hs/))
  const detalle = (await screen.findByText('Detalle del turno', {}, { timeout: 5000 })).closest('.app-modal-card') as HTMLElement
  expect(within(detalle).getByText(/10\/01\/2027/)).toBeInTheDocument()

  mock.getMisTurnos.mockResolvedValue([turno({ fecha: '2027-01-12', hour: '11', horaInicio: '11:15' })])
  await waitFor(() => expect(ws.avisos.length).toBeGreaterThan(0))
  await act(async () => ws.avisos[0]({ body: JSON.stringify({ tipo: 'TURNO_REPROGRAMADO' }) }))

  const inicio = within(screen.getByRole('region', { name: 'Mis Próximos Turnos' }))
  expect(await inicio.findByText(/12\/01\/2027 · 11:15 hs/)).toBeInTheDocument()
  expect(within(detalle).getByText(/12\/01\/2027/)).toBeInTheDocument()
})

it('el botón del chat avisa los mensajes sin leer sin abrirlo, y deja de avisar al leerlos', async () => {
  mock.getChatCanales.mockResolvedValue([{ id: 2, nombre: 'Lic. Dos', email: 'dos@x.com', mensajesSinLeer: 1 }])
  abrir()
  expect(await screen.findByRole('status', { name: 'Tenés mensajes nuevos' })).toBeInTheDocument()

  // Abrir la conversación la marca como leída en el servidor.
  mock.getChatHistorial.mockImplementation(async () => {
    mock.getChatCanales.mockResolvedValue([{ id: 2, nombre: 'Lic. Dos', email: 'dos@x.com', mensajesSinLeer: 0 }])
    return { content: [] }
  })
  fireEvent.click(screen.getByRole('button', { name: 'Abrir chat con profesionales' }))
  fireEvent.click(await screen.findByRole('button', { name: /dos@x.com/ }))
  await waitFor(() => expect(mock.getChatHistorial).toHaveBeenCalledTimes(1))
  expect(screen.queryByRole('status', { name: 'Tenés mensajes nuevos' })).not.toBeInTheDocument()

  // Llega otro con la conversación a la vista: se lee en el momento, no queda pendiente al cerrar.
  mock.getChatCanales.mockResolvedValue([{ id: 2, nombre: 'Lic. Dos', email: 'dos@x.com', mensajesSinLeer: 1 }])
  await act(async () => ws.mensajes[0]({ body: JSON.stringify({ id: 9, remitenteId: 2, destinatarioId: 1, contenido: 'hola' }) }))
  expect(screen.getByText('hola')).toBeInTheDocument()
  expect(mock.getChatHistorial).toHaveBeenCalledTimes(2)
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar chat' }))
  await act(async () => {})
  expect(screen.queryByRole('status', { name: 'Tenés mensajes nuevos' })).not.toBeInTheDocument()

  // Con el chat cerrado, uno nuevo avisa; y al volver a entrar a la misma conversación se lee.
  mock.getChatCanales.mockResolvedValue([{ id: 2, nombre: 'Lic. Dos', email: 'dos@x.com', mensajesSinLeer: 1 }])
  await act(async () => ws.mensajes[0]({ body: JSON.stringify({ id: 10, remitenteId: 2, destinatarioId: 1, contenido: 'chau' }) }))
  expect(screen.getByRole('status', { name: 'Tenés mensajes nuevos' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Abrir chat con profesionales' }))
  fireEvent.click(await screen.findByRole('button', { name: /dos@x.com/ }))
  await waitFor(() => expect(mock.getChatHistorial).toHaveBeenCalledTimes(3))
})
