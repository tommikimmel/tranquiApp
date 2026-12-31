import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AvisoPolitica from './AvisoPolitica'
import AvisosEmbudo from './AvisosEmbudo'
import PrivacyPolicyPage from './PrivacyPolicyPage'
import { api } from '../api/api'

vi.mock('../constants/features', () => ({ EMBUDO_WEB: true, DEMO_ACTIVA: true }))
vi.mock('../api/api', () => ({ api: { obtenerPermisoAnalisis: vi.fn(), registrarEventoWeb: vi.fn().mockResolvedValue(null) } }))

const permiso = vi.mocked(api.obtenerPermisoAnalisis)
const abrir = (usuario: { id: number; rol: string } | null) => render(<MemoryRouter><AvisosEmbudo usuario={usuario} /></MemoryRouter>)
const paciente = { id: 9, rol: 'PACIENTE' }

describe('AvisosEmbudo', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    permiso.mockReset().mockResolvedValue({ acepta: false })
  })

  it.each([['Aceptar', 'si'], ['Rechazar', 'no']])('%s guarda la decisión y no vuelve a preguntar', (boton, valor) => {
    const { unmount } = abrir(null)
    fireEvent.click(screen.getByRole('button', { name: boton }))
    expect(localStorage.getItem('tranqui_medicion')).toBe(valor)
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    unmount()
    abrir(null)
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    expect(permiso).not.toHaveBeenCalled()
  })

  it('los dos botones se ven iguales', () => {
    abrir(null)
    expect(screen.getByRole('button', { name: 'Aceptar' }).className).toBe(screen.getByRole('button', { name: 'Rechazar' }).className)
  })

  it('ofrece el permiso de análisis solo a quien nunca decidió, y al cerrarlo sigue con la medición', async () => {
    permiso.mockResolvedValue({ acepta: null })
    const { unmount } = abrir(paciente)
    expect(await screen.findByRole('link', { name: 'Mi Cuenta' })).toHaveAttribute('href', '/mi-cuenta')
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(screen.getByRole('region', { name: 'Medición del sitio' })).toBeInTheDocument()
    unmount()
    abrir(paciente)
    expect(screen.queryByRole('region', { name: 'Permiso para estadísticas' })).not.toBeInTheDocument()
  })

  it('a un profesional le ofrece el permiso pero no lo mide; a un administrador, nada', async () => {
    permiso.mockResolvedValue({ acepta: null })
    const { unmount } = abrir({ id: 2, rol: 'PSIQUIATRA' })
    expect(await screen.findByRole('link', { name: /Configuración/ })).toHaveAttribute('href', '/panel/settings')
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    unmount()
    localStorage.clear()
    abrir({ id: 1, rol: 'ADMIN' })
    await waitFor(() => expect(screen.queryByRole('region')).not.toBeInTheDocument())
  })

  it('espera a que se cierre el aviso de la política', () => {
    render(<MemoryRouter><AvisoPolitica><AvisosEmbudo usuario={null} /></AvisoPolitica></MemoryRouter>)
    expect(screen.getAllByRole('region')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Entendido' }))
    expect(screen.getByRole('region', { name: 'Medición del sitio' })).toBeInTheDocument()
  })

  it('la política explica la medición y deja cambiar la decisión', () => {
    render(<MemoryRouter><PrivacyPolicyPage /></MemoryRouter>)
    expect(screen.getByText(/se borran a los 13 meses/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar la medición' }))
    expect(localStorage.getItem('tranqui_medicion')).toBe('si')
    fireEvent.click(screen.getByRole('button', { name: 'Dejar de medir' }))
    expect(localStorage.getItem('tranqui_medicion')).toBe('no')
  })
})
