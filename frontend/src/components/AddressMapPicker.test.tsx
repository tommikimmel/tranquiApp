import { render, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import AddressMapPicker from './AddressMapPicker'

afterEach(() => vi.unstubAllGlobals())

it('vuelve a medir el mapa cuando cambia de tamaño, por ejemplo al abrirse la fila que lo contiene', async () => {
  let alCambiarTamano = () => {}
  const desconectar = vi.fn()
  vi.stubGlobal('ResizeObserver', class {
    constructor(avisar: () => void) { alCambiarTamano = avisar }
    observe() {}
    disconnect = desconectar
  })
  const mapa = { setView: vi.fn().mockReturnThis(), on: vi.fn(), remove: vi.fn(), invalidateSize: vi.fn() }
  const marcador = { addTo: vi.fn(), on: vi.fn(), getLatLng: () => ({ lat: -31.4, lng: -64.2 }) }
  vi.stubGlobal('L', { map: () => mapa, tileLayer: () => ({ addTo: vi.fn() }), divIcon: vi.fn(), marker: () => marcador })

  const { unmount } = render(<AddressMapPicker direccion="Av. Colón 1234" onDireccionChange={() => {}} lat={-31.4} lng={-64.2} onLocationChange={() => {}} />)
  await waitFor(() => expect(mapa.setView).toHaveBeenCalled())
  alCambiarTamano()
  expect(mapa.invalidateSize).toHaveBeenCalledTimes(1)
  unmount()
  expect(desconectar).toHaveBeenCalled()
})
