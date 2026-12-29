import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import GoogleCalendarConnectBanner from './GoogleCalendarConnectBanner'

const montar = (connected: boolean) => {
  const onConnect = vi.fn()
  const onDisconnect = vi.fn()
  const { container } = render(<GoogleCalendarConnectBanner connected={connected} onConnect={onConnect} onDisconnect={onDisconnect} />)
  return { onConnect, onDisconnect, container }
}
const tocar = (name: string) => userEvent.click(screen.getByRole('button', { name }))

it('avisa que los eventos ocultan horarios antes de vincular y "Volver" no vincula', async () => {
  const { onConnect, container } = montar(false)
  await tocar('Vincular Google Calendar')

  const dialogo = screen.getByRole('dialog', { name: 'Tus eventos de Google ocupan horarios en tu agenda' })
  expect(dialogo).toHaveTextContent('Si tenés eventos cargados en tu Google Calendar, esos horarios no se les van a mostrar a los pacientes. Un evento de todo el día oculta el día completo.')
  expect(dialogo).toHaveTextContent('Si querés que un evento no oculte horarios, marcalo como "Disponible" en Google Calendar.')
  // El banner recorta su contenido (overflow: hidden): el diálogo tiene que quedar afuera.
  expect(container.querySelector('.mp-connect-banner')).not.toContainElement(dialogo)
  expect(onConnect).not.toHaveBeenCalled()

  await tocar('Volver')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(onConnect).not.toHaveBeenCalled()
})

it('"Entendido, vincular" cierra el aviso y vincula una sola vez', async () => {
  const { onConnect } = montar(false)
  await tocar('Vincular Google Calendar')
  await tocar('Entendido, vincular')
  expect(onConnect).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

it('con el calendario ya vinculado no hay aviso y desconectar sigue igual', async () => {
  const { onConnect, onDisconnect } = montar(true)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  await tocar('Desconectar Google Calendar')
  expect(onDisconnect).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(onConnect).not.toHaveBeenCalled()
})
