import React, { useEffect, useState } from 'react';
import {
  Brain,
  SlidersHorizontal,
  Plus,
  Trash2,
  RotateCcw,
  Sparkles,
  CheckCircle,
  FileText,
  Save,
  ShieldCheck,
  Volume2,
} from 'lucide-react';
import type { JarvisVoiceName, JarvisVoiceProfile } from '../hooks/useJarvisVoice';
import {
  UserMemory,
  HabitInsight,
  AutonomousActionLog,
  PersonalityConfig,
  DEFAULT_PERSONALITY_CONFIG,
  addMemory,
  removeMemory,
  loadMemories,
} from '../services/memory';
import {
  DEFAULT_USER_MD_TEMPLATE,
  hasConfiguredOffersInUserMd,
} from '../services/skills';

export type LearningVaultTab = 'personality' | 'memories' | 'habits' | 'logs' | 'skills';

interface Props {
  memories: UserMemory[];
  habits: HabitInsight[];
  actionLogs: AutonomousActionLog[];
  personality: PersonalityConfig;
  onPersonalityChange: (next: PersonalityConfig) => void;
  onMemoriesUpdated: (updated: UserMemory[], added?: UserMemory, removedId?: string) => void;
  onTriggerHabitAnalysis: () => Promise<void>;
  isAnalyzing: boolean;
  userMd?: string;
  onSaveUserMd?: (next: string) => Promise<void>;
  initialTab?: LearningVaultTab;
  voiceProfile?: JarvisVoiceProfile;
  onVoiceProfileChange?: (partial: Partial<JarvisVoiceProfile>) => void;
  onTestVoice?: (sampleText?: string) => void;
}

const VOICE_OPTIONS: Array<{ id: JarvisVoiceName; label: string; hint: string }> = [
  { id: 'Charon', label: 'Charon', hint: 'Ruhig & präzise' },
  { id: 'Fenrir', label: 'Fenrir', hint: 'Markant & tief' },
  { id: 'Puck', label: 'Puck', hint: 'Lebhaft & direkt' },
  { id: 'Kore', label: 'Kore', hint: 'Klar & ausgewogen' },
  { id: 'Zephyr', label: 'Zephyr', hint: 'Sanft & freundlich' },
];

