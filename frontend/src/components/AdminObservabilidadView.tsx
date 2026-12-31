import { useEffect, useState, useId } from 'react'
import { api } from '../api/api'
import { Icon } from './Icon'
import type {
  RangoObservabilidad,
  AdminSaludResponse,
  MetricasRecursos,
  MetricasTrafico,
  MetricasLatencia,
  MetricasEventos,
  PuntoMetrica,
  ServicioSalud
} from '../types/observabilidad'

type SubTab = 'resumen' | 'servicios' | 'recursos' | 'trafico' | 'latencia' | 'eventos'

// Quien mira este panel administra la plataforma, no los servidores: los nombres internos
// (servicios, rutas, contenedores y colas) se muestran como la parte de la app a la que pertenecen.
const AREAS: Array<[RegExp, string]> = [
  [/tranqui-db-servicios/, 'Base de datos de los servicios'],
  [/tranqui-db/, 'Base de datos central'],
  [/tranqui-frontend/, 'Página web'],
  [/tranqui-rabbitmq/, 'Correo interno entre partes'],
  [/tranqui-consul/, 'Directorio de partes'],
  [/tranqui-redis/, 'Datos temporales'],
  [/tranqui-victoriametrics/, 'Historial de mediciones'],
  [/tranqui-node-exporter/, 'Medidor del servidor'],
  [/tranqui-cadvisor/, 'Medidor de cada parte'],
  [/traefik/, 'Conexión segura a internet'],
  [/suscrip|subscrip/, 'Suscripciones'],
  [/pago|payment|mercadopago/, 'Pagos'],
  [/calend/, 'Google Calendar'],
  [/turno/, 'Turnos y agenda'],
  [/chat/, 'Mensajes'],
  [/notif/, 'Avisos y correos'],
  [/clinic/, 'Historia clínica'],
  [/profesional|medico/, 'Perfiles profesionales'],
  [/identidad|auth/, 'Cuentas e ingreso'],
  [/gateway/, 'Entrada a la plataforma'],
  [/backend|monolito/, 'Sistema central'],
  [/internal/, 'Comunicación interna'],
]
const nombreArea = (interno: string) => AREAS.find(([patron]) => patron.test(interno.toLowerCase()))?.[1] ?? interno

// Para qué sirve cada parte, y qué áreas atiende además de la propia.
const PARTES: Record<string, { hace: string; incluye?: string }> = {
  'Entrada a la plataforma': { hace: 'Recibe todo lo que hacen las personas en la app' },
  'Sistema central': { hace: 'Funciones que todavía no se separaron' },
  'Cuentas e ingreso': { hace: 'Registro, inicio de sesión y tickets de soporte' },
  'Perfiles profesionales': { hace: 'Buscador, perfiles e historia clínica', incluye: 'Historia clínica' },
  'Turnos y agenda': { hace: 'Reservas, horarios y cancelaciones' },
  'Pagos': { hace: 'Cobro de sesiones y suscripciones', incluye: 'Suscripciones' },
  'Mensajes': { hace: 'Chat entre profesionales y pacientes' },
  'Avisos y correos': { hace: 'Mails y notificaciones' },
  'Google Calendar': { hace: 'Sincroniza la agenda con Google' },
  'Página web': { hace: 'Lo que se ve en el navegador' },
}

type Combinar = (a: number, b: number) => number
const sumar: Combinar = (a, b) => a + b

/** Junta lo que pertenece a la misma área y ordena de mayor a menor. */
function porArea(items: Array<{ nombre: string; valor: number }>, combinar: Combinar) {
  const areas = new Map<string, number>()
  for (const { nombre, valor } of items) {
    const area = nombreArea(nombre)
    areas.set(area, areas.has(area) ? combinar(areas.get(area)!, valor) : valor)
  }
  return [...areas].map(([nombre, valor]) => ({ nombre, valor })).sort((a, b) => b.valor - a.valor)
}

// De mejor a peor: si una parte tiene varios servicios registrados, se muestra el peor estado.
const GRAVEDAD = ['UP', 'DEGRADADO', 'DOWN']

function agruparServicios(servicios: ServicioSalud[]) {
  const partes = new Map<string, { nombre: string; estado: string; internos: string[] }>()
  for (const { nombre, estado: informado } of servicios) {
    // Un servicio esperado que no se registró está caído; DESCONOCIDO es que no se pudo consultar.
    const estado = informado === 'NO_REGISTRADO' ? 'DOWN' : informado
    const parte = partes.get(nombreArea(nombre)) ?? { nombre: nombreArea(nombre), estado, internos: [] }
    if (GRAVEDAD.indexOf(estado) > GRAVEDAD.indexOf(parte.estado)) parte.estado = estado
    parte.internos.push(nombre)
    partes.set(parte.nombre, parte)
  }
  return [...partes.values()]
}

