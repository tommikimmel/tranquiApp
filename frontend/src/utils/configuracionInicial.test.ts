import { describe, it, expect } from 'vitest'
import { requisitosConfiguracionInicial } from './configuracionInicial'
import { crearPerfil, crearDisponibilidad } from '../demo/datos'

const completo = {
  nombre: 'Laura', apellido: 'Demo', sexo: 'F', fechaNacimiento: '1984-04-09', tipoDocumento: 'DNI', numeroDocumento: 30000000, cuil: 27300000003,
  matriculaInfo: { tipo: 'MP', provincia: 'Córdoba', numero: 1234 }, degree: 'Médica', specialty: 'Psiquiatría',
  ofreceOnline: true, ofrecePresencial: false,
  fotoUrl: 'data:image/jpeg;base64,x', descripcionPerfil: 'Algo', tags: ['Ansiedad'], pacientesAtiende: ['Adultos'],
  institucionFormacion: 'UNC', aniosExperiencia: 0, experiencia: '[{"nombreLugar":"Hospital"}]',
  tariffs: [{ id: 'c', label: 'Consulta', price: 1000, enabled: true, requiereAgenda: true }],
}
const conHorarios = { disponibilidad: { ONLINE: [{ diaSemana: 1, horaInicio: '09:00', horaFin: '13:00' }], PRESENCIAL: [] }, mpConectado: false, mpHabilitado: false }

describe('requisitosConfiguracionInicial', () => {
  it('una cuenta recién creada arranca en "Tus datos" y le falta todo', () => {
    const r = requisitosConfiguracionInicial({ nombre: 'Laura', apellido: 'Demo', ofreceOnline: true }, { disponibilidad: {}, mpConectado: false, mpHabilitado: false })
    expect(r.completa).toBe(false)
    expect(r.primerIncompleto).toBe('datos')
    expect(r.pasos.find(p => p.id === 'datos')!.faltan).toEqual(['Sexo', 'Fecha de nacimiento', 'Tipo y número de documento', 'CUIL'])
    expect(r.pasos.find(p => p.id === 'agenda')!.faltan).toEqual(['Horarios de atención', 'Una consulta con precio'])
  })

  it('completa con todo cargado (0 años de experiencia cuenta como dato)', () => {
    expect(requisitosConfiguracionInicial(completo, conHorarios)).toMatchObject({ completa: true, primerIncompleto: null })
  })

  it('no pide REFEPS, sello, teléfono, email de contacto ni dirección si atiende solo online', () => {
    const r = requisitosConfiguracionInicial({ ...completo, codigoRefeps: null, selloLinea1: null, telefono: null, emailContacto: null, domicilioAtencion: null }, conHorarios)
    expect(r.completa).toBe(true)
  })

  it('presencial sin dirección, experiencia "[]" o consulta sin precio/archivada no alcanzan', () => {
    const r = requisitosConfiguracionInicial({
      ...completo, ofrecePresencial: true, domicilioAtencion: '', experiencia: '[]',
      tariffs: [{ price: 0, enabled: true }, { price: 500, enabled: true, archivado: true }, { price: 500, enabled: true, requiereAgenda: false }],
    }, conHorarios)
    expect(r.pasos.find(p => p.id === 'atencion')!.faltan).toEqual(['Dirección del consultorio'])
    expect(r.pasos.find(p => p.id === 'perfil')!.faltan).toEqual(['Al menos una experiencia laboral'])
    expect(r.pasos.find(p => p.id === 'agenda')!.faltan).toEqual(['Una consulta con precio'])
  })

  it('los horarios tienen que ser de una modalidad que ofrece, y Mercado Pago solo si está habilitado', () => {
    const soloPresencial = { disponibilidad: { ONLINE: [], PRESENCIAL: [{ diaSemana: 1, horaInicio: '09:00', horaFin: '10:00' }] }, mpConectado: false, mpHabilitado: true }
    const r = requisitosConfiguracionInicial(completo, soloPresencial)
    expect(r.pasos.find(p => p.id === 'agenda')!.faltan).toEqual(['Horarios de atención', 'Conectar Mercado Pago'])
  })

  it('la demo completa (/demo) cumple todo y muestra el panel, no la configuración', () => {
    const r = requisitosConfiguracionInicial(crearPerfil(), { disponibilidad: crearDisponibilidad(), mpConectado: true, mpHabilitado: true })
    expect(r.pasos.filter(p => p.faltan.length > 0)).toEqual([])
    expect(r.completa).toBe(true)
  })
})
