import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { AlertProvider } from './context/AlertContext'
import VisitorsView from './components/VisitorsView'
import { reiniciarDemo } from './demo/demoApi'

// Recorre el panel real con la API de la demo, que responde en memoria: ningún pedido sale al servidor.
vi.mock('./components/AddressMapPicker', () => ({ default: () => null }))

const lento = { timeout: 5000 }
const enElMenu = (nombre: RegExp) => within(document.querySelector('.sidebar') as HTMLElement).getByText(nombre)
const abrir = (ruta: string) => render(<AlertProvider><MemoryRouter initialEntries={[ruta]}><App /></MemoryRouter></AlertProvider>)

beforeAll(() => Promise.all([import('./components/DashboardHome'), import('./components/PatientsView'), import('./components/SettingsView'), import('./demo/demoApi')]), 30000)

describe('App en modo demo', () => {
  const replace = vi.fn()
  const fetchReal = vi.fn()

  beforeEach(() => {
    localStorage.clear()
    replace.mockReset()
    fetchReal.mockReset()
    vi.stubGlobal('location', { ...window.location, replace })
    vi.stubGlobal('fetch', fetchReal)
    Element.prototype.scrollIntoView = vi.fn()
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  })
  afterEach(() => {
    sessionStorage.clear()
    vi.unstubAllGlobals()
  })

  it('/demo entra a la demo y aparta la sesión real', async () => {
    abrir('/demo/nueva')
    expect(await screen.findByText('Abriendo la demo…', {}, lento)).toBeInTheDocument()
    expect(sessionStorage.getItem('tranqui_demo')).toBe('nueva')
    expect(replace).toHaveBeenCalledWith('/panel')
  })

  it('muestra el consultorio con datos ficticios en todas las secciones, sin pedirle nada al servidor', async () => {
    sessionStorage.setItem('tranqui_demo', '1')
    reiniciarDemo()
    abrir('/panel')
    const banda = await screen.findByRole('region', { name: 'Demo del panel' }, lento)

    // Métricas por período y calendario mensual, con el detalle de un día.
    for (const periodo of ['Diario', 'Semanal', 'Mensual']) fireEvent.click(await screen.findByRole('tab', { name: periodo }, lento))
    expect(await screen.findByRole('tab', { name: 'Mensual', selected: true })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Mensual' }))
    const dias = await screen.findAllByRole('button', { name: /\d+ turnos?/ }, lento)
    fireEvent.click(dias[0])
    const detalle = await screen.findByRole('dialog', {}, lento)
    fireEvent.click(within(detalle).getAllByRole('button', { name: /día/i }).at(-1)!)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    // Chat: lo que se escribe queda en la conversación.
    fireEvent.click(enElMenu(/Pacientes/))
    fireEvent.change(await screen.findByRole('textbox', { name: 'Mensaje' }, lento), { target: { value: 'Hola desde la demo' } })
    fireEvent.submit(screen.getByRole('textbox', { name: 'Mensaje' }).closest('form')!)
    expect((await screen.findAllByText('Hola desde la demo', {}, lento)).length).toBeGreaterThan(0)

    // Configuración: se puede pasar por todas las secciones.
    fireEvent.click(enElMenu(/Configuración/))
    const secciones = await screen.findByRole('navigation', { name: 'Secciones de configuración' }, lento)
    for (const boton of within(secciones).getAllByRole('button')) {
      fireEvent.click(boton)
      expect(boton).toHaveAttribute('aria-current', 'true')
    }

    // La banda avisa lo que no sale de Tranqui, cambia de escenario y sale.
    window.dispatchEvent(new CustomEvent('tranqui-demo-aviso', { detail: 'En la demo no se envía.' }))
    expect(await within(banda).findByText('En la demo no se envía.')).toBeInTheDocument()
    fireEvent.click(within(banda).getByRole('button', { name: /Ver cuenta recién creada/ }))
    expect(sessionStorage.getItem('tranqui_demo')).toBe('nueva')
    fireEvent.click(within(banda).getByRole('button', { name: 'Crear mi cuenta' }))
    expect(replace).toHaveBeenLastCalledWith('/login?registro&profesional')
    fireEvent.click(within(banda).getByRole('button', { name: /Salir/ }))
    expect(replace).toHaveBeenLastCalledWith('/')
    expect(sessionStorage.getItem('tranqui_demo')).toBeNull()
    expect(fetchReal).not.toHaveBeenCalled()
  }, 30000)

  it('la cuenta recién habilitada arranca en la configuración inicial', async () => {
    sessionStorage.setItem('tranqui_demo', 'nueva')
    reiniciarDemo()
    abrir('/panel')
    expect(await screen.findByRole('heading', { name: 'Empecemos por tus datos' }, lento)).toBeInTheDocument()
    expect(screen.getByText(/así queda tu cuenta apenas pagás el plan/)).toBeInTheDocument()
  })

  it('visitadores: abre la conversación y muestra el laboratorio', async () => {
    sessionStorage.setItem('tranqui_demo', '1')
    reiniciarDemo()
    render(<VisitorsView />)
    expect((await screen.findAllByText(/Visitador de ejemplo/, {}, lento)).length).toBeGreaterThan(0)
  })
})
