import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SettingsView from './SettingsView'
import { AlertProvider } from '../context/AlertContext'
import { fileToProfilePhoto } from '../utils/profilePhoto'

/** Foto, experiencias, publicaciones y, con las recetas activadas, sello y REFEPS: siguen andando dentro de las filas. */

vi.mock('../api/api', () => ({ api: { getMySubscription: vi.fn().mockResolvedValue(null) } }))
vi.mock('./AddressMapPicker', () => ({ default: () => <input className="address-picker-input" /> }))
vi.mock('../utils/profilePhoto', () => ({ fileToProfilePhoto: vi.fn(), renderProfilePhoto: vi.fn() }))
vi.mock('../utils/medicoProfile', async (original) => ({ ...await original<object>(), RECETAS_ELECTRONICAS_ACTIVAS: true }))

const medicoInfo = {
  id: 7, nombre: 'Lucía', apellido: 'Paz', specialty: 'Psiquiatría', matricula: '54321', matriculaInfo: { tipo: 'MP', numero: 54321 },
  ofreceOnline: true, fotoUrl: 'data:vieja',
  experiencia: JSON.stringify([{ id: 'e1', nombreLugar: 'Hospital Italiano', desde: '', hasta: '', descripcion: '' }]),
  publicaciones: JSON.stringify([{ id: 'p1', titulo: 'Nota vieja', descripcion: '', link: 'https://diario.com' }]),
}
function abrir() {
  const onSave = vi.fn().mockResolvedValue(undefined)
  render(
    <AlertProvider>
      <SettingsView medicoInfo={medicoInfo} onSave={onSave} mpConnected onConnect={() => {}} onDisconnect={() => {}}
        googleConnected onConnectGoogle={() => {}} onDisconnectGoogle={() => {}} />
    </AlertProvider>,
  )
  return { onSave, ultimo: () => onSave.mock.calls.at(-1)?.[0] }
}
const boton = (texto: string) => fireEvent.click(screen.getByText(texto, { selector: 'button' }))
const escribir = (el: Element, value: string) => fireEvent.change(el, { target: { value } })
const item = (texto: string) => within(screen.getByText(texto, { selector: '.lista-item strong' }).closest<HTMLElement>('.lista-item')!)

describe('SettingsView · piezas de Mi perfil', () => {
  beforeEach(() => vi.clearAllMocks())

  it('sube una foto, rechaza la que pesa de más o no se puede leer, y eliminarla no borra la guardada', async () => {
    const { ultimo, onSave } = abrir()
    const input = document.getElementById('input-foto')!
    const elegir = (size: number) => {
      const archivo = new File(['x'], 'foto.jpg', { type: 'image/jpeg' })
      Object.defineProperty(archivo, 'size', { value: size })
      fireEvent.change(input, { target: { files: [archivo] } })
    }
    fireEvent.change(input, { target: { files: [] } })
    elegir(11 * 1024 * 1024)
    expect(await screen.findByText(/La foto pesa 11.0MB/)).toBeInTheDocument()
    vi.mocked(fileToProfilePhoto).mockRejectedValueOnce(new Error('ilegible'))
    elegir(1000)
    expect(await screen.findByText(/No pudimos leer esa imagen/)).toBeInTheDocument()
    expect(onSave).not.toHaveBeenCalled()

    vi.mocked(fileToProfilePhoto).mockResolvedValueOnce('data:nueva')
    elegir(1000)
    await waitFor(() => expect(ultimo()?.fotoUrl).toBe('data:nueva'))
    boton('Eliminar foto')
    expect(screen.getByText('Para revisar: foto')).toBeInTheDocument()
    await waitFor(() => expect(ultimo().fotoUrl).toBe('data:vieja'))
  })

  it('agrega, edita y elimina experiencias laborales', async () => {
    const { ultimo } = abrir()
    const guardadas = () => JSON.parse(ultimo()?.experiencia ?? '[]').map((e: { nombreLugar: string }) => e.nombreLugar)
    boton('Agregar experiencia')
    escribir(screen.getByPlaceholderText(/Ej. Hospital Italiano/), 'Clínica Sur')
    boton('Guardar experiencia')
    await waitFor(() => expect(guardadas()).toEqual(['Hospital Italiano', 'Clínica Sur']))
    fireEvent.click(item('Hospital Italiano').getByTitle('Editar'))
    escribir(screen.getByPlaceholderText(/Ej. Hospital Italiano/), 'Hospital Español')
    boton('Guardar experiencia')
    await waitFor(() => expect(guardadas()).toEqual(['Hospital Español', 'Clínica Sur']))
    fireEvent.click(item('Clínica Sur').getByTitle('Eliminar'))
    await waitFor(() => expect(guardadas()).toEqual(['Hospital Español']))
  })

  it('agrega, edita y elimina publicaciones', async () => {
    const { ultimo } = abrir()
    const guardadas = () => JSON.parse(ultimo()?.publicaciones ?? '[]').map((p: { titulo: string }) => p.titulo)
    boton('Agregar publicación')
    escribir(screen.getByPlaceholderText(/Ej. Nota en La Voz/), 'Entrevista')
    escribir(screen.getByPlaceholderText('https://...'), 'https://tv.com')
    boton('Guardar publicación')
    await waitFor(() => expect(guardadas()).toEqual(['Nota vieja', 'Entrevista']))
    fireEvent.click(item('Nota vieja').getByTitle('Editar'))
    escribir(screen.getByPlaceholderText(/Ej. Nota en La Voz/), 'Nota nueva')
    boton('Guardar publicación')
    await waitFor(() => expect(guardadas()).toEqual(['Nota nueva', 'Entrevista']))
    fireEvent.click(item('Entrevista').getByTitle('Eliminar'))
    await waitFor(() => expect(guardadas()).toEqual(['Nota nueva']))
  })

  it('con las recetas activadas pide y guarda domicilio, sello y REFEPS', async () => {
    const { ultimo } = abrir()
    const faltan = within(screen.getByRole('list', { name: 'Te falta:' }))
    for (const dato of ['dirección del consultorio', 'sello', 'código REFEPS']) expect(faltan.getByText(dato)).toBeInTheDocument()
    fireEvent.click(screen.getByText(/Usar este sello/))
    await waitFor(() => expect(ultimo()).toMatchObject({ selloLinea1: 'Dr. Lucía Paz', selloLinea2: 'Psiquiatría', selloLinea3: 'MP 54321' }), { timeout: 2000 })
    for (const n of [1, 2, 3]) escribir(document.getElementById(`input-sello-${n}`)!, `Línea ${n}`)
    escribir(document.getElementById('input-codigo-refeps')!, '541025987654')
    await waitFor(() => expect(ultimo()).toMatchObject({ selloLinea1: 'Línea 1', selloLinea2: 'Línea 2', selloLinea3: 'Línea 3', codigoRefeps: '541025987654' }), { timeout: 2000 })
    expect(faltan.queryByText('sello')).not.toBeInTheDocument()
  })
})
