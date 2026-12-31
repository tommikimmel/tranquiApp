import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/api'
import { campaniaDe, decidirMedicion, fuenteDe, registrarEvento, sesionWeb } from './embudo'

const llave = vi.hoisted(() => ({ EMBUDO_WEB: true }))
vi.mock('../constants/features', () => ({ DEMO_ACTIVA: true, get EMBUDO_WEB() { return llave.EMBUDO_WEB } }))
vi.mock('../api/api', () => ({ api: { registrarEventoWeb: vi.fn() } }))

const enviar = vi.mocked(api.registrarEventoWeb)
const enviados = () => enviar.mock.calls.map(([e]) => [e.evento, e.profesionalId])

describe('embudo web', () => {
  beforeEach(() => {
    llave.EMBUDO_WEB = true
    decidirMedicion(false) // vacía lo pendiente del test anterior
    localStorage.clear()
    sessionStorage.clear()
    enviar.mockReset().mockResolvedValue(null)
  })

  it('sin decidir o rechazado no crea la sesión ni manda nada', () => {
    registrarEvento('visita', null)
    expect(sessionStorage).toHaveLength(0)
    expect(sesionWeb()).toBeUndefined()
    decidirMedicion(false)
    registrarEvento('perfil_visto', null, 2)
    expect(sessionStorage).toHaveLength(0)
    expect(enviar).not.toHaveBeenCalled()
  })

  it('al aceptar manda lo que ya pasó, una vez cada evento y con la misma sesión', () => {
    registrarEvento('visita', null)
    registrarEvento('perfil_visto', null, 2)
    decidirMedicion(true)
    registrarEvento('visita', null)
    registrarEvento('perfil_visto', { rol: 'PACIENTE' }, 2)
    registrarEvento('perfil_visto', { rol: 'PACIENTE' }, 3)
    registrarEvento('clic_reservar', { rol: 'PACIENTE' }, 2)
    expect(enviados()).toEqual([['visita', undefined], ['perfil_visto', 2], ['perfil_visto', 3], ['clic_reservar', 2]])
    expect(new Set(enviar.mock.calls.map(([e]) => e.sesion))).toEqual(new Set([sesionWeb()]))
    expect(enviar.mock.calls[0][0]).toMatchObject({ fuente: 'directo', dispositivo: 'computadora' })
  })

  it('no mide a profesionales, administradores, la demo, navegadores automatizados ni con la llave apagada', () => {
    decidirMedicion(true)
    registrarEvento('visita', { rol: 'PSIQUIATRA' })
    registrarEvento('visita', { rol: 'ADMIN' })
    vi.stubGlobal('navigator', { webdriver: true })
    registrarEvento('visita', null)
    vi.unstubAllGlobals()
    sessionStorage.setItem('tranqui_demo', '1')
    registrarEvento('visita', null)
    sessionStorage.removeItem('tranqui_demo')
    llave.EMBUDO_WEB = false
    registrarEvento('visita', null)
    expect(sesionWeb()).toBeUndefined()
    expect(enviar).not.toHaveBeenCalled()
  })

  it('un envío que falla no molesta y retirar la decisión borra la sesión', async () => {
    enviar.mockRejectedValue(new Error('caído'))
    decidirMedicion(true)
    expect(() => registrarEvento('visita', null)).not.toThrow()
    expect(sesionWeb()).toMatch(/^[0-9a-f-]{36}$/)
    decidirMedicion(false)
    expect(sesionWeb()).toBeUndefined()
    expect(sessionStorage).toHaveLength(0)
  })

  it.each([
    ['', '', 'directo'],
    ['', window.location.origin + '/terminos', 'directo'],
    ['', 'https://www.google.com.ar/', 'google'],
    ['', 'https://l.instagram.com/x', 'instagram'],
    ['', 'https://m.facebook.com/', 'facebook'],
    ['', 'https://web.whatsapp.com/', 'whatsapp'],
    ['', 'https://www.mercadopago.com.ar/checkout', 'mercadopago'],
    ['', 'https://notgoogle.com/', 'otro'],
    ['?utm_source=IG', 'https://www.google.com/', 'instagram'],
    ['?utm_source=fb', '', 'facebook'],
    ['?utm_source=boletin', '', 'otro'],
  ])('fuente de "%s" y "%s": %s', (consulta, origen, fuente) => expect(fuenteDe(consulta, origen)).toBe(fuente))

  it('la campaña solo si tiene letras, números, guion o guion bajo', () => {
    expect(campaniaDe('?utm_campaign=promo_2027-01')).toBe('promo_2027-01')
    expect(campaniaDe('?utm_campaign=ana@mail.com')).toBeUndefined()
    expect(campaniaDe('?utm_campaign=' + 'a'.repeat(61))).toBeUndefined()
    expect(campaniaDe('')).toBeUndefined()
  })
})
