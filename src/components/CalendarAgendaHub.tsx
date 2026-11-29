import React, { useState } from 'react';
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
} from 'lucide-react';
import { CalendarEvent } from '../services/calendar';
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
}) => {
  const [showAddForm, setShowAddForm] = useState(false);
  const [planFocusInput, setPlanFocusInput] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newDate, setNewDate] = useState(new Date().toISOString().split('T')[0]);
  const [newStartTime, setNewStartTime] = useState('14:00');
  const [newEndTime, setNewEndTime] = useState('15:00');
  const [newDescription, setNewDescription] = useState('');

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    const [y, m, d] = newDate.split('-').map((n) => parseInt(n, 10));
    const [sh, sm] = newStartTime.split(':').map((n) => parseInt(n, 10));
    const [eh, em] = newEndTime.split(':').map((n) => parseInt(n, 10));

    const startLocal = new Date(y, (m || 1) - 1, d || 1, sh || 0, sm || 0, 0);
    const endLocal = new Date(y, (m || 1) - 1, d || 1, eh || 0, em || 0, 0);
    if (endLocal.getTime() <= startLocal.getTime()) {
      endLocal.setDate(endLocal.getDate() + 1);
    }

    const startDateTime = startLocal.toISOString();
    const endDateTime = endLocal.toISOString();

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
        const { createCalendarEvent } = await import('../services/calendar');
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
        const { deleteCalendarEvent } = await import('../services/calendar');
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
      const d = new Date(val.date);
      if (Number.isNaN(d.getTime())) return 'Ganztägig';
      return `${d.toLocaleDateString('de-DE')} (Ganztägig)`;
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

      {/* Optional focus prompt for AI Day Planner */}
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
            placeholder="Fokus für heute (optional, z.B. ab 14 Uhr lernen, 18 Uhr Sport)..."
            className="flex-1 px-3.5 py-2 rounded-xl bg-slate-950/75 border border-slate-800 focus:border-blue-500 focus:outline-none text-xs text-white placeholder-slate-500"
          />
          <button
            type="submit"
            disabled={isPlanningDay}
            className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-blue-500/30 text-blue-200 text-xs font-medium transition cursor-pointer whitespace-nowrap"
          >
            Tagesplan aktualisieren
          </button>
        </form>
      )}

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
                    <span className="text-[10px] uppercase tracking-wider font-mono text-slate-400 border border-white/10 px-1.5 py-0.5 rounded">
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
                          const { createCalendarEvent } = await import('../services/calendar');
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
      <div className="space-y-2.5 max-h-[calc(100vh-250px)] overflow-y-auto pr-1">
        {events.length === 0 && !isLoading && (
          <div className="p-6 text-center rounded-2xl bg-slate-950/40 border border-slate-800/80 text-slate-400">
            <CalendarIcon className="w-7 h-7 text-slate-600 mx-auto mb-1.5" />
            <p className="text-xs">Keine anstehenden Termine in den nächsten 7 Tagen.</p>
          </div>
        )}

        {events.map((evt) => (
          <div
            key={evt.id}
            className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 hover:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-cyan-400" />
                <h4 className="text-xs sm:text-sm font-semibold text-white">{evt.summary}</h4>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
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