const ultimo = (puntos?: PuntoMetrica[]) => (puntos?.length ? puntos[puntos.length - 1].valor : null)
const maximo = (puntos?: PuntoMetrica[]) => (puntos?.length ? Math.max(...puntos.map(p => p.valor)) : 0)
const promedio = (puntos?: PuntoMetrica[]) => (puntos?.length ? puntos.reduce((total, p) => total + p.valor, 0) / puntos.length : 0)
const numero = (valor: number, decimales = 0) => valor.toLocaleString('es-AR', { maximumFractionDigits: decimales })
const porMinuto = (valor: number) => (valor < 0.1 ? 'menos de 0,1' : `hasta ${numero(valor, 1)}`)
const segundos = (ms: number) => (ms < 100 ? 'menos de 0,1 s' : `${numero(ms / 1000, 1)} s`)

type Tono = 'ok' | 'alerta' | 'peligro' | 'neutro'
const tonoUso = (uso: number): Tono => (uso >= 85 ? 'peligro' : uso >= 70 ? 'alerta' : 'ok')

function Tarjeta({ titulo, valor, detalle, tono = 'neutro', uso }: { titulo: string; valor: string; detalle: string; tono?: Tono; uso?: number | null }) {
  return (
    <div className="card obs-tarjeta">
      <div className="obs-tarjeta__titulo">{titulo}</div>
      <div className={`obs-tarjeta__valor obs-tarjeta__valor--${tono}`}>{valor}</div>
      {uso != null && (
        <div className="obs-barra" aria-hidden="true">
          <div className={`obs-barra__uso obs-barra__uso--${tono}`} style={{ width: `${Math.min(100, uso)}%` }} />
        </div>
      )}
      <div className="obs-tarjeta__detalle">{detalle}</div>
    </div>
  )
}

