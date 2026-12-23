import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SettingsView from './SettingsView'
import { AlertProvider } from '../context/AlertContext'

vi.mock('../api/api', () => ({
  api: {
    getMySubscription: vi.fn().mockResolvedValue(null),
    obtenerSuscripcionNovedades: vi.fn().mockResolvedValue({ recibir: true }),
    actualizarSuscripcionNovedades: vi.fn().mockResolvedValue(undefined),
  },
}))

// El buscador de direcciones carga Google Maps: no hace falta para probar el autoguardado.
vi.mock('./AddressMapPicker', () => ({ default: () => null }))

const medicoInfo = {
  id: 7,
  nombre: 'Lucía',
  apellido: 'Fernández',
  numeroDocumento: 30111222,
  telefono: '+54 3515551234',
  verificado: true,
  ofreceOnline: true,
  ofrecePresencial: false,
}

function renderSettings(onSave = vi.fn().mockResolvedValue(undefined)) {
  render(
    <AlertProvider>
      <SettingsView
        medicoInfo={medicoInfo}
        onSave={onSave}
        mpConnected={false}
        onConnect={() => {}}
        onDisconnect={() => {}}
        googleConnected={false}
        onConnectGoogle={() => {}}
        onDisconnectGoogle={() => {}}
      />
    </AlertProvider>,
  )
  return { onSave }
}

describe('SettingsView · autoguardado', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('no tiene botones de guardar y no guarda nada al abrir', async () => {
    const { onSave } = renderSettings()
    expect(screen.queryByRole('button', { name: /guardar/i })).not.toBeInTheDocument()
    expect(screen.getByText('Los cambios se guardan solos')).toBeInTheDocument()
    await new Promise(r => setTimeout(r, 1000))
    expect(onSave).not.toHaveBeenCalled()
  })

  it('guarda solo al editar un campo, sin perder el resto del perfil', async () => {
    const { onSave } = renderSettings()
    const user = userEvent.setup()
    const nombre = document.getElementById('input-name') as HTMLInputElement

    await user.clear(nombre)
    await user.type(nombre, 'Lucía Inés')

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1), { timeout: 2000 })
    const enviado = onSave.mock.calls[0][0]
    expect(enviado.nombre).toBe('Lucía Inés')
    expect(enviado.id).toBe(7)
    expect(enviado.verificado).toBe(true)
    expect(await screen.findByText('Guardado')).toBeInTheDocument()
  })

  it('un campo inválido muestra su error y no se manda, pero el resto sí se guarda', async () => {
    const { onSave } = renderSettings()
    const user = userEvent.setup()
    const dni = document.getElementById('input-num-doc') as HTMLInputElement
    const apellido = document.getElementById('input-apellido') as HTMLInputElement

    await user.clear(dni)
    await user.type(dni, '123')
    await user.tab()
    expect(await screen.findByText('El número de documento debe tener entre 7 y 8 dígitos.')).toBeInTheDocument()
    expect(dni).toHaveAttribute('aria-invalid', 'true')

    await user.clear(apellido)
    await user.type(apellido, 'Fernández Paz')
    await user.tab()

    await waitFor(() => {
      const ultimo = onSave.mock.calls.at(-1)?.[0]
      expect(ultimo?.apellido).toBe('Fernández Paz')
    }, { timeout: 2000 })
    for (const [enviado] of onSave.mock.calls) {
      expect(enviado.numeroDocumento).toBe(30111222)
    }
  })

  it('si falla el guardado, avisa y deja reintentar', async () => {
    const onSave = vi.fn()
      .mockRejectedValueOnce(new Error('Sin conexión'))
      .mockResolvedValue(undefined)
    renderSettings(onSave)
    const user = userEvent.setup()
    const nombre = document.getElementById('input-name') as HTMLInputElement

    await user.type(nombre, 'x')
    await user.tab()
    expect(await screen.findByText('No se pudo guardar: Sin conexión')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('Guardado')).toBeInTheDocument()
    expect(onSave).toHaveBeenCalledTimes(2)
    expect(onSave.mock.calls[1][0].nombre).toBe('Lucíax')
  })
})
