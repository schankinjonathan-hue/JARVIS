import React, { useMemo, useState } from 'react';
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
  FileText,
  Edit3,
  Trash2,
  Check,
  Loader2,
  HelpCircle,
  LogIn,
  Search,
  Archive,
  MailOpen,
  Plus,
  Paperclip,
  Forward,
  Copy,
  X,
} from 'lucide-react';
import { EmailMessage, extractRecentContacts, markEmailAsUnread, sendEmail } from '../services/gmail';
import { CalendarEvent, createCalendarEvent } from '../services/calendar';
import { ConfirmationRequest } from './ConfirmationModal';
import {
  KundenAnfrageResult,
  countWords,
  runKundenAnfrageSkill,
} from '../services/skills';

interface Props {
  emails: EmailMessage[];
  sentEmails?: EmailMessage[];
  isLoading: boolean;
  onRefresh: () => void;
  onRunTriage: () => void;
  onRequestSendEmail: (req: ConfirmationRequest) => void;
  onRequestCreateMeeting: (req: ConfirmationRequest) => void;
  calendarEvents?: CalendarEvent[];
  isWorkspaceConnected?: boolean;
  userMd?: string;
  senderName?: string;
  senderEmail?: string;
  onOpenUserMdSettings?: () => void;
  onEmailReplyConfirmed?: (emailId: string) => void;
  onEmailSent?: () => void;
  onConnectGoogle?: () => void;
  onMarkAsRead?: (id: string) => Promise<void>;
  onArchiveEmail?: (id: string) => Promise<void>;
  onTrashEmail?: (id: string) => Promise<void>;
  onRequestDeleteEmails?: (req: ConfirmationRequest) => void;
}

