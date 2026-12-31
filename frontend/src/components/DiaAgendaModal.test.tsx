import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import DiaAgendaModal, { type TurnoDelDia } from './DiaAgendaModal'

const turnos: TurnoDelDia[] = [
  { id: 2, patientName: 'Ana Gómez', hour: '15:00', status: 'pending', fecha: '2026-12-22', modalidad: 'ONLINE' },
  { id: 1, patientName: 'Luis Pérez', hour: '09:30', status: 'confirmed', fecha: '2026-12-22', modalidad: 'PRESENCIAL' },
]
const eventos = [{ id: 'g1', title: 'Supervisión', fecha: '2026-12-22', hour: '12:00', endHour: '13:00', allDay: false }]

function abrir(props: Partial<Parameters<typeof DiaAgendaModal>[0]> = {}) {
  const fns = { onCerrar: vi.fn(), onVerTurno: vi.fn(), onVerDia: vi.fn(), onNuevoTurno: vi.fn() }
  render(<DiaAgendaModal fecha="2026-12-22" turnos={turnos} eventos={eventos} {...fns} {...props} />)
  return fns
}

describe('DiaAgendaModal', () => {
  it('muestra el día, el resumen y los turnos ordenados por hora', () => {
    abrir()
    expect(screen.getByRole('dialog', { name: /Martes, 22 de diciembre/i })).toBeInTheDocument()
    expect(screen.getByText('2 turnos · 1 evento')).toBeInTheDocument()
    const nombres = screen.getAllByRole('button').map(b => b.textContent).filter(t => /Pérez|Gómez/.test(t ?? ''))
    expect(nombres[0]).toMatch(/09:30.*Luis Pérez/)
    expect(nombres[1]).toMatch(/15:00.*Ana Gómez/)
    expect(screen.getByText('Pendiente de pago')).toBeInTheDocument()
    expect(screen.getByText('Supervisión')).toBeInTheDocument()
  })

  it('un turno pasado marcado ausente dice "Ausente", no "Atendido"', () => {
    const pasado = { ...turnos[1], status: 'completed' }
    abrir({ turnos: [{ ...pasado, attendanceStatus: 'AUSENTE' }, { ...pasado, id: 3, patientName: 'Eva Ruiz', attendanceStatus: 'COMPLETADA' }] })
    expect(screen.getByRole('button', { name: /Luis Pérez/ })).toHaveTextContent('Presencial · Ausente')
    expect(screen.getByRole('button', { name: /Eva Ruiz/ })).toHaveTextContent('Presencial · Atendido')
  })

  it('tocar un turno lo abre', async () => {
    const user = userEvent.setup()
    const fns = abrir()
    await user.click(screen.getByRole('button', { name: /Luis Pérez/ }))
    expect(fns.onVerTurno).toHaveBeenCalledWith(turnos[1])
  })

  it('se cierra con Escape, con la X y tocando afuera', async () => {
    const user = userEvent.setup()
    const fns = abrir()
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    await user.click(document.querySelector('.dia-modal') as HTMLElement)
    expect(fns.onCerrar).toHaveBeenCalledTimes(3)
  })

  it('día vacío: lo dice y ofrece crear un turno o ver el día', async () => {
    const user = userEvent.setup()
    const fns = abrir({ turnos: [], eventos: [] })
    expect(screen.getByText('No hay nada agendado este día.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Nuevo turno' }))
    await user.click(screen.getByRole('button', { name: 'Ver el día completo' }))
    expect(fns.onNuevoTurno).toHaveBeenCalled()
    expect(fns.onVerDia).toHaveBeenCalled()
  })
})
