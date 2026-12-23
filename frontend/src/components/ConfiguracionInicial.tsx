import { useMemo, useRef, useState, type ReactNode } from 'react'
import AddressMapPicker from './AddressMapPicker'
import DateInputDDMMYYYY from './DateInputDDMMYYYY'
import { fileToProfilePhoto } from '../utils/profilePhoto'
import {
  ESPECIALIDADES_GRUPOS, PACIENTES_ATIENDE_OPCIONES, PROVINCIAS_ARGENTINA, TRATAMIENTOS_DISPONIBLES,
} from '../utils/medicoProfile'
import {
  consultasReservables, requisitosConfiguracionInicial, type PasoConfiguracion,
} from '../utils/configuracionInicial'

/**
 * Configuración inicial obligatoria: mientras al profesional le falte algo para recibir turnos, Inicio
 * muestra esto en lugar del resumen (ver docs/specs/2026-12-22-configuracion-inicial-obligatoria.md).
 * Cada paso guarda en el perfil real con los mismos endpoints que Configuración, Agenda y Honorarios.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Perfil = Record<string, any>
type Franja = { diaSemana: number; horaInicio: string; horaFin: string }
type Errores = Record<string, string>
interface Experiencia { id: string; nombreLugar: string; desde: string; hasta: string; descripcion: string }

const ORDEN: PasoConfiguracion[] = ['datos', 'matricula', 'atencion', 'perfil', 'agenda']

const TEXTOS: Record<PasoConfiguracion, { titulo: string; pregunta: string; ayuda: string }> = {
  datos: { titulo: 'Tus datos', pregunta: 'Empecemos por tus datos', ayuda: 'Los usamos para la verificación de tu matrícula y para emitir comprobantes. No se muestran a los pacientes.' },
  matricula: { titulo: 'Matrícula y título', pregunta: '¿Cuál es tu matrícula?', ayuda: 'El equipo de Tranqui la verifica antes de que aparezcas en el buscador.' },
  atencion: { titulo: 'Cómo atendés', pregunta: '¿Cómo atendés a tus pacientes?', ayuda: 'Podés elegir las dos. Si atendés presencial, los pacientes ven la dirección al reservar.' },
  perfil: { titulo: 'Tu perfil público', pregunta: 'Armemos tu perfil público', ayuda: 'Es lo que ven los pacientes en el buscador antes de reservar con vos.' },
  agenda: { titulo: 'Agenda y cobro', pregunta: '¿Cuándo atendés y cuánto cobrás?', ayuda: 'Con esto ya te pueden reservar. Después lo ajustás en detalle desde Agenda y Honorarios.' },
}

const DIAS = [
  { num: 1, corto: 'Lun', largo: 'lunes' }, { num: 2, corto: 'Mar', largo: 'martes' }, { num: 3, corto: 'Mié', largo: 'miércoles' },
  { num: 4, corto: 'Jue', largo: 'jueves' }, { num: 5, corto: 'Vie', largo: 'viernes' }, { num: 6, corto: 'Sáb', largo: 'sábado' },
]
const HORAS = Array.from({ length: 31 }, (_, i) => {
  const min = 7 * 60 + i * 30
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
})
const PLANTILLAS = [
  { id: 'manana', nombre: 'Mañanas', detalle: 'Lunes a viernes, de 9 a 13', dias: [1, 2, 3, 4, 5], desde: '09:00', hasta: '13:00' },
  { id: 'tarde', nombre: 'Tardes', detalle: 'Lunes a viernes, de 14 a 19', dias: [1, 2, 3, 4, 5], desde: '14:00', hasta: '19:00' },
  { id: 'completo', nombre: 'Día completo', detalle: 'Lunes a viernes, de 9 a 18', dias: [1, 2, 3, 4, 5], desde: '09:00', hasta: '18:00' },
] as const

function leerExperiencias(texto: unknown): Experiencia[] {
  try {
    const lista = typeof texto === 'string' ? JSON.parse(texto) : []
    if (Array.isArray(lista) && lista.length > 0) return lista
  } catch { /* se arranca con una vacía */ }
  return [{ id: '1', nombreLugar: '', desde: '', hasta: '', descripcion: '' }]
}

function Check() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="5 12.5 10 17 19 7.5" />
    </svg>
  )
}

function Campo({ id, etiqueta, error, ayuda, obligatorio = true, children }: {
  id: string; etiqueta: string; error?: string; ayuda?: string; obligatorio?: boolean; children: ReactNode
}) {
  return (
    <div className="form-group config-inicial__campo">
      <label className={`form-label${obligatorio ? ' form-label--required' : ''}`} htmlFor={id}>{etiqueta}</label>
      {children}
      {error && <span id={`${id}-error`} className="registro-error-campo">{error}</span>}
      {ayuda && !error && <span className="form-helper">{ayuda}</span>}
    </div>
  )
}

