import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import MyTicketsView from './MyTicketsView'
import { api } from '../api/api'

const showAlert = vi.fn()
vi.mock('../context/AlertContext', () => ({ useAlert: () => ({ showAlert }) }))
vi.mock('../api/api', () => ({ api: { getMisTickets: vi.fn(), getTicket: vi.fn(), crearTicket: vi.fn(), responderTicket: vi.fn() } }))

const ticket = { id: 5, asunto: 'Problema con un pago', estado: 'RESUELTO', mensajes: [{ id: 1, deAdmin: false, contenido: 'No me toma la tarjeta', fechaEnvio: '2026-12-20T10:00:00' }, { id: 2, deAdmin: true, autorNombre: 'Ana', contenido: 'Ya quedó', fechaEnvio: '2026-12-20T11:00:00' }] }

beforeEach(() => {
  vi.clearAllMocks()
  Element.prototype.scrollIntoView = vi.fn()
})

it('sin consultas invita a escribir, valida y abre la que se envió', async () => {
  vi.mocked(api.getMisTickets).mockResolvedValue([])
  vi.mocked(api.crearTicket).mockResolvedValue({ id: 5 })
  vi.mocked(api.getTicket).mockResolvedValue({ ...ticket, estado: 'PENDIENTE' })
  const user = userEvent.setup()
  render(<MyTicketsView onClose={() => {}} />)

  await user.click(await screen.findByRole('button', { name: 'Escribir a soporte' }))
  await user.click(screen.getByRole('button', { name: 'Enviar' }))
  expect(showAlert).toHaveBeenCalledWith('Completá el asunto y el mensaje.', 'error')
  expect(api.crearTicket).not.toHaveBeenCalled()

  await user.type(screen.getByLabelText('Asunto'), ' Problema con un pago ')
  await user.type(screen.getByLabelText('Mensaje'), 'No me toma la tarjeta')
  await user.click(screen.getByRole('button', { name: 'Enviar' }))
  expect(api.crearTicket).toHaveBeenCalledWith({ asunto: 'Problema con un pago', mensaje: 'No me toma la tarjeta' })
  expect(await screen.findByText('Soporte · Ana', { exact: false })).toBeInTheDocument()
  expect(screen.getByText('Pendiente')).toBeInTheDocument()
})

it('abre una resuelta, la reabre con Enter y vuelve a la lista', async () => {
  vi.mocked(api.getMisTickets).mockResolvedValue([{ ...ticket, ultimoMensaje: 'Ya quedó', fechaActualizacion: '2026-12-20T11:00:00' }])
  vi.mocked(api.getTicket).mockResolvedValue(ticket)
  vi.mocked(api.responderTicket).mockResolvedValue({ ...ticket, estado: 'ACTIVO' })
  const cerrar = vi.fn()
  const user = userEvent.setup()
  render(<MyTicketsView onClose={cerrar} />)

  await user.click(await screen.findByRole('button', { name: /Problema con un pago/ }))
  expect(await screen.findByText(/está resuelta/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Reabrir' })).toBeDisabled()
  await user.type(screen.getByLabelText('Mensaje'), 'Volvió a pasar{Enter}')
  expect(api.responderTicket).toHaveBeenCalledWith(5, 'Volvió a pasar')
  await waitFor(() => expect(screen.getByText('En curso')).toBeInTheDocument())

  await user.click(screen.getByRole('button', { name: 'Volver a mis consultas' }))
  expect(await screen.findByRole('button', { name: 'Nueva consulta' })).toBeInTheDocument()
  expect(api.getMisTickets).toHaveBeenCalledTimes(2)
  await user.click(screen.getByRole('button', { name: 'Cerrar' }))
  expect(cerrar).toHaveBeenCalled()
})

it('si no puede abrir la consulta lo dice y vuelve a la lista', async () => {
  vi.mocked(api.getMisTickets).mockResolvedValue([ticket])
  vi.mocked(api.getTicket).mockRejectedValue(new Error('caído'))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  render(<MyTicketsView onClose={() => {}} />)
  await userEvent.click(await screen.findByRole('button', { name: /Problema con un pago/ }))
  await waitFor(() => expect(showAlert).toHaveBeenCalledWith('No se pudo abrir la consulta.', 'error'))
  expect(screen.getByRole('button', { name: 'Nueva consulta' })).toBeInTheDocument()
})
