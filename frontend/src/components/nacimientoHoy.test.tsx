import { render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import CompleteProfileModal from './CompleteProfileModal'
import ConfiguracionInicial from './ConfiguracionInicial'
import EditPatientModal from './EditPatientModal'
import SettingsView from './SettingsView'
import { AlertProvider } from '../context/AlertContext'
import type { Patient } from '../hooks/usePatients'

vi.mock('../api/api', () => ({
  api: {
    getMySubscription: vi.fn().mockResolvedValue(null),
    obtenerSuscripcionNovedades: vi.fn().mockResolvedValue({ recibir: true }),
    getFinanciadores: vi.fn().mockResolvedValue({ financiadores: [] }),
  },
}))
vi.mock('./AddressMapPicker', () => ({ default: () => null }))
vi.mock('./DateInputDDMMYYYY', () => ({ default: ({ max }: { max?: string }) => <output data-testid="fecha">{max}</output> }))

const nada = () => {}
const guardar = async () => {}
const pantallas: [string, ReactElement][] = [
  ['CompleteProfileModal', <CompleteProfileModal user={{}} onComplete={nada} onLogout={nada} />],
  ['EditPatientModal', <EditPatientModal patient={{ id: '1', name: 'Ana' } as unknown as Patient} onClose={nada} onSaved={nada} />],
  ['ConfiguracionInicial', <ConfiguracionInicial medicoInfo={{}} disponibilidad={{ ONLINE: [], PRESENCIAL: [] }} mpConectado={false} mpHabilitado={false}
    onGuardarPerfil={guardar} onGuardarDisponibilidad={guardar} onConectarMp={nada} />],
  ['SettingsView', <SettingsView medicoInfo={{ id: 7, nombre: 'Lucía' }} onSave={guardar} mpConnected onConnect={nada} onDisconnect={nada}
    googleConnected onConnectGoogle={nada} onDisconnectGoogle={nada} />],
]

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn()
  vi.stubEnv('TZ', 'America/Argentina/Buenos_Aires')
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs() })

it.each(pantallas)('%s: a las 23:30 y a las 00:30 de Argentina, la fecha de nacimiento llega hasta el día local', (_nombre, pantalla) => {
  for (const [ahora, hoy] of [
    ['2027-01-01T02:30:00Z', '2026-12-31'],
    ['2027-01-01T03:30:00Z', '2027-01-01'],
  ]) {
    vi.useFakeTimers({ now: new Date(ahora) })
    const { unmount } = render(<AlertProvider>{pantalla}</AlertProvider>)
    expect(screen.getByTestId('fecha')).toHaveTextContent(hoy)
    unmount()
  }
})
