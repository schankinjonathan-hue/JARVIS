import React, { useState } from 'react';
import {
  Mail,
  Sparkles,
  RefreshCw,
  Send,
  AlertCircle,
  Calendar,
  CheckCircle,
  Flame,
  BellRing,
  ShieldAlert,
} from 'lucide-react';
import { EmailMessage } from '../services/gmail';
import { ConfirmationRequest } from './ConfirmationModal';

interface Props {
  emails: EmailMessage[];
  isLoading: boolean;
  onRefresh: () => void;
  onRunTriage: () => void;
  onRequestSendEmail: (req: ConfirmationRequest) => void;
  onRequestCreateMeeting: (req: ConfirmationRequest) => void;
}

export const AutonomousEmailHub: React.FC<Props> = ({
  emails,
  isLoading,
  onRefresh,
  onRunTriage,
  onRequestSendEmail,
  onRequestCreateMeeting,
}) => {
  const [selectedEmail, setSelectedEmail] = useState<EmailMessage | null>(null);
  const [customReply, setCustomReply] = useState<string>('');
  const [isSendingDiscordTest, setIsSendingDiscordTest] = useState(false);
  const [discordFeedback, setDiscordFeedback] = useState<string | null>(null);

  const feedbackTimerRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  const formatEmailDate = (raw: string, withTime = false) => {
    const ms = Date.parse(raw);
    if (!raw || Number.isNaN(ms)) return 'Aktuell';
    return withTime ? new Date(ms).toLocaleString('de-DE') : new Date(ms).toLocaleDateString('de-DE');
  };

  const handleOpenEmail = (email: EmailMessage) => {
    setSelectedEmail(email);
    setCustomReply(email.suggestedReply || '');
  };

  const handleSendDiscordTest = async () => {
    setIsSendingDiscordTest(true);
    setDiscordFeedback(null);
    try {
      const res = await fetch('/api/discord/alert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sender: 'jarvis-sentinel@stark-industries.com',
          subject: 'SYSTEMTEST: E-Mail Wache aktiv',
          snippet: 'Die autonome J.A.R.V.I.S. E-Mail-Überwachung ist online. Kritische E-Mails, Serverausfälle und Notfälle lösen diesen Alarm automatisch aus.',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success !== false) {
        setDiscordFeedback('Test-Alarm erfolgreich an Discord Webhook gesendet!');
      } else {
        setDiscordFeedback(data?.error || 'Discord Webhook nicht konfiguriert oder nicht erreichbar.');
      }
    } catch (err: any) {
      setDiscordFeedback(`Fehler: ${err.message}`);
    } finally {
      setIsSendingDiscordTest(false);
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = window.setTimeout(() => setDiscordFeedback(null), 6000);
    }
  };

  const handleSendReply = (email: EmailMessage) => {
    const textToSend = customReply || email.suggestedReply || '';
    if (!textToSend.trim()) return;

    onRequestSendEmail({
      type: 'send_email',
      title: 'E-Mail-Antwort absenden',
      description: `Möchten Sie folgenden Antwortentwurf wirklich an ${email.senderName} (${email.from}) senden?`,
      details: {
        Empfänger: email.from,
        Betreff: email.subject.startsWith('Re:') ? email.subject : `Re: ${email.subject}`,
        Antworttext: textToSend,
      },
      onConfirm: async () => {
        const { sendEmail } = await import('../services/gmail');
        await sendEmail({
          to: email.from,
          subject: email.subject.startsWith('Re:') ? email.subject : `Re: ${email.subject}`,
          body: textToSend,
          inReplyTo: email.id,
          threadId: email.threadId,
        });
        setSelectedEmail(null);
      },
    });
  };

  const handleAddMeetingFromEmail = (email: EmailMessage) => {
    if (!email.meetingDetected) return;
    const meeting = email.meetingDetected;

    const title = meeting.proposedTitle || `Besprechung: ${email.subject}`;
    const dateStr = meeting.proposedDate || new Date().toISOString().split('T')[0];
    const timeStr = (meeting.proposedTime || '11:00').slice(0, 5);

    const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));
    const [hh, mm] = timeStr.split(':').map((n) => parseInt(n, 10));
    const startLocal = new Date(
      isNaN(y) ? new Date().getFullYear() : y,
      isNaN(m) ? new Date().getMonth() : m - 1,
      isNaN(d) ? new Date().getDate() : d,
      isNaN(hh) ? 11 : hh,
      isNaN(mm) ? 0 : mm,
      0
    );
    const endLocal = new Date(startLocal.getTime() + 60 * 60 * 1000);
    const startDateTime = startLocal.toISOString();
    const endDateTime = endLocal.toISOString();

    onRequestCreateMeeting({
      type: 'create_event',
      title: 'Terminvorschlag in Google Kalender übernehmen',
      description: `Jarvis hat aus der E-Mail von ${email.senderName} folgenden Termin extrahiert:`,
      details: {
        Titel: title,
        Datum: dateStr,
        Uhrzeit: timeStr,
        Kontext: `Aus E-Mail: ${email.subject}`,
      },
      onConfirm: async () => {
        const { createCalendarEvent } = await import('../services/calendar');
        await createCalendarEvent({
          summary: title,
          startDateTime,
          endDateTime,
          description: `Erstellt aus E-Mail von ${email.senderName}:\n\n${email.snippet}`,
        });
      },
    });
  };

  const getCategoryBadge = (email: EmailMessage) => {
    if (email.isEmergency || (email.urgencyScore && email.urgencyScore >= 8)) {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-950 text-rose-300 border border-rose-500/80 animate-pulse flex items-center gap-1 shadow-[0_0_12px_rgba(244,63,94,0.4)]">
          <Flame className="w-3 h-3 text-rose-400" />
          KRITISCH / DISCORD ALARM
        </span>
      );
    }

    switch (email.category) {
      case 'urgent':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-950/80 text-rose-300 border border-rose-500/40">
            Dringend
          </span>
        );
      case 'action_needed':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-950/80 text-amber-300 border border-amber-500/40">
            Handlung erforderlich
          </span>
        );
      case 'fyi':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-950/80 text-sky-300 border border-sky-500/40">
            Info / FYI
          </span>
        );
      case 'newsletter':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-900 text-slate-400 border border-slate-700">
            Newsletter
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-cyan-950/60 text-cyan-300 border border-cyan-500/30">
            Eingang
          </span>
        );
    }
  };

  return (
    <div className="space-y-3.5">
      {/* Compact Discord Sentinel Webhook Status Bar */}
      <div className="p-3.5 rounded-2xl bg-gradient-to-r from-rose-950/40 via-slate-950 to-slate-950 border border-rose-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-rose-950/80 border border-rose-500/60 text-rose-400 shrink-0">
            <ShieldAlert className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-white tracking-wide">
                DISCORD E-MAIL WACHE
              </span>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-950 text-emerald-300 border border-emerald-500/50">
                AKTIV
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Kritische E-Mails lösen automatisch einen Discord-Alarm aus.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleSendDiscordTest}
            disabled={isSendingDiscordTest}
            className="px-3 py-1.5 rounded-xl bg-rose-600/30 border border-rose-500/60 hover:bg-rose-600/50 text-rose-200 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
          >
            <BellRing className={`w-3.5 h-3.5 ${isSendingDiscordTest ? 'animate-bounce' : ''}`} />
            <span>{isSendingDiscordTest ? 'Sende Alarm...' : 'Test-Alarm'}</span>
          </button>
        </div>
      </div>

      {discordFeedback && (
        <div className="p-2.5 rounded-xl bg-slate-900 border border-rose-500/60 text-xs font-mono text-rose-300 flex items-center gap-2 animate-fade-in">
          <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{discordFeedback}</span>
        </div>
      )}

      {/* Header with autonomous controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-slate-950/60 border border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-cyan-400" />
            <h2 className="text-base font-bold text-white tracking-wide">
              Autonome E-Mail-Zentrale (Gmail)
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Jarvis analysiert den Posteingang, filtert Prioritäten und formuliert sendefertige Antworten.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={onRefresh}
            disabled={isLoading}
            className="p-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-500/40 text-slate-300 hover:text-white transition cursor-pointer"
            title="Aktualisieren"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-cyan-400' : ''}`} />
          </button>

          <button
            onClick={onRunTriage}
            disabled={isLoading || emails.length === 0}
            className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-gradient-to-r from-cyan-500 to-sky-400 text-slate-950 hover:brightness-110 flex items-center gap-1.5 shadow-[0_0_16px_rgba(6,182,212,0.25)] transition cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Autonome Triage starten</span>
          </button>
        </div>
      </div>

      {/* Email Stream & Detail Split View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Email list */}
        <div className={`${selectedEmail ? 'lg:col-span-5' : 'lg:col-span-12'} space-y-2.5 max-h-[calc(100vh-310px)] overflow-y-auto pr-1`}>
          {emails.length === 0 && !isLoading && (
            <div className="p-6 text-center rounded-2xl bg-slate-950/40 border border-slate-800/80 text-slate-400">
              <Mail className="w-7 h-7 text-slate-600 mx-auto mb-1.5" />
              <p className="text-xs">Keine aktuellen E-Mails im Posteingang gefunden.</p>
            </div>
          )}

          {emails.map((email) => {
            const isSelected = selectedEmail?.id === email.id;

            return (
              <div
                key={email.id}
                onClick={() => handleOpenEmail(email)}
                className={`p-3.5 rounded-xl border transition-all cursor-pointer relative overflow-hidden ${
                  isSelected
                    ? 'bg-slate-900 border-cyan-400/80 shadow-[0_0_20px_rgba(6,182,212,0.12)]'
                    : 'bg-slate-950/60 border-slate-800 hover:border-slate-700 hover:bg-slate-900/40'
                }`}
              >
                {email.isUnread && (
                  <div className="absolute top-3 right-3 w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_8px_#22d3ee]" />
                )}

                <div className="flex items-center justify-between gap-2 mb-2 pr-4">
                  <span className="text-xs font-semibold text-slate-300 truncate max-w-[200px]">
                    {email.senderName}
                  </span>
                  {getCategoryBadge(email)}
                </div>

                <h4 className="text-sm font-medium text-white mb-1 truncate">{email.subject}</h4>

                {email.summary ? (
                  <p className="text-xs text-cyan-300/90 font-mono bg-cyan-950/30 p-2 rounded-lg border border-cyan-500/20 mb-2">
                    💡 Jarvis: {email.summary}
                  </p>
                ) : (
                  <p className="text-xs text-slate-400 line-clamp-2 mb-2">{email.snippet}</p>
                )}

                <div className="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-800/60">
                  <span>{formatEmailDate(email.date)}</span>
                  <div className="flex items-center gap-2">
                    {email.discordAlertSent && (
                      <span className="text-rose-400 flex items-center gap-1 font-mono text-[10px]">
                        Discord alarmiert
                      </span>
                    )}
                    {email.suggestedReply && (
                      <span className="text-sky-400 flex items-center gap-1 font-mono">
                        <Sparkles className="w-3 h-3" /> Entwurf bereit
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Selected Email detail & reply inspection */}
        {selectedEmail && (
          <div className="lg:col-span-7 p-4 sm:p-5 rounded-2xl bg-slate-950/90 border border-cyan-500/40 space-y-3.5 max-h-[calc(100vh-310px)] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  {getCategoryBadge(selectedEmail)}
                  <span className="text-xs text-slate-400 font-mono">
                    {formatEmailDate(selectedEmail.date, true)}
                  </span>
                </div>
                <h3 className="text-sm sm:text-base font-bold text-white">{selectedEmail.subject}</h3>
                <p className="text-xs text-slate-300 mt-0.5">Von: {selectedEmail.from}</p>
              </div>

              <button
                onClick={() => setSelectedEmail(null)}
                className="text-xs text-slate-400 hover:text-white px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 cursor-pointer shrink-0"
              >
                Schließen
              </button>
            </div>

            {/* Email Body preview */}
            <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 text-xs text-slate-300 leading-relaxed max-h-44 overflow-y-auto font-sans whitespace-pre-wrap">
              {selectedEmail.bodyText || selectedEmail.snippet}
            </div>

            {/* Jarvis Intelligence Section */}
            {selectedEmail.meetingDetected?.hasMeeting && (
              <div className="p-3.5 rounded-xl bg-indigo-950/40 border border-indigo-500/30 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs text-indigo-300">
                  <Calendar className="w-4 h-4 text-indigo-400" />
                  <span>
                    Terminvorschlag erkannt: <b>{selectedEmail.meetingDetected.proposedTitle}</b>{' '}
                    ({selectedEmail.meetingDetected.proposedDate || 'Demnächst'})
                  </span>
                </div>
                <button
                  onClick={() => handleAddMeetingFromEmail(selectedEmail)}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white transition flex items-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  Eintragen
                </button>
              </div>
            )}

            {/* AI Suggested Response to original sender */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-mono text-cyan-400 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  Sendefertiger KI-Entwurf an den Absender:
                </label>
                <span className="text-[11px] text-slate-400">Vor dem Senden editierbar</span>
              </div>

              <textarea
                value={customReply}
                onChange={(e) => setCustomReply(e.target.value)}
                rows={4}
                placeholder="Entwurf wird generiert oder hier bearbeiten..."
                className="w-full p-3.5 rounded-xl bg-slate-900 border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-slate-100 font-sans leading-relaxed resize-none"
              />

              <div className="flex items-center justify-between pt-2">
                <p className="text-[11px] text-slate-400 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3 text-amber-400" />
                  Senden erfordert Sicherheitsbestätigung.
                </p>

                <button
                  onClick={() => handleSendReply(selectedEmail)}
                  disabled={!customReply.trim()}
                  className="px-4 py-2 text-xs font-semibold rounded-xl bg-gradient-to-r from-cyan-400 to-sky-300 hover:from-cyan-300 hover:to-sky-200 text-slate-950 flex items-center gap-2 transition cursor-pointer shadow-[0_0_15px_rgba(6,182,212,0.3)] disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  Antwort prüfen & senden
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