/** Grupo de opciones tipo control segmentado (una sola elección). */
function Segmentos<T extends string>({ id, valor, opciones, onCambio, error }: {
  id: string; valor: T | ''; opciones: { valor: T; nombre: string }[]; onCambio: (v: T) => void; error?: string
}) {
  return (
    <div className={`config-inicial__segmentos${error ? ' config-inicial__segmentos--error' : ''}`} role="radiogroup" aria-labelledby={`${id}-etiqueta`} aria-invalid={!!error || undefined}>
      {opciones.map((o, i) => (
        <button
          key={o.valor}
          id={i === 0 ? id : undefined}
          type="button"
          role="radio"
          aria-checked={valor === o.valor}
          className={`config-inicial__segmento${valor === o.valor ? ' config-inicial__segmento--activo' : ''}`}
          onClick={() => onCambio(o.valor)}
        >
          {o.nombre}
        </button>
      ))}
    </div>
  )
}

/** Chips de selección múltiple. */
function Chips({ id, opciones, elegidas, onCambio, error }: {
  id: string; opciones: readonly string[]; elegidas: string[]; onCambio: (l: string[]) => void; error?: string
}) {
  return (
    <div id={id} className={`config-inicial__chips${error ? ' config-inicial__chips--error' : ''}`} role="group" tabIndex={-1}>
      {opciones.map(o => {
        const activa = elegidas.includes(o)
        return (
          <button key={o} type="button" aria-pressed={activa}
            className={`config-inicial__chip${activa ? ' config-inicial__chip--activa' : ''}`}
            onClick={() => onCambio(activa ? elegidas.filter(x => x !== o) : [...elegidas, o])}>
            {activa && <Check />}{o}
          </button>
        )
      })}
    </div>
  )
}

