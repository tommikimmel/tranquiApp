import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import LandingPage from './LandingPage'
import { api } from '../api/api'

const ws = vi.hoisted(() => ({ avisos: [] as ((m: { body: string }) => void)[], mensajes: [] as ((m: { body: string }) => void)[], errores: [] as ((m: { body: string }) => void)[], publish: vi.fn() }))
vi.mock('@stomp/stompjs', () => ({
  Client: class {
    onConnect?: () => void
    connected = true
    publish = ws.publish
    constructor(opciones: { onConnect?: () => void }) { this.onConnect = opciones.onConnect }
    subscribe(destino: string, alLlegar: (m: { body: string }) => void) {
      (destino.startsWith('/topic') ? ws.avisos : destino.endsWith('/errores') ? ws.errores : ws.mensajes).push(alLlegar)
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
  ws.errores.length = 0
  ws.publish.mockReset()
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

it('la tarjeta muestra la duración del profesional y la pasa a la reserva', async () => {
  mock.getMedicos.mockResolvedValue([{ ...medico(1, 'Lic. Uno'), duracionTurnoMinutos: 30 }])
  const onBook = vi.fn()
  render(<LandingPage currentUser={null} onBook={onBook} onNavigateToDashboard={() => {}} onLogout={() => {}} onGoToDashboard={() => {}} />)
  expect(await screen.findByText(/^30 min ·/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('heading', { name: 'Lic. Uno' }))
  expect(onBook).toHaveBeenCalledWith(expect.objectContaining({ duracionTurnoMinutos: 30 }))
})

it('el chat limita el largo, no envía vacíos y si el mensaje se rechaza muestra el motivo con el texto', async () => {
  abrir()
  fireEvent.click(await screen.findByRole('button', { name: 'Chatear' }))
  await waitFor(() => expect(ws.errores.length).toBeGreaterThan(0))
  const campo = screen.getByRole('textbox', { name: 'Mensaje' })
  expect(campo).toHaveAttribute('maxLength', '2000')
  fireEvent.change(campo, { target: { value: '  ' } })
  fireEvent.click(screen.getByRole('button', { name: 'Enviar' }))
  expect(ws.publish).not.toHaveBeenCalled()

  fireEvent.change(campo, { target: { value: 'Hola' } })
  fireEvent.click(screen.getByRole('button', { name: 'Enviar' }))
  expect(campo).toHaveValue('')
  await act(async () => ws.errores[0]({ body: JSON.stringify({ destinatarioId: 1, mensaje: 'El mensaje no se pudo entregar.' }) }))
  expect(screen.getByRole('alert')).toHaveTextContent('El mensaje no se pudo entregar.')
  expect(campo).toHaveValue('Hola')
})

it.each([
  ['23:30', '2027-01-01T02:30:00Z', '2026-12-31', '2027-01-01'],
  ['00:30', '2027-01-01T03:30:00Z', '2027-01-01', '2027-01-02'],
])('a las %s de Argentina, "Hoy" y "Mañana" del buscador son el día local y el siguiente', async (_hora, ahora, hoy, manana) => {
  vi.stubEnv('TZ', 'America/Argentina/Buenos_Aires')
  vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date(ahora) })
  try {
    mock.getConteosDisponibilidad.mockClear()
    abrir()
    await screen.findByRole('heading', { name: 'Lic. Uno' })
    for (const [boton, fecha] of [['Hoy', hoy], ['Mañana', manana]]) {
      fireEvent.click(screen.getByRole('button', { name: 'Filtrar por disponibilidad en una fecha' }))
      fireEvent.click(screen.getByRole('button', { name: boton }))
      await waitFor(() => expect(mock.getConteosDisponibilidad).toHaveBeenLastCalledWith(['1'], fecha))
    }
    // El campo manual también acepta hoy y rechaza ayer.
    fireEvent.click(screen.getByRole('button', { name: 'Filtrar por disponibilidad en una fecha' }))
    const campo = screen.getByLabelText(/O elegí otra fecha/)
    const ayer = hoy === '2026-12-31' ? '30/12/2026' : '31/12/2026'
    fireEvent.change(campo, { target: { value: ayer } })
    expect(screen.getByLabelText(/O elegí otra fecha/)).toBeInTheDocument()
    fireEvent.change(campo, { target: { value: hoy.split('-').reverse().join('/') } })
    await waitFor(() => expect(mock.getConteosDisponibilidad).toHaveBeenLastCalledWith(['1'], hoy))
  } finally {
    vi.unstubAllEnvs()
  }
})

it.each([
  ['23:30', '2027-01-01T02:30:00Z', '2026-12-31', '2027-01-01'],
  ['00:30', '2027-01-01T03:30:00Z', '2027-01-01', '2027-01-02'],
])('a las %s de Argentina, el botón de la videollamada sale en el turno de hoy y no en el de mañana', async (_hora, ahora, hoy, manana) => {
  vi.stubEnv('TZ', 'America/Argentina/Buenos_Aires')
  vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date(ahora) })
  try {
    mock.getMisTurnos.mockResolvedValue([
      turno({ id: 5, fecha: hoy, meetLink: 'https://meet.test/hoy' }),
      turno({ id: 6, fecha: manana, meetLink: 'https://meet.test/manana' }),
    ])
    const { container } = abrir()
    await waitFor(() => expect(container.querySelector('a[href="https://meet.test/hoy"]')).not.toBeNull())
    expect(container.querySelector('a[href="https://meet.test/manana"]')).toBeNull()
  } finally {
    vi.unstubAllEnvs()
  }
})
