import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import MisTurnosModal from './MisTurnosModal'
import CancelTurnoConfirmModal from './CancelTurnoConfirmModal'

const turno = { id: 5, patientName: 'Lic. Uno', hour: '10', horaInicio: '10:30', fecha: '2027-01-10', type: 'Consulta', status: 'confirmed' }

it('Mis Turnos muestra la hora con minutos', () => {
  render(<MisTurnosModal appointments={[turno]} loading={false} onClose={() => {}} onCancel={() => {}} />)
  expect(screen.getByText('10/01/2027 · 10:30 hs')).toBeInTheDocument()
})

it('la confirmación de cancelar muestra la hora con minutos', () => {
  render(<CancelTurnoConfirmModal appt={turno} onClose={() => {}} onConfirm={() => {}} />)
  expect(screen.getByText('10:30 hs')).toBeInTheDocument()
})
