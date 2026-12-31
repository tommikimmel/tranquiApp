import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SettingsView from './SettingsView'
import { AlertProvider } from '../context/AlertContext'
import type { SettingsTab } from '../utils/medicoProfile'

vi.mock('../api/api', () => ({
  api: {
    getMySubscription: vi.fn().mockResolvedValue(null),
    getHorasAdmin: vi.fn().mockResolvedValue({ horasSemana: null }),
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
  descripcionPerfil: 'Atiendo adultos.',
  tags: ['Ansiedad'],
}

function renderSettings(onSave = vi.fn().mockResolvedValue(undefined), initialTab?: SettingsTab) {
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
        initialTab={initialTab}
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

  it('guarda solo al editar un campo', async () => {
    const { onSave } = renderSettings()
    const user = userEvent.setup()
    const nombre = document.getElementById('input-name') as HTMLInputElement

    await user.clear(nombre)
    await user.type(nombre, 'Lucía Inés')

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1), { timeout: 2000 })
    const enviado = onSave.mock.calls[0][0]
    expect(enviado.nombre).toBe('Lucía Inés')
    expect(enviado.apellido).toBe('Fernández')
    // Las tarifas son de Honorarios: si viajaran desde acá, las pisarían con una copia vieja.
    expect(enviado).not.toHaveProperty('tariffs')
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

  it('un dato obligatorio vacío no se guarda: queda el anterior hasta escribir uno nuevo', async () => {
    const { onSave } = renderSettings(undefined, 'perfil')
    const user = userEvent.setup()
    const descripcion = screen.getByLabelText('Descripción de tu perfil')

    await user.clear(descripcion)
    await user.tab()
    expect(await screen.findByText('Este dato es obligatorio.')).toBeInTheDocument()
    await new Promise(r => setTimeout(r, 1000))
    expect(onSave).not.toHaveBeenCalled()

    await user.type(descripcion, 'Atiendo parejas.')
    await user.tab()
    await waitFor(() => expect(onSave).toHaveBeenCalled())
    expect(onSave.mock.calls.at(-1)?.[0].descripcionPerfil).toBe('Atiendo parejas.')
    expect(screen.queryByText('Este dato es obligatorio.')).not.toBeInTheDocument()
  })

  it('no deja al profesional sin modalidades ni guarda presencial sin dirección', async () => {
    const { onSave } = renderSettings()
    const user = userEvent.setup()

    await user.click(screen.getByLabelText(/Consulta Online/))
    expect(await screen.findByText('Elegí al menos una modalidad.')).toBeInTheDocument()
    await user.click(screen.getByLabelText(/Consulta Presencial/))
    expect(await screen.findByText('Para atender presencial, cargá la dirección del consultorio.')).toBeInTheDocument()
    await new Promise(r => setTimeout(r, 200))
    expect(onSave).not.toHaveBeenCalled()
  })

  it('no elige por la persona sexo, tipo de documento ni tipo de matrícula', async () => {
    const { onSave } = renderSettings()
    const user = userEvent.setup()
    expect(screen.getByLabelText('Sexo')).toHaveValue('')
    expect(screen.getByLabelText('Tipo Documento')).toHaveValue('')
    expect(screen.getByLabelText('Tipo de Matrícula')).toHaveValue('')

    await user.type(screen.getByLabelText('Nombre'), 'x')
    await user.tab()
    await waitFor(() => expect(onSave).toHaveBeenCalled())
    expect(onSave.mock.calls[0][0]).toMatchObject({ sexo: null, tipoDocumento: null, matriculaInfo: { tipo: null }, selloLinea1: '' })
  })

  it('no muestra las notificaciones que todavía no existen', () => {
    renderSettings(undefined, 'avisos')
    expect(screen.getByText('Novedades de Tranqui')).toBeInTheDocument()
    expect(screen.queryByText('Recordatorio de sesión')).not.toBeInTheDocument()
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
