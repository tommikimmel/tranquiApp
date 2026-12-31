import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import PatientsView from './PatientsView'
import PatientSearchBar from './PatientSearchBar'
import VisitorsView from './VisitorsView'
import { api } from '../api/api'
import type { Patient } from '../hooks/usePatients'

const ws = vi.hoisted(() => ({ suscripciones: {} as Record<string, (m: { body: string }) => void>, publish: vi.fn() }))
vi.mock('@stomp/stompjs', () => ({
  Client: class {
    onConnect?: () => void
    connected = true
    publish = ws.publish
    subscribe(destino: string, alLlegar: (m: { body: string }) => void) { ws.suscripciones[destino] = alLlegar }
    activate() { setTimeout(() => this.onConnect?.()) }
    deactivate() {}
  },
}))
vi.mock('sockjs-client', () => ({ default: class {} }))
vi.mock('../context/AlertContext', () => ({ useAlert: () => ({ showAlert: vi.fn() }) }))
vi.mock('../api/api', () => ({
  api: { getPacientesAtendidos: vi.fn(), getChatCanales: vi.fn(), getChatHistorial: vi.fn(), getChatCanalesVisitadores: vi.fn() },
  getBackendOrigin: () => '',
}))

const paciente = { id: 7, nombre: 'Ana Gómez', email: 'ana@x.com', dni: '', numeroDocumento: 30111222, tipoDocumento: 'DNI' } as Patient

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn()
  vi.spyOn(console, 'log').mockImplementation(() => {})
  ws.publish.mockReset()
  vi.mocked(api.getPacientesAtendidos).mockResolvedValue([paciente])
  vi.mocked(api.getChatCanales).mockResolvedValue([])
  vi.mocked(api.getChatHistorial).mockResolvedValue({ content: [] })
  vi.mocked(api.getChatCanalesVisitadores).mockResolvedValue([{ id: 7, nombre: 'Visitador', email: 'v@x.com', specialty: 'Lab' }])
})

it('la ficha muestra el documento que viene en numeroDocumento', async () => {
  render(<MemoryRouter><PatientsView /></MemoryRouter>)
  expect(await screen.findByText('30111222')).toBeInTheDocument()
})

it('el buscador de pacientes muestra el documento que viene en numeroDocumento', () => {
  render(<PatientSearchBar patients={[paciente]} filteredPatients={[paciente]} loadingPatients={false} searchQuery="ana"
    onSearchQueryChange={() => {}} selectedPatient={null} onSelectPatient={() => {}} />)
  fireEvent.focus(screen.getByRole('textbox'))
  expect(screen.getByText('DNI: 30111222')).toBeInTheDocument()
})

it.each([
  ['pacientes', async () => { render(<MemoryRouter><PatientsView /></MemoryRouter>) }],
  ['visitadores', async () => { render(<VisitorsView />); fireEvent.click(await screen.findByRole('button', { name: /Visitador/ })) }],
])('chat con %s: limita el largo, no envía vacíos y si se rechaza muestra el motivo con el texto', async (_quien, abrir) => {
  await abrir()
  const campo = await screen.findByRole('textbox', { name: /^(Mensaje|Responder a Visitador)$/ })
  expect(campo).toHaveAttribute('maxLength', '2000')
  await act(() => new Promise(r => setTimeout(r)))

  fireEvent.change(campo, { target: { value: '   ' } })
  fireEvent.click(screen.getByRole('button', { name: 'Enviar' }))
  expect(ws.publish).not.toHaveBeenCalled()

  fireEvent.change(campo, { target: { value: 'Hola' } })
  fireEvent.click(screen.getByRole('button', { name: 'Enviar' }))
  expect(ws.publish).toHaveBeenCalledTimes(1)
  expect(campo).toHaveValue('')

  act(() => ws.suscripciones['/user/queue/errores']({ body: JSON.stringify({ destinatarioId: 7, mensaje: 'No podés escribirle a esta persona.' }) }))
  expect(screen.getByRole('alert')).toHaveTextContent('No podés escribirle a esta persona.')
  expect(campo).toHaveValue('Hola')
})