function Barras({ titulo, detalle, items, formato, vacio }: { titulo: string; detalle: string; items: Array<{ nombre: string; valor: number }>; formato: (valor: number) => string; vacio: string }) {
  const tope = Math.max(...items.map(i => i.valor), 0)
  return (
    <div className="card obs-panel">
      <div className="obs-panel__titulo">{titulo}</div>
      <div className="obs-panel__detalle">{detalle}</div>
      {items.length === 0 ? <div className="obs-panel__vacio">{vacio}</div> : (
        <ul className="obs-lista">
          {items.map(i => (
            <li key={i.nombre}>
              <div className="obs-lista__fila"><span>{i.nombre}</span><strong>{formato(i.valor)}</strong></div>
              {tope > 0 && (
                <div className="obs-barra" aria-hidden="true">
                  <div className="obs-barra__uso" style={{ width: `${(i.valor / tope) * 100}%` }} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

interface ConsumoParte { nombre: string; cpu: number | null; memoria: number | null }

function Consumo({ titulo, detalle, partes, topeCpu, topeMemoria }: { titulo: string; detalle: string; partes: ConsumoParte[]; topeCpu: number; topeMemoria: number }) {
  const medida = (valor: number | null, tope: number, texto: (v: number) => string) => (
    <td>
      {valor === null ? 'Sin datos' : <strong>{texto(valor)}</strong>}
      {valor !== null && tope > 0 && (
        <div className="obs-barra" aria-hidden="true"><div className="obs-barra__uso" style={{ width: `${(valor / tope) * 100}%` }} /></div>
      )}
    </td>
  )
  return (
    <div className="card obs-panel">
      <div className="obs-panel__titulo">{titulo}</div>
      <div className="obs-panel__detalle">{detalle}</div>
      {partes.length === 0 ? <div className="obs-panel__vacio">Todavía no hay mediciones.</div> : (
        <table className="obs-consumo" aria-label={titulo}>
          <thead><tr><th scope="col">Parte</th><th scope="col">Procesador</th><th scope="col">Memoria</th></tr></thead>
          <tbody>
            {partes.map(p => (
              <tr key={p.nombre}>
                <th scope="row">{p.nombre}</th>
                {medida(p.cpu, topeCpu, v => `${numero(v, 1)} %`)}
                {medida(p.memoria, topeMemoria, v => `${numero(v)} MB`)}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

// ── Gráfico SVG Liviano y Responsivo ───────────────────────────
interface SvgLineChartProps {
  titulo: string
  subtitulo?: string
  series: Array<{
    nombre: string
    color: string
    puntos: PuntoMetrica[]
  }>
  unidad?: string
  altura?: number
  vacio?: string
}

function SvgLineChart({ titulo, subtitulo, series, unidad = '', altura = 160, vacio = 'Todavía no hay mediciones en este período' }: SvgLineChartProps) {
  const gradientId = useId()
  // Ancho real en pantalla: con un viewBox fijo, en celular los números quedaban ilegibles.
  const [width, setWidth] = useState(600)
  const [hoveredPoint, setHoveredPoint] = useState<{ x: number; y: number; val: number; ts: number; nombre: string } | null>(null)

  // Filtrar series que tengan al menos 1 punto
  const seriesConPuntos = series.filter(s => s.puntos && s.puntos.length > 0)
  const totalPuntos = seriesConPuntos.reduce((acc, s) => acc + s.puntos.length, 0)

  if (totalPuntos === 0) {
    return (
      <div className="card u-p-space-4 u-b-1px-solid-color-border u-bg-color-surface">
        <div className="u-fw-600 u-fs-text-sm u-c-color-text-primary">{titulo}</div>
        {subtitulo && <div className="u-fs-text-xs u-c-color-text-secondary u-mb-space-3">{subtitulo}</div>}
        <div className="grafico-vacio" style={{ height: altura }}>
          {vacio}
        </div>
      </div>
    )
  }

  // Hallar min/max de valores y timestamps
  let minVal = Infinity
  let maxVal = -Infinity
  let minTs = Infinity
  let maxTs = -Infinity

  for (const s of seriesConPuntos) {
    for (const p of s.puntos) {
      if (p.valor < minVal) minVal = p.valor
      if (p.valor > maxVal) maxVal = p.valor
      if (p.timestamp < minTs) minTs = p.timestamp
      if (p.timestamp > maxTs) maxTs = p.timestamp
    }
  }

  if (minVal === maxVal) {
    minVal = Math.max(0, minVal - 1)
    maxVal = maxVal + 1
  } else {
    // Margen del 10%
    const diff = maxVal - minVal
    minVal = Math.max(0, minVal - diff * 0.05)
    maxVal = maxVal + diff * 0.1
  }

  if (minTs === maxTs) {
    minTs = minTs - 60
    maxTs = maxTs + 60
  }

  const height = altura
  const padLeft = 45
  const padRight = 15
  const padTop = 15
  const padBottom = 25
  const plotW = width - padLeft - padRight
  const plotH = height - padTop - padBottom

  const getX = (ts: number) => padLeft + ((ts - minTs) / (maxTs - minTs)) * plotW
  const getY = (val: number) => padTop + plotH - ((val - minVal) / (maxVal - minVal)) * plotH

  // Formatear fecha
  const formatTs = (ts: number) => {
    const d = new Date(ts * 1000)
    const hora = d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })
    return maxTs - minTs > 86400 ? `${d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' })} ${hora}` : hora
  }

  return (
    <div className="card u-p-space-4 u-b-1px-solid-color-border u-bg-color-surface">
      <div className="u-d-flex u-jc-space-between u-ai-flex-start u-fwr-wrap u-gap-8px u-mb-space-2">
        <div>
          <div className="u-fw-600 u-fs-text-sm u-c-color-text-primary">{titulo}</div>
          {subtitulo && <div className="u-fs-text-xs u-c-color-text-secondary">{subtitulo}</div>}
        </div>
        <div className="u-d-flex u-gap-8px u-fwr-wrap">
          {series.length > 1 && seriesConPuntos.map((s, idx) => (
            <div className="u-d-flex u-ai-center u-gap-4px u-fs-12px u-c-color-text-secondary" key={idx}>
              <span className="grafico-leyenda__punto" style={{ backgroundColor: s.color }} />
              <span>{s.nombre}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="u-pos-relative u-w-100pct" ref={(el) => { if (el?.clientWidth) setWidth(el.clientWidth) }}>
        <svg className="u-w-100pct u-h-auto u-d-block u-ov-visible"
          viewBox={`0 0 ${width} ${height}`}
        >
          <defs>
            {seriesConPuntos.map((s, idx) => (
              <linearGradient key={idx} id={`${gradientId}-${idx}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity="0.25" />
                <stop offset="100%" stopColor={s.color} stopOpacity="0.0" />
              </linearGradient>
            ))}
          </defs>

          {/* Líneas de cuadrícula horizontal */}
          {[0, 0.5, 1].map((pct, i) => {
            const y = padTop + plotH * pct
            const v = maxVal - (maxVal - minVal) * pct
            return (
              <g key={i}>
                <line x1={padLeft} y1={y} x2={width - padRight} y2={y} stroke="var(--color-border)" strokeDasharray="3 3" strokeWidth="0.8" />
                <text x={padLeft - 6} y={y + 3} textAnchor="end" fontSize="12" fill="var(--color-text-secondary)">
                  {numero(v, 1)}
                </text>
              </g>
            )
          })}

          {/* Marcas de tiempo en eje X */}
          <text x={padLeft} y={height - 5} textAnchor="start" fontSize="12" fill="var(--color-text-secondary)">
            {formatTs(minTs)}
          </text>
          <text x={width - padRight} y={height - 5} textAnchor="end" fontSize="12" fill="var(--color-text-secondary)">
            {formatTs(maxTs)}
          </text>

          {/* Series */}
          {seriesConPuntos.map((s, sIdx) => {
            if (s.puntos.length === 0) return null
            const sorted = [...s.puntos].sort((a, b) => a.timestamp - b.timestamp)
            const pathD = sorted.map((p, i) => `${i === 0 ? 'M' : 'L'} ${getX(p.timestamp)} ${getY(p.valor)}`).join(' ')
            const firstX = getX(sorted[0].timestamp)
            const lastX = getX(sorted[sorted.length - 1].timestamp)
            const baseY = padTop + plotH
            const areaD = `${pathD} L ${lastX} ${baseY} L ${firstX} ${baseY} Z`

            return (
              <g key={sIdx}>
                <path d={areaD} fill={`url(#${gradientId}-${sIdx})`} />
                <path d={pathD} fill="none" stroke={s.color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                {sorted.map((p, pIdx) => (
                  <circle className="u-cur-pointer u-op-0_8"
                    key={pIdx}
                    cx={getX(p.timestamp)}
                    cy={getY(p.valor)}
                    r="3"
                    fill={s.color}
                    onMouseEnter={() => setHoveredPoint({ x: getX(p.timestamp), y: getY(p.valor), val: p.valor, ts: p.timestamp, nombre: s.nombre })}
                    onMouseLeave={() => setHoveredPoint(null)}
                  />
                ))}
              </g>
            )
          })}
        </svg>

        {hoveredPoint && (
          <div
            className="grafico-tooltip"
            style={{ left: `${Math.min(80, Math.max(20, (hoveredPoint.x / width) * 100))}%`, top: `${(hoveredPoint.y / height) * 100}%` }}
          >
            <div><strong>{hoveredPoint.nombre}</strong></div>
            <div>{numero(hoveredPoint.val, 1)} {unidad}</div>
            <div className="u-op-0_75 u-fs-12px">{formatTs(hoveredPoint.ts)}</div>
          </div>
        )}
      </div>
    </div>
  )
}

export interface AdminObservabilidadViewProps {
  onLogout?: () => void
}

// ── Componente Principal de Observabilidad ─────────────────────
export default function AdminObservabilidadView({ onLogout }: AdminObservabilidadViewProps = {}) {
  void onLogout
  const [rango, setRango] = useState<RangoObservabilidad>('24h')
  const [activeTab, setActiveTab] = useState<SubTab>('resumen')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)

  // Datos
  const [salud, setSalud] = useState<AdminSaludResponse | null>(null)
  const [recursos, setRecursos] = useState<MetricasRecursos | null>(null)
  const [trafico, setTrafico] = useState<MetricasTrafico | null>(null)
  const [latencia, setLatencia] = useState<MetricasLatencia | null>(null)
  const [eventos, setEventos] = useState<MetricasEventos | null>(null)

  useEffect(() => {
    let ignore = false

    async function fetchData() {
      try {
        const [saludRes, recRes, trafRes, latRes, eveRes] = await Promise.all([
          api.getAdminSalud().catch(() => null),
          api.getAdminObservabilidad('recursos', rango).catch(() => null),
          api.getAdminObservabilidad('trafico', rango).catch(() => null),
          api.getAdminObservabilidad('latencia', rango).catch(() => null),
          api.getAdminObservabilidad('eventos', rango).catch(() => null)
        ])

        if (!ignore) {
          setError(null)
          if (saludRes) setSalud(saludRes)
          if (recRes?.metricas) setRecursos(recRes.metricas)
          if (trafRes?.metricas) setTrafico(trafRes.metricas)
          if (latRes?.metricas) setLatencia(latRes.metricas)
          if (eveRes?.metricas) setEventos(eveRes.metricas)

          if (!saludRes && !recRes && !trafRes && !latRes && !eveRes) {
            setError('No pudimos cargar algunas métricas. Verificá que los servicios estén activos.')
          }

          setLastUpdate(new Date())
        }
      } catch (err: unknown) {
        if (!ignore) {
          const msg = err instanceof Error ? err.message : 'Error al consultar observabilidad'
          setError(msg)
        }
      } finally {
        if (!ignore) {
          setLoading(false)
          setRefreshing(false)
        }
      }
    }

    fetchData()

    return () => {
      ignore = true
    }
  }, [rango, refreshKey])

  // Refresco automático cada 30 segundos
  useEffect(() => {
    const interval = setInterval(() => {
      setRefreshing(true)
      setRefreshKey(k => k + 1)
    }, 30000)
    return () => clearInterval(interval)
  }, [])

  const servicios = agruparServicios(salud?.servicios ?? [])
  const medidos = servicios.filter(s => GRAVEDAD.includes(s.estado))
  const conProblemas = medidos.filter(s => s.estado !== 'UP')

  const cpu = ultimo(recursos?.cpuVps)
  const ram = ultimo(recursos?.ramVps)
  const discoLibre = recursos?.discoPorcentajeLibre
  const discoUsado = discoLibre == null ? null : 100 - discoLibre
  const pedidos = ultimo(trafico?.reqTotalPorMinuto)
  const picoFallas = maximo(trafico?.errores5xx)
  const picoFrenados = maximo(trafico?.rechazos429)
  const demora = ultimo(latencia?.p95) ?? ultimo(latencia?.p50)
  const colas = (eventos?.colasRabbitMQ ?? []).filter(c => !c.cola.includes('dlq'))
  const sinEntregar = eventos?.dlqRabbitMQ?.reduce((total, c) => total + c.mensajes, 0) ?? null
  const demorados = (ultimo(eventos?.outboxAntiguedadSegundos) ?? 0) > 60 ? ultimo(eventos?.outboxPendientes) ?? 0 : 0

  const usoTarjeta = (titulo: string, uso: number | null, detalle: string) => (
    <Tarjeta titulo={titulo} valor={uso === null ? 'Sin datos' : `${numero(uso)} %`} uso={uso}
      tono={uso === null ? 'neutro' : tonoUso(uso)}
      detalle={uso === null ? 'Todavía no hay mediciones' : detalle} />
  )
  const avisos: { valor: string; tono: Tono } = sinEntregar === null ? { valor: 'Sin datos', tono: 'neutro' }
    : sinEntregar > 0 ? { valor: `${sinEntregar} sin entregar`, tono: 'peligro' }
      : demorados > 0 ? { valor: `${numero(demorados)} con demora`, tono: 'alerta' } : { valor: 'Al día', tono: 'ok' }
  const tarjetaPartes = (
    <div className="card obs-tarjeta obs-resumen__ancha">
      <div className="obs-tarjeta__titulo">Partes de la plataforma</div>
      <div className={`obs-tarjeta__valor obs-tarjeta__valor--${!medidos.length ? 'neutro' : conProblemas.length ? 'peligro' : 'ok'}`}>
        {medidos.length ? `${medidos.length - conProblemas.length} de ${medidos.length}` : 'Sin datos'}
      </div>
      <div className="obs-tarjeta__detalle">{medidos.length ? 'funcionando' : 'No pudimos consultar su estado'}</div>
      <div className="obs-lista__fila obs-resumen__pie"><span>Avisos entre partes</span><strong className={`obs-tarjeta__valor--${avisos.tono}`}>{avisos.valor}</strong></div>
    </div>
  )
  const tarjetaServicios = (
    <Tarjeta titulo="Partes de la plataforma" valor={medidos.length ? `${medidos.length - conProblemas.length} de ${medidos.length}` : 'Sin datos'}
      tono={!medidos.length ? 'neutro' : conProblemas.length ? 'peligro' : 'ok'}
      detalle={!medidos.length ? 'No pudimos consultar su estado' : 'funcionando'} />
  )
  const tarjetaActividad = (
    <Tarjeta titulo="Uso en este momento" valor={pedidos === null ? 'Sin datos' : numero(pedidos)}
      detalle={pedidos === null ? 'Todavía no hay mediciones' : 'acciones por minuto en la app'} />
  )
  const tarjetaFallas = (
    <Tarjeta titulo="Fallas de la app" valor={pedidos === null ? 'Sin datos' : picoFallas > 0 ? 'Hubo fallas' : 'Ninguna'}
      tono={pedidos === null ? 'neutro' : picoFallas > 0 ? 'peligro' : 'ok'}
      detalle={pedidos === null ? 'Todavía no hay mediciones' : picoFallas > 0 ? `${porMinuto(picoFallas)} por minuto en el período` : 'en el período elegido'} />
  )
  const tarjetaVelocidad = (
    <Tarjeta titulo="Velocidad de respuesta" valor={demora === null ? 'Sin datos' : demora > 500 ? 'Lenta' : 'Rápida'}
      tono={demora === null ? 'neutro' : demora > 500 ? 'alerta' : 'ok'}
      detalle={demora === null ? 'Todavía no hay mediciones' : `la app responde en ${segundos(demora)}`} />
  )
  const tarjetaAvisos = (
    <Tarjeta titulo="Avisos entre partes" valor={avisos.valor} tono={avisos.tono}
      detalle={sinEntregar === null ? 'Todavía no hay mediciones' : 'correos, pagos y turnos que se comunican entre sí'} />
  )

  const problemas = [
    conProblemas.length > 0 && `No funciona bien: ${conProblemas.map(s => s.nombre).join(', ')}.`,
    picoFallas > 0 && 'Hubo fallas en la app durante el período elegido.',
    demora !== null && demora > 500 && 'La app está respondiendo más lento de lo normal.',
    cpu !== null && cpu >= 85 && 'El procesador del servidor está casi al límite.',
    ram !== null && ram >= 85 && 'La memoria del servidor está casi llena.',
    discoUsado !== null && discoUsado >= 85 && 'Queda poco espacio en el disco del servidor.',
    sinEntregar !== null && sinEntregar > 0 && 'Hay avisos internos que no se pudieron entregar.',
    demorados > 0 && 'Hay avisos internos demorados.',
  ].filter((p): p is string => Boolean(p))
  const sinMedicion = [
    !medidos.length && 'partes de la plataforma',
    pedidos === null && 'uso',
    demora === null && 'velocidad',
    cpu === null && 'procesador',
    ram === null && 'memoria',
    discoUsado === null && 'disco',
    sinEntregar === null && 'avisos',
  ].filter(Boolean)

  // Lo que se sabe de cada parte. Si algo no se midió queda en null y se muestra "Sin datos".
  const usoPorArea = porArea((trafico?.porServicio ?? []).map(s => ({ nombre: s.nombre, valor: promedio(s.puntos) })), sumar)
  const demoraPorArea = porArea((latencia?.rutasMasLentas ?? []).map(r => ({ nombre: r.ruta, valor: r.latenciaMs })), Math.max)
  const memoriaPorArea = porArea((recursos?.contenedoresRam ?? []).map(s => ({ nombre: s.nombre, valor: ultimo(s.puntos) ?? 0 })), sumar)
  const esperaPorArea = porArea(colas.map(c => ({ nombre: c.cola, valor: c.mensajes })), sumar)
  const sinEntregarPorArea = porArea((eventos?.dlqRabbitMQ ?? []).map(c => ({ nombre: c.cola, valor: c.mensajes })), sumar)
  const usoTotal = pedidos === null ? null : promedio(trafico?.reqTotalPorMinuto)
  const partes = servicios.map(s => {
    const de = (lista: Array<{ nombre: string; valor: number }>, combinar: Combinar) => {
      const propios = lista.filter(i => i.nombre === s.nombre || i.nombre === PARTES[s.nombre]?.incluye)
      return propios.length ? propios.map(i => i.valor).reduce((a, b) => combinar(a, b)) : null
    }
    const esEntrada = s.nombre === 'Entrada a la plataforma'
    return {
      ...s,
      uso: esEntrada ? usoTotal : de(usoPorArea, sumar),
      demora: esEntrada ? demora : de(demoraPorArea, Math.max),
      memoria: de(memoriaPorArea, sumar),
      espera: de(esperaPorArea, sumar),
      sinEntregar: de(sinEntregarPorArea, sumar),
    }
  }).sort((a, b) => GRAVEDAD.indexOf(b.estado) - GRAVEDAD.indexOf(a.estado) || (b.uso ?? -1) - (a.uso ?? -1))
  const masUsada = usoPorArea.find(a => a.valor > 0 && a.nombre !== 'Comunicación interna')
  const masLenta = demoraPorArea.find(a => a.nombre !== 'Comunicación interna')

  // Ordenado por memoria, que casi no cambia: por procesador las filas saltarían de lugar en cada actualización.
  const cpuPorArea = porArea((recursos?.contenedoresCpu ?? []).map(s => ({ nombre: s.nombre, valor: ultimo(s.puntos) ?? 0 })), sumar)
  const valorDe = (lista: Array<{ nombre: string; valor: number }>, nombre: string) => lista.find(i => i.nombre === nombre)?.valor ?? null
  const consumo = [...new Set([...memoriaPorArea, ...cpuPorArea].map(i => i.nombre))]
    .map(nombre => ({ nombre, cpu: valorDe(cpuPorArea, nombre), memoria: valorDe(memoriaPorArea, nombre) }))
  // Mismo tope en las dos tarjetas, para que las barras se puedan comparar entre sí.
  const topes = { topeCpu: cpuPorArea[0]?.valor ?? 0, topeMemoria: memoriaPorArea[0]?.valor ?? 0 }

  const usoServidor = [
    { nombre: 'Procesador', uso: cpu, detalle: 'en uso' },
    { nombre: 'Memoria', uso: ram, detalle: 'en uso' },
    { nombre: 'Disco', uso: discoUsado, detalle: recursos?.discoLibreGb == null ? 'ocupado' : `ocupado; quedan ${numero(recursos.discoLibreGb)} GB libres` },
  ]
  const tarjetaServidor = (
    <div className="card obs-tarjeta obs-resumen__ancha">
      <div className="obs-tarjeta__titulo">Servidor</div>
      <ul className="obs-medidas">
        {usoServidor.map(m => (
          <li key={m.nombre}>
            <div className="obs-lista__fila"><span>{m.nombre}</span><span>{m.uso === null ? 'Sin datos' : <><strong>{numero(m.uso)} %</strong> {m.detalle}</>}</span></div>
            {m.uso !== null && (
              <div className="obs-barra" aria-hidden="true">
                <div className={`obs-barra__uso obs-barra__uso--${tonoUso(m.uso)}`} style={{ width: `${Math.min(100, m.uso)}%` }} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
  const tarjetasServidor = (
    <>
      {usoTarjeta('Procesador del servidor', cpu, 'en uso')}
      {usoTarjeta('Memoria del servidor', ram, 'en uso')}
      {usoTarjeta('Disco del servidor', discoUsado, recursos?.discoLibreGb == null ? 'en uso' : `ocupado; quedan ${numero(recursos.discoLibreGb)} GB libres`)}
    </>
  )
  const graficoActividad = (
    <SvgLineChart titulo="Uso de la app" subtitulo="Acciones por minuto"
      series={[{ nombre: 'Acciones por minuto', color: '#2a78d6', puntos: trafico?.reqTotalPorMinuto || [] }]} unidad="por minuto" />
  )
  const graficoVelocidad = (
    <SvgLineChart titulo="Cuánto tarda en responder" subtitulo="En milisegundos (1.000 = 1 segundo)"
      series={[
        { nombre: 'Lo habitual', color: '#2a78d6', puntos: latencia?.p50 || [] },
        { nombre: 'Lo más lento', color: '#c98500', puntos: latencia?.p95 || [] },
      ]} unidad="ms" />
  )

  return (
    <div className="obs">
      <div className="obs__cabecera">
        <div>
          <h2 className="u-m-0 u-fs-text-lg u-fw-bold u-c-color-text-primary">Estado de la plataforma</h2>
          <p className="obs-panel__detalle">
            {lastUpdate ? `Actualizado a las ${lastUpdate.toLocaleTimeString('es-AR')}. Se actualiza solo cada 30 segundos.` : 'Cómo está funcionando la app en este momento.'}
          </p>
        </div>
        <div className="obs__controles">
          <div className="segmentado segmentado--chico" role="group" aria-label="Período">
            {(['1h', '24h', '7d'] as RangoObservabilidad[]).map((r) => (
              <button key={r} type="button" onClick={() => setRango(r)} aria-pressed={rango === r} className="segmentado__opcion">
                {r === '1h' ? '1 hora' : r === '24h' ? '24 horas' : '7 días'}
              </button>
            ))}
          </div>
          <button
            onClick={() => {
              setRefreshing(true)
              setRefreshKey(k => k + 1)
            }}
            disabled={refreshing || loading}
            className="btn btn--secondary btn--sm"
          >
            <span className={`icono-giro${refreshing ? ' icono-giro--activo' : ''}`}>
              <Icon.Activity size={14} />
            </span>
            {refreshing ? 'Actualizando...' : 'Actualizar'}
          </button>
        </div>
      </div>

      {error && (
        <div className="aviso-panel aviso-panel--ambar" role="alert">
          <div className="aviso-panel__icono"><Icon.AlertTriangle size={16} /></div>
          <div className="aviso-panel__texto">No pudimos cargar las mediciones. Probá de nuevo en unos minutos.</div>
          <button
            className="btn btn--secondary btn--sm"
            onClick={() => {
              setLoading(true)
              setRefreshKey(k => k + 1)
            }}
          >
            Reintentar
          </button>
        </div>
      )}

      <div className="segmentado admin-subtabs" role="group" aria-label="Secciones">
        {([
          ['resumen', 'Resumen general'],
          ['servicios', 'Partes de la plataforma'],
          ['recursos', 'Servidor'],
          ['trafico', 'Uso y fallas'],
          ['latencia', 'Velocidad'],
          ['eventos', 'Avisos entre partes'],
        ] as Array<[SubTab, string]>).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setActiveTab(id)} aria-pressed={activeTab === id} className="segmentado__opcion">
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="u-ta-center u-p-space-12">
          <div className="checkout-spinner u-m-0-auto-space-3" />
          <p className="u-fs-text-sm u-c-color-text-secondary">Cargando el estado de la plataforma...</p>
        </div>
      ) : (
        <>
          {activeTab === 'resumen' && (
            <>
              {!error && (
                <div className={`aviso-panel aviso-panel--arriba aviso-panel--${problemas.length ? 'rojo' : sinMedicion.length === 7 ? 'ambar' : 'verde'}`} role="status">
                  <div className="aviso-panel__icono">
                    {problemas.length || sinMedicion.length === 7 ? <Icon.AlertTriangle size={16} /> : <Icon.Check size={16} />}
                  </div>
                  <div className="aviso-panel__texto">
                    <strong className="aviso-panel__titulo">
                      {problemas.length ? 'Hay cosas para revisar' : sinMedicion.length === 7 ? 'Todavía no hay mediciones' : sinMedicion.length ? 'No vemos problemas' : 'Todo funciona bien'}
                    </strong>
                    {problemas.map(p => <div key={p}>{p}</div>)}
                    {sinMedicion.length > 0 && sinMedicion.length < 7 && <div>Todavía no hay mediciones de: {sinMedicion.join(', ')}.</div>}
                  </div>
                </div>
              )}
              <div className="obs-resumen">
                {tarjetaPartes}
                {tarjetaActividad}
                {tarjetaFallas}
                {tarjetaVelocidad}
                {tarjetaServidor}
              </div>
              <div className="obs-grilla obs-grilla--paneles">
                {graficoActividad}
                {graficoVelocidad}
              </div>
            </>
          )}

          {activeTab === 'servicios' && (servicios.length > 0 ? (
            <>
              <div className="obs-grilla">
                {tarjetaServicios}
                <Tarjeta titulo="La más usada" valor={masUsada?.nombre ?? 'Sin datos'} detalle={masUsada ? `${numero(masUsada.valor, 1)} acciones por minuto` : 'Todavía no hay mediciones'} />
                <Tarjeta titulo="La que más tarda" valor={masLenta?.nombre ?? 'Sin datos'} detalle={masLenta ? `responde en ${segundos(masLenta.valor)}` : 'Todavía no hay mediciones'} />
                {tarjetaAvisos}
              </div>
              <ul className="card obs-partes">
                {partes.map((s) => {
                  const [clase, texto] = s.estado === 'UP' ? ['badge--success', 'Funciona']
                    : s.estado === 'DOWN' ? ['badge--error', 'No funciona']
                      : s.estado === 'DEGRADADO' ? ['badge--warning', 'Con problemas'] : ['badge--neutral', 'Sin datos']
                  return (
                    <li key={s.nombre} className="obs-partes__fila">
                      <div className="obs-partes__nombre">
                        <div className="obs-panel__titulo">{s.nombre} <span className={`badge ${clase}`}>{texto}</span></div>
                        {PARTES[s.nombre] && <div className="obs-tarjeta__detalle">{PARTES[s.nombre].hace}</div>}
                        {/* El nombre interno queda a mano para pasárselo a quien da soporte técnico. */}
                        <div className="obs-tarjeta__detalle">Nombre técnico: {s.internos.join(', ')}</div>
                      </div>
                      <div>
                        <div className="obs-tarjeta__detalle">Uso</div>
                        <div className="obs-panel__titulo">{s.uso === null ? 'Sin datos' : `${numero(s.uso, 1)} por minuto`}</div>
                        {s.uso !== null && !!usoTotal && (
                          <div className="obs-barra" aria-hidden="true"><div className="obs-barra__uso" style={{ width: `${Math.min(100, (s.uso / usoTotal) * 100)}%` }} /></div>
                        )}
                      </div>
                      <div>
                        <div className="obs-tarjeta__detalle">Responde en</div>
                        <div className={`obs-panel__titulo${s.demora !== null && s.demora > 500 ? ' obs-tarjeta__valor--alerta' : ''}`}>{s.demora === null ? 'Sin datos' : segundos(s.demora)}</div>
                      </div>
                      <div>
                        <div className="obs-tarjeta__detalle">Avisos</div>
                        <div className={`obs-panel__titulo${s.sinEntregar ? ' obs-tarjeta__valor--peligro' : ''}`}>
                          {s.sinEntregar ? `${numero(s.sinEntregar)} sin entregar` : s.espera === null ? (esperaPorArea.length ? 'No usa' : 'Sin datos') : s.espera > 0 ? `${numero(s.espera)} en espera` : 'Al día'}
                        </div>
                      </div>
                      {memoriaPorArea.length > 0 && (
                        <div>
                          <div className="obs-tarjeta__detalle">Memoria</div>
                          <div className="obs-panel__titulo">{s.memoria === null ? 'Sin datos' : `${numero(s.memoria)} MB`}</div>
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            </>
          ) : (
            <div className="card obs-panel__vacio">No pudimos consultar el estado de cada parte de la plataforma.</div>
          ))}

          {activeTab === 'recursos' && (
            <>
              <div className="obs-grilla">{tarjetasServidor}</div>
              <div className="obs-grilla obs-grilla--paneles">
                <SvgLineChart titulo="Procesador" subtitulo="Porcentaje en uso" unidad="%"
                  series={[{ nombre: 'Procesador', color: '#2a78d6', puntos: recursos?.cpuVps || [] }]} />
                <SvgLineChart titulo="Memoria" subtitulo="Porcentaje en uso" unidad="%"
                  series={[{ nombre: 'Memoria', color: '#2a78d6', puntos: recursos?.ramVps || [] }]} />
              </div>
              <div className="obs-grilla obs-grilla--paneles">
                <Consumo titulo="Partes de la app" detalle="Lo que usa cada una ahora. Procesador: porcentaje de un núcleo"
                  partes={consumo.filter(p => p.nombre in PARTES)} {...topes} />
                <Consumo titulo="Servicios de apoyo" detalle="Lo que la app necesita para funcionar y medirse"
                  partes={consumo.filter(p => !(p.nombre in PARTES))} {...topes} />
              </div>
            </>
          )}

          {activeTab === 'trafico' && (
            <>
              <div className="obs-grilla">
                {tarjetaActividad}
                {tarjetaFallas}
                <Tarjeta titulo="Pedidos frenados" valor={pedidos === null ? 'Sin datos' : picoFrenados > 0 ? 'Hubo' : 'Ninguno'} tono={picoFrenados > 0 ? 'alerta' : 'neutro'}
                  detalle={picoFrenados > 0 ? `${porMinuto(picoFrenados)} por minuto, por repetirse demasiado rápido` : 'por repetirse demasiado rápido'} />
              </div>
              <div className="obs-grilla obs-grilla--paneles">
                {graficoActividad}
                <SvgLineChart titulo="Fallas" subtitulo="Por minuto" unidad="por minuto" vacio={pedidos === null ? undefined : 'Ninguna falla en este período'}
                  series={[{ nombre: 'Fallas', color: '#d03b3b', puntos: trafico?.errores5xx || [] }]} />
                <Barras titulo="Lo más usado" detalle="Promedio de cada parte en el período" vacio="Todavía no hay mediciones."
                  items={usoPorArea} formato={v => `${numero(v, 1)} por minuto`} />
              </div>
            </>
          )}

          {activeTab === 'latencia' && (
            <>
              <div className="obs-grilla">{tarjetaVelocidad}</div>
              <div className="obs-grilla obs-grilla--paneles">
                {graficoVelocidad}
                <Barras titulo="Lo que más tarda" detalle="Tiempo de respuesta de cada parte" vacio="Todavía no hay mediciones."
                  items={demoraPorArea} formato={segundos} />
              </div>
            </>
          )}

          {activeTab === 'eventos' && (
            <>
              <p className="obs-panel__detalle">
                Cuando pasa algo (un pago, un turno nuevo), una parte de la app les avisa a las demás. Acá ves si esos avisos llegan.
              </p>
              <div className="obs-grilla">{tarjetaAvisos}</div>
              <div className="obs-grilla obs-grilla--paneles">
                <Barras titulo="Avisos en espera" detalle="Se entregan solos en unos segundos" vacio="Todavía no hay mediciones."
                  items={esperaPorArea} formato={v => (v === 0 ? 'Al día' : numero(v))} />
                <Barras titulo="Avisos sin entregar" detalle="Si hay alguno, avisale a soporte técnico" vacio="Todavía no hay mediciones."
                  items={sinEntregarPorArea} formato={v => (v === 0 ? 'Ninguno' : numero(v))} />
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}
