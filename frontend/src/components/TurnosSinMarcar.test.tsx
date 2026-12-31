import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import TurnosSinMarcar from './TurnosSinMarcar'

const ahora = new Date('2026-12-30T12:00:00-03:00')
const turno = (cambios: object = {}) => ({
  id: 1, patientName: 'Ana Gómez', fecha: '2026-12-30', hour: '10:30', status: 'completed', ocupaAgenda: true,
  attendanceStatus: 'ESPERANDO', ...cambios,
})
type Marcar = (id: number, asistencia: string) => Promise<void>
const mostrar = (turnos: ReturnType<typeof turno>[], onMarcar = vi.fn<Marcar>(() => Promise.resolve())) => {
  render(<TurnosSinMarcar turnos={turnos} ahora={ahora} duracionMinutos={45} onMarcar={onMarcar} />)
  return onMarcar
}

describe('TurnosSinMarcar', () => {
  it.each([
    ['un documento', { ocupaAgenda: false }],
    ['un cancelado', { status: 'cancelled' }],
    ['un pendiente de pago', { status: 'pending' }],
    ['uno ya marcado', { attendanceStatus: 'LLEGO' }],
    ['uno que todavía no terminó', { hour: '11:16' }],
    ['uno futuro', { fecha: '2026-12-31' }],
    ['uno de hace más de 30 días', { fecha: '2026-11-29' }],
  ])('no muestra %s', (_caso, cambios) => {
    mostrar([turno(cambios)])
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
  })

  it('muestra los que terminaron, del más nuevo al más viejo, y de a cinco', () => {
    mostrar([turno({ hour: '11:15' }), ...[1, 2, 3, 4, 5].map(d => turno({ id: 10 + d, patientName: `P${d}`, fecha: `2026-12-0${d}` }))])
    expect(screen.getByRole('region', { name: 'Turnos sin marcar (6)' })).toBeInTheDocument()
    expect(screen.getAllByRole('listitem').map(li => li.querySelector('strong')?.textContent)).toEqual(['Ana Gómez', 'P5', 'P4', 'P3', 'P2'])
    fireEvent.click(screen.getByRole('button', { name: 'Ver más' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(6)
  })

  it('marca una sola vez mientras guarda y, si falla, deja volver a intentar', async () => {
    let fallar: (e: Error) => void = () => {}
    const onMarcar = mostrar([turno()], vi.fn<Marcar>(() => new Promise<void>((_ok, mal) => { fallar = mal })))
    const ausente = screen.getByRole('button', { name: 'Ausente: Ana Gómez, 30/12/2026 a las 10:30' })
    fireEvent.click(ausente)
    fireEvent.click(ausente)
    expect(onMarcar.mock.calls).toEqual([[1, 'AUSENTE']])
    await act(async () => { fallar(new Error('No se pudo')) })
    fireEvent.click(screen.getByRole('button', { name: /^Terminado/ }))
    expect(onMarcar).toHaveBeenLastCalledWith(1, 'COMPLETADA')
  })
})
