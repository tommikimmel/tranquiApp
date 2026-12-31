import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it } from 'vitest'
import PrivacyPolicyPage from './PrivacyPolicyPage'

it('detalla los datos de turnos y pagos que se guardan', () => {
  const { container } = render(<MemoryRouter><PrivacyPolicyPage /></MemoryRouter>)
  expect(container).toHaveTextContent('el importe neto que recibe el profesional')
  expect(container).not.toHaveTextContent('[COMPLETAR')
  expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
})
