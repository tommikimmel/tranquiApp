import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import FeesServicesView from './FeesServicesView'
import { AlertProvider } from '../context/AlertContext'

function abrir(cambios: object = {}) {
  const onSave = vi.fn().mockResolvedValue(undefined)
  render(
    <AlertProvider>
      <FeesServicesView onSave={onSave} medicoInfo={{ ofreceOnline: true, ofrecePresencial: true,
        tariffs: [{ id: 'particular', label: 'Consulta', price: 50000, enabled: true, requiereAgenda: true, ...cambios }] }} />
    </AlertProvider>
  )
  return onSave
}
const abrirServicio = () => fireEvent.click(document.querySelector('.honorarios-resumen')!)
const guardar = () => fireEvent.click(screen.getAllByRole('button', { name: 'Guardar honorarios' })[0])

describe('FeesServicesView: validación', () => {
  it.each(['', '-500', '0'])('con precio "%s" muestra el error y no guarda', async (precio) => {
    const onSave = abrir()
    abrirServicio()
    fireEvent.change(screen.getByLabelText('Precio base (ARS)'), { target: { value: precio } })
    guardar()
    expect(await screen.findByText('El precio tiene que ser mayor a 0.')).toBeInTheDocument()
    expect(onSave).not.toHaveBeenCalled()
  })

  it('escribir el signo menos no se pierde en silencio', () => {
    abrir()
    abrirServicio()
    const precio = screen.getByLabelText('Precio base (ARS)')
    for (const texto of ['-', '-5', '-500']) fireEvent.change(precio, { target: { value: texto } })
    expect(precio).toHaveValue('-500')
    expect(precio).toHaveAttribute('aria-invalid', 'true')
  })

  it('un precio por modalidad negativo tampoco se guarda', async () => {
    const onSave = abrir({ precioPresencial: 60000 })
    abrirServicio()
    fireEvent.change(screen.getByLabelText('Presencial (ARS)'), { target: { value: '-60000' } })
    guardar()
    expect(await screen.findByText(/revisá los precios/i)).toBeInTheDocument()
    expect(onSave).not.toHaveBeenCalled()
  })

  it('con el nombre vacío muestra el error y no guarda', async () => {
    const onSave = abrir()
    abrirServicio()
    fireEvent.change(screen.getByLabelText('Nombre del servicio'), { target: { value: '  ' } })
    guardar()
    expect(await screen.findByText('Escribí el nombre del servicio.')).toBeInTheDocument()
    expect(onSave).not.toHaveBeenCalled()
  })

  it.each([['', '90k', /nombre/], ['Domiciliaria', '', /precio/], ['Domiciliaria', '-500', /precio/]])(
    'no agrega un servicio con nombre "%s" y precio "%s"', async (nombre, precio, error) => {
      abrir()
      fireEvent.click(screen.getByRole('button', { name: 'Agregar servicio' }))
      fireEvent.change(screen.getByLabelText('Nombre del servicio'), { target: { value: nombre } })
      fireEvent.change(screen.getByLabelText('Valor en pesos'), { target: { value: precio } })
      fireEvent.click(screen.getByRole('button', { name: 'Agregar' }))
      expect(await screen.findByRole('alert')).toHaveTextContent(error)
      expect(document.querySelectorAll('.honorarios-fila')).toHaveLength(1)
    })

  it('con datos válidos guarda, y el tipo de servicio elegido queda completo', async () => {
    const onSave = abrir()
    abrirServicio()
    fireEvent.change(screen.getByLabelText('Precio base (ARS)'), { target: { value: '90k' } })
    fireEvent.click(screen.getByRole('button', { name: /^Documento/ }))
    guardar()
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({
      tariffs: [expect.objectContaining({ price: 90000, requiereAgenda: false, esReceta: false })],
    }))
  })
})
