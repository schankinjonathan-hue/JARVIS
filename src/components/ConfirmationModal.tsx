import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  AlertTriangle,
  Send,
  Calendar,
  Trash2,
  X,
  Sparkles,
  Mail,
  MessageSquare,
  BookmarkPlus,
  CheckCircle2,
  LogIn,
  ChevronDown,
  ChevronUp,
  Reply,
  Users,
  Paperclip,
  Eye,
  Edit3,
  File as FileIcon,
} from 'lucide-react';
import {
  EmailAttachment,
  EmailContactSuggestion,
  MAX_TOTAL_ATTACHMENT_BYTES,
  parseAndValidateRecipients,
  saveEmailDraft,
} from '../services/gmail';

export interface EditedEmailPayload {
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  body: string;
  attachments?: EmailAttachment[];
}

export interface ConfirmationRequest {
  type:
    | 'send_email'
    | 'delete_event'
    | 'create_event'
    | 'delete_task'
    | 'delete_email'
    | 'archive_email'
    | 'delete_chat_message'
    | 'chat_action';
  title: string;
  description: string;
  details?: Record<string, string | number | undefined>;
  affectedItems?: string[];
  confirmLabel?: string;
  emailDraft?: {
    from?: string;
    to: string;
    cc?: string;
    bcc?: string;
    subject: string;
    body: string;
    inReplyTo?: string;
    threadId?: string;
    attachments?: EmailAttachment[];
    replyContext?: {
      senderName?: string;
      originalSubject?: string;
      originalSnippet?: string;
    };
  };
  onConfirm: (editedData?: EditedEmailPayload) => Promise<void> | void;
  onCancel?: () => void;
}

