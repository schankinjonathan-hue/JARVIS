import React, { useMemo, useState } from 'react';
import {
  CheckSquare,
  Plus,
  Check,
  Clock,
  FileText,
  Presentation,
  ExternalLink,
  RefreshCw,
  Trash2,
  LogIn,
  Search,
  Sparkles,
  Loader2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { GoogleTask } from '../services/tasks';

interface Props {
  tasks: GoogleTask[];
  isLoading: boolean;
  onAddTask: (title: string, opts?: { notes?: string; due?: string }) => Promise<boolean | void>;
  onToggleTask: (id: string, currentStatus: 'needsAction' | 'completed') => Promise<void>;
  onDeleteTask?: (id: string) => Promise<void>;
  onRefresh?: () => void;
  isWorkspaceConnected?: boolean;
  onConnectGoogle?: () => void;
}

export const TasksHub: React.FC<Props> = ({
  tasks,
  isLoading,
  onAddTask,
  onToggleTask,
  onDeleteTask,
  onRefresh,
  isWorkspaceConnected = true,
  onConnectGoogle,
}) => {
  const [newTitle, setNewTitle] = useState('');
  const [newDueDate, setNewDueDate] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [showDetails, setShowDetails] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<'open' | 'completed' | 'all'>('open');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [breakingTaskId, setBreakingTaskId] = useState<string | null>(null);
  const [breakdownById, setBreakdownById] = useState<Record<string, string[]>>({});
  const [breakdownError, setBreakdownError] = useState<string | null>(null);
  const [savingSubtasksId, setSavingSubtasksId] = useState<string | null>(null);
  const [taskError, setTaskError] = useState<string | null>(null);

  const openCount = useMemo(() => tasks.filter((t) => t.status !== 'completed').length, [tasks]);
  const completedCount = useMemo(() => tasks.filter((t) => t.status === 'completed').length, [tasks]);

  const visibleTasks = useMemo(() => {
    const base =
      filter === 'open'
        ? tasks.filter((t) => t.status !== 'completed')
        : filter === 'completed'
          ? tasks.filter((t) => t.status === 'completed')
          : tasks;

    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        (t.notes ? t.notes.toLowerCase().includes(q) : false)
    );
  }, [tasks, filter, searchQuery]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title || isSubmitting) return;
    setIsSubmitting(true);
    setTaskError(null);
    try {
      const dueIso = newDueDate ? `${newDueDate}T00:00:00.000Z` : undefined;
      const ok = await onAddTask(title, {
        notes: newNotes.trim() || undefined,
        due: dueIso,
      });
      if (ok === false) {
        setTaskError('Aufgabe konnte nicht in Google Tasks gespeichert werden.');
        return;
      }
      setNewTitle('');
      setNewNotes('');
      setNewDueDate('');
    } catch (err: any) {
      console.error('Task add failed:', err);
      setTaskError(err?.message || 'Aufgabe konnte nicht hinzugefügt werden.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleBreakdownTask = async (task: GoogleTask) => {
    if (breakingTaskId) return;
    setBreakingTaskId(task.id);
    setBreakdownError(null);
    try {
      const res = await fetch('/api/gemini/task-assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'breakdown',
          title: task.title,
          notes: task.notes || '',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !Array.isArray(data?.subtasks) || data.subtasks.length === 0) {
        throw new Error(data?.error || 'Konnte keine Teilschritte generieren.');
      }
      setBreakdownById((prev) => ({
        ...prev,
        [task.id]: data.subtasks,
      }));
    } catch (err: any) {
      setBreakdownError(err?.message || 'Fehler bei der Aufgaben-Zerlegung.');
    } finally {
      setBreakingTaskId(null);
    }
  };

  const handleSaveAllSubtasks = async (taskId: string, subtasks: string[]) => {
    if (!isWorkspaceConnected || savingSubtasksId) return;
    setSavingSubtasksId(taskId);
    try {
      for (const step of subtasks) {
        await onAddTask(step);
      }
      setBreakdownById((prev) => {
        const next = { ...prev };
        delete next[taskId];
        return next;
      });
    } catch (err) {
      console.error('Save subtasks error:', err);
    } finally {
      setSavingSubtasksId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-slate-950/60 border border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <CheckSquare className="w-4 h-4 text-cyan-400 shrink-0" />
            <h2 className="text-base font-bold text-white tracking-wide">
              Aufgaben & Workspace-Dokumente
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
            Google Tasks synchronisiert mit Ihrer Tagesplanung ({openCount} offen, {completedCount} erledigt).
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <div className="inline-flex p-1 rounded-xl bg-slate-900 border border-slate-800 gap-1">
            {(
              [
                { id: 'open', label: `Offen (${openCount})` },
                { id: 'completed', label: `Erledigt (${completedCount})` },
                { id: 'all', label: `Alle (${tasks.length})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium tabular-nums transition cursor-pointer whitespace-nowrap shrink-0 ${
                  filter === opt.id
                    ? 'bg-cyan-400 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              className="p-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-500/40 text-slate-300 hover:text-white transition cursor-pointer shrink-0"
              title="Aufgaben aktualisieren"
              aria-label="Aufgaben aktualisieren"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-cyan-400' : ''}`} />
            </button>
          )}
        </div>
      </div>

      {/* Add Task input + expandable details + live search */}
      <div className="space-y-2.5">
        <form onSubmit={handleAdd} className="space-y-2">
          <div className="flex flex-wrap sm:flex-nowrap gap-2">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              disabled={!isWorkspaceConnected || isSubmitting}
              placeholder={
                isWorkspaceConnected
                  ? 'Neue Aufgabe für Jarvis hinzufügen...'
                  : 'Bitte zuerst Google-Konto verbinden...'
              }
              className="flex-1 min-w-[200px] px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-white disabled:opacity-50"
            />
            <button
              type="button"
              onClick={() => setShowDetails((prev) => !prev)}
              disabled={!isWorkspaceConnected}
              className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-500/40 text-slate-300 hover:text-white text-xs font-medium flex items-center gap-1 transition cursor-pointer shrink-0 whitespace-nowrap disabled:opacity-40"
            >
              <span>Details</span>
              {showDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
            <button
              type="submit"
              disabled={!isWorkspaceConnected || isSubmitting || !newTitle.trim()}
              className="px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-sm shrink-0 whitespace-nowrap disabled:opacity-40"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isSubmitting ? 'Speichere...' : 'Hinzufügen'}</span>
            </button>
          </div>

          {showDetails && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-3 rounded-xl bg-slate-950/70 border border-slate-800">
              <div>
                <label className="block text-[11px] font-mono text-slate-400 mb-1">Fällig am (optional)</label>
                <input
                  type="date"
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-mono text-slate-400 mb-1">Notiz (optional)</label>
                <input
                  type="text"
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="Kontext, Ansprechpartner oder Link..."
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-white placeholder-slate-500"
                />
              </div>
            </div>
          )}
        </form>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Aufgaben oder Notizen durchsuchen..."
            className="w-full pl-9 pr-3.5 py-2 rounded-xl bg-slate-950/70 border border-slate-800 focus:border-cyan-400 focus:outline-none text-xs text-white placeholder-slate-500"
          />
        </div>
      </div>

      {(breakdownError || taskError) && (
        <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
          {taskError || breakdownError}
        </div>
      )}

      {/* Task list */}
      <div className="space-y-2 max-h-[calc(100vh-410px)] overflow-y-auto pr-1">
        {isLoading && tasks.length === 0 && (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-11 rounded-xl bg-slate-950/60 border border-slate-800/80"
              />
            ))}
          </div>
        )}

        {visibleTasks.length === 0 && !isLoading && (
          <div className="p-6 text-center rounded-2xl bg-slate-950/40 border border-slate-800 text-slate-400 text-xs space-y-2.5">
            <p>
              {!isWorkspaceConnected
                ? 'Google Tasks ist aktuell nicht verbunden.'
                : searchQuery.trim()
                  ? 'Keine passenden Aufgaben zur Suche gefunden.'
                  : filter === 'open'
                    ? 'Keine offenen Aufgaben in Google Tasks vorhanden.'
                    : filter === 'completed'
                      ? 'Noch keine erledigten Aufgaben vorhanden.'
                      : 'Keine Aufgaben in Google Tasks vorhanden.'}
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

        {visibleTasks.map((task) => {
          const isDone = task.status === 'completed';
          const subtasks = breakdownById[task.id];
          const isBreaking = breakingTaskId === task.id;
          return (
            <div
              key={task.id}
              className={`p-3 rounded-xl border space-y-2.5 transition group ${
                isDone
                  ? 'bg-slate-950/40 border-slate-800/60 text-slate-500 opacity-70'
                  : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onToggleTask(task.id, task.status)}
                  className="flex items-start gap-3 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <span
                    className={`w-4 h-4 mt-0.5 rounded-md border flex items-center justify-center transition shrink-0 ${
                      isDone
                        ? 'bg-emerald-500/20 border-emerald-500 text-emerald-400'
                        : 'border-slate-600 hover:border-cyan-400'
                    }`}
                  >
                    {isDone && <Check className="w-3 h-3" />}
                  </span>
                  <div className="min-w-0">
                    <span className={`text-xs block truncate ${isDone ? 'line-through text-slate-500' : 'text-white font-medium'}`}>
                      {task.title}
                    </span>
                    {task.notes && (
                      <span className="text-[11px] text-slate-400 block mt-0.5 line-clamp-2">
                        {task.notes}
                      </span>
                    )}
                  </div>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  {task.due && !Number.isNaN(new Date(task.due).getTime()) && (
                    <span className="text-[11px] font-mono tabular-nums text-slate-500 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {new Date(task.due).toLocaleDateString('de-DE')}
                    </span>
                  )}

                  {!isDone && (
                    <button
                      type="button"
                      onClick={() => handleBreakdownTask(task)}
                      disabled={Boolean(breakingTaskId)}
                      className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-cyan-300 flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                      title="Aufgabe in Teilschritte zerlegen"
                    >
                      {isBreaking ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                      <span>Teilschritte</span>
                    </button>
                  )}

                  {onDeleteTask && (
                    <button
                      type="button"
                      onClick={() => onDeleteTask(task.id)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-950/30 transition cursor-pointer"
                      title="Aufgabe löschen"
                      aria-label="Aufgabe löschen"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {subtasks && subtasks.length > 0 && (
                <div className="ml-7 p-2.5 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono text-cyan-300">
                      Vorgeschlagene Teilschritte ({subtasks.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => handleSaveAllSubtasks(task.id, subtasks)}
                      disabled={!isWorkspaceConnected || savingSubtasksId === task.id}
                      className="px-2.5 py-1 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-[11px] font-semibold transition cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                    >
                      {savingSubtasksId === task.id ? 'Speichere...' : '+ Alle als Aufgaben speichern'}
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {subtasks.map((step, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-2 text-xs text-slate-300">
                        <span className="truncate">{idx + 1}. {step}</span>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!isWorkspaceConnected) return;
                            await onAddTask(step);
                            setBreakdownById((prev) => ({
                              ...prev,
                              [task.id]: (prev[task.id] || []).filter((_, i) => i !== idx),
                            }));
                          }}
                          disabled={!isWorkspaceConnected}
                          className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-cyan-300 cursor-pointer shrink-0 whitespace-nowrap disabled:opacity-40"
                        >
                          + Aufgabe
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Workspace Quick Links (Docs & Slides) */}
      <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800 space-y-2.5">
        <h3 className="text-xs font-mono font-semibold text-cyan-400">
          Verknüpfte Google Workspace Dienste
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <a
            href="https://docs.google.com"
            target="_blank"
            rel="noreferrer"
            className="p-3 rounded-xl bg-slate-900 border border-slate-800 hover:border-cyan-500/40 flex items-center justify-between text-xs text-slate-200 transition group"
          >
            <div className="flex items-center gap-2.5">
              <FileText className="w-4 h-4 text-sky-400" />
              <span>Google Docs</span>
            </div>
            <ExternalLink className="w-3.5 h-3.5 text-slate-500 group-hover:text-cyan-400 transition" />
          </a>

          <a
            href="https://slides.google.com"
            target="_blank"
            rel="noreferrer"
            className="p-3 rounded-xl bg-slate-900 border border-slate-800 hover:border-cyan-500/40 flex items-center justify-between text-xs text-slate-200 transition group"
          >
            <div className="flex items-center gap-2.5">
              <Presentation className="w-4 h-4 text-amber-400" />
              <span>Google Slides</span>
            </div>
            <ExternalLink className="w-3.5 h-3.5 text-slate-500 group-hover:text-cyan-400 transition" />
          </a>
        </div>
      </div>
    </div>
  );
};

