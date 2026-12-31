import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import AvisoPolitica from './AvisoPolitica'

const abrir = () => render(<MemoryRouter><AvisoPolitica /></MemoryRouter>)

describe('AvisoPolitica', () => {
  beforeEach(() => localStorage.clear())

  it('se muestra hasta que la persona lo cierra', () => {
    const { unmount } = abrir()
    expect(screen.getByRole('link', { name: 'Política de Privacidad' })).toHaveAttribute('href', '/privacidad')
    fireEvent.click(screen.getByRole('button', { name: 'Entendido' }))
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    unmount()
    abrir()
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
  })

  it('vuelve a mostrarse si la política cambió después', () => {
    localStorage.setItem('tranqui_aviso_politica', '2026-01-01')
    abrir()
    expect(screen.getByRole('region')).toBeInTheDocument()
  })
})
