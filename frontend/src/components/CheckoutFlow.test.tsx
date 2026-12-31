import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CheckoutFlow from './CheckoutFlow'
import { api } from '../api/api'

const { showAlertMock } = vi.hoisted(() => ({ showAlertMock: vi.fn() }))

vi.mock('../context/AlertContext', () => ({
  useAlert: () => ({ showAlert: showAlertMock }),
}))

vi.mock('../api/api', () => ({
  api: {
    getHorariosPorDia: vi.fn(),
    getFinanciadores: vi.fn(),
    reservarTurno: vi.fn(),
    obtenerCheckout: vi.fn(),
    abandonarReservaPendiente: vi.fn(),
    getMisTurnos: vi.fn(),
    getMiCuenta: vi.fn(),
    actualizarMiCuenta: vi.fn(),
  },
  getBackendOrigin: () => 'http://localhost:8080',
}))

// Every hour of the day, so "Hoy" always keeps at least one slot regardless of what time the
// test actually runs at (StepSelect filters out past hours for today only).
const ALL_DAY_SLOTS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00:00`)

const TARIFAS = [
  { id: 'particular', label: 'Consulta', price: 20000, enabled: true },
  { id: 'osde', label: 'OSDE', price: 10500, enabled: true },
  { id: 'receta-fuera', label: 'Receta', price: 9000, enabled: true, requiereAgenda: false },
  { id: 'certificado', label: 'Certificado', price: 8000, enabled: true, requiereAgenda: false },
  { id: 'sobreturno', label: 'Sobreturno', price: 30000, enabled: true },
]

function baseProfessional(overrides: Record<string, unknown> = {}) {
  return {
    id: '1',
    name: 'Dra. Ana Pérez',
    degree: 'Médica',
    specialty: 'Psiquiatría',
    matricula: 'MP1234',
    price: 20000,
    ofreceOnline: true,
    ofrecePresencial: false,
    tariffs: TARIFAS,
    ...overrides,
  }
}

async function waitForCalendarLoaded() {
  await waitFor(() => expect(screen.queryByText('Buscando turnos disponibles...')).not.toBeInTheDocument())
}

async function selectFirstFreeDayAndSlot(user: ReturnType<typeof userEvent.setup>, container: HTMLElement) {
  await waitForCalendarLoaded()
  const freeDayBtn = await waitFor(() => {
    const btn = container.querySelector('button.cal-day.free') as HTMLButtonElement | null
    if (!btn) throw new Error('No free calendar day found yet')
    return btn
  })
  await user.click(freeDayBtn)
  const slotBtn = await waitFor(() => {
    const btn = container.querySelector('.slots .slot') as HTMLButtonElement | null
    if (!btn) throw new Error('No slot button found yet')
    return btn
  })
  await user.click(slotBtn)
}

async function fillPatientData(user: ReturnType<typeof userEvent.setup>, container: HTMLElement) {
  await user.type(screen.getByPlaceholderText('Ej: María Gómez'), 'Juan Paciente')
  await user.type(screen.getByPlaceholderText('Ej: maria.gomez@gmail.com'), 'juan@test.com')
  await user.type(screen.getByPlaceholderText('Ej: 3515998822'), '3511234567')
  const termsCheckbox = container.querySelector('#acceptedTerms') as HTMLInputElement
  await user.click(termsCheckbox)
}

function getPayButton() {
  return screen.getByRole('button', { name: /Confirmar y pagar|Procesando pago/ })
}

describe('CheckoutFlow', () => {
  let originalLocation: Location

  beforeEach(() => {
    vi.clearAllMocks()
    ;vi.mocked(api.getHorariosPorDia).mockImplementation(async (_id, desde, dias) => Object.fromEntries(
      Array.from({ length: dias }, (_, i) => [new Date(Date.parse(desde) + i * 86_400_000).toISOString().slice(0, 10), ALL_DAY_SLOTS])
    ))
    ;vi.mocked(api.getFinanciadores).mockResolvedValue({
      financiadores: [{ idfinanciador: 1, nombreComercial: 'OSDE' }, { idfinanciador: 2, nombreComercial: 'Swiss Medical' }],
    })
    // Sin cuenta legible el checkout se comporta como antes del registro simple.
    ;vi.mocked(api.getMiCuenta).mockRejectedValue(new Error('sin sesión'))
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    originalLocation = window.location
  })

  afterEach(() => {
    Object.defineProperty(window, 'location', { value: originalLocation, writable: true })
  })

  describe('StepSelect — profile details and cached-user prefill', () => {
    afterEach(() => {
      localStorage.clear()
    })

    it('prefills name/email/phone from the cached tranqui_user in localStorage', async () => {
      localStorage.setItem(
        'tranqui_user',
        JSON.stringify({ nombre: 'Cached Name', email: 'cached@test.com', telefono: '+54 3511112222' })
      )
      const professional = baseProfessional({
        tariffs: [{ id: 'informe', label: 'Informe', price: 5000, enabled: true, requiereAgenda: false }],
      })
      const user = userEvent.setup()
      render(<CheckoutFlow professional={professional} onBack={vi.fn()} onComplete={vi.fn()} />)
      await waitForCalendarLoaded()
      await user.click(screen.getByText('Informe'))

      expect(screen.getByPlaceholderText('Ej: María Gómez')).toHaveValue('Cached Name')
      expect(screen.getByPlaceholderText('Ej: maria.gomez@gmail.com')).toHaveValue('cached@test.com')
      expect(screen.getByPlaceholderText('Ej: 3515998822')).toHaveValue('3511112222')
    })

    it('renders the full profile: bio, tags, pacientesAtiende, redes sociales, experiencias and publicaciones', async () => {
      const professional = baseProfessional({
        telefono: '3511234567',
        emailContacto: 'contacto@medico.com',
        descripcionPerfil: 'Bio profesional completa.',
        tags: ['Ansiedad', 'Depresión'],
        pacientesAtiende: ['Adultos', 'Adolescentes'],
        institucionFormacion: 'UNC',
        aniosExperiencia: 12,
        redesSociales: { instagram: 'https://instagram.com/x', linkedin: 'https://linkedin.com/in/x', sitioWeb: 'https://x.com' },
        experiencia: JSON.stringify([{ id: '1', nombreLugar: 'Hospital X', desde: '2015', hasta: '2020', descripcion: 'Guardia' }]),
        publicaciones: JSON.stringify([{ id: 'p1', titulo: 'Un paper', descripcion: 'Resumen', link: 'https://x.com/paper' }]),
      })
      render(<CheckoutFlow professional={professional} onBack={vi.fn()} onComplete={vi.fn()} />)
      await waitForCalendarLoaded()

      expect(screen.getByText('Bio profesional completa.')).toBeInTheDocument()
      expect(screen.getByText('Ansiedad')).toBeInTheDocument()
      expect(screen.getByText('Adultos')).toBeInTheDocument()
      expect(screen.getByText('Hospital X')).toBeInTheDocument()
      expect(screen.getByText('Un paper')).toBeInTheDocument()
      expect(screen.getByText(/Más de 12 años/)).toBeInTheDocument()
      expect(screen.getByLabelText('Instagram')).toBeInTheDocument()
      expect(screen.getByLabelText('LinkedIn')).toBeInTheDocument()
    })

    it('sin descripción cargada no inventa una biografía ni muestra la experiencia en crudo', async () => {
      const experiencia = JSON.stringify([{ id: '1', nombreLugar: 'Hospital X', desde: '2015', hasta: '2020', descripcion: 'Guardia' }])
      const { container } = render(<CheckoutFlow professional={baseProfessional({ experiencia })} onBack={vi.fn()} onComplete={vi.fn()} />)
      await waitForCalendarLoaded()
      expect(container.querySelector('.doc-bio')).not.toBeInTheDocument()
      expect(screen.getByText('Hospital X')).toBeInTheDocument()
    })
  })

  describe('StepSelect — modalidad and obra social branching', () => {
    it('pide los 31 días de una vez y, si falla, lo dice y deja reintentar', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.mocked(api.getHorariosPorDia).mockRejectedValueOnce(new Error('Demasiados pedidos'))
      const { container } = render(<CheckoutFlow professional={baseProfessional()} onBack={vi.fn()} onComplete={vi.fn()} />)
      await waitForCalendarLoaded()
      expect(screen.getByRole('alert')).toHaveTextContent('No pudimos cargar los horarios')
      expect(container.querySelector('button.cal-day.free')).toBeNull()

      await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
      await waitFor(() => expect(container.querySelector('button.cal-day.free')).not.toBeNull())
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(api.getHorariosPorDia).toHaveBeenCalledTimes(2)
      expect(vi.mocked(api.getHorariosPorDia).mock.calls[0][2]).toBe(31)
    })

    it('does not show a modalidad picker when the médico only offers one modalidad', async () => {
      const { container } = render(
        <CheckoutFlow professional={baseProfessional()} onBack={vi.fn()} onComplete={vi.fn()} />
      )
      await waitForCalendarLoaded()
      expect(screen.queryByText('Modalidad de la consulta')).not.toBeInTheDocument()
      void container
    })

    it('shows a modalidad picker when the médico offers both online and presencial (ofreceAmbasModalidades)', async () => {
      render(
        <CheckoutFlow
          professional={baseProfessional({ ofrecePresencial: true, ofreceOnline: true, domicilioAtencion: 'Av. Colón 123' })}
          onBack={vi.fn()}
          onComplete={vi.fn()}
        />
      )
      await waitForCalendarLoaded()
      expect(screen.getByText('Modalidad de la consulta')).toBeInTheDocument()
      expect(screen.getByText('Presencial')).toBeInTheDocument()
      expect(screen.getByText('Online')).toBeInTheDocument()
    })

    it('keeps the pay button disabled and lists what is missing until every requirement is met, then enables it', async () => {
      const user = userEvent.setup()
      const { container } = render(
        <CheckoutFlow professional={baseProfessional()} onBack={vi.fn()} onComplete={vi.fn()} />
      )
      await selectFirstFreeDayAndSlot(user, container)

      expect(getPayButton()).toBeDisabled()
      expect(screen.getByText(/Para poder pagar, falta:/)).toBeInTheDocument()

      await fillPatientData(user, container)

      await waitFor(() => expect(getPayButton()).not.toBeDisabled())
    })

    it('OBRA_SOCIAL type (isObraSocialType, generic/not fixed): requires picking an obra social + afiliado', async () => {
      const user = userEvent.setup()
      const { container } = render(
        <CheckoutFlow professional={baseProfessional()} onBack={vi.fn()} onComplete={vi.fn()} />
      )
      await selectFirstFreeDayAndSlot(user, container)
      await fillPatientData(user, container)

      await user.click(screen.getByText('Obra Social OSDE'))

      // Now obra social + afiliado are required on top of the base fields already filled.
      expect(getPayButton()).toBeDisabled()
      expect(screen.getByText(/tu número de afiliado/)).toBeInTheDocument()

      await user.selectOptions(screen.getByLabelText('Obra Social *'), 'Swiss Medical')
      await user.type(screen.getByLabelText('Número de afiliado de Obra Social *'), '123456')

      await waitFor(() => expect(getPayButton()).not.toBeDisabled())
    })

    it('custom tariff requiring obra social with a fixed obraSocial (isFixedObraSocialType): skips the financiador select', async () => {
      const user = userEvent.setup()
      const professional = baseProfessional({
        tariffs: [
          { id: 'plan-fijo', label: 'Plan Fijo IOMA', price: 15000, enabled: true, requiereObraSocial: true, obraSocial: 'IOMA' },
        ],
      })
      const { container } = render(<CheckoutFlow professional={professional} onBack={vi.fn()} onComplete={vi.fn()} />)
      await selectFirstFreeDayAndSlot(user, container)
      await fillPatientData(user, container)

      await user.click(screen.getByText('Plan Fijo IOMA'))

      // Fixed obra social is shown read-only — no <select> for it — só número de afiliado is asked.
      expect(screen.getByText('IOMA')).toBeInTheDocument()
      expect(screen.queryByLabelText('Obra Social *')).not.toBeInTheDocument()
      expect(getPayButton()).toBeDisabled()

      await user.type(screen.getByLabelText('Número de afiliado de Obra Social *'), '987654')

      await waitFor(() => expect(getPayButton()).not.toBeDisabled())
    })

    it('custom tariff requiring obra social without a fixed one: loads financiadores and requires picking one', async () => {
      const user = userEvent.setup()
      const professional = baseProfessional({
        tariffs: [
          { id: 'plan-libre', label: 'Plan a elección', price: 18000, enabled: true, requiereObraSocial: true },
        ],
      })
      const { container } = render(<CheckoutFlow professional={professional} onBack={vi.fn()} onComplete={vi.fn()} />)
      await selectFirstFreeDayAndSlot(user, container)
      await fillPatientData(user, container)

      await user.click(screen.getByText('Plan a elección'))

      await waitFor(() => expect(api.getFinanciadores).toHaveBeenCalled())
      expect(getPayButton()).toBeDisabled()

      await user.selectOptions(screen.getByLabelText('Obra Social *'), '1')
      await user.type(screen.getByLabelText('Número de afiliado de Obra Social *'), '112233')

      await waitFor(() => expect(getPayButton()).not.toBeDisabled())
    })

    it('SOBRETUNO requires a valid HH:MM custom time', async () => {
      const user = userEvent.setup()
      const { container } = render(
        <CheckoutFlow professional={baseProfessional()} onBack={vi.fn()} onComplete={vi.fn()} />
      )
      await selectFirstFreeDayAndSlot(user, container)
      await fillPatientData(user, container)

      await user.click(screen.getByText('Sobre turno'))

      const timeInput = screen.getByPlaceholderText('Ej: 19:30')
      await user.clear(timeInput)
      await user.type(timeInput, '99:99')
      expect(getPayButton()).toBeDisabled()
      expect(screen.getByText(/un horario válido/)).toBeInTheDocument()

      await user.clear(timeInput)
      await user.type(timeInput, '19:30')
      await waitFor(() => expect(getPayButton()).not.toBeDisabled())
    })

    it('a document-only custom tariff (isDocumentOnly) skips the day/horario calendar entirely', async () => {
      const user = userEvent.setup()
      const professional = baseProfessional({
        tariffs: [
          { id: 'informe-medico', label: 'Informe médico', price: 12000, enabled: true, requiereAgenda: false },
        ],
      })
      render(<CheckoutFlow professional={professional} onBack={vi.fn()} onComplete={vi.fn()} />)
      await waitForCalendarLoaded()

      await user.click(screen.getByText('Informe médico'))

      expect(screen.queryByText('Elegí día y horario')).not.toBeInTheDocument()
      expect(screen.getByText(/no hace falta elegir día ni hora/)).toBeInTheDocument()

      // The patient-data section renders immediately (no day/slot ever selected).
      expect(getPayButton()).toBeDisabled()
      const { container } = { container: document.body }
      await fillPatientData(user, container)
      await waitFor(() => expect(getPayButton()).not.toBeDisabled())
    })
  })

  describe('Servicios que ofrece el profesional', () => {
    const opciones = (c: HTMLElement) => Array.from(c.querySelectorAll('.types .t-name')).map((n) => n.textContent)

    it('muestra solo los cargados y habilitados, con su precio, y arranca en el primero', async () => {
      const professional = baseProfessional({
        tariffs: [
          { id: 'particular', label: 'Consulta', price: 20000, enabled: false },
          { id: 'obra_social', label: 'Obra social', price: 7000, enabled: true, obraSocial: 'OSDE' },
          { id: 'sobreturno', label: 'Sobreturno', price: 33000, enabled: true },
          { id: 'pareja', label: 'Terapia de pareja', price: 25000, enabled: true },
          { id: 'oculto', label: 'Servicio oculto', price: 1, enabled: false },
        ],
      })
      const { container } = render(<CheckoutFlow professional={professional} onBack={vi.fn()} onComplete={vi.fn()} />)
      await waitForCalendarLoaded()
      expect(opciones(container)).toEqual(['Obra Social OSDE', 'Sobre turno', 'Terapia de pareja'])
      expect(container.querySelector('.types .type.selected')).toHaveTextContent('Obra Social OSDE')
      expect(container.querySelector('.types .type.selected')).toHaveTextContent('$7.000')
    })

    it.each([[undefined], [[{ id: 'particular', label: 'Consulta', price: 20000, enabled: false }]]])('sin ninguno, lo dice y no deja reservar', async (tariffs) => {
      const { container } = render(<CheckoutFlow professional={baseProfessional({ tariffs })} onBack={vi.fn()} onComplete={vi.fn()} />)
      await waitForCalendarLoaded()
      expect(screen.getByText(/todavía no tiene servicios disponibles para reservar/)).toBeInTheDocument()
      expect(opciones(container)).toEqual([])
      expect(container.querySelector('.cal')).toBeNull()
      expect(screen.queryByRole('button', { name: /Confirmar y pagar/ })).not.toBeInTheDocument()
    })
  })

  describe('Link de la videollamada en la confirmación', () => {
    afterEach(() => { vi.useRealTimers() })

    async function confirmarOnline() {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      vi.mocked(api.reservarTurno).mockResolvedValueOnce({ turnoId: 70, precio: 0 })
      const { container } = render(<CheckoutFlow professional={baseProfessional()} onBack={vi.fn()} onComplete={vi.fn()} />)
      await selectFirstFreeDayAndSlot(user, container)
      await fillPatientData(user, container)
      await user.click(getPayButton())
      await screen.findByText('¡Turno confirmado!')
    }

    it('sigue consultando hasta que aparece, aunque un pedido falle', async () => {
      vi.mocked(api.getMisTurnos).mockReset()
        .mockResolvedValueOnce([{ id: 70, meetLink: '' }])
        .mockRejectedValueOnce(new Error('caído'))
        .mockResolvedValue([{ id: 1, meetLink: 'https://meet/otro' }, { id: 70, meetLink: 'https://meet/mio' }])
      await confirmarOnline()
      expect(screen.getByText(/Lo estamos generando/)).toBeInTheDocument()

      await act(() => vi.advanceTimersByTimeAsync(15_000))
      expect(screen.getByRole('link', { name: 'Abrir Meet' })).toHaveAttribute('href', 'https://meet/mio')
      const pedidos = vi.mocked(api.getMisTurnos).mock.calls.length
      await act(() => vi.advanceTimersByTimeAsync(60_000))
      expect(api.getMisTurnos).toHaveBeenCalledTimes(pedidos)
    })

    it('deja de consultar al llegar al tope', async () => {
      vi.mocked(api.getMisTurnos).mockReset().mockResolvedValue([{ id: 70, meetLink: '' }])
      await confirmarOnline()
      await act(() => vi.advanceTimersByTimeAsync(10 * 60_000))
      const pedidos = vi.mocked(api.getMisTurnos).mock.calls.length
      expect(pedidos).toBeGreaterThan(5)
      await act(() => vi.advanceTimersByTimeAsync(10 * 60_000))
      expect(api.getMisTurnos).toHaveBeenCalledTimes(pedidos)
      expect(screen.getByText(/te llega por mail/)).toBeInTheDocument()
    })
  })

  describe('handlePay', () => {
    it('shows the mocked Mercado Pago gateway when checkoutUrl contains "mock-preference-id"', async () => {
      const user = userEvent.setup()
      ;vi.mocked(api.reservarTurno).mockResolvedValueOnce({
        turnoId: 55,
        checkoutUrl: 'https://api.mercadopago.com/mock-preference-id-abc123',
        precio: 20000,
        fecha: '2026-08-20',
        horaInicio: '10:00',
      })
      const { container } = render(
        <CheckoutFlow professional={baseProfessional()} onBack={vi.fn()} onComplete={vi.fn()} />
      )
      await selectFirstFreeDayAndSlot(user, container)
      await fillPatientData(user, container)
      await waitFor(() => expect(getPayButton()).not.toBeDisabled())

      await user.click(getPayButton())

      await waitFor(() => expect(api.reservarTurno).toHaveBeenCalledTimes(1))
      expect(await screen.findByText('Simulador de Pago de Turno')).toBeInTheDocument()
      expect(screen.getByText('SANDBOX / TEST')).toBeInTheDocument()
      expect(screen.getByText('#55')).toBeInTheDocument()
    })

    it('redirects the browser via window.location.href when checkoutUrl is a real Mercado Pago preference', async () => {
      const user = userEvent.setup()
      Object.defineProperty(window, 'location', {
        value: { ...originalLocation, href: '' },
        writable: true,
      })
      ;vi.mocked(api.reservarTurno).mockResolvedValueOnce({
        turnoId: 56,
        checkoutUrl: 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=real-pref-123',
      })
      const { container } = render(
        <CheckoutFlow professional={baseProfessional()} onBack={vi.fn()} onComplete={vi.fn()} />
      )
      await selectFirstFreeDayAndSlot(user, container)
      await fillPatientData(user, container)
      await waitFor(() => expect(getPayButton()).not.toBeDisabled())

      await user.click(getPayButton())

      await waitFor(() =>
        expect(window.location.href).toBe('https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=real-pref-123')
      )
      expect(screen.queryByText('Simulador de Pago de Turno')).not.toBeInTheDocument()
    })

    it('goes straight to the confirmed step when reservarTurno resolves without a checkoutUrl (e.g. free/zero-cost)', async () => {
      const user = userEvent.setup()
      ;vi.mocked(api.reservarTurno).mockResolvedValueOnce({ turnoId: 57, precio: 0 })
      const { container } = render(
        <CheckoutFlow professional={baseProfessional()} onBack={vi.fn()} onComplete={vi.fn()} />
      )
      await selectFirstFreeDayAndSlot(user, container)
      await fillPatientData(user, container)
      await waitFor(() => expect(getPayButton()).not.toBeDisabled())

      await user.click(getPayButton())

      expect(await screen.findByText('¡Turno confirmado!')).toBeInTheDocument()
    })

    it('muestra la duración que configuró el profesional en el tipo de turno, el resumen y la confirmación', async () => {
      const user = userEvent.setup()
      ;vi.mocked(api.reservarTurno).mockResolvedValueOnce({ turnoId: 58, precio: 0 })
      const { container } = render(
        <CheckoutFlow professional={baseProfessional({ duracionTurnoMinutos: 30 })} onBack={vi.fn()} onComplete={vi.fn()} />
      )
      await selectFirstFreeDayAndSlot(user, container)
      expect(screen.getByText('Consulta estándar de 30 minutos')).toBeInTheDocument()
      expect(screen.getByText('Sesión de 30 minutos')).toBeInTheDocument()
      await fillPatientData(user, container)
      await waitFor(() => expect(getPayButton()).not.toBeDisabled())
      await user.click(getPayButton())

      await screen.findByText('¡Turno confirmado!')
      expect(screen.getByText('Duración').parentElement).toHaveTextContent('30 minutos')
    })

    it('confirms a presencial booking showing the office address and next-steps copy', async () => {
      const user = userEvent.setup()
      ;vi.mocked(api.reservarTurno).mockResolvedValueOnce({ turnoId: 60, precio: 20000 })
      const professional = baseProfessional({
        ofrecePresencial: true,
        ofreceOnline: false,
        domicilioAtencion: 'Av. Colón 1234',
        domicilioLat: -31.4,
        domicilioLng: -64.18,
      })
      const { container } = render(<CheckoutFlow professional={professional} onBack={vi.fn()} onComplete={vi.fn()} />)
      await selectFirstFreeDayAndSlot(user, container)
      await fillPatientData(user, container)
      await waitFor(() => expect(getPayButton()).not.toBeDisabled())

      await user.click(getPayButton())

      expect(await screen.findByText('¡Turno confirmado!')).toBeInTheDocument()
      expect(screen.getByText('Presencial (en consultorio)')).toBeInTheDocument()
      expect(screen.getByText('Dirección del consultorio')).toBeInTheDocument()
      expect(screen.getAllByText('Av. Colón 1234').length).toBeGreaterThan(0)
      expect(screen.getByText('Cómo llegar')).toBeInTheDocument()
    })

    it('Fase 4: with checkoutPendiente it asks pagos for the link and then opens the gateway', async () => {
      const user = userEvent.setup()
      vi.mocked(api.reservarTurno).mockResolvedValueOnce({ turnoId: 61, checkoutUrl: '', checkoutPendiente: true, precio: 20000 })
      vi.mocked(api.obtenerCheckout)
        .mockResolvedValueOnce({ estado: 'PENDIENTE' })
        .mockResolvedValueOnce({ estado: 'LISTO', checkoutUrl: 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=mock-preference-id' })
      const { container } = render(
        <CheckoutFlow professional={baseProfessional()} onBack={vi.fn()} onComplete={vi.fn()} />
      )
      await selectFirstFreeDayAndSlot(user, container)
      await fillPatientData(user, container)
      await waitFor(() => expect(getPayButton()).not.toBeDisabled())

      await user.click(getPayButton())

      expect(await screen.findByText('Simulador de Pago de Turno', {}, { timeout: 4000 })).toBeInTheDocument()
      expect(api.obtenerCheckout).toHaveBeenCalledWith(61)
      expect(screen.queryByText('¡Turno confirmado!')).not.toBeInTheDocument()
    })

    it('Fase 4: shows the error pagos reports when the link could not be created', async () => {
      const user = userEvent.setup()
      vi.mocked(api.reservarTurno).mockResolvedValueOnce({ turnoId: 62, checkoutUrl: '', checkoutPendiente: true, precio: 20000 })
      vi.mocked(api.obtenerCheckout).mockResolvedValueOnce({ estado: 'ERROR', error: 'El profesional todavía no vinculó su cuenta de Mercado Pago.' })
      const { container } = render(
        <CheckoutFlow professional={baseProfessional()} onBack={vi.fn()} onComplete={vi.fn()} />
      )
      await selectFirstFreeDayAndSlot(user, container)
      await fillPatientData(user, container)
      await waitFor(() => expect(getPayButton()).not.toBeDisabled())

      await user.click(getPayButton())

      expect(await screen.findByText('El profesional todavía no vinculó su cuenta de Mercado Pago.')).toBeInTheDocument()
      expect(screen.queryByText('¡Turno confirmado!')).not.toBeInTheDocument()
    })

    it('shows the booking error message and stays on the select step when reservarTurno rejects', async () => {
      const user = userEvent.setup()
      ;vi.mocked(api.reservarTurno).mockRejectedValueOnce(new Error('El horario seleccionado ya no está disponible'))
      const { container } = render(
        <CheckoutFlow professional={baseProfessional()} onBack={vi.fn()} onComplete={vi.fn()} />
      )
      await selectFirstFreeDayAndSlot(user, container)
      await fillPatientData(user, container)
      await waitFor(() => expect(getPayButton()).not.toBeDisabled())

      await user.click(getPayButton())

      expect(await screen.findByText('El horario seleccionado ya no está disponible')).toBeInTheDocument()
      expect(screen.queryByText('¡Turno confirmado!')).not.toBeInTheDocument()
    })

    it('simulating an approved webhook in the mock gateway moves to the confirmed step', async () => {
      const user = userEvent.setup()
      ;vi.mocked(api.reservarTurno).mockResolvedValueOnce({
        turnoId: 58,
        checkoutUrl: 'https://api.mercadopago.com/mock-preference-id-xyz',
        precio: 20000,
        fecha: '2026-08-20',
        horaInicio: '10:00',
      })
      ;vi.mocked(api.getMisTurnos).mockResolvedValueOnce([{ id: 58, meetLink: 'https://meet.google.com/abc-defg-hij' }])
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('{}', { status: 200 }))

      const { container } = render(
        <CheckoutFlow professional={baseProfessional()} onBack={vi.fn()} onComplete={vi.fn()} />
      )
      await selectFirstFreeDayAndSlot(user, container)
      await fillPatientData(user, container)
      await waitFor(() => expect(getPayButton()).not.toBeDisabled())
      await user.click(getPayButton())
      await screen.findByText('Simulador de Pago de Turno')

      await user.click(screen.getByRole('button', { name: 'Simular Pago Exitoso (Aprobar)' }))

      expect(await screen.findByText('¡Turno confirmado!')).toBeInTheDocument()
      expect(showAlertMock).toHaveBeenCalledWith('Pago acreditado. Webhook simulado con éxito.', 'success')
      fetchSpy.mockRestore()
    })

    it('simulating a rejected webhook releases the pending reservation and shows an error', async () => {
      const user = userEvent.setup()
      ;vi.mocked(api.reservarTurno).mockResolvedValueOnce({
        turnoId: 59,
        tokenReserva: 'tok-59',
        checkoutUrl: 'https://api.mercadopago.com/mock-preference-id-rej',
        precio: 20000,
      })
      ;vi.mocked(api.abandonarReservaPendiente).mockResolvedValueOnce({})

      const { container } = render(
        <CheckoutFlow professional={baseProfessional()} onBack={vi.fn()} onComplete={vi.fn()} />
      )
      await selectFirstFreeDayAndSlot(user, container)
      await fillPatientData(user, container)
      await waitFor(() => expect(getPayButton()).not.toBeDisabled())
      await user.click(getPayButton())
      await screen.findByText('Simulador de Pago de Turno')

      await user.click(screen.getByRole('button', { name: 'Simular Pago Rechazado (Cancelar)' }))

      await waitFor(() => expect(api.abandonarReservaPendiente).toHaveBeenCalledWith(59, 'tok-59'))
      expect(screen.queryByText('Simulador de Pago de Turno')).not.toBeInTheDocument()
      expect(await screen.findByText('Pago rechazado por el usuario en la simulación.')).toBeInTheDocument()
    })
  })
  describe('Registro simple: datos faltantes en la primera reserva', () => {
    const CUENTA_COMPLETA = {
      id: 7, email: 'ana@cuenta.com', nombre: 'Ana', apellido: 'Gómez', telefono: '3511234567',
      sexo: 'F', fechaNacimiento: '1990-05-04', tipoDocumento: 'DNI', numeroDocumento: 38123456,
    }
    const CUENTA_NUEVA = { id: 8, email: 'ana@cuenta.com', nombre: 'Ana', apellido: null, telefono: null,
      sexo: null, fechaNacimiento: null, tipoDocumento: null, numeroDocumento: null }

    async function abrirInforme(user: ReturnType<typeof userEvent.setup>) {
      const professional = baseProfessional({
        tariffs: [{ id: 'informe', label: 'Informe', price: 5000, enabled: true, requiereAgenda: false }],
      })
      const utils = render(<CheckoutFlow professional={professional} onBack={vi.fn()} onComplete={vi.fn()} />)
      await waitForCalendarLoaded()
      await user.click(screen.getByText('Informe'))
      return utils
    }

    it('con la cuenta completa no pide nada más y fija el email de la cuenta', async () => {
      ;vi.mocked(api.getMiCuenta).mockResolvedValue(CUENTA_COMPLETA)
      ;vi.mocked(api.reservarTurno).mockResolvedValueOnce({ turnoId: 90, precio: 0 })
      const user = userEvent.setup()
      const { container } = await abrirInforme(user)

      const email = await screen.findByDisplayValue('ana@cuenta.com')
      expect(email).toHaveAttribute('readonly')
      expect(screen.queryByText('Completá tus datos para la historia clínica')).not.toBeInTheDocument()

      await user.type(screen.getByPlaceholderText('Ej: María Gómez'), 'Ana Gómez')
      expect(screen.getByPlaceholderText('Ej: 3515998822')).toHaveValue('3511234567')
      await user.click(container.querySelector('#acceptedTerms') as HTMLInputElement)
      await user.click(getPayButton())

      await waitFor(() => expect(api.reservarTurno).toHaveBeenCalledTimes(1))
      expect(api.actualizarMiCuenta).not.toHaveBeenCalled()
      expect(vi.mocked(api.reservarTurno).mock.calls[0][0].emailPaciente).toBe('ana@cuenta.com')
      expect(vi.mocked(api.reservarTurno).mock.calls[0][0].telefonoPaciente).toBe('+54 3511234567')
    })

    it.each(['+543511234567', '+54 3511234567', '3511234567'])('usa el teléfono guardado como %s', async (telefono) => {
      vi.mocked(api.getMiCuenta).mockResolvedValue({ ...CUENTA_COMPLETA, telefono })
      await abrirInforme(userEvent.setup())
      expect(await screen.findByDisplayValue('3511234567')).toBeInTheDocument()
    })

    it('si solo faltaba el teléfono, lo guarda en la cuenta para no volver a pedirlo', async () => {
      vi.mocked(api.getMiCuenta).mockResolvedValue({ ...CUENTA_COMPLETA, telefono: null })
      vi.mocked(api.actualizarMiCuenta).mockRejectedValueOnce(new Error('El teléfono no es válido.')).mockResolvedValueOnce(CUENTA_COMPLETA)
      vi.mocked(api.reservarTurno).mockResolvedValueOnce({ turnoId: 92, precio: 0 })
      const user = userEvent.setup()
      const { container } = await abrirInforme(user)
      await screen.findByDisplayValue('ana@cuenta.com')
      await user.type(screen.getByPlaceholderText('Ej: María Gómez'), 'Ana Gómez')
      await user.type(screen.getByPlaceholderText('Ej: 3515998822'), '3511234567')
      await user.click(container.querySelector('#acceptedTerms') as HTMLInputElement)

      await user.click(getPayButton())
      expect(await screen.findByRole('alert')).toHaveTextContent('El teléfono no es válido.')
      expect(api.reservarTurno).not.toHaveBeenCalled()

      await user.click(getPayButton())
      await waitFor(() => expect(api.reservarTurno).toHaveBeenCalledTimes(1))
      expect(api.actualizarMiCuenta).toHaveBeenLastCalledWith(expect.objectContaining({ telefono: '3511234567' }))
    })

    it('la primera vez pide apellido, sexo, nacimiento y documento, y los guarda antes de reservar', async () => {
      ;vi.mocked(api.getMiCuenta).mockResolvedValue(CUENTA_NUEVA)
      ;vi.mocked(api.actualizarMiCuenta).mockImplementation(async (c: Record<string, unknown>) => c)
      ;vi.mocked(api.reservarTurno).mockResolvedValueOnce({ turnoId: 91, precio: 0 })
      const user = userEvent.setup()
      const { container } = await abrirInforme(user)

      await screen.findByText('Completá tus datos para la historia clínica')
      await user.type(screen.getByPlaceholderText('Ej: María Gómez'), 'Ana')
      await user.type(screen.getByPlaceholderText('Ej: 3515998822'), '3511234567')
      await user.click(container.querySelector('#acceptedTerms') as HTMLInputElement)

      expect(getPayButton()).toBeDisabled()
      expect(screen.getByText(/tu apellido, tu sexo, tu fecha de nacimiento, tu número de documento/)).toBeInTheDocument()

      await user.type(screen.getByLabelText('Apellido *'), 'Gómez')
      await user.selectOptions(screen.getByLabelText('Sexo *'), 'F')
      await user.type(screen.getByLabelText('Fecha de nacimiento *'), '1990-05-04')
      await user.type(screen.getByLabelText('Número *'), '123')
      expect(getPayButton()).toBeDisabled()
      await user.type(screen.getByLabelText('Número *'), '45678')
      expect(getPayButton()).toBeEnabled()

      await user.click(getPayButton())
      await waitFor(() => expect(api.reservarTurno).toHaveBeenCalledTimes(1))
      expect(api.actualizarMiCuenta).toHaveBeenCalledWith(expect.objectContaining({
        id: 8, apellido: 'Gómez', sexo: 'F', fechaNacimiento: '1990-05-04',
        tipoDocumento: 'DNI', numeroDocumento: 12345678, telefono: '3511234567',
      }))
      const ordenGuardar = vi.mocked(api.actualizarMiCuenta).mock.invocationCallOrder[0]
      const ordenReservar = vi.mocked(api.reservarTurno).mock.invocationCallOrder[0]
      expect(ordenGuardar).toBeLessThan(ordenReservar)
    })

    it.each([
      ['23:30', '2027-01-01T02:30:00Z', '2026-12-31', '2027-01-01'],
      ['00:30', '2027-01-01T03:30:00Z', '2027-01-01', '2027-01-02'],
    ])('a las %s de Argentina, "hoy" es el día local en el nacimiento y en la reserva de un documento', async (_hora, ahora, hoy) => {
      vi.stubEnv('TZ', 'America/Argentina/Buenos_Aires')
      vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date(ahora) })
      try {
        ;vi.mocked(api.getMiCuenta).mockResolvedValue({ ...CUENTA_COMPLETA, fechaNacimiento: null })
        ;vi.mocked(api.actualizarMiCuenta).mockImplementation(async (c: Record<string, unknown>) => c)
        ;vi.mocked(api.reservarTurno).mockResolvedValueOnce({ turnoId: 91, precio: 0 })
        const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
        const { container } = await abrirInforme(user)
        const nacimiento = await screen.findByLabelText('Fecha de nacimiento *')
        expect(nacimiento).toHaveAttribute('max', hoy)
        await user.type(nacimiento, '1990-05-04')
        await user.type(screen.getByPlaceholderText('Ej: María Gómez'), 'Ana Gómez')
        await user.click(container.querySelector('#acceptedTerms') as HTMLInputElement)
        await user.click(getPayButton())
        await waitFor(() => expect(api.reservarTurno).toHaveBeenCalledWith(expect.objectContaining({ fecha: hoy })))
      } finally {
        vi.useRealTimers()
        vi.unstubAllEnvs()
      }
    })

    it('si no se pueden guardar los datos, no reserva y muestra el error', async () => {
      ;vi.mocked(api.getMiCuenta).mockResolvedValue({ ...CUENTA_COMPLETA, numeroDocumento: null })
      ;vi.mocked(api.actualizarMiCuenta).mockRejectedValueOnce(new Error('Ese documento ya está registrado.'))
      const user = userEvent.setup()
      const { container } = await abrirInforme(user)

      await user.type(await screen.findByLabelText('Número *'), '38123456')
      await user.type(screen.getByPlaceholderText('Ej: María Gómez'), 'Ana Gómez')
      await user.type(screen.getByPlaceholderText('Ej: 3515998822'), '3511234567')
      await user.click(container.querySelector('#acceptedTerms') as HTMLInputElement)
      await user.click(getPayButton())

      expect(await screen.findByRole('alert')).toHaveTextContent('Ese documento ya está registrado.')
      expect(api.reservarTurno).not.toHaveBeenCalled()
    })
  })
})
