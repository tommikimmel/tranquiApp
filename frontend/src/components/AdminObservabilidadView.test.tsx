import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import AdminObservabilidadView from './AdminObservabilidadView'
import { api } from '../api/api'
import type {
  AdminSaludResponse,
  AdminObservabilidadResponse,
  MetricasRecursos,
  MetricasTrafico,
  MetricasLatencia,
  MetricasEventos
} from '../types/observabilidad'

vi.mock('../api/api', () => ({
  api: {
    getAdminSalud: vi.fn(),
    getAdminObservabilidad: vi.fn()
  }
}))

describe('AdminObservabilidadView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  const mockSalud: AdminSaludResponse = {
    consulConectado: true,
    servicios: [
      {
        nombre: 'gateway',
        estado: 'UP',
        version: '0.0.1-SNAPSHOT',
        instancias: 1,
        detalles: [{ id: 'gateway:8080', host: 'gateway', puerto: 8080, estado: 'UP' }]
      },
      {
        nombre: 'backend',
        estado: 'UP',
        version: '0.0.1-SNAPSHOT',
        instancias: 1,
        detalles: [{ id: 'backend:8080', host: 'backend', puerto: 8080, estado: 'UP' }]
      }
    ],
    timestamp: '2026-10-14T12:00:00Z'
  }

  const mockRecursos: AdminObservabilidadResponse<MetricasRecursos> = {
    categoria: 'recursos',
    rango: '24h',
    timestamp: 1774390000,
    metricas: {
      cpuVps: [{ timestamp: 1774380000, valor: 14.5 }, { timestamp: 1774383600, valor: 18.2 }],
      ramVps: [{ timestamp: 1774380000, valor: 42.0 }, { timestamp: 1774383600, valor: 45.5 }],
      discoLibreGb: 52.4,
      discoTotalGb: 96.0,
      discoPorcentajeLibre: 54.6,
      contenedoresCpu: [],
      contenedoresRam: []
    }
  }

  const mockTrafico: AdminObservabilidadResponse<MetricasTrafico> = {
    categoria: 'trafico',
    rango: '24h',
    timestamp: 1774390000,
    metricas: {
      reqTotalPorMinuto: [{ timestamp: 1774380000, valor: 120 }, { timestamp: 1774383600, valor: 150 }],
      errores5xx: [{ timestamp: 1774380000, valor: 0 }],
      rechazos429: [{ timestamp: 1774380000, valor: 2 }],
      porServicio: []
    }
  }

  const mockLatencia: AdminObservabilidadResponse<MetricasLatencia> = {
    categoria: 'latencia',
    rango: '24h',
    timestamp: 1774390000,
    metricas: {
      p50: [{ timestamp: 1774380000, valor: 15 }],
      p95: [{ timestamp: 1774380000, valor: 85 }],
      p99: [{ timestamp: 1774380000, valor: 140 }],
      rutasMasLentas: [
        { ruta: '/api/turnos/reservar', latenciaMs: 125.4 },
        { ruta: '/api/payments/checkout', latenciaMs: 98.2 }
      ]
    }
  }

  const mockEventos: AdminObservabilidadResponse<MetricasEventos> = {
    categoria: 'eventos',
    rango: '24h',
    timestamp: 1774390000,
    metricas: {
      outboxPendientes: [{ timestamp: 1774380000, valor: 0 }],
      outboxAntiguedadSegundos: [{ timestamp: 1774380000, valor: 0 }],
      colasRabbitMQ: [
        { cola: 'notificaciones.eventos', mensajes: 0 },
        { cola: 'turnos.eventos', mensajes: 0 }
      ],
      dlqRabbitMQ: [
        { cola: 'notificaciones.dlq', mensajes: 0 }
      ]
    }
  }

  it('muestra estado de carga inicialmente', () => {
    vi.mocked(api.getAdminSalud).mockReturnValue(new Promise(() => {}))
    vi.mocked(api.getAdminObservabilidad).mockReturnValue(new Promise(() => {}))

    render(<AdminObservabilidadView />)
    expect(screen.getByText(/Cargando el estado de la plataforma/i)).toBeInTheDocument()
  })

  it('renderiza con datos completos de servicios, recursos, tráfico y latencia', async () => {
    vi.mocked(api.getAdminSalud).mockResolvedValue(mockSalud)
    vi.mocked(api.getAdminObservabilidad).mockImplementation((cat) => {
      if (cat === 'recursos') return Promise.resolve(mockRecursos as unknown as AdminObservabilidadResponse<MetricasRecursos>)
      if (cat === 'trafico') return Promise.resolve(mockTrafico as unknown as AdminObservabilidadResponse<MetricasTrafico>)
      if (cat === 'latencia') return Promise.resolve(mockLatencia as unknown as AdminObservabilidadResponse<MetricasLatencia>)
      return Promise.resolve(mockEventos as unknown as AdminObservabilidadResponse<MetricasEventos>)
    })

    render(<AdminObservabilidadView />)

    // Esperar a que desaparezca el loading
    await waitFor(() => {
      expect(screen.queryByText(/Cargando el estado de la plataforma/i)).not.toBeInTheDocument()
    })

    expect(screen.getByText('Todo funciona bien')).toBeInTheDocument()
    expect(screen.getByText('2 de 2')).toBeInTheDocument()
    expect(screen.getByText('18 %')).toBeInTheDocument()
    expect(screen.getByText(/ocupado; quedan 52 GB libres/)).toBeInTheDocument()
    expect(screen.getByText('Rápida')).toBeInTheDocument()
    expect(screen.getByText('Al día')).toBeInTheDocument()
    // Nada de jerga: ni servicios internos, ni rutas, ni colas.
    expect(document.body.textContent).not.toMatch(/Consul|RabbitMQ|Outbox|DLQ|p95|5xx|429|gateway|\/api\//i)
  })

  it('renderiza estado vacío correctamente cuando no hay métricas ni servicios', async () => {
    vi.mocked(api.getAdminSalud).mockResolvedValue({
      consulConectado: false,
      servicios: [],
      timestamp: '2026-10-14T12:00:00Z'
    })
    const mockVacio: AdminObservabilidadResponse<MetricasRecursos> = {
      categoria: 'recursos',
      rango: '24h',
      timestamp: 1774390000,
      metricas: {
        cpuVps: [],
        ramVps: [],
        discoLibreGb: null,
        discoTotalGb: null,
        discoPorcentajeLibre: null,
        contenedoresCpu: [],
        contenedoresRam: []
      }
    }
    vi.mocked(api.getAdminObservabilidad).mockResolvedValue(mockVacio as unknown as AdminObservabilidadResponse<MetricasRecursos>)

    render(<AdminObservabilidadView />)

    await waitFor(() => {
      expect(screen.queryByText(/Cargando el estado de la plataforma/i)).not.toBeInTheDocument()
    })

    // Sin mediciones no inventa valores ni dice que todo está bien.
    expect(screen.getAllByText('Todavía no hay mediciones').length).toBeGreaterThan(1)
    expect(screen.queryByText('Todo funciona bien')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Partes de la plataforma' }))
    expect(screen.getByText(/No pudimos consultar el estado/)).toBeInTheDocument()
  })

  it('muestra mensaje de error y permite reintentar cuando falla la API', async () => {
    vi.mocked(api.getAdminSalud).mockRejectedValue(new Error('Network error'))
    vi.mocked(api.getAdminObservabilidad).mockRejectedValue(new Error('Network error'))

    render(<AdminObservabilidadView />)

    await waitFor(() => {
      expect(screen.getByText(/No pudimos cargar las mediciones/i)).toBeInTheDocument()
    })

    const retryBtn = screen.getByRole('button', { name: /Reintentar/i })
    expect(retryBtn).toBeInTheDocument()

    // Simular que en el reintento responde ok
    vi.mocked(api.getAdminSalud).mockResolvedValue(mockSalud)
    vi.mocked(api.getAdminObservabilidad).mockResolvedValue(mockRecursos as unknown as AdminObservabilidadResponse<MetricasRecursos>)

    await userEvent.click(retryBtn)

    await waitFor(() => {
      expect(screen.getByText('2 de 2')).toBeInTheDocument()
    })
  })

  it('permite cambiar el rango de tiempo (1h, 24h, 7d)', async () => {
    vi.mocked(api.getAdminSalud).mockResolvedValue(mockSalud)
    vi.mocked(api.getAdminObservabilidad).mockResolvedValue(mockRecursos as unknown as AdminObservabilidadResponse<MetricasRecursos>)

    render(<AdminObservabilidadView />)

    await waitFor(() => {
      expect(screen.queryByText(/Cargando el estado de la plataforma/i)).not.toBeInTheDocument()
    })

    const btn1h = screen.getByRole('button', { name: '1 hora' })
    await userEvent.click(btn1h)

    expect(api.getAdminObservabilidad).toHaveBeenCalledWith('recursos', '1h')
    expect(api.getAdminObservabilidad).toHaveBeenCalledWith('trafico', '1h')

    const btn7d = screen.getByRole('button', { name: '7 días' })
    await userEvent.click(btn7d)

    expect(api.getAdminObservabilidad).toHaveBeenCalledWith('recursos', '7d')
    expect(api.getAdminObservabilidad).toHaveBeenCalledWith('trafico', '7d')
  })

  it('permite cambiar de pestañas para ver las diferentes secciones', async () => {
    vi.mocked(api.getAdminSalud).mockResolvedValue(mockSalud)
    vi.mocked(api.getAdminObservabilidad).mockImplementation((cat) => {
      if (cat === 'recursos') return Promise.resolve(mockRecursos as unknown as AdminObservabilidadResponse<MetricasRecursos>)
      if (cat === 'trafico') return Promise.resolve(mockTrafico as unknown as AdminObservabilidadResponse<MetricasTrafico>)
      if (cat === 'latencia') return Promise.resolve(mockLatencia as unknown as AdminObservabilidadResponse<MetricasLatencia>)
      return Promise.resolve(mockEventos as unknown as AdminObservabilidadResponse<MetricasEventos>)
    })

    render(<AdminObservabilidadView />)

    await waitFor(() => {
      expect(screen.queryByText(/Cargando el estado de la plataforma/i)).not.toBeInTheDocument()
    })

    await userEvent.click(screen.getByRole('button', { name: 'Avisos entre partes' }))
    expect(screen.getByText('Avisos en espera')).toBeInTheDocument()
    expect(screen.getAllByText('Avisos y correos')).toHaveLength(2)

    await userEvent.click(screen.getByRole('button', { name: 'Velocidad' }))
    expect(screen.getByText('Lo que más tarda')).toBeInTheDocument()
    expect(screen.getByText('Turnos y agenda')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Partes de la plataforma' }))
    expect(screen.getByText('Entrada a la plataforma')).toBeInTheDocument()
    expect(screen.getAllByText('Funciona')).toHaveLength(2)
    // Lo medido se muestra; lo que no, se dice.
    expect(screen.getByText('135 por minuto')).toBeInTheDocument()
    expect(screen.getByText('La que más tarda').parentElement).toHaveTextContent('Turnos y agenda')
    expect(screen.getAllByText('Sin datos').length).toBeGreaterThan(0)
  })

  it('avisa en palabras simples todo lo que hay que revisar', async () => {
    const punto = (valor: number) => [{ timestamp: 1774380000, valor }]
    vi.mocked(api.getAdminSalud).mockResolvedValue({
      ...mockSalud,
      servicios: [mockSalud.servicios[0], { ...mockSalud.servicios[1], nombre: 'pagos', estado: 'DOWN' }, { ...mockSalud.servicios[1], nombre: 'chat' }, { ...mockSalud.servicios[1], nombre: 'chat-management', estado: 'DEGRADADO' }, { ...mockSalud.servicios[1], estado: 'NO_REGISTRADO' }, { ...mockSalud.servicios[1], nombre: 'calendario', estado: 'DESCONOCIDO' }]
    })
    vi.mocked(api.getAdminObservabilidad).mockImplementation((cat) => {
      const metricas = cat === 'recursos' ? { ...mockRecursos.metricas, cpuVps: punto(97), ramVps: punto(91), discoPorcentajeLibre: 5 }
        : cat === 'trafico' ? { ...mockTrafico.metricas, errores5xx: punto(0.03) }
          : cat === 'latencia' ? { ...mockLatencia.metricas, p95: punto(2300), rutasMasLentas: [{ ruta: 'pagos', latenciaMs: 200 }, { ruta: 'suscripciones', latenciaMs: 700 }] }
            : { ...mockEventos.metricas, outboxPendientes: punto(4), outboxAntiguedadSegundos: punto(300), dlqRabbitMQ: [{ cola: 'pagos.dlq', mensajes: 2 }] }
      return Promise.resolve({ categoria: cat, rango: '24h', timestamp: 1774390000, metricas } as never)
    })

    render(<AdminObservabilidadView />)

    expect(await screen.findByText('Hay cosas para revisar')).toBeInTheDocument()
    expect(screen.getByText('No funciona bien: Pagos, Mensajes, Sistema central.')).toBeInTheDocument()
    expect(screen.getByText('1 de 4')).toBeInTheDocument()
    expect(screen.getByText(/procesador del servidor está casi al límite/)).toBeInTheDocument()
    expect(screen.getByText(/memoria del servidor está casi llena/)).toBeInTheDocument()
    expect(screen.getByText(/poco espacio en el disco/)).toBeInTheDocument()
    expect(screen.getByText(/más lento de lo normal/)).toBeInTheDocument()
    expect(screen.getByText('la app responde en 2,3 s')).toBeInTheDocument()
    expect(screen.getByText('menos de 0,1 por minuto en el período')).toBeInTheDocument()
    expect(screen.getByText('2 sin entregar')).toBeInTheDocument()
    expect(screen.getByText('Hay avisos internos demorados.')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Partes de la plataforma' }))
    expect(screen.getAllByText('No funciona')).toHaveLength(2)
    expect(screen.getByText('Con problemas')).toBeInTheDocument()
    expect(screen.getByText('Nombre técnico: chat, chat-management')).toBeInTheDocument()
    // Primero lo que anda mal, con sus avisos sin entregar.
    const filas = [...document.querySelectorAll('.obs-partes__fila')].map(f => f.textContent)
    expect(filas[0]).toMatch(/^Pagos No funciona.*Responde en0,7 s.*2 sin entregar/)
    expect(filas[1]).toMatch(/^Sistema central No funciona/)
    expect(filas[2]).toMatch(/^Mensajes Con problemas/)
    expect(filas.at(-1)).toMatch(/^Google Calendar Sin datos/)
  })
  it('muestra las series por contenedor y por servicio, el valor al pasar el mouse y actualiza a pedido', async () => {
    const serie = [{ nombre: 'tranqui-gateway', puntos: [{ timestamp: 1774380000, valor: 12 }, { timestamp: 1774383600, valor: 20 }] }]
    vi.mocked(api.getAdminSalud).mockResolvedValue(mockSalud)
    vi.mocked(api.getAdminObservabilidad).mockImplementation((cat) => {
      if (cat === 'recursos') return Promise.resolve({ ...mockRecursos, metricas: { ...mockRecursos.metricas, contenedoresCpu: serie, contenedoresRam: serie } } as unknown as AdminObservabilidadResponse<MetricasRecursos>)
      if (cat === 'trafico') return Promise.resolve({ ...mockTrafico, metricas: { ...mockTrafico.metricas, porServicio: serie } } as unknown as AdminObservabilidadResponse<MetricasTrafico>)
      if (cat === 'latencia') return Promise.resolve(mockLatencia as unknown as AdminObservabilidadResponse<MetricasLatencia>)
      return Promise.resolve(mockEventos as unknown as AdminObservabilidadResponse<MetricasEventos>)
    })

    const { container } = render(<AdminObservabilidadView />)
    await waitFor(() => {
      expect(screen.queryByText(/Cargando el estado de la plataforma/i)).not.toBeInTheDocument()
    })

    await userEvent.click(screen.getByRole('button', { name: 'Uso y fallas' }))
    expect(screen.getByText('Lo más usado')).toBeInTheDocument()
    expect(screen.getByText('16 por minuto')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Servidor' }))
    expect(screen.getByText('20 MB')).toBeInTheDocument()
    expect(screen.getByText('Entrada a la plataforma')).toBeInTheDocument()

    const punto = container.querySelector('circle')!
    await userEvent.hover(punto)
    await userEvent.unhover(punto)

    const llamadas = vi.mocked(api.getAdminSalud).mock.calls.length
    await userEvent.click(screen.getByRole('button', { name: /Actualizar/ }))
    await waitFor(() => expect(vi.mocked(api.getAdminSalud).mock.calls.length).toBe(llamadas + 1))
  })
  it('junta procesador y memoria de cada parte, separa los servicios de apoyo y ordena por memoria', async () => {
    const serie = (nombre: string, valor: number) => ({ nombre, puntos: [{ timestamp: 1774380000, valor }] })
    const recursos = {
      ...mockRecursos,
      metricas: {
        ...mockRecursos.metricas,
        contenedoresCpu: [serie('tranqui-pagos', 40), serie('tranqui-turnos', 2.5), serie('tranqui-chat', 1), serie('tranqui-cadvisor', 8), serie('otro-contenedor', 3)],
        contenedoresRam: [serie('tranqui-pagos', 200), serie('tranqui-turnos', 400), serie('tranqui-frontend', 10), serie('tranqui-db', 300), serie('tranqui-db-servicios', 350), serie('tranqui-cadvisor', 100), serie('otro-contenedor', 800)]
      }
    }
    vi.mocked(api.getAdminSalud).mockResolvedValue(mockSalud)
    vi.mocked(api.getAdminObservabilidad).mockImplementation((cat) => Promise.resolve((cat === 'recursos' ? recursos
      : cat === 'trafico' ? mockTrafico : cat === 'latencia' ? mockLatencia : mockEventos) as never))

    render(<AdminObservabilidadView />)
    await userEvent.click(await screen.findByRole('button', { name: 'Servidor' }))

    const filas = (name: string) => within(screen.getByRole('table', { name })).getAllByRole('row').slice(1)
    const textos = (name: string) => filas(name).map(fila => [...fila.children].map(celda => celda.textContent))
    expect(textos('Partes de la app')).toEqual([
      ['Turnos y agenda', '2,5 %', '400 MB'],
      ['Pagos', '40 %', '200 MB'],
      ['Página web', 'Sin datos', '10 MB'],
      ['Mensajes', '1 %', 'Sin datos'],
    ])
    expect(textos('Servicios de apoyo')).toEqual([
      ['otro-contenedor', '3 %', '800 MB'],
      ['Base de datos de los servicios', 'Sin datos', '350 MB'],
      ['Base de datos central', 'Sin datos', '300 MB'],
      ['Medidor de cada parte', '8 %', '100 MB'],
    ])
    // Mismo tope en las dos tarjetas: los 400 MB ocupan la mitad porque el máximo, 800 MB, está en la otra.
    expect(filas('Partes de la app')[0].querySelectorAll<HTMLElement>('.obs-barra__uso')[1].style.width).toBe('50%')
  })
  it('se actualiza sola cada 30 segundos', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      vi.mocked(api.getAdminSalud).mockResolvedValue(mockSalud)
      vi.mocked(api.getAdminObservabilidad).mockResolvedValue(mockRecursos as unknown as AdminObservabilidadResponse<MetricasRecursos>)
      render(<AdminObservabilidadView />)
      await waitFor(() => expect(api.getAdminSalud).toHaveBeenCalledTimes(1))

      await vi.advanceTimersByTimeAsync(30000)
      await waitFor(() => expect(api.getAdminSalud).toHaveBeenCalledTimes(2))
    } finally {
      vi.useRealTimers()
    }
  })
})
