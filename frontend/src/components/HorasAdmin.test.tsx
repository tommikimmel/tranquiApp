import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/api'
import HorasAdmin from './HorasAdmin'

vi.mock('../api/api', () => ({ api: { getHorasAdmin: vi.fn(), guardarHorasAdmin: vi.fn() } }))
const leer = vi.mocked(api.getHorasAdmin)
const guardar = vi.mocked(api.guardarHorasAdmin)

const abrir = async () => {
  render(<HorasAdmin />)
  const campo = screen.getByLabelText(/horas por semana/)
  await waitFor(() => expect(campo).toBeEnabled())
  return campo
}
const escribir = async (campo: HTMLElement, value: string) => {
  fireEvent.change(campo, { target: { value } })
  await act(async () => { fireEvent.blur(campo) })
}

describe('HorasAdmin', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    leer.mockResolvedValue({ horasSemana: 6.5 })
    guardar.mockResolvedValue(undefined)
  })

  it('muestra lo informado y guarda el cambio, con coma o con punto', async () => {
    const campo = await abrir()
    expect(campo).toHaveValue('6,5')
    await escribir(campo, '7,5')
    await escribir(campo, '8.5')
    expect(guardar.mock.calls).toEqual([[7.5], [8.5]])
    expect(screen.getByRole('status')).toHaveTextContent('Guardado')
  })

  it.each(['', '-1', '101', '2,25', 'cinco'])('no guarda "%s"', async valor => {
    const campo = await abrir()
    await escribir(campo, valor)
    expect(guardar).not.toHaveBeenCalled()
    expect(screen.queryAllByRole('alert')).toHaveLength(valor ? 1 : 0)
  })

  it('si falla al guardar, deja reintentar', async () => {
    guardar.mockRejectedValueOnce(new Error('sin conexión'))
    await escribir(await abrir(), '9')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Reintentar' })) })
    expect(guardar.mock.calls).toEqual([[9], [9]])
  })

  it('si no carga, lo dice y no deja escribir', async () => {
    leer.mockRejectedValue(new Error('caído'))
    render(<HorasAdmin />)
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar este dato')
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })
})
