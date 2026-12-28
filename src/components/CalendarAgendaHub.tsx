import React, { useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  Clock,
  Plus,
  RefreshCw,
  Trash2,
  MapPin,
  Sparkles,
  CheckCircle2,
  Loader2,
  LogIn,
  Search,
} from 'lucide-react';
import { CalendarEvent, createCalendarEvent, deleteCalendarEvent } from '../services/calendar';
import { ConfirmationRequest } from './ConfirmationModal';

export interface DayPlanBlock {
  id: string;
  title: string;
  startTime: string;
  endTime: string;
  startIso: string;
  endIso: string;
  category: string;
  note?: string;
  isExistingEvent?: boolean;
}

export interface DayPlanResult {
  dateLabel: string;
  targetDate: string;
  summary: string;
  speechText: string;
  blocks: DayPlanBlock[];
}

interface Props {
  events: CalendarEvent[];
  isLoading: boolean;
  onRefresh: () => void;
  onRequestCreateEvent: (req: ConfirmationRequest) => void;
  onRequestDeleteEvent: (req: ConfirmationRequest) => void;
  dayPlan?: DayPlanResult | null;
  isPlanningDay?: boolean;
  onPlanDay?: (prompt?: string) => Promise<void>;
  onSaveDayPlanToCalendar?: (blocks: DayPlanBlock[]) => void;
  isWorkspaceConnected?: boolean;
  onConnectGoogle?: () => void;
}

