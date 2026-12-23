import { describe, expect, it, vi } from 'vitest'

vi.mock('../api/api', () => ({ api: {} }))

import { camposFaltantes, validarDatos, type DatosPaciente } from './useDatosFaltantesPaciente'

const HOY = new Date(2026, 11, 22)
const VALIDOS: DatosPaciente = { apellido: 'Gómez', sexo: 'F', fechaNacimiento: '1990-05-04', tipoDocumento: 'DNI', numeroDocumento: '38123456' }
const TODOS = camposFaltantes({})

describe('camposFaltantes', () => {
  it('sin cuenta no pide nada (el checkout sigue como antes)', () => {
    expect(camposFaltantes(null)).toEqual([])
  })

  it('una cuenta recién creada con el registro simple pide todo', () => {
    expect(camposFaltantes({ nombre: 'Ana', email: 'a@b.com', apellido: '', numeroDocumento: null })).toEqual(
      ['apellido', 'sexo', 'fechaNacimiento', 'documento'])
  })

  it('una cuenta completa no pide nada', () => {
    expect(camposFaltantes({ apellido: 'Gómez', sexo: 'F', fechaNacimiento: '1990-05-04', tipoDocumento: 'DNI', numeroDocumento: 38123456 })).toEqual([])
  })
})

describe('validarDatos', () => {
  it('acepta datos válidos', () => {
    expect(validarDatos(VALIDOS, TODOS, HOY)).toEqual({})
  })

  it('solo valida lo que falta', () => {
    expect(validarDatos({ ...VALIDOS, apellido: '' }, ['documento'], HOY)).toEqual({})
  })

  it.each([
    ['1899-12-31', 'antes de 1900'],
    ['2026-12-23', 'en el futuro'],
    ['', 'vacía'],
  ])('rechaza una fecha de nacimiento %s (%s)', (fecha) => {
    expect(validarDatos({ ...VALIDOS, fechaNacimiento: fecha }, TODOS, HOY).fechaNacimiento).toBeDefined()
  })

  it.each(['123456', '123456789'])('rechaza un DNI de %s', (dni) => {
    expect(validarDatos({ ...VALIDOS, numeroDocumento: dni }, TODOS, HOY).documento).toBeDefined()
  })

  it('acepta un pasaporte de otro largo', () => {
    expect(validarDatos({ ...VALIDOS, tipoDocumento: 'PASAPORTE', numeroDocumento: '123456789' }, TODOS, HOY).documento).toBeUndefined()
  })
})
