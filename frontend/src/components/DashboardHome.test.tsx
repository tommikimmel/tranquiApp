import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import DashboardHome from './DashboardHome'
import TurnoDetailModal from './TurnoDetailModal'
import { AlertProvider } from '../context/AlertContext'

const turno = (cambios: object = {}) => ({
  id: 5, patientName: 'Ana Gómez', hour: '10', horaInicio: '10:30', ampm: 'hs', type: 'Consulta', status: 'confirmed',
  modalidad: 'ONLINE', meetLink: 'https://meet.test/x', fecha: '2026-12-30', ocupaAgenda: true,
  patientInfo: { id: 3, dni: null, numeroDocumento: 30111222 }, ...cambios,
})
function abrir(turnos: object[] = [turno()], onUpdateAttendance: (id: number, asistencia: string) => Promise<void> = vi.fn(() => Promise.resolve())) {
  const onRescheduleAppointment = vi.fn()
  const nada = vi.fn()
  render(
    <DashboardHome mpConnected googleConnected onConnect={nada} onDisconnect={nada} onConnectGoogle={nada} onDisconnectGoogle={nada}
      appointments={[]} allAppointments={turnos} externalEvents={[]} availability={[]} stats={null} statsPeriod="MENSUAL"
      onStatsPeriodChange={nada} onCancelAppointment={nada} onUpdateAttendance={onUpdateAttendance} onRescheduleAppointment={onRescheduleAppointment}
      medicoInfo={{ duracionTurnoMinutos: 45 }} />,
    { wrapper: AlertProvider }
  )
  return { onRescheduleAppointment }
}
const abrirFicha = () => {
  fireEvent.click(screen.getByRole('button', { name: /30 de diciembre: 1 turno/ }))
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Ana Gómez/ }))
  return screen.getByRole('dialog')
}

beforeEach(() => { vi.useFakeTimers({ now: new Date(2026, 11, 30, 10, 5) }) })
afterEach(() => { vi.useRealTimers() })

describe('DashboardHome: turnos con minutos', () => {
  it('un turno de más tarde en la hora actual sigue en el Inicio y se ve con sus minutos', () => {
    abrir()
    expect(screen.getByText('Próximo Turno Programado').closest('.card')).toHaveTextContent('Horario: 10:30 hs')
    expect(screen.getByText('En 25 min')).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Próximos eventos' })).getByText('10:30')).toBeInTheDocument()
  })

  it('el turno en curso sigue a mano hasta que termina', () => {
    vi.setSystemTime(new Date(2026, 11, 30, 10, 50))
    abrir([turno(), turno({ id: 6, patientName: 'Luis Pérez', hour: '12', horaInicio: '12:00' })])
    expect(screen.getByText('Próximo Turno Programado').closest('.card')).toHaveTextContent('Ana Gómez')
    expect(screen.getByRole('list', { name: 'Próximos eventos' })).toHaveTextContent('Ana Gómez')
  })

  it('reprogramar cambiando solo la fecha manda la hora completa del turno', () => {
    const { onRescheduleAppointment } = abrir()
    const ficha = abrirFicha()
    fireEvent.click(within(ficha).getByText('Modificar fecha/hora'))
    expect(within(ficha).getByRole('combobox')).toHaveValue('10:30')
    fireEvent.click(within(ficha).getByRole('button', { name: 'Guardar' }))
    expect(onRescheduleAppointment).toHaveBeenCalledWith(5, '2026-12-30', '10:30')
  })

  it('la ficha muestra el número de documento y no llama fecha de registro a la del turno', () => {
    abrir()
    const ficha = abrirFicha()
    expect(ficha).toHaveTextContent('30111222')
    expect(ficha).toHaveTextContent('Turno del 30/12/2026 a las 10:30 hs')
    expect(ficha).not.toHaveTextContent('Registrado el')
  })
})

