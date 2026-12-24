import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ConfiguracionInicial from './ConfiguracionInicial'
import { fileToProfilePhoto } from '../utils/profilePhoto'

vi.mock('./AddressMapPicker', () => ({
  default: ({ onDireccionChange, onLocationChange }: { onDireccionChange: (v: string) => void; onLocationChange: (lat: number, lng: number) => void }) => (
    <button type="button" onClick={() => { onDireccionChange('Av. Colón 1234, Córdoba'); onLocationChange(-31.4, -64.2) }}>Elegir dirección</button>
  ),
}))
vi.mock('../utils/profilePhoto', async (original) => ({ ...(await original<object>()), fileToProfilePhoto: vi.fn() }))

Element.prototype.scrollIntoView = vi.fn()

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
      sexo: 'F', fechaNacimiento: '1984-04-09', tipoDocumento: 'DNI', numeroDocumento: 30123456, cuil: 27301234567,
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

  it('recorre todos los pasos: valida cada uno y guarda solo lo suyo', async () => {
    const user = userEvent.setup({ applyAccept: false })
    const { onGuardarPerfil, onGuardarDisponibilidad } = montar({ ...nuevo, degree: '', ofrecePresencial: true })
    const continuar = () => user.click(screen.getByRole('button', { name: 'Continuar' }))
    const ultimo = () => onGuardarPerfil.mock.calls.at(-1)![0]
    const irAlPaso = (n: number) => user.click(screen.getAllByRole('listitem')[n - 1].querySelector('button')!)

    await irAlPaso(2)
    await user.clear(screen.getByLabelText('Título'))
    await continuar()
    expect(screen.getByRole('alert')).toHaveTextContent('Falta tu título.')
    expect(screen.getByRole('alert')).toHaveTextContent('Falta el número de matrícula.')
    await user.type(screen.getByLabelText('Título'), 'Médica Psiquiatra')
    await user.click(screen.getByRole('radio', { name: 'Provincial' }))
    await user.selectOptions(screen.getByLabelText('Provincia'), 'Córdoba')
    await user.type(screen.getByLabelText('Número de matrícula'), '1234a')
    await user.selectOptions(screen.getByLabelText('Especialidad'), screen.getAllByRole('option').at(-1)!)
    await continuar()
    await waitFor(() => expect(ultimo()).toMatchObject({ degree: 'Médica Psiquiatra', matricula: '1234', matriculaInfo: { tipo: 'MP', provincia: 'Córdoba', numero: 1234 } }))

    await user.click(await screen.findByRole('button', { name: /^Online/ }))
    await user.click(screen.getByRole('button', { name: /^Presencial/ }))
    await continuar()
    expect(screen.getByRole('alert')).toHaveTextContent('Elegí al menos una: online o presencial.')
    await user.click(screen.getByRole('button', { name: /^Presencial/ }))
    await continuar()
    expect(screen.getByRole('alert')).toHaveTextContent('Buscá la dirección del consultorio')
    await user.click(screen.getByText('Elegir dirección'))
    await user.type(screen.getByLabelText('Piso'), '2')
    await user.type(screen.getByLabelText('Depto.'), 'B')
    await continuar()
    await waitFor(() => expect(ultimo()).toEqual({
      ofreceOnline: false, ofrecePresencial: true, domicilioAtencion: 'Av. Colón 1234, Córdoba', domicilioLat: -31.4, domicilioLng: -64.2,
      domicilioAtencionPiso: '2', domicilioAtencionDepto: 'B',
    }))

    await screen.findByLabelText('Sobre vos')
    await continuar()
    expect(screen.getByRole('alert')).toHaveTextContent('Subí una foto tuya')
    expect(screen.getByRole('alert')).toHaveTextContent('Falta al menos un lugar donde trabajaste.')
    const archivo = new File(['x'], 'yo.png', { type: 'image/png' })
    vi.mocked(fileToProfilePhoto).mockRejectedValueOnce(new Error('rota')).mockResolvedValue('data:foto')
    await user.upload(screen.getByLabelText('Subir foto'), archivo)
    expect((await screen.findAllByText(/No pudimos leer esa imagen/)).length).toBeGreaterThan(0)
    await user.upload(screen.getByLabelText('Subir foto'), archivo)
    expect(await screen.findByAltText('Tu foto de perfil')).toHaveAttribute('src', 'data:foto')
    await user.type(screen.getByLabelText('Sobre vos'), 'Atiendo adultos con ansiedad desde un enfoque integrador.')
    await user.click(screen.getByRole('button', { name: 'Ansiedad' }))
    await user.click(screen.getByRole('button', { name: 'Adultos' }))
    await user.type(screen.getByLabelText('Dónde te formaste'), 'UNC')
    await user.type(screen.getByLabelText('Años de experiencia'), '12')
    await user.type(screen.getByLabelText('Lugar 1'), 'Hospital')
    await continuar()
    expect(screen.getByRole('alert')).toHaveTextContent('Falta el año en que empezaste ahí.')
    await user.type(screen.getByLabelText('Desde (año) 1'), '2015')
    await user.type(screen.getByLabelText('Hasta 1'), 'Actualidad')
    await user.click(screen.getByRole('button', { name: '+ Agregar otro lugar' }))
    await continuar()
    await waitFor(() => expect(ultimo()).toMatchObject({ fotoUrl: 'data:foto', tags: ['Ansiedad'], pacientesAtiende: ['Adultos'], aniosExperiencia: 12 }))
    expect(JSON.parse(ultimo().experiencia)).toHaveLength(1)

    await user.click(await screen.findByRole('radio', { name: /Otros días u horarios/ }))
    for (const dia of ['lunes', 'martes', 'miércoles', 'jueves', 'viernes']) await user.click(screen.getByRole('button', { name: dia }))
    await user.click(screen.getByRole('button', { name: 'Terminar' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Elegí al menos un día.')
    expect(screen.getByRole('alert')).toHaveTextContent('Falta el precio de la consulta.')
    await user.click(screen.getByRole('button', { name: 'martes' }))
    await user.selectOptions(screen.getByLabelText('Desde'), '14:00')
    await user.clear(screen.getByLabelText('Consulta'))
    await user.type(screen.getByLabelText('Consulta'), 'Primera consulta')
    await user.type(screen.getByLabelText('Precio'), '45000')
    await user.click(screen.getByRole('button', { name: 'Terminar' }))
    expect(screen.getByRole('alert')).toHaveTextContent('El horario de fin tiene que ser después del de inicio.')
    await user.selectOptions(screen.getByLabelText('Hasta'), '18:00')
    await user.click(screen.getByRole('button', { name: 'Terminar' }))
    await waitFor(() => expect(onGuardarDisponibilidad).toHaveBeenCalledWith('PRESENCIAL', [{ diaSemana: 2, horaInicio: '14:00', horaFin: '18:00' }]))
    expect(ultimo()).toMatchObject({ tariffs: [{ label: 'Primera consulta', price: 45000 }] })
    // El perfil de prueba no se actualiza con lo guardado: al terminar lo lleva al primer paso que quedó pendiente.
    expect(await screen.findByText(/Guardamos tu agenda. Falta completar/)).toBeInTheDocument()
  }, 30000)
})
