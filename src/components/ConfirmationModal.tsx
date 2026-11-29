import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  Send,
  Calendar,
  Trash2,
  X,
  Sparkles,
  Mail,
  MessageSquare,
} from 'lucide-react';

export interface ConfirmationRequest {
  type: 'send_email' | 'delete_event' | 'create_event' | 'delete_task' | 'chat_action';
  title: string;
  description: string;
  details?: Record<string, string | number | undefined>;
  emailDraft?: {
    to: string;
    subject: string;
    body: string;
  };
  onConfirm: (editedData?: { to: string; subject: string; body: string }) => Promise<void> | void;
  onCancel?: () => void;
}

interface Props {
  request: ConfirmationRequest | null;
  onClose: () => void;
  isProcessing?: boolean;
}

export const ConfirmationModal: React.FC<Props> = ({ request, onClose, isProcessing = false }) => {
  const [recipient, setRecipient] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [aiInstruction, setAiInstruction] = useState('');
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (request && request.type === 'send_email') {
      const initTo =
        request.emailDraft !== undefined
          ? request.emailDraft.to
          : (request.details?.Empfänger as string) ||
            (request.details?.to as string) ||
            '';
      const initSubject =
        request.emailDraft?.subject ||
        (request.details?.Betreff as string) ||
        (request.details?.subject as string) ||
        'Mitteilung';
      const initBody =
        request.emailDraft?.body ||
        (request.details?.Inhalt as string) ||
        (request.details?.body as string) ||
        '';

      setRecipient(initTo);
      setSubject(initSubject);
      setBody(initBody);
      setAiInstruction('');
    }
    setActionError(null);
    setIsSubmitting(false);
  }, [request]);

  useEffect(() => {
    if (!request) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isProcessing && !isSubmitting) {
        if (request.onCancel) request.onCancel();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [request, isProcessing, isSubmitting, onClose]);

  if (!request) return null;

  const isEmail = request.type === 'send_email';

  const handleAiRefine = async (customPrompt?: string) => {
    const promptToUse = customPrompt || aiInstruction || 'Formuliere diese E-Mail noch professioneller, flüssiger und prägnanter.';
    setIsGeneratingAi(true);
    setActionError(null);
    try {
      const res = await fetch('/api/gemini/compose-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: promptToUse,
          recipient,
          currentSubject: subject,
          currentBody: body,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'E-Mail-Optimierung fehlgeschlagen.');
      }
      if (data.subject) setSubject(data.subject);
      if (data.body) setBody(data.body);
      setAiInstruction('');
    } catch (e: any) {
      console.warn('AI email composition error:', e);
      setActionError(e?.message || 'KI-Optimierung aktuell nicht erreichbar.');
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const getIcon = () => {
    switch (request.type) {
      case 'send_email':
        return <Mail className="w-5 h-5 text-cyan-400" />;
      case 'chat_action':
        return <MessageSquare className="w-5 h-5 text-emerald-400" />;
      case 'create_event':
        return <Calendar className="w-5 h-5 text-emerald-400" />;
      case 'delete_event':
      case 'delete_task':
        return <Trash2 className="w-5 h-5 text-rose-400" />;
      default:
        return <AlertTriangle className="w-5 h-5 text-amber-400" />;
    }
  };

  const handleConfirmAction = async () => {
    setActionError(null);
    if (isEmail && (!recipient.trim() || !recipient.includes('@'))) {
      setActionError('Bitte geben Sie eine gültige Empfänger-E-Mail-Adresse an.');
      return;
    }
    setIsSubmitting(true);
    try {
      if (isEmail) {
        await request.onConfirm({
          to: recipient.trim(),
          subject: subject.trim() || 'Mitteilung',
          body: body.trim() || 'Hallo,\n\nich wollte mich kurz bei dir melden.\n\nBeste Grüße',
        });
      } else {
        await request.onConfirm();
      }
      onClose();
    } catch (err: any) {
      setActionError(err?.message || 'Aktion konnte nicht ausgeführt werden. Bitte Google-Verbindung prüfen.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in">
      <div className="relative w-full max-w-lg overflow-hidden border border-cyan-500/40 bg-slate-950 rounded-2xl shadow-[0_0_40px_rgba(6,182,212,0.22)] text-slate-100">
        {/* Top cyan accent line */}
        <div className="h-1 bg-gradient-to-r from-cyan-500 via-sky-400 to-indigo-500" />

        <div className="p-5 space-y-3.5">
          {/* Header */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-cyan-950/70 border border-cyan-500/30">
                {getIcon()}
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-white tracking-wide">{request.title}</h3>
                <p className="text-xs text-slate-400">{request.description}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={isProcessing || isSubmitting}
              className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800/60 transition cursor-pointer disabled:opacity-40"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Clean Email Editor */}
          {isEmail ? (
            <div className="space-y-3 pt-1">
              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">Empfänger:</label>
                <input
                  type="email"
                  value={recipient}
                  onChange={(e) => setRecipient(e.target.value)}
                  placeholder="name@beispiel.de"
                  className="w-full px-3.5 py-2 text-xs rounded-xl bg-slate-900 border border-slate-800 focus:border-cyan-400 text-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">Betreff:</label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Betreff der E-Mail"
                  className="w-full px-3.5 py-2 text-xs rounded-xl bg-slate-900 border border-slate-800 focus:border-cyan-400 text-white focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-medium text-slate-400">Nachricht:</label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleAiRefine('Mache den Text kürzer und prägnanter.')}
                      disabled={isGeneratingAi}
                      className="px-2 py-0.5 text-[10px] rounded-lg bg-slate-900 hover:bg-slate-800 text-cyan-400 border border-slate-800 transition cursor-pointer"
                    >
                      Kürzer
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAiRefine('Formuliere den Text freundlicher und herzlicher.')}
                      disabled={isGeneratingAi}
                      className="px-2 py-0.5 text-[10px] rounded-lg bg-slate-900 hover:bg-slate-800 text-cyan-400 border border-slate-800 transition cursor-pointer"
                    >
                      Freundlicher
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAiRefine('Optimiere den Text professionell und elegant.')}
                      disabled={isGeneratingAi}
                      className="px-2 py-0.5 text-[10px] rounded-lg bg-cyan-950/80 hover:bg-cyan-900 text-cyan-300 border border-cyan-500/40 transition cursor-pointer flex items-center gap-1"
                    >
                      <Sparkles className="w-2.5 h-2.5" />
                      <span>{isGeneratingAi ? 'Optimiere...' : 'KI-Optimieren'}</span>
                    </button>
                  </div>
                </div>
                <textarea
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  rows={5}
                  placeholder="E-Mail Inhalt..."
                  className="w-full p-3 text-xs rounded-xl bg-slate-900 border border-slate-800 focus:border-cyan-400 text-slate-200 focus:outline-none leading-relaxed resize-y font-sans"
                />
              </div>
            </div>
          ) : (
            request.details && (
              <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 text-xs space-y-1.5">
                {Object.entries(request.details).map(([key, val]) => (
                  <div key={key} className="flex justify-between gap-2">
                    <span className="text-slate-400">{key}:</span>
                    <span className="text-cyan-300 font-medium">{String(val)}</span>
                  </div>
                ))}
              </div>
            )
          )}

          {actionError && (
            <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-200 text-xs">
              {actionError}
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800/80">
            <button
              type="button"
              disabled={isProcessing || isSubmitting}
              onClick={() => {
                if (request.onCancel) request.onCancel();
                onClose();
              }}
              className="px-4 py-2 text-xs font-medium text-slate-400 hover:text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition cursor-pointer border border-slate-800"
            >
              Abbrechen
            </button>

            <button
              type="button"
              disabled={isProcessing || isSubmitting || isGeneratingAi}
              onClick={handleConfirmAction}
              className="px-5 py-2 text-xs font-bold text-slate-950 bg-gradient-to-r from-cyan-400 to-sky-400 hover:from-cyan-300 hover:to-sky-300 rounded-xl shadow-[0_0_15px_rgba(6,182,212,0.35)] transition cursor-pointer flex items-center gap-2"
            >
              {isProcessing || isSubmitting ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                  <span>Wird ausgeführt...</span>
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span>{isEmail ? 'E-Mail absenden' : 'Bestätigen'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