describe('DashboardHome: asistencia', () => {
  // La hora se fija en Argentina, sin depender de la zona de quien corre los tests.
  const enArgentina = (hora: string) => vi.setSystemTime(new Date(`2026-12-30T${hora}:00-03:00`))
  const opcion = (name: string) => screen.getByRole('button', { name })
  const tocar = (name: string) => act(async () => { fireEvent.click(opcion(name)) })
  const marcadas = () => within(screen.getByRole('group', { name: 'Asistencia' })).getAllByRole('button')
    .filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.textContent?.trim())

  afterEach(() => { vi.unstubAllEnvs() })

  it.each(['America/Argentina/Buenos_Aires', 'Europe/Madrid'])('antes de la hora de inicio solo se puede usar "Llegó", y desde esa hora todas (navegador en %s)', (zona) => {
    vi.stubEnv('TZ', zona)
    enArgentina('10:29')
    abrir()
    abrirFicha()
    expect(opcion('Llegó')).toBeEnabled()
    expect(opcion('Ausente')).toBeDisabled()
    expect(opcion('Terminado')).toBeDisabled()
    expect(opcion('Ausente')).toHaveAccessibleDescription('"Ausente" y "Terminado" se pueden usar desde el 30/12/2026 a las 10:30 hs.')

    act(() => { vi.advanceTimersByTime(60000) })
    expect(opcion('Ausente')).toBeEnabled()
    expect(opcion('Terminado')).toBeEnabled()
    expect(screen.queryByText(/se pueden usar desde/)).not.toBeInTheDocument()
  })

  it('no aparece en la ficha de un pendiente de pago', () => {
    enArgentina('11:00')
    abrir([turno({ status: 'pending' })])
    expect(abrirFicha()).toHaveTextContent('Información del Paciente')
    expect(screen.queryByRole('group', { name: 'Asistencia' })).not.toBeInTheDocument()
  })

  it.each([['un documento', { ocupaAgenda: false }], ['un cancelado', { status: 'cancelled' }]])('%s no tiene ficha desde donde marcarla', (_caso, cambios) => {
    enArgentina('11:00')
    abrir([turno(cambios)])
    expect(screen.queryByRole('button', { name: 'Ficha de Turno' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /30 de diciembre: 1 turno/ })).not.toBeInTheDocument()
  })

  it('marca, cambia y desmarca sin cerrar la ficha', async () => {
    enArgentina('11:00')
    const guardar = vi.fn<(id: number, asistencia: string) => Promise<void>>(() => Promise.resolve())
    abrir([turno({ status: 'completed', attendanceStatus: 'ESPERANDO' })], guardar)
    abrirFicha()
    expect(marcadas()).toEqual([])
    await tocar('Llegó')
    expect(marcadas()).toEqual(['Llegó'])
    await tocar('Ausente')
    expect(marcadas()).toEqual(['Ausente'])
    await tocar('Ausente')
    expect(marcadas()).toEqual([])
    expect(guardar.mock.calls).toEqual([[5, 'LLEGO'], [5, 'AUSENTE'], [5, 'ESPERANDO']])
  })

  it('mientras guarda no se puede tocar de nuevo, y si falla vuelve a lo anterior', async () => {
    enArgentina('11:00')
    let fallar: (e: Error) => void = () => {}
    const guardar = vi.fn(() => new Promise<void>((_ok, mal) => { fallar = mal }))
    abrir([turno({ attendanceStatus: 'LLEGO' })], guardar)
    abrirFicha()
    await tocar('Ausente')
    expect(marcadas()).toEqual(['Ausente'])
    await tocar('Terminado')
    expect(guardar).toHaveBeenCalledTimes(1)
    await act(async () => { fallar(new Error('No se pudo')) })
    expect(marcadas()).toEqual(['Llegó'])
    await tocar('Terminado')
    expect(guardar).toHaveBeenCalledTimes(2)
  })

  it('Inicio y el calendario semanal usan los textos de la ficha, nunca el código', () => {
    enArgentina('10:05')
    abrir([turno({ attendanceStatus: 'ESPERANDO' }),
      turno({ id: 6, hour: '08', horaInicio: '08:00', status: 'completed', attendanceStatus: 'COMPLETADA' }),
      turno({ id: 7, hour: '09', horaInicio: '09:00', status: 'completed', attendanceStatus: 'AUSENTE' })])
    expect(screen.getByText('Próximo Turno Programado').closest('.card')).toHaveTextContent('Asistencia:Sin marcar')
    fireEvent.click(screen.getByRole('button', { name: 'Semanal' }))
    expect(screen.getByText('Terminado')).toBeInTheDocument()
    expect(screen.getByText('Ausente')).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent(/ESPERANDO|COMPLETADA|AUSENTE/)
  })
})

it('TurnoDetailModal muestra la hora con minutos', () => {
  render(<TurnoDetailModal appt={turno()} onClose={() => {}} onCancel={() => {}} />)
  expect(screen.getByText('30/12/2026 · 10:30 hs')).toBeInTheDocument()
})
