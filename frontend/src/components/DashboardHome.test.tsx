import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import DashboardHome from './DashboardHome'
import TurnoDetailModal from './TurnoDetailModal'

const turno = (cambios: object = {}) => ({
  id: 5, patientName: 'Ana Gómez', hour: '10', horaInicio: '10:30', ampm: 'hs', type: 'Consulta', status: 'confirmed',
  modalidad: 'ONLINE', meetLink: 'https://meet.test/x', fecha: '2026-12-30', ocupaAgenda: true,
  patientInfo: { id: 3, dni: null, numeroDocumento: 30111222 }, ...cambios,
})
function abrir(turnos: object[] = [turno()]) {
  const onRescheduleAppointment = vi.fn()
  const nada = vi.fn()
  render(
    <DashboardHome mpConnected googleConnected onConnect={nada} onDisconnect={nada} onConnectGoogle={nada} onDisconnectGoogle={nada}
      appointments={[]} allAppointments={turnos} externalEvents={[]} availability={[]} stats={null} statsPeriod="MENSUAL"
      onStatsPeriodChange={nada} onCancelAppointment={nada} onUpdateAttendance={nada} onRescheduleAppointment={onRescheduleAppointment}
      medicoInfo={{ duracionTurnoMinutos: 45 }} />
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

it('TurnoDetailModal muestra la hora con minutos', () => {
  render(<TurnoDetailModal appt={turno()} onClose={() => {}} onCancel={() => {}} />)
  expect(screen.getByText('30/12/2026 · 10:30 hs')).toBeInTheDocument()
})
