/**
 * Qué le falta a un profesional para poder recibir turnos (ver
 * docs/specs/2026-12-22-configuracion-inicial-obligatoria.md).
 *
 * Los pasos 1 a 4 siguen la misma lista que usa el backend para decidir si aparece en el buscador
 * (`Perfiles#estaVerificado` / `MedicoService#isMedicoVerificado`), menos la verificación del
 * administrador, que no depende del profesional. El paso 5 suma lo que hace falta para que alguien le
 * pueda reservar: horarios, una consulta con precio y, si está habilitado, Mercado Pago.
 */

export type PasoConfiguracion = 'datos' | 'matricula' | 'atencion' | 'perfil' | 'agenda'

export interface EstadoPaso {
  id: PasoConfiguracion
  titulo: string
  faltan: string[]
}

export interface EstadoConfiguracion {
  pasos: EstadoPaso[]
  completa: boolean
  primerIncompleto: PasoConfiguracion | null
}

// El perfil llega del backend como MedicoDto; acá solo se leen algunos campos.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Perfil = Record<string, any> | null | undefined
type Franja = { diaSemana?: number; horaInicio?: string; horaFin?: string }

const lleno = (v: unknown) => (typeof v === 'string' ? v.trim().length > 0 : v != null)

export function tieneExperiencia(experiencia: unknown): boolean {
  if (typeof experiencia !== 'string' || !experiencia.trim()) return false
  try {
    const lista = JSON.parse(experiencia)
    return Array.isArray(lista) && lista.length > 0
  } catch {
    return experiencia.trim() !== '[]'
  }
}

/** Consultas que se pueden reservar: visibles, con agenda y con precio. */
export function consultasReservables(perfil: Perfil) {
  const tarifas = Array.isArray(perfil?.tariffs) ? perfil!.tariffs : []
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return tarifas.filter((t: any) => t && t.enabled !== false && !t.archivado && t.requiereAgenda !== false && Number(t.price) > 0)
}

export function requisitosConfiguracionInicial(
  perfil: Perfil,
  opciones: { disponibilidad: { ONLINE?: Franja[]; PRESENCIAL?: Franja[] }; mpConectado: boolean; mpHabilitado: boolean },
): EstadoConfiguracion {
  const m = perfil ?? {}
  const mat = m.matriculaInfo ?? {}

  const datos: string[] = []
  if (!lleno(m.nombre ?? m.name)) datos.push('Nombre')
  if (!lleno(m.apellido)) datos.push('Apellido')
  if (!lleno(m.sexo)) datos.push('Sexo')
  if (!lleno(m.fechaNacimiento)) datos.push('Fecha de nacimiento')
  if (!lleno(m.tipoDocumento) || !lleno(m.numeroDocumento)) datos.push('Tipo y número de documento')
  if (!lleno(m.cuil)) datos.push('CUIL')

  const matricula: string[] = []
  if (!lleno(mat.tipo) || !lleno(mat.provincia) || !lleno(mat.numero)) matricula.push('Matrícula (tipo, provincia y número)')
  if (!lleno(m.degree)) matricula.push('Título')
  if (!lleno(m.specialty)) matricula.push('Especialidad')

  const atencion: string[] = []
  if (!m.ofreceOnline && !m.ofrecePresencial) atencion.push('Cómo atendés (online, presencial o ambas)')
  if (m.ofrecePresencial && !lleno(m.domicilioAtencion)) atencion.push('Dirección del consultorio')

  const perfilPublico: string[] = []
  if (!lleno(m.fotoUrl)) perfilPublico.push('Foto')
  if (!lleno(m.descripcionPerfil)) perfilPublico.push('Descripción')
  if (!Array.isArray(m.tags) || m.tags.length === 0) perfilPublico.push('Tratamientos que atendés')
  if (!Array.isArray(m.pacientesAtiende) || m.pacientesAtiende.length === 0) perfilPublico.push('A quiénes atendés')
  if (!lleno(m.institucionFormacion)) perfilPublico.push('Dónde te formaste')
  if (m.aniosExperiencia === null || m.aniosExperiencia === undefined || m.aniosExperiencia === '') perfilPublico.push('Años de experiencia')
  if (!tieneExperiencia(m.experiencia)) perfilPublico.push('Al menos una experiencia laboral')

  const agenda: string[] = []
  const { ONLINE = [], PRESENCIAL = [] } = opciones.disponibilidad
  const hayHorarios = (m.ofreceOnline && ONLINE.length > 0) || (m.ofrecePresencial && PRESENCIAL.length > 0)
  if (!hayHorarios) agenda.push('Horarios de atención')
  if (consultasReservables(m).length === 0) agenda.push('Una consulta con precio')
  if (opciones.mpHabilitado && !opciones.mpConectado) agenda.push('Conectar Mercado Pago')

  const pasos: EstadoPaso[] = [
    { id: 'datos', titulo: 'Tus datos', faltan: datos },
    { id: 'matricula', titulo: 'Matrícula y título', faltan: matricula },
    { id: 'atencion', titulo: 'Cómo atendés', faltan: atencion },
    { id: 'perfil', titulo: 'Tu perfil público', faltan: perfilPublico },
    { id: 'agenda', titulo: 'Agenda y cobro', faltan: agenda },
  ]
  const primero = pasos.find(p => p.faltan.length > 0)
  return { pasos, completa: !primero, primerIncompleto: primero?.id ?? null }
}
