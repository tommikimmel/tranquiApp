import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it } from 'vitest'
import TermsPage from './TermsPage'

it('define el límite de responsabilidad y no deja textos sin completar', () => {
  const { container } = render(<MemoryRouter><TermsPage /></MemoryRouter>)
  expect(container).toHaveTextContent('se limita al total que hayan abonado de suscripción')
  expect(container).not.toHaveTextContent('[COMPLETAR')
  expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
})