function getLocalBerlinDateString(): string {
  try {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Berlin' });
  } catch {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
}

export const CalendarAgendaHub: React.FC<Props> = ({
  events,
  isLoading,
  onRefresh,
  onRequestCreateEvent,
  onRequestDeleteEvent,
  dayPlan,
  isPlanningDay = false,
  onPlanDay,
  onSaveDayPlanToCalendar,
  isWorkspaceConnected = true,
  onConnectGoogle,
}) => {
  const [showAddForm, setShowAddForm] = useState(false);
  const [planFocusInput, setPlanFocusInput] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newDate, setNewDate] = useState(() => getLocalBerlinDateString());
  const [newStartTime, setNewStartTime] = useState('14:00');
  const [newEndTime, setNewEndTime] = useState('15:00');
  const [newDescription, setNewDescription] = useState('');

  const [eventSearch, setEventSearch] = useState('');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'week'>('all');
  const [naturalEventInput, setNaturalEventInput] = useState('');
  const [isParsingEvent, setIsParsingEvent] = useState(false);
  const [parseEventError, setParseEventError] = useState<string | null>(null);

  const todayBerlinStr = getLocalBerlinDateString();

  const nextFreeSlotToday = useMemo(() => {
    const nowBerlinTime = new Date().toLocaleTimeString('en-GB', {
      timeZone: 'Europe/Berlin',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const [nh, nm] = nowBerlinTime.split(':').map((n) => parseInt(n, 10));
    const currentMin = Math.max(9 * 60, (nh || 9) * 60 + (nm || 0));
    const workEndMin = 18 * 60;
    if (currentMin + 30 > workEndMin) return null;

    const toBerlinMinutes = (iso?: string): number | null => {
      if (!iso) return null;
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return null;
      const dStr = d.toLocaleDateString('en-CA', { timeZone: 'Europe/Berlin' });
      if (dStr !== todayBerlinStr) return null;
      const tStr = d.toLocaleTimeString('en-GB', {
        timeZone: 'Europe/Berlin',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
      const [h, m] = tStr.split(':').map((n) => parseInt(n, 10));
      return (h || 0) * 60 + (m || 0);
    };

    const busyIntervals = events
      .map((ev) => {
        const s = toBerlinMinutes(ev.start?.dateTime);
        const e = toBerlinMinutes(ev.end?.dateTime);
        if (s === null || e === null) return null;
        return [s, Math.max(s + 15, e)] as [number, number];
      })
      .filter((x): x is [number, number] => Boolean(x))
      .sort((a, b) => a[0] - b[0]);

    let cursor = Math.ceil(currentMin / 15) * 15;
    for (const [bStart, bEnd] of busyIntervals) {
      if (bEnd <= cursor) continue;
      if (bStart - cursor >= 30) break;
      cursor = Math.max(cursor, bEnd);
    }

    if (cursor + 30 > workEndMin) return null;
    const fmt = (m: number) =>
      `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    const slotEnd = Math.min(workEndMin, cursor + 60);
    return `${fmt(cursor)} – ${fmt(slotEnd)} Uhr`;
  }, [events, todayBerlinStr]);

  const filteredEvents = useMemo(() => {
    const nowMs = Date.now();
    const weekEndMs = nowMs + 7 * 24 * 60 * 60 * 1000;
    const q = eventSearch.trim().toLowerCase();

    return events.filter((ev) => {
      if (dateFilter === 'today') {
        const raw = ev.start?.dateTime || ev.start?.date || '';
        const dStr = raw.includes('T')
          ? new Date(raw).toLocaleDateString('en-CA', { timeZone: 'Europe/Berlin' })
          : raw.slice(0, 10);
        if (dStr !== todayBerlinStr) return false;
      } else if (dateFilter === 'week') {
        const raw = ev.start?.dateTime || ev.start?.date || '';
        const ms = Date.parse(raw);
        if (!Number.isNaN(ms) && (ms < nowMs - 86400000 || ms > weekEndMs)) return false;
      }

      if (!q) return true;
      return (
        ev.summary.toLowerCase().includes(q) ||
        (ev.location ? ev.location.toLowerCase().includes(q) : false) ||
        (ev.description ? ev.description.toLowerCase().includes(q) : false)
      );
    });
  }, [events, eventSearch, dateFilter, todayBerlinStr]);

  const handleParseNaturalEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = naturalEventInput.trim();
    if (!text || isParsingEvent) return;
    setIsParsingEvent(true);
    setParseEventError(null);
    try {
      const res = await fetch('/api/gemini/task-assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'parse_event', text }),
      });
      const data = await res.json().catch(() => ({}));
      const parsed = data?.event;
      if (!res.ok || !parsed?.summary || !parsed?.date || !parsed?.startTime || !parsed?.endTime) {
        throw new Error(data?.error || 'Termin konnte nicht eindeutig erkannt werden.');
      }

      const pad = (n: number) => String(n).padStart(2, '0');
      const [y, m, d] = String(parsed.date).split('-').map((n: string) => parseInt(n, 10));
      const [sh, sm] = String(parsed.startTime).split(':').map((n: string) => parseInt(n, 10));
      const [eh, em] = String(parsed.endTime).split(':').map((n: string) => parseInt(n, 10));

      const startMinutes = (Number.isFinite(sh) ? sh : 9) * 60 + (Number.isFinite(sm) ? sm : 0);
      let endMinutes = (Number.isFinite(eh) ? eh : 10) * 60 + (Number.isFinite(em) ? em : 0);
      if (endMinutes <= startMinutes) {
        endMinutes = Math.min(23 * 60 + 59, startMinutes + 60);
      }
      const dateStr = `${y || new Date().getFullYear()}-${pad(m || 1)}-${pad(d || 1)}`;
      const startDateTime = `${dateStr}T${pad(Math.floor(startMinutes / 60))}:${pad(startMinutes % 60)}:00`;
      const endDateTime = `${dateStr}T${pad(Math.floor(endMinutes / 60))}:${pad(endMinutes % 60)}:00`;

      onRequestCreateEvent({
        type: 'create_event',
        title: 'KI-Terminvorschlag bestätigen',
        description: 'Möchten Sie diesen automatisch erkannten Termin in Google Calendar eintragen?',
        details: {
          Titel: parsed.summary,
          Datum: parsed.date,
          Zeitraum: `${parsed.startTime} – ${parsed.endTime}`,
          ...(parsed.location ? { Ort: parsed.location } : {}),
          ...(parsed.description ? { Notiz: parsed.description } : {}),
        },
        onConfirm: async () => {
          await createCalendarEvent({
            summary: parsed.summary,
            startDateTime,
            endDateTime,
            location: parsed.location || undefined,
            description: parsed.description || undefined,
          });
          setNaturalEventInput('');
          onRefresh();
        },
      });
    } catch (err: any) {
      setParseEventError(err?.message || 'Terminerkennung fehlgeschlagen.');
    } finally {
      setIsParsingEvent(false);
    }
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newDate) return;

    const pad = (n: number) => String(n).padStart(2, '0');
    const [y, m, d] = newDate.split('-').map((n) => parseInt(n, 10));
    const [sh, sm] = newStartTime.split(':').map((n) => parseInt(n, 10));
    const [eh, em] = newEndTime.split(':').map((n) => parseInt(n, 10));

    const startH = Number.isFinite(sh) ? sh : 9;
    const startM = Number.isFinite(sm) ? sm : 0;
    const endH = Number.isFinite(eh) ? eh : startH + 1;
    const endM = Number.isFinite(em) ? em : 0;

    const startDateTime = `${newDate}T${pad(startH)}:${pad(startM)}:00`;
    let endDateStr = newDate;
    if (endH * 60 + endM <= startH * 60 + startM) {
      const nextDay = new Date(y, (m || 1) - 1, (d || 1) + 1);
      endDateStr = `${nextDay.getFullYear()}-${pad(nextDay.getMonth() + 1)}-${pad(nextDay.getDate())}`;
    }
    const endDateTime = `${endDateStr}T${pad(endH)}:${pad(endM)}:00`;

    onRequestCreateEvent({
      type: 'create_event',
      title: 'Neuen Kalendertermin eintragen',
      description: 'Möchten Sie folgenden Termin verbindlich in Ihren Google Kalender eintragen?',
      details: {
        Titel: newTitle,
        Datum: newDate,
        Zeitraum: `${newStartTime} - ${newEndTime}`,
        Notiz: newDescription || '(Keine)',
      },
      onConfirm: async () => {
        await createCalendarEvent({
          summary: newTitle,
          startDateTime,
          endDateTime,
          description: newDescription,
        });
        setShowAddForm(false);
        setNewTitle('');
        setNewDescription('');
        onRefresh();
      },
    });
  };

  const handleDelete = (event: CalendarEvent) => {
    onRequestDeleteEvent({
      type: 'delete_event',
      title: 'Kalendertermin entfernen',
      description: `Sind Sie sicher, dass Sie den Termin "${event.summary}" dauerhaft aus Ihrem Kalender löschen möchten?`,
      details: {
        Termin: event.summary,
        Start: formatDateTime(event.start),
      },
      onConfirm: async () => {
        await deleteCalendarEvent(event.id);
        onRefresh();
      },
    });
  };

  const formatDateTime = (val: { dateTime?: string; date?: string }) => {
    if (val.dateTime) {
      const d = new Date(val.dateTime);
      if (Number.isNaN(d.getTime())) return 'Unbekannt';
      return `${d.toLocaleDateString('de-DE', {
        weekday: 'short',
        day: '2-digit',
        month: '2-digit',
      })} um ${d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr`;
    }
    if (val.date) {
      const [y, m, d] = val.date.slice(0, 10).split('-').map((n) => parseInt(n, 10));
      if (Number.isFinite(y) && Number.isFinite(m) && Number.isFinite(d)) {
        const localDate = new Date(y, m - 1, d);
        return `${localDate.toLocaleDateString('de-DE', {
          weekday: 'short',
          day: '2-digit',
          month: '2-digit',
        })} (Ganztägig)`;
      }
      return 'Ganztägig';
    }
    return 'Unbekannt';
  };

  return (
    <div className="space-y-3.5">
      {/* Header and Quick Stats */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-slate-950/60 border border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <CalendarIcon className="w-4 h-4 text-cyan-400" />
            <h2 className="text-base font-bold text-white tracking-wide">
              Kalender & Tagesorganisation (Google Calendar)
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Jarvis überwacht Ihre Agenda, vermeidet Terminkollisionen und schützt Fokuszeiten.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            onClick={onRefresh}
            disabled={isLoading}
            className="p-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-500/40 text-slate-300 hover:text-white transition cursor-pointer"
            title="Aktualisieren"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-cyan-400' : ''}`} />
          </button>

          {onPlanDay && (
            <button
              type="button"
              onClick={() => onPlanDay(planFocusInput.trim() || undefined)}
              disabled={isPlanningDay}
              className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white flex items-center gap-1.5 shadow-[0_0_16px_rgba(37,99,235,0.3)] transition cursor-pointer whitespace-nowrap"
            >
              {isPlanningDay ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{isPlanningDay ? 'Plane Tag...' : 'Tag planen'}</span>
            </button>
          )}

          <button
            onClick={() => setShowAddForm(!showAddForm)}
            className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-gradient-to-r from-cyan-500 to-sky-400 text-slate-950 hover:brightness-110 flex items-center gap-1.5 shadow-[0_0_16px_rgba(6,182,212,0.25)] transition cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Termin planen</span>
          </button>
        </div>
      </div>

      {!isWorkspaceConnected && onConnectGoogle && (
        <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-amber-100">
          <span>Google Kalender nicht verbunden — Termine können erst nach Anmeldung synchronisiert werden.</span>
          <button
            type="button"
            onClick={onConnectGoogle}
            className="px-3 py-1.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Mit Google verbinden</span>
          </button>
        </div>
      )}

      {/* Optional focus prompt for AI Day Planner + Natural Event Parser */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
        {onPlanDay && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onPlanDay(planFocusInput.trim() || undefined);
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <input
              type="text"
              value={planFocusInput}
              onChange={(e) => setPlanFocusInput(e.target.value)}
              placeholder="Fokus für heute (z. B. ab 14 Uhr lernen, 18 Uhr Sport)..."
              className="flex-1 px-3.5 py-2 rounded-xl bg-slate-950/75 border border-slate-800 focus:border-blue-500 focus:outline-none text-xs text-white placeholder-slate-500"
            />
            <button
              type="submit"
              disabled={isPlanningDay}
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-blue-500/30 text-blue-200 text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0"
            >
              Tagesplan
            </button>
          </form>
        )}

        <form onSubmit={handleParseNaturalEvent} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={naturalEventInput}
            onChange={(e) => setNaturalEventInput(e.target.value)}
            placeholder="Schnell-Termin per Text (z. B. Morgen 15 Uhr Zahnarzt im Zentrum)..."
            className="flex-1 px-3.5 py-2 rounded-xl bg-slate-950/75 border border-slate-800 focus:border-cyan-400 focus:outline-none text-xs text-white placeholder-slate-500"
          />
          <button
            type="submit"
            disabled={isParsingEvent || !naturalEventInput.trim()}
            className="px-3.5 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-40"
          >
            {isParsingEvent ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>KI-Terminparser</span>
          </button>
        </form>
      </div>

      {parseEventError && (
        <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
          {parseEventError}
        </div>
      )}

      {/* Search, filter tabs & next free slot today */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={eventSearch}
              onChange={(e) => setEventSearch(e.target.value)}
              placeholder="Termine nach Titel oder Ort filtern..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-950/70 border border-slate-800 focus:border-cyan-400 focus:outline-none text-xs text-white placeholder-slate-500"
            />
          </div>

          <div className="inline-flex p-1 rounded-xl bg-slate-900 border border-slate-800 gap-1 shrink-0">
            {(
              [
                { id: 'all', label: 'Alle' },
                { id: 'today', label: 'Heute' },
                { id: 'week', label: 'Diese Woche' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDateFilter(opt.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                  dateFilter === opt.id
                    ? 'bg-cyan-400 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="px-3 py-1.5 rounded-xl bg-slate-950/75 border border-slate-800 text-xs text-slate-300 tabular-nums shrink-0 whitespace-nowrap">
          <span className="text-slate-400">Nächster freier Zeitraum heute: </span>
          <span className="font-mono text-emerald-300 font-semibold">
            {nextFreeSlotToday || 'Heute ausgebucht'}
          </span>
        </div>
      </div>

      {/* AI Generated Day Schedule */}
      {dayPlan && dayPlan.blocks.length > 0 && (
        <div className="p-4 rounded-2xl bg-[#030712]/90 border border-blue-500/30 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-blue-400" />
                <h3 className="text-sm font-semibold text-white">
                  Tagesplan — {dayPlan.dateLabel}
                </h3>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">{dayPlan.summary}</p>
            </div>

            {onSaveDayPlanToCalendar &&
              dayPlan.blocks.some((b) => !b.isExistingEvent) && (
                <button
                  type="button"
                  onClick={() =>
                    onSaveDayPlanToCalendar(dayPlan.blocks.filter((b) => !b.isExistingEvent))
                  }
                  className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Alle neuen Blöcke in Kalender eintragen</span>
                </button>
              )}
          </div>

          <div className="space-y-2">
            {dayPlan.blocks.map((block) => (
              <div
                key={block.id}
                className="p-3 rounded-xl bg-slate-950/75 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs text-blue-300 tabular-nums">
                      {block.startTime} – {block.endTime}
                    </span>
                    <span className="text-xs sm:text-sm font-medium text-white">
                      {block.title}
                    </span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="text-[11px] font-mono text-slate-400">
                      {block.isExistingEvent ? 'Bestehend' : block.category}
                    </span>
                  </div>
                  {block.note && (
                    <p className="text-xs text-slate-400">{block.note}</p>
                  )}
                </div>

                {!block.isExistingEvent && (
                  <button
                    type="button"
                    onClick={() =>
                      onRequestCreateEvent({
                        type: 'create_event',
                        title: 'Zeitblock in Kalender eintragen',
                        description: `Möchten Sie "${block.title}" in Ihren Google Kalender übernehmen?`,
                        details: {
                          Titel: block.title,
                          Zeitraum: `${block.startTime} - ${block.endTime}`,
                          Notiz: block.note || '(Keine)',
                        },
                        onConfirm: async () => {
                          await createCalendarEvent({
                            summary: block.title,
                            startDateTime: block.startIso,
                            endDateTime: block.endIso,
                            description: block.note,
                          });
                          onRefresh();
                        },
                      })
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-blue-500/30 text-blue-200 text-[11px] font-medium transition cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    + Kalender
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Inline schedule form */}
      {showAddForm && (
        <form
          onSubmit={handleCreateSubmit}
          className="p-4 rounded-2xl bg-slate-950/90 border border-cyan-500/40 space-y-3 animate-in fade-in"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">Neuen Termin konfigurieren</h3>
            <span className="text-[11px] text-slate-400 font-mono">Freigabe vor Speichern erforderlich</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-mono text-slate-300 mb-1">Titel / Anlass</label>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="z.B. Strategie-Meeting mit Mark"
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-mono text-slate-300 mb-1">Datum</label>
              <input
                type="date"
                required
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-mono text-slate-300 mb-1">Beginn</label>
              <input
                type="time"
                required
                value={newStartTime}
                onChange={(e) => setNewStartTime(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-mono text-slate-300 mb-1">Ende</label>
              <input
                type="time"
                required
                value={newEndTime}
                onChange={(e) => setNewEndTime(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-mono text-slate-300 mb-1">Notizen / Agenda</label>
            <input
              type="text"
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder="Themen, Einwahllink oder Gesprächsziele..."
              className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-white"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-3.5 py-1.5 text-xs font-medium text-slate-300 bg-slate-800 rounded-xl cursor-pointer"
            >
              Abbrechen
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 text-xs font-semibold rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 transition cursor-pointer"
            >
              Weiter zur Bestätigung
            </button>
          </div>
        </form>
      )}

      {/* Events Stream */}
      <div className="space-y-2.5 max-h-[calc(100vh-300px)] overflow-y-auto pr-1">
        {isLoading && events.length === 0 && (
          <div className="space-y-2.5" aria-label="Lade Kalendertermine">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-16 rounded-xl bg-slate-950/60 border border-slate-800/80 animate-pulse"
              />
            ))}
          </div>
        )}

        {filteredEvents.length === 0 && !isLoading && (
          <div className="p-6 text-center rounded-2xl bg-slate-950/40 border border-slate-800/80 text-slate-400 space-y-2.5">
            <CalendarIcon className="w-7 h-7 text-slate-600 mx-auto" />
            <p className="text-xs">
              {!isWorkspaceConnected
                ? 'Google Kalender ist aktuell nicht verbunden.'
                : events.length > 0
                  ? 'Keine passenden Termine für diesen Filter gefunden.'
                  : 'Keine anstehenden Termine in den nächsten 7 Tagen.'}
            </p>
            {!isWorkspaceConnected && onConnectGoogle && (
              <button
                type="button"
                onClick={onConnectGoogle}
                className="px-3.5 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Mit Google verbinden</span>
              </button>
            )}
          </div>
        )}

        {filteredEvents.map((evt) => (
          <div
            key={evt.id}
            className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 hover:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition"
          >
            <div className="space-y-1">
              <h4 className="text-xs sm:text-sm font-semibold text-white">{evt.summary}</h4>

              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 tabular-nums">
                <span className="flex items-center gap-1 font-mono text-cyan-300">
                  <Clock className="w-3.5 h-3.5" />
                  {formatDateTime(evt.start)}
                </span>

                {evt.location && (
                  <span className="flex items-center gap-1 text-slate-400">
                    <MapPin className="w-3.5 h-3.5" />
                    {evt.location}
                  </span>
                )}
              </div>

              {evt.description && (
                <p className="text-xs text-slate-400 line-clamp-1 mt-1">{evt.description}</p>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => handleDelete(evt)}
                className="p-2 text-slate-400 hover:text-rose-400 rounded-lg hover:bg-rose-950/30 transition cursor-pointer"
                title="Termin löschen"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
