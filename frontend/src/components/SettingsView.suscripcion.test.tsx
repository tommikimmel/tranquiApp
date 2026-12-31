import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import SettingsView from './SettingsView'
import { AlertProvider } from '../context/AlertContext'
import { api } from '../api/api'

vi.mock('../api/api', () => ({ api: { getMySubscription: vi.fn() } }))
vi.mock('./AddressMapPicker', () => ({ default: () => null }))

const enDias = (dias: number) => new Date(Date.now() + dias * 86_400_000).toISOString()
const futura = enDias(10)
const fecha = new Date(futura).toLocaleDateString('es-AR')

function abrir(suscripcion: object) {
  vi.mocked(api.getMySubscription).mockResolvedValue({ status: 'ACTIVE', plan: { name: 'Consultorio' }, ...suscripcion })
  render(
    <AlertProvider>
      <SettingsView medicoInfo={{ id: 7 }} onSave={vi.fn()} mpConnected onConnect={() => {}} onDisconnect={() => {}}
        googleConnected onConnectGoogle={() => {}} onDisconnectGoogle={() => {}} />
    </AlertProvider>,
  )
  fireEvent.click(screen.getByRole('button', { name: /Suscripción/ }))
}

it('cancelada con un período vigente: dice hasta cuándo se mantiene el acceso', async () => {
  abrir({ cancelAtPeriodEnd: true, currentPeriodEnd: futura })
  expect(await screen.findByText('Cancelada — activa hasta el vencimiento')).toBeInTheDocument()
  expect(screen.getByText(/Mantendrás acceso total/)).toHaveTextContent(`hasta el ${fecha}.`)
})

it.each([['sin período', null], ['con el período vencido', enDias(-1)]])('cancelada %s: no promete acceso', async (_caso, currentPeriodEnd) => {
  abrir({ cancelAtPeriodEnd: true, currentPeriodEnd })
  expect(await screen.findByText('Cancelada')).toBeInTheDocument()
  expect(screen.getByText(/No se realizarán más cobros/)).toBeInTheDocument()
  expect(document.body).not.toHaveTextContent(/Mantendrás acceso|activa hasta/)
})

it.each([['con', futura, true], ['sin', null, false]])('antes de cancelar %s período vigente, la confirmación promete acceso solo si corresponde', async (_caso, currentPeriodEnd, promete) => {
  abrir({ cancelAtPeriodEnd: false, currentPeriodEnd })
  fireEvent.click(await screen.findByRole('button', { name: 'Cancelar renovación automática' }))
  expect(screen.getByText(/deja de aparecer en el buscador/)).toBeInTheDocument()
  expect(screen.queryAllByText(/Mantenés el acceso completo/)).toHaveLength(promete ? 1 : 0)
})
