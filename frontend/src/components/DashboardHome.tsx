import React, { useState, useEffect, useMemo } from 'react'
import { Icon } from './Icon'
import AppointmentCard from './AppointmentCard'
import DocumentActions from './DocumentActions'
import ExternalEventCard from './ExternalEventCard'
import StatsOverview from './StatsOverview'
import MPConnectBanner from './MPConnectBanner'
import GoogleCalendarConnectBanner from './GoogleCalendarConnectBanner'
import DateInputDDMMYYYY from './DateInputDDMMYYYY'
import DiaAgendaModal from './DiaAgendaModal'
import AsistenciaTurno from './AsistenciaTurno'
import TurnosSinMarcar from './TurnosSinMarcar'
import { textoAsistencia } from '../constants/asistencia'
import type { Appointment, ExternalEvent, NavSection } from '../types/dashboard'

export default function DashboardHome({
  mpConnected,
  mpEnabled,
  onConnect,
  onDisconnect,
  googleConnected,
  onConnectGoogle,
  onDisconnectGoogle,
  appointments,
  allAppointments,
  externalEvents,
  availability,
  stats,
  statsPeriod,
  onStatsPeriodChange,
  onCancelAppointment,
  onUpdateAttendance,
  onRescheduleAppointment,
  onMarcarDocumentoEnviado,
  medicoInfo,
  onNavigate
}: {
  mpConnected: boolean;
  mpEnabled?: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
  googleConnected: boolean;
  onConnectGoogle: () => void;
  onDisconnectGoogle: () => void;
  appointments: Appointment[];
  allAppointments: any[];
  externalEvents: ExternalEvent[];
  availability: any[];
  stats: any;
  statsPeriod: 'DIARIO' | 'SEMANAL' | 'MENSUAL';
  onStatsPeriodChange: (periodo: 'DIARIO' | 'SEMANAL' | 'MENSUAL') => void;
  onCancelAppointment: (id: number) => void;
  onUpdateAttendance: (id: number, status: string) => Promise<void>;
  onRescheduleAppointment: (id: number, date: string, hour: string) => void;
  onMarcarDocumentoEnviado?: (id: string, archivo: { data: string; nombre: string }) => void;
  medicoInfo?: any;
  onNavigate?: (section: NavSection, state?: any) => void;
}) {
  const fullDateStr = new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const capitalizedFullDate = fullDateStr.charAt(0).toUpperCase() + fullDateStr.slice(1);

  const [calendarView, setCalendarView] = useState<'monthly' | 'weekly' | 'today'>('monthly');
  const [showInactiveSlots, setShowInactiveSlots] = useState(false);
  const [selectedAppt, setSelectedAppt] = useState<any | null>(null);
  const [diaAbierto, setDiaAbierto] = useState<string | null>(null);
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const [currentTime, setCurrentTime] = useState(new Date());
  const [isRescheduling, setIsRescheduling] = useState(false);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleHour, setRescheduleHour] = useState('09:00');

  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTime(new Date());
    }, 10000); // update every 10s
    return () => clearInterval(interval);
  }, []);

  // Pure document requests (recetas, certificados, informes — Turno.ocupaAgenda === false) have
  // no real scheduled time, just a booking timestamp, so every hour-based view (next turno, the
  // upcoming list, weekly/monthly grid cells, day min/max bounds) must exclude them — otherwise
  // they'd visually occupy a real calendar slot next to actually-scheduled turnos. They're
  // surfaced separately below via documentAppointments instead.
  // La API manda `hour` sin minutos ("10"); la hora completa viene en `horaInicio` ("10:30").
  const turnosConHora = useMemo(
    () => (allAppointments || []).map(a => ({ ...a, hour: a.horaInicio || a.hour })),
    [allAppointments]
  )
  const scheduledAppointments = useMemo(
    () => turnosConHora.filter(a => a.ocupaAgenda !== false),
    [turnosConHora]
  )
  const documentAppointments = useMemo(
    () => (allAppointments || []).filter(a => a.ocupaAgenda === false && a.status !== 'cancelled'),
    [allAppointments]
  )

  // Un turno de hoy sigue a mano (con su botón de Meet) hasta que termina, no hasta que empieza.
  const duracionTurno = medicoInfo?.duracionTurnoMinutos ?? 45;
  const noTermino = (hora: string, ahora: Date) => {
    const [h, m] = hora.split(':').map(Number);
    return h * 60 + (m || 0) + duracionTurno > ahora.getHours() * 60 + ahora.getMinutes();
  };

  // Find the next active/confirmed appointment closest to now
  const nextAppt = useMemo(() => {
    if (!scheduledAppointments || scheduledAppointments.length === 0) return null;
    const now = currentTime;
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const todayStr = `${year}-${month}-${day}`;

    const upcoming = scheduledAppointments
      .filter(a => a.status !== 'completed' && a.status !== 'cancelled' && a.attendanceStatus !== 'AUSENTE' && a.attendanceStatus !== 'COMPLETADA')
      .sort((a, b) => {
        const dateDiff = a.fecha.localeCompare(b.fecha);
        if (dateDiff !== 0) return dateDiff;
        return a.hour.localeCompare(b.hour);
      });

    return upcoming.find(a => {
      if (a.fecha === todayStr) return noTermino(a.hour, now);
      return a.fecha > todayStr;
    }) || upcoming[0];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scheduledAppointments, currentTime, duracionTurno]);

  const todayDateStr = (() => {
    const now = currentTime;
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  })();

  // Every turno/event from right now onward — not limited to today, so a médico with nothing
  // left today but a turno tomorrow morning still sees it in "Próximos Eventos" instead of an
  // empty "no more sessions today" message.
  const upcomingAppointments = useMemo(() => {
    if (!scheduledAppointments) return [];
    return scheduledAppointments
      .filter(a => {
        if (a.status === 'cancelled' || a.status === 'completed') return false;
        if (a.attendanceStatus === 'AUSENTE' || a.attendanceStatus === 'COMPLETADA') return false;
        if (a.fecha > todayDateStr) return true;
        if (a.fecha < todayDateStr) return false;
        return noTermino(a.hour, currentTime);
      })
      .sort((a, b) => a.fecha === b.fecha ? a.hour.localeCompare(b.hour) : a.fecha.localeCompare(b.fecha));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scheduledAppointments, currentTime, todayDateStr, duracionTurno]);

  const upcomingExternalEvents = useMemo(() => {
    if (!externalEvents) return [];
    return externalEvents
      .filter(e => e.fecha >= todayDateStr)
      .sort((a, b) => a.fecha === b.fecha ? (a.hour || '').localeCompare(b.hour || '') : a.fecha.localeCompare(b.fecha));
  }, [externalEvents, todayDateStr]);

  // "Próximos Eventos": turnos + personal Google Calendar events, merged into one chronological
  // list and capped so it can't grow unbounded once it spans multiple days — paginated below,
  // 5 at a time, instead of just truncating the list with no way to see the rest.
  const upcomingCombinedEvents = useMemo(() => {
    const turnoItems = upcomingAppointments.map(a => ({ kind: 'turno' as const, sortKey: `${a.fecha} ${a.hour}`, data: a }));
    const externalItems = upcomingExternalEvents.map(e => ({ kind: 'external' as const, sortKey: `${e.fecha} ${e.allDay ? '00:00' : e.hour}`, data: e }));
    return [...turnoItems, ...externalItems].sort((a, b) => a.sortKey.localeCompare(b.sortKey)).slice(0, 50);
  }, [upcomingAppointments, upcomingExternalEvents]);

  const eventsPerPage = 5;
  const [eventsPage, setEventsPage] = useState(1);
  const eventsTotalPages = Math.max(1, Math.ceil(upcomingCombinedEvents.length / eventsPerPage));
  const eventsValidPage = Math.min(eventsPage, eventsTotalPages);
  const eventsStartIndex = (eventsValidPage - 1) * eventsPerPage;
  const paginatedUpcomingEvents = upcomingCombinedEvents.slice(eventsStartIndex, eventsStartIndex + eventsPerPage);

  // "Hoy" / "Mañana" / "DD/MM" — lets the compact "Próximos Eventos" rows stay unambiguous now
  // that the list can span more than one day.
  const relativeDayLabel = (fecha: string) => {
    if (fecha === todayDateStr) return 'Hoy';
    const tomorrow = new Date(currentTime);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
    if (fecha === tomorrowStr) return 'Mañana';
    const parts = fecha.split('-');
    return parts.length === 3 ? `${parts[2]}/${parts[1]}` : fecha;
  };

  const formatDate = (dateStr: string) => {
    if (!dateStr) return '';
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return dateStr;
  };

  const getCountdownString = (appt: any) => {
    if (!appt || !appt.fecha || !appt.hour) return '';
    const parts = appt.fecha.split('-');
    const hourParts = appt.hour.split(':');
    const target = new Date(
      parseInt(parts[0]),
      parseInt(parts[1]) - 1,
      parseInt(parts[2]),
      parseInt(hourParts[0]),
      parseInt(hourParts[1] || '0')
    );
    const diffMs = target.getTime() - currentTime.getTime();
    if (diffMs <= 0) return 'Ahora';
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 60) return `En ${diffMins} min`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `En ${diffHours} hs`;
    const diffDays = Math.floor(diffHours / 24);
    return `En ${diffDays} días`;
  };

  const getDayOfWeek = (dateStr: string) => {
    if (!dateStr) return -1;
    const parts = dateStr.split('-');
    if (parts.length !== 3) return -1;
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    const day = d.getDay();
    return day === 0 ? 7 : day; // Map Sunday to 7
  };

  const isSlotAvailable = (dayNum: number, time: string) => {
    return availability.some(av => av.diaSemana === dayNum && av.horaInicio.startsWith(time.substring(0, 5)) && av.activo);
  };

  // Navigations for the trimodal view
  const handlePrevPeriod = () => {
    setCurrentDate(prev => {
      const d = new Date(prev);
      if (calendarView === 'monthly') {
        // Pin the day to 1 before shifting months — otherwise JS rolls the date into the
        // following month whenever the target month has fewer days than the current day-of-month
        // (e.g. May 31st minus one month lands on July 1st instead of April), which made "previous
        // month" intermittently skip or get stuck depending on which day of the month it was.
        d.setDate(1);
        d.setMonth(d.getMonth() - 1);
      } else if (calendarView === 'weekly') {
        d.setDate(d.getDate() - 7);
      } else {
        d.setDate(d.getDate() - 1);
      }
      return d;
    });
  };

  const handleNextPeriod = () => {
    setCurrentDate(prev => {
      const d = new Date(prev);
      if (calendarView === 'monthly') {
        d.setDate(1);
        d.setMonth(d.getMonth() + 1);
      } else if (calendarView === 'weekly') {
        d.setDate(d.getDate() + 7);
      } else {
        d.setDate(d.getDate() + 1);
      }
      return d;
    });
  };

  const getPeriodLabel = () => {
    if (calendarView === 'monthly') {
      return currentDate.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' }).toUpperCase();
    } else if (calendarView === 'weekly') {
      const day = currentDate.getDay();
      const diff = currentDate.getDate() - day + (day === 0 ? -6 : 1);
      const monday = new Date(currentDate.getFullYear(), currentDate.getMonth(), diff);
      const friday = new Date(monday);
      friday.setDate(monday.getDate() + 4);
      return `${monday.getDate()} ${monday.toLocaleDateString('es-AR', { month: 'short' })} — ${friday.getDate()} ${friday.toLocaleDateString('es-AR', { month: 'short' })} ${friday.getFullYear()}`;
    } else {
      return currentDate.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'short' }).toUpperCase();
    }
  };

  // Rescheduled appointments date calculations (weekly grid view)
  const currentWeekMonday = useMemo(() => {
    const d = new Date(currentDate);
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    return new Date(d.getFullYear(), d.getMonth(), diff);
  }, [currentDate]);

  const weekdays = [
    { name: 'Lunes', abbr: 'Lun', num: 1 },
    { name: 'Martes', abbr: 'Mar', num: 2 },
    { name: 'Miércoles', abbr: 'Mié', num: 3 },
    { name: 'Jueves', abbr: 'Jue', num: 4 },
    { name: 'Viernes', abbr: 'Vie', num: 5 },
    { name: 'Sábado', abbr: 'Sáb', num: 6 },
    { name: 'Domingo', abbr: 'Dom', num: 7 },
  ];

  const weekdaysWithDates = useMemo(() => {
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    return weekdays.map((day, idx) => {
      const cellDate = new Date(currentWeekMonday);
      cellDate.setDate(currentWeekMonday.getDate() + idx);
      const year = cellDate.getFullYear();
      const month = String(cellDate.getMonth() + 1).padStart(2, '0');
      const dateNum = String(cellDate.getDate()).padStart(2, '0');
      const dateStr = `${year}-${month}-${dateNum}`;
      return {
        ...day,
        dateStr,
        dayNum: cellDate.getDate(),
        monthNum: cellDate.getMonth() + 1,
        isToday: dateStr === todayStr,
        label: `${day.abbr} ${cellDate.getDate()}/${cellDate.getMonth() + 1}`
      };
    });
  }, [currentWeekMonday]);

  // Dynamic slot height helper
  const getDynamicSlots = () => {
    let minHour = 9;
    let maxHour = 18;

    if (availability && availability.length > 0) {
      const activeAvailabilities = availability.filter(av => av.activo);
      if (activeAvailabilities.length > 0) {
        const startHours = activeAvailabilities.map(av => parseInt(av.horaInicio.split(':')[0]));
        const endHours = activeAvailabilities.map(av => parseInt(av.horaFin.split(':')[0]));

        minHour = Math.min(...startHours);
        maxHour = Math.max(...endHours);
      }
    }

    // A real turno or personal event booked outside the médico's configured availability
    // window (rescheduled by hand, or the availability got narrowed after the turno was booked)
    // still needs a row — otherwise it has nowhere to render and silently disappears from the
    // Semanal grid even though it's a real, active appointment.
    const bookedHours = [
      ...scheduledAppointments.filter(a => a.status !== 'cancelled').map(a => parseInt(a.hour)),
      ...externalEvents.filter(e => !e.allDay).map(e => parseInt(e.hour)),
    ].filter(h => !isNaN(h));

    if (bookedHours.length > 0) {
      minHour = Math.min(minHour, ...bookedHours);
      maxHour = Math.max(maxHour, Math.max(...bookedHours) + 1);
    }

    const slots = [];
    for (let h = minHour; h < maxHour; h++) {
      slots.push(`${String(h).padStart(2, '0')}:00`);
    }
    return slots.length > 0 ? slots : ['09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00'];
  };

  const baseSlots = getDynamicSlots();

  // Monthly days array (35 cells)
  const monthDays = useMemo(() => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const firstDayOfMonth = new Date(year, month, 1);
    const startDayOfWeek = firstDayOfMonth.getDay();
    const startOffset = startDayOfWeek === 0 ? 6 : startDayOfWeek - 1; // offset to Monday

    const startDate = new Date(year, month, 1);
    startDate.setDate(startDate.getDate() - startOffset);

    const days = [];
    for (let i = 0; i < 35; i++) {
      const d = new Date(startDate);
      d.setDate(startDate.getDate() + i);
      days.push(d);
    }
    return days;
  }, [currentDate]);

  // Label for the day currently navigated to in Diario view — distinct from capitalizedFullDate
  // (always "today"), since the ‹ › controls above let the médico move to other days.
  const selectedDayLabel = (() => {
    const s = currentDate.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  })();

  // Appointments for the selected day in Diario view — intentionally the full allAppointments
  // (not scheduledAppointments): this is a plain card list, not an hour-bucketed grid, so
  // document-only requests belong here too — AppointmentCard renders them without a fake hour.
  const selectedDayStr = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}-${String(currentDate.getDate()).padStart(2, '0')}`;
  const dayAppointments = turnosConHora.filter(a => a.fecha === selectedDayStr && a.status !== 'cancelled');
  const dayExternalEvents = externalEvents.filter(e => e.fecha === selectedDayStr);

  return (
    <>
      <div className="dashboard-home-greeting">
        <div>
          <h1>Hola, {medicoInfo?.name ? medicoInfo.name : 'Doctor/a'}</h1>
          <p>Este es el resumen de tu consultorio hoy</p>
        </div>
        <div className="dashboard-home-date-pill">{capitalizedFullDate}</div>
      </div>

      {(mpConnected || googleConnected) && (
        <div className="inicio-estados">
          {mpConnected && (
            <div className="dashboard-home-status-strip">
              <span className="dashboard-home-status-dot" />
              Mercado Pago conectado — tus próximos cobros se liquidan automáticamente cada semana.
            </div>
          )}
          {googleConnected && (
            <div className="dashboard-home-status-strip">
              <span className="dashboard-home-status-dot" />
              Google Calendar conectado — tus videollamadas generan un Meet real automáticamente.
            </div>
          )}
        </div>
      )}

      {(!mpConnected || !googleConnected) && (
        <div className="inicio-integraciones">
          {!mpConnected && (
            <MPConnectBanner connected={mpConnected} onConnect={onConnect} onDisconnect={onDisconnect} />
          )}
          {!googleConnected && (
            <GoogleCalendarConnectBanner connected={googleConnected} onConnect={onConnectGoogle} onDisconnect={onDisconnectGoogle} />
          )}
        </div>
      )}

      {nextAppt && (
        <div className="card proximo-turno">
          <div className="proximo-turno__cabecera">
            <h2 className="proximo-turno__titulo">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" width="16" height="16" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
              Próximo Turno Programado
            </h2>
            <div className="pildora pildora--azul">
              {getCountdownString(nextAppt)}
            </div>
          </div>

          <div className="proximo-turno__cuerpo">
            <div>
              <p className="proximo-turno__paciente">
                {nextAppt.patientName}
              </p>
              <div className="proximo-turno__datos">
                <span>
                  <Icon.CalendarSmall size={14} /> <strong>Fecha:</strong> {formatDate(nextAppt.fecha)}
                </span>
                <span>
                  <Icon.Clock size={14} /> <strong>Horario:</strong> {nextAppt.hour} hs
                </span>
                <span>
                  <Icon.Stethoscope size={14} /> <strong>Modalidad:</strong> {(nextAppt.modalidad ? nextAppt.modalidad === 'ONLINE' : !!nextAppt.meetLink) ? 'Online' : 'Presencial'}
                </span>
              </div>
              <div className="proximo-turno__asistencia">
                <span>Asistencia:</span>
                <span className={`pildora ${nextAppt.attendanceStatus === 'LLEGO' ? 'pildora--verde' : nextAppt.attendanceStatus === 'AUSENTE' ? 'pildora--rojo' : nextAppt.attendanceStatus === 'COMPLETADA' ? 'pildora--azul' : 'pildora--gris'}`}>
                  {textoAsistencia(nextAppt.attendanceStatus)}
                </span>
              </div>
            </div>

            <div className="proximo-turno__acciones">
              {(nextAppt.modalidad ? nextAppt.modalidad === 'ONLINE' : !!nextAppt.meetLink) && nextAppt.meetLink && nextAppt.status === 'confirmed' && (
                <a
                  href={nextAppt.meetLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn--primary"
                  id="btn-next-meet"
                >
                  <Icon.Video />
                  Unirse al Meet
                </a>
              )}
              <button 
                onClick={() => setSelectedAppt(nextAppt)}
                className="btn btn--secondary"
              >
                Ficha de Turno
              </button>
            </div>
          </div>
        </div>
      )}

      <TurnosSinMarcar turnos={turnosConHora} ahora={currentTime} duracionMinutos={duracionTurno} onMarcar={onUpdateAttendance} />

      <StatsOverview stats={stats} period={statsPeriod} onPeriodChange={onStatsPeriodChange} />

      <div className="dashboard-home-maingrid">
      <div className="card dashboard-home-cal-panel">
        <div className="card__header card__header--envolver">
          <div>
            <h2 className="card__title inicio-cal__titulo">
              <span>
                {calendarView === 'monthly' ? 'Calendario Mensual' : calendarView === 'weekly' ? 'Calendario Semanal' : 'Sesiones del Día'}
              </span>
              <div className="dashboard-home-month-nav">
                <button onClick={handlePrevPeriod} aria-label="Período anterior">‹</button>
                <span>{getPeriodLabel()}</span>
                <button onClick={handleNextPeriod} aria-label="Período siguiente">›</button>
              </div>
            </h2>
            <p className="card__subtitle">
              {calendarView === 'monthly'
                ? 'Vista de distribución de turnos mensual'
                : calendarView === 'weekly'
                  ? 'Cronograma de turnos por día y horario'
                  : `${selectedDayLabel} · ${dayAppointments.length} sesiones programadas${dayExternalEvents.length ? ` · ${dayExternalEvents.length} eventos personales` : ''}`
              }
            </p>
          </div>

          <div className="inicio-cal__controles">
            {calendarView === 'weekly' && (
              <button
                onClick={() => setShowInactiveSlots(!showInactiveSlots)}
                className={`btn btn--sm ${showInactiveSlots ? 'btn--secondary' : 'btn--ghost'}`}
                aria-pressed={showInactiveSlots}
              >
                {showInactiveSlots ? <Icon.EyeOff /> : <Icon.Eye />}
                {showInactiveSlots ? 'Ocultar no laborables' : 'Ver inactivos'}
              </button>
            )}
            <div className="dashboard-home-seg">
              <button
                type="button"
                onClick={() => setCalendarView('monthly')}
                className={calendarView === 'monthly' ? 'active' : ''}
                aria-pressed={calendarView === 'monthly'}
              >
                Mensual
              </button>
              <button
                type="button"
                onClick={() => setCalendarView('weekly')}
                className={calendarView === 'weekly' ? 'active' : ''}
                aria-pressed={calendarView === 'weekly'}
              >
                Semanal
              </button>
              <button
                type="button"
                onClick={() => setCalendarView('today')}
                className={calendarView === 'today' ? 'active' : ''}
                aria-pressed={calendarView === 'today'}
              >
                Diario
              </button>
            </div>
          </div>
        </div>

        {calendarView === 'today' ? (
          dayAppointments.length === 0 && dayExternalEvents.length === 0 ? (
            <p className="inicio-vacio">
              No tenés sesiones programadas para este día.
            </p>
          ) : (
            <ul className="appointment-list" role="list" aria-label="Sesiones de hoy">
              {dayAppointments.map((appt) => (
                <AppointmentCard key={appt.id} appt={appt} onCancel={(id) => onCancelAppointment(Number(id))} onNavigate={onNavigate} onMarcarDocumentoEnviado={onMarcarDocumentoEnviado} />
              ))}
              {dayExternalEvents.map((event) => (
                <ExternalEventCard key={event.id} event={event} />
              ))}
            </ul>
          )
        ) : calendarView === 'weekly' ? (
          /* Weekly Calendar Matrix Grid — identical design system, grid gap, and background colors as Monthly view */
          <div className="semana">
            <div className="semana__grilla">
              {/* Corner Header */}
              <div className="semana__cabecera">
                HORA
              </div>

              {/* Day Headers (7 Days: Lun - Dom) */}
              {weekdaysWithDates.map((day) => (
                <div key={day.num} className="semana__cabecera semana__cabecera--dia">
                  <span>{day.abbr}</span>
                  <div className={`semana__fecha${day.isToday ? ' semana__fecha--hoy' : ''}`}>
                    {day.dayNum}/{day.monthNum}
                  </div>
                </div>
              ))}

              {/* Rows by hour */}
              {baseSlots.filter((slot) => {
                if (showInactiveSlots) return true;
                const slotHour = parseInt(slot.split(':')[0]);
                const hasActiveAvailability = weekdays.some((day) => isSlotAvailable(day.num, slot));
                const hasAppointment = scheduledAppointments.some((a) => {
                  const apptHour = parseInt(a.hour);
                  return weekdaysWithDates.some(d => d.dateStr === a.fecha) && apptHour === slotHour && a.status !== 'cancelled';
                });
                const hasExternalEvent = externalEvents.some((e) => {
                  if (e.allDay) return false;
                  const eventHour = parseInt(e.hour);
                  return weekdaysWithDates.some(d => d.dateStr === e.fecha) && eventHour === slotHour;
                });
                return hasActiveAvailability || hasAppointment || hasExternalEvent;
              }).map((slot) => {
                const slotHour = parseInt(slot.split(':')[0]);
                return (
                  <React.Fragment key={slot}>
                    {/* Hour Label Column */}
                    <div className="semana__hora">
                      {slot} hs
                    </div>

                    {/* Day Columns for this hour */}
                    {weekdaysWithDates.map((day) => {
                      // Multiple turnos can fall within the same clock hour (the médico's
                      // appointments are booked in 45-minute blocks, so e.g. 09:00 and 09:45
                      // both land in the "09:00" row) — filter (not find) so a second turno in
                      // the same hour isn't silently hidden behind the first one.
                      const apptsInCell = scheduledAppointments.filter(a => {
                        const apptHour = parseInt(a.hour);
                        return a.fecha === day.dateStr && apptHour === slotHour && a.status !== 'cancelled';
                      }).sort((a, b) => (a.horaInicio || '').localeCompare(b.horaInicio || ''));
                      const externalEvent = externalEvents.find(e => {
                        if (e.allDay) return false;
                        const eventHour = parseInt(e.hour);
                        return e.fecha === day.dateStr && eventHour === slotHour;
                      });
                      const isActive = isSlotAvailable(day.num, slot);
                      const isCellVisible = apptsInCell.length > 0 || externalEvent || isActive || showInactiveSlots;

                      return (
                        <div key={day.num} className={`semana__celda${day.isToday ? ' semana__celda--hoy' : ''}${apptsInCell.length > 1 ? ' semana__celda--varios' : ''}${isCellVisible ? '' : ' semana__celda--apagada'}`}>
                          {externalEvent && (
                            <div className="semana__evento">
                              <Icon.CalendarSmall size={12} /> {externalEvent.title}
                            </div>
                          )}
                          {apptsInCell.length > 0 ? apptsInCell.map((appt) => (
                            <div
                              key={appt.id}
                              onClick={() => setSelectedAppt(appt)}
                              className={`semana__turno semana__turno--${appt.status === 'confirmed' ? 'turno' : appt.status === 'completed' ? 'completado' : 'pendiente'}`}
                            >
                              <div className="semana__turno-fila">
                                <span className="semana__turno-nombre">
                                  {appt.horaInicio ? `${appt.horaInicio} · ` : ''}{appt.patientName}
                                </span>
                                {appt.meetUrl && (
                                  <span title="Videollamada Google Meet" className="semana__meet"><Icon.Video size={12} /></span>
                                )}
                              </div>
                              {appt.attendanceStatus && appt.attendanceStatus !== 'ESPERANDO' && (
                                <div className={`semana__asistencia${appt.attendanceStatus === 'AUSENTE' ? ' semana__asistencia--ausente' : appt.attendanceStatus === 'COMPLETADA' ? ' semana__asistencia--terminado' : ''}`}>
                                  <span className="semana__asistencia-icono">{appt.attendanceStatus === 'LLEGO' ? <Icon.User size={12} /> : appt.attendanceStatus === 'AUSENTE' ? <Icon.X size={12} /> : <Icon.Check size={12} />}</span>
                                  {textoAsistencia(appt.attendanceStatus)}
                                </div>
                              )}
                            </div>
                          )) : isActive ? (
                            <div className="semana__libre">
                              Disponible
                            </div>
                          ) : (
                            <div className="semana__nada">
                              —
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        ) : (
          /* Monthly Calendar Grid — spans 100% of container on desktop */
          <div className="mes">
            <div className="mes__grilla">
              {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((dName) => (
                <div key={dName} className="mes__dia-semana">
                  {dName}
                </div>
              ))}
              {monthDays.map((d, index) => {
                const isCurrentMonth = d.getMonth() === currentDate.getMonth();
                const isToday = d.toDateString() === new Date().toDateString();
                const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                const dayAppts = scheduledAppointments.filter(a => a.fecha === dateStr && a.status !== 'cancelled');
                const dayExternalEvts = externalEvents.filter(e => e.fecha === dateStr);
                const dayItemsTotal = dayAppts.length + dayExternalEvts.length;

                const etiqueta = `${d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })}: ${
                  dayItemsTotal === 0 ? 'sin turnos' : [
                    dayAppts.length > 0 && `${dayAppts.length} ${dayAppts.length === 1 ? 'turno' : 'turnos'}`,
                    dayExternalEvts.length > 0 && `${dayExternalEvts.length} ${dayExternalEvts.length === 1 ? 'evento' : 'eventos'}`,
                  ].filter(Boolean).join(' y ')}`;
                const marcas = [
                  ...dayAppts.map(a => ({ id: `t-${a.id}`, tono: a.status === 'pending' ? 'pendiente' : a.status === 'completed' ? 'completado' : 'turno' })),
                  ...dayExternalEvts.map(e => ({ id: `e-${e.id}`, tono: 'evento' })),
                ];

                return (
                  <button
                    key={index}
                    type="button"
                    className={`mes-dia${isToday ? ' mes-dia--hoy' : ''}${isCurrentMonth ? '' : ' mes-dia--fuera'}`}
                    aria-label={etiqueta}
                    onClick={() => setDiaAbierto(dateStr)}
                  >
                    <span className="mes-dia__numero">{d.getDate()}</span>
                    {marcas.length > 0 && (
                      <span className="mes-dia__marcas" aria-hidden="true">
                        {marcas.slice(0, 4).map(m => <span key={m.id} className={`mes-dia__marca mes-dia__marca--${m.tono}`} />)}
                        {marcas.length > 4 && <span className="mes-dia__mas">+{marcas.length - 4}</span>}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="card dashboard-home-acciones">
        <div className="card__header">
          <h2 className="card__title">Acciones rápidas</h2>
        </div>
        <div className="dashboard-home-quick-actions">
          <button className="dashboard-home-qa-btn" onClick={() => onNavigate?.('agenda')}>
            <span className="dashboard-home-qa-icon"><Icon.Calendar /></span>
            <span className="dashboard-home-qa-label">Nuevo turno</span>
          </button>
          <button className="dashboard-home-qa-btn" onClick={() => onNavigate?.('patients')}>
            <span className="dashboard-home-qa-icon"><Icon.MessageCircle /></span>
            <span className="dashboard-home-qa-label">Ver mensajes</span>
          </button>
          <button className="dashboard-home-qa-btn" onClick={() => onNavigate?.('prescriptions')}>
            <span className="dashboard-home-qa-icon"><Icon.Prescription /></span>
            <span className="dashboard-home-qa-label">Emitir receta</span>
          </button>
          <button className="dashboard-home-qa-btn" onClick={() => onNavigate?.('clinical-history')}>
            <span className="dashboard-home-qa-icon"><Icon.ClinicalRecord /></span>
            <span className="dashboard-home-qa-label">Historia clínica</span>
          </button>
        </div>
      </div>

      <div className="card dashboard-home-eventos">
        <div className="card__header">
          <div>
            <h2 className="card__title">Próximos Eventos</h2>
            <p className="card__subtitle">Tus próximas sesiones y eventos</p>
          </div>
        </div>
        {upcomingCombinedEvents.length === 0 ? (
          <p className="inicio-vacio">
            No tenés sesiones ni eventos próximos programados.
          </p>
        ) : (
          <>
            <ul className="appointment-list appointment-list--compact" role="list" aria-label="Próximos eventos">
              {paginatedUpcomingEvents.map((item) => (
                item.kind === 'turno'
                  ? <AppointmentCard key={`turno-${item.data.id}`} appt={item.data} compact dateLabel={relativeDayLabel(item.data.fecha)} />
                  : <ExternalEventCard key={`gcal-${item.data.id}`} event={item.data} compact dateLabel={relativeDayLabel(item.data.fecha)} />
              ))}
            </ul>
            {eventsTotalPages > 1 && (
              <div className="paginador">
                <button
                  type="button"
                  onClick={() => setEventsPage(p => Math.max(1, p - 1))}
                  disabled={eventsValidPage === 1}
                  className="btn btn--ghost btn--sm"
                >
                  ◀ Anterior
                </button>
                <span className="paginador__estado">
                  Página {eventsValidPage} de {eventsTotalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setEventsPage(p => Math.min(eventsTotalPages, p + 1))}
                  disabled={eventsValidPage === eventsTotalPages}
                  className="btn btn--ghost btn--sm"
                >
                  Siguiente ▶
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {documentAppointments.length > 0 && (
        <div className="card">
          <div className="card__header">
            <div>
              <h2 className="card__title">Documentos solicitados</h2>
              <p className="card__subtitle">Recetas, certificados e informes pendientes de entregar</p>
            </div>
          </div>
          <ul className="appointment-list appointment-list--compact documentos-lista" role="list" aria-label="Documentos solicitados">
            {documentAppointments.map((appt) => (
              <AppointmentCard key={`doc-${appt.id}`} appt={appt} compact onMarcarDocumentoEnviado={onMarcarDocumentoEnviado} onNavigate={onNavigate} />
            ))}
          </ul>
        </div>
      )}
      </div>

      {diaAbierto && (
        <DiaAgendaModal
          fecha={diaAbierto}
          turnos={scheduledAppointments.filter(a => a.fecha === diaAbierto && a.status !== 'cancelled')}
          eventos={externalEvents.filter(e => e.fecha === diaAbierto)}
          onCerrar={() => setDiaAbierto(null)}
          onVerTurno={(t) => { setDiaAbierto(null); setSelectedAppt(t); }}
          onVerDia={() => {
            const [a, m, d] = diaAbierto.split('-').map(Number);
            setCurrentDate(new Date(a, m - 1, d));
            setCalendarView('today');
            setDiaAbierto(null);
          }}
          onNuevoTurno={onNavigate ? () => { setDiaAbierto(null); onNavigate('agenda'); } : undefined}
        />
      )}

      {/* Appointment Detail Popup Modal */}
      {selectedAppt && (
        <div className="dialogo-fondo dialogo-fondo--hoja">
          <div className="hoja" role="dialog" aria-modal="true" aria-labelledby="ficha-turno-titulo">
            {/* Header */}
            <div className="hoja__cabecera">
              <div>
                <h3 className="hoja__titulo" id="ficha-turno-titulo">
                  Detalle del Turno #{selectedAppt.id}
                </h3>
                <div className="hoja__subtitulo">
                  <span>
                    {selectedAppt.ocupaAgenda === false
                      ? `Solicitado el ${formatDate(selectedAppt.fecha)}`
                      : `Turno del ${formatDate(selectedAppt.fecha)} a las ${selectedAppt.hour} hs`}
                  </span>
                  {selectedAppt.modalidad && (
                    <span className={`pildora ${selectedAppt.modalidad === 'ONLINE' ? 'pildora--azul' : 'pildora--violeta'}`}>
                      {selectedAppt.modalidad === 'ONLINE' ? <Icon.Video size={11} /> : <Icon.Building size={11} />}
                      {selectedAppt.modalidad === 'ONLINE' ? 'Online' : 'Presencial'}
                    </span>
                  )}
                </div>
              </div>
              <button
                onClick={() => {
                  setSelectedAppt(null);
                  setIsRescheduling(false);
                }}
                className="hoja__cerrar"
                aria-label="Cerrar"
              >
                &times;
              </button>
            </div>

            {/* Content */}
            <div className="hoja__cuerpo">
              {/* Patient info block */}
              <div>
                <label className="ficha__seccion">
                  Información del Paciente
                </label>
                <div className="turno-modal-grid ficha__caja">
                  <div>
                    <label className="ficha__etiqueta">Nombre Completo</label>
                    <span className="ficha__valor ficha__valor--fuerte">
                      {selectedAppt.patientName}
                    </span>
                  </div>
                  <div>
                    <label className="ficha__etiqueta">Email</label>
                    <span className="ficha__valor">
                      {selectedAppt.patientInfo?.email || '-'}
                    </span>
                  </div>
                  <div>
                    <label className="ficha__etiqueta">DNI</label>
                    <span className="ficha__valor">
                      {selectedAppt.patientInfo?.dni || selectedAppt.patientInfo?.numeroDocumento || '-'}
                    </span>
                  </div>
                  <div>
                    <label className="ficha__etiqueta">Dato de Contacto</label>
                    <span className="ficha__valor">
                      {selectedAppt.patientInfo?.telefono || '-'}
                    </span>
                  </div>
                </div>
              </div>

              {selectedAppt.ocupaAgenda !== false && (selectedAppt.status === 'confirmed' || selectedAppt.status === 'completed') && (
                <AsistenciaTurno
                  key={selectedAppt.id}
                  turno={selectedAppt}
                  ahora={currentTime}
                  onMarcar={async (asistencia) => {
                    await onUpdateAttendance(selectedAppt.id, asistencia);
                    // La ficha muestra una copia del turno. Si mientras guardaba se abrió otra, no se toca.
                    setSelectedAppt((actual: typeof selectedAppt) => actual?.id === selectedAppt.id ? { ...actual, attendanceStatus: asistencia } : actual);
                  }}
                />
              )}

              {/* Same document actions as the "Documentos solicitados" card (DocumentActions) —
                  the médico needs to be able to act from here too, not just from the list. */}
              {selectedAppt.ocupaAgenda === false && selectedAppt.status === 'confirmed' && (
                <div>
                  <label className="ficha__seccion">
                    Documento
                  </label>
                  <div className="ficha__caja">
                    <DocumentActions appt={selectedAppt} onMarcarDocumentoEnviado={onMarcarDocumentoEnviado} onNavigate={onNavigate} />
                  </div>
                </div>
              )}

              {/* Cobertura / Obra Social details */}
              <div>
                <label className="ficha__seccion">
                  Detalles de Cobertura
                </label>
                <div className="turno-modal-grid ficha__caja">
                  <div>
                    <label className="ficha__etiqueta">Obra Social</label>
                    <span className="ficha__valor ficha__valor--fuerte">{selectedAppt.patientInfo?.obraSocial || 'Particular'}</span>
                  </div>
                  <div>
                    <label className="ficha__etiqueta">Plan</label>
                    <span className="ficha__valor ficha__valor--fuerte">{selectedAppt.patientInfo?.credencial?.plan || '-'}</span>
                  </div>
                  {selectedAppt.metadataAfiliado && (
                    <div className="ficha__ancho">
                      <label className="ficha__etiqueta">N° de Afiliado Obra Social</label>
                      <span className="ficha__valor ficha__valor--fuerte">{selectedAppt.metadataAfiliado}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Cartel de Datos Incompletos para el Profesional / Psiquiatra */}
              {(() => {
                const p = selectedAppt.patientInfo;
                const missing: string[] = [];
                if (!p?.dni && !p?.numeroDocumento) missing.push('DNI / Documento');
                if (!p?.fechaNacimiento) missing.push('Fecha de Nacimiento');
                if (!p?.telefono) missing.push('Teléfono');
                if (!p?.direccion) missing.push('Dirección');
                if (p?.obraSocial && p.obraSocial.toLowerCase() !== 'particular' && !selectedAppt.metadataAfiliado && (!p.numAfiliado || p.numAfiliado === 'N/A')) {
                  missing.push('N° de Afiliado');
                }
                if (missing.length === 0) return null;
                return (
                  <div className="aviso-panel aviso-panel--ambar aviso-panel--arriba" role="status">
                    <div className="aviso-panel__icono">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="16" height="16" aria-hidden="true">
                        <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                        <line x1="12" y1="9" x2="12" y2="13" />
                        <line x1="12" y1="17" x2="12.01" y2="17" />
                      </svg>
                    </div>
                    <div>
                      <strong className="aviso-panel__titulo">
                        Datos Incompletos del Paciente
                      </strong>
                      <span>El perfil del paciente requiere completar los siguientes campos: <strong>{missing.join(', ')}</strong>.</span>
                    </div>
                  </div>
                );
              })()}

              {/* Reschedule Section */}
              <div className="reprogramar">
                <div className="reprogramar__fila">
                  <label className="ficha__seccion">
                    Reprogramar Consulta
                  </label>
                  <button 
                    onClick={() => {
                      setIsRescheduling(!isRescheduling);
                      setRescheduleDate(selectedAppt.fecha || '');
                      setRescheduleHour(selectedAppt.hour || '09:00');
                    }}
                    className="enlace-boton"
                  >
                    {isRescheduling ? 'Cancelar' : 'Modificar fecha/hora'}
                  </button>
                </div>

                {isRescheduling && (
                  <div className="turno-modal-reschedule-grid ficha__caja">
                    <div>
                      <label className="ficha__etiqueta">Nueva Fecha (DD/MM/AAAA)</label>
                      <DateInputDDMMYYYY
                        value={rescheduleDate}
                        onChange={setRescheduleDate}
                        className="form-input"
                      />
                    </div>
                    <div>
                      <label className="ficha__etiqueta">Hora</label>
                      <select
                        value={rescheduleHour}
                        onChange={(e) => setRescheduleHour(e.target.value)}
                        className="form-select"
                      >
                        {/* La hora actual del turno siempre está, aunque no sea en punto. */}
                        {[...new Set([selectedAppt.hour, ...baseSlots])].sort().map(slot => (
                          <option key={slot} value={slot}>{slot} hs</option>
                        ))}
                      </select>
                    </div>
                    <button
                      onClick={() => {
                        onRescheduleAppointment(selectedAppt.id, rescheduleDate, rescheduleHour);
                        setSelectedAppt(null);
                        setIsRescheduling(false);
                      }}
                      className="btn btn--primary reprogramar__guardar"
                    >
                      Guardar
                    </button>
                  </div>
                )}
              </div>

            </div>

            {/* Footer */}
            <div className="hoja__pie">
              <button className="btn btn--secondary" onClick={() => setSelectedAppt(null)}>
                Cerrar
              </button>
              {selectedAppt.status !== 'completed' && (
                <button
                  className="btn btn--ghost btn--texto-peligro"
                  onClick={() => {
                    onCancelAppointment(Number(selectedAppt.id));
                    setSelectedAppt(null);
                  }}
                >
                  Cancelar turno
                </button>
              )}
              {(selectedAppt.modalidad ? selectedAppt.modalidad === 'ONLINE' : !!selectedAppt.meetLink) && selectedAppt.meetLink && selectedAppt.status === 'confirmed' && (
                <a 
                  href={selectedAppt.meetLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn--primary"
                >
                  <Icon.Video /> Unirse al Meet
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
