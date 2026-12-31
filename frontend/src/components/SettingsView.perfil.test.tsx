import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SettingsView from './SettingsView'
import { AlertProvider } from '../context/AlertContext'

vi.mock('../api/api', () => ({
  api: {
    getMySubscription: vi.fn().mockResolvedValue(null),
    getHorasAdmin: vi.fn().mockResolvedValue({ horasSemana: null }),
    obtenerSuscripcionNovedades: vi.fn().mockResolvedValue({ recibir: true }),
  },
}))
vi.mock('./AddressMapPicker', () => ({
  default: ({ direccion, onDireccionChange }: { direccion: string; onDireccionChange: (v: string) => void }) => (
    <input className="address-picker-input" value={direccion} onChange={e => onDireccionChange(e.target.value)} />
  ),
}))

const completo = {
  id: 7, verificado: true, nombre: 'Lucía', apellido: 'Fernández', telefono: '3515551234', emailContacto: 'consultorio@lucia.com',
  sexo: 'F', fechaNacimiento: '1985-05-14', cuil: 27301112223, tipoDocumento: 'DNI', numeroDocumento: 30111222,
  domicilioAtencion: 'Av. Colón 1234, Córdoba', matriculaInfo: { tipo: 'MN_MP', provincia: 'Córdoba', numero: 54321 }, matricula: '54321',
  degree: 'Médica', specialty: 'Psiquiatría', fotoUrl: 'data:image/jpeg;base64,abc', tags: ['Ansiedad'], ofreceOnline: true, ofrecePresencial: true,
  descripcionPerfil: 'Atiendo adultos.', pacientesAtiende: ['Adultos'], institucionFormacion: 'UNC', aniosExperiencia: 12,
  experiencia: JSON.stringify([{ id: 'e1', nombreLugar: 'Hospital Italiano', desde: '', hasta: '', descripcion: '' }]),
}

function abrir(cambios: object = {}) {
  const onSave = vi.fn().mockResolvedValue(undefined)
  render(
    <AlertProvider>
      <SettingsView medicoInfo={{ ...completo, ...cambios }} onSave={onSave} mpConnected onConnect={() => {}} onDisconnect={() => {}}
        googleConnected onConnectGoogle={() => {}} onDisconnectGoogle={() => {}} />
    </AlertProvider>,
  )
  return onSave
}
const fila = (titulo: string) => screen.getByText(titulo, { selector: 'summary strong' }).closest('details')!
const resumen = (titulo: string) => fila(titulo).querySelector('small')!
// El navegador avisa que la fila se abrió o cerró un instante después.
const alternar = (titulo: string, open: boolean) => act(async () => { fila(titulo).open = open; await new Promise(r => setTimeout(r, 20)) })
const menu = () => screen.getByRole('navigation', { name: 'Secciones de configuración' })
const esperar = (ms: number) => act(() => new Promise(r => setTimeout(r, ms)))
const FILAS = ['Foto y presentación', 'Qué atendés', 'Cómo atendés', 'Formación y experiencia', 'Contacto y redes', 'Datos personales y matrícula']

