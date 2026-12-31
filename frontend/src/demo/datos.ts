/**
 * Datos ficticios de la demo. Todo es inventado: ningún nombre, DNI ni teléfono es de una persona
 * real. Las fechas se calculan relativas a hoy para que la agenda siempre tenga turnos pasados,
 * de hoy y futuros. Las formas copian los DTO del backend (TurnoMedicoDto, MedicoDto, PacienteDto,
 * SubscriptionResponseDto, etc.), que es lo que el panel lee.
 */

import { fechaLocal } from '../utils/dashboardHelpers'

export const ID_MEDICO_DEMO = 900001
export const EMAIL_MEDICO_DEMO = 'laura.demo@demo.tranqui.app'

type Obj = Record<string, unknown>

// Foto de la demo completa: un cuadro con las iniciales, no la cara de alguien. Sin foto, la
// configuración inicial obligatoria frenaría la demo en el paso del perfil público.
const FOTO_DEMO = 'data:image/svg+xml,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">' +
  '<rect width="200" height="200" fill="#1E7A3C"/>' +
  '<text x="100" y="124" text-anchor="middle" font-family="-apple-system, Segoe UI, Roboto, sans-serif" font-size="72" font-weight="700" fill="#fff">LD</text>' +
  '</svg>')

function fecha(desplazamientoDias: number, base = new Date()): string {
  return fechaLocal(new Date(base.getFullYear(), base.getMonth(), base.getDate() + desplazamientoDias))
}

/** Fecha y hora local sin zona, igual que el resto de las fechas de la demo. */
export function fechaHoraLocal(d = new Date()): string {
  return `${fechaLocal(d)}T${d.toTimeString().slice(0, 8)}`
}

function fechaHora(desplazamientoDias: number, hora = '10:00', base = new Date()): string {
  return `${fecha(desplazamientoDias, base)}T${hora}:00`
}

// ── Pacientes ────────────────────────────────────────────────────────────────
const PACIENTES_BASE: Array<[string, string, string, string, string, string | null, 'PRIORIDAD_ALTA' | 'NORMAL']> = [
  // nombre, apellido, sexo, nacimiento, obra social, afiliado, prioridad
  ['Martina', 'Ríos', 'F', '1994-03-12', 'OSDE', '61 234567 8 01', 'NORMAL'],
  ['Joaquín', 'Benítez', 'M', '1988-11-02', 'Particular', null, 'PRIORIDAD_ALTA'],
  ['Valentina', 'Correa', 'F', '2001-07-25', 'Swiss Medical', '80012345', 'NORMAL'],
  ['Lucas', 'Ferreyra', 'M', '1979-01-18', 'Particular', null, 'NORMAL'],
  ['Camila', 'Sosa', 'F', '1996-09-30', 'Galeno', '1100223344', 'NORMAL'],
  ['Tomás', 'Acosta', 'M', '1990-05-08', 'OSDE', '61 998877 2 00', 'NORMAL'],
  ['Sofía', 'Medina', 'F', '1985-12-14', 'Particular', null, 'PRIORIDAD_ALTA'],
  ['Mateo', 'Vera', 'M', '1999-04-21', 'Medifé', '55667788', 'NORMAL'],
  ['Julieta', 'Paz', 'F', '1992-08-03', 'Particular', null, 'NORMAL'],
  ['Nicolás', 'Godoy', 'M', '1983-02-27', 'OSDE', '61 445566 1 02', 'NORMAL'],
  ['Florencia', 'Luna', 'F', '1975-10-11', 'Swiss Medical', '80098765', 'NORMAL'],
  ['Agustín', 'Molina', 'M', '2003-06-16', 'Particular', null, 'NORMAL'],
]

