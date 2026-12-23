import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import MiCuentaView from './MiCuentaView'
import { AlertProvider } from '../context/AlertContext'
import { api } from '../api/api'

vi.mock('../api/api', () => ({
  api: {
    getMiCuenta: vi.fn(),
    actualizarMiCuenta: vi.fn(),
    getMySubscription: vi.fn().mockResolvedValue(null),
    obtenerSuscripcionNovedades: vi.fn().mockResolvedValue({ recibir: true }),
  },
}))

const cuenta = {
  id: 3,
  email: 'martina@demo.tranqui',
  rol: 'PACIENTE',
  nombre: 'Martina',
  apellido: 'López',
  telefono: '+54 3515550000',
  sexo: 'F',
  fechaNacimiento: '1995-04-10',
  tipoDocumento: 'DNI',
  numeroDocumento: 38999111,
  obraSocial: null,
  numAfiliado: null,
}

function renderMiCuenta() {
  const onUserUpdated = vi.fn()
  render(
    <MemoryRouter>
      <AlertProvider>
        <MiCuentaView onLogout={() => {}} onUserUpdated={onUserUpdated} />
      </AlertProvider>
    </MemoryRouter>,
  )
  return { onUserUpdated }
}

describe('MiCuentaView · autoguardado de "Mis datos"', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.getMiCuenta).mockResolvedValue({ ...cuenta })
    vi.mocked(api.actualizarMiCuenta).mockImplementation(async (datos: Record<string, unknown>) => ({ ...cuenta, ...datos }))
  })

  it('no guarda al cargar la cuenta y no muestra el botón "Guardar cambios"', async () => {
    renderMiCuenta()
    expect(await screen.findByDisplayValue('Martina')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /guardar cambios/i })).not.toBeInTheDocument()
    await new Promise(r => setTimeout(r, 1000))
    expect(api.actualizarMiCuenta).not.toHaveBeenCalled()
  })

  it('guarda solo al editar y actualiza el nombre del usuario', async () => {
    const { onUserUpdated } = renderMiCuenta()
    const user = userEvent.setup()
    const nombre = await screen.findByDisplayValue('Martina')

    await user.clear(nombre)
    await user.type(nombre, 'Martu')

    await waitFor(() => expect(api.actualizarMiCuenta).toHaveBeenCalledTimes(1), { timeout: 2000 })
    const enviado = vi.mocked(api.actualizarMiCuenta).mock.calls[0][0] as Record<string, unknown>
    expect(enviado.nombre).toBe('Martu')
    expect(enviado.email).toBe('martina@demo.tranqui')
    expect(enviado.numeroDocumento).toBe(38999111)
    expect(await screen.findByText('Guardado')).toBeInTheDocument()
    expect(onUserUpdated).toHaveBeenCalled()
  })

  it('el nombre vacío no se guarda, y la fecha del servidor (dd/mm/aaaa) se ve y no se borra a medio escribir', async () => {
    vi.mocked(api.getMiCuenta).mockResolvedValue({ ...cuenta, fechaNacimiento: '10/04/1995' })
    renderMiCuenta()
    const user = userEvent.setup()
    const nombre = await screen.findByDisplayValue('Martina')
    const fecha = screen.getByLabelText('Fecha de nacimiento')
    expect(fecha).toHaveValue('1995-04-10')

    await user.clear(nombre)
    await user.clear(fecha)
    expect(screen.getByText('Este dato es obligatorio.')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Apellido'), ' Paz')
    await user.tab()

    await waitFor(() => expect(api.actualizarMiCuenta).toHaveBeenCalled())
    expect(vi.mocked(api.actualizarMiCuenta).mock.calls.at(-1)?.[0]).toMatchObject({
      nombre: 'Martina', apellido: 'López Paz', fechaNacimiento: '1995-04-10',
    })
  })
})