describe('SettingsView · Mi perfil', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Element.prototype.scrollIntoView = vi.fn()
  })

  it('están todos los datos, cada uno en su fila', () => {
    abrir()
    const campos: Record<string, string[]> = {
      'Foto y presentación': ['#input-foto', '#input-descripcion-perfil'],
      'Qué atendés': ['#input-specialty', '#input-tratamientos input', '#input-pacientes input'],
      'Cómo atendés': ['#input-modalidades input', '.address-picker-input', '#input-domicilio-torre', '#input-domicilio-piso', '#input-domicilio-depto', '#input-domicilio-barrio'],
      'Formación y experiencia': ['#input-degree', '#input-institucion', '#input-anios-experiencia', '#agregar-experiencia'],
      'Contacto y redes': ['#input-contacto-email', '#input-contacto-telefono', '#input-instagram', '#input-linkedin', '#input-sitio-web'],
      'Datos personales y matrícula': ['#input-name', '#input-apellido', '#input-sexo', '#input-nacimiento', '#input-tipo-doc', '#input-num-doc', '#input-cuil', '#input-mat-tipo', '#input-mat-provincia', '#input-matricula'],
    }
    expect(Object.keys(campos)).toEqual(FILAS)
    for (const [titulo, selectores] of Object.entries(campos)) {
      for (const s of selectores) {
        expect(fila(titulo).querySelector(s), s).toBeInTheDocument()
        expect(fila(titulo).querySelector(s), s).toBeEnabled()
      }
    }
    for (const nombre of ['Usar cámara', 'Eliminar foto', 'Agregar experiencia', 'Agregar publicación']) expect(screen.getByText(nombre, { selector: 'button' })).toBeInTheDocument()
  })

  it('cerrada, cada fila resume lo cargado', () => {
    abrir()
    expect(FILAS.map(t => resumen(t).textContent)).toEqual([
      'Foto cargada · Atiendo adultos.', 'Psiquiatría · Ansiedad · Adultos', 'Online y Presencial · Av. Colón 1234, Córdoba',
      'Médica · UNC · 12 años de experiencia', 'consultorio@lucia.com · 3515551234', 'Lucía Fernández · DNI 30111222 · Matrícula MN/MP 54321',
    ])
    expect(within(menu()).getAllByRole('button')).toHaveLength(4)
    expect(within(menu()).getByRole('button', { name: /Mi perfil/ })).toHaveTextContent('Completo')
    expect(screen.queryByText('Te falta:')).not.toBeInTheDocument()
  })

  it('recorrer filas, campos y secciones sin editar no guarda nada', async () => {
    const onSave = abrir({ specialty: 'Psicoanálisis', fechaNacimiento: '14/05/1985' })
    for (const titulo of FILAS) {
      await alternar(titulo, true)
      for (const campo of fila(titulo).querySelectorAll<HTMLElement>('input, select, textarea')) { act(() => campo.focus()); act(() => campo.blur()) }
      await alternar(titulo, false)
    }
    for (const boton of within(menu()).getAllByRole('button')) fireEvent.click(boton)
    fireEvent.click(within(menu()).getByRole('button', { name: /Mi perfil/ }))
    await esperar(1000)
    expect(onSave).not.toHaveBeenCalled()
  })

  it('dice qué falta, y tocarlo abre su fila y enfoca el campo', async () => {
    const onSave = abrir({ emailContacto: '', cuil: null, tags: [], experiencia: '', domicilioAtencion: '', fotoUrl: '' })
    const faltan = within(screen.getByRole('list', { name: 'Te falta:' }))
    expect(faltan.getAllByRole('button').map(b => b.textContent)).toEqual([
      'foto', 'tratamientos', 'dirección del consultorio', 'una experiencia laboral', 'mail de contacto', 'CUIL',
    ])
    expect(within(menu()).getByRole('button', { name: /Mi perfil/ })).toHaveTextContent('Faltan 6 datos')

    for (const [nombre, titulo, selector] of [
      ['foto', 'Foto y presentación', '#input-foto'], ['tratamientos', 'Qué atendés', '#input-tratamientos input'],
      ['dirección del consultorio', 'Cómo atendés', '.address-picker-input'], ['una experiencia laboral', 'Formación y experiencia', '#agregar-experiencia'],
      ['CUIL', 'Datos personales y matrícula', '#input-cuil'], ['mail de contacto', 'Contacto y redes', '#input-contacto-email'],
    ]) {
      fireEvent.click(faltan.getByRole('button', { name: nombre }))
      expect(fila(titulo).open).toBe(true)
      expect(document.activeElement).toBe(document.querySelector(selector))
      // El campo ya quedó a la vista: abrir la fila no la vuelve a mover.
      vi.mocked(Element.prototype.scrollIntoView).mockClear()
      fireEvent(fila(titulo), new Event('toggle'))
      expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled()
    }

    await userEvent.type(screen.getByLabelText(/Email de contacto/), 'a@b.com')
    expect(faltan.queryByRole('button', { name: 'mail de contacto' })).not.toBeInTheDocument()
    await waitFor(() => expect(onSave).toHaveBeenCalled(), { timeout: 2000 })
  })

  it('con un solo dato pendiente lo dice en singular', () => {
    abrir({ emailContacto: '' })
    expect(within(menu()).getByRole('button', { name: /Mi perfil/ })).toHaveTextContent('Falta 1 dato')
  })

  it('abrir una fila la lleva arriba, y una sin datos dice que está sin completar', async () => {
    abrir({ emailContacto: '', telefono: '' })
    expect(resumen('Contacto y redes')).toHaveTextContent('Sin completar')
    await alternar('Contacto y redes', true)
    expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts).toEqual([fila('Contacto y redes')])
  })

  it('un error se sigue viendo con la fila cerrada, y lo escrito no se pierde', async () => {
    abrir()
    await alternar('Datos personales y matrícula', true)
    const dni = screen.getByLabelText('Número de Documento')
    fireEvent.change(dni, { target: { value: '123' } })
    fireEvent.change(screen.getByLabelText(/Fecha de Nacimiento/), { target: { value: '1405' } })
    fireEvent.blur(dni)
    await alternar('Datos personales y matrícula', false)
    expect(resumen('Datos personales y matrícula')).toHaveTextContent('Para revisar: número de documento')
    expect(dni).toHaveValue('123')
    expect(screen.getByLabelText(/Fecha de Nacimiento/)).toHaveValue('14/05')
  })

  it('cerrar la fila de la foto o cambiar de sección apaga la cámara', async () => {
    const stop = vi.fn()
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] }) } })
    abrir()
    await alternar('Foto y presentación', true)
    fireEvent.click(screen.getByRole('button', { name: 'Usar cámara' }))
    expect(await screen.findByText('Sacar foto de perfil')).toBeInTheDocument()
    await alternar('Foto y presentación', false)
    expect(stop).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Sacar foto de perfil')).not.toBeInTheDocument()

    await alternar('Foto y presentación', true)
    fireEvent.click(screen.getByText('Usar cámara'))
    expect(await screen.findByText('Sacar foto de perfil')).toBeInTheDocument()
    fireEvent.click(within(menu()).getByRole('button', { name: /Suscripción/ }))
    expect(stop).toHaveBeenCalledTimes(2)
  })

  it('la vista previa cambia mientras se edita', () => {
    abrir()
    const previa = within(screen.getByRole('complementary', { name: 'Vista previa en el buscador' }))
    expect(previa.getByText('Psiquiatría · 12 años de experiencia')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Descripción de tu perfil'), { target: { value: 'Atiendo parejas.' } })
    fireEvent.click(screen.getByLabelText('Insomnio'))
    expect(previa.getByText('Atiendo parejas.')).toBeInTheDocument()
    expect(previa.getByText('Insomnio')).toBeInTheDocument()
  })
})