export function crearPacientes(hoy = new Date()) {
  return PACIENTES_BASE.map(([nombre, apellido, sexo, nacimiento, obraSocial, afiliado, prioridad], i) => {
    const id = 910001 + i
    const dni = 30100000 + i * 731157
    const email = `${nombre}.${apellido}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') + '@ejemplo.demo'
    return {
      id,
      nombre,
      apellido,
      email,
      mail: email,
      telefono: `+54 351 555 ${String(1000 + i * 37).slice(-4)}`,
      dni: String(dni),
      direccion: `Calle Ficticia ${100 + i * 12}, Córdoba`,
      obraSocial,
      numAfiliado: afiliado,
      ultimaVisita: fecha(-(3 + i * 4), hoy),
      prioridadClinica: prioridad,
      sinTurno: false,
      unreadMessagesCount: i === 0 ? 2 : i === 6 ? 1 : 0,
      sexo,
      fechaNacimiento: nacimiento,
      cuil: Number(`27${dni}4`),
      tipoDocumento: 'DNI',
      numeroDocumento: dni,
      datosOfuscado: 'N',
      credencial: null,
      domicilio: {
        calle: 'Calle Ficticia', numero: String(100 + i * 12), piso: null, dpto: null,
        codigoPostal: '5000', localidad: 'Córdoba', provincia: 'Córdoba', pais: 'Argentina',
      },
    }
  })
}

export type PacienteDemo = ReturnType<typeof crearPacientes>[number]

// ── Turnos ───────────────────────────────────────────────────────────────────
const HORAS = ['09:00', '10:00', '11:00', '12:00', '14:00', '15:00', '16:00', '17:00', '18:00']

function turno(id: number, p: PacienteDemo, dia: string, hora: string, opciones: {
  estado: 'confirmed' | 'pending' | 'completed'
  modalidad?: 'ONLINE' | 'PRESENCIAL'
  tipo?: string
  asistencia?: string
  primera?: boolean
  documento?: { esReceta: boolean; enviado: boolean }
}) {
  const modalidad = opciones.modalidad ?? 'ONLINE'
  return {
    id,
    patientName: `${p.nombre} ${p.apellido}`,
    hour: hora.slice(0, 2),
    horaInicio: hora,
    ampm: 'hs',
    type: opciones.documento ? (opciones.documento.esReceta ? 'Receta fuera de turno' : 'Certificado')
      : opciones.tipo ?? (p.obraSocial !== 'Particular' ? 'Obra Social' : 'Consulta particular'),
    modalidad,
    status: opciones.estado,
    attendanceStatus: opciones.asistencia ?? 'ESPERANDO',
    meetLink: modalidad === 'ONLINE' && !opciones.documento ? 'https://meet.google.com/demo-tran-qui' : '',
    fecha: dia,
    checkoutUrl: null,
    firstConsultation: !!opciones.primera,
    patientInfo: p,
    domicilioAtencion: null, domicilioLat: null, domicilioLng: null, domicilioAtencionTorre: null,
    domicilioAtencionPiso: null, domicilioAtencionDepto: null, domicilioAtencionBarrio: null,
    metadataAfiliado: p.numAfiliado ? `${p.obraSocial} - ${p.numAfiliado}` : null,
    ocupaAgenda: !opciones.documento,
    documentoEnviado: !!opciones.documento?.enviado,
    esReceta: !!opciones.documento?.esReceta,
  }
}

export type TurnoDemo = ReturnType<typeof turno>

export function crearTurnos(pacientes: PacienteDemo[], ahora = new Date()) {
  const lista: TurnoDemo[] = []
  let id = 920001
  const horaActual = ahora.getHours()
  // 4 semanas para atrás y 2 para adelante, de lunes a viernes.
  for (let d = -28; d <= 14; d++) {
    const dia = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + d)
    if (dia.getDay() === 0 || dia.getDay() === 6) continue
    const cantidad = d === 0 ? 6 : 2 + ((d + 40) % 3)
    for (let k = 0; k < cantidad; k++) {
      const hora = HORAS[(k * 2 + (d + 40)) % HORAS.length]
      const p = pacientes[(k * 5 + d + 40) % pacientes.length]
      const yaPaso = d < 0 || (d === 0 && Number(hora.slice(0, 2)) + 1 <= horaActual)
      const ausente = yaPaso && (id % 11 === 0)
      const sinMarcar = !ausente && id % 10 === 0
      lista.push(turno(id++, p, fecha(d, ahora), hora, {
        estado: yaPaso ? 'completed' : (id % 9 === 0 ? 'pending' : 'confirmed'),
        modalidad: (id % 3 === 0) ? 'PRESENCIAL' : 'ONLINE',
        asistencia: yaPaso && !sinMarcar ? (ausente ? 'AUSENTE' : 'COMPLETADA') : 'ESPERANDO',
        primera: d > 0 && k === 0 && d % 4 === 0,
      }))
    }
  }
  // Recetas y certificados pedidos fuera de turno: dos pendientes de enviar y uno ya enviado.
  lista.push(turno(id++, pacientes[2], fecha(0, ahora), '08:30', { estado: 'confirmed', documento: { esReceta: true, enviado: false } }))
  lista.push(turno(id++, pacientes[7], fecha(-1, ahora), '19:10', { estado: 'confirmed', documento: { esReceta: false, enviado: false } }))
  lista.push(turno(id, pacientes[4], fecha(-3, ahora), '13:45', { estado: 'confirmed', documento: { esReceta: true, enviado: true } }))
  return lista.sort((a, b) => (a.fecha + a.horaInicio).localeCompare(b.fecha + b.horaInicio))
}

// ── Perfil del profesional ───────────────────────────────────────────────────
export function crearPerfil() {
  return {
    id: ID_MEDICO_DEMO,
    name: 'Laura Demo',
    nombre: 'Laura',
    apellido: 'Demo',
    email: EMAIL_MEDICO_DEMO,
    emailContacto: 'consultorio@demo.tranqui.app',
    telefono: '3515550000',
    initials: 'LD',
    degree: 'Médica',
    specialty: 'Psiquiatría',
    profession: 'psiquiatra',
    matricula: '00000',
    cuit: '27000000003',
    price: 45000,
    tags: ['ansiedad', 'depresion', 'insomnio', 'tdah'],
    color: '#E8F5EE',
    fotoUrl: FOTO_DEMO,
    ofreceOnline: true,
    ofrecePresencial: true,
    tariffs: [
      { id: 'particular', label: 'Consulta particular', price: 45000, enabled: true, requiereObraSocial: false, obraSocial: null, precioOnline: 42000, precioPresencial: 45000, requiereAgenda: true, esReceta: false },
      { id: 'sobreturno', label: 'Sobreturno', price: 65000, enabled: true, requiereObraSocial: false, obraSocial: null, precioOnline: null, precioPresencial: null, requiereAgenda: true, esReceta: false },
      { id: 'osde', label: 'Obra Social OSDE', price: 9500, enabled: true, requiereObraSocial: true, obraSocial: 'OSDE', precioOnline: null, precioPresencial: null, requiereAgenda: true, esReceta: false },
      { id: 'receta-fuera', label: 'Receta fuera de turno', price: 18000, enabled: true, requiereObraSocial: false, obraSocial: null, precioOnline: null, precioPresencial: null, requiereAgenda: false, esReceta: true },
      { id: 'certificado', label: 'Certificado', price: 22000, enabled: true, requiereObraSocial: false, obraSocial: null, precioOnline: null, precioPresencial: null, requiereAgenda: false, esReceta: false },
    ],
    sexo: 'F',
    fechaNacimiento: '1984-04-09',
    cuil: 27000000003,
    tipoDocumento: 'DNI',
    numeroDocumento: 30000000,
    domicilioAtencion: 'Av. Hipólito Yrigoyen 100, Córdoba',
    domicilioLat: -31.4235,
    domicilioLng: -64.1857,
    domicilioAtencionTorre: null,
    domicilioAtencionPiso: '3',
    domicilioAtencionDepto: 'B',
    domicilioAtencionBarrio: 'Nueva Córdoba',
    matriculaInfo: { tipo: 'MP', provincia: 'Córdoba', numero: 0, especialidad: { textoLibre: 'Psiquiatría' }, asociada: { tipo: 'MP', provincia: '', numero: null } },
    verificado: true,
    verificadoAdmin: true,
    experiencia: JSON.stringify([
      { id: '1', nombreLugar: 'Hospital de ejemplo', desde: '2012', hasta: '2018', descripcion: 'Guardia y consultorios externos de salud mental.' },
      { id: '2', nombreLugar: 'Consultorio propio', desde: '2018', hasta: 'Actualidad', descripcion: 'Atención de adultos y adolescentes.' },
    ]),
    publicaciones: '[]',
    redesSociales: { instagram: '', facebook: null, linkedin: '', sitioWeb: '' },
    descripcionPerfil: 'Psiquiatra de ejemplo para la demo de Tranqui. Este perfil y todos sus pacientes son ficticios.',
    pacientesAtiende: ['Adultos', 'Adolescentes'],
    institucionFormacion: 'Universidad de ejemplo',
    aniosExperiencia: 12,
    duracionTurnoMinutos: 50,
    intervaloEntreTurnosMinutos: 10,
    codigoRefeps: null,
    selloLinea1: 'Dra. Laura Demo',
    selloLinea2: 'Psiquiatría',
    selloLinea3: 'MP 00000 (demo)',
  }
}

export function crearDisponibilidad() {
  const franjas = [1, 2, 3, 4, 5].flatMap(dia => [
    { diaSemana: dia, horaInicio: '09:00', horaFin: '13:00' },
    { diaSemana: dia, horaInicio: '14:00', horaFin: '19:00' },
  ])
  return {
    ONLINE: franjas,
    PRESENCIAL: franjas.filter(f => f.diaSemana === 2 || f.diaSemana === 4),
  }
}

export function crearUsuario() {
  return {
    id: ID_MEDICO_DEMO,
    nombre: 'Laura',
    email: EMAIL_MEDICO_DEMO,
    rol: 'PSIQUIATRA',
    telefono: '3515550000',
    perfilCompleto: true,
    requiereAceptarTerminos: false,
    mustChangePassword: false,
    profession: 'psiquiatra',
    canPrescribe: true,
    verificadoAdmin: true,
    licenseVerifiedAt: fechaHora(-200),
  }
}

export function crearMiCuenta() {
  return {
    id: ID_MEDICO_DEMO,
    nombre: 'Laura',
    apellido: 'Demo',
    email: EMAIL_MEDICO_DEMO,
    telefono: '3515550000',
    sexo: 'F',
    fechaNacimiento: '1984-04-09',
    tipoDocumento: 'DNI',
    numeroDocumento: 30000000,
    obraSocial: null,
    numAfiliado: null,
    notificacionesEmailHabilitadas: true,
  }
}

export const PLAN_CLINICO = {
  id: 2,
  code: 'clinico',
  name: 'Clínico',
  description: 'Para psiquiatras: agenda, historia clínica, cobros y recetas electrónicas.',
  priceArs: 0,
  priceUsdRef: 0,
  priceArsAnual: 0,
  billingPeriod: 'monthly',
  minSeats: 1,
  requiresPrescriber: true,
  features: ['recetas_electronicas', 'mp_split', 'google_meet', 'historia_clinica', 'agenda_compartida', 'reportes'],
  isActive: true,
}

export function crearSuscripcion() {
  return {
    id: 990001,
    professionalId: ID_MEDICO_DEMO,
    professionalName: 'Laura Demo',
    professionalEmail: EMAIL_MEDICO_DEMO,
    plan: PLAN_CLINICO,
    status: 'ACTIVE',
    seats: 1,
    billingSource: 'MANUAL_TRANSFER',
    billingCycle: 'monthly',
    amountArs: 0,
    currentPeriodStart: fechaHora(-10),
    currentPeriodEnd: fechaHora(20),
    nextBillingDate: fechaHora(20),
    graceUntil: null,
    cancelAtPeriodEnd: false,
    activeFeatures: PLAN_CLINICO.features,
  }
}

export function crearEstadisticas(periodo: string) {
  const porPeriodo: Record<string, Obj> = {
    DIARIO: { sessionsToday: 6, sessionsTodayChange: '+2', earningsThisWeek: 270000, earningsThisWeekChange: '+12%', activePatients: 12, activePatientsChange: '+1', noShowsThisMonth: 0, noShowsChange: '0' },
    SEMANAL: { sessionsToday: 6, sessionsTodayChange: '+2', earningsThisWeek: 1140000, earningsThisWeekChange: '+8%', activePatients: 12, activePatientsChange: '+2', noShowsThisMonth: 1, noShowsChange: '-1' },
    MENSUAL: { sessionsToday: 6, sessionsTodayChange: '+2', earningsThisWeek: 4380000, earningsThisWeekChange: '+15%', activePatients: 12, activePatientsChange: '+3', noShowsThisMonth: 2, noShowsChange: '-3' },
  }
  return porPeriodo[periodo] ?? porPeriodo.MENSUAL
}

export function crearNotificaciones() {
  return [
    { id: 930001, titulo: 'Nuevo turno reservado', mensaje: 'Martina Ríos reservó un turno online para mañana a las 10:00.', leido: false, tipo: 'TURNO_RESERVADO', fechaCreacion: fechaHora(0, '08:12') },
    { id: 930002, titulo: 'Pedido de receta', mensaje: 'Valentina Correa pidió una receta fuera de turno.', leido: false, tipo: 'DOCUMENTO_SOLICITADO', fechaCreacion: fechaHora(0, '07:40') },
    { id: 930003, titulo: 'Turno cancelado', mensaje: 'Lucas Ferreyra canceló su turno del jueves.', leido: true, tipo: 'TURNO_CANCELADO', fechaCreacion: fechaHora(-1, '18:05') },
  ]
}

export function crearMensajes(pacientes: PacienteDemo[], ahora = new Date()) {
  const conversaciones: Record<number, Array<[boolean, string, number]>> = {
    // [es del paciente, texto, minutos atrás]
    [pacientes[0].id]: [
      [true, 'Hola doctora, ¿puedo pasar el turno de mañana a la tarde?', 95],
      [false, 'Hola Martina, sí. Tengo lugar a las 16. ¿Te sirve?', 80],
      [true, 'Perfecto, gracias.', 75],
      [true, 'Otra cosa: ¿sigo con la misma dosis esta semana?', 20],
    ],
    [pacientes[6].id]: [
      [false, 'Sofía, ¿cómo venís durmiendo esta semana?', 60 * 26],
      [true, 'Mejor, aunque me sigo despertando temprano.', 60 * 5],
    ],
    [pacientes[3].id]: [
      [true, 'Le mando el estudio que me pidió.', 60 * 50],
      [false, 'Recibido, lo vemos en la próxima consulta.', 60 * 49],
    ],
  }
  const mensajes: Obj[] = []
  let id = 940001
  for (const [pacienteId, lista] of Object.entries(conversaciones)) {
    const total = lista.length
    lista.forEach(([delPaciente, contenido, minutos], i) => {
      const cuando = new Date(ahora.getTime() - minutos * 60000)
      mensajes.push({
        id: id++,
        remitente: { id: delPaciente ? Number(pacienteId) : ID_MEDICO_DEMO },
        destinatario: { id: delPaciente ? ID_MEDICO_DEMO : Number(pacienteId) },
        contenido,
        fechaEnvio: fechaHoraLocal(cuando),
        leido: !(delPaciente && i >= total - 2 && Number(pacienteId) === pacientes[0].id),
      })
    })
  }
  return mensajes
}

export function crearVisitadores() {
  return [
    { id: 950001, nombre: 'Visitador de ejemplo (Laboratorio Demo)', email: 'visitador@ejemplo.demo', prioridadClinica: null, ultimoMensaje: fechaHora(-2, '11:00'), mensajesSinLeer: 0 },
  ]
}

export function crearSeguimientos(pacienteId: number) {
  return [
    { id: pacienteId * 10 + 1, fecha: fecha(-21), estadoAnimo: 'Ansioso', sintomas: 'Insomnio de conciliación, preocupación constante.', notas: 'Se inicia tratamiento y pautas de higiene del sueño.', fechaCreacion: fechaHora(-21), estado: 'ACTIVO', motivo: null, hashIntegridad: 'demo', nombreMedico: 'Dra. Laura Demo' },
    { id: pacienteId * 10 + 2, fecha: fecha(-7), estadoAnimo: 'Estable', sintomas: 'Mejora del descanso.', notas: 'Buena adherencia. Control en 15 días.', fechaCreacion: fechaHora(-7), estado: 'ACTIVO', motivo: null, hashIntegridad: 'demo', nombreMedico: 'Dra. Laura Demo' },
  ]
}

export function crearInformes(pacienteId: number) {
  return [
    { id: pacienteId * 10 + 5, fecha: fecha(-14), tipoInforme: 'EVOLUCION', planTrabajo: 'Psicoeducación y seguimiento quincenal.', contenido: 'Paciente ficticio para la demo. Evolución favorable.', nombreArchivo: null, fechaCreacion: fechaHora(-14), estado: 'ACTIVO', informeOriginalId: null, motivo: null, hashIntegridad: 'demo', nombreMedico: 'Dra. Laura Demo' },
  ]
}

export const MEDICAMENTOS = [
  { regNo: 'DEMO-001', nombreProducto: 'Sertralina Demo 50 mg', nombreDroga: 'Sertralina', presentacion: 'Comprimidos x 30', laboratorio: 'Laboratorio Demo' },
  { regNo: 'DEMO-002', nombreProducto: 'Escitalopram Demo 10 mg', nombreDroga: 'Escitalopram', presentacion: 'Comprimidos x 28', laboratorio: 'Laboratorio Demo' },
  { regNo: 'DEMO-003', nombreProducto: 'Clonazepam Demo 0,5 mg', nombreDroga: 'Clonazepam', presentacion: 'Comprimidos x 30', laboratorio: 'Laboratorio Demo' },
  { regNo: 'DEMO-004', nombreProducto: 'Quetiapina Demo 25 mg', nombreDroga: 'Quetiapina', presentacion: 'Comprimidos x 30', laboratorio: 'Laboratorio Demo' },
  { regNo: 'DEMO-005', nombreProducto: 'Metilfenidato Demo 10 mg', nombreDroga: 'Metilfenidato', presentacion: 'Comprimidos x 30', laboratorio: 'Laboratorio Demo' },
]

export const FINANCIADORES = [
  { idfinanciador: 1, nombreComercial: 'OSDE' },
  { idfinanciador: 2, nombreComercial: 'Swiss Medical' },
  { idfinanciador: 3, nombreComercial: 'Galeno' },
  { idfinanciador: 4, nombreComercial: 'Medifé' },
]

// ── Escenario "cuenta nueva": lo que ve un psiquiatra apenas paga el plan ──────────────────────────────
// Solo están los datos que se cargan al registrarse (nombre, apellido, email, profesión). El resto lo
// completa desde Configuración, Agenda y Honorarios; la matrícula queda pendiente de verificación.

export function crearPerfilNuevo() {
  return {
    id: ID_MEDICO_DEMO,
    name: 'Laura Demo',
    nombre: 'Laura',
    apellido: 'Demo',
    email: EMAIL_MEDICO_DEMO,
    emailContacto: null,
    telefono: null,
    initials: 'LD',
    degree: 'Médico/a Psiquiatra',
    specialty: 'Psiquiatría',
    profession: 'psiquiatra',
    matricula: null,
    cuit: null,
    price: null,
    tags: [],
    color: null,
    fotoUrl: null,
    ofreceOnline: true,
    ofrecePresencial: false,
    tariffs: [],
    sexo: null,
    fechaNacimiento: null,
    cuil: null,
    tipoDocumento: null,
    numeroDocumento: null,
    domicilioAtencion: null,
    domicilioLat: null,
    domicilioLng: null,
    domicilioAtencionTorre: null,
    domicilioAtencionPiso: null,
    domicilioAtencionDepto: null,
    domicilioAtencionBarrio: null,
    matriculaInfo: null,
    verificado: false,
    verificadoAdmin: false,
    experiencia: '[]',
    publicaciones: '[]',
    redesSociales: { instagram: '', facebook: null, linkedin: '', sitioWeb: '' },
    descripcionPerfil: null,
    pacientesAtiende: [],
    institucionFormacion: null,
    aniosExperiencia: null,
    duracionTurnoMinutos: 50,
    intervaloEntreTurnosMinutos: 0,
    codigoRefeps: null,
    selloLinea1: null,
    selloLinea2: null,
    selloLinea3: null,
  }
}

export function crearUsuarioNuevo() {
  return { ...crearUsuario(), telefono: null, verificadoAdmin: false, licenseVerifiedAt: null }
}

export function crearMiCuentaNueva() {
  return { ...crearMiCuenta(), telefono: null, sexo: null, fechaNacimiento: null, tipoDocumento: null, numeroDocumento: null }
}

export function crearSuscripcionNueva() {
  return {
    ...crearSuscripcion(),
    billingSource: 'MERCADOPAGO',
    currentPeriodStart: fechaHora(0),
    currentPeriodEnd: fechaHora(30),
    nextBillingDate: fechaHora(30),
  }
}

export function crearEstadisticasNuevas() {
  return { sessionsToday: 0, sessionsTodayChange: '0', earningsThisWeek: 0, earningsThisWeekChange: '0%', activePatients: 0, activePatientsChange: '0', noShowsThisMonth: 0, noShowsChange: '0' }
}