export default function ConfiguracionInicial({
  medicoInfo, disponibilidad, mpConectado, mpHabilitado, onGuardarPerfil, onGuardarDisponibilidad, onConectarMp,
}: {
  medicoInfo: Perfil
  disponibilidad: { ONLINE: Franja[]; PRESENCIAL: Franja[] }
  mpConectado: boolean
  mpHabilitado: boolean
  onGuardarPerfil: (perfil: Perfil) => Promise<void>
  onGuardarDisponibilidad: (modalidad: 'ONLINE' | 'PRESENCIAL', franjas: Franja[]) => Promise<void>
  onConectarMp: () => void
}) {
  const m = medicoInfo
  const estado = requisitosConfiguracionInicial(m, { disponibilidad, mpConectado, mpHabilitado })
  const [paso, setPaso] = useState<PasoConfiguracion>(estado.primerIncompleto ?? 'datos')
  const [direccion, setDireccion] = useState<'adelante' | 'atras'>('adelante')
  const [errores, setErrores] = useState<Errores>({})
  const [errorGuardado, setErrorGuardado] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const contenedor = useRef<HTMLDivElement>(null)
  const [hoy] = useState(() => new Date().toISOString().split('T')[0])

  // ── Estado de los campos (arranca con lo que ya está guardado) ──
  const esPsiquiatra = m.profession !== 'psicologo'
  const [sexo, setSexo] = useState<string>(m.sexo || '')
  const [fechaNacimiento, setFechaNacimiento] = useState<string>(m.fechaNacimiento || '')
  const [tipoDocumento, setTipoDocumento] = useState<string>(m.tipoDocumento || 'DNI')
  const [numeroDocumento, setNumeroDocumento] = useState<string>(m.numeroDocumento ? String(m.numeroDocumento) : '')
  const [cuil, setCuil] = useState<string>(m.cuil ? String(m.cuil) : '')

  const [titulo, setTitulo] = useState<string>(m.degree || (esPsiquiatra ? 'Médico/a Psiquiatra' : 'Lic. en Psicología'))
  const [matTipo, setMatTipo] = useState<string>(m.matriculaInfo?.tipo || '')
  const [matProvincia, setMatProvincia] = useState<string>(m.matriculaInfo?.provincia || '')
  const [matNumero, setMatNumero] = useState<string>(m.matriculaInfo?.numero ? String(m.matriculaInfo.numero) : (m.matricula || ''))
  const [especialidad, setEspecialidad] = useState<string>(m.specialty || '')

  const [ofreceOnline, setOfreceOnline] = useState<boolean>(m.ofreceOnline ?? true)
  const [ofrecePresencial, setOfrecePresencial] = useState<boolean>(!!m.ofrecePresencial)
  const [domicilio, setDomicilio] = useState<string>(m.domicilioAtencion || '')
  const [lat, setLat] = useState<number | null>(m.domicilioLat ?? null)
  const [lng, setLng] = useState<number | null>(m.domicilioLng ?? null)
  const [piso, setPiso] = useState<string>(m.domicilioAtencionPiso || '')
  const [depto, setDepto] = useState<string>(m.domicilioAtencionDepto || '')

  const [foto, setFoto] = useState<string>(m.fotoUrl || '')
  const [descripcion, setDescripcion] = useState<string>(m.descripcionPerfil || '')
  const [tags, setTags] = useState<string[]>(Array.isArray(m.tags) ? m.tags : [])
  const [pacientes, setPacientes] = useState<string[]>(Array.isArray(m.pacientesAtiende) ? m.pacientesAtiende : [])
  const [institucion, setInstitucion] = useState<string>(m.institucionFormacion || '')
  const [anios, setAnios] = useState<string>(m.aniosExperiencia != null ? String(m.aniosExperiencia) : '')
  const [experiencias, setExperiencias] = useState<Experiencia[]>(() => leerExperiencias(m.experiencia))

  const horariosGuardados = disponibilidad.ONLINE.length + disponibilidad.PRESENCIAL.length > 0
  const [plantilla, setPlantilla] = useState<string>(horariosGuardados ? 'guardados' : '')
  const [dias, setDias] = useState<number[]>([1, 2, 3, 4, 5])
  const [desde, setDesde] = useState('09:00')
  const [hasta, setHasta] = useState('13:00')
  const consultaGuardada = consultasReservables(m)[0]
  const [consultaNombre, setConsultaNombre] = useState('Consulta particular')
  const [consultaPrecio, setConsultaPrecio] = useState('')

  const especialidades = useMemo(() => ESPECIALIDADES_GRUPOS.flatMap(g => g.especialidades.map(e => e.nombre)), [])
  const opcionesEspecialidad = esPsiquiatra
    ? especialidades
    : ['Psicología Clínica', 'Psicología Infanto-Juvenil', 'Psicología de Pareja y Familia', 'Neuropsicología', 'Psicopedagogía']

  const indice = ORDEN.indexOf(paso)
  const textos = TEXTOS[paso]
  const limpiar = (campo: string) => setErrores(prev => (prev[campo] ? { ...prev, [campo]: '' } : prev))

  // ── Validación del paso actual: dice exactamente qué falta ──
  function validar(): Errores {
    const e: Errores = {}
    if (paso === 'datos') {
      if (!sexo) e.sexo = 'Elegí tu sexo.'
      if (!fechaNacimiento) e.fechaNacimiento = 'Falta tu fecha de nacimiento.'
      if (!numeroDocumento) e.numeroDocumento = 'Falta el número de documento.'
      else if (numeroDocumento.length < 7) e.numeroDocumento = 'El documento tiene que tener 7 u 8 números.'
      const c = cuil.replace(/\D/g, '')
      if (!c) e.cuil = 'Falta el CUIL.'
      else if (c.length !== 11) e.cuil = `El CUIL tiene 11 números; escribiste ${c.length}.`
    }
    if (paso === 'matricula') {
      if (!titulo.trim()) e.titulo = 'Falta tu título.'
      if (!matTipo) e.matTipo = 'Elegí si es nacional, provincial o ambas.'
      if (!matProvincia) e.matProvincia = 'Elegí la provincia de la matrícula.'
      if (!matNumero) e.matNumero = 'Falta el número de matrícula.'
      if (!especialidad) e.especialidad = 'Elegí tu especialidad.'
    }
    if (paso === 'atencion') {
      if (!ofreceOnline && !ofrecePresencial) e.modalidad = 'Elegí al menos una: online o presencial.'
      if (ofrecePresencial && domicilio.trim().length < 8) e.domicilio = 'Buscá la dirección del consultorio y elegí una de las sugerencias.'
    }
    if (paso === 'perfil') {
      if (!foto) e.foto = 'Subí una foto tuya: los pacientes eligen más a quien pueden ver.'
      if (descripcion.trim().length < 40) e.descripcion = `Contá un poco más sobre vos (mínimo 40 caracteres; llevás ${descripcion.trim().length}).`
      if (tags.length === 0) e.tags = 'Elegí al menos un tratamiento.'
      if (pacientes.length === 0) e.pacientes = 'Elegí al menos un grupo.'
      if (!institucion.trim()) e.institucion = 'Falta dónde te formaste.'
      if (anios === '') e.anios = 'Faltan tus años de experiencia.'
      const primera = experiencias[0]
      if (!primera?.nombreLugar.trim()) e.experiencia = 'Falta al menos un lugar donde trabajaste.'
      else if (!primera.desde.trim()) e.experiencia = 'Falta el año en que empezaste ahí.'
    }
    if (paso === 'agenda') {
      if (!plantilla) e.horarios = 'Elegí tus horarios de atención.'
      if (plantilla === 'personalizado') {
        if (dias.length === 0) e.horarios = 'Elegí al menos un día.'
        else if (hasta <= desde) e.horarios = 'El horario de fin tiene que ser después del de inicio.'
      }
      if (!consultaGuardada) {
        if (!consultaNombre.trim()) e.consultaNombre = 'Poné un nombre a la consulta.'
        const precio = Number(consultaPrecio.replace(/\D/g, ''))
        if (!precio) e.consultaPrecio = 'Falta el precio de la consulta.'
      }
      if (mpHabilitado && !mpConectado) e.mp = 'Conectá Mercado Pago para recibir los pagos de las reservas.'
    }
    return e
  }

  // ── Lo que guarda cada paso ──
  function cambiosDelPaso(): Perfil {
    if (paso === 'datos') {
      const c = cuil.replace(/\D/g, '')
      return { sexo, fechaNacimiento, tipoDocumento, numeroDocumento: numeroDocumento ? Number(numeroDocumento) : null, cuil: c ? Number(c) : null, cuit: c }
    }
    if (paso === 'matricula') {
      return {
        degree: titulo.trim(),
        specialty: especialidad,
        matricula: matNumero,
        matriculaInfo: {
          tipo: matTipo,
          provincia: matProvincia,
          numero: matNumero ? Number(matNumero) : null,
          especialidad: { textoLibre: especialidad },
          asociada: m.matriculaInfo?.asociada ?? { tipo: 'MN', provincia: '', numero: null },
        },
      }
    }
    if (paso === 'atencion') {
      return {
        ofreceOnline, ofrecePresencial,
        domicilioAtencion: ofrecePresencial ? domicilio.trim() : (m.domicilioAtencion ?? null),
        domicilioLat: ofrecePresencial ? lat : null,
        domicilioLng: ofrecePresencial ? lng : null,
        domicilioAtencionPiso: ofrecePresencial ? piso.trim() : '',
        domicilioAtencionDepto: ofrecePresencial ? depto.trim() : '',
      }
    }
    if (paso === 'perfil') {
      const exps = experiencias.filter(x => x.nombreLugar.trim())
      return {
        fotoUrl: foto, descripcionPerfil: descripcion.trim(), tags, pacientesAtiende: pacientes,
        institucionFormacion: institucion.trim(), aniosExperiencia: anios === '' ? null : Number(anios),
        experiencia: JSON.stringify(exps),
      }
    }
    return {}
  }

  async function guardarAgenda() {
    if (plantilla && plantilla !== 'guardados') {
      const p = PLANTILLAS.find(x => x.id === plantilla)
      const d = p ? [...p.dias] : dias
      const franjas: Franja[] = d.map(dia => ({ diaSemana: dia, horaInicio: p ? p.desde : desde, horaFin: p ? p.hasta : hasta }))
      const guardados: Promise<void>[] = []
      if (m.ofreceOnline) guardados.push(onGuardarDisponibilidad('ONLINE', franjas))
      if (m.ofrecePresencial) guardados.push(onGuardarDisponibilidad('PRESENCIAL', franjas))
      await Promise.all(guardados)
    }
    if (!consultaGuardada) {
      const tarifas = Array.isArray(m.tariffs) ? m.tariffs : []
      const nueva = {
        id: tarifas.some((t: Perfil) => t.id === 'consulta-particular') ? `consulta-${tarifas.length + 1}` : 'consulta-particular',
        label: consultaNombre.trim(), price: Number(consultaPrecio.replace(/\D/g, '')), enabled: true,
        requiereObraSocial: false, requiereAgenda: true, esReceta: false,
      }
      await onGuardarPerfil({ ...m, tariffs: [...tarifas, nueva] })
    }
  }

  function irA(destino: PasoConfiguracion) {
    setDireccion(ORDEN.indexOf(destino) >= indice ? 'adelante' : 'atras')
    setErrores({})
    setErrorGuardado(null)
    setPaso(destino)
    contenedor.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }

  async function continuar() {
    const e = validar()
    setErrores(e)
    const primero = Object.keys(e).find(k => e[k])
    if (primero) {
      const el = document.getElementById(`ci-${primero}`)
      el?.focus()
      return
    }
    setGuardando(true)
    setErrorGuardado(null)
    try {
      if (paso === 'agenda') await guardarAgenda()
      else await onGuardarPerfil({ ...m, ...cambiosDelPaso() })
      if (indice < ORDEN.length - 1) irA(ORDEN[indice + 1])
      else {
        // Terminó el último paso pero quedó algo pendiente en uno anterior: lo lleva ahí.
        const pendiente = estado.pasos.find(p => p.id !== 'agenda' && p.faltan.length > 0)
        if (pendiente) {
          irA(pendiente.id)
          setErrorGuardado(`Guardamos tu agenda. Falta completar "${TEXTOS[pendiente.id].titulo}": ${pendiente.faltan.join(', ').toLowerCase()}.`)
        }
      }
    } catch (err) {
      setErrorGuardado(`No pudimos guardar este paso: ${(err as Error)?.message || 'probá de nuevo en un momento.'}`)
    } finally {
      setGuardando(false)
    }
  }

  const listaErrores = Object.entries(errores).filter(([, v]) => v)
  const pasoHecho = (id: PasoConfiguracion) => estado.pasos.find(p => p.id === id)!.faltan.length === 0

  return (
    <div ref={contenedor} className="config-inicial">
      <header className="config-inicial__encabezado">
        <p className="config-inicial__saludo">Hola, {m.nombre || m.name}. Antes de recibir turnos, configuremos tu cuenta.</p>
        <div className="config-inicial__progreso" role="progressbar" aria-valuemin={1} aria-valuemax={ORDEN.length} aria-valuenow={indice + 1}
          aria-label={`Paso ${indice + 1} de ${ORDEN.length}`}>
          <span style={{ width: `${((indice + 1) / ORDEN.length) * 100}%` }} />
        </div>
        <ol className="config-inicial__pasos">
          {ORDEN.map((id, i) => (
            <li key={id}>
              <button type="button" onClick={() => irA(id)} aria-current={id === paso ? 'step' : undefined}
                className={`config-inicial__paso${id === paso ? ' config-inicial__paso--actual' : ''}${pasoHecho(id) ? ' config-inicial__paso--hecho' : ''}`}>
                <span className="config-inicial__paso-marca" aria-hidden="true">{pasoHecho(id) ? <Check /> : i + 1}</span>
                <span className="config-inicial__paso-nombre">{TEXTOS[id].titulo}</span>
                {pasoHecho(id) && <span className="sr-only"> (completo)</span>}
              </button>
            </li>
          ))}
        </ol>
      </header>

      <section key={paso} className={`config-inicial__hoja config-inicial__hoja--${direccion}`} aria-labelledby="ci-pregunta">
        <p className="config-inicial__numero">Paso {indice + 1} de {ORDEN.length}</p>
        <h1 id="ci-pregunta" className="config-inicial__pregunta">{textos.pregunta}</h1>
        <p className="config-inicial__ayuda">{textos.ayuda}</p>

        {(listaErrores.length > 0 || errorGuardado) && (
          <div className="registro-resumen-errores config-inicial__resumen" role="alert">
            {errorGuardado ? <p className="registro-resumen-errores__titulo">{errorGuardado}</p> : (
              <>
                <p className="registro-resumen-errores__titulo">Para seguir falta:</p>
                <ul>{listaErrores.map(([k, v]) => <li key={k}>{v}</li>)}</ul>
              </>
            )}
          </div>
        )}

        <div className="config-inicial__campos">
          {paso === 'datos' && (
            <>
              <div className="form-group config-inicial__campo">
                <span id="ci-sexo-etiqueta" className="form-label form-label--required">Sexo</span>
                <Segmentos id="ci-sexo" valor={sexo} error={errores.sexo} onCambio={v => { setSexo(v); limpiar('sexo') }}
                  opciones={[{ valor: 'F', nombre: 'Femenino' }, { valor: 'M', nombre: 'Masculino' }, { valor: 'Otro', nombre: 'Otro' }]} />
                {errores.sexo && <span className="registro-error-campo">{errores.sexo}</span>}
              </div>
              <Campo id="ci-fechaNacimiento" etiqueta="Fecha de nacimiento" error={errores.fechaNacimiento}>
                <DateInputDDMMYYYY id="ci-fechaNacimiento" className="form-input" min="1900-01-01" max={hoy}
                  value={fechaNacimiento} onChange={v => { setFechaNacimiento(v); limpiar('fechaNacimiento') }} />
              </Campo>
              <div className="config-inicial__fila">
                <Campo id="ci-tipoDocumento" etiqueta="Documento">
                  <select id="ci-tipoDocumento" className="form-select" value={tipoDocumento} onChange={e => setTipoDocumento(e.target.value)}>
                    <option value="DNI">DNI</option>
                    <option value="LC">Libreta Cívica</option>
                    <option value="LE">Libreta de Enrolamiento</option>
                  </select>
                </Campo>
                <Campo id="ci-numeroDocumento" etiqueta="Número" error={errores.numeroDocumento}>
                  <input id="ci-numeroDocumento" className="form-input" inputMode="numeric" maxLength={8} placeholder="Sin puntos"
                    aria-invalid={!!errores.numeroDocumento || undefined} value={numeroDocumento}
                    onChange={e => { setNumeroDocumento(e.target.value.replace(/\D/g, '').slice(0, 8)); limpiar('numeroDocumento') }} />
                </Campo>
              </div>
              <Campo id="ci-cuil" etiqueta="CUIL" error={errores.cuil} ayuda="11 números, sin guiones.">
                <input id="ci-cuil" className="form-input" inputMode="numeric" maxLength={13} placeholder="Sin guiones"
                  aria-invalid={!!errores.cuil || undefined} value={cuil}
                  onChange={e => { setCuil(e.target.value.replace(/[^\d-]/g, '')); limpiar('cuil') }} />
              </Campo>
            </>
          )}

          {paso === 'matricula' && (
            <>
              <Campo id="ci-titulo" etiqueta="Título" error={errores.titulo}>
                <input id="ci-titulo" className="form-input" value={titulo} aria-invalid={!!errores.titulo || undefined}
                  onChange={e => { setTitulo(e.target.value); limpiar('titulo') }} />
              </Campo>
              <div className="form-group config-inicial__campo">
                <span id="ci-matTipo-etiqueta" className="form-label form-label--required">Tipo de matrícula</span>
                <Segmentos id="ci-matTipo" valor={matTipo} error={errores.matTipo} onCambio={v => { setMatTipo(v); limpiar('matTipo') }}
                  opciones={[{ valor: 'MN', nombre: 'Nacional' }, { valor: 'MP', nombre: 'Provincial' }, { valor: 'MN_MP', nombre: 'Ambas' }]} />
                {errores.matTipo && <span className="registro-error-campo">{errores.matTipo}</span>}
              </div>
              <div className="config-inicial__fila">
                <Campo id="ci-matProvincia" etiqueta="Provincia" error={errores.matProvincia}>
                  <select id="ci-matProvincia" className="form-select" value={matProvincia} aria-invalid={!!errores.matProvincia || undefined}
                    onChange={e => { setMatProvincia(e.target.value); limpiar('matProvincia') }}>
                    <option value="">Elegí una</option>
                    {PROVINCIAS_ARGENTINA.map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                </Campo>
                <Campo id="ci-matNumero" etiqueta="Número de matrícula" error={errores.matNumero}>
                  <input id="ci-matNumero" className="form-input" inputMode="numeric" maxLength={10} value={matNumero}
                    aria-invalid={!!errores.matNumero || undefined}
                    onChange={e => { setMatNumero(e.target.value.replace(/\D/g, '')); limpiar('matNumero') }} />
                </Campo>
              </div>
              <Campo id="ci-especialidad" etiqueta="Especialidad" error={errores.especialidad}>
                <select id="ci-especialidad" className="form-select" value={especialidad} aria-invalid={!!errores.especialidad || undefined}
                  onChange={e => { setEspecialidad(e.target.value); limpiar('especialidad') }}>
                  <option value="">Elegí una</option>
                  {especialidad && !opcionesEspecialidad.includes(especialidad) && <option value={especialidad}>{especialidad}</option>}
                  {opcionesEspecialidad.map(e => <option key={e} value={e}>{e}</option>)}
                </select>
              </Campo>
            </>
          )}

          {paso === 'atencion' && (
            <>
              <div id="ci-modalidad" className={`config-inicial__opciones${errores.modalidad ? ' config-inicial__opciones--error' : ''}`} role="group" aria-label="Modalidad" tabIndex={-1}>
                {[
                  { activo: ofreceOnline, set: setOfreceOnline, nombre: 'Online', detalle: 'Videollamada. El link se genera solo con cada turno.' },
                  { activo: ofrecePresencial, set: setOfrecePresencial, nombre: 'Presencial', detalle: 'En tu consultorio. Te pedimos la dirección.' },
                ].map(o => (
                  <button key={o.nombre} type="button" aria-pressed={o.activo}
                    className={`config-inicial__opcion${o.activo ? ' config-inicial__opcion--activa' : ''}`}
                    onClick={() => { o.set(!o.activo); limpiar('modalidad') }}>
                    <span className="config-inicial__opcion-casilla" aria-hidden="true">{o.activo && <Check />}</span>
                    <span>
                      <span className="config-inicial__opcion-nombre">{o.nombre}</span>
                      <span className="config-inicial__opcion-detalle">{o.detalle}</span>
                    </span>
                  </button>
                ))}
              </div>
              {errores.modalidad && <span className="registro-error-campo">{errores.modalidad}</span>}
              {ofrecePresencial && (
                <div className="config-inicial__direccion" id="ci-domicilio" tabIndex={-1}>
                  <span className="form-label form-label--required">Dirección del consultorio</span>
                  <AddressMapPicker direccion={domicilio} onDireccionChange={v => { setDomicilio(v); limpiar('domicilio') }}
                    lat={lat} lng={lng} onLocationChange={(la, ln) => { setLat(la); setLng(ln) }} />
                  {errores.domicilio && <span className="registro-error-campo">{errores.domicilio}</span>}
                  <div className="config-inicial__fila">
                    <Campo id="ci-piso" etiqueta="Piso" obligatorio={false}>
                      <input id="ci-piso" className="form-input" maxLength={10} value={piso} onChange={e => setPiso(e.target.value)} />
                    </Campo>
                    <Campo id="ci-depto" etiqueta="Depto." obligatorio={false}>
                      <input id="ci-depto" className="form-input" maxLength={10} value={depto} onChange={e => setDepto(e.target.value)} />
                    </Campo>
                  </div>
                </div>
              )}
            </>
          )}

          {paso === 'perfil' && (
            <div className="config-inicial__perfil">
              <div className="config-inicial__perfil-campos">
                <div className="form-group config-inicial__campo">
                  <span className="form-label form-label--required">Foto</span>
                  <div className="config-inicial__foto">
                    <span className="config-inicial__foto-circulo">
                      {foto ? <img src={foto} alt="Tu foto de perfil" /> : <span aria-hidden="true">{(m.nombre || '?')[0]}{(m.apellido || '')[0]}</span>}
                    </span>
                    <label className="btn btn--secondary btn--sm config-inicial__foto-boton" htmlFor="ci-foto">
                      {foto ? 'Cambiar foto' : 'Subir foto'}
                    </label>
                    <input id="ci-foto" className="sr-only" type="file" accept="image/*"
                      onChange={e => {
                        const archivo = e.target.files?.[0]
                        if (!archivo) return
                        fileToProfilePhoto(archivo)
                          .then(url => { setFoto(url); limpiar('foto') })
                          .catch(() => setErrores(prev => ({ ...prev, foto: 'No pudimos leer esa imagen. Probá con una foto JPG o PNG.' })))
                          .finally(() => { e.target.value = '' })
                      }} />
                  </div>
                  {errores.foto && <span className="registro-error-campo">{errores.foto}</span>}
                </div>
                <Campo id="ci-descripcion" etiqueta="Sobre vos" error={errores.descripcion} ayuda="Cómo trabajás, con qué enfoque, qué puede esperar un paciente de la primera consulta.">
                  <textarea id="ci-descripcion" className="form-input config-inicial__textarea" rows={4} maxLength={800}
                    aria-invalid={!!errores.descripcion || undefined} value={descripcion}
                    onChange={e => { setDescripcion(e.target.value); limpiar('descripcion') }} />
                </Campo>
                <div className="form-group config-inicial__campo">
                  <span className="form-label form-label--required">Tratamientos que atendés</span>
                  <Chips id="ci-tags" opciones={TRATAMIENTOS_DISPONIBLES} elegidas={tags} error={errores.tags} onCambio={l => { setTags(l); limpiar('tags') }} />
                  {errores.tags && <span className="registro-error-campo">{errores.tags}</span>}
                </div>
                <div className="form-group config-inicial__campo">
                  <span className="form-label form-label--required">A quiénes atendés</span>
                  <Chips id="ci-pacientes" opciones={PACIENTES_ATIENDE_OPCIONES} elegidas={pacientes} error={errores.pacientes} onCambio={l => { setPacientes(l); limpiar('pacientes') }} />
                  {errores.pacientes && <span className="registro-error-campo">{errores.pacientes}</span>}
                </div>
                <div className="config-inicial__fila">
                  <Campo id="ci-institucion" etiqueta="Dónde te formaste" error={errores.institucion}>
                    <input id="ci-institucion" className="form-input" placeholder="Universidad o institución" value={institucion}
                      aria-invalid={!!errores.institucion || undefined} onChange={e => { setInstitucion(e.target.value); limpiar('institucion') }} />
                  </Campo>
                  <Campo id="ci-anios" etiqueta="Años de experiencia" error={errores.anios}>
                    <input id="ci-anios" className="form-input" inputMode="numeric" maxLength={2} value={anios}
                      aria-invalid={!!errores.anios || undefined} onChange={e => { setAnios(e.target.value.replace(/\D/g, '').slice(0, 2)); limpiar('anios') }} />
                  </Campo>
                </div>
                <fieldset className="config-inicial__experiencias" id="ci-experiencia" tabIndex={-1}>
                  <legend className="form-label form-label--required">Experiencia laboral</legend>
                  {experiencias.map((x, i) => (
                    <div key={x.id} className="config-inicial__experiencia">
                      <input className="form-input" aria-label={`Lugar ${i + 1}`} placeholder="Hospital, clínica o consultorio" value={x.nombreLugar}
                        onChange={e => { setExperiencias(experiencias.map(y => y.id === x.id ? { ...y, nombreLugar: e.target.value } : y)); limpiar('experiencia') }} />
                      <div className="config-inicial__fila config-inicial__fila--anios">
                        <input className="form-input" aria-label={`Desde (año) ${i + 1}`} inputMode="numeric" maxLength={4} placeholder="Desde (año)" value={x.desde}
                          onChange={e => { setExperiencias(experiencias.map(y => y.id === x.id ? { ...y, desde: e.target.value.replace(/\D/g, '') } : y)); limpiar('experiencia') }} />
                        <input className="form-input" aria-label={`Hasta ${i + 1}`} placeholder="Hasta (o Actualidad)" value={x.hasta}
                          onChange={e => setExperiencias(experiencias.map(y => y.id === x.id ? { ...y, hasta: e.target.value } : y))} />
                      </div>
                    </div>
                  ))}
                  {errores.experiencia && <span className="registro-error-campo">{errores.experiencia}</span>}
                  <button type="button" className="config-inicial__agregar"
                    onClick={() => setExperiencias([...experiencias, { id: String(Date.now()), nombreLugar: '', desde: '', hasta: '', descripcion: '' }])}>
                    + Agregar otro lugar
                  </button>
                </fieldset>
              </div>

              <aside className="config-inicial__vista-previa" aria-label="Vista previa en el buscador">
                <p className="config-inicial__vista-previa-titulo">Así te ven en el buscador</p>
                <div className="config-inicial__tarjeta">
                  <span className="config-inicial__tarjeta-foto">
                    {foto ? <img src={foto} alt="" /> : <span aria-hidden="true">{(m.nombre || '?')[0]}{(m.apellido || '')[0]}</span>}
                  </span>
                  <p className="config-inicial__tarjeta-nombre">{m.nombre || m.name} {m.apellido}</p>
                  <p className="config-inicial__tarjeta-especialidad">{especialidad || 'Tu especialidad'}{anios ? ` · ${anios} años de experiencia` : ''}</p>
                  <p className="config-inicial__tarjeta-descripcion">{descripcion.trim() || 'Acá va lo que escribas sobre vos.'}</p>
                  {tags.length > 0 && (
                    <ul className="config-inicial__tarjeta-tags">{tags.slice(0, 4).map(t => <li key={t}>{t}</li>)}</ul>
                  )}
                </div>
              </aside>
            </div>
          )}

          {paso === 'agenda' && (
            <>
              <div className="form-group config-inicial__campo">
                <span className="form-label form-label--required">Horarios de atención</span>
                <div id="ci-horarios" className={`config-inicial__opciones${errores.horarios ? ' config-inicial__opciones--error' : ''}`} role="radiogroup" aria-label="Horarios" tabIndex={-1}>
                  {[
                    ...(horariosGuardados ? [{ id: 'guardados', nombre: 'Los que ya cargué', detalle: 'Mantener los horarios guardados en Agenda' }] : []),
                    ...PLANTILLAS.map(p => ({ id: p.id, nombre: p.nombre, detalle: p.detalle })),
                    { id: 'personalizado', nombre: 'Otros días u horarios', detalle: 'Elegí días y franja' },
                  ].map(o => (
                    <button key={o.id} type="button" role="radio" aria-checked={plantilla === o.id}
                      className={`config-inicial__opcion${plantilla === o.id ? ' config-inicial__opcion--activa' : ''}`}
                      onClick={() => { setPlantilla(o.id); limpiar('horarios') }}>
                      <span className="config-inicial__opcion-casilla config-inicial__opcion-casilla--radio" aria-hidden="true" />
                      <span>
                        <span className="config-inicial__opcion-nombre">{o.nombre}</span>
                        <span className="config-inicial__opcion-detalle">{o.detalle}</span>
                      </span>
                    </button>
                  ))}
                </div>
                {plantilla === 'personalizado' && (
                  <div className="config-inicial__personalizado">
                    <div className="config-inicial__chips" role="group" aria-label="Días">
                      {DIAS.map(d => {
                        const activo = dias.includes(d.num)
                        return (
                          <button key={d.num} type="button" aria-pressed={activo} aria-label={d.largo}
                            className={`config-inicial__chip config-inicial__chip--dia${activo ? ' config-inicial__chip--activa' : ''}`}
                            onClick={() => { setDias(activo ? dias.filter(x => x !== d.num) : [...dias, d.num].sort()); limpiar('horarios') }}>
                            {d.corto}
                          </button>
                        )
                      })}
                    </div>
                    <div className="config-inicial__fila">
                      <Campo id="ci-desde" etiqueta="Desde" obligatorio={false}>
                        <select id="ci-desde" className="form-select" value={desde} onChange={e => { setDesde(e.target.value); limpiar('horarios') }}>
                          {HORAS.map(h => <option key={h} value={h}>{h}</option>)}
                        </select>
                      </Campo>
                      <Campo id="ci-hasta" etiqueta="Hasta" obligatorio={false}>
                        <select id="ci-hasta" className="form-select" value={hasta} onChange={e => { setHasta(e.target.value); limpiar('horarios') }}>
                          {HORAS.map(h => <option key={h} value={h}>{h}</option>)}
                        </select>
                      </Campo>
                    </div>
                  </div>
                )}
                {errores.horarios && <span className="registro-error-campo">{errores.horarios}</span>}
                <span className="form-helper">Turnos de {m.duracionTurnoMinutos || 50} minutos{m.ofreceOnline && m.ofrecePresencial ? ', para online y presencial' : ''}. Lo cambiás cuando quieras en Agenda.</span>
              </div>

              {consultaGuardada ? (
                <p className="config-inicial__listo"><Check /> Consulta cargada: {consultaGuardada.label}, ${Number(consultaGuardada.price).toLocaleString('es-AR')}</p>
              ) : (
                <div className="config-inicial__fila">
                  <Campo id="ci-consultaNombre" etiqueta="Consulta" error={errores.consultaNombre}>
                    <input id="ci-consultaNombre" className="form-input" value={consultaNombre} aria-invalid={!!errores.consultaNombre || undefined}
                      onChange={e => { setConsultaNombre(e.target.value); limpiar('consultaNombre') }} />
                  </Campo>
                  <Campo id="ci-consultaPrecio" etiqueta="Precio" error={errores.consultaPrecio}>
                    <div className="config-inicial__precio">
                      <span aria-hidden="true">$</span>
                      <input id="ci-consultaPrecio" className="form-input" inputMode="numeric"
                        aria-invalid={!!errores.consultaPrecio || undefined}
                        value={consultaPrecio ? Number(consultaPrecio.replace(/\D/g, '')).toLocaleString('es-AR') : ''}
                        onChange={e => { setConsultaPrecio(e.target.value.replace(/\D/g, '')); limpiar('consultaPrecio') }} />
                    </div>
                  </Campo>
                </div>
              )}

              {mpHabilitado && (
                <div className="form-group config-inicial__campo">
                  <span className="form-label form-label--required">Cobro de las reservas</span>
                  {mpConectado ? (
                    <p className="config-inicial__listo"><Check /> Mercado Pago conectado</p>
                  ) : (
                    <button id="ci-mp" type="button" className="btn btn--secondary config-inicial__mp" onClick={onConectarMp}>Conectar Mercado Pago</button>
                  )}
                  {errores.mp && <span className="registro-error-campo">{errores.mp}</span>}
                </div>
              )}
            </>
          )}
        </div>

        <footer className="config-inicial__pie">
          {indice > 0 ? (
            <button type="button" className="btn btn--ghost" onClick={() => irA(ORDEN[indice - 1])} disabled={guardando}>Atrás</button>
          ) : <span />}
          <button type="button" className="btn btn--primary config-inicial__continuar" onClick={continuar} disabled={guardando}>
            {guardando ? 'Guardando…' : indice === ORDEN.length - 1 ? 'Terminar' : 'Continuar'}
          </button>
        </footer>
      </section>
    </div>
  )
}
