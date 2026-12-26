import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SettingsView from './SettingsView'
import { AlertProvider } from '../context/AlertContext'

/**
 * Contrato del guardado: qué se le manda al servidor desde Configuración. Se escribió contra la pantalla de ocho
 * secciones (antes de unificarla en "Mi perfil") y lo esperado no cambia aunque los campos se muevan de lugar.
 */

vi.mock('../api/api', () => ({
  api: {
    getMySubscription: vi.fn().mockResolvedValue(null),
    obtenerSuscripcionNovedades: vi.fn().mockResolvedValue({ recibir: true }),
  },
}))
vi.mock('./AddressMapPicker', () => ({
  default: ({ direccion, onDireccionChange, onLocationChange }: {
    direccion: string; onDireccionChange: (v: string) => void; onLocationChange: (lat: number, lng: number) => void
  }) => (
    <>
      <input className="address-picker-input" value={direccion} onChange={e => onDireccionChange(e.target.value)} />
      <button type="button" id="mover-pin" onClick={() => onLocationChange(-31.5, -64.5)}>Mover pin</button>
    </>
  ),
}))

const experiencia = [{ id: 'e1', nombreLugar: 'Hospital Italiano', desde: '03/2015', hasta: 'Actualidad', descripcion: 'Guardia' }]
const publicaciones = [{ id: 'p1', titulo: 'Nota', descripcion: 'Sobre ansiedad', link: 'https://diario.com/nota' }]

const perfil = {
  id: 7, email: 'lucia@tranqui.demo', verificado: true, tariffs: [{ id: 't1', price: 100 }],
  nombre: 'Lucía', apellido: 'Fernández', telefono: '+54 3515551234', emailContacto: 'consultorio@lucia.com',
  sexo: 'F', fechaNacimiento: '14/05/1985', cuil: 27301112223, cuit: '27301112223', tipoDocumento: 'DNI', numeroDocumento: 30111222,
  domicilioAtencion: 'Av. Colón 1234, Córdoba', domicilioLat: -31.4, domicilioLng: -64.2,
  domicilioAtencionTorre: 'B', domicilioAtencionPiso: '3', domicilioAtencionDepto: 'A', domicilioAtencionBarrio: 'Alberdi',
  matriculaInfo: {
    tipo: 'MP', provincia: 'Córdoba', numero: 54321, especialidad: { textoLibre: 'Psiquiatría' },
    asociada: { tipo: 'MP', provincia: 'Salta', numero: 999 },
  },
  degree: 'Médica Psiquiatra', specialty: 'Psiquiatría', matricula: '54321', codigoRefeps: '541025987654',
  selloLinea1: 'Dra. Lucía Fernández', selloLinea2: 'Psiquiatría', selloLinea3: 'MP 54321',
  fotoUrl: 'data:image/jpeg;base64,abc', tags: ['Ansiedad', 'Trauma'], ofreceOnline: true, ofrecePresencial: true,
  descripcionPerfil: 'Atiendo adultos.', pacientesAtiende: ['Adultos'], institucionFormacion: 'UNC', aniosExperiencia: 12,
  experiencia: JSON.stringify(experiencia), publicaciones: JSON.stringify(publicaciones),
  redesSociales: { instagram: 'https://instagram.com/lucia', linkedin: 'https://linkedin.com/in/lucia', sitioWeb: 'https://lucia.com' },
}