interface Props {
  request: ConfirmationRequest | null;
  onClose: () => void;
  isProcessing?: boolean;
  isWorkspaceConnected?: boolean;
  suggestedContacts?: EmailContactSuggestion[];
  senderName?: string;
  senderEmail?: string;
  formality?: 'du' | 'sie';
  onConnectGoogle?: () => Promise<boolean | void> | void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function readFileAsAttachment(file: File): Promise<EmailAttachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      if (!base64) {
        reject(new Error(`Datei "${file.name}" konnte nicht gelesen werden.`));
        return;
      }
      resolve({
        id: `${file.name}_${file.size}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        filename: file.name,
        mimeType: file.type || 'application/octet-stream',
        size: file.size,
        contentBase64: base64,
      });
    };
    reader.onerror = () => reject(new Error(`Fehler beim Lesen von "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

export const ConfirmationModal: React.FC<Props> = ({
  request,
  onClose,
  isProcessing = false,
  isWorkspaceConnected = true,
  suggestedContacts = [],
  senderName = '',
  senderEmail = '',
  formality = 'du',
  onConnectGoogle,
}) => {
  const [recipient, setRecipient] = useState('');
  const [cc, setCc] = useState('');
  const [bcc, setBcc] = useState('');
  const [showCcBcc, setShowCcBcc] = useState(false);
  const [showContactSuggestions, setShowContactSuggestions] = useState(false);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [attachments, setAttachments] = useState<EmailAttachment[]>([]);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [viewMode, setViewMode] = useState<'edit' | 'preview'>('edit');
  const [aiInstruction, setAiInstruction] = useState('');
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [draftSavedNotice, setDraftSavedNotice] = useState<string | null>(null);
  const [isConnectingGoogle, setIsConnectingGoogle] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (request && request.type === 'send_email') {
      const initTo =
        request.emailDraft !== undefined
          ? request.emailDraft.to
          : (request.details?.Empfänger as string) ||
            (request.details?.to as string) ||
            '';
      const initCc = request.emailDraft?.cc || '';
      const initBcc = request.emailDraft?.bcc || '';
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
      setCc(initCc);
      setBcc(initBcc);
      setShowCcBcc(Boolean(initCc || initBcc));
      setShowContactSuggestions(false);
      setSubject(initSubject);
      setBody(initBody);
      setAttachments(request.emailDraft?.attachments || []);
      setViewMode('edit');
      setAiInstruction('');
    }
    setIsDraggingFile(false);
    setActionError(null);
    setDraftSavedNotice(null);
    setIsSubmitting(false);
    setIsSavingDraft(false);
  }, [request]);

  useEffect(() => {
    if (!request) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isProcessing && !isSubmitting && !isSavingDraft) {
        if (request.onCancel) request.onCancel();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [request, isProcessing, isSubmitting, isSavingDraft, onClose]);

  const filteredContacts = useMemo(() => {
    if (!suggestedContacts.length) return [];
    const tokens = recipient.split(/[;,]/);
    const activeToken = (tokens[tokens.length - 1] || '').trim().toLowerCase();
    const alreadyAdded = new Set(
      tokens
        .slice(0, -1)
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean)
    );
    return suggestedContacts
      .filter((c) => {
        if (alreadyAdded.has(c.email.toLowerCase())) return false;
        if (!activeToken) return true;
        return (
          c.email.toLowerCase().includes(activeToken) ||
          c.name.toLowerCase().includes(activeToken)
        );
      })
      .slice(0, 6);
  }, [suggestedContacts, recipient]);

  const totalAttachmentBytes = useMemo(
    () => attachments.reduce((sum, a) => sum + (a.size || 0), 0),
    [attachments]
  );

  if (!request) return null;

  const isEmail = request.type === 'send_email';
  const isDestructive =
    request.type === 'delete_event' ||
    request.type === 'delete_task' ||
    request.type === 'delete_email' ||
    request.type === 'delete_chat_message';
  const wordCount = body.trim() ? body.trim().split(/\s+/).length : 0;

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setActionError(null);
    try {
      const added: EmailAttachment[] = [];
      let runningBytes = totalAttachmentBytes;
      for (const file of Array.from(fileList)) {
        if (runningBytes + file.size > MAX_TOTAL_ATTACHMENT_BYTES) {
          throw new Error(
            `Anhang "${file.name}" überschreitet das Gesamtlimit von 18 MB.`
          );
        }
        const parsed = await readFileAsAttachment(file);
        added.push(parsed);
        runningBytes += file.size;
      }
      setAttachments((prev) => [...prev, ...added]);
    } catch (err: any) {
      setActionError(err?.message || 'Anhang konnte nicht geladen werden.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const applyContactSuggestion = (contactEmail: string) => {
    const parts = recipient.split(/([;,])/);
    if (parts.length <= 1) {
      setRecipient(contactEmail);
    } else {
      parts[parts.length - 1] = ` ${contactEmail}`;
      setRecipient(parts.join('').replace(/^\s+/, ''));
    }
    setShowContactSuggestions(false);
    setActionError(null);
  };

  const handleAiRefine = async (customPrompt?: string) => {
    const promptToUse =
      (customPrompt ?? aiInstruction).trim() ||
      'Formuliere diese E-Mail noch professioneller, flüssiger und prägnanter.';
    setIsGeneratingAi(true);
    setActionError(null);
    setDraftSavedNotice(null);
    try {
      const res = await fetch('/api/gemini/compose-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: promptToUse,
          recipient,
          currentSubject: subject,
          currentBody: body,
          senderName,
          formality,
          replyToContext: request.emailDraft?.replyContext,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'E-Mail-Optimierung fehlgeschlagen.');
      }
      if (data.subject) setSubject(data.subject);
      if (data.body) setBody(data.body);
      if (!customPrompt) setAiInstruction('');
      setViewMode('edit');
    } catch (e: any) {
      console.warn('AI email composition error:', e);
      setActionError(e?.message || 'KI-Optimierung aktuell nicht erreichbar.');
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const validateAndBuildEmailPayload = (requireRecipient = true): EditedEmailPayload => {
    const validatedTo = recipient.trim()
      ? parseAndValidateRecipients(recipient, 'Empfänger')
      : '';
    if (requireRecipient && !validatedTo) {
      throw new Error('Bitte geben Sie mindestens eine gültige Empfänger-E-Mail-Adresse an.');
    }
    const validatedCc = cc.trim() ? parseAndValidateRecipients(cc, 'CC') : undefined;
    const validatedBcc = bcc.trim() ? parseAndValidateRecipients(bcc, 'BCC') : undefined;

    return {
      to: validatedTo,
      ...(validatedCc ? { cc: validatedCc } : {}),
      ...(validatedBcc ? { bcc: validatedBcc } : {}),
      subject: subject.trim() || 'Mitteilung',
      body: body.trim() || 'Hallo,\n\nich wollte mich kurz melden.\n\nBeste Grüße',
      ...(attachments.length > 0 ? { attachments } : {}),
    };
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
      case 'delete_email':
      case 'delete_chat_message':
        return <Trash2 className="w-5 h-5 text-rose-400" />;
      case 'archive_email':
        return <Mail className="w-5 h-5 text-amber-400" />;
      default:
        return <AlertTriangle className="w-5 h-5 text-amber-400" />;
    }
  };

  const handleConfirmAction = async (skipAuthPromptCheck = false) => {
    setActionError(null);
    setDraftSavedNotice(null);

    if (!isEmail) {
      setIsSubmitting(true);
      try {
        await request.onConfirm();
        onClose();
      } catch (err: any) {
        setActionError(err?.message || 'Aktion konnte nicht ausgeführt werden.');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    let payload: EditedEmailPayload;
    try {
      payload = validateAndBuildEmailPayload(true);
    } catch (valErr: any) {
      setActionError(valErr?.message || 'Bitte Empfänger-Adresse prüfen.');
      return;
    }

    if (!skipAuthPromptCheck && !isWorkspaceConnected && onConnectGoogle) {
      setIsConnectingGoogle(true);
      try {
        const connected = await onConnectGoogle();
        if (!connected) {
          setActionError('Bitte verbinden Sie Google Workspace, um diese E-Mail abzusenden.');
          return;
        }
      } catch {
        setActionError('Google-Anmeldung wurde abgebrochen.');
        return;
      } finally {
        setIsConnectingGoogle(false);
      }
    }

    setIsSubmitting(true);
    try {
      await request.onConfirm(payload);
      onClose();
    } catch (err: any) {
      setActionError(
        err?.message || 'E-Mail konnte nicht gesendet werden. Bitte Google-Verbindung prüfen.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveAsDraft = async () => {
    setActionError(null);
    setDraftSavedNotice(null);
    let payload: EditedEmailPayload;
    try {
      payload = validateAndBuildEmailPayload(false);
    } catch (valErr: any) {
      setActionError(valErr?.message || 'Bitte E-Mail-Adressen prüfen.');
      return;
    }

    if (!isWorkspaceConnected && onConnectGoogle) {
      setIsConnectingGoogle(true);
      try {
        const connected = await onConnectGoogle();
        if (!connected) {
          setActionError('Bitte verbinden Sie Google Workspace, um den Entwurf in Gmail zu speichern.');
          return;
        }
      } catch {
        setActionError('Google-Anmeldung wurde abgebrochen.');
        return;
      } finally {
        setIsConnectingGoogle(false);
      }
    }

    setIsSavingDraft(true);
    try {
      const fromHeader =
        request.emailDraft?.from?.trim() ||
        (senderName && senderEmail
          ? `${senderName} <${senderEmail}>`
          : senderEmail || undefined);
      await saveEmailDraft({
        from: fromHeader,
        to: payload.to || undefined,
        cc: payload.cc,
        bcc: payload.bcc,
        subject: payload.subject,
        body: payload.body,
        inReplyTo: request.emailDraft?.inReplyTo,
        threadId: request.emailDraft?.threadId,
        attachments: payload.attachments,
      });
      setDraftSavedNotice('Entwurf erfolgreich in deinem Gmail-Konto gespeichert.');
    } catch (err: any) {
      setActionError(err?.message || 'Entwurf konnte nicht gespeichert werden.');
    } finally {
      setIsSavingDraft(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#020617]/90 animate-fade-in">
      <div
        onDragOver={(e) => {
          if (!isEmail) return;
          e.preventDefault();
          setIsDraggingFile(true);
        }}
        onDragLeave={() => setIsDraggingFile(false)}
        onDrop={(e) => {
          if (!isEmail) return;
          e.preventDefault();
          setIsDraggingFile(false);
          void handleFilesSelected(e.dataTransfer.files);
        }}
        className={`relative w-full max-w-2xl overflow-hidden border bg-slate-950 rounded-2xl shadow-[0_0_40px_rgba(6,182,212,0.22)] text-slate-100 max-h-[92vh] flex flex-col transition-colors ${
          isDraggingFile ? 'border-cyan-300 ring-2 ring-cyan-400/50' : 'border-cyan-500/40'
        }`}
      >
        {/* Top cyan accent line */}
        <div className="h-1 bg-gradient-to-r from-cyan-500 via-sky-400 to-indigo-500 shrink-0" />

        <div className="p-5 space-y-3.5 overflow-y-auto">
          {/* Header */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2 rounded-xl bg-cyan-950/70 border border-cyan-500/30 shrink-0">
                {getIcon()}
              </div>
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold text-white tracking-wide truncate">
                  {request.title}
                </h3>
                <p className="text-xs text-slate-400 truncate">{request.description}</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {isEmail && (
                <div className="inline-flex p-0.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setViewMode('edit')}
                    className={`px-2 py-1 rounded-md flex items-center gap-1 cursor-pointer transition ${
                      viewMode === 'edit' ? 'bg-cyan-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>Bearbeiten</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('preview')}
                    className={`px-2 py-1 rounded-md flex items-center gap-1 cursor-pointer transition ${
                      viewMode === 'preview' ? 'bg-cyan-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Eye className="w-3 h-3" />
                    <span>Vorschau</span>
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  if (request.onCancel) request.onCancel();
                  onClose();
                }}
                disabled={isProcessing || isSubmitting || isSavingDraft}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800/60 transition cursor-pointer disabled:opacity-40"
                aria-label="Schließen"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Pre-flight Workspace connection notice for email */}
          {isEmail && !isWorkspaceConnected && (
            <div className="p-3 rounded-xl bg-amber-950/35 border border-amber-500/35 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-amber-200">
                Google Workspace ist noch nicht verbunden — beim Klicken auf „E-Mail absenden“ oder hier direkt anmelden.
              </span>
              {onConnectGoogle && (
                <button
                  type="button"
                  disabled={isConnectingGoogle}
                  onClick={async () => {
                    setIsConnectingGoogle(true);
                    setActionError(null);
                    try {
                      await onConnectGoogle();
                    } finally {
                      setIsConnectingGoogle(false);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>{isConnectingGoogle ? 'Verbinde...' : 'Google verbinden'}</span>
                </button>
              )}
            </div>
          )}

          {/* Reply Thread Indicator */}
          {isEmail && (request.emailDraft?.threadId || request.emailDraft?.replyContext) && (
            <div className="px-3 py-2 rounded-xl bg-cyan-950/30 border border-cyan-500/25 flex items-center gap-2 text-[11px] text-cyan-200">
              <Reply className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span className="truncate">
                Antwort im Verlauf
                {request.emailDraft?.replyContext?.senderName
                  ? ` an ${request.emailDraft.replyContext.senderName}`
                  : ''}
                {request.emailDraft?.replyContext?.originalSubject
                  ? ` · "${request.emailDraft.replyContext.originalSubject}"`
                  : ''}
              </span>
            </div>
          )}

          {/* Email Editor or Clean Preview */}
          {isEmail ? (
            viewMode === 'preview' ? (
              <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 space-y-3 text-xs">
                <div className="space-y-1.5 pb-3 border-b border-slate-800">
                  {(request.emailDraft?.from || senderEmail) && (
                    <div className="flex gap-2">
                      <span className="text-slate-500 w-20 shrink-0">Von:</span>
                      <span className="text-slate-200">
                        {request.emailDraft?.from
                          ? request.emailDraft.from
                          : senderName
                            ? `${senderName} <${senderEmail}>`
                            : senderEmail}
                      </span>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <span className="text-slate-500 w-20 shrink-0">An:</span>
                    <span className="text-cyan-300 font-medium break-all">
                      {recipient.trim() || '(Noch kein Empfänger)'}
                    </span>
                  </div>
                  {cc.trim() && (
                    <div className="flex gap-2">
                      <span className="text-slate-500 w-20 shrink-0">CC:</span>
                      <span className="text-slate-300 break-all">{cc.trim()}</span>
                    </div>
                  )}
                  {bcc.trim() && (
                    <div className="flex gap-2">
                      <span className="text-slate-500 w-20 shrink-0">BCC:</span>
                      <span className="text-slate-300 break-all">{bcc.trim()}</span>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <span className="text-slate-500 w-20 shrink-0">Betreff:</span>
                    <span className="text-white font-semibold">{subject.trim() || 'Mitteilung'}</span>
                  </div>
                </div>
                <div className="whitespace-pre-wrap text-slate-200 leading-relaxed font-sans max-h-60 overflow-y-auto">
                  {body}
                </div>
                {attachments.length > 0 && (
                  <div className="pt-2 border-t border-slate-800 flex flex-wrap gap-1.5">
                    {attachments.map((att) => (
                      <span
                        key={att.id}
                        className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-cyan-300 flex items-center gap-1.5"
                      >
                        <FileIcon className="w-3 h-3" />
                        <span>{att.filename}</span>
                        <span className="text-slate-500">({formatFileSize(att.size)})</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3 pt-1">
                {request.emailDraft?.from && (
                  <div className="px-3 py-1.5 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center gap-2 text-[11px] text-slate-300">
                    <span className="text-slate-500 shrink-0">Von:</span>
                    <span className="text-cyan-200 font-medium break-all">{request.emailDraft.from}</span>
                  </div>
                )}
                <div className="relative">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-medium text-slate-400">
                      Empfänger (mehrere mit Komma trennen):
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowCcBcc((prev) => !prev)}
                      className="text-[11px] text-cyan-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
                    >
                      <Users className="w-3 h-3" />
                      <span>{showCcBcc ? 'CC/BCC ausblenden' : 'CC / BCC hinzufügen'}</span>
                      {showCcBcc ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    </button>
                  </div>
                  <input
                    type="text"
                    value={recipient}
                    onFocus={() => setShowContactSuggestions(true)}
                    onChange={(e) => {
                      setRecipient(e.target.value);
                      setShowContactSuggestions(true);
                      setActionError(null);
                    }}
                    placeholder="name@beispiel.de oder mehrere mit Komma"
                    className="w-full px-3.5 py-2 text-xs rounded-xl bg-slate-900 border border-slate-800 focus:border-cyan-400 text-white focus:outline-none"
                  />

                  {showContactSuggestions && filteredContacts.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {filteredContacts.map((c) => (
                        <button
                          key={c.email}
                          type="button"
                          onClick={() => applyContactSuggestion(c.email)}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-cyan-950/60 border border-slate-800 hover:border-cyan-500/40 text-[11px] text-slate-300 hover:text-cyan-200 transition cursor-pointer truncate max-w-full"
                        >
                          {c.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {showCcBcc && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-400 mb-1">CC:</label>
                      <input
                        type="text"
                        value={cc}
                        onChange={(e) => {
                          setCc(e.target.value);
                          setActionError(null);
                        }}
                        placeholder="cc@beispiel.de"
                        className="w-full px-3 py-2 text-xs rounded-xl bg-slate-900 border border-slate-800 focus:border-cyan-400 text-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-400 mb-1">BCC:</label>
                      <input
                        type="text"
                        value={bcc}
                        onChange={(e) => {
                          setBcc(e.target.value);
                          setActionError(null);
                        }}
                        placeholder="bcc@beispiel.de"
                        className="w-full px-3 py-2 text-xs rounded-xl bg-slate-900 border border-slate-800 focus:border-cyan-400 text-white focus:outline-none"
                      />
                    </div>
                  </div>
                )}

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
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <label className="text-[11px] font-medium text-slate-400">
                      Nachricht ({wordCount} Wörter · Strg+Enter zum Senden):
                    </label>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleAiRefine('Mache den Text kürzer und prägnanter.')}
                        disabled={isGeneratingAi}
                        className="px-2 py-0.5 text-[10px] rounded-lg bg-slate-900 hover:bg-slate-800 text-cyan-400 border border-slate-800 transition cursor-pointer disabled:opacity-40"
                      >
                        Kürzer
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAiRefine('Formuliere den Text freundlicher und herzlicher.')}
                        disabled={isGeneratingAi}
                        className="px-2 py-0.5 text-[10px] rounded-lg bg-slate-900 hover:bg-slate-800 text-cyan-400 border border-slate-800 transition cursor-pointer disabled:opacity-40"
                      >
                        Freundlicher
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAiRefine('Formuliere den Text höflich und professionell in der Sie-Form.')}
                        disabled={isGeneratingAi}
                        className="px-2 py-0.5 text-[10px] rounded-lg bg-slate-900 hover:bg-slate-800 text-cyan-400 border border-slate-800 transition cursor-pointer disabled:opacity-40"
                      >
                        Formeller (Sie)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAiRefine('Formuliere den Text klar, direkt und lösungsorientiert mit konkretem nächsten Schritt.')}
                        disabled={isGeneratingAi}
                        className="px-2 py-0.5 text-[10px] rounded-lg bg-slate-900 hover:bg-slate-800 text-amber-300 border border-slate-800 transition cursor-pointer disabled:opacity-40"
                      >
                        Klar & direkt
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAiRefine('Optimiere den Text professionell, klar und flüssig.')}
                        disabled={isGeneratingAi}
                        className="px-2 py-0.5 text-[10px] rounded-lg bg-cyan-950/80 hover:bg-cyan-900 text-cyan-300 border border-cyan-500/40 transition cursor-pointer flex items-center gap-1 disabled:opacity-40"
                      >
                        <Sparkles className="w-2.5 h-2.5" />
                        <span>{isGeneratingAi ? 'Optimiere...' : 'KI-Optimieren'}</span>
                      </button>
                    </div>
                  </div>
                  <textarea
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !isSubmitting && !isGeneratingAi) {
                        e.preventDefault();
                        void handleConfirmAction(false);
                      }
                    }}
                    rows={6}
                    placeholder="E-Mail Inhalt..."
                    className="w-full p-3 text-xs rounded-xl bg-slate-900 border border-slate-800 focus:border-cyan-400 text-slate-200 focus:outline-none leading-relaxed resize-y font-sans"
                  />
                </div>

                {/* Attachments List + Drop/Upload Trigger */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        className="hidden"
                        onChange={(e) => void handleFilesSelected(e.target.files)}
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-cyan-500/40 text-xs text-slate-300 hover:text-cyan-300 flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <Paperclip className="w-3.5 h-3.5 text-cyan-400" />
                        <span>Datei anhängen</span>
                      </button>
                      <span className="text-[11px] text-slate-500">
                        {attachments.length > 0
                          ? `${attachments.length} Anhang${attachments.length === 1 ? '' : 'e'} (${formatFileSize(totalAttachmentBytes)} / 18 MB)`
                          : 'Oder Datei hierher ziehen'}
                      </span>
                    </div>
                  </div>

                  {attachments.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {attachments.map((att) => (
                        <div
                          key={att.id}
                          className="pl-2.5 pr-1.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-200 flex items-center gap-1.5"
                        >
                          <FileIcon className="w-3 h-3 text-cyan-400 shrink-0" />
                          <span className="truncate max-w-[180px]">{att.filename}</span>
                          <span className="text-slate-500">{formatFileSize(att.size)}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                            }
                            className="p-0.5 text-slate-400 hover:text-rose-300 rounded cursor-pointer"
                            aria-label={`${att.filename} entfernen`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Custom AI tweak input */}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={aiInstruction}
                    onChange={(e) => setAiInstruction(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && aiInstruction.trim() && !isGeneratingAi) {
                        e.preventDefault();
                        void handleAiRefine();
                      }
                    }}
                    placeholder="KI-Änderungswunsch (z. B. Auf Englisch übersetzen, Termin auf Freitag ändern...)"
                    className="flex-1 px-3 py-1.5 text-xs rounded-xl bg-slate-900 border border-slate-800 focus:border-cyan-400 text-white placeholder-slate-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleAiRefine()}
                    disabled={isGeneratingAi || !aiInstruction.trim()}
                    className="px-3 py-1.5 text-xs rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 transition cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    Anpassen
                  </button>
                </div>
              </div>
            )
          ) : (
            <div className="space-y-3">
              {request.details && (
                <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 text-xs space-y-1.5">
                  {Object.entries(request.details).map(([key, val]) => (
                    <div key={key} className="flex justify-between gap-2">
                      <span className="text-slate-400 shrink-0">{key}:</span>
                      <span className={`${isDestructive ? 'text-rose-200' : 'text-cyan-300'} font-medium text-right break-words`}>
                        {String(val)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {request.affectedItems && request.affectedItems.length > 0 && (
                <div className="p-3 rounded-xl bg-rose-950/25 border border-rose-500/30 space-y-1.5">
                  <div className="text-[11px] font-semibold text-rose-300">
                    Betroffene Einträge ({request.affectedItems.length}):
                  </div>
                  <ul className="max-h-40 overflow-y-auto space-y-1 text-xs text-slate-200">
                    {request.affectedItems.slice(0, 20).map((item, idx) => (
                      <li key={idx} className="truncate flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-rose-400 shrink-0" />
                        <span className="truncate">{item}</span>
                      </li>
                    ))}
                    {request.affectedItems.length > 20 && (
                      <li className="text-[11px] text-slate-400 pl-3">
                        ... und {request.affectedItems.length - 20} weitere
                      </li>
                    )}
                  </ul>
                </div>
              )}
            </div>
          )}

          {draftSavedNotice && (
            <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{draftSavedNotice}</span>
            </div>
          )}

          {actionError && (
            <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-200 text-xs flex flex-col gap-2">
              <span>{actionError}</span>
              {onConnectGoogle &&
                /authentifiziert|google|sitzung|verbinden|berechtigung|scope/i.test(actionError) && (
                  <button
                    type="button"
                    disabled={isConnectingGoogle || isSubmitting}
                    onClick={async () => {
                      setIsConnectingGoogle(true);
                      try {
                        const ok = await onConnectGoogle();
                        if (ok !== false) {
                          setActionError(null);
                          if (isEmail) {
                            await handleConfirmAction(true);
                          }
                        }
                      } catch {
                        // keep error visible if sign-in cancelled
                      } finally {
                        setIsConnectingGoogle(false);
                      }
                    }}
                    className="self-start px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>
                      {isConnectingGoogle
                        ? 'Verbinde Google...'
                        : isEmail
                          ? 'Mit Google verbinden & absenden'
                          : 'Mit Google Workspace verbinden'}
                    </span>
                  </button>
                )}
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-800/80">
            {isEmail ? (
              <button
                type="button"
                disabled={isProcessing || isSubmitting || isSavingDraft || isGeneratingAi}
                onClick={handleSaveAsDraft}
                className="px-3.5 py-2 text-xs font-medium text-cyan-300 hover:text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition cursor-pointer border border-slate-800 flex items-center gap-1.5 disabled:opacity-40"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                <span>{isSavingDraft ? 'Speichere...' : 'Als Entwurf speichern'}</span>
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2.5 ml-auto">
              <button
                type="button"
                disabled={isProcessing || isSubmitting || isSavingDraft}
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
                disabled={isProcessing || isSubmitting || isSavingDraft || isGeneratingAi || isConnectingGoogle}
                onClick={() => handleConfirmAction(false)}
                className={`px-5 py-2 text-xs font-bold rounded-xl transition cursor-pointer flex items-center gap-2 disabled:opacity-50 ${
                  isDestructive
                    ? 'text-white bg-rose-600 hover:bg-rose-500 shadow-[0_0_15px_rgba(225,29,72,0.35)]'
                    : 'text-slate-950 bg-gradient-to-r from-cyan-400 to-sky-400 hover:from-cyan-300 hover:to-sky-300 shadow-[0_0_15px_rgba(6,182,212,0.35)]'
                }`}
              >
                {isProcessing || isSubmitting || isConnectingGoogle ? (
                  <>
                    <div
                      className={`w-3.5 h-3.5 border-2 border-t-transparent rounded-full animate-spin ${
                        isDestructive ? 'border-white' : 'border-slate-950'
                      }`}
                    />
                    <span>
                      {isConnectingGoogle
                        ? 'Verbinde...'
                        : isDestructive
                          ? 'Wird gelöscht...'
                          : 'Wird gesendet...'}
                    </span>
                  </>
                ) : (
                  <>
                    {isDestructive ? <Trash2 className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
                    <span>
                      {request.confirmLabel ||
                        (isEmail
                          ? 'E-Mail absenden'
                          : request.type === 'delete_email'
                            ? 'In Papierkorb verschieben'
                            : isDestructive
                              ? 'Endgültig löschen'
                              : 'Bestätigen')}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
