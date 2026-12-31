import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AgendaView from './AgendaView'
import { AlertProvider } from '../context/AlertContext'

// AgendaView doesn't call `api` directly, but mock it anyway (as instructed) in case any
// sibling module pulled in transitively ever starts doing network calls at import time.
vi.mock('../api/api', () => ({
  api: {},
}))

function renderAgenda(props?: Partial<React.ComponentProps<typeof AgendaView>>) {
  const onSave = vi.fn().mockResolvedValue(undefined)
  const onSaveConfig = vi.fn().mockResolvedValue(undefined)
  const utils = render(
    <AlertProvider>
      <AgendaView
        medicoInfo={{ duracionTurnoMinutos: 60, intervaloEntreTurnosMinutos: 0, ofrecePresencial: true, ofreceOnline: false }}
        initialAvailabilityPresencial={[]}
        initialAvailabilityOnline={[]}
        onSave={onSave}
        onSaveConfig={onSaveConfig}
        {...props}
      />
    </AlertProvider>
  )
  return { ...utils, onSave, onSaveConfig }
}

// With duracionTurno=60 and intervaloTurno=0, candidate starts are every full hour from
// 05:00 to 22:00 inclusive (22:00 + 60min = 23:00, the grid's end) — see AgendaModalidadGrid's
// computeCandidateStarts. This makes the expected DTOs easy to reason about by hand.
function slotButton(day: string, time: string) {
  return screen.getByRole('button', { name: new RegExp(`horario ${time} de ${day}`) })
}

