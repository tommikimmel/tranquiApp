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
    actualizarPreferenciasNotificacion: vi.fn(),
    actualizarSuscripcionNovedades: vi.fn(),
    cambiarPassword: vi.fn(),
    solicitarCopiaDatos: vi.fn(),
    eliminarCuenta: vi.fn(),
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

describe('MiCuentaView · avisos, seguridad y privacidad', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Element.prototype.scrollIntoView = vi.fn() // jsdom no lo trae
    vi.mocked(api.obtenerSuscripcionNovedades).mockResolvedValue({ recibir: false })
    vi.mocked(api.getMiCuenta).mockResolvedValue({ ...cuenta, tienePassword: true })
  })

  it('no le ofrece una suscripción al paciente y muestra la baja de novedades', async () => {
    renderMiCuenta()
    await screen.findByDisplayValue('Martina')
    expect(screen.queryByText(/suscripción/i)).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText('Novedades de Tranqui')).not.toBeChecked())
  })

  it('guarda los avisos y vuelve atrás si falla', async () => {
    vi.mocked(api.actualizarPreferenciasNotificacion).mockResolvedValue({})
    vi.mocked(api.actualizarSuscripcionNovedades).mockRejectedValue(new Error('sin conexión'))
    renderMiCuenta()
    const user = userEvent.setup()
    await user.click(await screen.findByLabelText('Mis turnos'))
    expect(api.actualizarPreferenciasNotificacion).toHaveBeenCalledWith({ emailHabilitado: false })
    const novedades = screen.getByLabelText('Novedades de Tranqui')
    await waitFor(() => expect(novedades).not.toBeChecked())
    await user.click(novedades)
    expect(await screen.findByText('sin conexión')).toBeInTheDocument()
    expect(novedades).not.toBeChecked()
  })

  it('cambia la contraseña solo si las dos coinciden', async () => {
    vi.mocked(api.cambiarPassword).mockResolvedValue({})
    renderMiCuenta()
    const user = userEvent.setup()
    await user.click(await screen.findByText('Cambiar contraseña'))
    await user.type(screen.getByLabelText('Contraseña actual'), 'vieja123')
    await user.type(screen.getByLabelText('Nueva contraseña'), 'nueva1234')
    await user.type(screen.getByLabelText('Repetí la nueva contraseña'), 'nueva123')
    await user.click(screen.getByRole('button', { name: 'Guardar contraseña' }))
    expect(api.cambiarPassword).not.toHaveBeenCalled()
    await user.type(screen.getByLabelText('Repetí la nueva contraseña'), '4{Enter}')
    expect(api.cambiarPassword).toHaveBeenCalledWith({ currentPassword: 'vieja123', newPassword: 'nueva1234' })
  })

  it('al abrir una fila baja la página hasta mostrarla entera, y al cerrarla no', async () => {
    renderMiCuenta()
    const user = userEvent.setup()
    const fila = await screen.findByText('Eliminar mi cuenta')
    await user.click(fila)
    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1))
    await user.click(fila)
    await new Promise((r) => setTimeout(r, 50))
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1)
  })

  it('pide la copia de datos una sola vez', async () => {
    vi.mocked(api.solicitarCopiaDatos).mockResolvedValue({})
    renderMiCuenta()
    const user = userEvent.setup()
    await user.click(await screen.findByText('Pedir una copia de mis datos'))
    await user.click(screen.getByRole('button', { name: 'Pedir la copia' }))
    expect(await screen.findByRole('button', { name: 'Solicitud enviada' })).toBeDisabled()
  })

  it('no elimina la cuenta sin la palabra y la contraseña', async () => {
    vi.mocked(api.eliminarCuenta).mockResolvedValue({})
    renderMiCuenta()
    const user = userEvent.setup()
    await user.click(await screen.findByText('Eliminar mi cuenta'))
    const boton = screen.getByRole('button', { name: 'Eliminar definitivamente' })
    await user.type(screen.getByLabelText('Escribí ELIMINAR para confirmar'), 'eliminar')
    expect(boton).toBeDisabled()
    await user.type(screen.getByLabelText('Tu contraseña'), 'admin123')
    await user.click(boton)
    expect(api.eliminarCuenta).toHaveBeenCalledWith({ password: 'admin123' })
  })
})
