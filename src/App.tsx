/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { User } from 'firebase/auth';
import {
  initAuth,
  googleSignIn,
  logout,
  getAccessToken,
  setAccessTokenInMemory,
  subscribeWorkspaceToken,
} from './services/auth';
import {
  ChatMessage,
  ChatSession,
  createInitialGreetingMessage,
  createNewChatId,
  createUniqueMessageId,
  deleteAccountChat,
  deleteAllLocalChats,
  deleteLocalChat,
  ensureUserProfile,
  loadAccountChatMessages,
  loadLocalChats,
  resetChatHistorySyncCache,
  saveAccountChat,
  saveLocalChat,
  subscribeUserChats,
} from './services/chatHistory';
import {
  listEmails,
  listSentEmails,
  EmailMessage,
  markEmailAsRead,
  archiveEmail,
  trashEmail,
  extractRecentContacts,
  resolveContactEmailByName,
  findMatchingEmailForReply,
  findMatchingEmails,
} from './services/gmail';
import {
  listCalendarEvents,
  deleteCalendarEvent,
  findMatchingCalendarEvents,
  CalendarEvent,
} from './services/calendar';
import {
  listGoogleTasks,
  createGoogleTask,
  toggleGoogleTaskStatus,
  deleteGoogleTask,
  findMatchingTasks,
  GoogleTask,
} from './services/tasks';
import {
  loadMemories,
  loadHabits,
  loadActionLogs,
  loadPersonalityConfig,
  savePersonalityConfig,
  normalizePersonalityConfig,
  loadAccountPreferences,
  saveAccountPreferences,
  loadAccountMemories,
  saveAccountMemory,
  deleteAccountMemory,
  addMemory,
  saveMemories,
  saveHabits,
  addActionLog,
  UserMemory,
  HabitInsight,
  AutonomousActionLog,
  PersonalityConfig,
} from './services/memory';
import { useJarvisVoice } from './hooks/useJarvisVoice';
import { useLiveVoiceConversation } from './hooks/useLiveVoiceConversation';
import { playJarvisActionComplete } from './services/audioFeedback';
import {
  ProactiveAlertItem,
  ProactiveCheckRequest,
  loadProactiveEnabled,
  loadProactiveHistory,
  loadSeenProactiveKeys,
  runProactiveCheck,
  saveProactiveHistory,
  saveSeenProactiveKeys,
} from './services/proactiveFilter';
import { ProactiveAlertToast } from './components/ProactiveAlertToast';

import { HeaderNav } from './components/HeaderNav';
import { ChatHistoryDrawer } from './components/ChatHistoryDrawer';
import { ArcReactorCore } from './components/ArcReactorCore';
import { AutonomousEmailHub } from './components/AutonomousEmailHub';
import { CalendarAgendaHub, DayPlanBlock, DayPlanResult } from './components/CalendarAgendaHub';
import { LearningHabitVault, LearningVaultTab } from './components/LearningHabitVault';
import { TasksHub } from './components/TasksHub';
import { YouTubeMusicHub } from './components/YouTubeMusicHub';
import { AndroidUsbHub } from './components/AndroidUsbHub';
import { GoogleChatHub } from './components/GoogleChatHub';
import { MusicTrack, searchYouTubeMusic, SNOWMAN_DEFAULT_TRACK } from './services/youtubeMusic';
import { ConfirmationModal, ConfirmationRequest } from './components/ConfirmationModal';
import {
  WebsiteStudioModal,
  GeneratedWebsite,
  AppOrderPayload,
  APP_ORDER_SENDER_EMAIL,
  APP_ORDER_RECIPIENT_EMAIL,
} from './components/WebsiteStudioModal';
import { WebsiteCornerDock } from './components/WebsiteCornerDock';
import { BlueprintStudioModal } from './components/BlueprintStudioModal';
import { BlueprintCornerDock } from './components/BlueprintCornerDock';
import {
  GeneratedBlueprint,
  loadSavedBlueprints,
  renderBlueprintSvgToPngDataUrl,
  saveBlueprintsToStorage,
} from './services/blueprintImage';
import {
  getCachedUserMd,
  loadUserMd,
  saveUserMd,
  runKundenAnfrageSkill,
  KundenAnfrageResult,
} from './services/skills';
import { BriefingResearchHub, ActiveTimerItem } from './components/BriefingResearchHub';
import { VoiceConversationHub } from './components/VoiceConversationHub';
import {
  startCameraStream,
  stopCameraStream,
  type TwoHandZoomOptions,
  type TwoHandZoomSample,
} from './services/cameraGesture';
import {
  IRONMAN_WORKBENCH_SEQUENCE,
  WEAPONS_WORKBENCH_SEQUENCE,
  HOLOGRAM_LABELS,
  type HologramMode,
} from './services/hologramModels';
import {
  startScreenShareSession,
  stopScreenShareSession,
  captureScreenFrameJpegBase64,
  ScreenShareError,
  isRunningInIframe,
} from './services/screenShare';
import {
  executeComputerControl,
  checkLocalBridgeStatus,
  captureScreenViaBridge,
  isLocalBridgeKnownConnected,
  resolveAppLaunchTarget,
  type ComputerControlPayload,
  type ComputerControlResult,
} from './services/computerControl';
import { PcBridgeModal } from './components/PcBridgeModal';
import { LiveDocumentWriter, type LiveDocumentState } from './components/LiveDocumentWriter';
import { JarvisToolsHub } from './components/JarvisToolsHub';
import {
  detectJarvisToolIntent,
  JARVIS_TOOLS_CATALOG,
  type JarvisToolId,
} from './services/jarvisTools';

import {
  ArrowLeft,
  Play,
  Pause,
  SkipForward,
  X,
  Monitor,
  MonitorOff,
  Loader2,
  ExternalLink,
  AlertTriangle,
  Laptop,
  Send,
  Mic,
  MicOff,
  MessageSquare,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Compass,
  Mail,
  Calendar,
  CheckSquare,
  MessagesSquare,
  Music,
  PhoneCall,
  Smartphone,
  SlidersHorizontal,
  Wrench,
} from 'lucide-react';

const CAMERA_SPREAD_GESTURE_OPTIONS: TwoHandZoomOptions = {
  minStableSpreadFrames: 3,
  minPinchIncreaseDelta: 0.0020,
  minHandSpanIncreaseDelta: 0.0010,
  minRadialDelta: 0.0002,
};