describe('AgendaView / AgendaModalidadGrid — bookable slot grid', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  it('por defecto va de 5 a 22 h', () => {
    renderAgenda()
    expect(slotButton('Lunes', '05:00')).toBeInTheDocument()
    expect(slotButton('Lunes', '22:00')).toBeInTheDocument()
    expect(screen.getAllByText('22:00', { selector: '.agenda-view-agenda-hour-label' })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: /horario 23:00/ })).not.toBeInTheDocument()
  })

  it('se elige qué horas ver, se recuerda, y los horarios que quedan afuera se avisan y no se pierden al guardar', async () => {
    const user = userEvent.setup()
    const initialAvailabilityPresencial = [{ diaSemana: 1, horaInicio: '07:00', horaFin: '09:00' }]
    const { onSave, unmount } = renderAgenda({ initialAvailabilityPresencial })

    await user.selectOptions(screen.getByLabelText('Ver desde'), '08:00')
    await user.selectOptions(screen.getByLabelText('Ver hasta'), '18:00')
    expect(screen.queryByRole('button', { name: /horario 07:00/ })).not.toBeInTheDocument()
    expect(slotButton('Lunes', '18:00')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /horario 19:00/ })).not.toBeInTheDocument()
    expect(screen.getByText(/Hay 1 horario disponible que no estás viendo/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Guardar cambios/ }))
    expect(onSave).toHaveBeenCalledWith('PRESENCIAL', initialAvailabilityPresencial)

    unmount()
    renderAgenda({ initialAvailabilityPresencial })
    expect(screen.getByLabelText('Ver desde')).toHaveValue('8')
    await user.click(screen.getByRole('button', { name: 'Ver todo el día' }))
    expect(slotButton('Lunes', '05:00')).toBeInTheDocument()
  })

  it('con turnos de 45 minutos conserva los horarios guardados antes de ampliar la agenda', async () => {
    const user = userEvent.setup()
    // 07:00 + 45 min por turno: 07:45, 08:30, 09:15…
    const guardado = [{ diaSemana: 1, horaInicio: '08:30', horaFin: '10:00' }]
    const { onSave } = renderAgenda({
      medicoInfo: { duracionTurnoMinutos: 45, intervaloEntreTurnosMinutos: 0, ofrecePresencial: true, ofreceOnline: false },
      initialAvailabilityPresencial: guardado,
    })
    await user.click(screen.getByRole('button', { name: /Guardar cambios/ }))
    expect(onSave).toHaveBeenCalledWith('PRESENCIAL', guardado)
  })

  it('renders every hourly candidate slot, all initially empty (not pressed)', () => {
    renderAgenda()
    const btn = slotButton('Lunes', '09:00')
    expect(btn).toHaveAttribute('aria-pressed', 'false')
    expect(btn.className).toMatch(/agenda-view-agenda-slot--empty/)
  })

  it('clicking an empty slot selects it, and clicking again deselects it', async () => {
    const user = userEvent.setup()
    renderAgenda()
    const btn = slotButton('Lunes', '09:00')

    await user.click(btn)
    expect(btn).toHaveAttribute('aria-pressed', 'true')

    await user.click(btn)
    expect(btn).toHaveAttribute('aria-pressed', 'false')
  })

  it('saves 3 contiguous selected slots as a single merged range', async () => {
    const user = userEvent.setup()
    const { onSave } = renderAgenda()

    await user.click(slotButton('Lunes', '09:00'))
    await user.click(slotButton('Lunes', '10:00'))
    await user.click(slotButton('Lunes', '11:00'))

    await user.click(screen.getByRole('button', { name: /Guardar cambios/ }))

    expect(onSave).toHaveBeenCalledWith('PRESENCIAL', [
      { diaSemana: 1, horaInicio: '09:00', horaFin: '12:00' },
    ])
  })

  it('saves two non-contiguous selected slots as two separate ranges', async () => {
    const user = userEvent.setup()
    const { onSave } = renderAgenda()

    await user.click(slotButton('Lunes', '09:00'))
    await user.click(slotButton('Lunes', '11:00')) // gap at 10:00

    await user.click(screen.getByRole('button', { name: /Guardar cambios/ }))

    expect(onSave).toHaveBeenCalledWith('PRESENCIAL', [
      { diaSemana: 1, horaInicio: '09:00', horaFin: '10:00' },
      { diaSemana: 1, horaInicio: '11:00', horaFin: '12:00' },
    ])
  })

  it('saves an empty range list for a day with nothing selected', async () => {
    const user = userEvent.setup()
    const { onSave } = renderAgenda()

    await user.click(screen.getByRole('button', { name: /Guardar cambios/ }))

    expect(onSave).toHaveBeenCalledWith('PRESENCIAL', [])
  })

  it('also saves the duración/intervalo config alongside the slot ranges', async () => {
    const user = userEvent.setup()
    const { onSaveConfig } = renderAgenda()

    await user.click(screen.getByRole('button', { name: /Guardar cambios/ }))

    expect(onSaveConfig).toHaveBeenCalledWith({ duracionTurnoMinutos: 60, intervaloEntreTurnosMinutos: 0 })
  })

  it('imports previously saved availability ranges into pre-selected grid slots on mount', () => {
    renderAgenda({
      initialAvailabilityPresencial: [
        { diaSemana: 1, horaInicio: '09:00', horaFin: '11:00' },
      ],
    })

    // 09:00 and 10:00 both fully fit inside [09:00, 11:00) with a 60-minute slot.
    expect(slotButton('Lunes', '09:00')).toHaveAttribute('aria-pressed', 'true')
    expect(slotButton('Lunes', '10:00')).toHaveAttribute('aria-pressed', 'true')
    // 11:00 would end at 12:00, past the saved range's end — must stay unselected.
    expect(slotButton('Lunes', '11:00')).toHaveAttribute('aria-pressed', 'false')
  })

  it('ignores a saved range for a weekend day (diaSemana outside 1-5)', () => {
    renderAgenda({
      initialAvailabilityPresencial: [
        { diaSemana: 6, horaInicio: '09:00', horaFin: '11:00' },
      ],
    })
    // Nothing should be selected anywhere since diaSemana=6 (Saturday) is dropped entirely.
    expect(slotButton('Lunes', '09:00')).toHaveAttribute('aria-pressed', 'false')
  })

  it('"Copiar horario a todos los días" duplicates the source day\'s slots onto every weekday', async () => {
    const user = userEvent.setup()
    renderAgenda()

    await user.click(slotButton('Lunes', '09:00'))
    await user.click(screen.getByRole('button', { name: /Copiar horario de Lunes a todos los días/ }))

    expect(slotButton('Martes', '09:00')).toHaveAttribute('aria-pressed', 'true')
    expect(slotButton('Miércoles', '09:00')).toHaveAttribute('aria-pressed', 'true')
    expect(slotButton('Jueves', '09:00')).toHaveAttribute('aria-pressed', 'true')
    expect(slotButton('Viernes', '09:00')).toHaveAttribute('aria-pressed', 'true')
  })

  it('re-fits existing selected ranges onto a new grid when duración changes', async () => {
    const user = userEvent.setup()
    renderAgenda()

    // Select a 1-hour block (09:00-10:00) under the initial 60-minute grid.
    await user.click(slotButton('Lunes', '09:00'))
    expect(slotButton('Lunes', '09:00')).toHaveAttribute('aria-pressed', 'true')

    // Switch duración to 30 minutes — candidates become half-hourly, and the previously
    // selected 09:00-10:00 range should be translated onto the new grid rather than wiped.
    const durSelect = screen.getByDisplayValue('60 min') as HTMLSelectElement
    await user.selectOptions(durSelect, '30')

    expect(slotButton('Lunes', '09:00')).toHaveAttribute('aria-pressed', 'true')
    expect(slotButton('Lunes', '09:30')).toHaveAttribute('aria-pressed', 'true')
    // 10:00 was the exclusive end of the old range and should not be part of the new selection.
    expect(slotButton('Lunes', '10:00')).toHaveAttribute('aria-pressed', 'false')
  })

  it('shows a success alert after a successful save', async () => {
    const user = userEvent.setup()
    renderAgenda()

    await user.click(screen.getByRole('button', { name: /Guardar cambios/ }))

    expect(await screen.findByText(/Disponibilidad guardada correctamente/)).toBeInTheDocument()
  })

  it('shows an error alert when saving fails', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn().mockRejectedValue(new Error('network down'))
    const onSaveConfig = vi.fn().mockResolvedValue(undefined)
    render(
      <AlertProvider>
        <AgendaView
          medicoInfo={{ duracionTurnoMinutos: 60, intervaloEntreTurnosMinutos: 0, ofrecePresencial: true, ofreceOnline: false }}
          initialAvailabilityPresencial={[]}
          initialAvailabilityOnline={[]}
          onSave={onSave}
          onSaveConfig={onSaveConfig}
        />
      </AlertProvider>
    )

    await user.click(screen.getByRole('button', { name: /Guardar cambios/ }))

    expect(await screen.findByText(/Error al guardar disponibilidad/)).toBeInTheDocument()
  })
})

