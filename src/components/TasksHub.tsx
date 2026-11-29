import React, { useState } from 'react';
import { CheckSquare, Plus, Check, Clock, FileText, Presentation, ExternalLink } from 'lucide-react';
import { GoogleTask } from '../services/tasks';

interface Props {
  tasks: GoogleTask[];
  isLoading: boolean;
  onAddTask: (title: string) => Promise<void>;
  onToggleTask: (id: string, currentStatus: 'needsAction' | 'completed') => Promise<void>;
}

export const TasksHub: React.FC<Props> = ({ tasks, isLoading, onAddTask, onToggleTask }) => {
  const [newTitle, setNewTitle] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await onAddTask(title);
      setNewTitle('');
    } catch (err) {
      console.error('Task add failed:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-slate-950/60 border border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <CheckSquare className="w-4 h-4 text-cyan-400" />
            <h2 className="text-base font-bold text-white tracking-wide">
              Aufgaben & Workspace-Dokumente
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Google Tasks synchronisiert mit Ihrer Tagesplanung und E-Mail-Aktionspunkten.
          </p>
        </div>
      </div>

      {/* Add Task input */}
      <form onSubmit={handleAdd} className="flex gap-2">
        <input
          type="text"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="Neue Aufgabe für Jarvis hinzufügen..."
          className="flex-1 px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-white"
        />
        <button
          type="submit"
          className="px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-sm shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Hinzufügen</span>
        </button>
      </form>

      {/* Task list */}
      <div className="space-y-2 max-h-[calc(100vh-370px)] overflow-y-auto pr-1">
        {tasks.length === 0 && !isLoading && (
          <div className="p-6 text-center rounded-2xl bg-slate-950/40 border border-slate-800 text-slate-400 text-xs">
            Keine Aufgaben in Google Tasks vorhanden.
          </div>
        )}

        {tasks.map((task) => {
          const isDone = task.status === 'completed';
          return (
            <div
              key={task.id}
              onClick={() => onToggleTask(task.id, task.status)}
              className={`p-3 rounded-xl border flex items-center justify-between gap-3 cursor-pointer transition ${
                isDone
                  ? 'bg-slate-950/40 border-slate-800/60 text-slate-500 opacity-60'
                  : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
              }`}
            >
              <div className="flex items-center gap-3">
                <div
                  className={`w-4 h-4 rounded-md border flex items-center justify-center transition ${
                    isDone
                      ? 'bg-emerald-500/20 border-emerald-500 text-emerald-400'
                      : 'border-slate-600 hover:border-cyan-400'
                  }`}
                >
                  {isDone && <Check className="w-3 h-3" />}
                </div>
                <span className={`text-xs ${isDone ? 'line-through text-slate-500' : 'text-white'}`}>
                  {task.title}
                </span>
              </div>

              {task.due && !Number.isNaN(new Date(task.due).getTime()) && (
                <span className="text-[11px] font-mono tabular-nums text-slate-500 flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {new Date(task.due).toLocaleDateString('de-DE')}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Workspace Quick Links (Docs & Slides) */}
      <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800 space-y-2.5">
        <h3 className="text-xs font-mono uppercase tracking-wider text-cyan-400">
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