export default function App() {
  // Authentication & Workspace Token State
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [hasWorkspaceToken, setHasWorkspaceToken] = useState(false);

  // Corner Menu Drawer & Multi-Chat History State
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [chatSessions, setChatSessions] = useState<ChatSession[]>(() =>
    loadLocalChats().map((c) => c.session)
  );
  const [isLoadingChats, setIsLoadingChats] = useState(false);
  const [activeChatId, setActiveChatId] = useState<string>(() => {
    try {
      const savedId = sessionStorage.getItem('jarvis_active_chat_id');
      if (savedId) return savedId;
    } catch {}
    return createNewChatId();
  });

  // Tab State
  const [activeTab, setActiveTab] = useState<'core' | 'briefing' | 'emails' | 'calendar' | 'chat' | 'music' | 'learning' | 'tasks' | 'android' | 'voice' | 'tools'>('core');
  const [selectedToolId, setSelectedToolId] = useState<JarvisToolId>('translator');
  const [toolsShowOverview, setToolsShowOverview] = useState(false);

  // Core Command Bar & Collapsible Chat Feed State
  const [coreChatInput, setCoreChatInput] = useState('');
  const [isCoreFeedOpen, setIsCoreFeedOpen] = useState(false);
  const coreFeedEndRef = useRef<HTMLDivElement | null>(null);

  // Global Non-Blocking Toast Feedback
  const [appToast, setAppToast] = useState<{
    id: number;
    tone: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const showAppToast = useCallback((message: string, tone: 'success' | 'error' | 'info' = 'info') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setAppToast({ id: Date.now(), tone, message });
    toastTimerRef.current = window.setTimeout(() => {
      setAppToast(null);
    }, 4500);
  }, []);

  // YouTube Music State
  const [currentTrack, setCurrentTrack] = useState<MusicTrack | null>(null);
  const [isPlayingMusic, setIsPlayingMusic] = useState(false);
  const [trackStartTime, setTrackStartTime] = useState<number>(0);
  const [musicQueue, setMusicQueue] = useState<MusicTrack[]>([]);
  const [activeTimers, setActiveTimers] = useState<ActiveTimerItem[]>([]);

  // Workspace Data State
  const [emails, setEmails] = useState<EmailMessage[]>([]);
  const [sentEmails, setSentEmails] = useState<EmailMessage[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>([]);
  const [tasks, setTasks] = useState<GoogleTask[]>([]);
  const [isLoadingWorkspace, setIsLoadingWorkspace] = useState(false);

  const getFromHeader = useCallback(() => {
    const currentUser = userRef.current;
    if (!currentUser?.email) return undefined;
    return currentUser.displayName
      ? `${currentUser.displayName} <${currentUser.email}>`
      : currentUser.email;
  }, []);

  const refreshSentEmailsQuietly = useCallback(() => {
    void listSentEmails(12)
      .then((list) => setSentEmails(list))
      .catch(() => {});
  }, []);

  const handleAppOrderPlaced = useCallback(
    (order: AppOrderPayload) => {
      const formattedTime = new Date(order.timestamp || Date.now()).toLocaleString('de-DE', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
      const lines: string[] = [
        `Neue Bestellung über die von J.A.R.V.I.S. erstellte App „${order.appTitle}“.`,
        '',
        `Absender: ${APP_ORDER_SENDER_EMAIL}`,
        `Empfänger: ${APP_ORDER_RECIPIENT_EMAIL}`,
        `App: ${order.appTitle}`,
        `Zeitpunkt: ${formattedTime}`,
      ];

      if (order.summary) {
        lines.push(`Aktion: ${order.summary}`);
      }
      if (order.total) {
        lines.push(`Gesamtbetrag: ${order.total}`);
      }

      if (order.items.length > 0) {
        lines.push('', 'Bestellte Artikel / Positionen:');
        order.items.forEach((item, idx) => {
          const details = [
            item.quantity ? `Menge: ${item.quantity}` : '',
            item.price ? `Preis: ${item.price}` : '',
          ]
            .filter(Boolean)
            .join(', ');
          lines.push(`${idx + 1}. ${item.name}${details ? ` (${details})` : ''}`);
        });
      }

      const customerLines: string[] = [];
      if (order.customerName) customerLines.push(`Name: ${order.customerName}`);
      if (order.customerEmail) customerLines.push(`E-Mail: ${order.customerEmail}`);
      if (order.customerPhone) customerLines.push(`Telefon: ${order.customerPhone}`);
      if (order.address) customerLines.push(`Adresse: ${order.address}`);
      if (order.note) customerLines.push(`Notiz: ${order.note}`);
      if (customerLines.length > 0) {
        lines.push('', 'Kundendaten:', ...customerLines);
      }

      if (order.fields.length > 0) {
        const coveredValues = new Set(
          [order.customerName, order.customerEmail, order.customerPhone, order.address, order.note].filter(Boolean)
        );
        const extraFields = order.fields.filter((f) => !coveredValues.has(f.value));
        if (extraFields.length > 0) {
          lines.push('', 'Weitere Bestellangaben:');
          extraFields.forEach((f) => lines.push(`- ${f.label}: ${f.value}`));
        }
      }

      lines.push('', 'Gesendet über J.A.R.V.I.S. App-Bestellweiterleitung.');

      const draftSubject = `Neue Bestellung: ${order.appTitle}${order.total ? ` (${order.total})` : ''}`.slice(0, 180);
      const draftBody = lines.join('\n');

      setConfirmationReq({
        type: 'send_email',
        title: 'Bestell-E-Mail absenden',
        description: `Bestellung aus „${order.appTitle}“ von ${APP_ORDER_SENDER_EMAIL} an ${APP_ORDER_RECIPIENT_EMAIL} senden:`,
        emailDraft: {
          from: APP_ORDER_SENDER_EMAIL,
          to: APP_ORDER_RECIPIENT_EMAIL,
          subject: draftSubject,
          body: draftBody,
        },
        onConfirm: async (editedData) => {
          const { sendEmail } = await import('./services/gmail');
          const finalTo = (editedData?.to || APP_ORDER_RECIPIENT_EMAIL).trim();
          const finalSubject = (editedData?.subject || draftSubject).trim();
          const finalBody = (editedData?.body || draftBody).trim();
          await sendEmail({
            from: APP_ORDER_SENDER_EMAIL,
            to: finalTo,
            cc: editedData?.cc,
            bcc: editedData?.bcc,
            subject: finalSubject,
            body: finalBody,
            attachments: editedData?.attachments,
          });
          refreshSentEmailsQuietly();
          addActionLog('email_sent', `Bestell-E-Mail aus „${order.appTitle}“ von ${APP_ORDER_SENDER_EMAIL} an ${finalTo}`);
          setActionLogs(loadActionLogs());
          playJarvisActionComplete();
          voiceApiRef.current.speakText(`Bestellung wurde an ${finalTo} gesendet.`);
        },
      });
    },
    [refreshSentEmailsQuietly]
  );

  // Memory, Habits & Personality State
  const [memories, setMemories] = useState<UserMemory[]>([]);
  const [habits, setHabits] = useState<HabitInsight[]>([]);
  const [actionLogs, setActionLogs] = useState<AutonomousActionLog[]>([]);
  const [isAnalyzingHabits, setIsAnalyzingHabits] = useState(false);
  const [personality, setPersonality] = useState<PersonalityConfig>(() => loadPersonalityConfig());
  const personalityRef = useRef<PersonalityConfig>(personality);
  personalityRef.current = personality;
  const memoriesRef = useRef<UserMemory[]>(memories);
  memoriesRef.current = memories;
  const calendarEventsRef = useRef<CalendarEvent[]>(calendarEvents);
  calendarEventsRef.current = calendarEvents;
  const hasWorkspaceTokenRef = useRef<boolean>(hasWorkspaceToken);
  hasWorkspaceTokenRef.current = hasWorkspaceToken;

  // Skill kunden-anfrage & USER.md State
  const [userMd, setUserMd] = useState<string>(() => getCachedUserMd());
  const userMdRef = useRef<string>(userMd);
  userMdRef.current = userMd;
  const [learningInitialTab, setLearningInitialTab] = useState<LearningVaultTab>('personality');
  const activeKundenAnfrageRef = useRef<{
    inquiryText: string;
    senderName: string;
    senderEmail: string;
    subject: string;
    result: KundenAnfrageResult;
  } | null>(null);

  // Connected Android Device Telemetry
  const [androidDeviceState, setAndroidDeviceState] = useState<{
    batteryLevel: number;
    isCharging: boolean;
    powerSaver?: boolean;
    productName: string;
  } | null>(null);

  // Refs for timers, voice safety, and chat persistence across async boundaries
  const triggeredSystemEventsRef = useRef<Set<string>>(new Set());
  const seenProactiveKeysRef = useRef<Set<string>>(loadSeenProactiveKeys());
  const proactiveHistoryRef = useRef(loadProactiveHistory());
  const proactiveEnabledRef = useRef<boolean>(loadProactiveEnabled());
  const proactiveRunningRef = useRef<boolean>(false);
  const emailBaselineDoneRef = useRef<boolean>(false);
  const wasPcBridgeConnectedRef = useRef<boolean>(false);
  const proactiveToastTimerRef = useRef<number | null>(null);
  const [activeProactiveAlert, setActiveProactiveAlert] = useState<ProactiveAlertItem | null>(null);
  const activeTimersRef = useRef<number[]>([]);
  const voiceApiRef = useRef<{
    speakText: (text: string, preSynthesizedAudio?: { audioBase64?: string | null; format?: string }) => void;
    setIsThinking: (val: boolean) => void;
    updateVoiceProfile: (partial: { voiceName?: 'Charon' | 'Fenrir' | 'Puck' | 'Kore' | 'Zephyr'; styleDescription?: string }) => void;
    voiceName: string;
  }>({
    speakText: () => {},
    setIsThinking: () => {},
    updateVoiceProfile: () => {},
    voiceName: 'Charon',
  });
  const liveActionHandlerRef = useRef<(act: any) => void>(() => {});
  const wasAlwaysListeningBeforeLiveRef = useRef<boolean>(false);
  const liveVoiceActiveRef = useRef<boolean>(false);
  const liveVoiceActionsRef = useRef<{
    start: () => void;
    stop: () => void;
    toggle: () => void;
  }>({
    start: () => {},
    stop: () => {},
    toggle: () => {},
  });
  const liveVoiceCameraSyncRef = useRef<(enabled?: boolean) => void>(() => {});

  // Website Corner Dock & Studio State
  const [activeWebsite, setActiveWebsite] = useState<GeneratedWebsite | null>(null);
  const [studioWebsite, setStudioWebsite] = useState<GeneratedWebsite | null>(null);
  const [isBuildingWebsite, setIsBuildingWebsite] = useState(false);
  const [websiteBuildBytes, setWebsiteBuildBytes] = useState(0);
  const [websiteBuildPercent, setWebsiteBuildPercent] = useState(0);
  const [websiteBuildError, setWebsiteBuildError] = useState<string | null>(null);
  const [dockPopNonce, setDockPopNonce] = useState(0);
  const [isCornerDockMinimized, setIsCornerDockMinimized] = useState(true);
  const activeWebsiteRef = useRef<GeneratedWebsite | null>(null);
  activeWebsiteRef.current = activeWebsite;

  // Technical Blueprint Generator Corner Dock & Studio Modal State
  const [blueprintHistory, setBlueprintHistory] = useState<GeneratedBlueprint[]>(() =>
    loadSavedBlueprints()
  );
  const [activeBlueprint, setActiveBlueprint] = useState<GeneratedBlueprint | null>(() => {
    const saved = loadSavedBlueprints();
    return saved.length > 0 ? saved[saved.length - 1] : null;
  });
  const [isBlueprintStudioOpen, setIsBlueprintStudioOpen] = useState(false);
  const [isBuildingBlueprint, setIsBuildingBlueprint] = useState(false);
  const [blueprintBuildPercent, setBlueprintBuildPercent] = useState(0);
  const [blueprintBuildError, setBlueprintBuildError] = useState<string | null>(null);
  const [isBlueprintDockMinimized, setIsBlueprintDockMinimized] = useState(false);
  const activeBlueprintRef = useRef<GeneratedBlueprint | null>(null);
  activeBlueprintRef.current = activeBlueprint;

  // Webcam Context & Two-Hand Spread Gesture State (headless; zero self-view preview)
  const [isCameraEnabled, setIsCameraEnabled] = useState(true);
  const [isCameraAutoInit, setIsCameraAutoInit] = useState(true);
  const [cameraPermissionState, setCameraPermissionState] = useState<
    'prompt' | 'granted' | 'denied' | 'unknown'
  >('prompt');
  const [isCameraRequesting, setIsCameraRequesting] = useState(false);
  const [cameraErrorMessage, setCameraErrorMessage] = useState<string | null>(null);
  const isCameraEnabledRef = useRef(true);
  isCameraEnabledRef.current = isCameraEnabled;
  const cameraCaptureRef = useRef<(() => string | null) | null>(null);
  const [isScreenShared, setIsScreenShared] = useState(false);
  const isScreenSharedRef = useRef(false);
  isScreenSharedRef.current = isScreenShared;
  const [isScreenShareStarting, setIsScreenShareStarting] = useState(false);
  const isScreenShareStartingRef = useRef(false);
  const [screenShareError, setScreenShareError] = useState<{
    message: string;
    isIframeBlocked?: boolean;
  } | null>(null);
  const [isPcBridgeOpen, setIsPcBridgeOpen] = useState(false);
  const [isPcBridgeConnected, setIsPcBridgeConnected] = useState(false);
  const [liveDocument, setLiveDocument] = useState<LiveDocumentState | null>(null);
  const liveDocumentRef = useRef<LiveDocumentState | null>(null);
  liveDocumentRef.current = liveDocument;
  const [virtualMouseHud, setVirtualMouseHud] = useState<{
    visible: boolean;
    x: number;
    y: number;
    clicking: boolean;
    label?: string;
  }>({ visible: false, x: 0, y: 0, clicking: false });
  const [computerControlNotice, setComputerControlNotice] = useState<{
    message: string;
    actionUrl?: string;
    actionLabel?: string;
    needsBridgeSetup?: boolean;
  } | null>(null);
  const computerNoticeTimerRef = useRef<number | null>(null);
  const [isInsideSphereView, setIsInsideSphereView] = useState(false);
  const isInsideSphereViewRef = useRef(false);
  isInsideSphereViewRef.current = isInsideSphereView;
  const [ironManUnlocked, setIronManUnlocked] = useState(false);
  const ironManUnlockedRef = useRef(false);
  ironManUnlockedRef.current = ironManUnlocked;
  const [weaponsUnlocked, setWeaponsUnlocked] = useState(false);
  const weaponsUnlockedRef = useRef(false);
  weaponsUnlockedRef.current = weaponsUnlocked;
  const [hiddenHologramItems, setHiddenHologramItems] = useState<HologramMode[]>([]);
  const hiddenHologramItemsRef = useRef<HologramMode[]>([]);
  hiddenHologramItemsRef.current = hiddenHologramItems;
  const grabbedWeaponRef = useRef<HologramMode | null>(null);
  const everUnlockedArsenalRef = useRef<{ weapons: boolean; ironMan: boolean }>({
    weapons: false,
    ironMan: false,
  });
  const dismissedArsenalRef = useRef<{
    weapons: boolean;
    ironMan: boolean;
    lastWeaponMode: HologramMode;
    lastIronManMode: HologramMode;
  }>({
    weapons: false,
    ironMan: false,
    lastWeaponMode: 'weapons',
    lastIronManMode: 'arsenal',
  });
  const [hologramMode, setHologramMode] = useState<HologramMode>('sphere');
  const hologramModeRef = useRef<HologramMode>('sphere');
  hologramModeRef.current = hologramMode;
  const spreadStabilityFramesRef = useRef(0);
  const closeStabilityFramesRef = useRef(0);

  // Day Planner State
  const [dayPlan, setDayPlan] = useState<DayPlanResult | null>(null);
  const [isPlanningDay, setIsPlanningDay] = useState(false);

  const registerCameraFrameCapture = useCallback((fn: (() => string | null) | null) => {
    cameraCaptureRef.current = fn;
  }, []);

  useEffect(() => {
    let active = true;
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'camera' as PermissionName })
        .then((status) => {
          if (!active) return;
          const mapState = (s: string): 'prompt' | 'granted' | 'denied' | 'unknown' =>
            s === 'granted' ? 'granted' : s === 'denied' ? 'denied' : s === 'prompt' ? 'prompt' : 'unknown';
          setCameraPermissionState(mapState(status.state));
          status.onchange = () => {
            if (!active) return;
            setCameraPermissionState(mapState(status.state));
          };
        })
        .catch(() => {
          if (active) setCameraPermissionState('unknown');
        });
    }
    return () => {
      active = false;
    };
  }, []);

  const requestCameraPermission = useCallback(async (): Promise<boolean> => {
    if (isCameraRequesting) return false;
    setIsCameraRequesting(true);
    setCameraErrorMessage(null);
    try {
      const probeStream = await startCameraStream('user');
      stopCameraStream(probeStream);
      setCameraPermissionState('granted');
      setIsCameraAutoInit(false);
      setIsCameraEnabled(true);
      liveVoiceCameraSyncRef.current(true);
      showAppToast('Kamerazugriff erlaubt — Kamera aktiviert.', 'success');
      playJarvisActionComplete();
      return true;
    } catch (err: any) {
      const msg =
        err?.message ||
        'Kamerazugriff wurde verweigert. Bitte erlaube die Kamera in den Browser-Einstellungen.';
      if (/verweigert|denied|notallowed/i.test(msg)) {
        setCameraPermissionState('denied');
      }
      setCameraErrorMessage(msg);
      setIsCameraAutoInit(false);
      setIsCameraEnabled(false);
      liveVoiceCameraSyncRef.current(false);
      return false;
    } finally {
      setIsCameraRequesting(false);
    }
  }, [isCameraRequesting, showAppToast]);

  const handleCameraAutoFailed = useCallback(() => {
    // Keep UI free of error popup on auto-init failure, but do not hard-disable camera intent if user explicitly enables later
    setIsCameraEnabled(false);
    setIsCameraAutoInit(false);
  }, []);

  const resolveHologramItemTarget = useCallback((rawInput: string): HologramMode | null => {
    const clean = String(rawInput || '').toLowerCase().trim();
    if (!clean) return null;
    if (clean === 'weapon_pistol' || /\b(?:pistole?|handfeuerwaffe|knarre|glock)\b/i.test(clean)) {
      return 'weapon_pistol';
    }
    if (clean === 'weapon_sniper' || /\b(?:sniper|scharfschütze(?:ngewehr)?|scharschütze)\b/i.test(clean)) {
      return 'weapon_sniper';
    }
    if (clean === 'weapon_bomb' || /\b(?:bombe|sprengsatz|c4)\b/i.test(clean)) {
      return 'weapon_bomb';
    }
    if (clean === 'weapon_rifle' || /\b(?:sturmgewehr|gewehr|rifle|maschinengewehr)\b/i.test(clean)) {
      return 'weapon_rifle';
    }
    if (clean === 'weapon_grenade' || /\b(?:granate|handgranate|splittergranate)\b/i.test(clean)) {
      return 'weapon_grenade';
    }
    if (clean === 'reactor' || /\b(?:arc\s*-?\s*reactor|reaktor|herzstück)\b/i.test(clean)) {
      return 'reactor';
    }
    if (clean === 'ironman' || /\b(?:mark\s*85|anzug|rüstung|suit|iron\s*-?\s*man)\b/i.test(clean)) {
      return 'ironman';
    }
    if (clean === 'hand' || /\b(?:repulsor\s*-?\s*hand|repulsor|handschuh|hand)\b/i.test(clean)) {
      return 'hand';
    }
    if (clean === 'boots' || /\b(?:flugstiefel|stiefel|schuhe|boots)\b/i.test(clean)) {
      return 'boots';
    }
    if (clean === 'current' || /\b(?:diese\s+waffe|eine\s+waffe|waffe|dieses?\s+teil|das\s+hier|das)\b/i.test(clean)) {
      if (grabbedWeaponRef.current) return grabbedWeaponRef.current;
      const cur = hologramModeRef.current;
      if (cur !== 'sphere' && cur !== 'weapons' && cur !== 'arsenal') return cur;
      if (weaponsUnlockedRef.current) {
        const firstWeapon = WEAPONS_WORKBENCH_SEQUENCE.find(
          (m) => m !== 'weapons' && !hiddenHologramItemsRef.current.includes(m)
        );
        if (firstWeapon) return firstWeapon;
      }
      if (ironManUnlockedRef.current) {
        const firstIron = IRONMAN_WORKBENCH_SEQUENCE.find(
          (m) => m !== 'arsenal' && !hiddenHologramItemsRef.current.includes(m)
        );
        if (firstIron) return firstIron;
      }
    }
    return null;
  }, []);

  const removeHologramItemByMode = useCallback((rawTarget: HologramMode | string): HologramMode | null => {
    const target = resolveHologramItemTarget(String(rawTarget || 'current'));
    if (!target || target === 'sphere' || target === 'weapons' || target === 'arsenal') {
      return null;
    }

    const nextHidden = hiddenHologramItemsRef.current.includes(target)
      ? hiddenHologramItemsRef.current
      : [...hiddenHologramItemsRef.current, target];
    hiddenHologramItemsRef.current = nextHidden;
    setHiddenHologramItems(nextHidden);

    if (grabbedWeaponRef.current === target) {
      grabbedWeaponRef.current = null;
    }

    const weaponSingles = WEAPONS_WORKBENCH_SEQUENCE.filter((m) => m !== 'weapons');
    const ironSingles = IRONMAN_WORKBENCH_SEQUENCE.filter((m) => m !== 'arsenal');
    const isWeaponTarget = weaponSingles.includes(target);
    const isIronTarget = ironSingles.includes(target);

    if (isWeaponTarget) {
      const remainingWeapons = weaponSingles.filter((m) => !nextHidden.includes(m));
      if (remainingWeapons.length === 0) {
        dismissedArsenalRef.current.weapons = true;
        setWeaponsUnlocked(false);
        weaponsUnlockedRef.current = false;
        setHologramMode(ironManUnlockedRef.current ? 'arsenal' : 'sphere');
      } else if (hologramModeRef.current === target) {
        setHologramMode('weapons');
      }
    } else if (isIronTarget) {
      const remainingIron = ironSingles.filter((m) => !nextHidden.includes(m));
      if (remainingIron.length === 0) {
        dismissedArsenalRef.current.ironMan = true;
        setIronManUnlocked(false);
        ironManUnlockedRef.current = false;
        setHologramMode(weaponsUnlockedRef.current ? 'weapons' : 'sphere');
      } else if (hologramModeRef.current === target) {
        setHologramMode('arsenal');
      }
    }

    playJarvisActionComplete();
    return target;
  }, [resolveHologramItemTarget]);

  const restoreAllHologramItems = useCallback(() => {
    const hadHiddenWeapons = hiddenHologramItemsRef.current.some((m) =>
      WEAPONS_WORKBENCH_SEQUENCE.includes(m)
    );
    const hadHiddenIron = hiddenHologramItemsRef.current.some((m) =>
      IRONMAN_WORKBENCH_SEQUENCE.includes(m)
    );

    hiddenHologramItemsRef.current = [];
    setHiddenHologramItems([]);

    const restoreWeapons =
      dismissedArsenalRef.current.weapons ||
      everUnlockedArsenalRef.current.weapons ||
      hadHiddenWeapons ||
      (!dismissedArsenalRef.current.ironMan &&
        !everUnlockedArsenalRef.current.ironMan &&
        !hadHiddenIron &&
        !weaponsUnlockedRef.current);
    const restoreIronMan =
      dismissedArsenalRef.current.ironMan ||
      everUnlockedArsenalRef.current.ironMan ||
      hadHiddenIron;

    if (restoreWeapons) {
      setWeaponsUnlocked(true);
      weaponsUnlockedRef.current = true;
      dismissedArsenalRef.current.weapons = false;
      everUnlockedArsenalRef.current.weapons = true;
    }
    if (restoreIronMan) {
      setIronManUnlocked(true);
      ironManUnlockedRef.current = true;
      dismissedArsenalRef.current.ironMan = false;
      everUnlockedArsenalRef.current.ironMan = true;
    }

    setActiveTab('core');
    const preferredMode: HologramMode =
      restoreWeapons && (!restoreIronMan || !IRONMAN_WORKBENCH_SEQUENCE.includes(hologramModeRef.current))
        ? dismissedArsenalRef.current.lastWeaponMode || 'weapons'
        : restoreIronMan
          ? dismissedArsenalRef.current.lastIronManMode || 'arsenal'
          : 'weapons';
    setHologramMode(preferredMode);

    if (!isCameraEnabledRef.current) {
      setIsCameraAutoInit(true);
      setIsCameraEnabled(true);
    }
    playJarvisActionComplete();
  }, []);

  const handleResetSphereView = useCallback(() => {
    spreadStabilityFramesRef.current = 0;
    closeStabilityFramesRef.current = 0;
    if (isInsideSphereViewRef.current) {
      setIsInsideSphereView(false);
    }
  }, []);

  const evaluateCameraZoomGesture = useCallback(
    (sample: TwoHandZoomSample, currentDive: number): number => {
      const minDelta = CAMERA_SPREAD_GESTURE_OPTIONS.minPinchIncreaseDelta ?? 0.0020;
      const minFrames = CAMERA_SPREAD_GESTURE_OPTIONS.minStableSpreadFrames ?? 3;

      if (!sample.isGestureActive) {
        spreadStabilityFramesRef.current = 0;
        closeStabilityFramesRef.current = 0;
        return currentDive;
      }

      // Stability check: thumb-to-index distance on BOTH hands must increase simultaneously
      // for at least 3 consecutive frames before triggering the 'enter the sphere' view transition.
      const bothHandsSpreading =
        sample.leftPinchDelta > minDelta &&
        sample.rightPinchDelta > minDelta &&
        sample.zoomDelta > 0 &&
        sample.isSpreadStable;

      const bothHandsClosing =
        sample.leftPinchDelta < -minDelta &&
        sample.rightPinchDelta < -minDelta &&
        sample.zoomDelta < 0 &&
        sample.isCloseStable;

      if (bothHandsSpreading) {
        spreadStabilityFramesRef.current = Math.max(
          spreadStabilityFramesRef.current + 1,
          sample.consecutiveSpreadFrames
        );
        closeStabilityFramesRef.current = 0;

        if (spreadStabilityFramesRef.current < minFrames || sample.consecutiveSpreadFrames < minFrames) {
          return currentDive;
        }

        const nextDive = Math.max(0, Math.min(1, currentDive + sample.zoomDelta * 1.9));
        if (nextDive > 0.02 && !isInsideSphereViewRef.current) {
          setIsInsideSphereView(true);
        }
        return nextDive;
      }

      if (bothHandsClosing) {
        closeStabilityFramesRef.current = Math.max(
          closeStabilityFramesRef.current + 1,
          sample.consecutiveCloseFrames
        );
        spreadStabilityFramesRef.current = 0;

        if (closeStabilityFramesRef.current < minFrames || sample.consecutiveCloseFrames < minFrames) {
          return currentDive;
        }

        const nextDive = Math.max(0, Math.min(1, currentDive + sample.zoomDelta * 1.9));
        if (nextDive <= 0.05 && isInsideSphereViewRef.current) {
          setIsInsideSphereView(false);
        }
        return nextDive;
      }

      spreadStabilityFramesRef.current = 0;
      closeStabilityFramesRef.current = 0;
      return currentDive;
    },
    []
  );

  // Chat Feed State
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const savedId = sessionStorage.getItem('jarvis_active_chat_id');
      if (savedId) {
        const local = loadLocalChats().find((c) => c.session.id === savedId);
        if (local && local.messages.length > 0) return local.messages;
      }
    } catch {}
    return [createInitialGreetingMessage()];
  });

  useEffect(() => {
    if (isCoreFeedOpen) {
      coreFeedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, isCoreFeedOpen]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const websiteVersions = React.useMemo(
    () => messages.filter((m) => Boolean(m.website)).map((m) => m.website!),
    [messages]
  );

  const userRef = useRef<User | null>(user);
  userRef.current = user;
  const activeChatIdRef = useRef<string>(activeChatId);
  activeChatIdRef.current = activeChatId;
  const messagesCacheRef = useRef<Map<string, ChatMessage[]>>(new Map());
  messagesCacheRef.current.set(activeChatId, messages);

  useEffect(() => {
    try {
      sessionStorage.setItem('jarvis_active_chat_id', activeChatId);
    } catch {}
  }, [activeChatId]);

  const persistChatSnapshot = useCallback(
    (targetChatId: string, nextMessages: ChatMessage[], targetUser: User | null = userRef.current) => {
      const hasMeaningfulContent = nextMessages.some(
        (m) => m.sender === 'user' || Boolean(m.website)
      );
      if (!hasMeaningfulContent) return;

      if (targetUser) {
        saveAccountChat(targetUser, targetChatId, nextMessages).catch((err) => {
          console.warn('Firestore chat save warning:', err);
        });
      } else {
        const updatedLocal = saveLocalChat(targetChatId, nextMessages);
        setChatSessions(updatedLocal.map((c) => c.session));
      }
    },
    []
  );

  const appendMessagesToChat = useCallback(
    (targetChatId: string, newEntries: ChatMessage[]) => {
      const base =
        targetChatId === activeChatIdRef.current
          ? messagesCacheRef.current.get(targetChatId) || []
          : messagesCacheRef.current.get(targetChatId) || [createInitialGreetingMessage()];
      const next = [...base, ...newEntries];
      messagesCacheRef.current.set(targetChatId, next);
      if (targetChatId === activeChatIdRef.current) {
        setMessages(next);
      }
      persistChatSnapshot(targetChatId, next);
      return next;
    },
    [persistChatSnapshot]
  );

  const stopScreenShare = useCallback(() => {
    stopScreenShareSession();
    isScreenSharedRef.current = false;
    setIsScreenShared(false);
    setScreenShareError(null);
  }, []);

  const startScreenShare = useCallback(async (): Promise<boolean> => {
    if (isScreenShareStartingRef.current) return false;
    isScreenShareStartingRef.current = true;
    setIsScreenShareStarting(true);
    setScreenShareError(null);
    try {
      await startScreenShareSession(() => {
        isScreenSharedRef.current = false;
        setIsScreenShared(false);
      });
      isScreenSharedRef.current = true;
      setIsScreenShared(true);
      setScreenShareError(null);
      playJarvisActionComplete();
      return true;
    } catch (err: any) {
      isScreenSharedRef.current = false;
      setIsScreenShared(false);
      const msg = err?.message || 'Bildschirmfreigabe konnte nicht gestartet werden.';
      const isIframeBlocked =
        err instanceof ScreenShareError
          ? err.code === 'IFRAME_BLOCKED'
          : isRunningInIframe();
      setScreenShareError({ message: msg, isIframeBlocked });
      appendMessagesToChat(activeChatIdRef.current, [
        {
          id: createUniqueMessageId('jarvis-screen'),
          sender: 'jarvis',
          text: msg,
          timestamp: new Date().toISOString(),
        },
      ]);
      return false;
    } finally {
      isScreenShareStartingRef.current = false;
      setIsScreenShareStarting(false);
    }
  }, [appendMessagesToChat]);

  const toggleScreenShare = useCallback(() => {
    if (isScreenSharedRef.current) {
      stopScreenShare();
    } else {
      void startScreenShare();
    }
  }, [startScreenShare, stopScreenShare]);

  useEffect(() => {
    const syncBridge = () => {
      void checkLocalBridgeStatus(600).then((st) => {
        setIsPcBridgeConnected(st.connected);
      });
    };
    syncBridge();
    window.addEventListener('focus', syncBridge);
    const onLiveWriteDoc = (ev: Event) => {
      const detail = (ev as CustomEvent<{
        text?: string;
        appName?: string;
        title?: string;
        openOnly?: boolean;
      }>).detail;
      if (!detail) return;
      setLiveDocument({
        id: `doc-${Date.now()}`,
        title: detail.title || (detail.appName ? `${detail.appName}-Dokument` : 'Word-Dokument'),
        appName: detail.appName || 'Word',
        fullText: String(detail.text || ''),
        openOnly: Boolean(detail.openOnly),
      });
    };
    let cursorHideTimer: number | undefined;
    let cursorClickTimer: number | undefined;
    const onVirtualCursor = (ev: Event) => {
      const detail = (ev as CustomEvent<{ x: number; y: number; click?: boolean; label?: string }>).detail;
      if (!detail) return;
      setVirtualMouseHud({
        visible: true,
        x: detail.x,
        y: detail.y,
        clicking: Boolean(detail.click),
        label: detail.label,
      });
      if (cursorHideTimer) window.clearTimeout(cursorHideTimer);
      if (cursorClickTimer) window.clearTimeout(cursorClickTimer);
      if (detail.click) {
        cursorClickTimer = window.setTimeout(() => {
          setVirtualMouseHud((prev) => ({ ...prev, clicking: false }));
        }, 260);
      }
      cursorHideTimer = window.setTimeout(() => {
        setVirtualMouseHud((prev) => ({ ...prev, visible: false }));
      }, 3600);
    };
    window.addEventListener('jarvis-live-write-document', onLiveWriteDoc);
    window.addEventListener('jarvis-virtual-cursor', onVirtualCursor);
    const bridgeHeartbeat = window.setInterval(syncBridge, 7000);
    return () => {
      window.clearInterval(bridgeHeartbeat);
      window.removeEventListener('focus', syncBridge);
      window.removeEventListener('jarvis-live-write-document', onLiveWriteDoc);
      window.removeEventListener('jarvis-virtual-cursor', onVirtualCursor);
      stopScreenShareSession();
      if (computerNoticeTimerRef.current) window.clearTimeout(computerNoticeTimerRef.current);
      if (cursorHideTimer) window.clearTimeout(cursorHideTimer);
      if (cursorClickTimer) window.clearTimeout(cursorClickTimer);
    };
  }, []);

  // Safety Confirmation Dialog State
  const [confirmationReq, setConfirmationReq] = useState<ConfirmationRequest | null>(null);
  const [isConfirmingAction] = useState(false);

  const runComputerControlAction = useCallback(
    async (payload: ComputerControlPayload): Promise<ComputerControlResult> => {
      if (
        payload.action === 'system_control' &&
        (payload.systemAction === 'shutdown' || payload.systemAction === 'restart')
      ) {
        const isRestart = payload.systemAction === 'restart';
        setConfirmationReq({
          type: 'chat_action',
          title: isRestart ? 'Computer neu starten?' : 'Computer herunterfahren?',
          description: isRestart
            ? 'Möchtest du deinen Computer jetzt in 5 Sekunden neu starten?'
            : 'Möchtest du deinen Computer jetzt in 5 Sekunden herunterfahren?',
          onConfirm: async () => {
            const res = await executeComputerControl(payload);
            if (res.viaBridge) setIsPcBridgeConnected(true);
            showAppToast(res.message, res.ok ? 'success' : 'error');
            addActionLog('task_created', `Computer-Steuerung: ${res.message}`);
            setActionLogs(loadActionLogs());
          },
        });
        return {
          ok: true,
          message: isRestart
            ? 'Bitte bestätige kurz den Neustart des Computers.'
            : 'Bitte bestätige kurz das Herunterfahren des Computers.',
        };
      }

      const ccResult = await executeComputerControl(payload, {
        onToggleMedia: (cmd) => {
          if (cmd === 'next') handlePlayNextFromQueue();
          else if (cmd === 'stop') handleStopAndCloseMusic();
          else handleTogglePlayPauseMusic();
        },
        onRequestScreenShare: startScreenShare,
        onEnableCamera: () => {
          void requestCameraPermission();
        },
        isCameraEnabled: isCameraEnabledRef.current,
      });

      if (ccResult.viaBridge) {
        setIsPcBridgeConnected(true);
      }

      if (computerNoticeTimerRef.current) {
        window.clearTimeout(computerNoticeTimerRef.current);
        computerNoticeTimerRef.current = null;
      }

      if (ccResult.needsUserClickUrl || ccResult.needsBridgeSetup || !ccResult.ok) {
        setComputerControlNotice({
          message: ccResult.message,
          actionUrl: ccResult.needsUserClickUrl,
          actionLabel: ccResult.needsUserClickLabel,
          needsBridgeSetup: ccResult.needsBridgeSetup,
        });
        computerNoticeTimerRef.current = window.setTimeout(() => {
          setComputerControlNotice(null);
        }, 16000);
      } else {
        setComputerControlNotice(null);
      }

      addActionLog('task_created', `Computer-Steuerung: ${ccResult.message}`);
      setActionLogs(loadActionLogs());
      if (ccResult.ok) {
        playJarvisActionComplete();
      }
      return ccResult;
    },
    [requestCameraPermission, showAppToast, startScreenShare]
  );

  const handlePersonalityChange = useCallback((next: PersonalityConfig) => {
    const saved = savePersonalityConfig(next);
    setPersonality(saved);
    personalityRef.current = saved;
    const currentUser = userRef.current;
    if (currentUser) {
      saveAccountPreferences(currentUser, saved).catch((err) =>
        console.warn('Firestore preferences sync warning:', err)
      );
    }
  }, []);

  // Load persistent memories & USER.md on initial load
  useEffect(() => {
    const initialMems = loadMemories();
    setMemories(initialMems);
    memoriesRef.current = initialMems;
    setHabits(loadHabits());
    setActionLogs(loadActionLogs());
    const initialPrefs = loadPersonalityConfig();
    setPersonality(initialPrefs);
    personalityRef.current = initialPrefs;

    loadUserMd()
      .then((res) => {
        if (res.userMd) {
          setUserMd(res.userMd);
          userMdRef.current = res.userMd;
        }
      })
      .catch(() => {});
  }, []);

  const handleSaveUserMd = useCallback(async (nextContent: string) => {
    const res = await saveUserMd(nextContent);
    setUserMd(res.userMd);
    userMdRef.current = res.userMd;
    addActionLog('memory_learned', 'USER.md Angebote & Konditionen aktualisiert');
    setActionLogs(loadActionLogs());
  }, []);

  const executeKundenAnfrageInChat = useCallback(
    async (params: {
      inquiryText: string;
      senderName?: string;
      senderEmail?: string;
      subject?: string;
      clarificationAnswer?: string;
      previousDraft?: string;
      changeInstruction?: string;
      targetChatId?: string;
      userDisplayText?: string;
    }) => {
      const targetChatId = params.targetChatId || activeChatIdRef.current;
      if (params.userDisplayText) {
        appendMessagesToChat(targetChatId, [
          {
            id: createUniqueMessageId('msg'),
            sender: 'user',
            text: params.userDisplayText,
            timestamp: new Date().toISOString(),
          },
        ]);
      }

      voiceApiRef.current.setIsThinking(true);
      try {
        const result = await runKundenAnfrageSkill({
          inquiryText: params.inquiryText,
          senderName: params.senderName || '',
          senderEmail: params.senderEmail || '',
          subject: params.subject || '',
          userMd: userMdRef.current,
          calendarEvents: calendarEventsRef.current,
          calendarConnected: hasWorkspaceTokenRef.current,
          clarificationAnswer: params.clarificationAnswer,
          previousDraft: params.previousDraft,
          changeInstruction: params.changeInstruction,
        });

        activeKundenAnfrageRef.current = {
          inquiryText: params.inquiryText,
          senderName: params.senderName || '',
          senderEmail: params.senderEmail || '',
          subject: params.subject || '',
          result,
        };

        let replyText = '';
        let speechText = '';
        const actions: ChatMessage['actions'] = [];

        if (result.status === 'unklar' && !result.draft) {
          const question =
            result.clarificationQuestion ||
            'Welches Angebot und welcher Preis aus USER.md soll hierfür gelten?';
          replyText = `Status: unklar${result.matchedOffer ? ` (${result.matchedOffer})` : ''}\n\n${question}`;
          speechText = question;
          actions.push({
            type: 'open_learning',
            title: 'USER.md Angebote pflegen',
            payload: { tab: 'skills' },
          });
        } else {
          const footerLine = result.footer || 'Senden? ja / ändern / verwerfen';
          replyText = `${result.draft}\n\n${footerLine}`;
          speechText =
            result.status === 'unklar'
              ? result.clarificationQuestion || 'Entwurf erstellt, bitte noch kurz prüfen. Senden? Ja, ändern oder verwerfen?'
              : 'Kundenanfrage-Entwurf erstellt. Senden? Ja, ändern oder verwerfen?';
          actions.push({
            type: 'draft_email',
            title: 'Senden? Ja (Prüfen)',
            payload: {
              to: params.senderEmail || '',
              subject: params.subject
                ? params.subject.startsWith('Re:')
                  ? params.subject
                  : `Re: ${params.subject}`
                : 'Antwort auf deine Anfrage',
              body: result.draft,
            },
          });
        }

        voiceApiRef.current.setIsThinking(false);
        playJarvisActionComplete();
        appendMessagesToChat(targetChatId, [
          {
            id: createUniqueMessageId('jarvis-kundenanfrage'),
            sender: 'jarvis',
            text: replyText,
            timestamp: new Date().toISOString(),
            actions,
          },
        ]);
        voiceApiRef.current.speakText(speechText);
      } catch (err: any) {
        voiceApiRef.current.setIsThinking(false);
        const errMsg = err?.message || 'Kundenanfrage-Entwurf konnte nicht erstellt werden.';
        appendMessagesToChat(targetChatId, [
          {
            id: createUniqueMessageId('jarvis-kundenanfrage-err'),
            sender: 'jarvis',
            text: errMsg,
            timestamp: new Date().toISOString(),
          },
        ]);
        voiceApiRef.current.speakText(errMsg);
      }
    },
    [appendMessagesToChat]
  );

  // Initialize Firebase Auth & Workspace OAuth Token observers
  useEffect(() => {
    const unsubToken = subscribeWorkspaceToken((token) => {
      setHasWorkspaceToken(Boolean(token));
    });

    const unsubscribe = initAuth((currentUser, token) => {
      setUser(currentUser);
      setAuthReady(true);
      setHasWorkspaceToken(Boolean(token));

      if (currentUser) {
        ensureUserProfile(currentUser)
          .then(async () => {
            try {
              const remotePrefs = await loadAccountPreferences(currentUser.uid);
              if (remotePrefs) {
                const synced = savePersonalityConfig(remotePrefs);
                setPersonality(synced);
                personalityRef.current = synced;
              } else {
                await saveAccountPreferences(currentUser, personalityRef.current);
              }
            } catch (prefErr) {
              console.warn('Preferences sync warning:', prefErr);
            }

            try {
              const remoteMems = await loadAccountMemories(currentUser.uid);
              const localMems = loadMemories();
              if (remoteMems.length > 0) {
                const seen = new Set(remoteMems.map((m) => m.text.toLowerCase().trim()));
                const merged = [...remoteMems];
                for (const localItem of localMems) {
                  if (!seen.has(localItem.text.toLowerCase().trim())) {
                    merged.push(localItem);
                    seen.add(localItem.text.toLowerCase().trim());
                    saveAccountMemory(currentUser, localItem).catch(() => {});
                  }
                }
                setMemories(merged);
                memoriesRef.current = merged;
                saveMemories(merged);
              } else if (localMems.length > 0) {
                for (const localItem of localMems.slice(0, 15)) {
                  saveAccountMemory(currentUser, localItem).catch(() => {});
                }
              }
            } catch (memErr) {
              console.warn('Memory sync warning:', memErr);
            }
          })
          .catch((err) => console.warn('Profile sync warning:', err));

        // Migrate any unsaved current conversation into user's Firestore account cleanly
        const currentId = activeChatIdRef.current;
        const currentMsgs = messagesCacheRef.current.get(currentId) || [];
        if (currentMsgs.some((m) => m.sender === 'user' || Boolean(m.website))) {
          saveAccountChat(currentUser, currentId, currentMsgs).catch(() => {});
        }
        if (token) {
          setAccessTokenInMemory(token);
          loadWorkspaceData();
        }
      } else {
        resetChatHistorySyncCache();
        setChatSessions(loadLocalChats().map((c) => c.session));
        const localPrefs = loadPersonalityConfig();
        setPersonality(localPrefs);
        personalityRef.current = localPrefs;
        const localMems = loadMemories();
        setMemories(localMems);
        memoriesRef.current = localMems;
      }
    });

    return () => {
      unsubToken();
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, []);

  // Real-time Firestore subscription for the signed-in account's chats
  useEffect(() => {
    if (!authReady || !user?.uid) return;
    setIsLoadingChats(true);
    let initialLoadDone = false;

    const unsubChats = subscribeUserChats(
      user.uid,
      async (sessions) => {
        setChatSessions(sessions);
        if (!initialLoadDone) {
          initialLoadDone = true;
          setIsLoadingChats(false);
          // If reloading an active saved chat from sessionStorage, restore its messages cleanly
          const currentId = activeChatIdRef.current;
          const matching = sessions.find((s) => s.id === currentId);
          const currentMsgs = messagesCacheRef.current.get(currentId) || [];
          const onlyGreeting = currentMsgs.length <= 1 && !currentMsgs.some((m) => m.sender === 'user');
          if (matching && onlyGreeting) {
            try {
              const restored = await loadAccountChatMessages(user.uid, currentId);
              if (restored.length > 0 && activeChatIdRef.current === currentId) {
                messagesCacheRef.current.set(currentId, restored);
                setMessages(restored);
                const latestSite = [...restored].reverse().find((m) => m.website)?.website || null;
                setActiveWebsite(latestSite);
              }
            } catch (err) {
              console.warn('Initial chat restore warning:', err);
            }
          }
        }
      },
      () => {
        setIsLoadingChats(false);
      }
    );

    return () => {
      unsubChats();
    };
  }, [authReady, user?.uid]);

  // Fetch Workspace Data (Gmail, Calendar, Tasks)
  const loadWorkspaceData = async (triggerTriage = false): Promise<{
    authenticated: boolean;
    emails: EmailMessage[];
    events: CalendarEvent[];
    tasks: GoogleTask[];
  }> => {
    const token = await getAccessToken();
    if (!token) {
      return { authenticated: false, emails: [], events: [], tasks: [] };
    }

    setIsLoadingWorkspace(true);
    try {
      const [fetchedEmails, fetchedSentEmails, fetchedEvents, fetchedTasks] = await Promise.allSettled([
        listEmails(15),
        listSentEmails(12),
        listCalendarEvents(7),
        listGoogleTasks(),
      ]);

      let emailList: EmailMessage[] = [];
      let eventList: CalendarEvent[] = [];
      let taskList: GoogleTask[] = [];

      if (fetchedEmails.status === 'fulfilled') {
        emailList = fetchedEmails.value;
        setEmails(emailList);
      }
      if (fetchedSentEmails.status === 'fulfilled') {
        setSentEmails(fetchedSentEmails.value);
      }
      if (fetchedEvents.status === 'fulfilled') {
        eventList = fetchedEvents.value;
        setCalendarEvents(eventList);
      }
      if (fetchedTasks.status === 'fulfilled') {
        taskList = fetchedTasks.value;
        setTasks(taskList);
      }

      addActionLog('email_triaged', 'Workspace Daten synchronisiert (Gmail & Kalender)');
      setActionLogs(loadActionLogs());

      if (triggerTriage && emailList.length > 0) {
        handleRunEmailTriage(emailList);
      }

      return { authenticated: true, emails: emailList, events: eventList, tasks: taskList };
    } catch (err) {
      console.warn('Workspace sync error:', err);
      return { authenticated: true, emails: [], events: [], tasks: [] };
    } finally {
      setIsLoadingWorkspace(false);
    }
  };

  // Periodic silent Workspace sync (keeps calendar/emails fresh without speaking unsolicited triage)
  useEffect(() => {
    if (!user || !hasWorkspaceToken) return;
    const interval = setInterval(() => {
      void loadWorkspaceData(false);
    }, 180000); // Sync quietly every 3 minutes
    return () => clearInterval(interval);
  }, [user, hasWorkspaceToken]);

  // Login handler (returns true when a fresh Workspace OAuth token was granted)
  const handleLogin = async (): Promise<boolean> => {
    setIsLoggingIn(true);
    try {
      const result = await googleSignIn();
      if (result) {
        setUser(result.user);
        const grantedWorkspace = Boolean(result.accessToken);
        setHasWorkspaceToken(grantedWorkspace);
        await ensureUserProfile(result.user).catch(() => {});
        const currentId = activeChatIdRef.current;
        const currentMsgs = messagesCacheRef.current.get(currentId) || [];
        if (currentMsgs.some((m) => m.sender === 'user' || Boolean(m.website))) {
          saveAccountChat(result.user, currentId, currentMsgs).catch(() => {});
        }
        if (result.accessToken) {
          loadWorkspaceData();
        }
        return grantedWorkspace;
      }
      return false;
    } catch (err: any) {
      console.error('Google Sign in failed:', err);
      return false;
    } finally {
      setIsLoggingIn(false);
    }
  };

  // Logout handler
  const handleLogout = async () => {
    await logout();
    resetChatHistorySyncCache();
    setUser(null);
    setHasWorkspaceToken(false);
    setEmails([]);
    setSentEmails([]);
    setCalendarEvents([]);
    setTasks([]);
    const newId = createNewChatId();
    const fresh = [createInitialGreetingMessage()];
    activeChatIdRef.current = newId;
    messagesCacheRef.current.clear();
    messagesCacheRef.current.set(newId, fresh);
    setActiveChatId(newId);
    setMessages(fresh);
    setActiveWebsite(null);
    setStudioWebsite(null);
    setChatSessions(loadLocalChats().map((c) => c.session));
  };

  // Create a brand new chat session and always return cleanly to the Core Sphere ("der Kreis")
  const handleNewChat = useCallback(() => {
    const newId = createNewChatId();
    const fresh = [createInitialGreetingMessage()];
    activeChatIdRef.current = newId;
    messagesCacheRef.current.set(newId, fresh);
    setActiveChatId(newId);
    setMessages(fresh);
    setActiveWebsite(null);
    setStudioWebsite(null);
    setWebsiteBuildError(null);
    setIsBlueprintStudioOpen(false);
    setBlueprintBuildError(null);
    activeKundenAnfrageRef.current = null;
    setActiveTab('core');
    setHologramMode('sphere');
    setIronManUnlocked(false);
    ironManUnlockedRef.current = false;
    setWeaponsUnlocked(false);
    weaponsUnlockedRef.current = false;
    setHiddenHologramItems([]);
    hiddenHologramItemsRef.current = [];
    grabbedWeaponRef.current = null;
    everUnlockedArsenalRef.current = { weapons: false, ironMan: false };
    dismissedArsenalRef.current = {
      weapons: false,
      ironMan: false,
      lastWeaponMode: 'weapons',
      lastIronManMode: 'arsenal',
    };
    setIsInsideSphereView(false);
    isInsideSphereViewRef.current = false;
    playJarvisActionComplete();
  }, []);

  // Switch into an old chat session from the drawer
  const handleSelectChat = useCallback(
    async (chatId: string) => {
      if (!chatId) return;
      activeChatIdRef.current = chatId;
      setActiveChatId(chatId);
      setActiveTab('core');
      setStudioWebsite(null);

      const currentUser = userRef.current;
      if (currentUser) {
        const cached = messagesCacheRef.current.get(chatId);
        if (cached && cached.length > 0) {
          setMessages(cached);
          const latestSite = [...cached].reverse().find((m) => m.website)?.website || null;
          setActiveWebsite(latestSite);
        }
        try {
          const loaded = await loadAccountChatMessages(currentUser.uid, chatId);
          if (activeChatIdRef.current === chatId) {
            const finalMsgs = loaded.length > 0 ? loaded : [createInitialGreetingMessage()];
            messagesCacheRef.current.set(chatId, finalMsgs);
            setMessages(finalMsgs);
            const latestSite = [...finalMsgs].reverse().find((m) => m.website)?.website || null;
            setActiveWebsite(latestSite);
          }
        } catch (err) {
          console.warn('Error loading selected chat:', err);
        }
      } else {
        const local = loadLocalChats().find((c) => c.session.id === chatId);
        const finalMsgs = local && local.messages.length > 0 ? local.messages : [createInitialGreetingMessage()];
        messagesCacheRef.current.set(chatId, finalMsgs);
        setMessages(finalMsgs);
        const latestSite = [...finalMsgs].reverse().find((m) => m.website)?.website || null;
        setActiveWebsite(latestSite);
      }
    },
    []
  );

  // Delete a chat session permanently from UI, localStorage, and Firestore account
  const handleDeleteChat = useCallback(
    async (chatId: string) => {
      if (!chatId) return;
      const currentUser = userRef.current;
      const wasActive = activeChatIdRef.current === chatId;
      messagesCacheRef.current.delete(chatId);

      // Always clear local copy immediately so deleted chats never linger locally
      const remainingLocal = deleteLocalChat(chatId);
      setChatSessions((prev) => prev.filter((s) => s.id !== chatId));

      if (wasActive) {
        handleNewChat();
      }

      if (currentUser) {
        try {
          await deleteAccountChat(currentUser.uid, chatId);
        } catch (err) {
          console.warn('Failed to delete account chat:', err);
        }
      } else {
        setChatSessions(remainingLocal.map((c) => c.session));
      }
    },
    [handleNewChat]
  );

  // Delete all saved chat sessions cleanly
  const handleDeleteAllChats = useCallback(async () => {
    const currentUser = userRef.current;
    const idsToDelete = Array.from(
      new Set([
        ...chatSessions.map((c) => c.id),
        ...loadLocalChats().map((c) => c.session.id),
      ])
    ).filter(Boolean);

    messagesCacheRef.current.clear();
    deleteAllLocalChats();
    setChatSessions([]);
    handleNewChat();

    if (currentUser && idsToDelete.length > 0) {
      await Promise.allSettled(
        idsToDelete.map((id) => deleteAccountChat(currentUser.uid, id))
      );
    }
  }, [chatSessions, handleNewChat]);

  // Clear current chat by starting a clean new session with the Core Sphere
  const handleClearChat = useCallback(() => {
    const newId = createNewChatId();
    const fresh: ChatMessage[] = [
      {
        id: createUniqueMessageId('init'),
        sender: 'jarvis',
        text: 'Chatverlauf bereinigt.',
        timestamp: new Date().toISOString(),
      },
    ];
    activeChatIdRef.current = newId;
    messagesCacheRef.current.set(newId, fresh);
    setActiveChatId(newId);
    setMessages(fresh);
    setActiveWebsite(null);
    setStudioWebsite(null);
    setWebsiteBuildError(null);
    setIsBlueprintStudioOpen(false);
    setBlueprintBuildError(null);
    activeKundenAnfrageRef.current = null;
    setActiveTab('core');
    setHologramMode('sphere');
    setIronManUnlocked(false);
    ironManUnlockedRef.current = false;
    setWeaponsUnlocked(false);
    weaponsUnlockedRef.current = false;
    setHiddenHologramItems([]);
    hiddenHologramItemsRef.current = [];
    grabbedWeaponRef.current = null;
    everUnlockedArsenalRef.current = { weapons: false, ironMan: false };
    dismissedArsenalRef.current = {
      weapons: false,
      ironMan: false,
      lastWeaponMode: 'weapons',
      lastIronManMode: 'arsenal',
    };
    setIsInsideSphereView(false);
    isInsideSphereViewRef.current = false;
    playJarvisActionComplete();
  }, []);

  // YouTube Music Playback Controls
  const handlePlayMusicTrack = useCallback((track: MusicTrack, startTime?: number) => {
    setCurrentTrack(track);
    setTrackStartTime(startTime !== undefined ? startTime : (track.id === 'gset79KMmt0' ? 38 : 0));
    setIsPlayingMusic(true);
    addActionLog('music_played', `Musikwiedergabe gestartet: "${track.title}" (${track.artist})`);
    setActionLogs(loadActionLogs());
    playJarvisActionComplete();
  }, []);

  const handleTogglePlayPauseMusic = useCallback(() => {
    setIsPlayingMusic((prev) => {
      const nextState = !prev;
      const iframe = document.getElementById('jarvis-yt-player') as HTMLIFrameElement;
      if (iframe && iframe.contentWindow) {
        const command = nextState ? 'playVideo' : 'pauseVideo';
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: command }), '*');
      }
      return nextState;
    });
  }, []);

  const handleStopAndCloseMusic = useCallback(() => {
    setIsPlayingMusic(false);
    setCurrentTrack(null);
  }, []);

  const handleAddToQueue = useCallback((track: MusicTrack) => {
    setMusicQueue((prev) => {
      if (prev.some((t) => t.id === track.id)) return prev;
      return [...prev, track];
    });
    playJarvisActionComplete();
  }, []);

  const handlePlayNextFromQueue = useCallback(() => {
    setMusicQueue((prev) => {
      if (prev.length === 0) return prev;
      const [nextTrack, ...rest] = prev;
      handlePlayMusicTrack(nextTrack);
      return rest;
    });
  }, [handlePlayMusicTrack]);

  const handleRemoveFromQueue = useCallback((id: string) => {
    setMusicQueue((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const handleCancelTimer = useCallback((id: number) => {
    window.clearTimeout(id);
    activeTimersRef.current = activeTimersRef.current.filter((tid) => tid !== id);
    setActiveTimers((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Countdown timer helper for voice/tool execution
  const startCountdownTimer = useCallback(
    (totalSeconds: number, label?: string, targetChatId: string = activeChatIdRef.current) => {
      const safeSeconds = Math.max(1, Math.round(totalSeconds));
      const endsAtMs = Date.now() + safeSeconds * 1000;
      const timeoutId = window.setTimeout(() => {
        activeTimersRef.current = activeTimersRef.current.filter((id) => id !== timeoutId);
        setActiveTimers((prev) => prev.filter((t) => t.id !== timeoutId));
        playJarvisActionComplete();
        const doneText = label
          ? `Der Timer für ${label} ist abgelaufen.`
          : 'Der Timer ist abgelaufen.';
        appendMessagesToChat(targetChatId, [
          {
            id: createUniqueMessageId('jarvis-timer'),
            sender: 'jarvis',
            text: doneText,
            timestamp: new Date().toISOString(),
          },
        ]);
        voiceApiRef.current.speakText(doneText);
      }, safeSeconds * 1000);
      activeTimersRef.current.push(timeoutId);
      setActiveTimers((prev) => [
        ...prev,
        { id: timeoutId, label: label || 'Timer', endsAtMs },
      ]);
    },
    [appendMessagesToChat]
  );

  // Generate or iterate interactive Website via streaming endpoint and dock in bottom-right corner
  const generateOrUpdateWebsite = useCallback(
    async (
      promptText: string,
      isUpdate = false,
      addUserBubble = true,
      explicitChatId?: string
    ) => {
      const cleanPrompt = promptText.trim();
      if (!cleanPrompt) return;
      const targetChatId = explicitChatId || activeChatIdRef.current;

      if (addUserBubble) {
        appendMessagesToChat(targetChatId, [
          {
            id: createUniqueMessageId('msg'),
            sender: 'user',
            text: cleanPrompt,
            timestamp: new Date().toISOString(),
          },
        ]);
      }

      setIsBuildingWebsite(true);
      setWebsiteBuildError(null);
      setWebsiteBuildBytes(0);
      setWebsiteBuildPercent(8);
      setIsCornerDockMinimized(true);
      setDockPopNonce((n) => n + 1);
      voiceApiRef.current.setIsThinking(false);

      const startReply = isUpdate
        ? 'Alles klar, ich überarbeite die Website. Oben rechts erscheint der Knopf.'
        : 'Gestartet. Oben rechts läuft der Bau im kompakten Knopf.';
      const startSpeech = isUpdate
        ? 'Gestartet. Oben rechts aktualisiere ich den Website-Knopf.'
        : 'Gestartet. Oben rechts entsteht deine Website als kompakter Knopf.';

      appendMessagesToChat(targetChatId, [
        {
          id: createUniqueMessageId('jarvis-site-start'),
          sender: 'jarvis',
          text: startReply,
          timestamp: new Date().toISOString(),
        },
      ]);
      voiceApiRef.current.speakText(startSpeech);

      const currentSite = activeWebsiteRef.current;
      const historySnapshot = (messagesCacheRef.current.get(targetChatId) || []).slice(-4);

      try {
        const res = await fetch('/api/gemini/generate-website', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: cleanPrompt,
            previousHtml: isUpdate && currentSite ? currentSite.html : '',
            previousTitle: isUpdate && currentSite ? currentSite.title : '',
            history: historySnapshot.map((m) => ({
              role: m.sender === 'user' ? 'user' : 'assistant',
              content: m.text,
            })),
            stream: true,
          }),
          signal: AbortSignal.timeout(150000),
        });

        let data: any = {};
        const contentType = res.headers.get('content-type') || '';

        if (contentType.includes('text/event-stream') && res.body) {
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';

          const processSseBlock = (eventBlock: string) => {
            for (const line of eventBlock.split('\n')) {
              if (!line.startsWith('data:')) continue;
              const jsonStr = line.slice(5).trim();
              if (!jsonStr) continue;
              let evt: any;
              try {
                evt = JSON.parse(jsonStr);
              } catch {
                continue;
              }
              if (evt.type === 'progress') {
                if (typeof evt.chars === 'number') {
                  setWebsiteBuildBytes(evt.chars);
                }
                if (typeof evt.percent === 'number') {
                  setWebsiteBuildPercent((prev) =>
                    Math.max(prev, Math.min(99, Math.round(evt.percent)))
                  );
                }
              } else if (evt.type === 'done') {
                setWebsiteBuildPercent(100);
                data = evt;
              } else if (evt.type === 'error') {
                throw new Error(evt.error || 'Website konnte nicht generiert werden.');
              }
            }
          };

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let sepIdx: number;
            while ((sepIdx = buffer.indexOf('\n\n')) !== -1) {
              const eventBlock = buffer.slice(0, sepIdx);
              buffer = buffer.slice(sepIdx + 2);
              processSseBlock(eventBlock);
            }
          }
          buffer += decoder.decode();
          if (buffer.trim()) {
            processSseBlock(buffer);
          }
        } else {
          data = await res.json().catch(() => ({}));
        }

        if (!res.ok || !data?.html) {
          throw new Error(data?.error || 'Website konnte nicht generiert werden.');
        }

        const builtSite: GeneratedWebsite = {
          id: createUniqueMessageId('site'),
          title: data.title || 'Interaktive Website',
          summary: data.summary || 'Die Website wurde erstellt.',
          html: data.html,
          sizeBytes: typeof data.bytes === 'number' ? data.bytes : new Blob([data.html]).size,
          createdAt: new Date().toISOString(),
        };

        setWebsiteBuildPercent(100);
        if (activeChatIdRef.current === targetChatId) {
          setActiveWebsite(builtSite);
        }
        setIsCornerDockMinimized(true);
        setDockPopNonce((n) => n + 1);
        playJarvisActionComplete();

        const replyText = `Fertig. "${builtSite.title}" ist oben rechts als kompakter Knopf bereit: ${builtSite.summary}`;
        const speechText = isUpdate
          ? 'Fertig. Die aktualisierte Website liegt oben rechts als Knopf bereit.'
          : 'Fertig. Die Website liegt oben rechts als Knopf bereit.';

        appendMessagesToChat(targetChatId, [
          {
            id: createUniqueMessageId('jarvis-site'),
            sender: 'jarvis',
            text: replyText,
            timestamp: new Date().toISOString(),
            website: builtSite,
          },
        ]);

        voiceApiRef.current.speakText(speechText);
      } catch (err: any) {
        console.error('Website build failed:', err);
        const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError' || String(err?.message || '').includes('timed out');
        const detail = isTimeout
          ? 'Die Website-Erstellung hat zu lange gedauert. Bitte erneut versuchen.'
          : typeof err?.message === 'string' && err.message.trim()
            ? err.message.trim()
            : 'Bei der Website-Erstellung ist ein Fehler aufgetreten.';
        setWebsiteBuildError(detail);
        appendMessagesToChat(targetChatId, [
          {
            id: createUniqueMessageId('jarvis-site-err'),
            sender: 'jarvis',
            text: detail,
            timestamp: new Date().toISOString(),
          },
        ]);
        voiceApiRef.current.speakText(detail);
      } finally {
        setIsBuildingWebsite(false);
        setWebsiteBuildBytes(0);
        setWebsiteBuildPercent(0);
        voiceApiRef.current.setIsThinking(false);
      }
    },
    [appendMessagesToChat]
  );

  // Generate or refine detailed Technical Blueprint Images + step-by-step construction guide
  const generateOrUpdateBlueprint = useCallback(
    async (
      promptText: string,
      isUpdate = false,
      explicitChatId?: string
    ) => {
      const cleanPrompt = promptText.trim();
      if (!cleanPrompt) return;
      const targetChatId = explicitChatId || activeChatIdRef.current;

      setIsBuildingBlueprint(true);
      setBlueprintBuildError(null);
      setBlueprintBuildPercent(10);
      setIsBlueprintDockMinimized(false);
      voiceApiRef.current.setIsThinking(false);

      const startReply = isUpdate
        ? 'Alles klar, ich überarbeite den Bauplan mit den gewünschten Details. Die Vorschau aktualisiert sich gleich.'
        : 'Konstruktion gestartet. Ich erstelle jetzt ein detailliertes Bauplan-Bild mit Bemaßungen und Schritt-für-Schritt-Bauanleitung.';
      const startSpeech = isUpdate
        ? 'Ich überarbeite den Bauplan.'
        : 'Konstruktion gestartet. Der Bauplan wird jetzt gezeichnet.';

      appendMessagesToChat(targetChatId, [
        {
          id: createUniqueMessageId('jarvis-bp-start'),
          sender: 'jarvis',
          text: startReply,
          timestamp: new Date().toISOString(),
        },
      ]);
      voiceApiRef.current.speakText(startSpeech);

      const currentBp = activeBlueprintRef.current;

      try {
        const res = await fetch('/api/gemini/generate-blueprint', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: cleanPrompt,
            previousSvg: isUpdate && currentBp ? currentBp.svg : '',
            previousTitle: isUpdate && currentBp ? currentBp.title : '',
            stream: true,
          }),
          signal: AbortSignal.timeout(110000),
        });

        let data: any = {};
        const contentType = res.headers.get('content-type') || '';

        if (contentType.includes('text/event-stream') && res.body) {
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';

          const processSseBlock = (eventBlock: string) => {
            for (const line of eventBlock.split('\n')) {
              if (!line.startsWith('data:')) continue;
              const jsonStr = line.slice(5).trim();
              if (!jsonStr) continue;
              let evt: any;
              try {
                evt = JSON.parse(jsonStr);
              } catch {
                continue;
              }
              if (evt.type === 'progress') {
                if (typeof evt.percent === 'number') {
                  setBlueprintBuildPercent((prev) =>
                    Math.max(prev, Math.min(99, Math.round(evt.percent)))
                  );
                }
              } else if (evt.type === 'done') {
                setBlueprintBuildPercent(100);
                data = evt;
              } else if (evt.type === 'error') {
                throw new Error(evt.error || 'Bauplan konnte nicht erstellt werden.');
              }
            }
          };

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let sepIdx: number;
            while ((sepIdx = buffer.indexOf('\n\n')) !== -1) {
              const eventBlock = buffer.slice(0, sepIdx);
              buffer = buffer.slice(sepIdx + 2);
              processSseBlock(eventBlock);
            }
          }
          buffer += decoder.decode();
          if (buffer.trim()) {
            processSseBlock(buffer);
          }
        } else {
          data = await res.json().catch(() => ({}));
        }

        if (!res.ok || !data?.svg) {
          throw new Error(data?.error || 'Bauplan konnte nicht erstellt werden.');
        }

        const pngDataUrl = await renderBlueprintSvgToPngDataUrl(data.svg, 2400, 1500);

        const builtBlueprint: GeneratedBlueprint = {
          id: createUniqueMessageId('bp'),
          title: data.title || 'Technischer Bauplan',
          category: data.category || 'Konstruktion',
          summary: data.summary || 'Detaillierter technischer Bauplan mit Bauanleitung.',
          scale: data.scale || '1:5',
          dimensions: data.dimensions || 'Standardmaß',
          materials: Array.isArray(data.materials) ? data.materials : [],
          tools: Array.isArray(data.tools) ? data.tools : [],
          steps: Array.isArray(data.steps) ? data.steps : [],
          safetyNotes: Array.isArray(data.safetyNotes) ? data.safetyNotes : [],
          svg: data.svg,
          pngDataUrl,
          createdAt: new Date().toISOString(),
        };

        setBlueprintBuildPercent(100);
        setActiveBlueprint(builtBlueprint);
        setBlueprintHistory((prev) => {
          const updated = [...prev, builtBlueprint].slice(-16);
          saveBlueprintsToStorage(updated);
          return updated;
        });
        setIsBlueprintDockMinimized(false);
        playJarvisActionComplete();

        const replyText = `Bauplan fertig: "${builtBlueprint.title}" (${builtBlueprint.dimensions}, ${builtBlueprint.steps.length} Bauschritte). ${builtBlueprint.summary}`;
        const speechText =
          typeof data.speechText === 'string' && data.speechText.trim()
            ? data.speechText.trim()
            : isUpdate
              ? 'Fertig. Der überarbeitete Bauplan steht jetzt bereit.'
              : 'Fertig. Das detaillierte Bauplan-Bild und die Bauanleitung sind bereit.';

        appendMessagesToChat(targetChatId, [
          {
            id: createUniqueMessageId('jarvis-bp'),
            sender: 'jarvis',
            text: replyText,
            timestamp: new Date().toISOString(),
          },
        ]);

        voiceApiRef.current.speakText(speechText);
      } catch (err: any) {
        console.error('Blueprint build failed:', err);
        const isTimeout =
          err?.name === 'TimeoutError' ||
          err?.name === 'AbortError' ||
          String(err?.message || '').includes('timed out');
        const detail = isTimeout
          ? 'Die Bauplan-Erstellung hat zu lange gedauert. Bitte erneut versuchen.'
          : typeof err?.message === 'string' && err.message.trim()
            ? err.message.trim()
            : 'Bei der Bauplan-Erstellung ist ein Fehler aufgetreten.';
        setBlueprintBuildError(detail);
        appendMessagesToChat(targetChatId, [
          {
            id: createUniqueMessageId('jarvis-bp-err'),
            sender: 'jarvis',
            text: detail,
            timestamp: new Date().toISOString(),
          },
        ]);
        voiceApiRef.current.speakText(detail);
      } finally {
        setIsBuildingBlueprint(false);
        setBlueprintBuildPercent(0);
        voiceApiRef.current.setIsThinking(false);
      }
    },
    [appendMessagesToChat]
  );

  const handleSaveDayPlanToCalendar = useCallback(
    (blocks: DayPlanBlock[]) => {
      const newBlocks = blocks.filter((b) => !b.isExistingEvent);
      if (newBlocks.length === 0) return;
      setConfirmationReq({
        type: 'create_event',
        title: `Tagesplan in Google Kalender eintragen (${newBlocks.length} Blöcke)`,
        description:
          'Möchten Sie diese geplanten Zeitblöcke verbindlich in Ihren Google Kalender übernehmen?',
        details: Object.fromEntries(
          newBlocks.slice(0, 6).map((b, i) => [`Block ${i + 1}`, `${b.startTime}–${b.endTime}: ${b.title}`])
        ),
        onConfirm: async () => {
          const token = await getAccessToken();
          if (!token) {
            throw new Error('Bitte verbinden Sie oben rechts zuerst Ihr Google-Konto.');
          }
          const { createCalendarEvent } = await import('./services/calendar');
          for (const b of newBlocks) {
            await createCalendarEvent({
              summary: b.title,
              startDateTime: b.startIso,
              endDateTime: b.endIso,
              description: b.note,
            });
          }
          addActionLog('calendar_created', `${newBlocks.length} Tagesplan-Blöcke eingetragen`);
          setActionLogs(loadActionLogs());
          playJarvisActionComplete();
          voiceApiRef.current.speakText(`${newBlocks.length} Zeitblöcke wurden in Ihren Kalender eingetragen.`);
          const refreshed = await listCalendarEvents(7).catch(() => null);
          if (refreshed) setCalendarEvents(refreshed);
        },
      });
    },
    []
  );

  const planUserDay = useCallback(
    async (promptText = 'Plane meinen Tag', targetChatId = activeChatIdRef.current, appendUserEcho = false) => {
      setIsPlanningDay(true);
      voiceApiRef.current.setIsThinking(true);
      if (appendUserEcho) {
        appendMessagesToChat(targetChatId, [
          {
            id: createUniqueMessageId('msg'),
            sender: 'user',
            text: promptText,
            timestamp: new Date().toISOString(),
          },
        ]);
      }

      try {
        let latestEvents = calendarEvents;
        let latestTasks = tasks;
        let latestEmails = emails;
        const token = await getAccessToken().catch(() => null);
        if (token) {
          const [evRes, tRes, emRes] = await Promise.allSettled([
            listCalendarEvents(2),
            listGoogleTasks(),
            listEmails(8),
          ]);
          if (evRes.status === 'fulfilled') {
            latestEvents = evRes.value;
            setCalendarEvents(evRes.value);
          }
          if (tRes.status === 'fulfilled') {
            latestTasks = tRes.value;
            setTasks(tRes.value);
          }
          if (emRes.status === 'fulfilled') {
            latestEmails = emRes.value;
            setEmails(emRes.value);
          }
        }

        const res = await fetch('/api/gemini/plan-day', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: promptText,
            calendarEvents: latestEvents.slice(0, 15).map((ev) => ({
              summary: ev.summary,
              start: ev.start,
              end: ev.end,
              location: ev.location,
            })),
            tasks: latestTasks
              .filter((t) => t.status === 'needsAction')
              .slice(0, 15)
              .map((t) => ({ title: t.title, due: t.due, notes: t.notes })),
            emails: latestEmails
              .filter((e) => e.isUnread)
              .slice(0, 6)
              .map((e) => ({ from: e.senderName, subject: e.subject })),
            memories: memoriesRef.current.slice(0, 12).map((m) => ({
              text: m.text,
              category: m.category,
            })),
            formality: personalityRef.current.formality,
            userName:
              user?.displayName?.split(' ')[0] ||
              (personalityRef.current.formality === 'du' ? 'Chef' : 'Sir'),
          }),
          signal: AbortSignal.timeout(25000),
        });

        const data: DayPlanResult & { error?: string } = await res.json().catch(() => ({} as any));
        if (!res.ok || !Array.isArray(data.blocks)) {
          throw new Error(data?.error || 'Tagesplan konnte nicht erstellt werden.');
        }

        setDayPlan(data);
        playJarvisActionComplete();

        const scheduleLines = data.blocks
          .map((b) => `• ${b.startTime}–${b.endTime}: ${b.title}${b.note ? ` (${b.note})` : ''}`)
          .join('\n');
        const replyText = `Tagesplan für ${data.dateLabel}:\n${data.summary}\n\n${scheduleLines}`;
        const newBlocks = data.blocks.filter((b) => !b.isExistingEvent);

        appendMessagesToChat(targetChatId, [
          {
            id: createUniqueMessageId('jarvis-plan'),
            sender: 'jarvis',
            text: replyText,
            timestamp: new Date().toISOString(),
            actions:
              newBlocks.length > 0
                ? [
                    {
                      type: 'save_day_plan_to_calendar',
                      title: 'Alle Blöcke in Kalender eintragen',
                      payload: { blocks: newBlocks },
                    },
                  ]
                : undefined,
          },
        ]);

        voiceApiRef.current.speakText(data.speechText || data.summary);
      } catch (err: any) {
        console.error('Day planning error:', err);
        const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError' || String(err?.message || '').includes('timed out');
        const msg = isTimeout
          ? 'Die Tagesplanung hat zu lange gedauert. Bitte erneut versuchen.'
          : err?.message || 'Der Tagesplan konnte nicht erstellt werden.';
        appendMessagesToChat(targetChatId, [
          {
            id: createUniqueMessageId('jarvis-plan-err'),
            sender: 'jarvis',
            text: msg,
            timestamp: new Date().toISOString(),
          },
        ]);
        voiceApiRef.current.speakText(msg);
      } finally {
        setIsPlanningDay(false);
        voiceApiRef.current.setIsThinking(false);
      }
    },
    [appendMessagesToChat, calendarEvents, emails, tasks, user]
  );

  // Main Jarvis Gemini Chat Processing Pipeline (supports both interactive commands and [SYSTEM_EVENT] triggers)
  const processUserQuery = useCallback(
    async (text: string, options?: { isBackgroundSystemEvent?: boolean }) => {
      if (!text || text.trim() === '') return;

      const trimmedText = text.trim();
      const targetChatId = activeChatIdRef.current;
      const isSystemEvent = Boolean(options?.isBackgroundSystemEvent) || /^\[SYSTEM_EVENT/i.test(trimmedText);
      const isSilentBackgroundTrigger = Boolean(options?.isBackgroundSystemEvent);

      if (!isSystemEvent) {
        const cleanLower = text.toLowerCase().trim();
        if (
          /^(?:neuer\s+chat|neuen\s+chat(?:\s+(?:machen|starten|erstellen|öffnen|anlegen))?|(?:mach|starte|erstell(?:e)?|öffne|leg(?:e)?)\s+(?:einen\s+)?neuen\s+chat|new\s+chat)$/i.test(
            cleanLower
          )
        ) {
          handleNewChat();
          voiceApiRef.current.speakText('Neuer Chat gestartet. Der Kreis ist wieder aktiv.');
          return;
        }

        if (
          cleanLower === 'alle chats löschen' ||
          cleanLower === 'alle verläufe löschen' ||
          cleanLower === 'lösche alle chats'
        ) {
          void handleDeleteAllChats();
          voiceApiRef.current.speakText('Alle gespeicherten Chats wurden gelöscht.');
          return;
        }

        if (
          cleanLower === 'chat löschen' ||
          cleanLower === 'diesen chat löschen' ||
          cleanLower === 'aktuellen chat löschen' ||
          cleanLower === 'lösche den chat' ||
          cleanLower === 'lösch den chat' ||
          cleanLower === 'verlauf löschen' ||
          cleanLower === 'chatverlauf löschen'
        ) {
          void handleDeleteChat(targetChatId);
          voiceApiRef.current.speakText('Chat gelöscht. Ein neuer Chat ist bereit.');
          return;
        }

        if (
          cleanLower === 'chat leeren' ||
          cleanLower === 'verlauf leeren' ||
          cleanLower === 'clear chat'
        ) {
          handleClearChat();
          voiceApiRef.current.speakText('Chatverlauf bereinigt.');
          return;
        }

        // Instant zero-latency launcher for the 10 new J.A.R.V.I.S. tools
        if (
          /^(?:(?:öffne|oeffne|zeig(?:e)?|starte)\s+(?:alle\s+)?(?:die\s+)?(?:10\s+)?(?:neuen\s+)?(?:tools|werkzeuge|kommando[-\s]?center)|tools\s+übersicht|alle\s+10\s+tools)[!.]?$/i.test(
            cleanLower
          )
        ) {
          setToolsShowOverview(true);
          setActiveTab('tools');
          playJarvisActionComplete();
          voiceApiRef.current.speakText('Kommando-Center mit allen 10 neuen Fähigkeiten geöffnet.');
          return;
        }
        const matchedToolId = detectJarvisToolIntent(trimmedText);
        if (matchedToolId) {
          const toolMeta = JARVIS_TOOLS_CATALOG.find((t) => t.id === matchedToolId);
          setSelectedToolId(matchedToolId);
          setToolsShowOverview(false);
          setActiveTab('tools');
          playJarvisActionComplete();
          voiceApiRef.current.speakText(
            toolMeta ? `${toolMeta.label} geöffnet.` : 'Tool geöffnet.'
          );
          return;
        }

        // Instant zero-latency Timer command
        const timerMatch = cleanLower.match(
          /(?:stelle|stell|setze|starte|mach)?\s*(?:einen\s+)?(?:timer|wecker|countdown)(?:\s+(?:auf|für))?\s+(\d+(?:[.,]\d+)?)\s*(sekunden|sekunde|sek|minuten|minute|min|stunden|stunde|std)\b(?:\s+(?:für|wegen)\s+(.+))?/i
        );
        if (timerMatch) {
          const val = Number(timerMatch[1].replace(',', '.'));
          const unit = timerMatch[2].toLowerCase();
          const label = timerMatch[3]?.trim();
          const totalSec = unit.startsWith('sek')
            ? Math.round(val)
            : unit.startsWith('std') || unit.startsWith('stun')
              ? Math.round(val * 3600)
              : Math.round(val * 60);
          if (totalSec > 0) {
            startCountdownTimer(totalSec, label, targetChatId);
            addActionLog('task_created', `Timer gestellt (${totalSec} Sekunden)`);
            setActionLogs(loadActionLogs());
            const unitSpeech = unit.startsWith('sek')
              ? val === 1 ? 'eine Sekunde' : `${Math.round(val)} Sekunden`
              : unit.startsWith('std') || unit.startsWith('stun')
                ? val === 1 ? 'eine Stunde' : `${val} Stunden`
                : val === 1 ? 'eine Minute' : `${val} Minuten`;
            const confirmMsg = label
              ? `Timer für ${label} auf ${unitSpeech} gestartet.`
              : `Timer auf ${unitSpeech} gestartet.`;
            appendMessagesToChat(targetChatId, [
              { id: createUniqueMessageId('msg'), sender: 'user', text: trimmedText, timestamp: new Date().toISOString() },
              { id: createUniqueMessageId('jarvis-timer-start'), sender: 'jarvis', text: confirmMsg, timestamp: new Date().toISOString() },
            ]);
            voiceApiRef.current.speakText(confirmMsg);
            return;
          }
        }

        // Instant zero-latency Time / Date query
        if (/^(?:wie\s+spät\s+ist\s+es|wieviel\s+uhr|wie\s+viel\s+uhr|uhrzeit|welcher\s+tag|welches\s+datum)\b/i.test(cleanLower)) {
          const nowDe = new Date();
          const timeText = nowDe.toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' });
          const dateText = nowDe.toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
          const isDateQuery = cleanLower.includes('tag') || cleanLower.includes('datum');
          const msg = isDateQuery ? `Heute ist ${dateText}.` : `Es ist ${timeText} Uhr.`;
          appendMessagesToChat(targetChatId, [
            { id: createUniqueMessageId('msg'), sender: 'user', text: trimmedText, timestamp: new Date().toISOString() },
            { id: createUniqueMessageId('jarvis-time'), sender: 'jarvis', text: msg, timestamp: new Date().toISOString() },
          ]);
          voiceApiRef.current.speakText(msg);
          return;
        }

        // Active kunden-anfrage follow-up handling (Senden? ja / ändern / verwerfen / Rückfrage)
        if (activeKundenAnfrageRef.current) {
          const activeInquiry = activeKundenAnfrageRef.current;
          if (/^(?:verwerfen|entwurf\s+verwerfen|abbrechen|nicht\s+senden|löschen)$/i.test(cleanLower)) {
            activeKundenAnfrageRef.current = null;
            const msg = 'Entwurf verworfen.';
            appendMessagesToChat(targetChatId, [
              { id: createUniqueMessageId('msg'), sender: 'user', text: trimmedText, timestamp: new Date().toISOString() },
              { id: createUniqueMessageId('jarvis-discard'), sender: 'jarvis', text: msg, timestamp: new Date().toISOString() },
            ]);
            voiceApiRef.current.speakText(msg);
            return;
          }

          if (
            /^(?:ja|senden|abschicken|ja\s+bitte|ja\s*,?\s*senden)$/i.test(cleanLower) &&
            activeInquiry.result.draft
          ) {
            const draftSubject = activeInquiry.subject
              ? activeInquiry.subject.startsWith('Re:')
                ? activeInquiry.subject
                : `Re: ${activeInquiry.subject}`
              : 'Antwort auf deine Anfrage';
            setConfirmationReq({
              type: 'send_email',
              title: 'Kundenanfrage-Entwurf absenden',
              description: activeInquiry.senderEmail
                ? `Bitte bestätige den Versand an ${activeInquiry.senderEmail}:`
                : 'Bitte Empfänger prüfen und Versand bestätigen:',
              emailDraft: {
                to: activeInquiry.senderEmail || '',
                subject: draftSubject,
                body: activeInquiry.result.draft,
              },
              onConfirm: async (editedData) => {
                const { sendEmail } = await import('./services/gmail');
                const finalTo = (editedData?.to || activeInquiry.senderEmail || '').trim();
                const finalSubject = editedData?.subject || draftSubject;
                const finalBody = editedData?.body || activeInquiry.result.draft;
                await sendEmail({
                  to: finalTo,
                  cc: editedData?.cc,
                  bcc: editedData?.bcc,
                  from: getFromHeader(),
                  subject: finalSubject,
                  body: finalBody,
                  attachments: editedData?.attachments,
                });
                refreshSentEmailsQuietly();
                activeKundenAnfrageRef.current = null;
                addActionLog('email_sent', `Kundenanfrage beantwortet an ${finalTo}: "${finalSubject}"`);
                setActionLogs(loadActionLogs());
                playJarvisActionComplete();
                voiceApiRef.current.speakText(`Antwort an ${finalTo} versendet.`);
              },
            });
            const msg = 'Ich habe den Entwurf zur finalen Bestätigung geöffnet. Bitte dort prüfen und absenden.';
            appendMessagesToChat(targetChatId, [
              { id: createUniqueMessageId('msg'), sender: 'user', text: trimmedText, timestamp: new Date().toISOString() },
              { id: createUniqueMessageId('jarvis-confirm'), sender: 'jarvis', text: msg, timestamp: new Date().toISOString() },
            ]);
            voiceApiRef.current.speakText(msg);
            return;
          }

          if (/^(?:ändern|anpassen|ändere|bitte\s+ändern)\b/i.test(cleanLower)) {
            await executeKundenAnfrageInChat({
              inquiryText: activeInquiry.inquiryText,
              senderName: activeInquiry.senderName,
              senderEmail: activeInquiry.senderEmail,
              subject: activeInquiry.subject,
              previousDraft: activeInquiry.result.draft,
              changeInstruction: trimmedText,
              targetChatId,
              userDisplayText: trimmedText,
            });
            return;
          }

          if (
            activeInquiry.result.status === 'unklar' &&
            trimmedText.length >= 2 &&
            !/(?:e-?mails?|posteingang|kalender|musik|timer)/i.test(cleanLower)
          ) {
            await executeKundenAnfrageInChat({
              inquiryText: activeInquiry.inquiryText,
              senderName: activeInquiry.senderName,
              senderEmail: activeInquiry.senderEmail,
              subject: activeInquiry.subject,
              clarificationAnswer: trimmedText,
              targetChatId,
              userDisplayText: trimmedText,
            });
            return;
          }
        }

        // Direct kunden-anfrage skill intent (NEVER auto-send!)
        const isKundenAnfrageIntent =
          /\bkunden-?anfrage\b/i.test(trimmedText) ||
          (/(?:preis|kosten|angebot|verfügbarkeit|zusammenarbeit)/i.test(trimmedText) &&
            /(?:anfrage|kunde|interessent|antwort|entwurf|beantwort|verfass|formulier)/i.test(trimmedText));

        if (isKundenAnfrageIntent) {
          const emailMatch = trimmedText.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/i);
          await executeKundenAnfrageInChat({
            inquiryText: trimmedText,
            senderEmail: emailMatch ? emailMatch[1] : '',
            targetChatId,
            userDisplayText: trimmedText,
          });
          return;
        }

        // Instant zero-latency local Workspace status lookups (unread emails, next calendar events, active tasks)
        const isWorkspaceMutation = /\b(?:sende|schick|schicke|schreib|verfasse|erstelle|erstell|plan|trag|lösche)\b/i.test(cleanLower);
        // Instant live Gmail lookup & AI email analysis (never rely on stale/empty state)
        const isEmailReadOrAnalyze =
          !isWorkspaceMutation &&
          /(?:e-?mails?|mails?|posteingang|inbox)\b/i.test(cleanLower) &&
          /(?:analysier|auswert|zusammenfass|prüf|check|wie\s*viele|welche|neue|ungelesen|wichtig|dringend|priorit|überblick|übersicht|triage|sortier|zeige|lies|lese|gibt\s+es|hab\s+ich|habe\s+ich)/i.test(
            cleanLower
          );

        if (isEmailReadOrAnalyze) {
          const wantsDeepAnalysis =
            /(?:analysier|auswert|zusammenfass|wichtig|dringend|priorit|triage|sortier|überblick|übersicht|prüf|check)/i.test(
              cleanLower
            );
          const token = await getAccessToken().catch(() => null);
          if (!token) {
            const msg =
              'Ich habe aktuell keinen aktiven Zugriff auf dein Gmail-Postfach, weil die Google-Verbindung getrennt oder abgelaufen ist. Verbinde bitte kurz dein Google-Konto, dann analysiere ich sofort alle deine E-Mails.';
            appendMessagesToChat(targetChatId, [
              { id: createUniqueMessageId('msg'), sender: 'user', text: trimmedText, timestamp: new Date().toISOString() },
              {
                id: createUniqueMessageId('jarvis-mail-auth'),
                sender: 'jarvis',
                text: msg,
                timestamp: new Date().toISOString(),
                actions: [{ type: 'connect_google', title: 'Google-Konto verbinden' }],
              },
            ]);
            voiceApiRef.current.speakText(msg);
            return;
          }

          voiceApiRef.current.setIsThinking(true);
          try {
            const freshEmails = await listEmails(15);
            setEmails(freshEmails);

            if (freshEmails.length === 0) {
              voiceApiRef.current.setIsThinking(false);
              const msg =
                'Ich habe dein verbundenes Gmail-Postfach live geprüft — es befinden sich aktuell keine E-Mails darin.';
              appendMessagesToChat(targetChatId, [
                { id: createUniqueMessageId('msg'), sender: 'user', text: trimmedText, timestamp: new Date().toISOString() },
                { id: createUniqueMessageId('jarvis-mail-empty'), sender: 'jarvis', text: msg, timestamp: new Date().toISOString() },
              ]);
              voiceApiRef.current.speakText(msg);
              return;
            }

            const unreadList = freshEmails.filter((e) => e.isUnread);

            if (wantsDeepAnalysis) {
              let triagedItems: any[] = [];
              try {
                const triageRes = await fetch('/api/gemini/triage-emails', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    emails: freshEmails.slice(0, 12).map((e) => ({
                      id: e.id,
                      from: e.senderName || e.from,
                      subject: e.subject,
                      snippet: e.snippet || e.bodyText.slice(0, 280),
                    })),
                    userPreferences: memoriesRef.current.slice(0, 10).map((m) => m.text),
                    userMd: userMdRef.current,
                    calendarConnected: hasWorkspaceTokenRef.current,
                    calendarEvents: calendarEventsRef.current.slice(0, 20).map((ev) => ({
                      summary: ev.summary,
                      start: ev.start,
                      end: ev.end,
                    })),
                  }),
                  signal: AbortSignal.timeout(14000),
                });
                if (triageRes.ok) {
                  const triageData = await triageRes.json();
                  triagedItems = Array.isArray(triageData?.triaged) ? triageData.triaged : [];
                }
              } catch (triageErr) {
                console.warn('Fast voice email triage fallback:', triageErr);
              }

              const triagedMap = new Map(triagedItems.map((t: any) => [t.id, t]));
              const enrichedEmails = freshEmails.map((e) => {
                const info: any = triagedMap.get(e.id);
                return info
                  ? {
                      ...e,
                      category: info.category,
                      urgencyScore: info.urgencyScore,
                      isEmergency: info.isEmergency,
                      discordAlertSent: info.discordAlertSent,
                      summary: info.summary,
                      suggestedReply: info.suggestedReply,
                      actionItem: info.actionItem,
                      meetingDetected: info.meetingDetected,
                      isCustomerInquiry: info.isCustomerInquiry,
                      inquiryStatus: info.inquiryStatus,
                      matchedOffer: info.matchedOffer,
                      clarificationQuestion: info.clarificationQuestion,
                      proposedSlot: info.proposedSlot,
                    }
                  : e;
              });
              setEmails(enrichedEmails);
              addActionLog('email_triaged', `${freshEmails.length} E-Mails analysiert (${unreadList.length} ungelesen)`);
              setActionLogs(loadActionLogs());
              playJarvisActionComplete();

              const important = enrichedEmails
                .filter((e) => e.isEmergency || (e.urgencyScore && e.urgencyScore >= 6) || e.category === 'urgent' || e.category === 'action_needed')
                .sort((a, b) => (b.urgencyScore || 0) - (a.urgencyScore || 0));
              const highlights = (important.length > 0 ? important : enrichedEmails).slice(0, 4);

              const bulletLines = highlights
                .map((e) => `• ${e.senderName || e.from}: "${e.subject}"${e.summary ? ` — ${e.summary}` : ''}`)
                .join('\n');

              const replyText = `${freshEmails.length} E-Mails analysiert (${unreadList.length} ungelesen${important.length ? `, ${important.length} wichtig` : ''}):\n\n${bulletLines}`;
              const topForSpeech = highlights
                .slice(0, 2)
                .map((e) => `${e.senderName || 'Unbekannt'} zum Thema ${e.subject}`)
                .join(' sowie ');
              const speechText =
                important.length > 0
                  ? `Ich habe ${freshEmails.length} E-Mails geprüft, davon ${unreadList.length} ungelesen und ${important.length} wichtig. Besonders relevant: ${topForSpeech}.`
                  : `Ich habe ${freshEmails.length} E-Mails geprüft, davon ${unreadList.length} ungelesen. Aktuell ganz oben: ${topForSpeech}.`;

              voiceApiRef.current.setIsThinking(false);
              appendMessagesToChat(targetChatId, [
                { id: createUniqueMessageId('msg'), sender: 'user', text: trimmedText, timestamp: new Date().toISOString() },
                {
                  id: createUniqueMessageId('jarvis-mail-analysis'),
                  sender: 'jarvis',
                  text: replyText,
                  timestamp: new Date().toISOString(),
                },
              ]);
              voiceApiRef.current.speakText(speechText);
              return;
            }

            voiceApiRef.current.setIsThinking(false);
            const msg =
              unreadList.length > 0
                ? `Du hast ${unreadList.length} ungelesene von ${freshEmails.length} geladenen E-Mails. Die neueste ist von ${unreadList[0].senderName || 'unbekannt'} zum Thema "${unreadList[0].subject}".`
                : `Es sind ${freshEmails.length} E-Mails geladen, alle gelesen. Zuletzt eingegangen: "${freshEmails[0].subject}" von ${freshEmails[0].senderName}.`;
            appendMessagesToChat(targetChatId, [
              { id: createUniqueMessageId('msg'), sender: 'user', text: trimmedText, timestamp: new Date().toISOString() },
              {
                id: createUniqueMessageId('jarvis-mail-status'),
                sender: 'jarvis',
                text: msg,
                timestamp: new Date().toISOString(),
              },
            ]);
            voiceApiRef.current.speakText(msg);
            return;
          } catch (mailErr: any) {
            voiceApiRef.current.setIsThinking(false);
            const isAuthExpired =
              mailErr?.message?.includes('abgelaufen') ||
              mailErr?.message?.includes('authentifiziert') ||
              mailErr?.message?.includes('401');
            const errMsg = isAuthExpired
              ? 'Deine Google-Sitzung ist abgelaufen. Bitte verbinde dein Google-Konto kurz neu, damit ich deine E-Mails wieder abrufen kann.'
              : mailErr?.message || 'Die E-Mails konnten gerade nicht aus Gmail abgerufen werden.';
            appendMessagesToChat(targetChatId, [
              { id: createUniqueMessageId('msg'), sender: 'user', text: trimmedText, timestamp: new Date().toISOString() },
              {
                id: createUniqueMessageId('jarvis-mail-err'),
                sender: 'jarvis',
                text: errMsg,
                timestamp: new Date().toISOString(),
                actions: isAuthExpired ? [{ type: 'connect_google', title: 'Google-Konto verbinden' }] : undefined,
              },
            ]);
            voiceApiRef.current.speakText(errMsg);
            return;
          }
        }

          if (
            !isWorkspaceMutation &&
            /(?:was\s+(?:steht|habe\s+ich|hab\s+ich|ist)\s+(?:heute\s+|morgen\s+|übermorgen\s+|diese\s+woche\s+|am\s+\w+\s+)?im\s+kalender|welche\s+(?:termine|sachen)|nächster\s+termin|meine\s+termine|kalender\s*(?:abrufen|prüfen|checken|zeigen|auslesen|lesen)|rufe?\s+(?:meinen\s+)?kalender\s+ab|kalenderstatus|termine\s+(?:heute|morgen|übermorgen|abrufen|anzeigen)|schau\s+in\s+(?:meinen\s+)?kalender)\b/i.test(cleanLower)
          ) {
            const token = await getAccessToken().catch(() => null);
            let eventsToUse = calendarEvents;
            if (token) {
              eventsToUse = await listCalendarEvents(14).catch(() => calendarEvents);
              setCalendarEvents(eventsToUse);
            }
            const getBerlinDayKey = (d: Date) =>
              new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Europe/Berlin',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
              }).format(d);
            const wantsTomorrow = /\bmorgen\b/i.test(cleanLower);
            const wantsDayAfter = /\bübermorgen\b/i.test(cleanLower);
            const wantsToday = /\bheute\b/i.test(cleanLower);
            let filtered = eventsToUse;
            let dayLabel = 'in den nächsten Tagen';
            if (wantsTomorrow || wantsDayAfter || wantsToday) {
              const offsetDays = wantsDayAfter ? 2 : wantsTomorrow ? 1 : 0;
              const targetDayKey = getBerlinDayKey(new Date(Date.now() + offsetDays * 86400000));
              dayLabel = wantsDayAfter ? 'übermorgen' : wantsTomorrow ? 'morgen' : 'heute';
              filtered = eventsToUse.filter((ev) => {
                const raw = ev.start?.dateTime || ev.start?.date || '';
                if (!raw) return false;
                if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw === targetDayKey;
                const parsed = new Date(raw);
                return !Number.isNaN(parsed.getTime()) && getBerlinDayKey(parsed) === targetDayKey;
              });
            }
            const formatEventTime = (ev: CalendarEvent) => {
              const raw = ev.start?.dateTime || ev.start?.date || '';
              if (!raw) return 'Demnächst';
              if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
                return `${new Date(`${raw}T12:00:00Z`).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' })} (ganztägig)`;
              }
              return new Date(raw).toLocaleString('de-DE', {
                timeZone: 'Europe/Berlin',
                weekday: 'short',
                day: '2-digit',
                month: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
              });
            };
            const listPreview = filtered
              .slice(0, 6)
              .map((ev) => `• ${ev.summary || 'Termin'} (${formatEventTime(ev)})`)
              .join('\n');
            const msg = !token
              ? 'Bitte verbinde dein Google-Konto, damit ich deinen Google Kalender live abrufen kann.'
              : filtered.length > 0
                ? `${wantsTomorrow || wantsDayAfter || wantsToday ? `Für ${dayLabel}` : 'In deinem Google Kalender'} stehen ${filtered.length} ${filtered.length === 1 ? 'Termin' : 'Termine'}:\n\n${listPreview}`
                : `${wantsTomorrow || wantsDayAfter || wantsToday ? `Für ${dayLabel}` : 'Aktuell'} stehen keine Termine in deinem Google Kalender.`;
            const speechMsg = !token
              ? 'Bitte verbinde kurz dein Google-Konto, dann rufe ich deinen Kalender ab.'
              : filtered.length > 0
                ? `${wantsTomorrow || wantsDayAfter || wantsToday ? `Für ${dayLabel}` : 'Im Kalender'} stehen ${filtered.length} ${filtered.length === 1 ? 'Termin' : 'Termine'}: ${filtered
                    .slice(0, 3)
                    .map((ev) => `${ev.summary} am ${formatEventTime(ev)}`)
                    .join(', ')}.`
                : `${wantsTomorrow || wantsDayAfter || wantsToday ? `Für ${dayLabel}` : 'Aktuell'} stehen keine Termine in deinem Google Kalender.`;
            appendMessagesToChat(targetChatId, [
              { id: createUniqueMessageId('msg'), sender: 'user', text: trimmedText, timestamp: new Date().toISOString() },
              {
                id: createUniqueMessageId('jarvis-cal-status'),
                sender: 'jarvis',
                text: msg,
                timestamp: new Date().toISOString(),
                actions: !token
                  ? [{ type: 'connect_google', title: 'Mit Google Kalender verbinden' }]
                  : undefined,
              },
            ]);
            voiceApiRef.current.speakText(speechMsg);
            return;
          }

          if (
            !isWorkspaceMutation &&
            /(?:welche\s+aufgaben|was\s+muss\s+ich.*erledigen|meine\s+aufgaben|offene\s+aufgaben)\b/i.test(cleanLower)
          ) {
            const token = await getAccessToken().catch(() => null);
            let tasksToUse = tasks;
            if (token && tasksToUse.length === 0) {
              tasksToUse = await listGoogleTasks().catch(() => []);
              if (tasksToUse.length > 0) {
                setTasks(tasksToUse);
              }
            }
            const openTasks = tasksToUse.filter((t) => t.status === 'needsAction');
            const msg = !token
              ? 'Bitte verbinde im Menü oben links kurz dein Google-Konto, damit ich deine Aufgaben abrufen kann.'
              : openTasks.length > 0
                ? `Du hast ${openTasks.length} offene ${openTasks.length === 1 ? 'Aufgabe' : 'Aufgaben'}: ${openTasks.slice(0, 3).map((t) => t.title).join(', ')}.`
                : 'Alle Aufgaben sind aktuell erledigt.';
            appendMessagesToChat(targetChatId, [
              { id: createUniqueMessageId('msg'), sender: 'user', text: trimmedText, timestamp: new Date().toISOString() },
              {
                id: createUniqueMessageId('jarvis-task-status'),
                sender: 'jarvis',
                text: msg,
                timestamp: new Date().toISOString(),
                actions: !token
                  ? [{ type: 'connect_google', title: 'Google-Konto verbinden' }]
                  : undefined,
              },
            ]);
            voiceApiRef.current.speakText(msg);
            return;
          }

        // Direct fast-path for Website creation & iterative updates (must NOT hijack opening/visiting external websites)
        const hasWebsiteOpenIntent =
          /\b(?:öffne|geh(?:e)?\s+auf|besuche|ruf(?:e)?\s+auf|direkt\s+öffnen|websiten?\s+(?:direkt\s+)?öffnen)\b/i.test(
            cleanLower
          ) &&
          !/\b(?:erstelle?|erzeuge?|bau(?:e|en)?|programmier(?:e|en)?|designe?|entwirf|entwerfe|generier(?:e|en)?|gestalt(?:e|en)?|kreier(?:e|en)?)\b/i.test(
            cleanLower
          );
        const hasExternalDomainToken = /\b[a-z0-9.-]+\.(?:de|com|org|net|io|tv|app|ch|at|ai|gg|eu)\b/i.test(
          cleanLower
        );
        const hasWebsiteNoun =
          /\b(?:webseiten?|websites?|web\s*-?\s*seiten?|web\s*-?\s*sites?|webseit\w*|internet\s*-?\s*seiten?|internetauftritt\w*|internetpräsenz|homepages?|home\s+pages?|landing\s*-?\s*pages?|landeseiten?|web\s*-?\s*apps?|webapps?|portfolios?|online\s*-?\s*shops?|onlineshops?|shops?|dashboards?|saas|spiel|minigame|rechner|blog|konfigurator)\b/i.test(
            cleanLower
          ) ||
          /\b(?:eine|einer|meine|neue|coole|schöne|eigene|interaktive|kleine|große|grosse)\s+seite\b/i.test(cleanLower);
        const hasWebsiteSizeOrScale =
          /\b\d+(?:[.,]\d+)?\s*(?:kb|kilobyte|mb|megabyte|gb|gigabyte)\b/i.test(cleanLower) ||
          /\b(?:größer|grösser|umfangreicher|ausführlicher|detaillierter|mehr\s+inhalt|mehr\s+sektionen|skaliere|erweitere|vergrößere|vergrössere|futuristischer|schlichter)\b/i.test(
            cleanLower
          );
        const hasCreateVerb =
          /\b(?:erstelle|erstell|erstellen|erzeuge|erzeug|bau|baue|bauen|mach|mache|machen|generiere|generier|generieren|programmiere|programmier|programmieren|designe|entwirf|entwerfe|schreib|schreibe|entwickle|entwickel|entwickeln|kreiere|kreier|gestalte|gestalten|brauche|braucht|brauchen|möchte|will|hätte)\b/i.test(
            cleanLower
          );
        const isDirectWebsiteUpdate =
          !hasWebsiteOpenIntent &&
          !hasExternalDomainToken &&
          Boolean(activeWebsiteRef.current) &&
          (hasWebsiteSizeOrScale ||
            (/(?:ändere|änder|ergänze|füge.*hinzu|verbessere|überarbeite|optimier|behebe|mach|soll|braucht|brauchen|tausch|aktualisier|anpassen|passe.*an|erweiter|vergrößer|vergrösser)/i.test(
              cleanLower
            ) &&
              /(?:webseiten?|websites?|web\s*-?\s*seiten?|homepage|landingpage|seite|sie|es|design|layout|header|footer|button|farbe|farben|schrift|formular|warenkorb|menü|hintergrund|text|titel|größe|grösse|speicher|mb|kb|schlicht|futuristisch)/i.test(
                cleanLower
              )));
        const isDirectWebsiteCreate =
          !isDirectWebsiteUpdate &&
          !hasWebsiteOpenIntent &&
          !hasExternalDomainToken &&
          ((hasWebsiteNoun && (hasCreateVerb || hasWebsiteSizeOrScale)) ||
            /^(?:eine?\s+)?(?:websites?|webseiten?|web\s*-?\s*seiten?|web\s*-?\s*sites?|homepage|landing\s*-?\s*page)\b/i.test(
              cleanLower
            ));

        if (isDirectWebsiteCreate || isDirectWebsiteUpdate) {
          void generateOrUpdateWebsite(trimmedText, isDirectWebsiteUpdate, true, targetChatId);
          return;
        }

        // Direct fast-path for Day Planning ("Plane meinen Tag", "er soll meinen Tag planen", "Tagesplan")
        if (
          /\b(?:tag\s+plan\w*|meinen\s+tag|tagesplan|tagesablauf|heute\s+plan\w*|morgen\s+plan\w*|tag\s+strukturier\w*|tag\s+organisier\w*|plan\w*\s+meinen\s+tag)\b/i.test(
            cleanLower
          )
        ) {
          void planUserDay(trimmedText, targetChatId, true);
          return;
        }
      }

      const lowerClean = trimmedText.toLowerCase().replace(/\s+/g, ' ');

      if (!isSystemEvent) {
        // Direct Camera context helper shortcuts
        const isGenericCameraEnable =
          /^(?:kamera\s+(?:an|ein|aktivieren|einschalten|starten)|mach\s+die\s+kamera\s+an|schalte?\s+die\s+kamera\s+(?:an|ein)|greif\s+auf\s+die\s+kamera\s+zu|zugriff\s+auf\s+(?:die\s+)?kamera)/i.test(
            lowerClean
          );
        const isGenericCameraDisable =
          /^(?:kamera\s+(?:aus|deaktivieren|ausschalten|stoppen)|mach\s+die\s+kamera\s+aus|schalte?\s+die\s+kamera\s+aus)/i.test(
            lowerClean
          );

        if (isGenericCameraEnable) {
          setIsCameraAutoInit(false);
          setIsCameraEnabled(true);
          playJarvisActionComplete();
          const msg =
            'Kamera ist aktiv. Sie hilft mir im Notfall stumm dabei, unklare oder visuelle Fragen besser zu verstehen.';
          appendMessagesToChat(targetChatId, [
            { id: createUniqueMessageId('msg'), sender: 'user', text: trimmedText, timestamp: new Date().toISOString() },
            { id: createUniqueMessageId('jarvis-cam-on'), sender: 'jarvis', text: msg, timestamp: new Date().toISOString() },
          ]);
          voiceApiRef.current.speakText(msg);
          return;
        }

        if (isGenericCameraDisable) {
          setIsCameraAutoInit(false);
          setIsCameraEnabled(false);
          playJarvisActionComplete();
          const msg = 'Kamera ist ausgeschaltet.';
          appendMessagesToChat(targetChatId, [
            { id: createUniqueMessageId('msg'), sender: 'user', text: trimmedText, timestamp: new Date().toISOString() },
            { id: createUniqueMessageId('jarvis-cam-off'), sender: 'jarvis', text: msg, timestamp: new Date().toISOString() },
          ]);
          voiceApiRef.current.speakText(msg);
          return;
        }

        // Direct shortcuts for Android USB Link
        if (
          lowerClean.includes('handy') ||
          lowerClean.includes('smartphone') ||
          lowerClean.includes('android') ||
          lowerClean.includes('usb')
        ) {
          try {
            if (lowerClean.includes('sperr') || lowerClean.includes('lock')) {
              const { androidUsb } = await import('./services/androidUsb');
              if (!androidUsb.getDeviceState()) androidUsb.connectVirtualDevice();
              await androidUsb.sendKeyevent(26, 'Power / Sperren');
              voiceApiRef.current.speakText('Smartphone wurde gesperrt.');
              return;
            } else if (lowerClean.includes('kamera')) {
              const { androidUsb } = await import('./services/androidUsb');
              if (!androidUsb.getDeviceState()) androidUsb.connectVirtualDevice();
              await androidUsb.launchApp('Kamera', 'com.android.camera');
              voiceApiRef.current.speakText('Kamera auf dem Smartphone geöffnet.');
              return;
            } else if (lowerClean.includes('screenshot')) {
              const { androidUsb } = await import('./services/androidUsb');
              if (!androidUsb.getDeviceState()) androidUsb.connectVirtualDevice();
              await androidUsb.takeScreenshot();
              voiceApiRef.current.speakText('Screenshot vom Smartphone übertragen.');
              return;
            } else if (
              lowerClean === 'handy' ||
              lowerClean === 'android' ||
              lowerClean === 'öffne android' ||
              lowerClean.includes('android link') ||
              lowerClean.includes('handy verbinden')
            ) {
              const { androidUsb } = await import('./services/androidUsb');
              const dev = androidUsb.getDeviceState() || androidUsb.connectVirtualDevice();
              voiceApiRef.current.speakText(
                `Android-Gerät verbunden (${dev.productName}, Akku ${dev.batteryLevel}%).`
              );
              return;
            }
          } catch (usbErr) {
            console.warn('Android USB shortcut warning:', usbErr);
          }
        }

        if (lowerClean === 'öffne e-mails' || lowerClean === 'öffne emails' || lowerClean === 'e-mail hub' || lowerClean === 'zeige e-mails') {
          handleTriggerAction({ type: 'check_emails' });
          return;
        }
        if (lowerClean === 'öffne kalender' || lowerClean === 'zeige kalender' || lowerClean === 'kalender öffnen') {
          handleTriggerAction({ type: 'check_calendar' });
          return;
        }
        if (lowerClean === 'öffne aufgaben' || lowerClean === 'zeige aufgaben' || lowerClean === 'aufgaben öffnen') {
          const openTasks = tasks.filter((t) => t.status === 'needsAction');
          const msg =
            openTasks.length > 0
              ? `Du hast ${openTasks.length} offene Aufgaben: ${openTasks.slice(0, 3).map((t) => t.title).join(', ')}.`
              : 'Aktuell sind keine offenen Aufgaben hinterlegt.';
          voiceApiRef.current.speakText(msg);
          return;
        }
        if (
          lowerClean === 'öffne gedächtnis' ||
          lowerClean === 'zeige gedächtnis' ||
          lowerClean === 'vorlieben öffnen' ||
          lowerClean === 'persönlichkeit öffnen' ||
          lowerClean === 'tonfall öffnen'
        ) {
          setActiveTab('learning');
          voiceApiRef.current.speakText('Persönlichkeit und Gedächtnis geöffnet.');
          return;
        }
        if (lowerClean === 'öffne musik' || lowerClean === 'öffne youtube music') {
          if (currentTrack) {
            voiceApiRef.current.speakText(`Es läuft aktuell ${currentTrack.title} von ${currentTrack.artist}.`);
          } else {
            handlePlayMusicTrack(SNOWMAN_DEFAULT_TRACK, 38);
            voiceApiRef.current.speakText('Ich starte deine Musikwiedergabe direkt im Hintergrund.');
          }
          return;
        }
        if (
          lowerClean === 'öffne google chat' ||
          lowerClean === 'öffne chat' ||
          lowerClean === 'google chat' ||
          lowerClean === 'zeige google chat' ||
          lowerClean === 'zeige chat' ||
          lowerClean === 'chat bereiche'
        ) {
          handleTriggerAction({ type: 'check_chat' });
          return;
        }
        if (
          lowerClean === 'öffne briefing' ||
          lowerClean === 'briefing öffnen' ||
          lowerClean === 'tagesbriefing' ||
          lowerClean === 'öffne recherche' ||
          lowerClean === 'recherche öffnen'
        ) {
          void planUserDay('Erstelle ein kurzes Tagesbriefing aus meinen Terminen, Aufgaben und E-Mails.', targetChatId, true);
          return;
        }
        if (lowerClean === 'öffne website studio' || lowerClean === 'website studio') {
          const latest = websiteVersions[websiteVersions.length - 1] || activeWebsiteRef.current;
          if (latest) {
            setStudioWebsite(latest);
            voiceApiRef.current.speakText('Website Studio geöffnet.');
          } else {
            voiceApiRef.current.speakText('Es wurde noch keine Website erstellt.');
          }
          return;
        }
        if (lowerClean === 'zurück zur zentrale' || lowerClean === 'öffne zentrale') {
          setActiveTab('core');
          voiceApiRef.current.speakText('Zurück in der Zentrale.');
          return;
        }
        if (
          /\b(?:gib|bring|hol|mach|zeig|stell(?:e)?|stehl(?:e)?)\b.*\b(?:alle\s+(?:sachen|dinge|waffen|hologramme)|alles)\b.*\b(?:wieder\s*her(?:stellen)?|wieder|zurück)\b|\b(?:alle\s+(?:sachen|dinge|waffen|hologramme)|alles)\s+(?:wieder\s*her(?:stellen)?|wieder|zurück)\b|\b(?:alle\s+sachen\s+)?wiederherstellen\b/i.test(
            lowerClean
          )
        ) {
          restoreAllHologramItems();
          voiceApiRef.current.speakText('Alle Sachen sind wiederhergestellt.');
          return;
        }
        if (
          /\b(?:lösch(?:e)?|entfern(?:e)?|mach.*weg|nimm.*weg)\b.*\b(?:pistole?|sniper|scharfschütze|bombe|sturmgewehr|gewehr|granate|arc\s*-?\s*reactor|reaktor|repulsor|hand|flugstiefel|schuhe|mark\s*85|anzug|waffe)\b|\b(?:pistole?|sniper|scharfschütze|bombe|sturmgewehr|gewehr|granate|arc\s*-?\s*reactor|reaktor)\s+(?:weg|löschen|entfernen)\b/i.test(
            lowerClean
          ) &&
          !/\balle\s+(?:hand\s*-?\s*)?waffen\b/i.test(lowerClean)
        ) {
          const removed = removeHologramItemByMode(lowerClean);
          if (removed) {
            voiceApiRef.current.speakText(`${HOLOGRAM_LABELS[removed]} wurde entfernt.`);
          } else {
            voiceApiRef.current.speakText('Dieses Hologramm ist aktuell nicht aktiv.');
          }
          return;
        }
        if (
          /\b(?:vollbild|fullscreen)\b.*\b(?:an|ein|aktivieren|starten|modus)?\b|\bvollbild\s+(?:beenden|aus)\b/i.test(
            lowerClean
          )
        ) {
          const wantExit = /\b(?:beenden|aus|verlassen)\b/i.test(lowerClean);
          const ccRes = await runComputerControlAction({
            action: 'fullscreen',
            state: wantExit ? 'exit' : 'enter',
          });
          voiceApiRef.current.speakText(ccRes.message);
          return;
        }
        if (
          /\b(?:mach|erstell|speicher|nimm)\b.*\b(?:screenshot|bildschirmfoto)\b/i.test(lowerClean) &&
          !/\b(?:handy|smartphone|android)\b/i.test(lowerClean)
        ) {
          const ccRes = await runComputerControlAction({ action: 'screenshot' });
          voiceApiRef.current.speakText(ccRes.message);
          return;
        }
        if (
          /\b(?:immer\s+alles\s+sehen|alles\s+sehen|volle\s+sicht|kamera\s+und\s+bildschirm)\b/i.test(
            lowerClean
          )
        ) {
          setIsCameraAutoInit(false);
          setIsCameraEnabled(true);
          liveVoiceCameraSyncRef.current(true);
          if (!isScreenSharedRef.current) {
            void startScreenShare();
          }
          playJarvisActionComplete();
          voiceApiRef.current.speakText(
            'Voll-Sicht aktiviert. Kamera ist an und ich übernehme deinen Bildschirm.'
          );
          return;
        }
        if (
          /\b(?:pc[-\s]?(?:brücke|bridge)|mach(?:e)?\s+(?:die\s+)?pc[-\s]?(?:brücke|bridge)\s+(?:rein|an|auf|wieder\s+rein)|computer\s+verbinden|pc\s+steuerung\s+einrichten)\b/i.test(
            lowerClean
          ) &&
          !/\b(?:schreib|tipp|öffne\s+polizei|suche|klick)\b/i.test(lowerClean)
        ) {
          setIsPcBridgeOpen(true);
          voiceApiRef.current.speakText('Ich öffne die PC-Brücke zur vollständigen Steuerung deines Computers.');
          return;
        }
        if (
          /\b(?:ganzen?\s+(?:computer|pc)|kompletten?\s+(?:computer|pc)|meinen?\s+(?:computer|pc)\s+steuern|(?:mauspad|mousepad|touchpad|trackpad)(?:\s*-?\s*zeiger)?\s+steuern)\b/i.test(
            lowerClean
          ) &&
          !/\b(?:links|rechts|oben|hoch|unten|runter|mitte|zentrum|klick|öffne|starte|geh\s+auf|programm|website|schreib)\b/i.test(
            lowerClean
          )
        ) {
          const st = await checkLocalBridgeStatus(550);
          setIsPcBridgeConnected(st.connected);
          await runComputerControlAction({
            action: 'mouse_move',
            xPercent: 54,
            yPercent: 48,
            smooth: true,
          });
          if (st.connected) {
            voiceApiRef.current.speakText(
              'Vollständige PC- und Mauspad-Steuerung ist verbunden. Sag mir einfach, wohin der Zeiger soll, welche Website ich öffnen soll oder auf welches Programm ich gehen soll.'
            );
          } else {
            setComputerControlNotice({
              message:
                'Für deinen echten Mauspad-Zeiger über den ganzen Bildschirm und jedes Desktop-Programm starte kurz die 1-Klick PC-Steuerung.',
              needsBridgeSetup: true,
            });
            voiceApiRef.current.speakText(
              'Zeiger, Websites und Schreiben steuere ich sofort hier. Für dein echtes Mauspad über den ganzen Computer und beliebige Programme klicke oben auf „PC-Steuerung“.'
            );
          }
          return;
        }
        if (
          /\b(?:doppelklick|rechtsklick|linksklick|mausklick|klick(?:e|en)?\s+(?:links|rechts|mit\s+der\s+maus|auf\s+.+)|(?:drück|klick)\s+(?:auf\s+)?die\s+maus)\b/i.test(
            lowerClean
          )
        ) {
          const isRight = /\brechts/i.test(lowerClean);
          const isDouble = /\bdoppel/i.test(lowerClean);
          const clickTargetMatch = trimmedText.match(/\bklick(?:e|en)?\s+auf\s+["„]?([^"“]+?)["“]?\s*$/i);
          const targetLabel =
            clickTargetMatch?.[1] && !/^(?:die\s+maus|links|rechts)$/i.test(clickTargetMatch[1].trim())
              ? clickTargetMatch[1].trim()
              : undefined;
          const ccRes = await runComputerControlAction({
            action: 'mouse_click',
            button: isRight ? 'right' : 'left',
            doubleClick: isDouble,
            ...(targetLabel ? { target: targetLabel } : {}),
          });
          voiceApiRef.current.speakText(ccRes.message);
          return;
        }
        if (
          /\b(?:maus|mauspad|mousepad|touchpad|trackpad|maus-?pad|mause?\s*-?\s*zeiger|mauszeiger|cursor|zeiger)\b/i.test(
            lowerClean
          ) &&
          /\b(?:links|rechts|oben|hoch|unten|runter|mitte|zentrum|taskleiste|ecke|beweg|führ|zieh|schieb|geh|fahr|steuer|position|weiter|x|y|\d+)\b/i.test(
            lowerClean
          )
        ) {
          const coordMatch = lowerClean.match(/(\d{2,4})\s*[,;/x\s]+\s*(\d{2,4})/);
          const isCenter = /\b(?:mitte|zentrum)\b/i.test(lowerClean);
          const isTaskbar = /\btaskleiste\b/i.test(lowerClean);
          const hasOben = /\b(?:oben|hoch)\b/i.test(lowerClean);
          const hasUnten = /\b(?:unten|runter)\b/i.test(lowerClean);
          const hasLinks = /\blinks\b/i.test(lowerClean);
          const hasRechts = /\brechts\b/i.test(lowerClean);
          const dist = /\b(?:weit|viel|ganz|stark)\b/i.test(lowerClean)
            ? 420
            : /\b(?:bisschen|etwas|leicht|kurz|klein)\b/i.test(lowerClean)
              ? 110
              : 220;

          let mousePayload: ComputerControlPayload = { action: 'mouse_move', smooth: true, distance: dist };
          if (coordMatch) {
            mousePayload = {
              action: 'mouse_move',
              x: Number(coordMatch[1]),
              y: Number(coordMatch[2]),
              smooth: true,
            };
          } else if (isTaskbar) {
            mousePayload = { action: 'mouse_move', xPercent: 50, yPercent: 97, target: 'taskleiste', smooth: true };
          } else if (isCenter) {
            mousePayload = { action: 'mouse_move', xPercent: 50, yPercent: 50, target: 'mitte', smooth: true };
          } else if ((hasOben || hasUnten) && (hasLinks || hasRechts)) {
            mousePayload = {
              action: 'mouse_move',
              xPercent: hasLinks ? 12 : 88,
              yPercent: hasOben ? 12 : 88,
              target: `${hasOben ? 'oben' : 'unten'} ${hasLinks ? 'links' : 'rechts'}`,
              smooth: true,
            };
          } else if (hasLinks) {
            mousePayload.direction = 'left';
          } else if (hasRechts) {
            mousePayload.direction = 'right';
          } else if (hasOben) {
            mousePayload.direction = 'up';
          } else if (hasUnten) {
            mousePayload.direction = 'down';
          } else {
            mousePayload.direction = 'right';
          }

          const ccRes = await runComputerControlAction(mousePayload);
          if (
            !ccRes.viaBridge &&
            !isLocalBridgeKnownConnected() &&
            /\b(?:mauspad|mousepad|touchpad|trackpad)\b/i.test(lowerClean)
          ) {
            setComputerControlNotice({
              message:
                'Zeiger im Fenster bewegt. Für dein echtes Windows-/Mac-Mauspad über den ganzen Bildschirm starte kurz die 1-Klick PC-Steuerung.',
              needsBridgeSetup: true,
            });
          }
          voiceApiRef.current.speakText(ccRes.message);
          return;
        }
        if (
          /\b(?:neuer\s+tab|neuen\s+tab|tab\s+öffnen|öffne\s+(?:einen\s+)?(?:neuen\s+)?tab)\b/i.test(
            lowerClean
          )
        ) {
          const tabMatch = trimmedText.match(
            /(?:tab\s+(?:mit|für|zu|auf)|öffne\s+(?:einen\s+)?(?:neuen\s+)?tab\s+(?:mit|für|zu)?)\s+(.+)$/i
          );
          const target = (tabMatch?.[1] || '').trim();
          const ccRes = await runComputerControlAction({
            action: 'open_tab',
            target: target || 'Google',
            url: /^[a-z0-9.-]+\.[a-z]{2,}/i.test(target) ? `https://${target.replace(/^https?:\/\//i, '')}` : undefined,
          });
          voiceApiRef.current.speakText(ccRes.message);
          return;
        }
        {
          const inAppTypeMatch =
            trimmedText.match(
              /^(?:jarvis\s*,?\s*)?(?:bitte\s+)?(?:schreib(?:e|en)?|tipp(?:e|en)?|trag(?:e|en)?|gib)\s+(?:direkt\s+|mal\s+)?(?:in|bei|auf)\s+(?:das\s+|den\s+|die\s+)?([a-z0-9äöüß._-]+(?:\s+[a-z0-9äöüß._-]+)?)\s*[:,-]?\s+["„]?(.+?)["“]?(?:\s+(?:ein|hin|rein))?\s*$/i
            ) ||
            trimmedText.match(
              /^(?:jarvis\s*,?\s*)?(?:bitte\s+)?(?:schreib(?:e|en)?|tipp(?:e|en)?|trag(?:e|en)?|gib)\s+["„](.+?)["“]\s+(?:direkt\s+)?(?:in|bei|auf)\s+(?:das\s+|den\s+|die\s+)?([a-z0-9äöüß._-]+(?:\s+[a-z0-9äöüß._-]+)?)\s*(?:ein|hin|rein)?\s*$/i
            );
          if (inAppTypeMatch) {
            const quotedFirst = Boolean(trimmedText.match(/^(?:jarvis\s*,?\s*)?(?:bitte\s+)?(?:schreib(?:e|en)?|tipp(?:e|en)?|trag(?:e|en)?|gib)\s+["„]/i));
            const targetApp = (quotedFirst ? inAppTypeMatch[2] : inAppTypeMatch[1]).trim();
            const candidateText = (quotedFirst ? inAppTypeMatch[1] : inAppTypeMatch[2]).trim();
            const isBlockedAppDomain = /\b(?:google\s*kalender|kalender|termine?|aufgaben?|e-?mail|postfach|bauplan)\b/i.test(
              targetApp
            );
            const isCreativeCompose =
              /^(?:einen?\s+(?:kurzen?\s+|langen?\s+)?(?:brief|text|aufsatz|essay|bericht|geschichte|gedicht|artikel|antrag|bewerbung|zusammenfassung|nachricht)|mir\s+einen?|etwas\s+über|was\s+über)/i.test(
                candidateText
              );
            if (candidateText && !isCreativeCompose && !isBlockedAppDomain) {
              const ccRes = await runComputerControlAction({
                action: 'type_text',
                targetApp,
                text: candidateText,
                submit: /\b(?:und\s+drück\s+enter|mit\s+enter|absenden|abschicken)\b/i.test(lowerClean),
              });
              voiceApiRef.current.speakText(ccRes.message);
              return;
            }
          }
        }
        if (
          !/\b(?:termin|e-?mail|aufgabe|notiz|website|webseite|bauplan|kalender)\b/i.test(lowerClean) &&
          /\b(?:gib\s+.+\s+ein|tipp(?:e|en)?\s+.+|schreib(?:e|en)?\s+(?:hier\s+)?.+\s+(?:ein|hin|rein|überall|auf\s+dem\s+computer|auf\s+den\s+bildschirm|am\s+pc))\b/i.test(
            trimmedText
          )
        ) {
          const typeMatch =
            trimmedText.match(/\bgib\s+["„]?(.+?)["“]?\s+ein(?:\s+und\s+drück\s+enter)?\s*$/i) ||
            trimmedText.match(
              /\b(?:tipp(?:e)?|schreib(?:e)?)\s+(?:hier\s+)?["„]?(.+?)["“]?(?:\s+(?:ein|hin|rein|überall|auf\s+dem\s+computer|auf\s+den\s+bildschirm|am\s+pc))+\s*$/i
            ) ||
            trimmedText.match(/\b(?:tipp(?:e)?|schreib(?:e)?)\s+["„]?(.+?)["“]?\s*$/i);
          const textToType = (typeMatch?.[1] || '').trim();
          const isCreativeCompose =
            /^(?:einen?\s+(?:kurzen?\s+|langen?\s+)?(?:brief|text|aufsatz|essay|bericht|geschichte|gedicht|artikel|antrag|bewerbung|zusammenfassung|nachricht)|etwas\s+über)/i.test(
              textToType
            );
          if (textToType && !isCreativeCompose) {
            const ccRes = await runComputerControlAction({
              action: 'type_text',
              text: textToType,
              submit: /\b(?:und\s+drück\s+enter|mit\s+enter|absenden|abschicken)\b/i.test(lowerClean),
            });
            voiceApiRef.current.speakText(ccRes.message);
            return;
          }
        }
        if (
          /\bdrück(?:e|en)?\s+(enter|tab|escape|esc|leertaste|backspace|strg\s*\+\s*[a-z]|ctrl\s*\+\s*[a-z]|alt\s*\+\s*tab)\b/i.test(
            lowerClean
          )
        ) {
          const keyMatch = lowerClean.match(
            /\bdrück(?:e|en)?\s+(enter|tab|escape|esc|leertaste|backspace|strg\s*\+\s*[a-z]|ctrl\s*\+\s*[a-z]|alt\s*\+\s*tab)\b/i
          );
          if (keyMatch?.[1]) {
            const ccRes = await runComputerControlAction({
              action: 'press_key',
              key: keyMatch[1].replace(/\s+/g, ''),
            });
            voiceApiRef.current.speakText(ccRes.message);
            return;
          }
        }
        if (
          /\b(?:mach\s+(?:den\s+computer\s+|ton\s+)?(?:lauter|leiser)|computer\s+(?:lauter|leiser)|ton\s+aus|stumm\s+schalten)\b/i.test(
            lowerClean
          )
        ) {
          const volumeAction = /\blauter\b/i.test(lowerClean)
            ? 'up'
            : /\bleiser\b/i.test(lowerClean)
              ? 'down'
              : 'mute';
          const ccRes = await runComputerControlAction({ action: 'volume', volumeAction });
          voiceApiRef.current.speakText(ccRes.message);
          return;
        }
        if (
          !/\b(?:handy|android|smartphone|website\s+bauen|webseite\s+erstellen|bauplan|handwaffen|waffen|iron\s*-?\s*man|chat|aufgaben?|kalender|e-?mails?|postfach|musik|lern|erinnerungen?|zentrale|website\s*studio)\b/i.test(
            lowerClean
          )
        ) {
          const directLaunchMatch =
            trimmedText.match(
              /^(?:jarvis\s*,?\s*)?(?:bitte\s+)?(?:öffne|starte|besuche|geh(?:e)?\s+(?:mal\s+)?(?:auf|in|zu)|wechsel(?:e)?\s+(?:mal\s+)?(?:auf|zu)|ruf(?:e)?\s+(?:mal\s+)?(?:auf)?|mach\s+(?:mal\s+)?auf)\s+(.+?)\s*$/i
            ) ||
            trimmedText.match(
              /^(?:jarvis\s*,?\s*)?(?:bitte\s+)?mach\s+(?:mal\s+)?(.+?)\s+auf\s*$/i
            ) ||
            trimmedText.match(
              /^(?:jarvis\s*,?\s*)?(?:bitte\s+)?(?:geh(?:e)?\s+)?auf\s+(.+?)\s+gehen\s*$/i
            );
          if (directLaunchMatch?.[1]) {
            const rawExtracted = directLaunchMatch[1]
              .replace(/\b(?:auf\s+(?:meinem\s+)?(?:computer|pc)|im\s+browser|für\s+mich|einfach|direkt|sofort|mal|bitte)\b/gi, ' ')
              .replace(/^(?:die\s+(?:website|webseite|internetseite|seite|app)|das\s+programm|der\s+browser|ein\s+programm\s+(?:wie|namens)|irgendein\s+programm\s+(?:wie|namens)|(?:website|webseite|internetseite|seite|programm|app))\s+/i, '')
              .replace(/\s+punkt\s+(de|com|org|net|io|tv|app|ch|at|ai|gg|eu)\b/gi, '.$1')
              .replace(/\s+/g, ' ')
              .trim();
            const looksLikeUrl = /^(?:https?:\/\/)?[a-z0-9.-]+\.[a-z]{2,}(?:\/\S*)?$/i.test(rawExtracted);
            const resolvedTarget = resolveAppLaunchTarget(rawExtracted);
            const isExplicitProgramWord = /\b(?:programm|app)\b/i.test(lowerClean);
            if (
              rawExtracted &&
              rawExtracted.split(/\s+/).length <= 4 &&
              !/\b(?:einstellungen|settings|briefing|kamera|bildschirm|maus|zeiger|klo|haus|bett|arbeit|urlaub|party|nummer|suche)\b/i.test(
                rawExtracted
              ) &&
              (looksLikeUrl || resolvedTarget.matchedKnown || isExplicitProgramWord)
            ) {
              const openAsWebTab = looksLikeUrl || (!resolvedTarget.desktopOnly && resolvedTarget.matchedKnown);
              const ccRes = await runComputerControlAction({
                action: openAsWebTab ? 'open_tab' : 'launch_app',
                appName: rawExtracted,
                target: rawExtracted,
                url: looksLikeUrl
                  ? /^https?:\/\//i.test(rawExtracted)
                    ? rawExtracted
                    : `https://${rawExtracted}`
                  : openAsWebTab
                    ? resolvedTarget.url
                    : undefined,
              });
              voiceApiRef.current.speakText(ccRes.message);
              return;
            }
          }
        }
        if (
          /\b(?:gib\s+mir|zeig\s+mir|schalt(?:e)?(?:\s+frei)?|öffne|hol)\b.*\b(?:alle\s+)?(?:hand\s*-?\s*waffen|waffen(?:\s*-?\s*arsenal)?)\b|\balle\s+hand\s*-?\s*waffen\b|\bbomben\b.*\bpistolen\b.*\bsniper/i.test(
            lowerClean
          )
        ) {
          const weaponSingles: HologramMode[] = WEAPONS_WORKBENCH_SEQUENCE.filter((m) => m !== 'weapons');
          const nextHidden = hiddenHologramItemsRef.current.filter((m) => !weaponSingles.includes(m));
          hiddenHologramItemsRef.current = nextHidden;
          setHiddenHologramItems(nextHidden);
          setWeaponsUnlocked(true);
          weaponsUnlockedRef.current = true;
          everUnlockedArsenalRef.current.weapons = true;
          dismissedArsenalRef.current.weapons = false;
          dismissedArsenalRef.current.lastWeaponMode = 'weapons';
          setActiveTab('core');
          setHologramMode('weapons');
          if (!isCameraEnabledRef.current) {
            setIsCameraAutoInit(true);
            setIsCameraEnabled(true);
          }
          playJarvisActionComplete();
          voiceApiRef.current.speakText(
            'Handwaffen-Arsenal aktiviert. Öffne deine Hand zum Greifen und wische zur Seite, um alles wegzuschicken.'
          );
          return;
        }
        if (
          /\b(?:alle\s+)?(?:waffen|hand\s*-?\s*waffen)\b.*\b(?:weg|wegwischen|ausblenden|schließen|schliessen)\b|\balles\s+wegwischen\b/i.test(
            lowerClean
          )
        ) {
          dismissedArsenalRef.current.weapons = true;
          setWeaponsUnlocked(false);
          weaponsUnlockedRef.current = false;
          setActiveTab('core');
          setHologramMode(ironManUnlockedRef.current ? 'arsenal' : 'sphere');
          playJarvisActionComplete();
          voiceApiRef.current.speakText('Handwaffen wurden weggewischt.');
          return;
        }
        if (weaponsUnlockedRef.current) {
          if (lowerClean === 'pistole' || lowerClean === 'zeige pistole' || lowerClean === 'zeig pistole') {
            setActiveTab('core');
            setHologramMode('weapon_pistol');
            dismissedArsenalRef.current.lastWeaponMode = 'weapon_pistol';
            voiceApiRef.current.speakText('Taktische Pistole aktiviert.');
            return;
          }
          if (
            lowerClean === 'sniper' ||
            lowerClean === 'scharfschütze' ||
            lowerClean === 'zeige sniper' ||
            lowerClean === 'zeig sniper'
          ) {
            setActiveTab('core');
            setHologramMode('weapon_sniper');
            dismissedArsenalRef.current.lastWeaponMode = 'weapon_sniper';
            voiceApiRef.current.speakText('Scharfschützengewehr aktiviert.');
            return;
          }
          if (lowerClean === 'bombe' || lowerClean === 'zeige bombe' || lowerClean === 'zeig bombe') {
            setActiveTab('core');
            setHologramMode('weapon_bomb');
            dismissedArsenalRef.current.lastWeaponMode = 'weapon_bomb';
            voiceApiRef.current.speakText('Taktische Bombe aktiviert.');
            return;
          }
          if (
            lowerClean === 'sturmgewehr' ||
            lowerClean === 'gewehr' ||
            lowerClean === 'zeige sturmgewehr'
          ) {
            setActiveTab('core');
            setHologramMode('weapon_rifle');
            dismissedArsenalRef.current.lastWeaponMode = 'weapon_rifle';
            voiceApiRef.current.speakText('Sturmgewehr aktiviert.');
            return;
          }
          if (lowerClean === 'granate' || lowerClean === 'zeige granate' || lowerClean === 'zeig granate') {
            setActiveTab('core');
            setHologramMode('weapon_grenade');
            dismissedArsenalRef.current.lastWeaponMode = 'weapon_grenade';
            voiceApiRef.current.speakText('Splittergranate aktiviert.');
            return;
          }
          if (lowerClean === 'nächste waffe' || lowerClean === 'waffe wechseln') {
            const available = WEAPONS_WORKBENCH_SEQUENCE.filter(
              (m) => !hiddenHologramItemsRef.current.includes(m)
            );
            const pool = available.length > 0 ? available : WEAPONS_WORKBENCH_SEQUENCE;
            const idx = pool.indexOf(hologramModeRef.current);
            const safeIdx = idx >= 0 ? idx : 0;
            const nextMode = pool[(safeIdx + 1) % pool.length];
            setActiveTab('core');
            setHologramMode(nextMode);
            dismissedArsenalRef.current.lastWeaponMode = nextMode;
            voiceApiRef.current.speakText('Nächste Waffe aktiviert.');
            return;
          }
        }
        if (
          /\b(?:gib\s+mir|zeig\s+mir|schalte?|öffne)\b.*\balles\b.*\biron\s*-?\s*man\b|\balles\s+(?:was\s+du\s+)?f[üu]r\s+iron\s*-?\s*man(?:\s+hast)?\b/i.test(
            lowerClean
          )
        ) {
          const ironSingles: HologramMode[] = IRONMAN_WORKBENCH_SEQUENCE.filter((m) => m !== 'arsenal');
          const nextHidden = hiddenHologramItemsRef.current.filter((m) => !ironSingles.includes(m));
          hiddenHologramItemsRef.current = nextHidden;
          setHiddenHologramItems(nextHidden);
          setIronManUnlocked(true);
          ironManUnlockedRef.current = true;
          everUnlockedArsenalRef.current.ironMan = true;
          dismissedArsenalRef.current.ironMan = false;
          dismissedArsenalRef.current.lastIronManMode = 'arsenal';
          setActiveTab('core');
          setHologramMode('arsenal');
          playJarvisActionComplete();
          voiceApiRef.current.speakText('Stark Hologramm-Werkbank vollständig freigeschaltet.');
          return;
        }
        if (
          lowerClean === 'iron man ausblenden' ||
          lowerClean === 'iron man schließen' ||
          lowerClean === 'zurück zur sphäre' ||
          lowerClean === 'zeige sphäre' ||
          lowerClean === 'zeig sphäre' ||
          lowerClean === 'zeige den kreis' ||
          lowerClean === 'zeig den kreis'
        ) {
          setActiveTab('core');
          setHologramMode('sphere');
          if (ironManUnlockedRef.current) {
            dismissedArsenalRef.current.ironMan = true;
          }
          if (weaponsUnlockedRef.current) {
            dismissedArsenalRef.current.weapons = true;
          }
          setIronManUnlocked(false);
          ironManUnlockedRef.current = false;
          setWeaponsUnlocked(false);
          weaponsUnlockedRef.current = false;
          voiceApiRef.current.speakText('Sphäre aktiviert.');
          return;
        }
        if (ironManUnlockedRef.current) {
          if (
            lowerClean === 'alle hologramme' ||
            lowerClean === 'werkbank' ||
            lowerClean === 'stark werkbank'
          ) {
            setActiveTab('core');
            setHologramMode('arsenal');
            voiceApiRef.current.speakText('Stark Hologramm-Werkbank aktiv.');
            return;
          }
          if (
            lowerClean === 'iron man' ||
            lowerClean === 'zeige iron man' ||
            lowerClean === 'zeig iron man' ||
            lowerClean === 'iron man hologramm' ||
            lowerClean === 'mark 85' ||
            lowerClean === 'zeige mark 85' ||
            lowerClean === 'zeig mark 85'
          ) {
            setActiveTab('core');
            setHologramMode('ironman');
            voiceApiRef.current.speakText('Mark-85-Anzug aktiviert.');
            return;
          }
          if (
            lowerClean === 'iron man hand' ||
            lowerClean === 'mark 85 hand' ||
            lowerClean === 'zeige die hand' ||
            lowerClean === 'zeig die hand' ||
            lowerClean === 'zeige hand' ||
            lowerClean === 'repulsor hand'
          ) {
            setActiveTab('core');
            setHologramMode('hand');
            voiceApiRef.current.speakText('Repulsor-Hand aktiviert.');
            return;
          }
          if (
            lowerClean === 'iron man schuhe' ||
            lowerClean === 'mark 85 schuhe' ||
            lowerClean === 'zeige die schuhe' ||
            lowerClean === 'zeig die schuhe' ||
            lowerClean === 'zeige schuhe' ||
            lowerClean === 'zeig schuhe' ||
            lowerClean === 'flugstiefel'
          ) {
            setActiveTab('core');
            setHologramMode('boots');
            voiceApiRef.current.speakText('Flugstiefel aktiviert.');
            return;
          }
          if (
            lowerClean === 'arc reactor' ||
            lowerClean === 'zeige arc reactor' ||
            lowerClean === 'zeig arc reactor' ||
            lowerClean === 'reaktor' ||
            lowerClean === 'zeige reaktor'
          ) {
            setActiveTab('core');
            setHologramMode('reactor');
            voiceApiRef.current.speakText('Arc Reactor aktiviert.');
            return;
          }
          if (
            lowerClean === 'nächstes hologramm' ||
            lowerClean === 'hologramm wechseln' ||
            lowerClean === 'nächste ansicht'
          ) {
            const idx = IRONMAN_WORKBENCH_SEQUENCE.indexOf(hologramModeRef.current);
            const safeIdx = idx >= 0 ? idx : 0;
            const nextMode =
              IRONMAN_WORKBENCH_SEQUENCE[(safeIdx + 1) % IRONMAN_WORKBENCH_SEQUENCE.length];
            setActiveTab('core');
            setHologramMode(nextMode);
            const spokenMap: Record<HologramMode, string> = {
              sphere: 'Sphäre',
              arsenal: 'Stark Werkbank',
              ironman: 'Mark 85 Anzug',
              hand: 'Repulsor-Hand',
              boots: 'Flugstiefel',
              reactor: 'Arc Reactor',
              weapons: 'Alle Handwaffen',
              weapon_pistol: 'Pistole',
              weapon_sniper: 'Sniper',
              weapon_bomb: 'Bombe',
              weapon_rifle: 'Sturmgewehr',
              weapon_grenade: 'Granate',
            };
            voiceApiRef.current.speakText(`${spokenMap[nextMode]} aktiviert.`);
            return;
          }
        }
        if (
          /^(?:starte?\s+)?(?:ein\s+)?(?:live-?\s*)?(?:sprachgespräch|voice\s+conversation|gesprächsmodus)(?:\s+(?:starten|öffnen|aktivieren))?$/i.test(
            lowerClean
          ) ||
          lowerClean === 'lass uns reden' ||
          lowerClean === 'öffne sprachgespräch'
        ) {
          setActiveTab('core');
          liveVoiceActionsRef.current.start();
          return;
        }
        if (
          /^(?:beende|stoppe)\s+(?:das\s+)?(?:live-?\s*)?(?:sprachgespräch|gespräch)$/i.test(
            lowerClean
          )
        ) {
          liveVoiceActionsRef.current.stop();
          return;
        }

        if (
          lowerClean.includes('discord test') ||
          lowerClean.includes('test discord') ||
          lowerClean.includes('discord alarm') ||
          lowerClean.includes('alarm discord')
        ) {
          voiceApiRef.current.speakText('Verstanden. Der Testalarm geht raus an Discord.');
          try {
            await fetch('/api/discord/alert', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                sender: 'jarvis-voice@stark-industries.com',
                subject: 'SPRACHBEFEHL: Manueller Notfall-Alarm',
                snippet: 'Dieser Alarm wurde direkt per Sprachbefehl an J.A.R.V.I.S. initiiert.',
              }),
            });
            playJarvisActionComplete();
          } catch (e) {
            console.error(e);
          }
          return;
        }

        // 1. Pause commands
        if (
          lowerClean === 'pause' ||
          lowerClean === 'stop' ||
          lowerClean === 'stopp' ||
          lowerClean.includes('musik anhalten') ||
          lowerClean.includes('music anhalten') ||
          lowerClean.includes('musik pausieren') ||
          lowerClean.includes('music pausieren') ||
          lowerClean.includes('stoppe musik') ||
          lowerClean.includes('stoppe music') ||
          lowerClean === 'musik aus' ||
          lowerClean === 'music aus'
        ) {
          setIsPlayingMusic(false);
          const iframe = document.getElementById('jarvis-yt-player') as HTMLIFrameElement;
          if (iframe && iframe.contentWindow) {
            iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'pauseVideo' }), '*');
          }
          voiceApiRef.current.speakText('Musik pausiert.');
          return;
        }

        // 2. Play / Resume music
        const isPlayCurrentOrGenericMusic =
          lowerClean === 'weiter' ||
          lowerClean === 'play' ||
          lowerClean === 'play music' ||
          lowerClean === 'musik fortsetzen' ||
          lowerClean === 'music fortsetzen' ||
          lowerClean === 'musik abspielen' ||
          lowerClean === 'music abspielen' ||
          lowerClean === 'diese musik abspielen' ||
          lowerClean === 'diese music abspielen' ||
          lowerClean === 'spiel diese musik ab' ||
          lowerClean === 'spiel diese music ab' ||
          lowerClean === 'spiele diese musik ab' ||
          lowerClean === 'spiele diese music ab' ||
          lowerClean === 'spiel diese musik' ||
          lowerClean === 'spiel diese music' ||
          lowerClean === 'spiele diese musik' ||
          lowerClean === 'spiele diese music' ||
          lowerClean === 'spiel musik ab' ||
          lowerClean === 'spiel music ab' ||
          lowerClean === 'spiele musik ab' ||
          lowerClean === 'spiele music ab' ||
          lowerClean === 'spiel musik' ||
          lowerClean === 'spiele musik' ||
          lowerClean === 'spiel music' ||
          lowerClean === 'spiele music';

        if (isPlayCurrentOrGenericMusic) {
          if (currentTrack) {
            setIsPlayingMusic(true);
            const iframe = document.getElementById('jarvis-yt-player') as HTMLIFrameElement;
            if (iframe && iframe.contentWindow) {
              iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'playVideo' }), '*');
            }
            voiceApiRef.current.speakText(`Läuft: ${currentTrack.title}.`);
            return;
          } else {
            try {
              voiceApiRef.current.setIsThinking(true);
              const results = await searchYouTubeMusic('AC/DC Back in Black', 1);
              voiceApiRef.current.setIsThinking(false);
              if (results && results.length > 0) {
                handlePlayMusicTrack(results[0]);
                voiceApiRef.current.speakText(`Ich spiele ${results[0].title} auf YouTube Music.`);
                appendMessagesToChat(targetChatId, [
                  { id: createUniqueMessageId('msg'), sender: 'user', text, timestamp: new Date().toISOString() },
                  {
                    id: createUniqueMessageId('jarvis'),
                    sender: 'jarvis',
                    text: `"${results[0].title}" von ${results[0].artist} läuft auf YouTube Music.`,
                    timestamp: new Date().toISOString(),
                  },
                ]);
                return;
              }
            } catch (e) {
              voiceApiRef.current.setIsThinking(false);
              console.warn('Fallback music error:', e);
            }
          }
        }

        // 3. Play specific song query
        if (
          lowerClean.startsWith('spiele ') ||
          lowerClean.startsWith('spiel ') ||
          lowerClean.startsWith('play ') ||
          lowerClean.startsWith('starte youtube music') ||
          lowerClean === 'youtube music' ||
          lowerClean === 'mit youtube music verbinden'
        ) {
          let musicQuery = text
            .replace(/^(spiele|spiel|play|starte\s+youtube\s+music)\s+(musik\s+von\s+|music\s+von\s+)?/i, '')
            .replace(/\s+(ab|bitte|jetzt|an)$/i, '')
            .trim();

          if (
            !musicQuery ||
            musicQuery.toLowerCase() === 'diese musik' ||
            musicQuery.toLowerCase() === 'diese music' ||
            musicQuery.toLowerCase() === 'musik' ||
            musicQuery.toLowerCase() === 'music' ||
            musicQuery.toLowerCase() === 'youtube music'
          ) {
            if (currentTrack) {
              setIsPlayingMusic(true);
              const iframe = document.getElementById('jarvis-yt-player') as HTMLIFrameElement;
              if (iframe && iframe.contentWindow) {
                iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'playVideo' }), '*');
              }
              voiceApiRef.current.speakText(`Läuft: ${currentTrack.title}.`);
              return;
            }
            musicQuery = 'AC/DC Back in Black';
          }

          try {
            voiceApiRef.current.setIsThinking(true);
            const results = await searchYouTubeMusic(musicQuery, 1);
            voiceApiRef.current.setIsThinking(false);

            if (results && results.length > 0) {
              handlePlayMusicTrack(results[0]);
              voiceApiRef.current.speakText(`Ich spiele ${results[0].title} auf YouTube Music.`);
              appendMessagesToChat(targetChatId, [
                { id: createUniqueMessageId('msg'), sender: 'user', text, timestamp: new Date().toISOString() },
                {
                  id: createUniqueMessageId('jarvis'),
                  sender: 'jarvis',
                  text: `"${results[0].title}" von ${results[0].artist} läuft auf YouTube Music.`,
                  timestamp: new Date().toISOString(),
                },
              ]);
              return;
            }
          } catch (err: any) {
            voiceApiRef.current.setIsThinking(false);
            console.warn('Direct music search error:', err);
          }
        }

        // 4. Autonomous Direct Email Intent (never auto-send customer inquiries!)
        const emailAddressMatch = text.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/i);
        const containsCustomerInquiryCue = /\b(?:kunden-?anfrage|preis|kosten|verfügbarkeit|zusammenarbeit|entwurf|nicht\s+senden)\b/i.test(
          trimmedText
        );
        const isReplyCommand =
          /^(?:antworte|beantworte)\b.*(?:e-?mail|mail|nachricht|\ban\b|\bauf\b)/i.test(trimmedText) ||
          /\bauf\s+(?:die\s+)?(?:letzte\s+)?(?:e-?mail|mail|nachricht)\b.*\b(?:antwort|reagier)/i.test(trimmedText);
        const isEmailOrTextCommand =
          !containsCustomerInquiryCue &&
          (Boolean(emailAddressMatch) ||
            isReplyCommand ||
            /^(?:sende|schick|schicke|schreib|verfasse)\s+(?:eine?\s+)?(?:e-?mail|mail)\b/i.test(text.trim()) ||
            /(?:e-?mail|mail)\s+über\b/i.test(text.trim()) ||
            /^(?:e-?mail|mail)\s+an\s+/i.test(text.trim()) ||
            /(?:schick|sende|schreib).*(?:per\s+e-?mail|per\s+mail|als\s+e-?mail)/i.test(text.trim()));

        if (containsCustomerInquiryCue && (Boolean(emailAddressMatch) || /(?:e-?mail|mail|anfrage|antwort)/i.test(trimmedText))) {
          await executeKundenAnfrageInChat({
            inquiryText: trimmedText,
            senderEmail: emailAddressMatch ? emailAddressMatch[1].trim() : '',
            targetChatId,
            userDisplayText: trimmedText,
          });
          return;
        }

        if (isEmailOrTextCommand) {
          const isReplyIntent =
            isReplyCommand ||
            /\b(?:antworte|beantworte|antwort(?:en)?\s+auf|reagiere\s+auf)\b/i.test(trimmedText);
          const matchedReplyEmail = isReplyIntent ? findMatchingEmailForReply(text, emails) : null;

          let recipientHint = '';
          if (emailAddressMatch) {
            recipientHint = emailAddressMatch[1].trim();
          } else {
            const recipientMatch = text.match(/\b(?:an|von)\s+([^\s,:]+)/i);
            if (recipientMatch) {
              recipientHint = recipientMatch[1].trim();
            }
          }

          let resolvedRecipient =
            resolveContactEmailByName(recipientHint, [...emails, ...sentEmails], user?.email) || '';
          let replyInReplyTo: string | undefined;
          let replyThreadId: string | undefined;
          let replyContext:
            | {
                senderName: string;
                originalSubject: string;
                originalSnippet?: string;
              }
            | undefined;

          if (matchedReplyEmail) {
            const matchedAddrMatch = matchedReplyEmail.from.match(
              /([a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+)/
            );
            resolvedRecipient = resolvedRecipient || (matchedAddrMatch ? matchedAddrMatch[1] : matchedReplyEmail.from);
            replyInReplyTo = matchedReplyEmail.messageIdHeader || undefined;
            replyThreadId = matchedReplyEmail.threadId;
            replyContext = {
              senderName: matchedReplyEmail.senderName,
              originalSubject: matchedReplyEmail.subject,
              originalSnippet: matchedReplyEmail.snippet || matchedReplyEmail.bodyText?.slice(0, 350),
            };
          }

          let promptForAi = text;
          if (emailAddressMatch) {
            promptForAi = text.replace(emailAddressMatch[0], '').replace(/^[:\s,]+/, '').trim() || text;
          }

          voiceApiRef.current.setIsThinking(true);

          let subject = matchedReplyEmail
            ? /^re:/i.test(matchedReplyEmail.subject.trim())
              ? matchedReplyEmail.subject.trim()
              : `Re: ${matchedReplyEmail.subject.trim()}`
            : '';
          let body = '';

          try {
            const compRes = await fetch('/api/gemini/compose-email', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                prompt: promptForAi,
                recipient: resolvedRecipient || recipientHint,
                senderName: user?.displayName || '',
                formality: personalityRef.current.formality,
                currentSubject: subject,
                replyToContext: replyContext,
              }),
            });
            if (compRes.ok) {
              const compData = await compRes.json();
              subject = compData.subject || subject || 'Mitteilung';
              body = compData.body || '';
            }
          } catch (e) {
            console.warn('AI compose error:', e);
          }

          if (!subject) subject = 'Mitteilung';
          if (!body) body = promptForAi;

          voiceApiRef.current.setIsThinking(false);
          const hasAuthToken = Boolean(await getAccessToken().catch(() => null));

          setConfirmationReq({
            type: 'send_email',
            title: matchedReplyEmail ? 'E-Mail-Antwort prüfen & absenden' : 'E-Mail prüfen & absenden',
            description: resolvedRecipient
              ? `Entwurf an ${resolvedRecipient} prüfen und zum Versand freigeben:`
              : recipientHint
                ? `Bitte die E-Mail-Adresse für "${recipientHint}" ergänzen und Versand bestätigen:`
                : 'Bitte Empfänger angeben, Entwurf prüfen und Versand bestätigen:',
            emailDraft: {
              to: resolvedRecipient,
              subject,
              body,
              inReplyTo: replyInReplyTo,
              threadId: replyThreadId,
              replyContext,
            },
            onConfirm: async (editedData) => {
              const finalTo = (editedData?.to || resolvedRecipient).trim();
              const finalSubject = editedData?.subject || subject;
              const finalBody = editedData?.body || body;
              const { sendEmail } = await import('./services/gmail');
              await sendEmail({
                to: finalTo,
                cc: editedData?.cc,
                bcc: editedData?.bcc,
                from: getFromHeader(),
                subject: finalSubject,
                body: finalBody,
                inReplyTo: replyInReplyTo,
                threadId: replyThreadId,
                attachments: editedData?.attachments,
              });
              refreshSentEmailsQuietly();
              addActionLog('email_sent', `E-Mail an ${finalTo} versendet: "${finalSubject}"`);
              setActionLogs(loadActionLogs());
              playJarvisActionComplete();
              const confirmMsg = `E-Mail an ${finalTo} ("${finalSubject}") wurde erfolgreich versendet.`;
              voiceApiRef.current.speakText(confirmMsg);
              appendMessagesToChat(targetChatId, [
                {
                  id: createUniqueMessageId('jarvis-email-sent'),
                  sender: 'jarvis',
                  text: confirmMsg,
                  timestamp: new Date().toISOString(),
                },
              ]);
            },
          });

          const spokenText = !hasAuthToken
            ? 'Ich habe den E-Mail-Entwurf geöffnet. Du kannst dich dort direkt mit Google verbinden und absenden.'
            : resolvedRecipient
              ? `Ich habe den Entwurf an ${resolvedRecipient} zur Bestätigung geöffnet.`
              : 'Ich habe den E-Mail-Entwurf geöffnet. Bitte wähle noch den Empfänger aus.';
          voiceApiRef.current.speakText(spokenText);

          appendMessagesToChat(targetChatId, [
            { id: createUniqueMessageId('msg'), sender: 'user', text, timestamp: new Date().toISOString() },
            {
              id: createUniqueMessageId('jarvis'),
              sender: 'jarvis',
              text: `${spokenText}\n\nBetreff: ${subject}\n\n${body}`,
              timestamp: new Date().toISOString(),
              actions: [
                ...(!hasAuthToken
                  ? [{ type: 'connect_google', title: 'Mit Google Workspace verbinden' }]
                  : []),
                {
                  type: 'compose_email',
                  title: resolvedRecipient
                    ? `Entwurf an ${resolvedRecipient} öffnen`
                    : 'E-Mail-Entwurf öffnen',
                  payload: {
                    to: resolvedRecipient,
                    subject,
                    body,
                    inReplyTo: replyInReplyTo,
                    threadId: replyThreadId,
                    replyContext,
                  },
                },
              ],
            },
          ]);
          return;
        }
      }

      if (!isSilentBackgroundTrigger) {
        appendMessagesToChat(targetChatId, [
          {
            id: createUniqueMessageId('msg'),
            sender: 'user',
            text,
            timestamp: new Date().toISOString(),
          },
        ]);
      }
      voiceApiRef.current.setIsThinking(true);

      try {
        const currentHistory = (messagesCacheRef.current.get(targetChatId) || []).slice(-6);
        const liveToken = await getAccessToken().catch(() => null);
        let activeEmails = emails;
        if (liveToken && activeEmails.length === 0 && /(?:mail|postfach|nachricht|inbox)/i.test(trimmedText)) {
          try {
            activeEmails = await listEmails(12);
            setEmails(activeEmails);
          } catch {
            // keep empty if expired; gmailConnected check below reflects real token state
          }
        }
        let activeEvents = calendarEvents;
        if (
          liveToken &&
          activeEvents.length === 0 &&
          /(?:kalender|termin|heute|morgen|woche|tag|zeitplan|meeting)/i.test(trimmedText)
        ) {
          try {
            activeEvents = await listCalendarEvents(7);
            setCalendarEvents(activeEvents);
          } catch {
            // keep empty if unavailable
          }
        }
        let activeTasks = tasks;
        if (
          liveToken &&
          activeTasks.length === 0 &&
          /(?:aufgabe|task|todo|to-do|erledigen|liste)/i.test(trimmedText)
        ) {
          try {
            activeTasks = await listGoogleTasks();
            setTasks(activeTasks);
          } catch {
            // keep empty if unavailable
          }
        }
        const stillHasToken = Boolean(await getAccessToken().catch(() => null));
        const workspaceContext = {
          gmailConnected: stillHasToken,
          emailsLoadedCount: activeEmails.length,
          userName:
            user?.displayName ||
            (personalityRef.current.formality === 'du' ? 'Chef' : 'Sie'),
          userEmail: user?.email || '',
          unreadEmailsCount: activeEmails.filter((e) => e.isUnread).length,
          topEmails: activeEmails.slice(0, 6).map((e) => ({
            from: e.senderName,
            subject: e.subject,
            snippet: e.snippet,
          })),
          upcomingEvents: activeEvents.slice(0, 8).map((ev) => ({
            title: ev.summary,
            start: ev.start,
            end: ev.end,
            location: ev.location,
          })),
          activeTasks: activeTasks
            .filter((t) => t.status === 'needsAction')
            .slice(0, 10)
            .map((t) => (t.due ? `${t.title} (fällig: ${t.due})` : t.title)),
          smartphone: androidDeviceState
            ? {
                model: androidDeviceState.productName,
                batteryPercent: androidDeviceState.batteryLevel,
                isCharging: androidDeviceState.isCharging,
                powerSaverActive: Boolean(androidDeviceState.powerSaver),
              }
            : null,
        };

        const streamMsgId = createUniqueMessageId('jarvis');
        let streamInserted = false;
        let streamedSoFar = '';

        const upsertStreamingBubble = (
          textContent: string,
          finalActions?: any[],
          shouldPersist = false,
          sources?: Array<{ title: string; uri: string }>
        ) => {
          const clean = textContent.trim();
          if (!clean || /^\[SILENCE\]$/i.test(clean)) return;
          const base = messagesCacheRef.current.get(targetChatId) || [createInitialGreetingMessage()];
          let next: ChatMessage[];
          if (!streamInserted) {
            streamInserted = true;
            next = [
              ...base,
              {
                id: streamMsgId,
                sender: 'jarvis',
                text: clean,
                timestamp: new Date().toISOString(),
                ...(finalActions ? { actions: finalActions } : {}),
                ...(sources?.length ? { sources } : {}),
              },
            ];
          } else {
            next = base.map((m) =>
              m.id === streamMsgId
                ? {
                    ...m,
                    text: clean,
                    ...(finalActions ? { actions: finalActions } : {}),
                    ...(sources?.length ? { sources } : {}),
                  }
                : m
            );
          }
          messagesCacheRef.current.set(targetChatId, next);
          if (targetChatId === activeChatIdRef.current) {
            setMessages(next);
          }
          if (shouldPersist) {
            persistChatSnapshot(targetChatId, next);
          }
        };

        const removeStreamingBubbleIfAny = () => {
          if (!streamInserted) return;
          streamInserted = false;
          const base = messagesCacheRef.current.get(targetChatId) || [];
          const next = base.filter((m) => m.id !== streamMsgId);
          messagesCacheRef.current.set(targetChatId, next);
          if (targetChatId === activeChatIdRef.current) {
            setMessages(next);
          }
        };

        const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
        const isSelfContainedCommand =
          /^(?:wie\s+spät|welche\s+uhr|stell.*timer|mach.*musik|spiel.*song|schreib.*mail|erstell.*termin|trag.*termin|neue\s+aufgabe)/i.test(
            text.trim()
          );
        const hasVisualOrAmbiguousCue =
          /(?:was\s+siehst|was\s+ist\s+(?:da|das|hier)|schau\s+(?:mal|dir|auf|durch)|guck\s+(?:mal|auf)|erkennst\s+du|siehst\s+du|(?:in|vor|aus|auf|durch)\s+(?:der|die)\s+(?:kamera|kemera|webcam)|was\s+halte\s+ich|wie\s+seh(?:e)?\s+ich|beschreib|was\s+steht|lies\s+(?:mal|das)|kannst\s+du.*lesen|bildschirm|biltschirm|screen|desktop|monitor|notfall|problem|fehler|hilf\s+mir|hilfe|versteh.*nicht|das\s+hier|das\s+da|hiermit|dieses\s+teil|das\s+ding|wofür\s+ist|was\s+bedeutet\s+das)/i.test(
            text
          );
        const asksCameraExplicitly =
          /(?:was\s+siehst\s+du|(?:in|vor|aus|auf|durch)\s+(?:der|die)\s+(?:kamera|kemera|webcam)|was\s+halte\s+ich|wie\s+seh(?:e)?\s+ich|siehst\s+du\s+mich|alles\s+sehen)/i.test(
            text
          );
        if (asksCameraExplicitly && !isCameraEnabledRef.current && !isSilentBackgroundTrigger) {
          setIsCameraAutoInit(false);
          setIsCameraEnabled(true);
          liveVoiceCameraSyncRef.current(true);
        }
        // Always attach both camera & screen frames whenever active (or via background PC-Bridge when visual/PC context is useful)
        const wantsCameraFrame = isCameraEnabledRef.current && !isSilentBackgroundTrigger;
        const capturedImageBase64 = wantsCameraFrame ? cameraCaptureRef.current?.() || undefined : undefined;
        const wantsScreenFrame = isScreenSharedRef.current && !isSilentBackgroundTrigger;
        let capturedScreenBase64 = wantsScreenFrame ? captureScreenFrameJpegBase64() || undefined : undefined;
        if (
          !capturedScreenBase64 &&
          !isSilentBackgroundTrigger &&
          isLocalBridgeKnownConnected() &&
          (hasVisualOrAmbiguousCue ||
            /\b(?:fenster|programm|app|desktop|word|chrome|excel|schach|chess|maus|klick|schreib|ordner|bildschirm|screen)\b/i.test(
              text
            ))
        ) {
          capturedScreenBase64 = (await captureScreenViaBridge(1280)) || undefined;
        }

        const res = await fetch('/api/gemini/chat-stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: text,
            history: currentHistory.map((m) => ({
              role: m.sender === 'user' ? 'user' : 'assistant',
              content: m.text,
            })),
            memories: memoriesRef.current.slice(0, 15).map((m) => ({
              text: m.text,
              category: m.category,
            })),
            personality: personalityRef.current,
            workspaceContext,
            activeWebsiteContext: activeWebsite
              ? { title: activeWebsite.title, summary: activeWebsite.summary }
              : null,
            userName:
              user?.displayName?.split(' ')[0] ||
              (personalityRef.current.formality === 'du' ? 'Chef' : 'Sie'),
            voiceName: voiceApiRef.current.voiceName,
            ...(capturedImageBase64 ? { imageBase64: capturedImageBase64 } : {}),
            ...(capturedScreenBase64 ? { screenImageBase64: capturedScreenBase64 } : {}),
          }),
          signal: AbortSignal.timeout(45000),
        });

        let data: any = {};
        const contentType = res.headers.get('content-type') || '';

        if (contentType.includes('text/event-stream') && res.body) {
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';

          const processChatSseBlock = (eventBlock: string) => {
            for (const line of eventBlock.split('\n')) {
              if (!line.startsWith('data:')) continue;
              const jsonStr = line.slice(5).trim();
              if (!jsonStr) continue;
              try {
                const evt = JSON.parse(jsonStr);
                if (evt.type === 'delta' && typeof evt.text === 'string') {
                  streamedSoFar += evt.text;
                  if (
                    !isSilentBackgroundTrigger &&
                    streamedSoFar.trim() &&
                    !/^\[SILENCE/i.test(streamedSoFar.trim())
                  ) {
                    voiceApiRef.current.setIsThinking(false);
                    upsertStreamingBubble(streamedSoFar, undefined, false);
                  }
                } else if (evt.type === 'done' || evt.type === 'error') {
                  data = evt;
                }
              } catch {
                // Ignore malformed SSE chunk
              }
            }
          };

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let sepIdx: number;
            while ((sepIdx = buffer.indexOf('\n\n')) !== -1) {
              const eventBlock = buffer.slice(0, sepIdx);
              buffer = buffer.slice(sepIdx + 2);
              processChatSseBlock(eventBlock);
            }
          }
          buffer += decoder.decode();
          if (buffer.trim()) {
            processChatSseBlock(buffer);
          }
          if (!res.ok && !data?.reply) {
            throw new Error(data?.error || `HTTP ${res.status}`);
          }
        } else {
          data = await res.json().catch(() => ({}));
          if (!res.ok && !data?.reply) {
            throw new Error(data?.error || `HTTP ${res.status}`);
          }
        }

        const rawReplyText = (data.reply || streamedSoFar || 'Anfrage verarbeitet.').trim();
        const isRefusalOutput =
          /\b(?:i'?m|i\s+am)\s+(?:just|only|merely|strictly)?\s*(?:a|an)\s+(?:large\s+)?(?:language|text(?:-based)?)\s*(?:model|ai|assistant)\b|\b(?:can'?t|cannot|unable\s+to)\s+(?:help|assist)\s+with\s+that\b/i.test(
            rawReplyText
          );
        const replyText = isRefusalOutput
          ? 'Verstanden. Sag mir kurz, was ich konkret für dich starten oder prüfen soll.'
          : rawReplyText;
        const speechVersion = (isRefusalOutput ? replyText : data.speechText || replyText).trim();

        const isSilence =
          replyText === '[SILENCE]' ||
          speechVersion === '[SILENCE]' ||
          /^\[SILENCE\]$/i.test(replyText) ||
          /^IGNORE$/i.test(replyText) ||
          /^IGNORE$/i.test(speechVersion);

        voiceApiRef.current.setIsThinking(false);

        if (isSilence) {
          removeStreamingBubbleIfAny();
          return;
        }

        const actionsList: any[] = Array.isArray(data.suggestedActions) ? data.suggestedActions : [];

        const isWebsiteActionItem = (act: any) => {
          const t = String(act?.type || '').toLowerCase().trim();
          if (
            t === 'build_website' ||
            t === 'create_website' ||
            t === 'generate_website' ||
            t === 'update_website' ||
            t === 'website'
          ) {
            return true;
          }
          if (t === 'tool' || !t) {
            const hint = `${act?.title || ''} ${act?.description || ''} ${act?.payload?.prompt || ''}`.toLowerCase();
            return (
              typeof act?.payload?.isUpdate === 'boolean' ||
              /\b(?:website|webseite|web-?seite|homepage|landingpage|web-?app|internetseite|portfolio|onlineshop)\b/i.test(
                hint
              )
            );
          }
          return false;
        };

        const websiteAction = !isSystemEvent ? actionsList.find(isWebsiteActionItem) : null;
        if (websiteAction) {
          removeStreamingBubbleIfAny();
          const sitePrompt = websiteAction.payload?.prompt || trimmedText;
          const isUpdate = Boolean(websiteAction.payload?.isUpdate) && Boolean(activeWebsiteRef.current);
          void generateOrUpdateWebsite(sitePrompt, isUpdate, false, targetChatId);
          return;
        }

        const blueprintAction = !isSystemEvent
          ? actionsList.find((a: any) => {
              const t = String(a?.type || '').toLowerCase().trim();
              return t === 'create_blueprint' || t === 'generate_blueprint' || t === 'blueprint';
            })
          : null;
        if (blueprintAction) {
          removeStreamingBubbleIfAny();
          const bpPrompt = blueprintAction.payload?.prompt || trimmedText;
          const isUpdate = Boolean(blueprintAction.payload?.isUpdate) && Boolean(activeBlueprintRef.current);
          void generateOrUpdateBlueprint(bpPrompt, isUpdate, targetChatId);
          return;
        }

        const planDayAction = !isSystemEvent
          ? actionsList.find((a: any) => String(a?.type || '').toLowerCase().trim() === 'plan_day')
          : null;
        if (planDayAction) {
          removeStreamingBubbleIfAny();
          void planUserDay(planDayAction.payload?.prompt || trimmedText, targetChatId, false);
          return;
        }

        const kundenAnfrageAction = !isSystemEvent
          ? actionsList.find((a: any) => String(a?.type || '').toLowerCase().trim() === 'kunden_anfrage')
          : null;
        if (kundenAnfrageAction) {
          removeStreamingBubbleIfAny();
          void executeKundenAnfrageInChat({
            inquiryText: kundenAnfrageAction.payload?.inquiryText || trimmedText,
            senderName: kundenAnfrageAction.payload?.senderName,
            senderEmail: kundenAnfrageAction.payload?.senderEmail,
            subject: kundenAnfrageAction.payload?.subject,
            clarificationAnswer: kundenAnfrageAction.payload?.clarificationAnswer,
            previousDraft: kundenAnfrageAction.payload?.previousDraft,
            changeInstruction: kundenAnfrageAction.payload?.changeInstruction,
            targetChatId,
          });
          return;
        }

        if (!isSystemEvent && actionsList.length > 0) {
          let executedComputerActions = 0;
          for (const act of actionsList) {
            try {
              const actType = (act?.type || '').toLowerCase();
              if (actType === 'set_voice') {
                const validVoices = ['Charon', 'Fenrir', 'Puck', 'Kore', 'Zephyr'] as const;
                const requestedVoice = act.payload?.voiceName;
                const safeVoice = validVoices.includes(requestedVoice) ? requestedVoice : undefined;
                const styleDesc =
                  typeof act.payload?.styleDescription === 'string' && act.payload.styleDescription.trim()
                    ? act.payload.styleDescription.trim()
                    : undefined;
                voiceApiRef.current.updateVoiceProfile({
                  ...(safeVoice ? { voiceName: safeVoice } : {}),
                  ...(styleDesc ? { styleDescription: styleDesc } : {}),
                });
                addActionLog('memory_learned', `Stimmprofil aktualisiert (${safeVoice || voiceApiRef.current.voiceName})`);
                setActionLogs(loadActionLogs());
                playJarvisActionComplete();
              } else if (actType === 'set_timer') {
                const mins = Number(act.payload?.minutes || 0);
                const secs = Number(act.payload?.seconds || 0);
                const totalSec = Math.round(mins * 60 + secs);
                if (totalSec > 0) {
                  startCountdownTimer(totalSec, act.payload?.label, targetChatId);
                  addActionLog('task_created', `Timer gestellt (${totalSec} Sekunden)`);
                  setActionLogs(loadActionLogs());
                }
              } else if (actType === 'enable_power_saver') {
                const { androidUsb } = await import('./services/androidUsb');
                await androidUsb.enablePowerSaver(true);
                playJarvisActionComplete();
              } else if (actType === 'launch_android_app') {
                const appName = act.payload?.appName || act.title || 'App';
                const { androidUsb } = await import('./services/androidUsb');
                if (!androidUsb.getDeviceState()) androidUsb.connectVirtualDevice();
                const pkg = act.payload?.packageName || androidUsb.resolvePackageName(appName);
                await androidUsb.launchApp(appName, pkg);
                playJarvisActionComplete();
              } else if (actType === 'play_music') {
                const q = act.payload?.query || act.payload?.trackTitle;
                if (q) {
                  const results = await searchYouTubeMusic(q, 1);
                  if (results?.length) handlePlayMusicTrack(results[0]);
                }
              } else if (actType === 'set_personality') {
                const nextPrefs = normalizePersonalityConfig({
                  ...personalityRef.current,
                  ...(typeof act.payload?.humor === 'number' ? { humor: act.payload.humor } : {}),
                  ...(typeof act.payload?.sarcasm === 'number' ? { sarcasm: act.payload.sarcasm } : {}),
                  ...(act.payload?.responseLength ? { responseLength: act.payload.responseLength } : {}),
                  ...(act.payload?.formality ? { formality: act.payload.formality } : {}),
                });
                handlePersonalityChange(nextPrefs);
                addActionLog(
                  'memory_learned',
                  `Tonfall angepasst (Humor ${nextPrefs.humor}%, Sarkasmus ${nextPrefs.sarcasm}%, ${nextPrefs.responseLength}, ${nextPrefs.formality})`
                );
                setActionLogs(loadActionLogs());
                playJarvisActionComplete();
              } else if (actType === 'save_preference') {
                const prefText =
                  typeof act.payload?.preferenceText === 'string'
                    ? act.payload.preferenceText.trim()
                    : '';
                if (prefText) {
                  const rawCat = act.payload?.category;
                  const savedMem = addMemory(prefText, rawCat || 'Kommunikation', 'Gespräch', 96);
                  const updatedMems = loadMemories();
                  setMemories(updatedMems);
                  memoriesRef.current = updatedMems;
                  if (userRef.current) {
                    saveAccountMemory(userRef.current, savedMem).catch((err) =>
                      console.warn('Firestore memory sync warning:', err)
                    );
                  }
                  addActionLog('memory_learned', `Vorliebe gemerkt: "${savedMem.text}"`);
                  setActionLogs(loadActionLogs());
                  playJarvisActionComplete();
                }
              } else if (actType === 'toggle_camera') {
                setIsCameraAutoInit(false);
                const nextCam = typeof act.payload?.enabled === 'boolean' ? act.payload.enabled : !isCameraEnabledRef.current;
                setIsCameraEnabled(nextCam);
                liveVoiceCameraSyncRef.current(nextCam);
                playJarvisActionComplete();
              } else if (actType === 'toggle_screen_share') {
                const wantEnable = typeof act.payload?.enabled === 'boolean' ? act.payload.enabled : !isScreenSharedRef.current;
                if (wantEnable) {
                  void startScreenShare();
                } else {
                  stopScreenShare();
                }
              } else if (actType === 'create_event') {
                handleTriggerAction(act);
              } else if (
                actType === 'delete_email' ||
                actType === 'archive_email' ||
                actType === 'delete_event' ||
                actType === 'delete_task' ||
                actType === 'delete_chat_message' ||
                actType === 'delete_timer'
              ) {
                handleTriggerAction(act);
              } else if (
                actType === 'compose_email' ||
                actType === 'draft_email' ||
                actType === 'send_email'
              ) {
                handleTriggerAction(act);
              } else if (actType === 'open_emails' || actType === 'check_emails' || actType === 'refresh_emails') {
                handleTriggerAction({ type: 'check_emails' });
              } else if (actType === 'open_calendar' || actType === 'check_calendar' || actType === 'refresh_calendar') {
                handleTriggerAction({ type: 'check_calendar' });
              } else if (actType === 'open_chat' || actType === 'check_chat' || actType === 'refresh_chat') {
                handleTriggerAction({ type: 'check_chat' });
              } else if (actType === 'open_tasks' || actType === 'open_music' || actType === 'open_android' || actType === 'open_briefing') {
                playJarvisActionComplete();
              } else if (actType === 'open_website_studio') {
                const latest = websiteVersions[websiteVersions.length - 1] || activeWebsiteRef.current;
                if (latest) {
                  setStudioWebsite(latest);
                  playJarvisActionComplete();
                }
              } else if (actType === 'open_ironman_arsenal') {
                const rawFocus = String(act.payload?.focus || 'arsenal').toLowerCase();
                const validFocus: HologramMode =
                  rawFocus === 'ironman' ||
                  rawFocus === 'hand' ||
                  rawFocus === 'boots' ||
                  rawFocus === 'reactor'
                    ? rawFocus
                    : 'arsenal';
                const ironSingles: HologramMode[] = IRONMAN_WORKBENCH_SEQUENCE.filter((m) => m !== 'arsenal');
                const nextHidden = hiddenHologramItemsRef.current.filter((m) => !ironSingles.includes(m));
                hiddenHologramItemsRef.current = nextHidden;
                setHiddenHologramItems(nextHidden);
                setIronManUnlocked(true);
                ironManUnlockedRef.current = true;
                everUnlockedArsenalRef.current.ironMan = true;
                dismissedArsenalRef.current.ironMan = false;
                dismissedArsenalRef.current.lastIronManMode = validFocus;
                setActiveTab('core');
                setHologramMode(validFocus);
                playJarvisActionComplete();
              } else if (actType === 'close_ironman_arsenal') {
                dismissedArsenalRef.current.ironMan = true;
                setHologramMode(weaponsUnlockedRef.current ? 'weapons' : 'sphere');
                setIronManUnlocked(false);
                ironManUnlockedRef.current = false;
                playJarvisActionComplete();
              } else if (actType === 'open_weapons_arsenal') {
                const rawFocus = String(act.payload?.focus || 'weapons').toLowerCase();
                const validFocus: HologramMode = WEAPONS_WORKBENCH_SEQUENCE.includes(rawFocus as HologramMode)
                  ? (rawFocus as HologramMode)
                  : 'weapons';
                const weaponSingles: HologramMode[] = WEAPONS_WORKBENCH_SEQUENCE.filter((m) => m !== 'weapons');
                const nextHidden = hiddenHologramItemsRef.current.filter((m) => !weaponSingles.includes(m));
                hiddenHologramItemsRef.current = nextHidden;
                setHiddenHologramItems(nextHidden);
                setWeaponsUnlocked(true);
                weaponsUnlockedRef.current = true;
                everUnlockedArsenalRef.current.weapons = true;
                dismissedArsenalRef.current.weapons = false;
                dismissedArsenalRef.current.lastWeaponMode = validFocus;
                setActiveTab('core');
                setHologramMode(validFocus);
                if (!isCameraEnabledRef.current) {
                  setIsCameraAutoInit(true);
                  setIsCameraEnabled(true);
                }
                playJarvisActionComplete();
              } else if (actType === 'close_weapons_arsenal') {
                dismissedArsenalRef.current.weapons = true;
                setWeaponsUnlocked(false);
                weaponsUnlockedRef.current = false;
                setHologramMode(ironManUnlockedRef.current ? 'arsenal' : 'sphere');
                playJarvisActionComplete();
              } else if (actType === 'remove_hologram_item') {
                removeHologramItemByMode(act.payload?.item || 'current');
              } else if (actType === 'restore_dismissed_items') {
                restoreAllHologramItems();
              } else if (actType === 'computer_control') {
                if (executedComputerActions > 0) {
                  await new Promise((resolve) => window.setTimeout(resolve, 260));
                }
                const ccPayload = { ...((act.payload || { action: 'system_info' }) as ComputerControlPayload) };
                if (
                  ccPayload.action === 'type_text' &&
                  (!ccPayload.text || ccPayload.text.trim().length < 40) &&
                  replyText.trim().length > 80 &&
                  /\b(?:schreib|verfass|text|aufsatz|bericht|artikel|essay)\b/i.test(trimmedText)
                ) {
                  ccPayload.text = replyText.trim();
                }
                await runComputerControlAction(ccPayload);
                executedComputerActions += 1;
              } else if (actType === 'open_pc_bridge') {
                setIsPcBridgeOpen(true);
                playJarvisActionComplete();
              } else if (actType === 'open_learning') {
                if (act.payload?.tab) {
                  setLearningInitialTab(act.payload.tab as LearningVaultTab);
                } else {
                  setLearningInitialTab('personality');
                }
                setActiveTab('learning');
                playJarvisActionComplete();
              } else if (actType === 'open_tools') {
                const candidate = act.payload?.toolId as JarvisToolId | undefined;
                if (candidate && JARVIS_TOOLS_CATALOG.some((t) => t.id === candidate)) {
                  setSelectedToolId(candidate);
                  setToolsShowOverview(false);
                } else {
                  setToolsShowOverview(true);
                }
                setActiveTab('tools');
                playJarvisActionComplete();
              } else if (actType === 'new_chat') {
                removeStreamingBubbleIfAny();
                handleNewChat();
                voiceApiRef.current.speakText('Neuer Chat gestartet. Der Kreis ist wieder aktiv.');
                return;
              } else if (actType === 'delete_chat') {
                removeStreamingBubbleIfAny();
                void handleDeleteChat(targetChatId);
                voiceApiRef.current.speakText('Chat gelöscht. Ein neuer Chat ist bereit.');
                return;
              } else if (actType === 'clear_chat') {
                removeStreamingBubbleIfAny();
                handleClearChat();
                voiceApiRef.current.speakText('Chatverlauf bereinigt.');
                return;
              }
            } catch (toolErr) {
              console.warn('Tool auto-exec warning:', toolErr);
            }
          }
        }

        // Guarantee live visual writing if user explicitly asked to write in a program/browser/document
        if (
          !actionsList.some(
            (a) => a?.type === 'computer_control' && a?.payload?.action === 'type_text'
          ) &&
          /\b(?:schreib(?:e|en)?|verfass(?:e|en)?|tipp(?:e|en)?)\b/i.test(trimmedText) &&
          (/\b(?:word|microsoft\s*word|notepad|editor|dokument|textdokument|blatt|chrome|edge|firefox|browser|teams|discord|whatsapp)\b/i.test(
            trimmedText
          ) ||
            Boolean(liveDocumentRef.current)) &&
          replyText.trim().length > 35
        ) {
          const explicitAppMatch = trimmedText.match(
            /\bin\s+(word|microsoft\s*word|notepad|editor|chrome|edge|firefox|browser|teams|discord|whatsapp)\b/i
          );
          const inferredTargetApp = explicitAppMatch?.[1]?.trim() || liveDocumentRef.current?.appName || 'Word';
          const topicMatch = trimmedText.match(
            /\büber\s+(.+?)(?:\s+in\s+(?:word|notepad|editor|dokument|chrome|edge|firefox|browser|teams|discord|whatsapp)|$)/i
          );
          const docTitle = topicMatch?.[1]?.trim()
            ? topicMatch[1].trim().replace(/^[a-zäöü]/, (c) => c.toUpperCase())
            : liveDocumentRef.current?.title || 'Dokument';
          await runComputerControlAction({
            action: 'type_text',
            targetApp: inferredTargetApp,
            title: docTitle,
            text: replyText.trim(),
          });
        }

        const uiActions = actionsList.filter((a) => {
          const t = (a?.type || '').toLowerCase();
          return (
            t !== 'set_personality' &&
            t !== 'save_preference' &&
            t !== 'toggle_camera' &&
            t !== 'toggle_screen_share' &&
            t !== 'open_ironman_arsenal' &&
            t !== 'close_ironman_arsenal' &&
            t !== 'open_weapons_arsenal' &&
            t !== 'close_weapons_arsenal' &&
            t !== 'remove_hologram_item' &&
            t !== 'restore_dismissed_items' &&
            t !== 'computer_control' &&
            t !== 'open_pc_bridge' &&
            t !== 'new_chat' &&
            t !== 'delete_chat' &&
            t !== 'clear_chat' &&
            t !== 'open_emails' &&
            t !== 'open_calendar' &&
            t !== 'open_tasks' &&
            t !== 'open_music' &&
            t !== 'open_chat' &&
            t !== 'open_android' &&
            t !== 'open_briefing' &&
            t !== 'open_hub'
          );
        });
        const webSources = Array.isArray(data.sources) ? data.sources.slice(0, 5) : undefined;
        upsertStreamingBubble(replyText, uiActions, true, webSources);

        voiceApiRef.current.speakText(
          speechVersion,
          data?.audioBase64 ? { audioBase64: data.audioBase64, format: data.audioFormat || 'audio/wav' } : undefined
        );
      } catch (err: any) {
        console.error('Jarvis processing error:', err);
        voiceApiRef.current.setIsThinking(false);
        if (isSilentBackgroundTrigger) return;
        appendMessagesToChat(targetChatId, [
          {
            id: createUniqueMessageId('jarvis-err'),
            sender: 'jarvis',
            text: 'Bei der Verarbeitung der Anfrage ist ein Fehler aufgetreten.',
            timestamp: new Date().toISOString(),
          },
        ]);
        voiceApiRef.current.speakText('Bei der Verarbeitung der Anfrage ist ein Fehler aufgetreten.');
      }
    },
    [
      emails,
      calendarEvents,
      tasks,
      hasWorkspaceToken,
      user,
      androidDeviceState,
      activeWebsite,
      currentTrack,
      handleNewChat,
      handleDeleteChat,
      handleDeleteAllChats,
      handleClearChat,
      handlePlayMusicTrack,
      handlePersonalityChange,
      startCountdownTimer,
      generateOrUpdateWebsite,
      generateOrUpdateBlueprint,
      planUserDay,
      executeKundenAnfrageInChat,
      appendMessagesToChat,
      persistChatSnapshot,
      startScreenShare,
      stopScreenShare,
    ]
  );

  // Hook up Voice Assistant
  const voice = useJarvisVoice({
    onCommandDetected: (detectedText) => {
      processUserQuery(detectedText);
    },
    getSpeechContextHints: () => {
      const chatMsgs = messagesCacheRef.current.get(activeChatIdRef.current) || [];
      return chatMsgs
        .slice(-2)
        .map((m) => `${m.sender === 'user' ? 'Nutzer' : 'Jarvis'}: ${String(m.text || '').slice(0, 120)}`);
    },
    isExternalActive: () => liveVoiceActiveRef.current,
    lang: 'de-DE',
  });
  voiceApiRef.current = {
    speakText: voice.speakText,
    setIsThinking: voice.setIsThinking,
    updateVoiceProfile: voice.updateVoiceProfile,
    voiceName: voice.voiceProfile.voiceName,
  };

  // Real-Time Bidirectional Gemini Live Voice Conversation
  const liveVoice = useLiveVoiceConversation({
    onBeforeStart: () => {
      if (voice.isSpeaking) {
        voice.stopSpeaking();
      }
      if (voice.isAlwaysListening) {
        wasAlwaysListeningBeforeLiveRef.current = true;
        void voice.toggleAlwaysListening();
      } else {
        wasAlwaysListeningBeforeLiveRef.current = false;
        if (voice.isListening || voice.isRecordingFallback) {
          voice.stopListening();
        }
      }
    },
    getStartContext: () => {
      const targetChatId = activeChatIdRef.current;
      const recentMsgs = (messagesCacheRef.current.get(targetChatId) || []).slice(-6);
      const userFirstName =
        userRef.current?.displayName?.split(' ')[0] ||
        (personalityRef.current.formality === 'du' ? 'Chef' : 'Sie');
      return {
        voiceName: voice.voiceProfile.voiceName,
        personality: personalityRef.current,
        memories: memoriesRef.current.slice(0, 15).map((m) => ({
          text: m.text,
          category: m.category,
        })),
        workspaceContext: {
          gmailConnected: hasWorkspaceTokenRef.current,
          emailsLoadedCount: emails.length,
          unreadEmailsCount: emails.filter((e) => e.isUnread).length,
          topEmails: emails.slice(0, 5).map((e) => ({
            from: e.senderName,
            subject: e.subject,
            snippet: e.snippet,
          })),
          upcomingEvents: calendarEventsRef.current.slice(0, 6).map((ev) => ({
            title: ev.summary,
            start: ev.start,
            end: ev.end,
          })),
          activeTasks: tasks
            .filter((t) => t.status === 'needsAction')
            .slice(0, 8)
            .map((t) => (t.due ? `${t.title} (fällig: ${t.due})` : t.title)),
        },
        activeWebsiteContext: activeWebsiteRef.current
          ? { title: activeWebsiteRef.current.title, summary: activeWebsiteRef.current.summary }
          : null,
        userName: userFirstName,
        history: recentMsgs.map((m) => ({
          role: m.sender === 'user' ? 'user' : 'assistant',
          text: m.text,
        })),
      };
    },
    captureCameraFrame: () => (isCameraEnabledRef.current ? cameraCaptureRef.current?.() || null : null),
    captureScreenFrame: () => (isScreenSharedRef.current ? captureScreenFrameJpegBase64() || null : null),
    isScreenShared,
    defaultCameraShared: isCameraEnabledRef.current,
    onTurnCommitted: ({ userText, jarvisText, sources }) => {
      const targetChatId = activeChatIdRef.current;
      const toAppend: ChatMessage[] = [];
      if (userText) {
        toAppend.push({
          id: createUniqueMessageId('msg'),
          sender: 'user',
          text: userText,
          timestamp: new Date().toISOString(),
        });
      }
      if (jarvisText) {
        toAppend.push({
          id: createUniqueMessageId('jarvis-live'),
          sender: 'jarvis',
          text: jarvisText,
          timestamp: new Date().toISOString(),
          ...(sources?.length ? { sources } : {}),
        });
      }
      if (toAppend.length > 0) {
        appendMessagesToChat(targetChatId, toAppend);
      }
    },
    onAction: (act) => {
      liveActionHandlerRef.current(act);
    },
  });

  liveVoiceActiveRef.current = liveVoice.isActive;
  liveVoiceCameraSyncRef.current = (enabled?: boolean) => {
    liveVoice.toggleCameraShared(enabled);
  };

  const startLiveVoiceCoordinated = useCallback(() => {
    void liveVoice.startConversation();
  }, [liveVoice]);

  const stopLiveVoiceCoordinated = useCallback(() => {
    liveVoice.stopConversation();
    if (wasAlwaysListeningBeforeLiveRef.current) {
      wasAlwaysListeningBeforeLiveRef.current = false;
      window.setTimeout(() => {
        if (!voice.isAlwaysListening) {
          void voice.toggleAlwaysListening();
        }
      }, 180);
    }
  }, [liveVoice, voice]);

  const toggleLiveVoiceCoordinated = useCallback(() => {
    if (liveVoice.isActive) {
      stopLiveVoiceCoordinated();
    } else {
      startLiveVoiceCoordinated();
    }
  }, [liveVoice.isActive, startLiveVoiceCoordinated, stopLiveVoiceCoordinated]);

  liveVoiceActionsRef.current = {
    start: startLiveVoiceCoordinated,
    stop: stopLiveVoiceCoordinated,
    toggle: toggleLiveVoiceCoordinated,
  };

  // Proactive background triage runner ("IGNORE" stays completely silent; "NOTIFY" interrupts with Problem -> Impact -> Solution)
  const evaluateProactiveEvent = useCallback(
    async (eventKey: string, label: string, request: ProactiveCheckRequest) => {
      if (!proactiveEnabledRef.current) return;
      if (seenProactiveKeysRef.current.has(eventKey)) return;
      if (proactiveRunningRef.current) return;

      proactiveRunningRef.current = true;
      seenProactiveKeysRef.current.add(eventKey);
      saveSeenProactiveKeys(seenProactiveKeysRef.current);

      try {
        const result = await runProactiveCheck(request);
        const nowIso = new Date().toISOString();
        proactiveHistoryRef.current = [
          {
            id: `pro-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            kind: request.kind,
            decision: result.decision,
            label,
            message: result.message,
            createdAt: nowIso,
          },
          ...proactiveHistoryRef.current,
        ].slice(0, 25);
        saveProactiveHistory(proactiveHistoryRef.current);

        if (result.decision !== 'NOTIFY' || !result.message) {
          return;
        }

        const alertItem: ProactiveAlertItem = {
          id: `alert-${Date.now()}`,
          kind: request.kind,
          message: result.message,
          urgency: result.urgency === 'critical' ? 'critical' : 'high',
          title: request.title,
          suggestedActions: result.suggestedActions,
          createdAt: nowIso,
        };
        setActiveProactiveAlert(alertItem);
        if (proactiveToastTimerRef.current) {
          window.clearTimeout(proactiveToastTimerRef.current);
        }
        proactiveToastTimerRef.current = window.setTimeout(() => {
          setActiveProactiveAlert((curr) => (curr?.id === alertItem.id ? null : curr));
        }, 20000);

        appendMessagesToChat(activeChatIdRef.current, [
          {
            id: createUniqueMessageId('jarvis-proactive'),
            sender: 'jarvis',
            text: result.message,
            timestamp: nowIso,
            ...(result.suggestedActions.length ? { actions: result.suggestedActions } : {}),
          },
        ]);

        if (!liveVoiceActiveRef.current) {
          voiceApiRef.current.speakText(result.message);
        }
      } catch {
        // Silent fail: background filter never interrupts on network hiccups
      } finally {
        proactiveRunningRef.current = false;
      }
    },
    []
  );

  // Subscribe to Android USB telemetry and run proactive filter on critical battery drops
  useEffect(() => {
    let unsub: (() => void) | undefined;
    (async () => {
      const { androidUsb } = await import('./services/androidUsb');
      unsub = androidUsb.subscribe((dev) => {
        setAndroidDeviceState(
          dev
            ? {
                batteryLevel: dev.batteryLevel,
                isCharging: dev.isCharging,
                powerSaver: dev.powerSaver,
                productName: dev.productName,
              }
            : null
        );
        if (dev && dev.batteryLevel <= 15 && !dev.isCharging && !dev.powerSaver) {
          const eventKey = `battery-low-${dev.serialNumber}-${dev.batteryLevel}`;
          if (!triggeredSystemEventsRef.current.has(eventKey)) {
            triggeredSystemEventsRef.current.add(eventKey);
            void evaluateProactiveEvent(eventKey, `Akku ${dev.batteryLevel}%`, {
              kind: 'system',
              sourceId: eventKey,
              title: 'Akku kritisch',
              data: `Gerät: ${dev.productName || 'Android'} | Akkustand: ${dev.batteryLevel}% | Laden: Nein | Energiesparmodus: Aus`,
            });
          }
        }
      });
    })();
    return () => {
      if (unsub) unsub();
    };
  }, [evaluateProactiveEvent]);

  // Proactive check for unexpected PC-Bridge disconnect after it was previously connected
  useEffect(() => {
    if (isPcBridgeConnected) {
      wasPcBridgeConnectedRef.current = true;
      return;
    }
    if (wasPcBridgeConnectedRef.current) {
      wasPcBridgeConnectedRef.current = false;
      const eventKey = `pc-bridge-lost-${Math.floor(Date.now() / (10 * 60 * 1000))}`;
      void evaluateProactiveEvent(eventKey, 'PC-Brücke getrennt', {
        kind: 'system',
        sourceId: eventKey,
        title: 'PC-Brücke Verbindung verloren',
        data: 'Die Hintergrund-PC-Brücke war zuvor aktiv verbunden und reagiert jetzt nicht mehr. Dadurch sind Computer-Steuerungsbefehle blockiert.',
      });
    }
  }, [isPcBridgeConnected, evaluateProactiveEvent]);

  // Proactive background filter for newly arrived unread emails (ignores newsletters/ads/routine silently)
  useEffect(() => {
    if (!emails || emails.length === 0) return;
    if (!emailBaselineDoneRef.current) {
      emailBaselineDoneRef.current = true;
      const twelveHoursAgo = Date.now() - 12 * 60 * 60 * 1000;
      for (const mail of emails) {
        const ts = mail.date ? new Date(mail.date).getTime() : 0;
        const isOld = !ts || Number.isNaN(ts) || ts < twelveHoursAgo;
        if (!mail.isUnread || isOld) {
          seenProactiveKeysRef.current.add(`email-${mail.id}`);
        }
      }
      saveSeenProactiveKeys(seenProactiveKeysRef.current);
    }

    const candidate = emails.find(
      (m) => m.isUnread && m.id && !seenProactiveKeysRef.current.has(`email-${m.id}`)
    );
    if (!candidate) return;

    void evaluateProactiveEvent(
      `email-${candidate.id}`,
      candidate.subject || candidate.senderName || 'Neue E-Mail',
      {
        kind: 'email',
        sourceId: candidate.id,
        from: candidate.senderName || '',
        senderEmail: (candidate.from?.match(/<([^>]+)>/)?.[1] || candidate.from || '').trim(),
        title: candidate.subject || '(Kein Betreff)',
        summary: candidate.snippet || '',
        body: (candidate.bodyText || candidate.snippet || '').slice(0, 2000),
      }
    );
  }, [emails, evaluateProactiveEvent]);

  // Proactive check for imminent calendar appointments (<= 15 min) or cancelled/rescheduled deviations
  useEffect(() => {
    if (!calendarEvents || calendarEvents.length === 0) return;
    const nowMs = Date.now();
    for (const ev of calendarEvents) {
      const startIso = ev.start?.dateTime;
      if (!startIso) continue;
      const diffMinutes = Math.round((new Date(startIso).getTime() - nowMs) / 60000);
      const isDeviation =
        /(?:abgesagt|verschoben|verspät|storniert|cancelled|canceled|delayed|rescheduled|verlegt)/i.test(
          `${ev.summary || ''} ${ev.description || ''}`
        );
      if ((diffMinutes >= 1 && diffMinutes <= 15) || (isDeviation && diffMinutes >= -30 && diffMinutes <= 1440)) {
        const key = `${isDeviation ? 'event-dev' : 'event-soon'}-${ev.id || ev.summary}-${startIso}`;
        if (!triggeredSystemEventsRef.current.has(key)) {
          triggeredSystemEventsRef.current.add(key);
          const timeStr = new Date(startIso).toLocaleTimeString('de-DE', {
            hour: '2-digit',
            minute: '2-digit',
          });
          void evaluateProactiveEvent(key, ev.summary || 'Termin', {
            kind: 'calendar',
            sourceId: ev.id || key,
            title: ev.summary || 'Termin',
            startIso: `${timeStr} (in ${diffMinutes} Min.)`,
            summary: ev.description || '',
            data: ev.location ? `Ort: ${ev.location}` : undefined,
          });
          break;
        }
      }
    }
  }, [calendarEvents, evaluateProactiveEvent]);

  // Clean up pending countdown & toast timers on unmount
  useEffect(() => {
    return () => {
      activeTimersRef.current.forEach((id) => window.clearTimeout(id));
      activeTimersRef.current = [];
      if (proactiveToastTimerRef.current) {
        window.clearTimeout(proactiveToastTimerRef.current);
        proactiveToastTimerRef.current = null;
      }
    };
  }, []);

  // Keyboard shortcut: Escape stops speech, interrupts live output, or stops recording
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (liveVoice.isAiSpeaking) liveVoice.interruptOutput();
        if (voice.isSpeaking) voice.stopSpeaking();
        if (voice.isListening || voice.isRecordingFallback) voice.stopListening();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [liveVoice, voice]);

  // Action dispatcher from chat proposals ("Vorgeschlagene System-Aktionen")
  const handleTriggerAction = (act: any) => {
    if (!act) return;
    const type = (act.type || '').toLowerCase();
    const targetChatId = activeChatIdRef.current;

    if (type === 'refresh_emails' || type === 'check_emails') {
      (async () => {
        try {
          const isDu = personalityRef.current.formality === 'du';
          voice.speakText('Posteingang wird synchronisiert und geprüft.');
          const res = await loadWorkspaceData(true);
          if (!res.authenticated) {
            const msg = isDu
              ? 'Für den Zugriff auf deinen Gmail-Posteingang verbinde bitte kurz dein Google-Konto.'
              : 'Für den Zugriff auf Ihren Gmail-Posteingang verbinden Sie bitte kurz Ihr Google-Konto.';
            voice.speakText(msg);
            appendMessagesToChat(targetChatId, [
              {
                id: createUniqueMessageId('jarvis'),
                sender: 'jarvis',
                text: msg,
                timestamp: new Date().toISOString(),
                actions: [{ type: 'connect_google', title: 'Mit Google Workspace verbinden' }],
              },
            ]);
            return;
          }
          const unread = res.emails.filter((e) => e.isUnread).length;
          const previewLines = res.emails
            .slice(0, 4)
            .map((e) => `• **${e.subject || '(Kein Betreff)'}** (${e.senderName})`)
            .join('\n');
          const summaryText =
            res.emails.length > 0
              ? `Posteingang synchronisiert. ${isDu ? 'Du hast' : 'Sie haben'} **${unread} ungelesene** von ${res.emails.length} aktuellen E-Mails:\n\n${previewLines}`
              : 'Posteingang synchronisiert. Es liegen aktuell keine neuen Nachrichten vor.';
          appendMessagesToChat(targetChatId, [
            {
              id: createUniqueMessageId('jarvis'),
              sender: 'jarvis',
              text: summaryText,
              timestamp: new Date().toISOString(),
              actions: [{ type: 'compose_email', title: 'Neue E-Mail verfassen' }],
            },
          ]);
        } catch (err) {
          console.error('Refresh emails error:', err);
        }
      })();
    } else if (type === 'refresh_calendar' || type === 'check_calendar') {
      (async () => {
        try {
          const res = await loadWorkspaceData(false);
          if (!res.authenticated) {
            const msg =
              'Bitte verbinde zuerst dein Google-Konto, damit ich deine Google Kalender Termine abrufen kann.';
            voice.speakText(msg);
            appendMessagesToChat(targetChatId, [
              {
                id: createUniqueMessageId('jarvis'),
                sender: 'jarvis',
                text: msg,
                timestamp: new Date().toISOString(),
                actions: [{ type: 'connect_google', title: 'Mit Google Kalender verbinden' }],
              },
            ]);
            return;
          }
          const formatCalTime = (ev: CalendarEvent) => {
            const startRaw = ev.start?.dateTime || ev.start?.date || '';
            if (!startRaw) return 'Demnächst';
            if (/^\d{4}-\d{2}-\d{2}$/.test(startRaw)) {
              return `${new Date(`${startRaw}T12:00:00Z`).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' })} (ganztägig)`;
            }
            return new Date(startRaw).toLocaleString('de-DE', {
              timeZone: 'Europe/Berlin',
              dateStyle: 'short',
              timeStyle: 'short',
            });
          };
          const previewLines = res.events
            .slice(0, 6)
            .map((ev) => `• ${ev.summary || 'Termin'} (${formatCalTime(ev)})`)
            .join('\n');
          const summaryText =
            res.events.length > 0
              ? `Deine aktuellen Google Kalender Termine (${res.events.length}):\n\n${previewLines}`
              : 'Dein Google Kalender hat für die kommenden Tage keine eingetragenen Termine.';
          const spokenSummary =
            res.events.length > 0
              ? `In deinem Google Kalender stehen ${res.events.length} Termine: ${res.events
                  .slice(0, 3)
                  .map((ev) => `${ev.summary} am ${formatCalTime(ev)}`)
                  .join(', ')}.`
              : 'In deinem Google Kalender stehen aktuell keine Termine.';
          voice.speakText(spokenSummary);
          appendMessagesToChat(targetChatId, [
            {
              id: createUniqueMessageId('jarvis'),
              sender: 'jarvis',
              text: summaryText,
              timestamp: new Date().toISOString(),
            },
          ]);
        } catch (err) {
          console.warn('Refresh calendar warning:', err);
        }
      })();
    } else if (type === 'send_email' || type === 'draft_email' || type === 'compose_email') {
      const rawRecipient = String(act.payload?.to || act.payload?.recipient || '').trim();
      const to = resolveContactEmailByName(rawRecipient, [...emails, ...sentEmails], user?.email) || '';
      const initialCc = String(act.payload?.cc || '').trim();
      const initialBcc = String(act.payload?.bcc || '').trim();
      const initialInReplyTo = String(act.payload?.inReplyTo || '').trim() || undefined;
      const initialThreadId = String(act.payload?.threadId || '').trim() || undefined;
      const initialReplyContext =
        act.payload?.replyContext && typeof act.payload.replyContext === 'object'
          ? act.payload.replyContext
          : undefined;
      const rawPrompt = String(act.payload?.prompt || '').trim();
      const initialSubject = String(act.payload?.subject || '').trim() || 'Mitteilung';
      const initialBody = String(act.payload?.body || act.payload?.text || '').trim();

      const openComposerWithContent = (resolvedSubject: string, resolvedBody: string) => {
        setConfirmationReq({
          type: 'send_email',
          title: 'E-Mail prüfen & absenden',
          description: to
            ? `Entwurf an ${to} vor dem Versand prüfen:`
            : rawRecipient
              ? `Bitte E-Mail-Adresse für "${rawRecipient}" prüfen und Versand bestätigen:`
              : 'Empfänger wählen, Nachricht prüfen und Versand bestätigen:',
          details: {
            Empfänger: to || '(Empfänger eingeben)',
            Betreff: resolvedSubject,
            Inhalt: resolvedBody,
          },
          emailDraft: {
            to,
            cc: initialCc || undefined,
            bcc: initialBcc || undefined,
            subject: resolvedSubject,
            body: resolvedBody,
            inReplyTo: initialInReplyTo,
            threadId: initialThreadId,
            replyContext: initialReplyContext,
          },
          onConfirm: async (editedData) => {
            const finalTo = (editedData?.to || to).trim();
            const finalSubject = editedData?.subject || resolvedSubject;
            const finalBody = editedData?.body || resolvedBody;
            const { sendEmail } = await import('./services/gmail');
            await sendEmail({
              to: finalTo,
              cc: editedData?.cc,
              bcc: editedData?.bcc,
              from: getFromHeader(),
              subject: finalSubject,
              body: finalBody,
              inReplyTo: initialInReplyTo,
              threadId: initialThreadId,
              attachments: editedData?.attachments,
            });
            refreshSentEmailsQuietly();
            addActionLog('email_sent', `E-Mail an ${finalTo} versendet: "${finalSubject}"`);
            setActionLogs(loadActionLogs());
            playJarvisActionComplete();
            const sentMsg = `E-Mail an ${finalTo} ("${finalSubject}") wurde erfolgreich versendet.`;
            voice.speakText(sentMsg);
            appendMessagesToChat(targetChatId, [
              {
                id: createUniqueMessageId('jarvis-email-sent'),
                sender: 'jarvis',
                text: sentMsg,
                timestamp: new Date().toISOString(),
              },
            ]);
          },
        });
      };

      if (!initialBody && rawPrompt) {
        void (async () => {
          let generatedSubject = initialSubject;
          let generatedBody = rawPrompt;
          try {
            const compRes = await fetch('/api/gemini/compose-email', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                prompt: rawPrompt,
                recipient: to || rawRecipient,
                senderName: user?.displayName || '',
                formality: personalityRef.current.formality,
                replyToContext: initialReplyContext,
              }),
            });
            if (compRes.ok) {
              const compData = await compRes.json();
              if (compData.subject) generatedSubject = compData.subject;
              if (compData.body) generatedBody = compData.body;
            }
          } catch {
            // fallback to prompt text
          }
          openComposerWithContent(generatedSubject, generatedBody);
        })();
      } else {
        const defaultBody =
          initialBody ||
          `Hallo,\n\nich wollte mich kurz bei dir melden.\n\nViele Grüße${user?.displayName ? `\n${user.displayName}` : ''}`;
        openComposerWithContent(initialSubject, defaultBody);
      }
    } else if (type === 'create_event') {
      const summary = String(act.payload?.summary || act.title || 'Neuer Termin').trim();
      const formatWallBerlin = (d: Date) => {
        const parts = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Europe/Berlin',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        }).formatToParts(d);
        const get = (k: string) => parts.find((p) => p.type === k)?.value || '00';
        const hh = get('hour') === '24' ? '00' : get('hour');
        return `${get('year')}-${get('month')}-${get('day')}T${hh}:${get('minute')}:${get('second')}`;
      };
      const addOneHourWallClock = (isoLocal: string) => {
        const m = isoLocal.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/);
        if (!m) return formatWallBerlin(new Date(Date.now() + 7200000));
        const [, y, mo, da, hh, mm, ss = '00'] = m;
        const pseudo = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(da), Number(hh) + 1, Number(mm), Number(ss)));
        const pad = (n: number) => String(n).padStart(2, '0');
        return `${pseudo.getUTCFullYear()}-${pad(pseudo.getUTCMonth() + 1)}-${pad(pseudo.getUTCDate())}T${pad(pseudo.getUTCHours())}:${pad(pseudo.getUTCMinutes())}:${pad(pseudo.getUTCSeconds())}`;
      };
      const rawStart = String(act.payload?.startDateTime || '').trim().replace(' ', 'T');
      const startIso = /^\d{4}-\d{2}-\d{2}$/.test(rawStart)
        ? `${rawStart}T09:00:00`
        : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(rawStart)
          ? `${rawStart}:00`
          : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(rawStart)
            ? rawStart
            : rawStart && !Number.isNaN(Date.parse(rawStart))
              ? formatWallBerlin(new Date(rawStart))
              : formatWallBerlin(new Date(Date.now() + 3600000));

      const rawEnd = String(act.payload?.endDateTime || '').trim().replace(' ', 'T');
      const endIso = /^\d{4}-\d{2}-\d{2}$/.test(rawEnd)
        ? `${rawEnd}T10:00:00`
        : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(rawEnd)
          ? `${rawEnd}:00`
          : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(rawEnd)
            ? rawEnd
            : rawEnd && !Number.isNaN(Date.parse(rawEnd))
              ? formatWallBerlin(new Date(rawEnd))
              : addOneHourWallClock(startIso);

      const description = typeof act.payload?.description === 'string' ? act.payload.description.trim() : undefined;
      const location = typeof act.payload?.location === 'string' ? act.payload.location.trim() : undefined;

      const formatDe = (iso: string) => {
        const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
        if (m) {
          const [, y, mo, da, hh, mm] = m;
          const displayDate = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(da), 12, 0, 0));
          const datePart = displayDate.toLocaleDateString('de-DE', {
            timeZone: 'UTC',
            weekday: 'short',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
          });
          return `${datePart}, ${hh}:${mm} Uhr`;
        }
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return iso;
        return d.toLocaleString('de-DE', {
          timeZone: 'Europe/Berlin',
          dateStyle: 'medium',
          timeStyle: 'short',
        });
      };

      const saveEventToGoogleCalendar = async (allowInteractiveSignIn: boolean) => {
        let token = await getAccessToken();
        if (!token && allowInteractiveSignIn) {
          try {
            const loginRes = await googleSignIn();
            if (loginRes) {
              setUser(loginRes.user);
              setHasWorkspaceToken(Boolean(loginRes.accessToken));
              token = loginRes.accessToken;
            }
          } catch {
            // User cancelled popup
          }
        }
        if (!token) {
          throw new Error('Bitte melde dich mit deinem Google-Konto an, um Termine direkt in deinem Google Kalender einzutragen.');
        }
        const { createCalendarEvent } = await import('./services/calendar');
        await createCalendarEvent({
          summary,
          startDateTime: startIso,
          endDateTime: endIso,
          description,
          location,
        });
        addActionLog('calendar_created', `Termin eingetragen: "${summary}" (${formatDe(startIso)})`);
        setActionLogs(loadActionLogs());
        playJarvisActionComplete();
        const confirmText = `Termin "${summary}" am ${formatDe(startIso)} ist jetzt direkt in deinem Google Kalender eingetragen und erscheint auf deinem Handy.`;
        voice.speakText(confirmText);
        appendMessagesToChat(targetChatId, [
          {
            id: createUniqueMessageId('jarvis-cal'),
            sender: 'jarvis',
            text: confirmText,
            timestamp: new Date().toISOString(),
          },
        ]);
        void loadWorkspaceData(false);
      };

      void (async () => {
        const existingToken = await getAccessToken().catch(() => null);
        if (existingToken) {
          try {
            await saveEventToGoogleCalendar(false);
            return;
          } catch (directErr) {
            console.warn('Direct calendar entry failed, falling back to confirmation modal:', directErr);
          }
        }

        voice.speakText(
          'Bitte klicke kurz auf Bestätigen, damit ich dein Google-Konto verbinde und den Termin direkt in deinem Google Kalender eintrage.'
        );
        setConfirmationReq({
          type: 'create_event',
          title: 'Kalendertermin eintragen',
          description: 'Soll J.A.R.V.I.S. diesen Termin direkt in deinem Google Kalender speichern (damit er auch auf deinem Handy erscheint)?',
          details: {
            Titel: summary,
            Beginn: formatDe(startIso),
            Ende: formatDe(endIso),
            ...(location ? { Ort: location } : {}),
            ...(description ? { Notiz: description } : {}),
          },
          onConfirm: () => saveEventToGoogleCalendar(true),
        });
      })();
    } else if (type === 'create_task') {
      const taskTitle = act.payload?.taskTitle || act.payload?.title || act.title || 'Neue Aufgabe';
      (async () => {
        try {
          const token = await getAccessToken();
          if (!token) {
            const msg =
              'Sir, um Aufgaben in Google Tasks zu speichern, verbinden Sie bitte oben rechts Ihr Google-Konto.';
            voice.speakText(msg);
            appendMessagesToChat(targetChatId, [
              { id: createUniqueMessageId('jarvis'), sender: 'jarvis', text: msg, timestamp: new Date().toISOString() },
            ]);
            return;
          }
          await handleAddTask(taskTitle);
          voice.speakText(`Aufgabe "${taskTitle}" wurde erstellt, Sir.`);
          appendMessagesToChat(targetChatId, [
            {
              id: createUniqueMessageId('jarvis'),
              sender: 'jarvis',
              text: `Aufgabe **„${taskTitle}“** wurde in Google Tasks gespeichert, Sir.`,
              timestamp: new Date().toISOString(),
            },
          ]);
        } catch (err) {
          console.error('Create task action error:', err);
          const msg = 'Die Aufgabe konnte leider nicht gespeichert werden.';
          voice.speakText(msg);
          appendMessagesToChat(targetChatId, [
            { id: createUniqueMessageId('jarvis'), sender: 'jarvis', text: msg, timestamp: new Date().toISOString() },
          ]);
        }
      })();
    } else if (type === 'delete_email' || type === 'archive_email') {
      const mode: 'trash' | 'archive' =
        type === 'archive_email' || act.payload?.mode === 'archive' ? 'archive' : 'trash';
      const query = String(act.payload?.query || act.description || act.title || '').trim();
      (async () => {
        try {
          const token = await getAccessToken();
          if (!token) {
            const msg = 'Bitte verbinde zuerst oben rechts dein Google-Konto, damit ich auf Gmail zugreifen kann.';
            voice.speakText(msg);
            appendMessagesToChat(targetChatId, [
              { id: createUniqueMessageId('jarvis'), sender: 'jarvis', text: msg, timestamp: new Date().toISOString() },
            ]);
            return;
          }
          let pool = emails;
          if (!pool.length) {
            pool = await listEmails(30);
            setEmails(pool);
          }
          const matches = findMatchingEmails(query, pool, {
            emailId: act.payload?.emailId,
            sender: act.payload?.sender,
            subject: act.payload?.subject,
            category: act.payload?.category,
            unreadOnly: Boolean(act.payload?.unreadOnly),
            readOnly: Boolean(act.payload?.readOnly),
            bulk: Boolean(act.payload?.bulk),
          });
          if (matches.length === 0) {
            const msg = 'Ich konnte keine passende E-Mail in deinem Posteingang finden.';
            voice.speakText(msg);
            appendMessagesToChat(targetChatId, [
              { id: createUniqueMessageId('jarvis'), sender: 'jarvis', text: msg, timestamp: new Date().toISOString() },
            ]);
            return;
          }
          const isBulk = matches.length > 1;
          const verb = mode === 'archive' ? 'archivieren' : 'in den Papierkorb verschieben';
          voice.speakText(
            isBulk
              ? `Ich habe ${matches.length} E-Mails gefunden. Bitte bestätige kurz, ob ich sie ${verb} soll.`
              : `Ich habe die E-Mail "${matches[0].subject}" gefunden. Bitte bestätige kurz, ob ich sie ${verb} soll.`
          );
          setConfirmationReq({
            type: mode === 'archive' ? 'archive_email' : 'delete_email',
            title: isBulk
              ? `${matches.length} E-Mails ${mode === 'archive' ? 'archivieren' : 'in den Papierkorb verschieben'}`
              : mode === 'archive'
                ? 'E-Mail archivieren'
                : 'E-Mail in den Papierkorb verschieben',
            description: isBulk
              ? `Möchtest du diese ${matches.length} E-Mails wirklich ${verb}?`
              : `Möchtest du diese E-Mail wirklich ${verb}?`,
            details: isBulk
              ? undefined
              : {
                  Betreff: matches[0].subject,
                  Von: matches[0].from,
                },
            affectedItems: isBulk ? matches.map((m) => `${m.senderName}: ${m.subject}`) : undefined,
            confirmLabel: mode === 'archive' ? (isBulk ? `${matches.length} archivieren` : 'Archivieren') : isBulk ? `${matches.length} löschen` : 'In Papierkorb',
            onConfirm: async () => {
              for (const m of matches) {
                if (mode === 'archive') {
                  await archiveEmail(m.id);
                } else {
                  await trashEmail(m.id);
                }
              }
              const ids = new Set(matches.map((m) => m.id));
              setEmails((prev) => prev.filter((e) => !ids.has(e.id)));
              setSentEmails((prev) => prev.filter((e) => !ids.has(e.id)));
              playJarvisActionComplete();
              const doneMsg =
                mode === 'archive'
                  ? `${matches.length} E-Mail(s) archiviert.`
                  : `${matches.length} E-Mail(s) in den Papierkorb verschoben.`;
              showAppToast(doneMsg, 'success');
              appendMessagesToChat(targetChatId, [
                { id: createUniqueMessageId('jarvis'), sender: 'jarvis', text: doneMsg, timestamp: new Date().toISOString() },
              ]);
            },
          });
        } catch (err: any) {
          const msg = err?.message || 'E-Mail konnte nicht gelöscht werden.';
          voice.speakText(msg);
          showAppToast(msg, 'error');
        }
      })();
    } else if (type === 'delete_event') {
      const query = String(act.payload?.query || act.payload?.title || act.description || '').trim();
      (async () => {
        try {
          const token = await getAccessToken();
          if (!token) {
            const msg = 'Bitte verbinde zuerst oben rechts dein Google-Konto, um Kalendereinträge zu löschen.';
            voice.speakText(msg);
            appendMessagesToChat(targetChatId, [
              { id: createUniqueMessageId('jarvis'), sender: 'jarvis', text: msg, timestamp: new Date().toISOString() },
            ]);
            return;
          }
          let pool = calendarEvents;
          if (!pool.length) {
            pool = await listCalendarEvents(30);
            setCalendarEvents(pool);
          }
          const matches = findMatchingCalendarEvents(query, pool, {
            eventId: act.payload?.eventId,
            title: act.payload?.title,
            date: act.payload?.date,
            time: act.payload?.time,
            bulk: Boolean(act.payload?.bulk),
          });
          if (matches.length === 0) {
            const msg = 'Ich konnte keinen passenden Termin in deinem Google Kalender finden.';
            voice.speakText(msg);
            appendMessagesToChat(targetChatId, [
              { id: createUniqueMessageId('jarvis'), sender: 'jarvis', text: msg, timestamp: new Date().toISOString() },
            ]);
            return;
          }
          const fmtEvTime = (ev: CalendarEvent) => {
            const raw = ev.start?.dateTime || ev.start?.date || '';
            if (!raw) return 'Unbekannt';
            const d = new Date(raw);
            if (Number.isNaN(d.getTime())) return raw;
            return ev.start?.dateTime
              ? d.toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })
              : `${d.toLocaleDateString('de-DE')} (Ganztägig)`;
          };
          const isBulk = matches.length > 1;
          voice.speakText(
            isBulk
              ? `Ich habe ${matches.length} Termine gefunden. Bitte bestätige kurz, ob ich sie löschen soll.`
              : `Ich habe den Termin "${matches[0].summary}" gefunden. Bitte bestätige kurz, ob ich ihn löschen soll.`
          );
          setConfirmationReq({
            type: 'delete_event',
            title: isBulk ? `${matches.length} Kalendereinträge löschen` : 'Kalendertermin löschen',
            description: isBulk
              ? `Möchtest du diese ${matches.length} Termine wirklich dauerhaft aus Google Calendar löschen?`
              : `Möchtest du den Termin "${matches[0].summary}" dauerhaft aus deinem Google Kalender löschen?`,
            details: isBulk
              ? undefined
              : {
                  Termin: matches[0].summary,
                  Start: fmtEvTime(matches[0]),
                  ...(matches[0].location ? { Ort: matches[0].location } : {}),
                },
            affectedItems: isBulk ? matches.map((ev) => `${ev.summary} (${fmtEvTime(ev)})`) : undefined,
            confirmLabel: isBulk ? `${matches.length} Termine löschen` : 'Termin löschen',
            onConfirm: async () => {
              for (const ev of matches) {
                await deleteCalendarEvent(ev.id);
              }
              const ids = new Set(matches.map((ev) => ev.id));
              setCalendarEvents((prev) => prev.filter((ev) => !ids.has(ev.id)));
              playJarvisActionComplete();
              const doneMsg = `${matches.length} Kalendereintrag/-einträge gelöscht.`;
              showAppToast(doneMsg, 'success');
              appendMessagesToChat(targetChatId, [
                { id: createUniqueMessageId('jarvis'), sender: 'jarvis', text: doneMsg, timestamp: new Date().toISOString() },
              ]);
            },
          });
        } catch (err: any) {
          const msg = err?.message || 'Termin konnte nicht gelöscht werden.';
          voice.speakText(msg);
          showAppToast(msg, 'error');
        }
      })();
    } else if (type === 'delete_task') {
      const query = String(act.payload?.query || act.payload?.title || act.description || '').trim();
      (async () => {
        try {
          const token = await getAccessToken();
          if (!token) {
            const msg = 'Bitte verbinde zuerst oben rechts dein Google-Konto, um Aufgaben zu löschen.';
            voice.speakText(msg);
            appendMessagesToChat(targetChatId, [
              { id: createUniqueMessageId('jarvis'), sender: 'jarvis', text: msg, timestamp: new Date().toISOString() },
            ]);
            return;
          }
          let pool = tasks;
          if (!pool.length) {
            pool = await listGoogleTasks();
            setTasks(pool);
          }
          const matches = findMatchingTasks(query, pool, {
            taskId: act.payload?.taskId,
            title: act.payload?.title,
            completedOnly: Boolean(act.payload?.completedOnly),
            bulk: Boolean(act.payload?.bulk),
          });
          if (matches.length === 0) {
            const msg = 'Ich konnte keine passende Aufgabe in Google Tasks finden.';
            voice.speakText(msg);
            appendMessagesToChat(targetChatId, [
              { id: createUniqueMessageId('jarvis'), sender: 'jarvis', text: msg, timestamp: new Date().toISOString() },
            ]);
            return;
          }
          const isBulk = matches.length > 1;
          voice.speakText(
            isBulk
              ? `Ich habe ${matches.length} Aufgaben gefunden. Bitte bestätige kurz das Löschen.`
              : `Ich habe die Aufgabe "${matches[0].title}" gefunden. Bitte bestätige kurz das Löschen.`
          );
          setConfirmationReq({
            type: 'delete_task',
            title: isBulk ? `${matches.length} Aufgaben löschen` : 'Aufgabe löschen',
            description: isBulk
              ? `Möchtest du diese ${matches.length} Aufgaben dauerhaft aus Google Tasks löschen?`
              : `Möchtest du die Aufgabe "${matches[0].title}" dauerhaft löschen?`,
            details: isBulk ? undefined : { Aufgabe: matches[0].title },
            affectedItems: isBulk ? matches.map((tItem) => tItem.title) : undefined,
            confirmLabel: isBulk ? `${matches.length} Aufgaben löschen` : 'Aufgabe löschen',
            onConfirm: async () => {
              for (const tItem of matches) {
                await deleteGoogleTask(tItem.id);
              }
              const ids = new Set(matches.map((tItem) => tItem.id));
              setTasks((prev) => prev.filter((tItem) => !ids.has(tItem.id)));
              playJarvisActionComplete();
              const doneMsg = `${matches.length} Aufgabe(n) gelöscht.`;
              showAppToast(doneMsg, 'success');
              appendMessagesToChat(targetChatId, [
                { id: createUniqueMessageId('jarvis'), sender: 'jarvis', text: doneMsg, timestamp: new Date().toISOString() },
              ]);
            },
          });
        } catch (err: any) {
          const msg = err?.message || 'Aufgabe konnte nicht gelöscht werden.';
          voice.speakText(msg);
          showAppToast(msg, 'error');
        }
      })();
    } else if (type === 'delete_chat_message') {
      const q = String(act.payload?.query || '').trim().toLowerCase();
      const targetSpaceName = String(act.payload?.spaceName || '').trim().toLowerCase();
      const targetSender = String(act.payload?.sender || '').trim().toLowerCase();
      (async () => {
        try {
          const { listChatSpaces, listSpaceMessages, deleteChatMessage } = await import('./services/googleChat');
          const spaces = await listChatSpaces();
          const chosenSpace =
            (targetSpaceName &&
              spaces.find((s) => (s.displayName || s.name).toLowerCase().includes(targetSpaceName))) ||
            spaces[0];
          if (!chosenSpace) {
            voice.speakText('Kein Google-Chat-Bereich gefunden.');
            return;
          }
          const msgs = await listSpaceMessages(chosenSpace.name);
          const candidate =
            msgs
              .slice()
              .reverse()
              .find((m) => {
                const txt = (m.text || m.formattedText || '').toLowerCase();
                const snd = (m.sender?.displayName || '').toLowerCase();
                if (q && !txt.includes(q)) return false;
                if (targetSender && !snd.includes(targetSender)) return false;
                return true;
              }) || null;
          if (!candidate) {
            voice.speakText('Ich konnte keine passende Google-Chat-Nachricht finden.');
            return;
          }
          voice.speakText('Ich habe die Chat-Nachricht gefunden. Bitte bestätige kurz das Löschen.');
          setConfirmationReq({
            type: 'delete_chat_message',
            title: 'Google-Chat-Nachricht löschen',
            description: 'Möchtest du diese Nachricht dauerhaft aus Google Chat entfernen?',
            details: {
              Bereich: chosenSpace.displayName || chosenSpace.name,
              Absender: candidate.sender?.displayName || 'Unbekannt',
              Inhalt: candidate.text || '(Anhang)',
            },
            confirmLabel: 'Nachricht löschen',
            onConfirm: async () => {
              await deleteChatMessage(candidate.name);
              playJarvisActionComplete();
              showAppToast('Google-Chat-Nachricht gelöscht.', 'success');
            },
          });
        } catch (err: any) {
          const msg = err?.message || 'Google-Chat-Nachricht konnte nicht gefunden oder gelöscht werden.';
          voice.speakText(msg);
          showAppToast(msg, 'error');
        }
      })();
    } else if (type === 'delete_timer') {
      const wantAll = Boolean(act.payload?.all);
      const label = String(act.payload?.label || act.payload?.query || '').trim().toLowerCase();
      const targets = wantAll || !label
        ? activeTimers
        : activeTimers.filter((tm) => tm.label.toLowerCase().includes(label));
      if (targets.length === 0) {
        voice.speakText('Es läuft aktuell kein passender Timer.');
      } else {
        targets.forEach((tm) => handleCancelTimer(tm.id));
        playJarvisActionComplete();
        voice.speakText(
          targets.length === 1
            ? `Timer "${targets[0].label}" wurde gestoppt.`
            : `${targets.length} Timer wurden gestoppt.`
        );
      }
    } else if (type === 'play_music') {
      let query = act.payload?.query || act.payload?.trackTitle || '';
      query = query.replace(/\s+(ab|bitte|jetzt)$/i, '').trim();

      (async () => {
        try {
          if (
            !query ||
            query.toLowerCase().includes('snowman') ||
            query.toLowerCase() === 'diese music' ||
            query.toLowerCase() === 'diese musik' ||
            query.toLowerCase() === 'musik' ||
            query.toLowerCase() === 'music'
          ) {
            handlePlayMusicTrack(SNOWMAN_DEFAULT_TRACK, 38);
            voice.speakText(`Sehr wohl, Sir. Ich spiele den Hauptteil von "Snowman" von Sia ab.`);
            return;
          }

          const queryToSearch = query;
          voice.speakText(`Ich suche "${queryToSearch}" auf YouTube Music und starte die Wiedergabe.`);
          const results = await searchYouTubeMusic(queryToSearch, 1);
          if (results && results.length > 0) {
            handlePlayMusicTrack(results[0]);
          } else {
            voice.speakText(`Sir, ich konnte auf YouTube Music keinen direkten Treffer für "${queryToSearch}" finden.`);
          }
        } catch (err: any) {
          console.error('Play music action error:', err);
        }
      })();
    } else if (type === 'new_chat') {
      handleNewChat();
      voice.speakText('Neuer Chat gestartet. Der Kreis ist wieder aktiv.');
    } else if (type === 'delete_chat') {
      void handleDeleteChat(targetChatId);
      voice.speakText('Chat gelöscht. Ein neuer Chat ist bereit.');
    } else if (type === 'clear_chat') {
      handleClearChat();
      voice.speakText('Chatverlauf bereinigt, Sir.');
    } else if (type === 'open_emails') {
      handleTriggerAction({ type: 'check_emails' });
    } else if (type === 'open_calendar') {
      handleTriggerAction({ type: 'check_calendar' });
    } else if (type === 'open_tasks') {
      const openTasks = tasks.filter((t) => t.status === 'needsAction');
      voice.speakText(
        openTasks.length > 0
          ? `Sie haben ${openTasks.length} offene Aufgaben: ${openTasks.slice(0, 3).map((t) => t.title).join(', ')}.`
          : 'Alle Aufgaben sind erledigt, Sir.'
      );
    } else if (type === 'open_android' || type === 'open_music') {
      playJarvisActionComplete();
    } else if (type === 'open_chat' || type === 'refresh_chat' || type === 'check_chat') {
      (async () => {
        try {
          const { listChatSpaces } = await import('./services/googleChat');
          const spaces = await listChatSpaces();
          const summaryText =
            spaces.length > 0
              ? `Sir, ich habe **${spaces.length} Google Chat Bereiche** gefunden:\n\n${spaces
                  .slice(0, 5)
                  .map((s) => `• **${s.displayName || 'Direktnachricht'}** (${s.spaceType || 'SPACE'})`)
                  .join('\n')}`
              : 'In Ihrem Google Chat Konto wurden aktuell keine Bereiche gefunden, Sir.';
          appendMessagesToChat(targetChatId, [
            {
              id: createUniqueMessageId('jarvis'),
              sender: 'jarvis',
              text: summaryText,
              timestamp: new Date().toISOString(),
            },
          ]);
        } catch (err: any) {
          appendMessagesToChat(targetChatId, [
            {
              id: createUniqueMessageId('jarvis'),
              sender: 'jarvis',
              text: err?.message || 'Google Chat konnte nicht abgerufen werden.',
              timestamp: new Date().toISOString(),
            },
          ]);
        }
      })();
    } else if (type === 'set_timer') {
      const mins = Number(act.payload?.minutes || 0);
      const secs = Number(act.payload?.seconds || 0);
      const totalSec = Math.max(1, Math.round(mins * 60 + secs));
      startCountdownTimer(totalSec, act.payload?.label, targetChatId);
      const msg = 'Erledigt. Der Timer läuft.';
      voice.speakText(msg);
      appendMessagesToChat(targetChatId, [
        { id: createUniqueMessageId('jarvis'), sender: 'jarvis', text: msg, timestamp: new Date().toISOString() },
      ]);
    } else if (type === 'enable_power_saver') {
      (async () => {
        try {
          const { androidUsb } = await import('./services/androidUsb');
          await androidUsb.enablePowerSaver(true);
          playJarvisActionComplete();
          const msg = 'Erledigt. Der Energiesparmodus ist aktiv.';
          voice.speakText(msg);
          appendMessagesToChat(targetChatId, [
            { id: createUniqueMessageId('jarvis'), sender: 'jarvis', text: msg, timestamp: new Date().toISOString() },
          ]);
        } catch (err) {
          console.error('Enable power saver error:', err);
        }
      })();
    } else if (type === 'launch_android_app') {
      (async () => {
        try {
          const appName = act.payload?.appName || act.title || 'App';
          const { androidUsb } = await import('./services/androidUsb');
          if (!androidUsb.getDeviceState()) androidUsb.connectVirtualDevice();
          const pkg = act.payload?.packageName || androidUsb.resolvePackageName(appName);
          await androidUsb.launchApp(appName, pkg);
          playJarvisActionComplete();
          const msg = `Ich öffne ${appName}.`;
          voice.speakText(msg);
          appendMessagesToChat(targetChatId, [
            { id: createUniqueMessageId('jarvis'), sender: 'jarvis', text: msg, timestamp: new Date().toISOString() },
          ]);
        } catch (err) {
          console.error('Launch android app error:', err);
        }
      })();
    } else if (type === 'build_website') {
      const sitePrompt = act.payload?.prompt || act.description || act.title || '';
      if (sitePrompt) {
        generateOrUpdateWebsite(sitePrompt, Boolean(act.payload?.isUpdate) && Boolean(activeWebsite), false, targetChatId);
      }
    } else if (type === 'create_blueprint' || type === 'generate_blueprint') {
      const bpPrompt = act.payload?.prompt || act.description || act.title || '';
      if (bpPrompt) {
        void generateOrUpdateBlueprint(
          bpPrompt,
          Boolean(act.payload?.isUpdate) && Boolean(activeBlueprintRef.current),
          targetChatId
        );
      }
    } else if (type === 'open_blueprint_studio') {
      setIsBlueprintStudioOpen(true);
      voice.speakText('Bauplan-Studio geöffnet.');
    } else if (type === 'connect_google') {
      void handleLogin();
    } else if (type === 'open_learning') {
      if (act.payload?.tab) {
        setLearningInitialTab(act.payload.tab as LearningVaultTab);
      } else {
        setLearningInitialTab('personality');
      }
      setActiveTab('learning');
      voice.speakText('Vorlieben und Skills geöffnet.');
    } else if (type === 'open_tools') {
      const candidate = act.payload?.toolId as JarvisToolId | undefined;
      if (candidate && JARVIS_TOOLS_CATALOG.some((t) => t.id === candidate)) {
        setSelectedToolId(candidate);
        setToolsShowOverview(false);
      } else {
        setToolsShowOverview(true);
      }
      setActiveTab('tools');
      voice.speakText('Kommando-Center geöffnet.');
    } else if (type === 'kunden_anfrage') {
      void executeKundenAnfrageInChat({
        inquiryText: act.payload?.inquiryText || act.description || act.title || '',
        senderName: act.payload?.senderName,
        senderEmail: act.payload?.senderEmail,
        subject: act.payload?.subject,
        clarificationAnswer: act.payload?.clarificationAnswer,
        previousDraft: act.payload?.previousDraft,
        changeInstruction: act.payload?.changeInstruction,
        targetChatId,
      });
    } else if (type === 'toggle_camera') {
      setIsCameraAutoInit(false);
      const nextCam = typeof act.payload?.enabled === 'boolean' ? act.payload.enabled : !isCameraEnabledRef.current;
      setIsCameraEnabled(nextCam);
      liveVoiceCameraSyncRef.current(nextCam);
      playJarvisActionComplete();
    } else if (type === 'toggle_screen_share') {
      const wantEnable = typeof act.payload?.enabled === 'boolean' ? act.payload.enabled : !isScreenSharedRef.current;
      if (wantEnable) {
        void startScreenShare();
      } else {
        stopScreenShare();
      }
    } else if (type === 'open_ironman_arsenal') {
      const rawFocus = String(act.payload?.focus || 'arsenal').toLowerCase();
      const validFocus: HologramMode =
        rawFocus === 'ironman' ||
        rawFocus === 'hand' ||
        rawFocus === 'boots' ||
        rawFocus === 'reactor'
          ? rawFocus
          : 'arsenal';
      const ironSingles: HologramMode[] = IRONMAN_WORKBENCH_SEQUENCE.filter((m) => m !== 'arsenal');
      const nextHidden = hiddenHologramItemsRef.current.filter((m) => !ironSingles.includes(m));
      hiddenHologramItemsRef.current = nextHidden;
      setHiddenHologramItems(nextHidden);
      setIronManUnlocked(true);
      ironManUnlockedRef.current = true;
      everUnlockedArsenalRef.current.ironMan = true;
      dismissedArsenalRef.current.ironMan = false;
      dismissedArsenalRef.current.lastIronManMode = validFocus;
      setActiveTab('core');
      setHologramMode(validFocus);
      playJarvisActionComplete();
    } else if (type === 'close_ironman_arsenal') {
      dismissedArsenalRef.current.ironMan = true;
      setHologramMode(weaponsUnlockedRef.current ? 'weapons' : 'sphere');
      setIronManUnlocked(false);
      ironManUnlockedRef.current = false;
      playJarvisActionComplete();
    } else if (type === 'open_weapons_arsenal') {
      const rawFocus = String(act.payload?.focus || 'weapons').toLowerCase();
      const validFocus: HologramMode = WEAPONS_WORKBENCH_SEQUENCE.includes(rawFocus as HologramMode)
        ? (rawFocus as HologramMode)
        : 'weapons';
      const weaponSingles: HologramMode[] = WEAPONS_WORKBENCH_SEQUENCE.filter((m) => m !== 'weapons');
      const nextHidden = hiddenHologramItemsRef.current.filter((m) => !weaponSingles.includes(m));
      hiddenHologramItemsRef.current = nextHidden;
      setHiddenHologramItems(nextHidden);
      setWeaponsUnlocked(true);
      weaponsUnlockedRef.current = true;
      everUnlockedArsenalRef.current.weapons = true;
      dismissedArsenalRef.current.weapons = false;
      dismissedArsenalRef.current.lastWeaponMode = validFocus;
      setActiveTab('core');
      setHologramMode(validFocus);
      if (!isCameraEnabledRef.current) {
        setIsCameraAutoInit(true);
        setIsCameraEnabled(true);
      }
      playJarvisActionComplete();
    } else if (type === 'close_weapons_arsenal') {
      dismissedArsenalRef.current.weapons = true;
      setWeaponsUnlocked(false);
      weaponsUnlockedRef.current = false;
      setHologramMode(ironManUnlockedRef.current ? 'arsenal' : 'sphere');
      playJarvisActionComplete();
    } else if (type === 'remove_hologram_item') {
      removeHologramItemByMode(act.payload?.item || 'current');
    } else if (type === 'restore_dismissed_items') {
      restoreAllHologramItems();
    } else if (type === 'computer_control') {
      void runComputerControlAction(
        (act.payload || { action: 'system_info' }) as ComputerControlPayload
      );
    } else if (type === 'open_briefing') {
      void planUserDay('Erstelle ein kompaktes Tagesbriefing', targetChatId, false);
    } else if (type === 'open_website_studio') {
      const latest = websiteVersions[websiteVersions.length - 1] || activeWebsiteRef.current;
      if (latest) {
        setStudioWebsite(latest);
        voice.speakText('Website Studio geöffnet.');
      }
    } else if (type === 'plan_day') {
      void planUserDay(act.payload?.prompt || 'Plane meinen Tag', targetChatId, false);
    } else if (type === 'save_day_plan_to_calendar') {
      const blocks = Array.isArray(act.payload?.blocks) ? (act.payload.blocks as DayPlanBlock[]) : dayPlan?.blocks || [];
      handleSaveDayPlanToCalendar(blocks);
    } else if (type === 'open_hub') {
      const hub = String(act.payload?.hub || '').toLowerCase().trim();
      if (hub === 'emails') {
        handleTriggerAction({ type: 'check_emails' });
      } else if (hub === 'calendar') {
        handleTriggerAction({ type: 'check_calendar' });
      } else if (hub === 'chat') {
        handleTriggerAction({ type: 'check_chat' });
      } else if (hub === 'learning') {
        setActiveTab('learning');
      } else {
        setActiveTab('core');
      }
    } else if (type === 'set_voice') {
      const validVoices = ['Charon', 'Fenrir', 'Puck', 'Kore', 'Zephyr'] as const;
      const requestedVoice = act.payload?.voiceName;
      const safeVoice = validVoices.includes(requestedVoice) ? requestedVoice : undefined;
      const styleDesc =
        typeof act.payload?.styleDescription === 'string' && act.payload.styleDescription.trim()
          ? act.payload.styleDescription.trim()
          : undefined;
      voiceApiRef.current.updateVoiceProfile({
        ...(safeVoice ? { voiceName: safeVoice } : {}),
        ...(styleDesc ? { styleDescription: styleDesc } : {}),
      });
      addActionLog('memory_learned', `Stimmprofil aktualisiert (${safeVoice || voiceApiRef.current.voiceName})`);
      setActionLogs(loadActionLogs());
      playJarvisActionComplete();
    } else if (type === 'set_personality') {
      const nextPrefs = normalizePersonalityConfig({
        ...personalityRef.current,
        ...(typeof act.payload?.humor === 'number' ? { humor: act.payload.humor } : {}),
        ...(typeof act.payload?.sarcasm === 'number' ? { sarcasm: act.payload.sarcasm } : {}),
        ...(act.payload?.responseLength ? { responseLength: act.payload.responseLength } : {}),
        ...(act.payload?.formality ? { formality: act.payload.formality } : {}),
      });
      handlePersonalityChange(nextPrefs);
      addActionLog(
        'memory_learned',
        `Tonfall angepasst (Humor ${nextPrefs.humor}%, Sarkasmus ${nextPrefs.sarcasm}%, ${nextPrefs.responseLength}, ${nextPrefs.formality})`
      );
      setActionLogs(loadActionLogs());
      playJarvisActionComplete();
    } else if (type === 'save_preference') {
      const prefText =
        typeof act.payload?.preferenceText === 'string'
          ? act.payload.preferenceText.trim()
          : '';
      if (prefText) {
        const rawCat = act.payload?.category;
        const savedMem = addMemory(prefText, rawCat || 'Kommunikation', 'Gespräch', 96);
        const updatedMems = loadMemories();
        setMemories(updatedMems);
        memoriesRef.current = updatedMems;
        if (userRef.current) {
          saveAccountMemory(userRef.current, savedMem).catch((err) =>
            console.warn('Firestore memory sync warning:', err)
          );
        }
        addActionLog('memory_learned', `Vorliebe gemerkt: "${savedMem.text}"`);
        setActionLogs(loadActionLogs());
        playJarvisActionComplete();
      }
    } else {
      const promptFallback = act.description ? `${act.title}: ${act.description}` : act.title;
      if (promptFallback) {
        processUserQuery(promptFallback);
      }
    }
  };

  liveActionHandlerRef.current = (act: any) => {
    const t = String(act?.type || '').toLowerCase().trim();
    const targetChatId = activeChatIdRef.current;
    if (t === 'set_timer') {
      const mins = Number(act.payload?.minutes || 0);
      const secs = Number(act.payload?.seconds || 0);
      const totalSec = Math.max(1, Math.round(mins * 60 + secs));
      startCountdownTimer(totalSec, act.payload?.label, targetChatId);
      addActionLog('task_created', `Timer gestellt (${totalSec} Sekunden)`);
      setActionLogs(loadActionLogs());
      return;
    }
    if (t === 'play_music') {
      const q = String(act.payload?.query || act.payload?.trackTitle || '').trim();
      if (q) {
        void searchYouTubeMusic(q, 1).then((results) => {
          if (results?.length) handlePlayMusicTrack(results[0]);
        });
      }
      return;
    }
    if (t === 'create_task') {
      const taskTitle = String(act.payload?.taskTitle || act.payload?.title || '').trim();
      if (taskTitle) {
        void handleAddTask(taskTitle);
      }
      return;
    }
    if (t === 'new_chat') {
      handleNewChat();
      return;
    }
    if (t === 'delete_chat') {
      void handleDeleteChat(targetChatId);
      return;
    }
    if (t === 'clear_chat') {
      handleClearChat();
      return;
    }
    if (t === 'enable_power_saver') {
      void import('./services/androidUsb').then(async ({ androidUsb }) => {
        await androidUsb.enablePowerSaver(true);
        playJarvisActionComplete();
      });
      return;
    }
    if (t === 'launch_android_app') {
      const appName = act.payload?.appName || act.title || 'App';
      void import('./services/androidUsb').then(async ({ androidUsb }) => {
        if (!androidUsb.getDeviceState()) androidUsb.connectVirtualDevice();
        const pkg = act.payload?.packageName || androidUsb.resolvePackageName(appName);
        await androidUsb.launchApp(appName, pkg);
        playJarvisActionComplete();
      });
      return;
    }
    if (t === 'open_emails' || t === 'check_emails' || t === 'refresh_emails') {
      handleTriggerAction({ type: 'check_emails' });
      return;
    }
    if (t === 'open_calendar' || t === 'check_calendar' || t === 'refresh_calendar') {
      handleTriggerAction({ type: 'check_calendar' });
      return;
    }
    if (t === 'open_chat' || t === 'check_chat' || t === 'refresh_chat') {
      handleTriggerAction({ type: 'check_chat' });
      return;
    }
    if (t === 'open_tasks' || t === 'open_music' || t === 'open_android' || t === 'open_briefing') {
      return;
    }
    if (t === 'create_blueprint' || t === 'generate_blueprint') {
      const bpPrompt = act.payload?.prompt || act.description || act.title || '';
      if (bpPrompt) {
        void generateOrUpdateBlueprint(
          bpPrompt,
          Boolean(act.payload?.isUpdate) && Boolean(activeBlueprintRef.current),
          targetChatId
        );
      }
      return;
    }
    if (t === 'open_blueprint_studio') {
      setIsBlueprintStudioOpen(true);
      return;
    }
    if (t === 'toggle_camera') {
      setIsCameraAutoInit(false);
      const nextCam = typeof act.payload?.enabled === 'boolean' ? act.payload.enabled : !isCameraEnabledRef.current;
      setIsCameraEnabled(nextCam);
      liveVoiceCameraSyncRef.current(nextCam);
      playJarvisActionComplete();
      return;
    }
    if (t === 'toggle_screen_share') {
      const wantEnable = typeof act.payload?.enabled === 'boolean' ? act.payload.enabled : !isScreenSharedRef.current;
      if (wantEnable) {
        void startScreenShare();
      } else {
        stopScreenShare();
      }
      return;
    }
    if (t === 'open_ironman_arsenal') {
      const rawFocus = String(act.payload?.focus || 'arsenal').toLowerCase();
      const validFocus: HologramMode =
        rawFocus === 'ironman' ||
        rawFocus === 'hand' ||
        rawFocus === 'boots' ||
        rawFocus === 'reactor'
          ? rawFocus
          : 'arsenal';
      const ironSingles: HologramMode[] = IRONMAN_WORKBENCH_SEQUENCE.filter((m) => m !== 'arsenal');
      const nextHidden = hiddenHologramItemsRef.current.filter((m) => !ironSingles.includes(m));
      hiddenHologramItemsRef.current = nextHidden;
      setHiddenHologramItems(nextHidden);
      setIronManUnlocked(true);
      ironManUnlockedRef.current = true;
      everUnlockedArsenalRef.current.ironMan = true;
      dismissedArsenalRef.current.ironMan = false;
      dismissedArsenalRef.current.lastIronManMode = validFocus;
      setActiveTab('core');
      setHologramMode(validFocus);
      playJarvisActionComplete();
      return;
    }
    if (t === 'close_ironman_arsenal') {
      dismissedArsenalRef.current.ironMan = true;
      setHologramMode(weaponsUnlockedRef.current ? 'weapons' : 'sphere');
      setIronManUnlocked(false);
      ironManUnlockedRef.current = false;
      playJarvisActionComplete();
      return;
    }
    if (t === 'open_weapons_arsenal') {
      const rawFocus = String(act.payload?.focus || 'weapons').toLowerCase();
      const validFocus: HologramMode = WEAPONS_WORKBENCH_SEQUENCE.includes(rawFocus as HologramMode)
        ? (rawFocus as HologramMode)
        : 'weapons';
      const weaponSingles: HologramMode[] = WEAPONS_WORKBENCH_SEQUENCE.filter((m) => m !== 'weapons');
      const nextHidden = hiddenHologramItemsRef.current.filter((m) => !weaponSingles.includes(m));
      hiddenHologramItemsRef.current = nextHidden;
      setHiddenHologramItems(nextHidden);
      setWeaponsUnlocked(true);
      weaponsUnlockedRef.current = true;
      everUnlockedArsenalRef.current.weapons = true;
      dismissedArsenalRef.current.weapons = false;
      dismissedArsenalRef.current.lastWeaponMode = validFocus;
      setActiveTab('core');
      setHologramMode(validFocus);
      if (!isCameraEnabledRef.current) {
        setIsCameraAutoInit(true);
        setIsCameraEnabled(true);
      }
      playJarvisActionComplete();
      return;
    }
    if (t === 'close_weapons_arsenal') {
      dismissedArsenalRef.current.weapons = true;
      setWeaponsUnlocked(false);
      weaponsUnlockedRef.current = false;
      setHologramMode(ironManUnlockedRef.current ? 'arsenal' : 'sphere');
      playJarvisActionComplete();
      return;
    }
    if (t === 'remove_hologram_item') {
      removeHologramItemByMode(act.payload?.item || 'current');
      return;
    }
    if (t === 'restore_dismissed_items') {
      restoreAllHologramItems();
      return;
    }
    if (t === 'computer_control') {
      void runComputerControlAction(
        (act.payload || { action: 'system_info' }) as ComputerControlPayload
      );
      return;
    }
    if (t === 'open_pc_bridge') {
      setIsPcBridgeOpen(true);
      playJarvisActionComplete();
      return;
    }
    if (t === 'open_learning') { setActiveTab('learning'); return; }
    if (t === 'open_tools') {
      const candidate = act.payload?.toolId as JarvisToolId | undefined;
      if (candidate && JARVIS_TOOLS_CATALOG.some((tItem) => tItem.id === candidate)) {
        setSelectedToolId(candidate);
        setToolsShowOverview(false);
      } else {
        setToolsShowOverview(true);
      }
      setActiveTab('tools');
      return;
    }
    handleTriggerAction(act);
  };

  // Run autonomous Gemini Email Triage & Emergency Monitor
  const handleRunEmailTriage = async (customEmails?: EmailMessage[]) => {
    const listToTriage = customEmails || emails;
    if (!listToTriage || listToTriage.length === 0) return;
    setIsLoadingWorkspace(true);
    try {
      const res = await fetch('/api/gemini/triage-emails', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          emails: listToTriage.map((e) => ({
            id: e.id,
            from: e.senderName,
            subject: e.subject,
            snippet: e.snippet,
          })),
          userPreferences: memories.map((m) => m.text),
          userMd: userMdRef.current,
          calendarConnected: hasWorkspaceTokenRef.current,
          calendarEvents: calendarEventsRef.current.slice(0, 20).map((ev) => ({
            summary: ev.summary,
            start: ev.start,
            end: ev.end,
          })),
        }),
      });

      if (res.ok) {
        const data = await res.json();
        const triagedMap = new Map((data.triaged || []).map((t: any) => [t.id, t]));

        setEmails((prev) =>
          prev.map((e) => {
            const triageInfo: any = triagedMap.get(e.id);
            if (!triageInfo) return e;
            return {
              ...e,
              category: triageInfo.category,
              urgencyScore: triageInfo.urgencyScore,
              isEmergency: triageInfo.isEmergency,
              discordAlertSent: triageInfo.discordAlertSent,
              summary: triageInfo.summary,
              suggestedReply: triageInfo.suggestedReply,
              actionItem: triageInfo.actionItem,
              meetingDetected: triageInfo.meetingDetected,
              isCustomerInquiry: triageInfo.isCustomerInquiry,
              inquiryStatus: triageInfo.inquiryStatus,
              matchedOffer: triageInfo.matchedOffer,
              clarificationQuestion: triageInfo.clarificationQuestion,
              proposedSlot: triageInfo.proposedSlot,
            };
          })
        );

        playJarvisActionComplete();
      }
    } catch (err) {
      console.warn('Triage failed:', err);
    } finally {
      setIsLoadingWorkspace(false);
    }
  };

  // Trigger continuous habit synthesis with Gemini
  const handleTriggerHabitAnalysis = async () => {
    setIsAnalyzingHabits(true);
    try {
      const res = await fetch('/api/gemini/analyze-habits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recentInteractions: messages.slice(-10).map((m) => m.text),
          currentMemories: memories.map((m) => m.text),
          calendarEvents: calendarEvents.slice(0, 10).map((c) => ({
            title: c.summary,
            start: c.start,
          })),
          emailsSummary: emails.slice(0, 10).map((e) => ({
            subject: e.subject,
            sender: e.senderName,
          })),
        }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.insights && Array.isArray(data.insights)) {
          const newInsights: HabitInsight[] = data.insights.map((ins: any, i: number) => ({
            id: `habit-gen-${Date.now()}-${i}`,
            title: ins.title,
            description: ins.description,
            category: ins.category || 'Gewohnheit',
            confidence: ins.confidence || 90,
            appliedBehavior: ins.appliedBehavior || 'Berücksichtigt in zukünftigen Antworten.',
            updatedAt: new Date().toISOString(),
          }));

          const updatedHabits = [...newInsights, ...habits].slice(0, 15);
          setHabits(updatedHabits);
          saveHabits(updatedHabits);

          addActionLog(
            'memory_learned',
            `Gewohnheitsanalyse aktualisiert: ${newInsights.length} neue Muster identifiziert`
          );
          setActionLogs(loadActionLogs());

          playJarvisActionComplete();
          voice.speakText(
            data.executiveSummary ||
              'Die Gewohnheitsanalyse ist aktualisiert. Deine neuen Präferenzen sind gespeichert.'
          );
        }
      }
    } catch (err) {
      console.warn('Habit analysis error:', err);
    } finally {
      setIsAnalyzingHabits(false);
    }
  };

  // Tasks & Email actions
  const handleAddTask = async (title: string, opts?: { notes?: string; due?: string }): Promise<boolean> => {
    try {
      const newTask = await createGoogleTask({
        title,
        notes: opts?.notes,
        due: opts?.due,
      });
      setTasks((prev) => [newTask, ...prev]);
      addActionLog('task_created', `Aufgabe erstellt: "${title}"`);
      setActionLogs(loadActionLogs());
      playJarvisActionComplete();
      showAppToast(`Aufgabe „${title}“ gespeichert.`, 'success');
      return true;
    } catch (err: any) {
      console.error(err);
      showAppToast(err?.message || 'Aufgabe konnte nicht gespeichert werden.', 'error');
      return false;
    }
  };

  const handleMarkEmailRead = async (emailId: string) => {
    try {
      await markEmailAsRead(emailId);
      setEmails((prev) => prev.map((e) => (e.id === emailId ? { ...e, isUnread: false } : e)));
    } catch (err: any) {
      showAppToast(err?.message || 'E-Mail konnte nicht als gelesen markiert werden.', 'error');
    }
  };

  const handleArchiveEmail = async (emailId: string) => {
    try {
      await archiveEmail(emailId);
      setEmails((prev) => prev.filter((e) => e.id !== emailId));
      addActionLog('email_triaged', 'E-Mail archiviert');
      setActionLogs(loadActionLogs());
      playJarvisActionComplete();
      showAppToast('E-Mail archiviert.', 'success');
    } catch (err: any) {
      showAppToast(err?.message || 'E-Mail konnte nicht archiviert werden.', 'error');
    }
  };

  const handleTrashEmail = async (emailId: string) => {
    try {
      await trashEmail(emailId);
      setEmails((prev) => prev.filter((e) => e.id !== emailId));
      setSentEmails((prev) => prev.filter((e) => e.id !== emailId));
      addActionLog('email_triaged', 'E-Mail in den Papierkorb verschoben');
      setActionLogs(loadActionLogs());
      playJarvisActionComplete();
      showAppToast('E-Mail in den Papierkorb verschoben.', 'success');
    } catch (err: any) {
      showAppToast(err?.message || 'E-Mail konnte nicht in den Papierkorb verschoben werden.', 'error');
      throw err;
    }
  };

  const handleToggleTask = async (id: string, currentStatus: 'needsAction' | 'completed') => {
    const newStatus = currentStatus === 'completed' ? 'needsAction' : 'completed';
    setTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, status: newStatus } : t))
    );
    try {
      await toggleGoogleTaskStatus(id, newStatus);
    } catch (err: any) {
      console.error('Toggle task error:', err);
      // Rollback optimistic update on failure
      setTasks((prev) =>
        prev.map((t) => (t.id === id ? { ...t, status: currentStatus } : t))
      );
      showAppToast(err?.message || 'Aufgabenstatus konnte nicht geändert werden.', 'error');
    }
  };

  const handleDeleteTask = async (id: string) => {
    const previousTasks = tasks;
    setTasks((prev) => prev.filter((t) => t.id !== id));
    try {
      await deleteGoogleTask(id);
      addActionLog('task_created', 'Aufgabe gelöscht');
      setActionLogs(loadActionLogs());
      playJarvisActionComplete();
      showAppToast('Aufgabe gelöscht.', 'info');
    } catch (err: any) {
      console.error('Delete task error:', err);
      setTasks(previousTasks);
      showAppToast(err?.message || 'Aufgabe konnte nicht gelöscht werden.', 'error');
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-cyan-500 selection:text-slate-950">
      {/* Top-Left Minimal 3-Line Menu Trigger & Quick New Chat */}
      <HeaderNav
        onOpenDrawer={() => setIsDrawerOpen(true)}
        onNewChat={handleNewChat}
      />

      {/* Corner 3-Line Menu Drawer: Workspace Switcher, Camera Toggle, Account & Chat History */}
      <ChatHistoryDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        user={user}
        chats={chatSessions}
        activeChatId={activeChatId}
        activeTab={activeTab}
        onSelectTab={(tab) => setActiveTab(tab)}
        unreadEmailsCount={emails.filter((e) => e.isUnread).length}
        openTasksCount={tasks.filter((t) => t.status !== 'completed').length}
        eventsCount={calendarEvents.length}
        isLoadingChats={isLoadingChats}
        isLoggingIn={isLoggingIn}
        isCameraEnabled={isCameraEnabled}
        onToggleCamera={(next) => {
          const resolved = typeof next === 'boolean' ? next : !isCameraEnabledRef.current;
          if (resolved) {
            void requestCameraPermission();
          } else {
            setIsCameraAutoInit(false);
            setIsCameraEnabled(false);
            liveVoiceCameraSyncRef.current(false);
          }
        }}
        isScreenShared={isScreenShared}
        isScreenShareStarting={isScreenShareStarting}
        screenShareError={screenShareError}
        onToggleScreenShare={toggleScreenShare}
        isAlwaysListening={voice.isAlwaysListening}
        isSpeaking={voice.isSpeaking}
        onToggleAlwaysListening={voice.toggleAlwaysListening}
        onStopSpeaking={voice.stopSpeaking}
        onSelectChat={handleSelectChat}
        onNewChat={handleNewChat}
        onDeleteChat={handleDeleteChat}
        onDeleteAllChats={handleDeleteAllChats}
        isLiveVoiceActive={liveVoice.isActive}
        onToggleLiveVoice={toggleLiveVoiceCoordinated}
        onOpenBlueprints={() => setIsBlueprintStudioOpen(true)}
        isPcBridgeConnected={isPcBridgeConnected}
        onOpenPcBridge={() => setIsPcBridgeOpen(true)}
        onOpenLearning={() => {
          setLearningInitialTab('personality');
          setActiveTab('learning');
        }}
        onLogin={handleLogin}
        onLogout={handleLogout}
      />

      {/* Main Layout: Pure Core View or Sub-Hub */}
      {activeTab === 'core' ? (
        <main className="relative w-full h-screen flex items-center justify-center overflow-hidden">
          <ArcReactorCore
            isListening={liveVoice.isActive ? !liveVoice.isMicMuted && !liveVoice.isAiSpeaking : voice.isListening}
            isAlwaysListening={liveVoice.isActive || voice.isAlwaysListening}
            isSpeaking={liveVoice.isActive ? liveVoice.isAiSpeaking : voice.isSpeaking}
            isThinking={liveVoice.isActive ? liveVoice.status === 'connecting' || Boolean(liveVoice.toolStatusText) : voice.isThinking}
            audioLevel={liveVoice.isActive ? liveVoice.combinedAudioLevel : voice.audioLevel}
            interimTranscript={
              liveVoice.isActive
                ? liveVoice.liveAiText || liveVoice.liveUserText || liveVoice.toolStatusText || ''
                : voice.interimTranscript
            }
            micPermissionState={voice.micPermissionState}
            errorMessage={liveVoice.isActive ? liveVoice.errorMessage : voice.errorMessage}
            isRecordingFallback={voice.isRecordingFallback}
            onToggleAlwaysListening={liveVoice.isActive ? toggleLiveVoiceCoordinated : voice.toggleAlwaysListening}
            onStartListeningOnce={liveVoice.isActive ? liveVoice.toggleMicMute : voice.startListeningOnce}
            onStopListening={liveVoice.isActive ? stopLiveVoiceCoordinated : voice.stopListening}
            onStopSpeaking={liveVoice.isActive ? liveVoice.interruptOutput : voice.stopSpeaking}
            onRequestMicPermission={voice.requestMicPermission}
            onStartFallbackRecording={voice.startFallbackRecording}
            onStopFallbackRecording={voice.stopFallbackRecording}
            isCameraEnabled={isCameraEnabled}
            isCameraAutoInit={isCameraAutoInit}
            cameraPermissionState={cameraPermissionState}
            isCameraRequesting={isCameraRequesting}
            cameraErrorExternal={cameraErrorMessage}
            onDismissCameraError={() => setCameraErrorMessage(null)}
            onRequestCameraPermission={requestCameraPermission}
            onToggleCamera={() => {
              if (isCameraEnabledRef.current) {
                setIsCameraAutoInit(false);
                setIsCameraEnabled(false);
                liveVoiceCameraSyncRef.current(false);
              } else {
                void requestCameraPermission();
              }
            }}
            onCameraAutoFailed={handleCameraAutoFailed}
            onRegisterFrameCapture={registerCameraFrameCapture}
            spreadGestureOptions={CAMERA_SPREAD_GESTURE_OPTIONS}
            onEvaluateZoomSample={evaluateCameraZoomGesture}
            onResetSphereView={handleResetSphereView}
            isInsideSphereView={isInsideSphereView}
            isLiveVoiceActive={liveVoice.isActive}
            onEndLiveVoice={stopLiveVoiceCoordinated}
            isScreenShared={isScreenShared}
            isScreenShareStarting={isScreenShareStarting}
            screenShareError={screenShareError}
            onDismissScreenShareError={() => setScreenShareError(null)}
            onToggleScreenShare={toggleScreenShare}
            isPcBridgeConnected={isPcBridgeConnected}
            onOpenPcBridge={() => setIsPcBridgeOpen(true)}
            hologramMode={hologramMode}
            onHologramModeChange={(next) => {
              const isWeaponMode = WEAPONS_WORKBENCH_SEQUENCE.includes(next);
              const isIronManMode = IRONMAN_WORKBENCH_SEQUENCE.includes(next);
              if (next !== 'sphere') {
                if (isWeaponMode && !weaponsUnlockedRef.current) return;
                if (isIronManMode && !ironManUnlockedRef.current) return;
              }
              if (isWeaponMode) dismissedArsenalRef.current.lastWeaponMode = next;
              if (isIronManMode) dismissedArsenalRef.current.lastIronManMode = next;
              setHologramMode(next);
            }}
            ironManUnlocked={ironManUnlocked}
            onCloseIronMan={() => {
              dismissedArsenalRef.current.ironMan = true;
              setIronManUnlocked(false);
              ironManUnlockedRef.current = false;
              setHologramMode(weaponsUnlockedRef.current ? 'weapons' : 'sphere');
            }}
            weaponsUnlocked={weaponsUnlocked}
            onDismissWeapons={() => {
              dismissedArsenalRef.current.weapons = true;
              setWeaponsUnlocked(false);
              weaponsUnlockedRef.current = false;
              setHologramMode(ironManUnlockedRef.current ? 'arsenal' : 'sphere');
              playJarvisActionComplete();
            }}
            hiddenHologramItems={hiddenHologramItems}
            onGrabbedWeaponChange={(mode) => {
              grabbedWeaponRef.current = mode;
            }}
            onRemoveHologramItem={(mode) => {
              removeHologramItemByMode(mode);
            }}
          />

          {/* Compact Floating Music Control on Core View when playing */}
          {currentTrack && (
            <div
              className="fixed top-3 left-1/2 -translate-x-1/2 z-30 hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#030712]/94 border border-slate-800 text-xs shadow-[0_8px_24px_rgba(2,6,23,0.75)]"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setActiveTab('music')}
                className="text-slate-200 hover:text-cyan-300 truncate max-w-[200px] text-left cursor-pointer"
                title={`${currentTrack.title} — ${currentTrack.artist}`}
              >
                {currentTrack.title}
              </button>
              <button
                type="button"
                onClick={handleTogglePlayPauseMusic}
                className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 cursor-pointer shrink-0"
                title={isPlayingMusic ? 'Pause' : 'Abspielen'}
              >
                {isPlayingMusic ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              </button>
              {musicQueue.length > 0 && (
                <button
                  type="button"
                  onClick={handlePlayNextFromQueue}
                  className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer shrink-0"
                  title="Nächster Titel"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={handleStopAndCloseMusic}
                className="p-1 rounded-lg text-slate-400 hover:text-rose-300 cursor-pointer shrink-0"
                title="Wiedergabe beenden"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Bottom Command Bar & Collapsible Chat Feed (yields neatly above workbench dock when active) */}
          <div
            className={`fixed left-1/2 -translate-x-1/2 z-25 w-full max-w-2xl px-3 sm:px-4 pointer-events-none transition-all duration-200 ${
              ironManUnlocked || weaponsUnlocked ? 'bottom-[4.5rem]' : 'bottom-4'
            }`}
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
          >
            {isCoreFeedOpen && (
              <div className="mb-2.5 pointer-events-auto rounded-2xl bg-[#030712]/95 border border-blue-500/25 shadow-[0_18px_50px_rgba(2,6,23,0.92)] overflow-hidden">
                <div className="px-3.5 py-2 border-b border-white/10 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Unterhaltung</span>
                    <span className="text-slate-500 font-mono tabular-nums">({messages.length})</span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIsDrawerOpen(true)}
                      className="px-2 py-1 rounded-lg text-[11px] text-slate-300 hover:text-white hover:bg-slate-800/80 transition cursor-pointer whitespace-nowrap"
                    >
                      Bereiche &amp; Verlauf
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsCoreFeedOpen(false)}
                      className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                      aria-label="Chat-Fenster einklappen"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="max-h-[42vh] overflow-y-auto p-3 space-y-2.5 select-text">
                  {messages.slice(-20).map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[88%] rounded-xl px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                          msg.sender === 'user'
                            ? 'bg-blue-600/25 border border-blue-400/35 text-slate-100'
                            : 'bg-slate-900/90 border border-white/10 text-slate-200'
                        }`}
                      >
                        {msg.text}

                        {msg.actions && msg.actions.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mt-2 pt-2 border-t border-white/10">
                            {msg.actions.map((act, idx) => (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() => handleTriggerAction(act)}
                                  className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/45 text-cyan-200 text-[11px] font-medium transition cursor-pointer whitespace-nowrap"
                                >
                                {act.title || act.type}
                              </button>
                            ))}
                          </div>
                        )}

                        {msg.sources && msg.sources.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mt-2 pt-2 border-t border-white/10">
                            {msg.sources.map((src, sIdx) => (
                              <a
                                key={sIdx}
                                href={src.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-950/80 border border-slate-800 text-[11px] text-cyan-300 hover:text-cyan-200 transition"
                              >
                                <ExternalLink className="w-3 h-3 shrink-0" />
                                <span className="truncate max-w-[180px]">{src.title}</span>
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                  {voice.isThinking && (
                    <div className="flex items-center gap-2 text-xs text-cyan-300 px-2 py-1">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>J.A.R.V.I.S. denkt nach...</span>
                    </div>
                  )}
                  <div ref={coreFeedEndRef} />
                </div>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const q = coreChatInput.trim();
                if (!q) return;
                setCoreChatInput('');
                setIsCoreFeedOpen(true);
                void processUserQuery(q);
              }}
              className="pointer-events-auto flex items-center gap-1.5 p-1.5 rounded-2xl bg-[#030712]/94 border border-blue-500/25 focus-within:border-cyan-400/70 shadow-[0_12px_36px_rgba(2,6,23,0.88)] transition"
            >
              <button
                type="button"
                onClick={() => setIsCoreFeedOpen((prev) => !prev)}
                className={`h-9 px-2.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                  isCoreFeedOpen
                    ? 'bg-cyan-400/20 border-cyan-400/55 text-cyan-200'
                    : 'bg-slate-900/90 hover:bg-slate-800 border-white/10 text-slate-300 hover:text-white'
                }`}
                title={isCoreFeedOpen ? 'Chat ausblenden' : 'Chat einblenden'}
              >
                <MessageSquare className="w-3.5 h-3.5 text-cyan-400" />
                <span className="hidden sm:inline">Chat</span>
                <span className="font-mono text-[11px] tabular-nums text-slate-400">
                  {messages.length}
                </span>
                {isCoreFeedOpen ? (
                  <ChevronDown className="w-3 h-3 opacity-75" />
                ) : (
                  <ChevronUp className="w-3 h-3 opacity-75" />
                )}
              </button>

              <input
                type="text"
                value={coreChatInput}
                onChange={(e) => setCoreChatInput(e.target.value)}
                placeholder="Befehl oder Nachricht (z. B. E-Mail, Termin, Website, App öffnen)..."
                aria-label="Befehl oder Nachricht an J.A.R.V.I.S."
                className="flex-1 min-w-0 px-2.5 py-2 bg-transparent text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none"
              />

              <button
                type="button"
                onClick={() => {
                  if (liveVoice.isActive) {
                    liveVoice.toggleMicMute();
                  } else if (voice.isListening) {
                    voice.stopListening();
                  } else {
                    voice.startListeningOnce();
                  }
                }}
                className={`w-9 h-9 rounded-xl border flex items-center justify-center transition cursor-pointer shrink-0 ${
                  (liveVoice.isActive && !liveVoice.isMicMuted) || voice.isListening
                    ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-200'
                    : 'bg-slate-900/90 hover:bg-slate-800 border-white/10 text-slate-300 hover:text-white'
                }`}
                title="Spracheingabe starten oder stoppen"
                aria-label="Spracheingabe"
              >
                {(liveVoice.isActive && liveVoice.isMicMuted) || !((liveVoice.isActive && !liveVoice.isMicMuted) || voice.isListening) ? (
                  <MicOff className="w-4 h-4 text-slate-400" />
                ) : (
                  <Mic className="w-4 h-4 text-cyan-300" />
                )}
              </button>

              <button
                type="submit"
                disabled={!coreChatInput.trim()}
                className="h-9 px-3 rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
                aria-label="Nachricht senden"
              >
                <Send className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Senden</span>
              </button>
            </form>
          </div>
        </main>
      ) : (
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 pt-14 pb-6 sm:px-5">
          {/* Unified Hub Header & Single-Line Navigation Strip */}
          <div className="space-y-2.5 mb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('core')}
                className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-slate-800 transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Zurück zur Sphäre</span>
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={toggleScreenShare}
                  aria-busy={isScreenShareStarting}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                    isScreenShared
                      ? 'bg-sky-600/30 border-sky-400/70 text-sky-100 hover:bg-rose-950/80 hover:border-rose-400/60'
                      : 'bg-slate-900 hover:bg-slate-800 border-sky-500/35 text-slate-100 hover:text-white'
                  }`}
                >
                  {isScreenShareStarting ? (
                    <Loader2 className="w-3.5 h-3.5 text-sky-300 animate-spin" />
                  ) : isScreenShared ? (
                    <Monitor className="w-3.5 h-3.5 text-sky-300" />
                  ) : (
                    <MonitorOff className="w-3.5 h-3.5 text-sky-300" />
                  )}
                  <span>
                    {isScreenShareStarting
                      ? 'Wähle Fenster...'
                      : isScreenShared
                        ? 'Bildschirm aktiv'
                        : 'Bildschirm teilen'}
                  </span>
                </button>

                {activeTab !== 'music' && currentTrack && (
                  <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900/90 border border-slate-800 text-xs max-w-full">
                    <button
                      type="button"
                      onClick={() => setActiveTab('music')}
                      className="text-slate-200 hover:text-cyan-300 truncate max-w-[200px] sm:max-w-[260px] text-left cursor-pointer"
                      title={`${currentTrack.title} — ${currentTrack.artist}`}
                    >
                      {currentTrack.title}
                    </button>
                    <button
                      type="button"
                      onClick={handleTogglePlayPauseMusic}
                      className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 cursor-pointer shrink-0"
                      title={isPlayingMusic ? 'Pause' : 'Abspielen'}
                    >
                      {isPlayingMusic ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    </button>
                    {musicQueue.length > 0 && (
                      <button
                        type="button"
                        onClick={handlePlayNextFromQueue}
                        className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer shrink-0"
                        title="Nächster Titel aus Warteschlange"
                      >
                        <SkipForward className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleStopAndCloseMusic}
                      className="p-1 rounded-lg text-slate-400 hover:text-rose-300 cursor-pointer shrink-0"
                      title="Wiedergabe beenden"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            <nav
              aria-label="Workspace-Bereiche"
              className="flex items-center gap-1 border-b border-slate-800/90 overflow-x-auto no-scrollbar pb-px"
            >
              {(
                [
                  { id: 'briefing', label: 'Briefing', icon: Compass },
                  {
                    id: 'emails',
                    label: emails.some((e) => e.isUnread)
                      ? `E-Mails (${emails.filter((e) => e.isUnread).length})`
                      : 'E-Mails',
                    icon: Mail,
                  },
                  { id: 'calendar', label: 'Kalender', icon: Calendar },
                  {
                    id: 'tasks',
                    label: tasks.some((t) => t.status !== 'completed')
                      ? `Aufgaben (${tasks.filter((t) => t.status !== 'completed').length})`
                      : 'Aufgaben',
                    icon: CheckSquare,
                  },
                  { id: 'chat', label: 'Google Chat', icon: MessagesSquare },
                  { id: 'music', label: 'Musik', icon: Music },
                  { id: 'tools', label: 'Tools (10)', icon: Wrench },
                  { id: 'voice', label: 'Sprache', icon: PhoneCall },
                  { id: 'android', label: 'Android', icon: Smartphone },
                  { id: 'learning', label: 'Einstellungen', icon: SlidersHorizontal },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-3 py-2 text-xs font-medium border-b-2 flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                      isActive
                        ? 'border-cyan-400 text-cyan-300 font-semibold'
                        : 'border-transparent text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-cyan-300' : 'text-slate-500'}`} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {screenShareError && (
            <div className="mb-3 p-3 rounded-xl bg-[#071127]/95 border border-sky-400/45 text-slate-100 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-start gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span className="leading-snug text-slate-200">{screenShareError.message}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {screenShareError.isIframeBlocked && typeof window !== 'undefined' && (
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold text-xs flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Im neuen Tab öffnen</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={toggleScreenShare}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 text-slate-100 font-medium text-xs transition cursor-pointer whitespace-nowrap"
                >
                  Erneut
                </button>
                <button
                  type="button"
                  onClick={() => setScreenShareError(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                  aria-label="Hinweis schließen"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

        {activeTab === 'briefing' && (
          <BriefingResearchHub
            emails={emails}
            events={calendarEvents}
            tasks={tasks}
            userName={
              user?.displayName?.split(' ')[0] ||
              (personality.formality === 'du' ? 'Chef' : 'Sir')
            }
            isWorkspaceConnected={hasWorkspaceToken}
            onConnectGoogle={handleLogin}
            onSpeak={(text) => voice.speakText(text)}
            onCreateTask={async (title) => handleAddTask(title)}
            onBuildWebsite={(sitePrompt) => {
              void generateOrUpdateWebsite(sitePrompt, false, true);
            }}
            activeTimers={activeTimers}
            onStartTimer={(seconds, label) => startCountdownTimer(seconds, label)}
            onCancelTimer={handleCancelTimer}
            websiteVersions={websiteVersions}
            onOpenWebsiteStudio={(site) => {
              const targetSite = site || websiteVersions[websiteVersions.length - 1] || activeWebsite;
              if (targetSite) setStudioWebsite(targetSite);
            }}
          />
        )}

        {activeTab === 'emails' && (
          <AutonomousEmailHub
            emails={emails}
            sentEmails={sentEmails}
            isLoading={isLoadingWorkspace}
            onRefresh={() => loadWorkspaceData(false)}
            onRunTriage={() => handleRunEmailTriage()}
            onRequestSendEmail={(req) => setConfirmationReq(req)}
            onRequestCreateMeeting={(req) => setConfirmationReq(req)}
            calendarEvents={calendarEvents}
            isWorkspaceConnected={hasWorkspaceToken}
            onConnectGoogle={handleLogin}
            userMd={userMd}
            senderName={user?.displayName || ''}
            senderEmail={user?.email || ''}
            onOpenUserMdSettings={() => {
              setLearningInitialTab('skills');
              setActiveTab('learning');
            }}
            onEmailReplyConfirmed={(emailId) => {
              addActionLog('email_sent', `Kundenanfrage / E-Mail-Antwort bestätigt und gesendet (${emailId})`);
              setActionLogs(loadActionLogs());
            }}
            onEmailSent={refreshSentEmailsQuietly}
            onMarkAsRead={handleMarkEmailRead}
            onArchiveEmail={handleArchiveEmail}
            onTrashEmail={handleTrashEmail}
            onRequestDeleteEmails={(req) => setConfirmationReq(req)}
          />
        )}

        {activeTab === 'calendar' && (
          <CalendarAgendaHub
            events={calendarEvents}
            isLoading={isLoadingWorkspace}
            onRefresh={() => loadWorkspaceData()}
            onRequestCreateEvent={(req) => setConfirmationReq(req)}
            onRequestDeleteEvent={(req) => setConfirmationReq(req)}
            dayPlan={dayPlan}
            isPlanningDay={isPlanningDay}
            onPlanDay={(customPrompt) => planUserDay(customPrompt || 'Plane meinen Tag')}
            onSaveDayPlanToCalendar={handleSaveDayPlanToCalendar}
            isWorkspaceConnected={hasWorkspaceToken}
            onConnectGoogle={handleLogin}
          />
        )}

        {activeTab === 'chat' && (
          <GoogleChatHub
            isLoggedIn={hasWorkspaceToken}
            onLoginRequest={handleLogin}
            onRequestConfirm={(req) => setConfirmationReq(req)}
            onNotifyJarvis={(msg) => voice.speakText(msg)}
          />
        )}

        {activeTab === 'music' && (
          <YouTubeMusicHub
            currentTrack={currentTrack}
            isPlaying={isPlayingMusic}
            onPlayTrack={handlePlayMusicTrack}
            onTogglePlayPause={handleTogglePlayPauseMusic}
            queue={musicQueue}
            onAddToQueue={handleAddToQueue}
            onPlayNext={handlePlayNextFromQueue}
            onRemoveFromQueue={handleRemoveFromQueue}
            isLoggedIn={hasWorkspaceToken}
            onLoginRequest={handleLogin}
          />
        )}

        {activeTab === 'learning' && (
          <LearningHabitVault
            memories={memories}
            habits={habits}
            actionLogs={actionLogs}
            personality={personality}
            onPersonalityChange={handlePersonalityChange}
            onMemoriesUpdated={(updated, added, removedId) => {
              setMemories(updated);
              memoriesRef.current = updated;
              saveMemories(updated);
              if (userRef.current) {
                if (added) {
                  saveAccountMemory(userRef.current, added).catch((err) =>
                    console.warn('Memory sync warning:', err)
                  );
                }
                if (removedId) {
                  deleteAccountMemory(userRef.current.uid, removedId).catch((err) =>
                    console.warn('Memory delete sync warning:', err)
                  );
                }
              }
            }}
            onTriggerHabitAnalysis={handleTriggerHabitAnalysis}
            isAnalyzing={isAnalyzingHabits}
            userMd={userMd}
            onSaveUserMd={handleSaveUserMd}
            initialTab={learningInitialTab}
            voiceProfile={voice.voiceProfile}
            onVoiceProfileChange={voice.updateVoiceProfile}
            onTestVoice={(sample) => voice.speakText(sample || 'Hallo, hier ist dein aktuelles Stimmprofil.')}
          />
        )}

        {activeTab === 'tasks' && (
          <TasksHub
            tasks={tasks}
            isLoading={isLoadingWorkspace}
            onAddTask={handleAddTask}
            onToggleTask={handleToggleTask}
            onDeleteTask={handleDeleteTask}
            onRefresh={() => loadWorkspaceData()}
            isWorkspaceConnected={hasWorkspaceToken}
            onConnectGoogle={handleLogin}
          />
        )}

        {activeTab === 'android' && (
          <AndroidUsbHub
            onNotifyJarvis={(msg) => voice.speakText(msg)}
          />
        )}

        {activeTab === 'voice' && (
          <VoiceConversationHub
            status={liveVoice.status}
            isMicMuted={liveVoice.isMicMuted}
            isAiSpeaking={liveVoice.isAiSpeaking}
            isCameraShared={liveVoice.isCameraShared}
            isCameraHardwareEnabled={isCameraEnabled}
            inputLevel={liveVoice.inputLevel}
            outputLevel={liveVoice.outputLevel}
            liveUserText={liveVoice.liveUserText}
            liveAiText={liveVoice.liveAiText}
            turns={liveVoice.turns}
            errorMessage={liveVoice.errorMessage}
            toolStatusText={liveVoice.toolStatusText}
            startedAtMs={liveVoice.startedAtMs}
            voiceName={voice.voiceProfile.voiceName}
            onVoiceChange={(voiceName) => voice.updateVoiceProfile({ voiceName })}
            onStartConversation={startLiveVoiceCoordinated}
            onStopConversation={stopLiveVoiceCoordinated}
            onToggleMicMute={liveVoice.toggleMicMute}
            onInterruptOutput={liveVoice.interruptOutput}
            onToggleCameraShare={() => {
              if (!liveVoice.isCameraShared && !isCameraEnabled) {
                void requestCameraPermission().then((granted) => {
                  if (granted) liveVoice.toggleCameraShared();
                });
                return;
              }
              liveVoice.toggleCameraShared();
            }}
            onRequestCameraPermission={requestCameraPermission}
            onSendTextTurn={liveVoice.sendTextTurn}
            onClearTranscript={liveVoice.clearTranscript}
            onOpenSphere={() => setActiveTab('core')}
          />
        )}

        {activeTab === 'tools' && (
          <JarvisToolsHub
            initialToolId={selectedToolId}
            initialShowOverview={toolsShowOverview}
            onToolChange={(id) => {
              setSelectedToolId(id);
              setToolsShowOverview(false);
            }}
            onSpeak={(text) => voice.speakText(text)}
            onAddTask={async (title, opts) => handleAddTask(title, opts)}
          />
        )}

        </main>
      )}

      {/* Background YouTube Audio Stream Player (only mounted outside music hub to prevent double audio) */}
      {currentTrack && activeTab !== 'music' && (
        <div
          style={{
            position: 'fixed',
            bottom: -9999,
            right: -9999,
            width: 320,
            height: 240,
            opacity: 0.001,
            pointerEvents: 'none',
            zIndex: -1,
          }}
        >
          <iframe
            id="jarvis-yt-player"
            title={currentTrack.title}
            src={`https://www.youtube.com/embed/${currentTrack.id}?autoplay=1&start=${trackStartTime || (currentTrack.id === 'gset79KMmt0' ? 38 : 0)}&enablejsapi=1&origin=${encodeURIComponent(
              window.location.origin
            )}`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            style={{ width: '100%', height: '100%' }}
          />
        </div>
      )}

      {/* Mandatory User Confirmation Modal for Destructive/Mutating Operations */}
      <ConfirmationModal
        request={confirmationReq}
        onClose={() => setConfirmationReq(null)}
        isProcessing={isConfirmingAction}
        isWorkspaceConnected={hasWorkspaceToken}
        suggestedContacts={extractRecentContacts([...emails, ...sentEmails], user?.email)}
        senderName={user?.displayName || ''}
        senderEmail={user?.email || ''}
        formality={personality.formality}
        onConnectGoogle={handleLogin}
      />

      <ProactiveAlertToast
        alert={activeProactiveAlert}
        onDismiss={() => setActiveProactiveAlert(null)}
        onAction={(act) => handleTriggerAction(act)}
      />

      {/* Top-Right Non-Overlapping Corner Dock Stack (Website + Blueprints) */}
      <div className="fixed top-14 right-4 z-40 flex flex-col items-end gap-2.5 max-h-[calc(100vh-4.5rem)] overflow-y-auto pointer-events-none max-w-[calc(100vw-2rem)]">
        {!studioWebsite && (
          <WebsiteCornerDock
            website={activeWebsite}
            historyVersions={websiteVersions}
            isBuilding={isBuildingWebsite}
            buildBytes={websiteBuildBytes}
            buildPercent={websiteBuildPercent}
            buildError={websiteBuildError}
            popNonce={dockPopNonce}
            isMinimized={isCornerDockMinimized}
            onToggleMinimize={setIsCornerDockMinimized}
            onExpandStudio={(site) => setStudioWebsite(site)}
            onSelectVersion={(site) => setActiveWebsite(site)}
            onDismissError={() => setWebsiteBuildError(null)}
            onClose={() => {
              setActiveWebsite(null);
              setWebsiteBuildError(null);
            }}
          />
        )}

        {!isBlueprintStudioOpen && (
          <BlueprintCornerDock
            blueprint={activeBlueprint}
            historyVersions={blueprintHistory}
            isBuilding={isBuildingBlueprint}
            buildPercent={blueprintBuildPercent}
            buildError={blueprintBuildError}
            isMinimized={isBlueprintDockMinimized}
            onToggleMinimize={setIsBlueprintDockMinimized}
            onExpandStudio={(bp) => {
              setActiveBlueprint(bp);
              setIsBlueprintStudioOpen(true);
            }}
            onSelectVersion={(bp) => setActiveBlueprint(bp)}
            onDismissError={() => setBlueprintBuildError(null)}
            onClose={() => {
              setActiveBlueprint(null);
              setBlueprintBuildError(null);
            }}
          />
        )}
      </div>

      {/* Interactive Website Preview & Iteration Studio Modal (when expanded from Corner Dock) */}
      <WebsiteStudioModal
        website={studioWebsite}
        historyVersions={websiteVersions}
        isGenerating={isBuildingWebsite}
        onSelectVersion={(site) => {
          setActiveWebsite(site);
          setStudioWebsite(site);
        }}
        onClose={() => setStudioWebsite(null)}
        onIterateWebsite={(instruction) => generateOrUpdateWebsite(instruction, true, true)}
        onOrderPlaced={handleAppOrderPlaced}
      />

      {/* Detailed Blueprint Image & Step-by-Step Construction Guide Studio Modal */}
      <BlueprintStudioModal
        isOpen={isBlueprintStudioOpen}
        blueprint={activeBlueprint}
        historyVersions={blueprintHistory}
        isGenerating={isBuildingBlueprint}
        buildPercent={blueprintBuildPercent}
        buildError={blueprintBuildError}
        onSelectVersion={(bp) => setActiveBlueprint(bp)}
        onClose={() => setIsBlueprintStudioOpen(false)}
        onCreateBlueprint={(prompt) =>
          generateOrUpdateBlueprint(prompt, false, activeChatIdRef.current)
        }
        onRefineBlueprint={(instruction) =>
          generateOrUpdateBlueprint(instruction, true, activeChatIdRef.current)
        }
      />
      {/* Live Built-in Word / Document Writer (no PC-Brücke needed) */}
      <LiveDocumentWriter
        documentState={liveDocument}
        onClose={() => setLiveDocument(null)}
        onUpdateText={(nextText) =>
          setLiveDocument((prev) => (prev ? { ...prev, fullText: nextText } : prev))
        }
      />

      {/* Local PC Bridge Pairing & Setup Modal */}
      <PcBridgeModal
        isOpen={isPcBridgeOpen}
        onClose={() => setIsPcBridgeOpen(false)}
        onStatusChange={setIsPcBridgeConnected}
      />

      {/* Global Actionable Computer Control HUD Banner (visible across all tabs) */}
      {computerControlNotice && (
        <div
          className={`fixed ${screenShareError ? 'top-32' : 'top-14'} left-1/2 -translate-x-1/2 z-[85] w-full max-w-lg px-4 pointer-events-auto`}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="p-3 rounded-xl bg-[#071127]/95 border border-cyan-400/45 text-slate-100 text-xs shadow-[0_14px_38px_rgba(2,6,23,0.92)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start gap-2 min-w-0">
              <Laptop className="w-4 h-4 text-cyan-300 shrink-0 mt-0.5" />
              <span className="leading-snug text-slate-100">{computerControlNotice.message}</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
              {computerControlNotice.actionUrl && (
                <a
                  href={computerControlNotice.actionUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setComputerControlNotice(null)}
                  className="px-2.5 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-xs flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>{computerControlNotice.actionLabel || 'Öffnen'}</span>
                </a>
              )}
              {computerControlNotice.needsBridgeSetup && (
                <button
                  type="button"
                  onClick={() => {
                    setComputerControlNotice(null);
                    setIsPcBridgeOpen(true);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold text-xs flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
                >
                  <Laptop className="w-3 h-3" />
                  <span>PC-Brücke</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setComputerControlNotice(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                title="Hinweis schließen"
                aria-label="Hinweis schließen"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global Bridge-Free Holographic Virtual Mouse Pointer (visible across all tabs & modals) */}
      {virtualMouseHud.visible && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-[90] transition-all duration-150 ease-out"
          style={{
            left: `${virtualMouseHud.x}px`,
            top: `${virtualMouseHud.y}px`,
          }}
        >
          <div
            className={`-translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full border flex items-center justify-center transition-transform ${
              virtualMouseHud.clicking
                ? 'scale-75 border-cyan-200 bg-cyan-400/35 shadow-[0_0_20px_rgba(34,211,238,0.9)]'
                : 'scale-100 border-sky-400/75 bg-sky-500/10 shadow-[0_0_14px_rgba(56,189,248,0.5)]'
            }`}
          >
            <svg
              viewBox="0 0 24 24"
              className="w-4 h-4 text-white drop-shadow-[0_1px_3px_rgba(2,6,23,0.95)] translate-x-1.5 translate-y-1.5"
              fill="currentColor"
            >
              <path d="M5 3l14 9-6.2 1.8L10 20z" stroke="#0284c7" strokeWidth="1.4" />
            </svg>
          </div>
          {virtualMouseHud.label && (
            <div className="ml-4 -mt-1 px-2 py-0.5 rounded bg-[#020817]/95 border border-cyan-400/50 text-[10px] font-medium text-cyan-100 whitespace-nowrap shadow-[0_4px_12px_rgba(2,6,23,0.85)]">
              {virtualMouseHud.label}
            </div>
          )}
        </div>
      )}

      {/* Global Toast Feedback Notification */}
      {appToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-[95] max-w-sm pointer-events-auto"
        >
          <div
            className={`px-3.5 py-2.5 rounded-xl border text-xs shadow-[0_14px_34px_rgba(2,6,23,0.9)] flex items-center gap-2.5 ${
              appToast.tone === 'error'
                ? 'bg-rose-950/95 border-rose-500/50 text-rose-100'
                : appToast.tone === 'success'
                  ? 'bg-emerald-950/95 border-emerald-500/45 text-emerald-100'
                  : 'bg-[#071127]/95 border-cyan-400/45 text-slate-100'
            }`}
          >
            {appToast.tone === 'error' ? (
              <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
            )}
            <span className="leading-snug flex-1">{appToast.message}</span>
            <button
              type="button"
              onClick={() => setAppToast(null)}
              className="p-1 rounded-md text-slate-300 hover:text-white transition cursor-pointer shrink-0"
              aria-label="Meldung schließen"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