const enviado = {
  nombre: 'Lucía', apellido: 'Fernández', telefono: '+54 3515551234', emailContacto: 'consultorio@lucia.com',
  sexo: 'F', fechaNacimiento: '1985-05-14', cuil: 27301112223, cuit: '27301112223', tipoDocumento: 'DNI', numeroDocumento: 30111222,
  domicilioAtencion: 'Av. Colón 1234, Córdoba', domicilioLat: -31.4, domicilioLng: -64.2,
  domicilioAtencionTorre: 'B', domicilioAtencionPiso: '3', domicilioAtencionDepto: 'A', domicilioAtencionBarrio: 'Alberdi',
  matriculaInfo: {
    tipo: 'MP', provincia: 'Córdoba', numero: 54321, especialidad: { textoLibre: 'Psiquiatría' },
    asociada: { tipo: 'MP', provincia: 'Salta', numero: 999 },
  },
  degree: 'Médica Psiquiatra', specialty: 'Psiquiatría', matricula: '54321', codigoRefeps: '541025987654',
  selloLinea1: 'Dra. Lucía Fernández', selloLinea2: 'Psiquiatría', selloLinea3: 'MP 54321',
  fotoUrl: 'data:image/jpeg;base64,abc', tags: ['Ansiedad', 'Trauma'], ofreceOnline: true, ofrecePresencial: true,
  descripcionPerfil: 'Atiendo adultos.', pacientesAtiende: ['Adultos'], institucionFormacion: 'UNC', aniosExperiencia: 12,
  experiencia: JSON.stringify(experiencia), publicaciones: JSON.stringify(publicaciones),
  redesSociales: { instagram: 'https://instagram.com/lucia', linkedin: 'https://linkedin.com/in/lucia', sitioWeb: 'https://lucia.com' },
}

function abrir(medicoInfo: object) {
  const onSave = vi.fn().mockResolvedValue(undefined)
  render(
    <AlertProvider>
      <SettingsView medicoInfo={medicoInfo} onSave={onSave} mpConnected onConnect={() => {}} onDisconnect={() => {}}
        googleConnected onConnectGoogle={() => {}} onDisconnectGoogle={() => {}} />
    </AlertProvider>,
  )
  return onSave
}

/** Busca el campo y, si no está a la vista, recorre las secciones: así no depende de en cuál vive. */
function buscar<T extends Element>(encontrar: () => T | null): T {
  const menu = screen.getByRole('navigation', { name: 'Secciones de configuración' })
  let el = encontrar()
  for (const boton of within(menu).getAllByRole('button')) {
    if (el) break
    fireEvent.click(boton)
    el = encontrar()
  }
  if (!el) throw new Error('El campo no está en ninguna sección')
  return el
}
const escribir = (selector: string, value: string) => {
  const el = buscar(() => document.querySelector(selector))
  fireEvent.change(el, { target: { value } })
  fireEvent.blur(el)
}
const tocar = (etiqueta: string | RegExp) => fireEvent.click(buscar(() => screen.queryByLabelText(etiqueta)))
const ultimo = (onSave: ReturnType<typeof vi.fn>) => onSave.mock.calls.at(-1)?.[0]