describe('AgendaView — guardar no pierde franjas', () => {
  beforeEach(() => { localStorage.clear() })
  const franja = (diaSemana: number, horaInicio: string, horaFin: string) => ({ diaSemana, horaInicio, horaFin })
  const conDuracion = (duracionTurnoMinutos: number, intervaloEntreTurnosMinutos: number) =>
    ({ duracionTurnoMinutos, intervaloEntreTurnosMinutos, ofrecePresencial: true, ofreceOnline: false })
  const guardar = () => userEvent.click(screen.getByRole('button', { name: /Guardar cambios/ }))

  it.each([
    [45, 0, [franja(1, '09:00', '12:00'), franja(1, '14:00', '17:00'), franja(3, '09:00', '12:00')]],
    [50, 10, [franja(1, '08:20', '11:55'), franja(2, '13:05', '19:40')]],
    [60, 0, [franja(1, '09:00', '09:30')]],
    [30, 0, [franja(1, '09:00', '12:00'), franja(1, '12:00', '13:00')]],
    [45, 0, [franja(1, '09:00', '12:00'), franja(1, '11:00', '13:00')]],
    [45, 15, [franja(2, '03:10', '06:00'), franja(6, '09:00', '13:00'), franja(7, '10:00', '11:00')]],
  ])('abrir y guardar sin editar devuelve las mismas franjas (%i min, intervalo %i)', async (duracion, intervalo, guardado) => {
    const { onSave } = renderAgenda({ medicoInfo: conDuracion(duracion, intervalo), initialAvailabilityPresencial: guardado })
    await guardar()
    expect(onSave).toHaveBeenCalledWith('PRESENCIAL', guardado)
  })

  it('muestra los horarios que realmente se ofrecen y quitar uno no toca el resto', async () => {
    const { onSave } = renderAgenda({
      medicoInfo: conDuracion(45, 0), initialAvailabilityPresencial: [franja(1, '09:00', '12:00'), franja(1, '14:00', '17:00')],
    })
    for (const hora of ['09:00', '09:45', '10:30', '11:15', '14:00', '16:15']) {
      expect(slotButton('Lunes', hora)).toHaveAttribute('aria-pressed', 'true')
    }
    await userEvent.click(slotButton('Lunes', '09:00'))
    await guardar()
    expect(onSave).toHaveBeenLastCalledWith('PRESENCIAL', [franja(1, '09:45', '12:00'), franja(1, '14:00', '17:00')])

    await userEvent.click(slotButton('Lunes', '09:00'))
    await guardar()
    expect(onSave).toHaveBeenLastCalledWith('PRESENCIAL', [franja(1, '09:00', '12:00'), franja(1, '14:00', '17:00')])
  })

  it('cambiar la duración y volver no recorta las franjas', async () => {
    const guardado = [franja(1, '09:00', '12:00')]
    const { onSave } = renderAgenda({ medicoInfo: conDuracion(45, 0), initialAvailabilityPresencial: guardado })
    for (const min of ['50', '45']) {
      await userEvent.selectOptions(screen.getAllByRole('combobox')[0], min)
      await guardar()
      expect(onSave).toHaveBeenLastCalledWith('PRESENCIAL', guardado)
    }
  })

  it('una franja que no se puede ver en la grilla se avisa y solo se borra si se pide', async () => {
    const guardado = [franja(1, '09:00', '09:30'), franja(6, '10:00', '12:00')]
    const { onSave } = renderAgenda({ initialAvailabilityPresencial: guardado })
    expect(screen.getByText(/Lunes de 09:00 a 09:30/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Quitar Sábado de 10:00 a 12:00' }))
    await guardar()
    expect(onSave).toHaveBeenCalledWith('PRESENCIAL', [guardado[0]])
  })

  it('un horario agregado encima de una franja que no entraba la reemplaza sin superponerse', async () => {
    const { onSave } = renderAgenda({ initialAvailabilityPresencial: [franja(1, '09:00', '09:30')] })
    await userEvent.click(slotButton('Lunes', '09:00'))
    await guardar()
    expect(onSave).toHaveBeenCalledWith('PRESENCIAL', [franja(1, '09:00', '10:00')])
  })
})

describe('AgendaView — dual modalidad (presencial + online)', () => {
  it('lets the médico switch tabs and copy slots from the other modalidad agenda', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn().mockResolvedValue(undefined)
    const onSaveConfig = vi.fn().mockResolvedValue(undefined)
    render(
      <AlertProvider>
        <AgendaView
          medicoInfo={{ duracionTurnoMinutos: 60, intervaloEntreTurnosMinutos: 0, ofrecePresencial: true, ofreceOnline: true }}
          initialAvailabilityPresencial={[]}
          initialAvailabilityOnline={[{ diaSemana: 1, horaInicio: '09:00', horaFin: '10:00' }]}
          onSave={onSave}
          onSaveConfig={onSaveConfig}
        />
      </AlertProvider>
    )

    // Starts on Presencial tab (ofrecePresencial true takes priority).
    await user.click(screen.getByRole('button', { name: /Copiar horarios de la agenda online/ }))
    await user.click(screen.getByRole('button', { name: /Guardar cambios/ }))

    expect(onSave).toHaveBeenCalledWith('PRESENCIAL', [
      { diaSemana: 1, horaInicio: '09:00', horaFin: '10:00' },
    ])
    expect(onSave).toHaveBeenCalledWith('ONLINE', [
      { diaSemana: 1, horaInicio: '09:00', horaFin: '10:00' },
    ])
  })

  it('does nothing when copying from an other-modalidad grid that has no slots', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn().mockResolvedValue(undefined)
    const onSaveConfig = vi.fn().mockResolvedValue(undefined)
    render(
      <AlertProvider>
        <AgendaView
          medicoInfo={{ duracionTurnoMinutos: 60, intervaloEntreTurnosMinutos: 0, ofrecePresencial: true, ofreceOnline: true }}
          initialAvailabilityPresencial={[]}
          initialAvailabilityOnline={[]}
          onSave={onSave}
          onSaveConfig={onSaveConfig}
        />
      </AlertProvider>
    )

    await user.click(screen.getByRole('button', { name: /Copiar horarios de la agenda online/ }))
    await user.click(screen.getByRole('button', { name: /Guardar cambios/ }))

    expect(onSave).toHaveBeenCalledWith('PRESENCIAL', [])
  })
})