export const LearningHabitVault: React.FC<Props> = ({
  memories,
  habits,
  actionLogs,
  personality,
  onPersonalityChange,
  onMemoriesUpdated,
  onTriggerHabitAnalysis,
  isAnalyzing,
  userMd = DEFAULT_USER_MD_TEMPLATE,
  onSaveUserMd,
  initialTab = 'personality',
  voiceProfile,
  onVoiceProfileChange,
  onTestVoice,
}) => {
  const [newMemoryText, setNewMemoryText] = useState('');
  const [newCategory, setNewCategory] = useState<UserMemory['category']>('Kommunikation');
  const [activeTab, setActiveTab] = useState<LearningVaultTab>(initialTab);

  // USER.md & Offer Builder State
  const [draftUserMd, setDraftUserMd] = useState<string>(userMd);
  const [offerName, setOfferName] = useState('');
  const [offerPrice, setOfferPrice] = useState('');
  const [offerDetails, setOfferDetails] = useState('');
  const [isSavingUserMd, setIsSavingUserMd] = useState(false);
  const [userMdMessage, setUserMdMessage] = useState<string | null>(null);
  const [userMdError, setUserMdError] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setDraftUserMd(userMd);
  }, [userMd]);

  const offersConfigured = hasConfiguredOffersInUserMd(draftUserMd);

  const handleAddMemory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemoryText.trim()) return;

    const created = addMemory(newMemoryText.trim(), newCategory, 'Manuell', 98);
    const updated = loadMemories();
    onMemoriesUpdated(updated, created, undefined);
    setNewMemoryText('');
  };

  const handleDeleteMemory = (id: string) => {
    const updated = removeMemory(id);
    onMemoriesUpdated(updated, undefined, id);
  };

  const handleAppendOffer = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = offerName.trim();
    const cleanPrice = offerPrice.trim();
    const cleanDetails = offerDetails.trim();
    if (!cleanName || !cleanPrice) return;

    const entryLine = cleanDetails
      ? `- **${cleanName}**: ${cleanPrice} (${cleanDetails})`
      : `- **${cleanName}**: ${cleanPrice}`;

    const sectionRegex = /(##\s*Angebote[^\n]*\n)/i;
    let nextMd = draftUserMd;
    if (sectionRegex.test(nextMd)) {
      const commentBlockRegex = /(##\s*Angebote[^\n]*\n(?:\s*<!--[\s\S]*?-->\n?)?)/i;
      if (commentBlockRegex.test(nextMd)) {
        nextMd = nextMd.replace(commentBlockRegex, `$1${entryLine}\n`);
      } else {
        nextMd = nextMd.replace(sectionRegex, `$1${entryLine}\n`);
      }
    } else {
      nextMd = `${nextMd.trim()}\n\n## Angebote & Preise\n${entryLine}\n`;
    }

    setDraftUserMd(nextMd);
    setOfferName('');
    setOfferPrice('');
    setOfferDetails('');
    setUserMdMessage('Angebot in den Entwurf übernommen — bitte noch "USER.md speichern" klicken.');
    setUserMdError(null);
  };

  const handleInsertStarterExamples = () => {
    const starter = `# USER.md — Angebote, Preise & Konditionen

## Angebote & Preise
- **Erstberatung / Strategie-Call (60 Min.)**: 150 € netto
- **Website / Landingpage**: ab 1.800 € netto (Umsetzung ca. 2 Wochen)
- **Laufende Zusammenarbeit / Retainer**: 95 €/Std. netto oder 1.200 €/Monat (15 Std.)

## Verfügbarkeit & Rahmenbedingungen
- Zeitzone: Europe/Berlin
- Erstgespräche: Montag bis Freitag, 09:00–17:00 Uhr (nur nach echtem Kalenderabgleich)
- Stil für Kundenantworten: Du-Form, direkt, maximal 120 Wörter, keine Floskeln
`;
    setDraftUserMd(starter);
    setUserMdMessage('Vorlage eingefügt — bitte Preise prüfen, anpassen und speichern.');
    setUserMdError(null);
  };

  const handleSaveUserMdSubmit = async () => {
    if (!onSaveUserMd) return;
    setIsSavingUserMd(true);
    setUserMdMessage(null);
    setUserMdError(null);
    try {
      await onSaveUserMd(draftUserMd);
      setUserMdMessage('USER.md gespeichert. Der Skill kunden-anfrage nutzt ab sofort diese Angebote.');
    } catch (err: any) {
      setUserMdError(err?.message || 'USER.md konnte nicht gespeichert werden.');
    } finally {
      setIsSavingUserMd(false);
    }
  };

  const humorHint =
    personality.humor <= 20
      ? 'Rein sachlich'
      : personality.humor <= 55
        ? 'Dezent geistreich'
        : 'Schlagfertig & locker';

  const sarcasmHint =
    personality.sarcasm <= 15
      ? 'Deaktiviert'
      : personality.sarcasm <= 55
        ? 'Subtile Ironie'
        : 'Trocken & pointiert';

  return (
    <div className="space-y-6">
      {/* Header Summary Strip */}
      <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-cyan-400">
            <Brain className="w-4 h-4 shrink-0" />
            <span className="text-xs font-medium text-slate-400">Persönlichkeit, Gedächtnis & Skills</span>
          </div>
          <h2 className="text-lg font-bold text-white tracking-tight">
            Gesprächsstil, gelernte Vorlieben & USER.md
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
            Steuern Sie Humor, Sarkasmus und Antwortlänge oder pflegen Sie in USER.md Ihre Angebote und Preise für den Skill <span className="font-mono text-cyan-300">kunden-anfrage</span>.
          </p>
        </div>

        <button
          type="button"
          onClick={onTriggerHabitAnalysis}
          disabled={isAnalyzing}
          className="px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs flex items-center gap-2 transition cursor-pointer self-start md:self-auto disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Sparkles className={`w-3.5 h-3.5 ${isAnalyzing ? 'animate-spin' : ''}`} />
          <span>{isAnalyzing ? 'Analysiere...' : 'Gewohnheiten aktualisieren'}</span>
        </button>
      </div>

      {/* Flat Metric Strip (unboxed divider columns) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-800 rounded-xl border border-slate-800 bg-slate-950">
        <div className="px-4 py-3">
          <span className="text-xs text-slate-400">Erinnerungen</span>
          <p className="text-lg font-bold text-white font-mono tabular-nums mt-0.5">{memories.length}</p>
        </div>
        <div className="px-4 py-3">
          <span className="text-xs text-slate-400">Humor</span>
          <p className="text-lg font-bold text-cyan-300 font-mono tabular-nums mt-0.5">{personality.humor}%</p>
        </div>
        <div className="px-4 py-3">
          <span className="text-xs text-slate-400">Sarkasmus</span>
          <p className="text-lg font-bold text-sky-300 font-mono tabular-nums mt-0.5">{personality.sarcasm}%</p>
        </div>
        <div className="px-4 py-3">
          <span className="text-xs text-slate-400">USER.md Angebote</span>
          <p className={`text-sm font-bold mt-1 ${offersConfigured ? 'text-emerald-300' : 'text-amber-300'}`}>
            {offersConfigured ? 'Aktiv hinterlegt' : 'Noch offen'}
          </p>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1 border-b border-slate-800 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('personality')}
          className={`pb-3 px-4 text-xs font-semibold transition border-b-2 cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
            activeTab === 'personality'
              ? 'border-cyan-400 text-cyan-300'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Tonfall & Persönlichkeit</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('skills')}
          className={`pb-3 px-4 text-xs font-semibold transition border-b-2 cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
            activeTab === 'skills'
              ? 'border-cyan-400 text-cyan-300'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>Skills & USER.md</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('memories')}
          className={`pb-3 px-4 text-xs font-semibold transition border-b-2 cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === 'memories'
              ? 'border-cyan-400 text-cyan-300'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          Präferenzen & Gedächtnis ({memories.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('habits')}
          className={`pb-3 px-4 text-xs font-semibold transition border-b-2 cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === 'habits'
              ? 'border-cyan-400 text-cyan-300'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          Routinen ({habits.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('logs')}
          className={`pb-3 px-4 text-xs font-semibold transition border-b-2 cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === 'logs'
              ? 'border-cyan-400 text-cyan-300'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          Aktivitäten ({actionLogs.length})
        </button>
      </div>

      {/* 1. Personality Configurator */}
      {activeTab === 'personality' && (
        <div className="rounded-2xl bg-slate-950 border border-slate-800 p-5 sm:p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
            <div>
              <h3 className="text-sm font-semibold text-white">Gesprächscharakter konfigurieren</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Änderungen greifen sofort im nächsten Satz und werden sitzungsübergreifend gespeichert.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onPersonalityChange(DEFAULT_PERSONALITY_CONFIG)}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 hover:text-white flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Standardwerte</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Humor Slider */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="jarvis-humor-slider" className="text-xs font-semibold text-slate-200">
                  Humor
                </label>
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-slate-400">{humorHint}</span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="font-mono font-semibold tabular-nums text-cyan-300">
                    {personality.humor}%
                  </span>
                </div>
              </div>
              <input
                id="jarvis-humor-slider"
                type="range"
                min={0}
                max={100}
                step={5}
                value={personality.humor}
                onChange={(e) =>
                  onPersonalityChange({ ...personality, humor: Number(e.target.value) })
                }
                className="w-full accent-cyan-400 cursor-pointer h-2 bg-slate-800 rounded-lg"
              />
              <div className="flex justify-between text-[11px] text-slate-500">
                <span>Nüchtern</span>
                <span>Ausgewogen</span>
                <span>Pointiert</span>
              </div>
            </div>

            {/* Sarcasm Slider */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="jarvis-sarcasm-slider" className="text-xs font-semibold text-slate-200">
                  Sarkasmus
                </label>
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-slate-400">{sarcasmHint}</span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="font-mono font-semibold tabular-nums text-cyan-300">
                    {personality.sarcasm}%
                  </span>
                </div>
              </div>
              <input
                id="jarvis-sarcasm-slider"
                type="range"
                min={0}
                max={100}
                step={5}
                value={personality.sarcasm}
                onChange={(e) =>
                  onPersonalityChange({ ...personality, sarcasm: Number(e.target.value) })
                }
                className="w-full accent-cyan-400 cursor-pointer h-2 bg-slate-800 rounded-lg"
              />
              <div className="flex justify-between text-[11px] text-slate-500">
                <span>Keiner</span>
                <span>Leicht ironisch</span>
                <span>Trocken-britisch</span>
              </div>
            </div>

            {/* Response Length */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-200">Antwortlänge</span>
              <div className="inline-flex p-1 rounded-xl bg-slate-900 border border-slate-800 gap-1 flex-wrap">
                {(
                  [
                    { id: 'kurz', label: 'Kurz' },
                    { id: 'ausgewogen', label: 'Ausgewogen' },
                    { id: 'ausfuehrlich', label: 'Ausführlich' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onPersonalityChange({ ...personality, responseLength: opt.id })
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                      personality.responseLength === opt.id
                        ? 'bg-cyan-400 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Formality */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-200">Anrede</span>
              <div className="inline-flex p-1 rounded-xl bg-slate-900 border border-slate-800 gap-1">
                {(
                  [
                    { id: 'sie', label: 'Sie (Respektvoll)' },
                    { id: 'du', label: 'Du (Locker)' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onPersonalityChange({ ...personality, formality: opt.id })
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                      personality.formality === opt.id
                        ? 'bg-cyan-400 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Voice Profile Selector */}
          {voiceProfile && onVoiceProfileChange && (
            <div className="pt-5 border-t border-slate-800/80 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-white">Stimmprofil & Sprachausgabe</h4>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Wähle die gewünschte Stimme und den Sprechstil für J.A.R.V.I.S.
                  </p>
                </div>
                {onTestVoice && (
                  <button
                    type="button"
                    onClick={() =>
                      onTestVoice('Systemcheck abgeschlossen. Alle Dienste stehen für dich bereit.')
                    }
                    className="px-3 py-1.5 rounded-xl bg-cyan-400/20 hover:bg-cyan-400/30 border border-cyan-400/40 text-xs font-semibold text-cyan-200 flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Stimme testen</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {VOICE_OPTIONS.map((v) => {
                  const selected = voiceProfile.voiceName === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => onVoiceProfileChange({ voiceName: v.id })}
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                        selected
                          ? 'bg-cyan-400/15 border-cyan-400 text-white'
                          : 'bg-slate-900/70 border-slate-800 hover:border-slate-700 text-slate-300'
                      }`}
                    >
                      <span className="text-xs font-semibold block">{v.label}</span>
                      <span className="text-[11px] text-slate-400 block mt-0.5">{v.hint}</span>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="jarvis-voice-style" className="block text-xs font-semibold text-slate-200">
                  Sprechstil-Anweisung (Optional)
                </label>
                <input
                  id="jarvis-voice-style"
                  type="text"
                  value={voiceProfile.styleDescription}
                  onChange={(e) => onVoiceProfileChange({ styleDescription: e.target.value })}
                  placeholder="z. B. Ruhig, präzise und mit angenehmem Tempo..."
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 focus:border-cyan-400 focus:outline-none text-xs text-white placeholder-slate-500"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. Skills & USER.md Tab */}
      {activeTab === 'skills' && (
        <div className="space-y-4">
          {/* Active Skill Card */}
          <div className="rounded-2xl bg-slate-950 border border-slate-800 p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800">
              <div>
                <div className="flex items-center gap-2 text-xs text-cyan-300 font-mono">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Skill: kunden-anfrage · v1.0.0</span>
                </div>
                <h3 className="text-sm font-bold text-white mt-1">
                  Eingehende Kundenanfragen als Entwurf beantworten
                </h3>
              </div>
              <span className="text-xs text-slate-400 font-mono">
                Tags: kunden · anfrage · vertrieb · email
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-300 leading-relaxed">
              <div className="space-y-1.5">
                <p className="font-semibold text-slate-100">Ablauf</p>
                <ol className="list-decimal list-inside space-y-1 text-slate-400">
                  <li>Liest <span className="font-mono text-slate-200">USER.md</span> und extrahiert Angebote & Preise.</li>
                  <li>Ordnet die Anfrage einem Angebot zu — sonst Markierung als <span className="font-mono text-amber-300">unklar</span> mit Rückfrage an dich.</li>
                  <li>Entwurf: max. 120 Wörter, Du-Form, keine Floskeln — Antwort zuerst, dann eine Rückfrage, dann ein Terminvorschlag.</li>
                </ol>
              </div>
              <div className="space-y-1.5">
                <p className="font-semibold text-slate-100">Harte Regeln & Ausgabe</p>
                <ul className="list-disc list-inside space-y-1 text-slate-400">
                  <li>Niemals selbst senden — immer nur als Entwurf mit Bestätigung.</li>
                  <li>Nie einen Preis erfinden; fehlt er in <span className="font-mono text-slate-200">USER.md</span>, wird nachgefragt.</li>
                  <li>Keine Terminzusagen außerhalb deines echten Google Kalenders.</li>
                  <li>Ausgabe endet immer mit: <span className="font-mono text-cyan-300">Senden? ja / ändern / verwerfen</span></li>
                </ul>
              </div>
            </div>
          </div>

          {/* Quick Add Offer Builder */}
          <form
            onSubmit={handleAppendOffer}
            className="rounded-2xl bg-slate-950 border border-slate-800 p-4 sm:p-5 space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-semibold text-white">Angebot zu USER.md hinzufügen</h4>
                <p className="text-[11px] text-slate-400">
                  Hinterlegte Preise dienen als einzige Preisquelle für Entwürfe.
                </p>
              </div>
              {!offersConfigured && (
                <button
                  type="button"
                  onClick={handleInsertStarterExamples}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-cyan-300 transition cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  Beispiel-Angebote einfügen
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                value={offerName}
                onChange={(e) => setOfferName(e.target.value)}
                placeholder="Angebot (z. B. Website-Audit)"
                className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 focus:border-cyan-400 focus:outline-none text-xs text-white placeholder-slate-500"
              />
              <input
                type="text"
                value={offerPrice}
                onChange={(e) => setOfferPrice(e.target.value)}
                placeholder="Preis (z. B. 490 € netto)"
                className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 focus:border-cyan-400 focus:outline-none text-xs text-white placeholder-slate-500"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={offerDetails}
                  onChange={(e) => setOfferDetails(e.target.value)}
                  placeholder="Dauer / Umfang (optional)"
                  className="flex-1 min-w-0 px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 focus:border-cyan-400 focus:outline-none text-xs text-white placeholder-slate-500"
                />
                <button
                  type="submit"
                  disabled={!offerName.trim() || !offerPrice.trim()}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Einfügen</span>
                </button>
              </div>
            </div>
          </form>

          {/* USER.md Raw Editor */}
          <div className="rounded-2xl bg-slate-950 border border-slate-800 p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-semibold text-white font-mono">USER.md</h4>
                <p className={`text-[11px] mt-0.5 ${offersConfigured ? 'text-emerald-400' : 'text-amber-300'}`}>
                  {offersConfigured
                    ? 'Aktive Angebote & Preise erkannt — Entwürfe können direkt zugeordnet werden.'
                    : 'Noch keine aktiven Angebote eingetragen — Preisanfragen werden als "unklar" markiert und an dich zurückgefragt.'}
                </p>
              </div>

              <button
                type="button"
                onClick={handleSaveUserMdSubmit}
                disabled={isSavingUserMd || !onSaveUserMd}
                className="px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSavingUserMd ? 'Speichere...' : 'USER.md speichern'}</span>
              </button>
            </div>

            <textarea
              value={draftUserMd}
              onChange={(e) => {
                setDraftUserMd(e.target.value);
                setUserMdMessage(null);
              }}
              rows={12}
              spellCheck={false}
              className="w-full p-3.5 rounded-xl bg-slate-900 border border-slate-800 focus:border-cyan-400 focus:outline-none text-xs font-mono text-slate-100 leading-relaxed resize-y"
            />

            {userMdMessage && (
              <p className="text-xs text-emerald-300">{userMdMessage}</p>
            )}
            {userMdError && (
              <p className="text-xs text-rose-300">{userMdError}</p>
            )}
          </div>
        </div>
      )}

      {/* 3. Memories Tab */}
      {activeTab === 'memories' && (
        <div className="space-y-4">
          <form
            onSubmit={handleAddMemory}
            className="p-4 rounded-2xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row gap-3 items-center"
          >
            <input
              type="text"
              value={newMemoryText}
              onChange={(e) => setNewMemoryText(e.target.value)}
              placeholder="Neue Vorliebe speichern, z. B. 'Keine Emojis in Statusberichten'"
              className="flex-1 w-full px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 focus:border-cyan-400 focus:outline-none text-xs text-white placeholder-slate-500"
            />

            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as UserMemory['category'])}
              className="px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-200 focus:outline-none w-full sm:w-auto"
            >
              <option value="Kommunikation">Kommunikation</option>
              <option value="Gewohnheit">Gewohnheit</option>
              <option value="Arbeitszeiten">Arbeitszeiten</option>
              <option value="Kontakt">Kontakt</option>
              <option value="Persönlich">Persönlich</option>
            </select>

            <button
              type="submit"
              className="px-4 py-2.5 text-xs font-semibold rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 w-full sm:w-auto"
            >
              <Plus className="w-4 h-4" />
              <span>Speichern</span>
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {memories.map((mem) => (
              <div
                key={mem.id}
                className="p-4 rounded-xl bg-slate-950 border border-slate-800 hover:border-slate-700 flex flex-col justify-between gap-3 group transition"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                    <span className="font-medium text-cyan-300">{mem.category}</span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {mem.confidence}% Konfidenz
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">{mem.text}</p>
                </div>

                <div className="flex items-center justify-between pt-2.5 border-t border-slate-900 text-[11px] text-slate-500">
                  <span>Quelle: {mem.source}</span>
                  <button
                    type="button"
                    onClick={() => handleDeleteMemory(mem.id)}
                    className="text-slate-500 hover:text-rose-400 p-1 rounded transition cursor-pointer"
                    title="Erinnerung löschen"
                    aria-label="Erinnerung löschen"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. Habits Tab */}
      {activeTab === 'habits' && (
        <div className="space-y-3">
          {habits.map((habit) => (
            <div
              key={habit.id}
              className="p-5 rounded-2xl bg-slate-950 border border-slate-800 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span className="text-cyan-300 font-medium">{habit.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{habit.confidence}% Sicherheit</span>
                  </div>
                  <h3 className="text-sm font-bold text-white mt-1">{habit.title}</h3>
                </div>
              </div>

              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{habit.description}</p>

              <p className="text-xs text-slate-400 pt-2 border-t border-slate-900">
                <span className="text-slate-200 font-medium">Angewandtes Verhalten: </span>
                {habit.appliedBehavior}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* 5. Action Logs Tab */}
      {activeTab === 'logs' && (
        <div className="space-y-2.5">
          {actionLogs.length === 0 ? (
            <div className="p-8 text-center rounded-2xl bg-slate-950 border border-slate-800 text-slate-400 text-xs">
              Noch keine aufgezeichneten Aktionen. Sobald J.A.R.V.I.S. E-Mails prüft oder Präferenzen speichert, erscheinen sie hier.
            </div>
          ) : (
            actionLogs.map((log) => (
              <div
                key={log.id}
                className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-slate-200 truncate">{log.description}</span>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 whitespace-nowrap shrink-0">
                  {(() => {
                    const d = new Date(log.timestamp);
                    return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('de-DE');
                  })()}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