export const AutonomousEmailHub: React.FC<Props> = ({
  emails,
  sentEmails = [],
  isLoading,
  onRefresh,
  onRunTriage,
  onRequestSendEmail,
  onRequestCreateMeeting,
  calendarEvents = [],
  isWorkspaceConnected = false,
  userMd,
  senderName = '',
  senderEmail = '',
  onOpenUserMdSettings,
  onEmailReplyConfirmed,
  onEmailSent,
  onConnectGoogle,
  onMarkAsRead,
  onArchiveEmail,
  onTrashEmail,
  onRequestDeleteEmails,
}) => {
  const [selectedEmail, setSelectedEmail] = useState<EmailMessage | null>(null);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [customReply, setCustomReply] = useState<string>('');
  const [isSendingDiscordTest, setIsSendingDiscordTest] = useState(false);
  const [discordFeedback, setDiscordFeedback] = useState<string | null>(null);

  // Search & category filter
  const [searchQuery, setSearchQuery] = useState('');
  const [emailFilter, setEmailFilter] = useState<'all' | 'unread' | 'urgent' | 'inquiries' | 'sent'>('all');

  // Inline Compose New Email Panel
  const [showComposePanel, setShowComposePanel] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeHint, setComposeHint] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [isDraftingCompose, setIsDraftingCompose] = useState(false);
  const [composeError, setComposeError] = useState<string | null>(null);
  const [emailStatusBanner, setEmailStatusBanner] = useState<string | null>(null);
  const [isMutatingEmail, setIsMutatingEmail] = useState(false);

  const fromHeader = useMemo(() => {
    const cleanEmail = senderEmail.trim();
    if (!cleanEmail) return undefined;
    const cleanName = senderName.trim();
    return cleanName ? `${cleanName} <${cleanEmail}>` : cleanEmail;
  }, [senderName, senderEmail]);

  const recentContacts = useMemo(
    () => extractRecentContacts([...emails, ...sentEmails], senderEmail),
    [emails, sentEmails, senderEmail]
  );

  // Skill kunden-anfrage state for selected email
  const [emailSkillResult, setEmailSkillResult] = useState<KundenAnfrageResult | null>(null);
  const [isRunningEmailSkill, setIsRunningEmailSkill] = useState(false);
  const [emailSkillError, setEmailSkillError] = useState<string | null>(null);
  const [emailClarificationInput, setEmailClarificationInput] = useState('');
  const [showEmailChangeBox, setShowEmailChangeBox] = useState(false);
  const [emailChangeInstruction, setEmailChangeInstruction] = useState('');

  // Manual Kundenanfrage tester panel (works even without Gmail connected)
  const [showManualInquiry, setShowManualInquiry] = useState(false);
  const [manualSender, setManualSender] = useState('');
  const [manualSubject, setManualSubject] = useState('');
  const [manualInquiryText, setManualInquiryText] = useState('');
  const [manualSkillResult, setManualSkillResult] = useState<KundenAnfrageResult | null>(null);
  const [manualDraftText, setManualDraftText] = useState('');
  const [isRunningManualSkill, setIsRunningManualSkill] = useState(false);
  const [manualSkillError, setManualSkillError] = useState<string | null>(null);
  const [manualClarificationInput, setManualClarificationInput] = useState('');
  const [showManualChangeBox, setShowManualChangeBox] = useState(false);
  const [manualChangeInstruction, setManualChangeInstruction] = useState('');

  const feedbackTimerRef = React.useRef<number | null>(null);

  const filteredEmails = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sourceList = emailFilter === 'sent' ? sentEmails : emails;
    return sourceList.filter((e) => {
      if (emailFilter === 'unread' && !e.isUnread) return false;
      if (
        emailFilter === 'urgent' &&
        !e.isEmergency &&
        !(e.urgencyScore && e.urgencyScore >= 7) &&
        e.category !== 'urgent'
      ) {
        return false;
      }
      if (emailFilter === 'inquiries' && !e.isCustomerInquiry) return false;
      if (!q) return true;
      return (
        e.subject.toLowerCase().includes(q) ||
        e.senderName.toLowerCase().includes(q) ||
        e.from.toLowerCase().includes(q) ||
        (e.to || '').toLowerCase().includes(q) ||
        (e.snippet || '').toLowerCase().includes(q) ||
        (e.summary || '').toLowerCase().includes(q)
      );
    });
  }, [emails, sentEmails, searchQuery, emailFilter]);

  const handleGenerateComposeDraft = async () => {
    const hint = composeHint.trim() || composeSubject.trim();
    if (!hint || isDraftingCompose) return;
    setIsDraftingCompose(true);
    setComposeError(null);
    try {
      const res = await fetch('/api/gemini/compose-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: hint,
          recipient: composeTo.trim() || 'Empfänger',
          currentSubject: composeSubject.trim(),
          currentBody: composeBody.trim(),
          senderName: senderName.trim(),
          tone: 'freundlich, klar, passend zum Kontext',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || (!data?.body && !data?.subject)) {
        throw new Error(data?.error || 'KI-Entwurf konnte nicht generiert werden.');
      }
      if (data.subject && !composeSubject.trim()) setComposeSubject(data.subject);
      if (data.body) setComposeBody(data.body);
    } catch (err: any) {
      setComposeError(err?.message || 'Fehler bei der E-Mail-Entwurfserstellung.');
    } finally {
      setIsDraftingCompose(false);
    }
  };

  const handleSendComposedEmail = () => {
    if (!composeBody.trim()) return;
    onRequestSendEmail({
      type: 'send_email',
      title: 'Neue E-Mail prüfen & absenden',
      description: composeTo.trim()
        ? `Entwurf vor dem Versand an ${composeTo.trim()} bestätigen:`
        : 'Bitte Empfänger-Adresse prüfen und Versand bestätigen:',
      emailDraft: {
        to: composeTo.trim(),
        subject: composeSubject.trim() || 'Mitteilung',
        body: composeBody,
      },
      onConfirm: async (editedData) => {
        const targetTo = editedData?.to || composeTo.trim();
        await sendEmail({
          to: targetTo,
          cc: editedData?.cc,
          bcc: editedData?.bcc,
          from: fromHeader,
          subject: editedData?.subject || composeSubject.trim() || 'Mitteilung',
          body: editedData?.body || composeBody,
          attachments: editedData?.attachments,
        });
        onEmailSent?.();
        setShowComposePanel(false);
        setComposeTo('');
        setComposeSubject('');
        setComposeHint('');
        setComposeBody('');
        showEmailStatus(`E-Mail an ${targetTo} erfolgreich versendet.`);
      },
    });
  };

  const [copiedEmail, setCopiedEmail] = useState(false);

  const showEmailStatus = (msg: string) => {
    setEmailStatusBanner(msg);
    if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = window.setTimeout(() => setEmailStatusBanner(null), 6500);
  };

  const selectedBulkEmails = useMemo(
    () => filteredEmails.filter((e) => selectedIds[e.id]),
    [filteredEmails, selectedIds]
  );

  const toggleSelectEmail = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const requestDeleteEmailList = (targets: EmailMessage[]) => {
    if (!onTrashEmail || !onRequestDeleteEmails || targets.length === 0) return;
    if (targets.length === 1) {
      const target = targets[0];
      onRequestDeleteEmails({
        type: 'delete_email',
        title: 'E-Mail in den Papierkorb verschieben',
        description: `Möchtest du diese E-Mail in den Gmail-Papierkorb verschieben?`,
        details: {
          Betreff: target.subject,
          Von: target.isSent ? `Gesendet an ${target.to}` : target.from,
          Datum: formatEmailDate(target.date, true),
        },
        confirmLabel: 'In Papierkorb',
        onConfirm: async () => {
          setIsMutatingEmail(true);
          try {
            await onTrashEmail(target.id);
            if (selectedEmail?.id === target.id) setSelectedEmail(null);
            setSelectedIds((prev) => {
              const next = { ...prev };
              delete next[target.id];
              return next;
            });
            showEmailStatus('E-Mail in den Papierkorb verschoben.');
          } finally {
            setIsMutatingEmail(false);
          }
        },
      });
      return;
    }

    onRequestDeleteEmails({
      type: 'delete_email',
      title: `${targets.length} E-Mails in den Papierkorb verschieben`,
      description: `Möchtest du alle ${targets.length} ausgewählten E-Mails in den Gmail-Papierkorb verschieben?`,
      affectedItems: targets.map((t) => `${t.senderName}: ${t.subject}`),
      confirmLabel: `${targets.length} löschen`,
      onConfirm: async () => {
        setIsMutatingEmail(true);
        try {
          for (const t of targets) {
            await onTrashEmail(t.id);
          }
          if (selectedEmail && targets.some((t) => t.id === selectedEmail.id)) {
            setSelectedEmail(null);
          }
          setSelectedIds({});
          showEmailStatus(`${targets.length} E-Mails in den Papierkorb verschoben.`);
        } finally {
          setIsMutatingEmail(false);
        }
      },
    });
  };

  const filterCounts = useMemo(() => {
    let unread = 0;
    let urgent = 0;
    let inquiries = 0;
    for (const e of emails) {
      if (e.isUnread) unread += 1;
      if (e.isEmergency || (e.urgencyScore && e.urgencyScore >= 7) || e.category === 'urgent') {
        urgent += 1;
      }
      if (e.isCustomerInquiry) inquiries += 1;
    }
    return { unread, urgent, inquiries };
  }, [emails]);

  React.useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  React.useEffect(() => {
    if (!showComposePanel) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowComposePanel(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showComposePanel]);

  const formatEmailDate = (raw: string, withTime = false) => {
    const ms = Date.parse(raw);
    if (!raw || Number.isNaN(ms)) return 'Aktuell';
    return withTime ? new Date(ms).toLocaleString('de-DE') : new Date(ms).toLocaleDateString('de-DE');
  };

  const handleOpenEmail = (email: EmailMessage) => {
    setSelectedEmail(email);
    setCustomReply(email.suggestedReply || '');
    setEmailSkillError(null);
    setEmailClarificationInput('');
    setShowEmailChangeBox(false);
    setEmailChangeInstruction('');

    if (email.isCustomerInquiry) {
      setEmailSkillResult({
        status: email.inquiryStatus === 'unklar' ? 'unklar' : 'draft_ready',
        matchedOffer: email.matchedOffer || null,
        clarificationQuestion: email.clarificationQuestion || null,
        draft: email.suggestedReply || '',
        wordCount: countWords(email.suggestedReply || ''),
        proposedSlot: email.proposedSlot || null,
        footer: 'Senden? ja / ändern / verwerfen',
        calendarChecked: isWorkspaceConnected,
        usedUserMd: Boolean(userMd && userMd.trim()),
      });
    } else {
      setEmailSkillResult(null);
    }
  };

  const handleRunSkillOnSelectedEmail = async (opts?: {
    clarificationAnswer?: string;
    changeInstruction?: string;
  }) => {
    if (!selectedEmail) return;
    setIsRunningEmailSkill(true);
    setEmailSkillError(null);
    try {
      const result = await runKundenAnfrageSkill({
        inquiryText: selectedEmail.bodyText || selectedEmail.snippet || selectedEmail.subject,
        senderName: selectedEmail.senderName,
        senderEmail: selectedEmail.from,
        subject: selectedEmail.subject,
        userMd,
        calendarEvents,
        calendarConnected: isWorkspaceConnected,
        clarificationAnswer: opts?.clarificationAnswer,
        previousDraft: opts?.changeInstruction ? customReply : undefined,
        changeInstruction: opts?.changeInstruction,
      });
      setEmailSkillResult(result);
      if (result.draft) {
        setCustomReply(result.draft);
      }
      if (opts?.clarificationAnswer) setEmailClarificationInput('');
      if (opts?.changeInstruction) {
        setEmailChangeInstruction('');
        setShowEmailChangeBox(false);
      }
    } catch (err: any) {
      setEmailSkillError(err?.message || 'Kundenanfrage-Entwurf konnte nicht erstellt werden.');
    } finally {
      setIsRunningEmailSkill(false);
    }
  };

  const handleRunManualSkill = async (opts?: {
    clarificationAnswer?: string;
    changeInstruction?: string;
  }) => {
    if (!manualInquiryText.trim()) return;
    setIsRunningManualSkill(true);
    setManualSkillError(null);
    try {
      const senderRaw = manualSender.trim();
      const emailMatch = senderRaw.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
      const result = await runKundenAnfrageSkill({
        inquiryText: manualInquiryText.trim(),
        senderName: senderRaw,
        senderEmail: emailMatch ? emailMatch[1] : '',
        subject: manualSubject.trim(),
        userMd,
        calendarEvents,
        calendarConnected: isWorkspaceConnected,
        clarificationAnswer: opts?.clarificationAnswer,
        previousDraft: opts?.changeInstruction ? manualDraftText : undefined,
        changeInstruction: opts?.changeInstruction,
      });
      setManualSkillResult(result);
      setManualDraftText(result.draft || '');
      if (opts?.clarificationAnswer) setManualClarificationInput('');
      if (opts?.changeInstruction) {
        setManualChangeInstruction('');
        setShowManualChangeBox(false);
      }
    } catch (err: any) {
      setManualSkillError(err?.message || 'Kundenanfrage-Entwurf konnte nicht erstellt werden.');
    } finally {
      setIsRunningManualSkill(false);
    }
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

    const replySubject = /^re:/i.test(email.subject.trim()) ? email.subject : `Re: ${email.subject}`;
    const defaultRecipient = email.isSent ? email.to || email.from : email.from;

    onRequestSendEmail({
      type: 'send_email',
      title: email.isSent ? 'Nachfass-E-Mail absenden' : 'E-Mail-Antwort absenden',
      description: `${email.isSent ? 'Nachricht an' : 'Antwort an'} ${email.isSent ? defaultRecipient : email.senderName} vor dem Versand prüfen:`,
      details: {
        Empfänger: defaultRecipient,
        Betreff: replySubject,
        Antworttext: textToSend,
      },
      emailDraft: {
        to: defaultRecipient,
        subject: replySubject,
        body: textToSend,
        inReplyTo: email.messageIdHeader || undefined,
        threadId: email.threadId,
        replyContext: {
          senderName: email.senderName,
          originalSubject: email.subject,
          originalSnippet: email.snippet || email.bodyText?.slice(0, 350),
        },
      },
      onConfirm: async (editedData) => {
        const targetTo = editedData?.to || defaultRecipient;
        await sendEmail({
          to: targetTo,
          cc: editedData?.cc,
          bcc: editedData?.bcc,
          from: fromHeader,
          subject: editedData?.subject || replySubject,
          body: editedData?.body || textToSend,
          inReplyTo: email.messageIdHeader || undefined,
          threadId: email.threadId,
          attachments: editedData?.attachments,
        });
        onEmailReplyConfirmed?.(email.id);
        onEmailSent?.();
        setSelectedEmail(null);
        setEmailSkillResult(null);
        showEmailStatus(`Antwort an ${targetTo} erfolgreich versendet.`);
      },
    });
  };

  const handleSendManualDraft = () => {
    if (!manualDraftText.trim()) return;
    const senderRaw = manualSender.trim();
    const emailMatch = senderRaw.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
    const to = emailMatch ? emailMatch[1] : '';
    const subject = manualSubject.trim()
      ? /^re:/i.test(manualSubject.trim())
        ? manualSubject.trim()
        : `Re: ${manualSubject.trim()}`
      : 'Antwort auf deine Anfrage';

    onRequestSendEmail({
      type: 'send_email',
      title: 'Kundenanfrage-Entwurf absenden',
      description: to
        ? `Entwurf vor dem Versand an ${to} prüfen:`
        : 'Bitte gib noch die Empfänger-Adresse an und bestätige den Versand:',
      emailDraft: {
        to,
        subject,
        body: manualDraftText,
      },
      onConfirm: async (editedData) => {
        const targetTo = editedData?.to || to;
        await sendEmail({
          to: targetTo,
          cc: editedData?.cc,
          bcc: editedData?.bcc,
          from: fromHeader,
          subject: editedData?.subject || subject,
          body: editedData?.body || manualDraftText,
          attachments: editedData?.attachments,
        });
        onEmailSent?.();
        setManualSkillResult(null);
        setManualDraftText('');
        setManualInquiryText('');
        setManualSender('');
        setManualSubject('');
        showEmailStatus(`Kundenanfrage-Antwort an ${targetTo} versendet.`);
      },
    });
  };

  const handleAddMeetingFromEmail = (email: EmailMessage) => {
    if (!email.meetingDetected) return;
    const meeting = email.meetingDetected;

    const title = meeting.proposedTitle || `Besprechung: ${email.subject}`;
    const dateStr =
      meeting.proposedDate ||
      new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Berlin' });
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
        await createCalendarEvent({
          summary: title,
          startDateTime,
          endDateTime,
          description: `Erstellt aus E-Mail von ${email.senderName}:\n\n${email.snippet}`,
        });
      },
    });
  };

  const getCategoryLabel = (email: EmailMessage) => {
    if (email.isEmergency || (email.urgencyScore && email.urgencyScore >= 8)) {
      return (
        <span className="text-xs font-semibold text-rose-300 flex items-center gap-1 whitespace-nowrap shrink-0">
          <Flame className="w-3.5 h-3.5 text-rose-400" />
          <span>Kritisch</span>
        </span>
      );
    }

    switch (email.category) {
      case 'urgent':
        return <span className="text-xs font-semibold text-rose-300 whitespace-nowrap shrink-0">Dringend</span>;
      case 'action_needed':
        return <span className="text-xs font-semibold text-amber-300 whitespace-nowrap shrink-0">Handlung nötig</span>;
      case 'fyi':
        return <span className="text-xs font-medium text-sky-300 whitespace-nowrap shrink-0">Info</span>;
      case 'newsletter':
        return <span className="text-xs font-medium text-slate-400 whitespace-nowrap shrink-0">Newsletter</span>;
      default:
        return <span className="text-xs font-medium text-cyan-300 whitespace-nowrap shrink-0">Eingang</span>;
    }
  };

  const selectedWordCount = countWords(customReply);
  const manualWordCount = countWords(manualDraftText);

  return (
    <div className="space-y-3.5">
      {/* Compact Discord Sentinel Webhook Status Bar */}
      <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-rose-950/80 border border-rose-500/40 text-rose-400 shrink-0">
            <ShieldAlert className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2 text-xs">
              <span className="font-bold text-white tracking-wide">DISCORD E-MAIL WACHE</span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span className="font-mono text-emerald-400">Aktiv</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Kritische E-Mails lösen automatisch einen Discord-Alarm aus.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleSendDiscordTest}
            disabled={isSendingDiscordTest}
            className="px-3 py-1.5 rounded-xl bg-rose-600/25 border border-rose-500/50 hover:bg-rose-600/40 text-rose-200 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <BellRing className={`w-3.5 h-3.5 ${isSendingDiscordTest ? 'animate-bounce' : ''}`} />
            <span>{isSendingDiscordTest ? 'Sende Alarm...' : 'Test-Alarm'}</span>
          </button>
        </div>
      </div>

      {discordFeedback && (
        <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-slate-200 flex items-center gap-2">
          <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{discordFeedback}</span>
        </div>
      )}

      {emailStatusBanner && (
        <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-xs text-emerald-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{emailStatusBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setEmailStatusBanner(null)}
            className="text-emerald-300 hover:text-white text-[11px] font-medium px-2 py-0.5 rounded-lg hover:bg-emerald-900/50 cursor-pointer"
          >
            OK
          </button>
        </div>
      )}

      {/* Header with autonomous controls + Kundenanfrage Skill trigger */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-4 rounded-2xl bg-slate-950/60 border border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-cyan-400" />
            <h2 className="text-base font-bold text-white tracking-wide">
              E-Mail-Zentrale & Kundenanfragen
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Analysiert E-Mails und erstellt sichere Antwortentwürfe über den Skill <span className="font-mono text-cyan-300">kunden-anfrage</span> (nie automatischer Versand).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenUserMdSettings && (
            <button
              type="button"
              onClick={onOpenUserMdSettings}
              className="px-3 py-2 text-xs font-medium rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileText className="w-3.5 h-3.5 text-cyan-400" />
              <span>USER.md Angebote</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowComposePanel((prev) => !prev)}
            className={`px-3 py-2 text-xs font-semibold rounded-xl border flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
              showComposePanel
                ? 'bg-cyan-950/60 border-cyan-400 text-cyan-300'
                : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-100'
            }`}
          >
            <Plus className="w-3.5 h-3.5 text-cyan-400" />
            <span>Neue E-Mail</span>
          </button>

          <button
            type="button"
            onClick={() => setShowManualInquiry((prev) => !prev)}
            className={`px-3 py-2 text-xs font-semibold rounded-xl border flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
              showManualInquiry
                ? 'bg-cyan-950/60 border-cyan-400 text-cyan-300'
                : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-100'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
            <span>Neue Kundenanfrage prüfen</span>
          </button>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="p-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-500/40 text-slate-300 hover:text-white transition cursor-pointer shrink-0"
            title="Aktualisieren"
            aria-label="Aktualisieren"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-cyan-400' : ''}`} />
          </button>

          <button
            type="button"
            onClick={onRunTriage}
            disabled={isLoading || emails.length === 0}
            className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Autonome Triage starten</span>
          </button>
        </div>
      </div>

      {/* Inline Compose New Email Panel */}
      {showComposePanel && (
        <div className="p-4 sm:p-5 rounded-2xl bg-slate-950 border border-cyan-500/40 space-y-3.5">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-white">Neue E-Mail verfassen</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Entwurf optional per KI generieren — Versand erfolgt erst nach deiner Bestätigung.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowComposePanel(false)}
              className="text-xs text-slate-400 hover:text-white px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer shrink-0 whitespace-nowrap"
            >
              Schließen
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={composeTo}
              onChange={(e) => setComposeTo(e.target.value)}
              placeholder="Empfänger (z. B. name@firma.de, weitere mit Komma)"
              className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 focus:border-cyan-400 focus:outline-none text-xs text-white placeholder-slate-500"
            />
            <input
              type="text"
              value={composeSubject}
              onChange={(e) => setComposeSubject(e.target.value)}
              placeholder="Betreff"
              className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 focus:border-cyan-400 focus:outline-none text-xs text-white placeholder-slate-500"
            />
          </div>

          {recentContacts.length > 0 && !composeTo.includes('@') && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-500">Kontakte:</span>
              {recentContacts.slice(0, 4).map((c) => (
                <button
                  key={c.email}
                  type="button"
                  onClick={() => setComposeTo(c.email)}
                  className="px-2 py-0.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[11px] text-cyan-300 cursor-pointer transition"
                >
                  {c.name}
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={composeHint}
              onChange={(e) => setComposeHint(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !isDraftingCompose && (composeHint.trim() || composeSubject.trim())) {
                  e.preventDefault();
                  void handleGenerateComposeDraft();
                }
              }}
              placeholder="Stichworte / KI-Auftrag (Enter = KI-Entwurf erstellen)"
              className="flex-1 px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 focus:border-cyan-400 focus:outline-none text-xs text-white placeholder-slate-500"
            />
            <button
              type="button"
              onClick={handleGenerateComposeDraft}
              disabled={isDraftingCompose || (!composeHint.trim() && !composeSubject.trim())}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-cyan-500/30 text-cyan-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              {isDraftingCompose ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>KI-Entwurf</span>
            </button>
          </div>

          {composeError && (
            <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
              {composeError}
            </div>
          )}

          <textarea
            value={composeBody}
            onChange={(e) => setComposeBody(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && composeBody.trim()) {
                e.preventDefault();
                handleSendComposedEmail();
              }
            }}
            rows={5}
            placeholder="Nachrichtentext... (Strg+Enter für Prüfen & Senden)"
            className="w-full p-3.5 rounded-xl bg-slate-900 border border-slate-800 focus:border-cyan-400 focus:outline-none text-xs text-slate-100 leading-relaxed resize-y placeholder-slate-500"
          />

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleSendComposedEmail}
              disabled={!composeBody.trim()}
              className="px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Prüfen & Senden</span>
            </button>
          </div>
        </div>
      )}

      {/* Manual Kundenanfrage Tester Panel */}
      {showManualInquiry && (
        <div className="p-4 sm:p-5 rounded-2xl bg-slate-950 border border-cyan-500/40 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-white">Kundenanfrage direkt prüfen (Skill: kunden-anfrage)</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Füge eine Anfrage zu Preis, Verfügbarkeit oder Zusammenarbeit ein. Liest USER.md & Kalender und zeigt einen Entwurf — sendet niemals selbst.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowManualInquiry(false)}
              className="text-xs text-slate-400 hover:text-white px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer self-start sm:self-auto whitespace-nowrap shrink-0"
            >
              Ausblenden
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={manualSender}
              onChange={(e) => setManualSender(e.target.value)}
              placeholder="Absender / E-Mail (z. B. Max <max@firma.de>)"
              className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 focus:border-cyan-400 focus:outline-none text-xs text-white placeholder-slate-500"
            />
            <input
              type="text"
              value={manualSubject}
              onChange={(e) => setManualSubject(e.target.value)}
              placeholder="Betreff (z. B. Anfrage Website-Relaunch)"
              className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 focus:border-cyan-400 focus:outline-none text-xs text-white placeholder-slate-500"
            />
          </div>

          <textarea
            value={manualInquiryText}
            onChange={(e) => setManualInquiryText(e.target.value)}
            rows={3}
            placeholder="Eingehende Kundenanfrage hier einfügen, z. B.: Hallo, wir suchen jemanden für eine neue Landingpage. Was kostet das bei euch und wann hättet ihr Zeit für ein kurzes Gespräch?"
            className="w-full p-3.5 rounded-xl bg-slate-900 border border-slate-800 focus:border-cyan-400 focus:outline-none text-xs text-slate-100 leading-relaxed resize-y placeholder-slate-500"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[11px] text-slate-400">
              {isWorkspaceConnected
                ? `Google Kalender verbunden (${calendarEvents.length} Termine berücksichtigt)`
                : 'Google Kalender nicht verbunden — Terminvorschläge bleiben ohne Zusage'}
            </span>
            <button
              type="button"
              onClick={() => handleRunManualSkill()}
              disabled={isRunningManualSkill || !manualInquiryText.trim()}
              className="px-4 py-2 text-xs font-semibold rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {isRunningManualSkill ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{isRunningManualSkill ? 'Prüfe Anfrage...' : 'Entwurf erstellen (kunden-anfrage)'}</span>
            </button>
          </div>

          {manualSkillError && (
            <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
              {manualSkillError}
            </div>
          )}

          {manualSkillResult && (
            <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 space-y-3">
              {/* Metadata bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs border-b border-slate-800 pb-2.5">
                <div className="flex flex-wrap items-center gap-2 text-slate-300">
                  <span className={`font-semibold ${manualSkillResult.status === 'unklar' ? 'text-amber-300' : 'text-emerald-300'}`}>
                    {manualSkillResult.status === 'unklar' ? 'Unklar — Rückfrage nötig' : 'Entwurf bereit'}
                  </span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span>
                    Angebot: <strong className="text-white">{manualSkillResult.matchedOffer || 'Unklar'}</strong>
                  </span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="text-slate-400">
                    {manualSkillResult.calendarChecked
                      ? 'Kalender geprüft'
                      : 'Kalender nicht verbunden — keine Terminzusage'}
                  </span>
                </div>
                <span
                  className={`font-mono tabular-nums ${
                    manualWordCount > 120 ? 'text-amber-300 font-semibold' : 'text-slate-400'
                  }`}
                >
                  {manualWordCount} / 120 Wörter
                </span>
              </div>

              {manualSkillResult.status === 'unklar' && manualSkillResult.clarificationQuestion && (
                <div className="p-3.5 rounded-xl bg-amber-950/35 border border-amber-500/40 space-y-2.5">
                  <div className="flex items-start gap-2 text-xs text-amber-200">
                    <HelpCircle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">Rückfrage an dich (Regel: keinen Preis/Angebot erfinden):</p>
                      <p className="text-amber-100 mt-0.5">{manualSkillResult.clarificationQuestion}</p>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={manualClarificationInput}
                      onChange={(e) => setManualClarificationInput(e.target.value)}
                      placeholder="Fehlenden Preis / Angebot oder Hinweis eingeben..."
                      className="flex-1 px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-white placeholder-slate-500"
                    />
                    <button
                      type="button"
                      onClick={() => handleRunManualSkill({ clarificationAnswer: manualClarificationInput })}
                      disabled={isRunningManualSkill || !manualClarificationInput.trim()}
                      className="px-3.5 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      Mit Angabe neu generieren
                    </button>
                    {onOpenUserMdSettings && (
                      <button
                        type="button"
                        onClick={onOpenUserMdSettings}
                        className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-cyan-300 transition cursor-pointer whitespace-nowrap shrink-0"
                      >
                        USER.md bearbeiten
                      </button>
                    )}
                  </div>
                </div>
              )}

              <textarea
                value={manualDraftText}
                onChange={(e) => setManualDraftText(e.target.value)}
                rows={5}
                placeholder="Der Entwurf erscheint hier, sobald Angebot & Preis geklärt sind..."
                className="w-full p-3.5 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-400 focus:outline-none text-xs text-slate-100 leading-relaxed resize-y"
              />

              {showManualChangeBox && (
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={manualChangeInstruction}
                    onChange={(e) => setManualChangeInstruction(e.target.value)}
                    placeholder="Was soll geändert werden? (z. B. kürzer, anderer Terminvorschlag)"
                    className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-white placeholder-slate-500"
                  />
                  <button
                    type="button"
                    onClick={() => handleRunManualSkill({ changeInstruction: manualChangeInstruction })}
                    disabled={isRunningManualSkill || !manualChangeInstruction.trim()}
                    className="px-3.5 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-semibold transition cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    Entwurf anpassen
                  </button>
                </div>
              )}

              {/* Exact skill footer: Senden? ja / ändern / verwerfen */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
                <span className="text-xs font-mono text-cyan-300">
                  Senden? ja / ändern / verwerfen
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSendManualDraft}
                    disabled={!manualDraftText.trim()}
                    className="px-3.5 py-1.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Ja</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowManualChangeBox((prev) => !prev)}
                    className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Ändern</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setManualSkillResult(null);
                      setManualDraftText('');
                      setShowManualChangeBox(false);
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-rose-950/70 border border-slate-700 hover:border-rose-500/50 text-slate-300 hover:text-rose-200 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Verwerfen</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Live search and quick filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="E-Mails nach Absender, Betreff oder Inhalt durchsuchen..."
            className="w-full pl-9 pr-9 py-2 rounded-xl bg-slate-950/70 border border-slate-800 focus:border-cyan-400 focus:outline-none text-xs text-white placeholder-slate-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Suche leeren"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="inline-flex p-1 rounded-xl bg-slate-900 border border-slate-800 gap-1 shrink-0 overflow-x-auto">
          {(
            [
              { id: 'all', label: `Alle (${emails.length})` },
              { id: 'unread', label: `Ungelesen (${filterCounts.unread})` },
              { id: 'urgent', label: `Dringend (${filterCounts.urgent})` },
              { id: 'inquiries', label: `Kundenanfragen (${filterCounts.inquiries})` },
              { id: 'sent', label: `Gesendet (${sentEmails.length})` },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setEmailFilter(opt.id)}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium tabular-nums transition cursor-pointer whitespace-nowrap shrink-0 ${
                emailFilter === opt.id
                  ? 'bg-cyan-400 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Bulk action bar when emails are available */}
      {onTrashEmail && onRequestDeleteEmails && filteredEmails.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-950/75 border border-slate-800 text-xs">
          <div className="flex items-center gap-2 text-slate-300">
            <button
              type="button"
              onClick={() => {
                if (selectedBulkEmails.length === filteredEmails.length) {
                  setSelectedIds({});
                } else {
                  const next: Record<string, boolean> = {};
                  for (const item of filteredEmails) next[item.id] = true;
                  setSelectedIds(next);
                }
              }}
              className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 transition cursor-pointer whitespace-nowrap"
            >
              {selectedBulkEmails.length === filteredEmails.length
                ? 'Auswahl aufheben'
                : `Alle ${filteredEmails.length} markieren`}
            </button>
            {selectedBulkEmails.length > 0 && (
              <span className="text-cyan-300 font-medium tabular-nums">
                {selectedBulkEmails.length} ausgewählt
              </span>
            )}
          </div>
          {selectedBulkEmails.length > 0 && (
            <button
              type="button"
              disabled={isMutatingEmail}
              onClick={() => requestDeleteEmailList(selectedBulkEmails)}
              className="px-3 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/40 text-rose-200 font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{selectedBulkEmails.length} in Papierkorb</span>
            </button>
          )}
        </div>
      )}

      {/* Email Stream & Detail Split View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Email list */}
        <div className={`${selectedEmail ? 'lg:col-span-5' : 'lg:col-span-12'} space-y-2.5 max-h-[calc(100vh-340px)] overflow-y-auto pr-1`}>
          {filteredEmails.length === 0 && !isLoading && (
            <div className="p-6 text-center rounded-2xl bg-slate-950/40 border border-slate-800/80 text-slate-400 space-y-2.5">
              <Mail className="w-7 h-7 text-slate-600 mx-auto" />
              <p className="text-xs">
                {!isWorkspaceConnected
                  ? 'Gmail ist aktuell nicht verbunden. Verbinde dein Google-Konto für Live-Analysen.'
                  : emailFilter === 'sent'
                    ? 'Noch keine gesendeten E-Mails gefunden.'
                    : emails.length > 0
                      ? 'Keine E-Mails passen zu diesem Filter.'
                      : 'Keine aktuellen E-Mails im Posteingang gefunden.'}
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

          {filteredEmails.map((email) => {
            const isSelected = selectedEmail?.id === email.id;

            return (
              <div
                key={email.id}
                onClick={() => handleOpenEmail(email)}
                className={`p-3.5 rounded-xl border transition-all cursor-pointer relative overflow-hidden ${
                  isSelected
                    ? 'bg-slate-900 border-cyan-400/80'
                    : 'bg-slate-950/60 border-slate-800 hover:border-slate-700 hover:bg-slate-900/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    {onTrashEmail && onRequestDeleteEmails && (
                      <button
                        type="button"
                        onClick={(e) => toggleSelectEmail(email.id, e)}
                        aria-label={selectedIds[email.id] ? 'Auswahl aufheben' : 'E-Mail auswählen'}
                        className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition cursor-pointer ${
                          selectedIds[email.id]
                            ? 'bg-cyan-400 border-cyan-400 text-slate-950'
                            : 'bg-slate-900 border-slate-600 hover:border-cyan-400'
                        }`}
                      >
                        {selectedIds[email.id] && <Check className="w-3 h-3" />}
                      </button>
                    )}
                    {email.isUnread && !email.isSent && (
                      <span className="w-2 h-2 rounded-full bg-cyan-400 shrink-0" aria-label="Ungelesen" />
                    )}
                    <span className="text-xs font-semibold text-slate-200 truncate">
                      {email.isSent ? `An: ${email.to || email.senderName}` : email.senderName}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {email.isSent ? (
                      <span className="px-2 py-0.5 text-[11px] font-medium rounded-md bg-emerald-950/80 text-emerald-300 border border-emerald-500/40 shrink-0">
                        Gesendet
                      </span>
                    ) : (
                      getCategoryLabel(email)
                    )}
                    {onTrashEmail && onRequestDeleteEmails && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          requestDeleteEmailList([email]);
                        }}
                        title="In Papierkorb verschieben"
                        aria-label="E-Mail löschen"
                        className="p-1 rounded-md text-slate-500 hover:text-rose-400 hover:bg-rose-950/40 transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <h4 className="text-sm font-medium text-white mb-1 truncate">{email.subject}</h4>

                {email.summary ? (
                  <p className="text-xs text-cyan-300/90 bg-cyan-950/25 p-2 rounded-lg border border-cyan-500/20 mb-2">
                    {email.summary}
                  </p>
                ) : (
                  <p className="text-xs text-slate-400 line-clamp-2 mb-2">{email.snippet}</p>
                )}

                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 pt-2 border-t border-slate-800/60">
                  <span className="font-mono tabular-nums flex items-center gap-1.5">
                    <span>{formatEmailDate(email.date)}</span>
                    {email.hasAttachments && (
                      <Paperclip className="w-3 h-3 text-cyan-400" aria-label="Hat Anhang" />
                    )}
                  </span>
                  <div className="flex items-center gap-2 truncate">
                    {email.isCustomerInquiry && (
                      <span className={email.inquiryStatus === 'unklar' ? 'text-amber-300 font-medium' : 'text-emerald-300 font-medium'}>
                        {email.inquiryStatus === 'unklar'
                          ? 'Kundenanfrage · Unklar'
                          : 'Kundenanfrage · Entwurf bereit'}
                      </span>
                    )}
                    {email.discordAlertSent && (
                      <span className="text-rose-400 font-mono text-[10px]">
                        Discord alarmiert
                      </span>
                    )}
                    {!email.isCustomerInquiry && email.suggestedReply && (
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
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  {selectedEmail.isSent ? (
                    <span className="px-2 py-0.5 text-[11px] font-medium rounded-md bg-emerald-950/80 text-emerald-300 border border-emerald-500/40 shrink-0">
                      Gesendet
                    </span>
                  ) : (
                    getCategoryLabel(selectedEmail)
                  )}
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="text-xs text-slate-400 font-mono tabular-nums">
                    {formatEmailDate(selectedEmail.date, true)}
                  </span>
                </div>
                <h3 className="text-sm sm:text-base font-bold text-white">{selectedEmail.subject}</h3>
                {selectedEmail.isSent ? (
                  <p className="text-xs text-slate-300 mt-0.5 truncate">An: {selectedEmail.to || selectedEmail.from}</p>
                ) : (
                  <p className="text-xs text-slate-300 mt-0.5 truncate">
                    Von: {selectedEmail.from}
                    {selectedEmail.to ? ` · An: ${selectedEmail.to}` : ''}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    const fwdSubject = /^wg:|fwd:/i.test(selectedEmail.subject.trim())
                      ? selectedEmail.subject
                      : `Fwd: ${selectedEmail.subject}`;
                    const fwdBody = `\n\n--- Weitergeleitete Nachricht ---\nVon: ${selectedEmail.from}\nDatum: ${formatEmailDate(selectedEmail.date, true)}\nBetreff: ${selectedEmail.subject}\n\n${selectedEmail.bodyText || selectedEmail.snippet}`;
                    setComposeTo('');
                    setComposeSubject(fwdSubject);
                    setComposeBody(fwdBody);
                    setComposeHint('');
                    setShowComposePanel(true);
                  }}
                  className="text-xs text-slate-300 hover:text-cyan-300 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-500/40 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                  title="E-Mail weiterleiten"
                >
                  <Forward className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Weiterleiten</span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(
                        `Betreff: ${selectedEmail.subject}\nVon: ${selectedEmail.from}\n\n${selectedEmail.bodyText || selectedEmail.snippet}`
                      );
                      setCopiedEmail(true);
                      window.setTimeout(() => setCopiedEmail(false), 1800);
                    } catch {
                      // Clipboard unavailable
                    }
                  }}
                  className="text-xs text-slate-300 hover:text-white px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 hover:border-slate-500 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                  title="E-Mail-Text kopieren"
                >
                  {copiedEmail ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span className="hidden sm:inline">{copiedEmail ? 'Kopiert' : 'Kopieren'}</span>
                </button>

                {!selectedEmail.isSent && (selectedEmail.isUnread && onMarkAsRead ? (
                  <button
                    type="button"
                    disabled={isMutatingEmail}
                    onClick={async () => {
                      setIsMutatingEmail(true);
                      try {
                        await onMarkAsRead(selectedEmail.id);
                        setSelectedEmail((prev) => (prev ? { ...prev, isUnread: false } : null));
                        showEmailStatus('Als gelesen markiert.');
                      } finally {
                        setIsMutatingEmail(false);
                      }
                    }}
                    className="text-xs text-cyan-300 hover:text-white px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-500/40 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    <MailOpen className="w-3.5 h-3.5" />
                    <span>Gelesen</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isMutatingEmail}
                    onClick={async () => {
                      setIsMutatingEmail(true);
                      try {
                        await markEmailAsUnread(selectedEmail.id);
                        setSelectedEmail((prev) => (prev ? { ...prev, isUnread: true } : null));
                        onRefresh();
                        showEmailStatus('Als ungelesen markiert.');
                      } catch (err: any) {
                        setEmailSkillError(err?.message || 'Status konnte nicht geändert werden.');
                      } finally {
                        setIsMutatingEmail(false);
                      }
                    }}
                    className="text-xs text-slate-300 hover:text-cyan-300 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-500/40 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Ungelesen</span>
                  </button>
                ))}

                {!selectedEmail.isSent && onArchiveEmail && (
                  <button
                    type="button"
                    disabled={isMutatingEmail}
                    onClick={async () => {
                      setIsMutatingEmail(true);
                      try {
                        const targetId = selectedEmail.id;
                        await onArchiveEmail(targetId);
                        setSelectedEmail(null);
                        showEmailStatus('E-Mail archiviert.');
                      } finally {
                        setIsMutatingEmail(false);
                      }
                    }}
                    className="text-xs text-slate-300 hover:text-amber-300 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 hover:border-amber-500/40 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Archiv</span>
                  </button>
                )}

                {onTrashEmail && onRequestDeleteEmails && (
                  <button
                    type="button"
                    disabled={isMutatingEmail}
                    onClick={() => requestDeleteEmailList([selectedEmail])}
                    className="text-xs text-rose-300 hover:text-white px-2.5 py-1 rounded-lg bg-rose-950/50 hover:bg-rose-600/80 border border-rose-500/40 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 transition"
                    title="E-Mail in den Papierkorb verschieben"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Löschen</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setSelectedEmail(null)}
                  className="text-xs text-slate-400 hover:text-white px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 cursor-pointer shrink-0 whitespace-nowrap"
                >
                  Schließen
                </button>
              </div>
            </div>

            {selectedEmail.hasAttachments && selectedEmail.attachmentNames && selectedEmail.attachmentNames.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-cyan-300">
                <Paperclip className="w-3.5 h-3.5 shrink-0" />
                <span className="text-slate-400">Anhänge:</span>
                <span>{selectedEmail.attachmentNames.join(' · ')}</span>
              </div>
            )}

            {/* Email Body preview */}
            <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 text-xs text-slate-300 leading-relaxed max-h-56 overflow-y-auto font-sans whitespace-pre-wrap">
              {selectedEmail.bodyText || selectedEmail.snippet}
            </div>

            {/* Skill Trigger Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-900/50 border border-slate-800">
              <div className="text-xs text-slate-300">
                <span className="font-mono text-cyan-300">kunden-anfrage</span>
                <span className="text-slate-500"> · </span>
                <span>Du-Form, max. 120 Wörter, nur USER.md & Kalender</span>
              </div>
              <button
                type="button"
                onClick={() => handleRunSkillOnSelectedEmail()}
                disabled={isRunningEmailSkill}
                className="px-3 py-1.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isRunningEmailSkill ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>{isRunningEmailSkill ? 'Erstelle Entwurf...' : 'Kundenanfrage-Entwurf (Skill)'}</span>
              </button>
            </div>

            {emailSkillError && (
              <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
                {emailSkillError}
              </div>
            )}

            {/* Kundenanfrage-Entwurf Status & Clarification */}
            {emailSkillResult && (
              <div className="space-y-2.5 p-3.5 rounded-xl bg-slate-900/70 border border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2 text-slate-300">
                    <span className={`font-semibold ${emailSkillResult.status === 'unklar' ? 'text-amber-300' : 'text-emerald-300'}`}>
                      {emailSkillResult.status === 'unklar' ? 'Unklar — Rückfrage nötig' : 'Entwurf bereit'}
                    </span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span>
                      Angebot: <strong className="text-white">{emailSkillResult.matchedOffer || 'Unklar'}</strong>
                    </span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="text-slate-400">
                      {emailSkillResult.calendarChecked
                        ? 'Kalender geprüft'
                        : 'Kalender nicht verbunden — keine Terminzusage'}
                    </span>
                  </div>
                  <span
                    className={`font-mono tabular-nums ${
                      selectedWordCount > 120 ? 'text-amber-300 font-semibold' : 'text-slate-400'
                    }`}
                  >
                    {selectedWordCount} / 120 Wörter
                  </span>
                </div>

                {emailSkillResult.status === 'unklar' && emailSkillResult.clarificationQuestion && (
                  <div className="p-3 rounded-xl bg-amber-950/35 border border-amber-500/40 space-y-2">
                    <div className="flex items-start gap-2 text-xs text-amber-200">
                      <HelpCircle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold">Rückfrage an dich:</p>
                        <p className="text-amber-100 mt-0.5">{emailSkillResult.clarificationQuestion}</p>
                      </div>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={emailClarificationInput}
                        onChange={(e) => setEmailClarificationInput(e.target.value)}
                        placeholder="Fehlenden Preis / Angebot oder Hinweis eingeben..."
                        className="flex-1 px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-white placeholder-slate-500"
                      />
                      <button
                        type="button"
                        onClick={() => handleRunSkillOnSelectedEmail({ clarificationAnswer: emailClarificationInput })}
                        disabled={isRunningEmailSkill || !emailClarificationInput.trim()}
                        className="px-3.5 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                      >
                        Mit Angabe neu generieren
                      </button>
                      {onOpenUserMdSettings && (
                        <button
                          type="button"
                          onClick={onOpenUserMdSettings}
                          className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-cyan-300 transition cursor-pointer whitespace-nowrap shrink-0"
                        >
                          USER.md bearbeiten
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Jarvis Intelligence Section */}
            {selectedEmail.meetingDetected?.hasMeeting && (
              <div className="p-3.5 rounded-xl bg-indigo-950/40 border border-indigo-500/30 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs text-indigo-300">
                  <Calendar className="w-4 h-4 text-indigo-400 shrink-0" />
                  <span>
                    Terminvorschlag erkannt: <b>{selectedEmail.meetingDetected.proposedTitle}</b>{' '}
                    ({selectedEmail.meetingDetected.proposedDate || 'Demnächst'})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleAddMeetingFromEmail(selectedEmail)}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Eintragen</span>
                </button>
              </div>
            )}

            {/* AI Suggested Response to original sender */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-mono text-cyan-400 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {selectedEmail.isSent
                      ? `Nachfassen an ${selectedEmail.to || selectedEmail.senderName}:`
                      : `Entwurf an ${selectedEmail.senderName}:`}
                  </span>
                </label>
                <span className={`text-[11px] font-mono tabular-nums ${selectedWordCount > 120 ? 'text-amber-300' : 'text-slate-400'}`}>
                  {selectedWordCount} Wörter · vor Versand editierbar
                </span>
              </div>

              <textarea
                value={customReply}
                onChange={(e) => setCustomReply(e.target.value)}
                rows={5}
                placeholder="Entwurf wird generiert oder hier bearbeiten..."
                className="w-full p-3.5 rounded-xl bg-slate-900 border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-slate-100 font-sans leading-relaxed resize-y"
              />

              {showEmailChangeBox && (
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={emailChangeInstruction}
                    onChange={(e) => setEmailChangeInstruction(e.target.value)}
                    placeholder="Was soll geändert werden? (z. B. kürzer, anderes Datum)"
                    className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-white placeholder-slate-500"
                  />
                  <button
                    type="button"
                    onClick={() => handleRunSkillOnSelectedEmail({ changeInstruction: emailChangeInstruction })}
                    disabled={isRunningEmailSkill || !emailChangeInstruction.trim()}
                    className="px-3.5 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-semibold transition cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    Entwurf anpassen
                  </button>
                </div>
              )}

              {emailSkillResult ? (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
                  <span className="text-xs font-mono text-cyan-300">
                    Senden? ja / ändern / verwerfen
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleSendReply(selectedEmail)}
                      disabled={!customReply.trim()}
                      className="px-3.5 py-1.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Ja</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowEmailChangeBox((prev) => !prev)}
                      className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Ändern</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomReply('');
                        setEmailSkillResult(null);
                        setShowEmailChangeBox(false);
                      }}
                      className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-rose-950/70 border border-slate-700 hover:border-rose-500/50 text-slate-300 hover:text-rose-200 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Verwerfen</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between pt-2">
                  <p className="text-[11px] text-slate-400 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3 text-amber-400" />
                    <span>Senden erfordert Sicherheitsbestätigung.</span>
                  </p>

                  <button
                    type="button"
                    onClick={() => handleSendReply(selectedEmail)}
                    disabled={!customReply.trim()}
                    className="px-4 py-2 text-xs font-semibold rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 flex items-center gap-2 transition cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Antwort prüfen & senden</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