describe('AgendaView — notas y pendientes (to-do list)', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('shows an empty state when there are no notes', () => {
    renderAgenda()
    expect(screen.getByText('No tenés notas pendientes.')).toBeInTheDocument()
  })

  it('adds a new note and it appears in the list', async () => {
    const user = userEvent.setup()
    renderAgenda()

    await user.type(screen.getByPlaceholderText('Ej. Llamar a prepaga Rossi...'), 'Llamar a Juan')
    await user.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(screen.getByText('Llamar a Juan')).toBeInTheDocument()
    expect(screen.queryByText('No tenés notas pendientes.')).not.toBeInTheDocument()
  })

  it('does not add a note when the text is blank', async () => {
    const user = userEvent.setup()
    renderAgenda()

    await user.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(screen.getByText('No tenés notas pendientes.')).toBeInTheDocument()
  })

  it('toggles a note as completed and can delete it', async () => {
    const user = userEvent.setup()
    renderAgenda()

    await user.type(screen.getByPlaceholderText('Ej. Llamar a prepaga Rossi...'), 'Nota de prueba')
    await user.click(screen.getByRole('button', { name: 'Añadir' }))

    const checkbox = screen.getByRole('checkbox')
    await user.click(checkbox)
    expect(checkbox).toBeChecked()

    const deleteIcon = screen.getByTitle('Eliminar nota')
    await user.click(deleteIcon)
    expect(screen.getByText('No tenés notas pendientes.')).toBeInTheDocument()
  })

  it('paginates notes when there are more than 5', async () => {
    const user = userEvent.setup()
    renderAgenda()

    for (let i = 1; i <= 6; i++) {
      await user.type(screen.getByPlaceholderText('Ej. Llamar a prepaga Rossi...'), `Nota ${i}`)
      await user.click(screen.getByRole('button', { name: 'Añadir' }))
    }

    expect(screen.getByText('Página 1 de 2')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Siguiente/ }))
    expect(screen.getByText('Página 2 de 2')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Anterior/ }))
    expect(screen.getByText('Página 1 de 2')).toBeInTheDocument()
  })

  it('marks urgent notes first regardless of insertion order', async () => {
    const user = userEvent.setup()
    renderAgenda()

    await user.type(screen.getByPlaceholderText('Ej. Llamar a prepaga Rossi...'), 'Nota clínica normal')
    await user.click(screen.getByRole('button', { name: 'Añadir' }))

    await user.selectOptions(screen.getByDisplayValue('Nota Clínica'), 'urgent')
    await user.type(screen.getByPlaceholderText('Ej. Llamar a prepaga Rossi...'), 'Nota urgente')
    await user.click(screen.getByRole('button', { name: 'Añadir' }))

    const items = screen.getAllByText(/Nota (clínica normal|urgente)/)
    expect(items[0]).toHaveTextContent('Nota urgente')
  })
})