describe('SettingsView · contrato del guardado', () => {
  beforeEach(() => vi.clearAllMocks())

  it('cambiar un solo dato manda el perfil completo, con el resto igual', async () => {
    const onSave = abrir(perfil)
    escribir('#input-name', 'Lucila')
    await waitFor(() => expect(onSave).toHaveBeenCalled())
    expect(ultimo(onSave)).toStrictEqual({ ...enviado, nombre: 'Lucila' })
  })

  it('cambiar todos los datos los manda todos', async () => {
    const onSave = abrir(perfil)
    escribir('#input-name', 'Ana')
    escribir('#input-apellido', 'Paz')
    escribir('#input-sexo', 'Otro')
    escribir('#input-nacimiento', '02/03/1980')
    escribir('#input-tipo-doc', 'LC')
    escribir('#input-num-doc', '28.999.888')
    escribir('#input-cuil', '27289998881')
    escribir('.address-picker-input', 'Bv. San Juan 500, Córdoba')
    fireEvent.click(buscar(() => document.querySelector('#mover-pin')))
    escribir('#input-domicilio-torre', ' C ')
    escribir('#input-domicilio-piso', '9')
    escribir('#input-domicilio-depto', 'D')
    escribir('#input-domicilio-barrio', 'Güemes')
    escribir('#input-degree', 'Médica')
    escribir('#input-mat-tipo', 'MN_MP')
    escribir('#input-mat-provincia', 'Salta')
    escribir('#input-matricula', '11223')
    escribir('#input-descripcion-perfil', 'Atiendo parejas.')
    tocar('Insomnio')
    tocar('Ansiedad')
    tocar('Niños')
    escribir('#input-institucion', 'UBA')
    escribir('#input-anios-experiencia', '20')
    escribir('#input-contacto-email', ' ana@paz.com ')
    escribir('#input-contacto-telefono', ' 351 1234567 ')
    escribir('#input-instagram', 'instagram.com/ana')
    escribir('#input-linkedin', 'https://linkedin.com/in/ana')
    escribir('#input-sitio-web', '')
    await waitFor(() => expect(ultimo(onSave)).toStrictEqual({
      ...enviado,
      nombre: 'Ana', apellido: 'Paz', sexo: 'Otro', fechaNacimiento: '1980-03-02', tipoDocumento: 'LC', numeroDocumento: 28999888,
      cuil: 27289998881, cuit: '27289998881', domicilioAtencion: 'Bv. San Juan 500, Córdoba', domicilioLat: -31.5, domicilioLng: -64.5,
      domicilioAtencionTorre: 'C', domicilioAtencionPiso: '9', domicilioAtencionDepto: 'D', domicilioAtencionBarrio: 'Güemes',
      degree: 'Médica', matricula: '11223', matriculaInfo: { ...enviado.matriculaInfo, tipo: 'MN_MP', provincia: 'Salta', numero: 11223 },
      descripcionPerfil: 'Atiendo parejas.', tags: ['Trauma', 'Insomnio'], pacientesAtiende: ['Adultos', 'Niños'],
      institucionFormacion: 'UBA', aniosExperiencia: 20, emailContacto: 'ana@paz.com', telefono: '351 1234567',
      redesSociales: { instagram: 'https://instagram.com/ana', linkedin: 'https://linkedin.com/in/ana', sitioWeb: '' },
    }))
  })

  it('un dato inválido o un obligatorio vacío viaja con el valor que ya estaba guardado', async () => {
    const onSave = abrir(perfil)
    for (const id of ['name', 'apellido', 'degree', 'matricula', 'mat-provincia', 'descripcion-perfil', 'institucion', 'contacto-email', 'contacto-telefono']) escribir(`#input-${id}`, '')
    escribir('#input-num-doc', '123')
    escribir('#input-cuil', '27-3')
    escribir('.address-picker-input', 'corta')
    escribir('#input-anios-experiencia', '-1')
    escribir('#input-instagram', 'https://otra.com/x')
    escribir('#input-domicilio-piso', '8')
    await waitFor(() => expect(ultimo(onSave)).toStrictEqual({ ...enviado, domicilioAtencionPiso: '8' }))
  })

  it('dejar de atender presencial limpia la ubicación pero conserva la dirección', async () => {
    const onSave = abrir(perfil)
    tocar(/Consulta Presencial/)
    await waitFor(() => expect(ultimo(onSave)).toStrictEqual({
      ...enviado, ofrecePresencial: false, domicilioLat: null, domicilioLng: null,
      domicilioAtencionTorre: '', domicilioAtencionPiso: '', domicilioAtencionDepto: '', domicilioAtencionBarrio: '',
    }))
  })

  it('un perfil recién creado manda los datos que faltan vacíos, sin elegir por la persona', async () => {
    const onSave = abrir({ id: 8, nombre: 'Ana', apellido: 'Paz' })
    escribir('#input-name', 'Anita')
    await waitFor(() => expect(onSave).toHaveBeenCalled())
    expect(ultimo(onSave)).toStrictEqual({
      nombre: 'Anita', apellido: 'Paz', telefono: '', emailContacto: '', sexo: null, fechaNacimiento: '', cuil: null, cuit: '',
      tipoDocumento: null, numeroDocumento: null, domicilioAtencion: '', domicilioLat: null, domicilioLng: null,
      domicilioAtencionTorre: '', domicilioAtencionPiso: '', domicilioAtencionDepto: '', domicilioAtencionBarrio: '',
      matriculaInfo: { tipo: null, provincia: '', numero: null, especialidad: { textoLibre: '' }, asociada: { tipo: 'MN', provincia: '', numero: null } },
      degree: '', specialty: '', matricula: '', codigoRefeps: '', selloLinea1: '', selloLinea2: '', selloLinea3: '', fotoUrl: '', tags: [],
      ofreceOnline: true, ofrecePresencial: false, descripcionPerfil: '', pacientesAtiende: [], institucionFormacion: '', aniosExperiencia: null,
      experiencia: '[]', publicaciones: '[]', redesSociales: { instagram: '', linkedin: '', sitioWeb: '' },
    })
  })
})
