import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ConfiguracionInicial from './ConfiguracionInicial'

vi.mock('./AddressMapPicker', () => ({ default: () => <div>mapa</div> }))

const nuevo = { nombre: 'Laura', apellido: 'Demo', profession: 'psiquiatra', degree: 'Médico/a Psiquiatra', specialty: 'Psiquiatría', ofreceOnline: true, ofrecePresencial: false, tariffs: [], duracionTurnoMinutos: 50 }

function montar(perfil: Record<string, unknown> = nuevo, disponibilidad = { ONLINE: [], PRESENCIAL: [] }) {
  const onGuardarPerfil = vi.fn().mockResolvedValue(undefined)
  const onGuardarDisponibilidad = vi.fn().mockResolvedValue(undefined)
  render(<ConfiguracionInicial medicoInfo={perfil} disponibilidad={disponibilidad} mpConectado={false} mpHabilitado={false}
    onGuardarPerfil={onGuardarPerfil} onGuardarDisponibilidad={onGuardarDisponibilidad} onConectarMp={vi.fn()} />)
  return { onGuardarPerfil, onGuardarDisponibilidad }
}

describe('ConfiguracionInicial', () => {
  it('arranca en el primer paso incompleto y dice exactamente qué falta antes de guardar', async () => {
    const user = userEvent.setup()
    const { onGuardarPerfil } = montar()
    expect(screen.getByRole('heading', { name: 'Empecemos por tus datos' })).toBeInTheDocument()
    expect(screen.getByText('Paso 1 de 5')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    const resumen = screen.getByRole('alert')
    expect(resumen).toHaveTextContent('Elegí tu sexo.')
    expect(resumen).toHaveTextContent('Falta tu fecha de nacimiento.')
    expect(resumen).toHaveTextContent('Falta el número de documento.')
    expect(resumen).toHaveTextContent('Falta el CUIL.')
    expect(onGuardarPerfil).not.toHaveBeenCalled()
    expect(screen.getByRole('radio', { name: 'Femenino' })).toHaveFocus()
  })

  it('guarda el paso en el perfil y pasa al siguiente', async () => {
    const user = userEvent.setup()
    const { onGuardarPerfil } = montar()
    await user.click(screen.getByRole('radio', { name: 'Femenino' }))
    await user.type(screen.getByLabelText('Fecha de nacimiento'), '09041984')
    await user.type(screen.getByLabelText('Número'), '30123456')
    await user.type(screen.getByLabelText('CUIL'), '2730123456')
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(screen.getByRole('alert')).toHaveTextContent('El CUIL tiene 11 números; escribiste 10.')

    await user.type(screen.getByLabelText('CUIL'), '7')
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    await waitFor(() => expect(onGuardarPerfil).toHaveBeenCalledTimes(1))
    expect(onGuardarPerfil.mock.calls[0][0]).toMatchObject({
      nombre: 'Laura', sexo: 'F', fechaNacimiento: '1984-04-09', tipoDocumento: 'DNI', numeroDocumento: 30123456, cuil: 27301234567,
    })
    expect(await screen.findByRole('heading', { name: '¿Cuál es tu matrícula?' })).toBeInTheDocument()
  })

  it('el último paso carga horarios con una plantilla y crea la consulta con precio', async () => {
    const user = userEvent.setup()
    const completo = {
      ...nuevo, sexo: 'F', fechaNacimiento: '1984-04-09', tipoDocumento: 'DNI', numeroDocumento: 30123456, cuil: 27301234567,
      matriculaInfo: { tipo: 'MP', provincia: 'Córdoba', numero: 1234 }, fotoUrl: 'x', descripcionPerfil: 'x', tags: ['Ansiedad'],
      pacientesAtiende: ['Adultos'], institucionFormacion: 'UNC', aniosExperiencia: 5, experiencia: '[{"nombreLugar":"H"}]',
    }
    const { onGuardarPerfil, onGuardarDisponibilidad } = montar(completo)
    expect(screen.getByRole('heading', { name: '¿Cuándo atendés y cuánto cobrás?' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Terminar' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Elegí tus horarios de atención.')
    expect(screen.getByRole('alert')).toHaveTextContent('Falta el precio de la consulta.')

    await user.click(screen.getByRole('radio', { name: /Mañanas/ }))
    await user.type(screen.getByLabelText('Precio'), '45000')
    await user.click(screen.getByRole('button', { name: 'Terminar' }))
    await waitFor(() => expect(onGuardarPerfil).toHaveBeenCalled())
    expect(onGuardarDisponibilidad).toHaveBeenCalledWith('ONLINE', [1, 2, 3, 4, 5].map(d => ({ diaSemana: d, horaInicio: '09:00', horaFin: '13:00' })))
    expect(onGuardarDisponibilidad).not.toHaveBeenCalledWith('PRESENCIAL', expect.anything())
    expect(onGuardarPerfil.mock.calls[0][0].tariffs).toEqual([
      expect.objectContaining({ label: 'Consulta particular', price: 45000, enabled: true, requiereAgenda: true, esReceta: false }),
    ])
  })

  it('si falló el guardado lo dice y no avanza', async () => {
    const user = userEvent.setup()
    const { onGuardarPerfil } = montar({ ...nuevo, sexo: 'F', fechaNacimiento: '1984-04-09', tipoDocumento: 'DNI', numeroDocumento: 30123456, cuil: 27301234567, degree: '' })
    onGuardarPerfil.mockRejectedValueOnce(new Error('Sin conexión'))
    await user.type(screen.getByLabelText('Título'), 'Médica')
    await user.click(screen.getByRole('radio', { name: 'Provincial' }))
    await user.selectOptions(screen.getByLabelText('Provincia'), 'Córdoba')
    await user.type(screen.getByLabelText('Número de matrícula'), '1234')
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos guardar este paso: Sin conexión')
    expect(screen.getByRole('heading', { name: '¿Cuál es tu matrícula?' })).toBeInTheDocument()
  })
})
