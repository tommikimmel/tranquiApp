import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/api'
import { TEXTOS_ASISTENCIA } from '../constants/asistencia'
import { guardarMensajeDemo, reiniciarDemo, rutasDesconocidas } from './demoApi'
import { EVENTO_AVISO_DEMO, entrarDemo, estaEnDemo, salirDemo } from './modoDemo'

describe('demo del panel', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    sessionStorage.setItem('tranqui_demo', '1')
    reiniciarDemo()
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    sessionStorage.clear()
    localStorage.clear()
    vi.unstubAllGlobals()
  })

  it('entra como la psiquiatra demo con la suscripción activa, sin pedirle nada al servidor', async () => {
    const yo = await api.getMe()
    const sub = await api.getMySubscription()
    expect(yo).toMatchObject({ nombre: 'Laura', rol: 'PSIQUIATRA', requiereAceptarTerminos: false, mustChangePassword: false })
    expect(sub).toMatchObject({ status: 'ACTIVE' })
    expect(new Date(sub.currentPeriodEnd).getTime()).toBeGreaterThan(Date.now())
    expect(sub.activeFeatures).toContain('recetas_electronicas')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('a las 23:30 de Argentina, lo que se carga queda con la fecha y hora locales', async () => {
    vi.stubEnv('TZ', 'America/Argentina/Buenos_Aires')
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2027-01-01T02:30:00Z') })
    try {
      const pid = (await api.getPacientesAtendidos())[0].id
      const nota = await api.crearSeguimiento(pid, { estadoAnimo: 'Estable', sintomas: '', notas: 'Nota' })
      expect(nota.fecha).toBe('2026-12-31')
      expect(nota.fechaCreacion).toMatch(/^2026-12-31T23:30:/)
      expect(guardarMensajeDemo(pid, 'Hola').fechaEnvio).toMatch(/^2026-12-31T23:30:/)
    } finally {
      vi.useRealTimers()
      vi.unstubAllEnvs()
    }
  })

  it('responde todo lo que pide el panel (si una pantalla pide una ruta nueva, este test falla)', async () => {
    const pacientes = await api.getPacientesAtendidos()
    const turnos = await api.getTurnos()
    const pid = pacientes[0].id
    const tid = turnos.find((t: { ocupaAgenda: boolean }) => t.ocupaAgenda).id
    await Promise.all([
      api.getPerfil(), api.getTurnosHoy(), api.getDisponibilidad('PRESENCIAL'), api.getDisponibilidad('ONLINE'),
      api.getStats('DIARIO'), api.getStats('SEMANAL'), api.getStats('MENSUAL'), api.getNotificaciones(),
      api.getMercadoPagoStatus(), api.getGoogleCalendarStatus(), api.getTieneNoLeidos(),
      api.getEventosExternosGoogleCalendar(), api.getChatCanales(), api.getChatCanalesVisitadores(),
      api.getChatHistorial(pid), api.getSeguimientos(pid), api.getInformes(pid), api.getMisRecetas(),
      api.buscarMedicamentos('sert'), api.getFinanciadores(), api.getSubscriptionPlans(), api.getMiCuenta(),
      api.obtenerSuscripcionNovedades(), api.getMisTickets(),
    ])
    await api.actualizarPerfil({ descripcionPerfil: 'Otra bio' })
    await api.actualizarConfigAgenda({ duracionTurnoMinutos: 40, intervaloEntreTurnosMinutos: 5 })
    await api.actualizarDisponibilidad('ONLINE', [{ diaSemana: 1, horaInicio: '10:00', horaFin: '12:00' }])
    await api.actualizarPaciente(pid, { telefono: '3510000000' })
    await api.crearSeguimiento(pid, { estadoAnimo: 'Estable', sintomas: '', notas: 'Nota' })
    await api.crearInforme(pid, { tipoInforme: 'EVOLUCION', contenido: 'x' })
    await api.actualizarAsistencia(tid, 'LLEGO')
    expect(await api.reprogramarTurno(tid, '2030-01-02', '10:00')).toMatchObject({ attendanceStatus: 'ESPERANDO' })
    await api.cancelarTurno(tid)
    await api.marcarNotificacionesLeidas()
    await api.actualizarSuscripcionNovedades(false)
    await api.actualizarMiCuenta({ telefono: '3511111111' })

    expect([...rutasDesconocidas]).toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('trae agenda de ayer, de hoy y de los próximos días, y pacientes ficticios', async () => {
    const turnos: Array<{ fecha: string; attendanceStatus: string }> = await api.getTurnos()
    expect(turnos.map(t => t.attendanceStatus).filter(a => !(a in TEXTOS_ASISTENCIA))).toEqual([])
    const d = new Date()
    const hoy = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    expect(turnos.some(t => t.fecha < hoy)).toBe(true)
    expect(turnos.some(t => t.fecha > hoy)).toBe(true)
    const pacientes: Array<{ email: string }> = await api.getPacientesAtendidos()
    expect(pacientes.length).toBeGreaterThanOrEqual(10)
    expect(pacientes.every(p => p.email.endsWith('@ejemplo.demo'))).toBe(true)
  })

  it.each([
    ['enviar una receta', () => api.enviarReceta({ pacienteId: 1, medications: [], diagnosis: '', notes: '' }), /no se envía la receta/],
    ['vincular Mercado Pago', () => api.simularConexionMercadoPago(), /Mercado Pago/],
    ['pedir el link de Mercado Pago', () => api.getMercadoPagoConnectUrl(), /Mercado Pago/],
    ['vincular Google Calendar', () => api.getGoogleCalendarConnectUrl(), /Google Calendar/],
    ['pagar el plan', () => api.iniciarCheckoutSuscripcion(2), /no se cobra/],
    ['cancelar el plan', () => api.cancelMySubscription(), /plan/],
    ['cambiar la contraseña', () => api.cambiarPassword({ newPassword: 'Nueva1234' }), /contraseña/],
    ['eliminar la cuenta', () => api.eliminarCuenta(), /eliminar la cuenta/],
    ['escribirle a soporte', () => api.crearTicket({ asunto: 'a', mensaje: 'b' }), /soporte/],
    ['mandar un documento al paciente', () => api.marcarDocumentoEnviado(1, { data: 'x', nombre: 'x.pdf' }), /no se envía/],
  ])('bloquea %s con un aviso y sin salir de Tranqui', async (_nombre, accion, mensaje) => {
    const avisos: string[] = []
    const escuchar = (e: Event) => avisos.push((e as CustomEvent<string>).detail)
    window.addEventListener(EVENTO_AVISO_DEMO, escuchar)
    try {
      await expect(accion()).rejects.toThrow(mensaje)
      expect(avisos[0]).toMatch(/En la demo/)
      expect(fetchMock).not.toHaveBeenCalled()
    } finally {
      window.removeEventListener(EVENTO_AVISO_DEMO, escuchar)
    }
  })

  it('lo que se cambia dura la visita y una visita nueva arranca de cero', async () => {
    await api.actualizarPerfil({ descripcionPerfil: 'Cambiada en esta visita' })
    expect((await api.getPerfil()).descripcionPerfil).toBe('Cambiada en esta visita')
    reiniciarDemo()
    expect((await api.getPerfil()).descripcionPerfil).not.toBe('Cambiada en esta visita')
  })

  it('no aparece en el buscador público', async () => {
    expect(await api.getMedicos()).toEqual([])
  })

  it('fuera de la demo, la API va al servidor como siempre', async () => {
    sessionStorage.removeItem('tranqui_demo')
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ id: 1 }), { status: 200, headers: { 'content-type': 'application/json' } }))
    await api.getMe()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('entrar y salir de la demo', () => {
  const replace = vi.fn()

  beforeEach(() => {
    replace.mockReset()
    vi.stubGlobal('location', { ...window.location, replace })
  })

  afterEach(() => {
    sessionStorage.clear()
    localStorage.clear()
    vi.unstubAllGlobals()
  })

  it('aparta la sesión real al entrar y la devuelve al salir', () => {
    localStorage.setItem('tranqui_user', '{"nombre":"Real"}')
    entrarDemo()
    expect(estaEnDemo()).toBe(true)
    expect(localStorage.getItem('tranqui_user')).toBeNull()
    expect(replace).toHaveBeenLastCalledWith('/panel')

    localStorage.setItem('tranqui_user', '{"nombre":"Laura"}') // lo que escribe el panel en la demo
    salirDemo('/')
    expect(estaEnDemo()).toBe(false)
    expect(localStorage.getItem('tranqui_user')).toBe('{"nombre":"Real"}')
    expect(replace).toHaveBeenLastCalledWith('/')
  })

  it('sin sesión real, al salir no queda el usuario de la demo guardado', () => {
    entrarDemo()
    localStorage.setItem('tranqui_user', '{"nombre":"Laura"}')
    salirDemo('/login?registro&profesional')
    expect(localStorage.getItem('tranqui_user')).toBeNull()
    expect(replace).toHaveBeenLastCalledWith('/login?registro&profesional')
  })
})

describe('demo · escenario cuenta nueva', () => {
  it('arranca vacía: sin pacientes, turnos, mensajes ni integraciones, y con la matrícula sin verificar', async () => {
    sessionStorage.setItem('tranqui_demo', 'nueva')
    const { reiniciarDemo, responderDemo } = await import('./demoApi')
    reiniciarDemo()
    expect(await responderDemo('/pacientes/atendidos', {})).toEqual([])
    expect(await responderDemo('/medicos/turnos', {})).toEqual([])
    expect(await responderDemo('/chat/canales', {})).toEqual([])
    expect(await responderDemo('/notificaciones', {})).toEqual([])
    expect(await responderDemo('/medicos/disponibilidad?modalidad=ONLINE', {})).toEqual([])
    expect(await responderDemo('/medicos/mercadopago/status', {})).toMatchObject({ connected: false })
    expect(await responderDemo('/medicos/google-calendar/status', {})).toMatchObject({ connected: false })
    expect(await responderDemo('/medicos/horas-admin', {})).toEqual({ horasSemana: null })
    expect(await responderDemo('/medicos/horas-admin', { method: 'PUT', body: { horasSemana: 5 } as unknown as BodyInit })).toEqual({ horasSemana: 5 })
    expect(await responderDemo('/medicos/perfil', {})).toMatchObject({ verificado: false, matricula: null, tariffs: [] })
    expect(await responderDemo('/subscriptions/my-subscription', {})).toMatchObject({ status: 'ACTIVE' })
    expect(await responderDemo('/medicos/stats?periodo=MENSUAL', {})).toMatchObject({ activePatients: 0, earningsThisWeek: 0 })
    sessionStorage.removeItem('tranqui_demo')
    reiniciarDemo()
  })
})