describe('SettingsView · especialidad', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Element.prototype.scrollIntoView = vi.fn()
  })
  const buscador = () => screen.getByRole('combobox', { name: 'Especialidad' })
  const opciones = () => within(screen.getByRole('listbox', { name: 'Especialidades' })).getAllByRole('option')

  it('una guardada que no está en la lista se ve, y guardar otro dato no la borra', async () => {
    const onSave = abrir({ specialty: 'Psicoanálisis' })
    expect(buscador()).toHaveValue('Psicoanálisis')
    await userEvent.click(buscador())
    expect(screen.getByRole('option', { name: 'Psicoanálisis' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Lucila' } })
    await waitFor(() => expect(onSave).toHaveBeenCalled(), { timeout: 2000 })
    expect(onSave.mock.calls[0][0]).toMatchObject({ nombre: 'Lucila', specialty: 'Psicoanálisis', matriculaInfo: { especialidad: { textoLibre: 'Psicoanálisis' } } })
  })

  it('escribir a medias o borrar no guarda nada y vuelve la anterior', async () => {
    const onSave = abrir()
    const user = userEvent.setup()
    for (const texto of ['cardio', 'zzz', '{Backspace}']) {
      await user.click(buscador())
      await user.keyboard(texto)
      if (texto === 'zzz') expect(screen.getByText(/No encontramos esa especialidad/)).toBeInTheDocument()
      await user.tab()
      expect(buscador()).toHaveValue('Psiquiatría')
    }
    await user.click(buscador())
    await user.keyboard('cardio{Escape}')
    expect(buscador()).toHaveValue('Psiquiatría')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    await esperar(1000)
    expect(onSave).not.toHaveBeenCalled()
  })

  it('se elige tocando, con el teclado o escribiéndola entera, sin importar tildes', async () => {
    const onSave = abrir()
    const user = userEvent.setup()
    const guardada = (specialty: string) => waitFor(() => expect(onSave.mock.calls.at(-1)?.[0]).toMatchObject({ specialty, matriculaInfo: { especialidad: { textoLibre: specialty } } }))

    await user.click(buscador())
    await user.keyboard('infanto')
    await user.click(screen.getByRole('option', { name: 'Psiquiatría Infanto-Juvenil' }))
    await guardada('Psiquiatría Infanto-Juvenil')

    await user.keyboard('{ArrowDown}{ArrowUp}{ArrowDown}{Enter}')
    await guardada('Psiquiatría Infanto-Juvenil')
    await user.click(buscador())
    await user.keyboard('neuro{ArrowDown}')
    const segunda = opciones()[1]
    expect(buscador()).toHaveAttribute('aria-activedescendant', segunda.id)
    await user.keyboard('{Escape}')

    await user.tab()
    await user.click(buscador())
    await user.keyboard('cardiologia')
    await user.tab()
    await guardada('Cardiología')
    expect(buscador()).toHaveValue('Cardiología')
  })

  it('un psicólogo elige entre las especialidades de psicología', async () => {
    abrir({ profession: 'psicologo', specialty: 'Neuropsicología' })
    await userEvent.click(buscador())
    expect(opciones()).toHaveLength(5)
  })
})
