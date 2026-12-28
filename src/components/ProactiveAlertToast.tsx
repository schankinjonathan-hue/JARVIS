import React from 'react';
import { AlertTriangle, Calendar, Cpu, Mail, X, ArrowRight } from 'lucide-react';
import type { ProactiveAlertItem, ProactiveSuggestedAction } from '../services/proactiveFilter';

interface ProactiveAlertToastProps {
  alert: ProactiveAlertItem | null;
  onDismiss: () => void;
  onAction: (action: ProactiveSuggestedAction) => void;
}

export const ProactiveAlertToast: React.FC<ProactiveAlertToastProps> = ({
  alert,
  onDismiss,
  onAction,
}) => {
  if (!alert) return null;

  const isCritical = alert.urgency === 'critical';
  const Icon =
    alert.kind === 'email'
      ? Mail
      : alert.kind === 'calendar'
        ? Calendar
        : alert.kind === 'system'
          ? Cpu
          : AlertTriangle;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className={`fixed top-14 left-1/2 -translate-x-1/2 z-[52] w-[min(92vw,34rem)] rounded-2xl border px-4 py-3 shadow-[0_18px_46px_rgba(2,6,23,0.88)] transition-all ${
        isCritical
          ? 'bg-[#190a10]/95 border-rose-500/65 text-rose-50'
          : 'bg-[#081326]/95 border-amber-400/55 text-slate-100'
      }`}
    >
      <div className="flex items-start gap-3">
        <div
          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
            isCritical
              ? 'bg-rose-500/15 border-rose-400/40 text-rose-300'
              : 'bg-amber-400/15 border-amber-300/40 text-amber-300'
          }`}
        >
          <Icon className="h-4 w-4" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-xs font-semibold ${
                isCritical ? 'text-rose-200' : 'text-amber-200'
              }`}
            >
              {isCritical ? 'Dringende Meldung' : 'Proaktiver Hinweis'}
            </span>
            <button
              type="button"
              onClick={onDismiss}
              className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white transition cursor-pointer"
              aria-label="Hinweis schließen"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <p className="mt-1 text-sm leading-snug text-slate-100">{alert.message}</p>

          {alert.suggestedActions.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {alert.suggestedActions.slice(0, 2).map((act, idx) => (
                <button
                  key={`${alert.id}-act-${idx}`}
                  type="button"
                  onClick={() => {
                    onAction(act);
                    onDismiss();
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition cursor-pointer active:scale-95 ${
                    isCritical
                      ? 'bg-rose-500/20 border-rose-400/50 text-rose-100 hover:bg-rose-500/30'
                      : 'bg-cyan-500/15 border-cyan-400/45 text-cyan-100 hover:bg-cyan-500/25'
                  }`}
                >
                  <span>{act.title}</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
