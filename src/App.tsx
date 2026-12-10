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
  deleteLocalChat,
  ensureUserProfile,
  loadAccountChatMessages,
  loadLocalChats,
  resetChatHistorySyncCache,
  saveAccountChat,
  saveLocalChat,
  subscribeUserChats,
} from './services/chatHistory';
import { listEmails, EmailMessage, markEmailAsRead, archiveEmail } from './services/gmail';
import { listCalendarEvents, CalendarEvent } from './services/calendar';
import {
  listGoogleTasks,
  createGoogleTask,
  toggleGoogleTaskStatus,
  deleteGoogleTask,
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
import { WebsiteStudioModal, GeneratedWebsite } from './components/WebsiteStudioModal';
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
import type { TwoHandZoomOptions, TwoHandZoomSample } from './services/cameraGesture';
import { HOLOGRAM_SEQUENCE, type HologramMode } from './services/hologramModels';
import {
  startScreenShareSession,
  stopScreenShareSession,
  captureScreenFrameJpegBase64,
} from './services/screenShare';

import { ArrowLeft, Play, Pause, SkipForward, X } from 'lucide-react';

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
  const [activeTab, setActiveTab] = useState<'core' | 'briefing' | 'emails' | 'calendar' | 'chat' | 'music' | 'learning' | 'tasks' | 'android' | 'voice'>('core');

  // YouTube Music State
  const [currentTrack, setCurrentTrack] = useState<MusicTrack | null>(null);
  const [isPlayingMusic, setIsPlayingMusic] = useState(false);
  const [trackStartTime, setTrackStartTime] = useState<number>(0);
  const [musicQueue, setMusicQueue] = useState<MusicTrack[]>([]);
  const [activeTimers, setActiveTimers] = useState<ActiveTimerItem[]>([]);

  // Workspace Data State
  const [emails, setEmails] = useState<EmailMessage[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>([]);
  const [tasks, setTasks] = useState<GoogleTask[]>([]);
  const [isLoadingWorkspace, setIsLoadingWorkspace] = useState(false);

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
  const [isCornerDockMinimized, setIsCornerDockMinimized] = useState(false);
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
  const isCameraEnabledRef = useRef(true);
  isCameraEnabledRef.current = isCameraEnabled;
  const cameraCaptureRef = useRef<(() => string | null) | null>(null);
  const [isScreenShared, setIsScreenShared] = useState(false);
  const isScreenSharedRef = useRef(false);
  isScreenSharedRef.current = isScreenShared;
  const [isInsideSphereView, setIsInsideSphereView] = useState(false);
  const isInsideSphereViewRef = useRef(false);
  isInsideSphereViewRef.current = isInsideSphereView;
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

  const handleCameraAutoFailed = useCallback(() => {
    setIsCameraEnabled(false);
    setIsCameraAutoInit(false);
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
  }, []);

  const startScreenShare = useCallback(async (): Promise<boolean> => {
    try {
      await startScreenShareSession(() => {
        isScreenSharedRef.current = false;
        setIsScreenShared(false);
      });
      isScreenSharedRef.current = true;
      setIsScreenShared(true);
      playJarvisActionComplete();
      return true;
    } catch (err: any) {
      isScreenSharedRef.current = false;
      setIsScreenShared(false);
      const msg = err?.message || 'Bildschirmfreigabe konnte nicht gestartet werden.';
      appendMessagesToChat(activeChatIdRef.current, [
        {
          id: createUniqueMessageId('jarvis-screen'),
          sender: 'jarvis',
          text: `${msg} Tipp: Klicke oben rechts auf „Bildschirm teilen“, um die Freigabe direkt im Browser zu erlauben.`,
          timestamp: new Date().toISOString(),
        },
      ]);
      return false;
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
    return () => {
      stopScreenShareSession();
    };
  }, []);

  // Safety Confirmation Dialog State
  const [confirmationReq, setConfirmationReq] = useState<ConfirmationRequest | null>(null);
  const [isConfirmingAction] = useState(false);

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
      const [fetchedEmails, fetchedEvents, fetchedTasks] = await Promise.allSettled([
        listEmails(15),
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

  // Periodic background email scan for urgent/emergency emails
  useEffect(() => {
    if (!user || !hasWorkspaceToken) return;
    const interval = setInterval(() => {
      loadWorkspaceData(true);
    }, 180000); // Check every 3 minutes
    return () => clearInterval(interval);
  }, [user, hasWorkspaceToken]);

  // Login handler
  const handleLogin = async () => {
    setIsLoggingIn(true);
    try {
      const result = await googleSignIn();
      if (result) {
        setUser(result.user);
        setHasWorkspaceToken(Boolean(result.accessToken));
        await ensureUserProfile(result.user).catch(() => {});
        const currentId = activeChatIdRef.current;
        const currentMsgs = messagesCacheRef.current.get(currentId) || [];
        if (currentMsgs.some((m) => m.sender === 'user' || Boolean(m.website))) {
          saveAccountChat(result.user, currentId, currentMsgs).catch(() => {});
        }
        if (result.accessToken) {
          loadWorkspaceData();
        }
      }
    } catch (err: any) {
      console.error('Google Sign in failed:', err);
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

  // Create a brand new chat session
  const handleNewChat = useCallback(() => {
    const newId = createNewChatId();
    const fresh = [createInitialGreetingMessage()];
    activeChatIdRef.current = newId;
    messagesCacheRef.current.set(newId, fresh);
    setActiveChatId(newId);
    setMessages(fresh);
    setActiveWebsite(null);
    setStudioWebsite(null);
    setActiveTab('core');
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

  // Delete a chat session from account / localStorage
  const handleDeleteChat = useCallback(
    async (chatId: string) => {
      const currentUser = userRef.current;
      messagesCacheRef.current.delete(chatId);

      if (currentUser) {
        try {
          await deleteAccountChat(currentUser.uid, chatId);
        } catch (err) {
          console.warn('Failed to delete account chat:', err);
        }
      } else {
        const remaining = deleteLocalChat(chatId);
        setChatSessions(remaining.map((c) => c.session));
      }

      if (activeChatIdRef.current === chatId) {
        handleNewChat();
      }
    },
    [handleNewChat]
  );

  // Clear current chat by starting a clean new session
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
      setIsCornerDockMinimized(false);
      setDockPopNonce((n) => n + 1);
      voiceApiRef.current.setIsThinking(false);

      const startReply = isUpdate
        ? 'Alles klar, ich überarbeite die Website. Unten rechts läuft der Fortschritt.'
        : 'Gestartet. Unten rechts läuft der Fortschritt, ich melde mich sobald alles steht.';
      const startSpeech = isUpdate
        ? 'Gestartet. Unten rechts siehst du den Fortschritt.'
        : 'Gestartet. Unten rechts erscheint die Vorschau mit Prozentangabe.';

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
          signal: AbortSignal.timeout(120000),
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
              try {
                const evt = JSON.parse(jsonStr);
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
              } catch (parseErr: any) {
                if (parseErr?.message && parseErr.message !== 'Unexpected end of JSON input') {
                  if (!String(parseErr.message).includes('JSON')) {
                    throw parseErr;
                  }
                }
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
        setIsCornerDockMinimized(false);
        setDockPopNonce((n) => n + 1);
        playJarvisActionComplete();

        const replyText = `Fertig. "${builtSite.title}" ist unten rechts bereit: ${builtSite.summary}`;
        const speechText = isUpdate
          ? 'Fertig. Die aktualisierte Website ist jetzt unten rechts sichtbar.'
          : 'Fertig. Die Website ist jetzt unten rechts einsatzbereit.';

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
              try {
                const evt = JSON.parse(jsonStr);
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
              } catch (parseErr: any) {
                if (parseErr?.message && !String(parseErr.message).includes('JSON')) {
                  throw parseErr;
                }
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
          cleanLower === 'chat löschen' ||
          cleanLower === 'lösche den chat' ||
          cleanLower === 'chat leeren' ||
          cleanLower === 'verlauf löschen' ||
          cleanLower === 'chatverlauf löschen' ||
          cleanLower === 'clear chat'
        ) {
          handleClearChat();
          voiceApiRef.current.speakText('Chatverlauf bereinigt.');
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
                await sendEmail({ to: finalTo, subject: finalSubject, body: finalBody });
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
            /(?:was\s+steht\s+im\s+kalender|welche\s+termine|nächster\s+termin|meine\s+termine|kalenderstatus)\b/i.test(cleanLower)
          ) {
            const token = await getAccessToken().catch(() => null);
            let eventsToUse = calendarEvents;
            if (token && eventsToUse.length === 0) {
              eventsToUse = await listCalendarEvents(7).catch(() => []);
              if (eventsToUse.length > 0) {
                setCalendarEvents(eventsToUse);
              }
            }
            const nextEv = eventsToUse[0];
            const msg = !token
              ? 'Bitte verbinde im Menü oben links kurz dein Google-Konto, damit ich deinen Kalender abrufen kann.'
              : nextEv
                ? `Dein nächster Termin ist "${nextEv.summary}"${nextEv.start?.dateTime ? ` am ${new Date(nextEv.start.dateTime).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}. Insgesamt sind ${eventsToUse.length} Termine geladen.`
                : 'Es stehen aktuell keine bevorstehenden Termine im Kalender.';
            appendMessagesToChat(targetChatId, [
              { id: createUniqueMessageId('msg'), sender: 'user', text: trimmedText, timestamp: new Date().toISOString() },
              {
                id: createUniqueMessageId('jarvis-cal-status'),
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

        // Direct fast-path for Website creation & iterative updates (covers size/scale & STT variants)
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
          /\b(?:erstelle|erstell|erstellen|erzeuge|erzeug|bau|baue|bauen|mach|mache|machen|generiere|generier|generieren|programmiere|programmier|programmieren|designe|entwirf|entwerfe|schreib|schreibe|entwickle|entwickel|entwickeln|kreiere|kreier|gestalte|gestalten|brauche|braucht|brauchen|möchte|will|hätte|soll|muss|kannst\s+du|zeig|öffne|starte|leg|gib\s+mir)\b/i.test(
            cleanLower
          );
        const isDirectWebsiteUpdate =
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
          voiceApiRef.current.speakText('Mark-85-Hologramm aktiviert.');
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
          voiceApiRef.current.speakText('Mark-85-Hand-Hologramm aktiviert.');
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
          voiceApiRef.current.speakText('Mark-85-Schuhe aktiviert.');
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
          voiceApiRef.current.speakText('Arc-Reactor-Hologramm aktiviert.');
          return;
        }
        if (
          lowerClean === 'zurück zur sphäre' ||
          lowerClean === 'zeige sphäre' ||
          lowerClean === 'zeig sphäre' ||
          lowerClean === 'zeige den kreis' ||
          lowerClean === 'zeig den kreis'
        ) {
          setActiveTab('core');
          setHologramMode('sphere');
          voiceApiRef.current.speakText('Sphäre aktiviert.');
          return;
        }
        if (
          lowerClean === 'nächstes hologramm' ||
          lowerClean === 'hologramm wechseln' ||
          lowerClean === 'nächste ansicht'
        ) {
          const idx = HOLOGRAM_SEQUENCE.indexOf(hologramModeRef.current);
          const nextMode = HOLOGRAM_SEQUENCE[(idx + 1) % HOLOGRAM_SEQUENCE.length];
          setActiveTab('core');
          setHologramMode(nextMode);
          const spokenMap: Record<HologramMode, string> = {
            sphere: 'Sphäre',
            ironman: 'Iron Man',
            hand: 'Hand',
            boots: 'Schuhe',
            reactor: 'Arc Reactor',
          };
          voiceApiRef.current.speakText(`${spokenMap[nextMode]} aktiviert.`);
          return;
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
        const isEmailOrTextCommand =
          !containsCustomerInquiryCue &&
          (Boolean(emailAddressMatch) ||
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
          let recipient = '';
          if (emailAddressMatch) {
            recipient = emailAddressMatch[1].trim();
          } else {
            const recipientMatch = text.match(/\ban\s+([^\s,:]+)/i);
            if (recipientMatch) {
              recipient = recipientMatch[1].trim();
            }
          }

          if (!recipient || !recipient.includes('@')) {
            recipient = user?.email || '';
          }

          let promptForAi = text;
          if (emailAddressMatch) {
            promptForAi = text.replace(emailAddressMatch[0], '').replace(/^[:\s,]+/, '').trim() || text;
          }

          voiceApiRef.current.setIsThinking(true);
          voiceApiRef.current.speakText(
            recipient
              ? `Ich verfasse den Text und versende die E-Mail an ${recipient}.`
              : 'Ich verfasse einen E-Mail-Entwurf. Bitte prüfen Sie noch den Empfänger.'
          );

          let subject = '';
          let body = '';

          try {
            const compRes = await fetch('/api/gemini/compose-email', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                prompt: promptForAi,
                recipient,
              }),
            });
            if (compRes.ok) {
              const compData = await compRes.json();
              subject = compData.subject || 'Mitteilung via J.A.R.V.I.S.';
              body = compData.body || 'Hier ist der gewünschte Text.';
            }
          } catch (e) {
            console.warn('AI compose error:', e);
          }

          if (!subject) subject = 'Mitteilung via J.A.R.V.I.S.';
          if (!body) body = promptForAi;

          if (!recipient || !recipient.includes('@')) {
            voiceApiRef.current.setIsThinking(false);
            appendMessagesToChat(targetChatId, [
              { id: createUniqueMessageId('msg'), sender: 'user', text, timestamp: new Date().toISOString() },
              {
                id: createUniqueMessageId('jarvis'),
                sender: 'jarvis',
                text: `Der Entwurf ist vorbereitet. Bitte geben Sie eine Empfänger-Adresse an.\n\nBetreff: ${subject}\n\n${body}`,
                timestamp: new Date().toISOString(),
                actions: [
                  {
                    type: 'compose_email',
                    title: 'Empfänger wählen & senden',
                    payload: { to: '', subject, body },
                  },
                ],
              },
            ]);
            return;
          }

          try {
            const { sendEmail } = await import('./services/gmail');
            await sendEmail({ to: recipient, subject, body });
            addActionLog('email_sent', `E-Mail autonom versendet an ${recipient}: "${subject}"`);
            setActionLogs(loadActionLogs());
            playJarvisActionComplete();
            voiceApiRef.current.setIsThinking(false);
            voiceApiRef.current.speakText(`E-Mail an ${recipient} versendet.`);

            appendMessagesToChat(targetChatId, [
              { id: createUniqueMessageId('msg'), sender: 'user', text, timestamp: new Date().toISOString() },
              {
                id: createUniqueMessageId('jarvis'),
                sender: 'jarvis',
                text: `E-Mail an ${recipient} versendet. Betreff: ${subject}.\n\n${body}`,
                timestamp: new Date().toISOString(),
              },
            ]);
            return;
          } catch (sendErr: any) {
            console.error('Direct email dispatch error:', sendErr);
            voiceApiRef.current.setIsThinking(false);
            const isAuthError =
              sendErr?.message?.includes('Nicht authentifiziert') ||
              sendErr?.message?.includes('401');

            if (isAuthError) {
              voiceApiRef.current.speakText(
                'Ich habe den Text verfasst. Bitte verbinden Sie sich oben rechts mit Google Workspace, um den Versand freizugeben.'
              );
            } else {
              voiceApiRef.current.speakText('Beim Senden der E-Mail ist ein Fehler aufgetreten.');
            }

            appendMessagesToChat(targetChatId, [
              { id: createUniqueMessageId('msg'), sender: 'user', text, timestamp: new Date().toISOString() },
              {
                id: createUniqueMessageId('jarvis'),
                sender: 'jarvis',
                text: isAuthError
                  ? `Der Text ist vorbereitet, kann jedoch erst nach Verbindung mit Google Workspace gesendet werden. Empfänger: ${recipient}, Betreff: ${subject}.\n\n${body}`
                  : `Fehler beim Senden an ${recipient}: ${sendErr.message}. Betreff: ${subject}.\n\n${body}`,
                timestamp: new Date().toISOString(),
                actions: [
                  {
                    type: 'send_email',
                    title: `Jetzt an ${recipient} absenden`,
                    payload: { to: recipient, subject, body },
                  },
                ],
              },
            ]);
            return;
          }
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
          /(?:was\s+siehst\s+du|(?:in|vor|aus|auf|durch)\s+(?:der|die)\s+(?:kamera|kemera|webcam)|was\s+halte\s+ich|wie\s+seh(?:e)?\s+ich|siehst\s+du\s+mich)/i.test(
            text
          );
        if (asksCameraExplicitly && !isCameraEnabledRef.current && !isSilentBackgroundTrigger) {
          setIsCameraAutoInit(false);
          setIsCameraEnabled(true);
        }
        const wantsCameraFrame =
          isCameraEnabledRef.current &&
          !isSilentBackgroundTrigger &&
          !isSelfContainedCommand &&
          (hasVisualOrAmbiguousCue || wordCount <= 5);
        const capturedImageBase64 = wantsCameraFrame ? cameraCaptureRef.current?.() || undefined : undefined;
        const wantsScreenFrame =
          isScreenSharedRef.current && !isSilentBackgroundTrigger && !isSelfContainedCommand;
        const capturedScreenBase64 = wantsScreenFrame ? captureScreenFrameJpegBase64() || undefined : undefined;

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

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let sepIdx: number;
            while ((sepIdx = buffer.indexOf('\n\n')) !== -1) {
              const eventBlock = buffer.slice(0, sepIdx);
              buffer = buffer.slice(sepIdx + 2);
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
            }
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

        const replyText = (data.reply || streamedSoFar || 'Anfrage verarbeitet.').trim();
        const speechVersion = (data.speechText || replyText).trim();

        const isSilence =
          replyText === '[SILENCE]' ||
          speechVersion === '[SILENCE]' ||
          /^\[SILENCE\]$/i.test(replyText);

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
              } else if (actType === 'open_learning') {
                if (act.payload?.tab) {
                  setLearningInitialTab(act.payload.tab as LearningVaultTab);
                } else {
                  setLearningInitialTab('personality');
                }
                setActiveTab('learning');
                playJarvisActionComplete();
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

        const uiActions = actionsList.filter((a) => {
          const t = (a?.type || '').toLowerCase();
          return (
            t !== 'set_personality' &&
            t !== 'save_preference' &&
            t !== 'toggle_camera' &&
            t !== 'toggle_screen_share' &&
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

  // Subscribe to Android USB telemetry and emit proactive [SYSTEM_EVENT] triggers (e.g. battery <= 15%)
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
            processUserQuery(
              `[SYSTEM_EVENT: Akku kritisch | Stand: ${dev.batteryLevel}% | Laden: Nein | Energiesparmodus: Aus]`,
              { isBackgroundSystemEvent: true }
            );
          }
        }
      });
    })();
    return () => {
      if (unsub) unsub();
    };
  }, [processUserQuery]);

  // Proactive check for imminent calendar appointments (starts within 15 minutes)
  useEffect(() => {
    if (!calendarEvents || calendarEvents.length === 0) return;
    const nowMs = Date.now();
    for (const ev of calendarEvents) {
      const startIso = ev.start?.dateTime;
      if (!startIso) continue;
      const diffMinutes = Math.round((new Date(startIso).getTime() - nowMs) / 60000);
      if (diffMinutes >= 1 && diffMinutes <= 15) {
        const key = `event-soon-${ev.id || ev.summary}-${startIso}`;
        if (!triggeredSystemEventsRef.current.has(key)) {
          triggeredSystemEventsRef.current.add(key);
          const timeStr = new Date(startIso).toLocaleTimeString('de-DE', {
            hour: '2-digit',
            minute: '2-digit',
          });
          processUserQuery(
            `[SYSTEM_EVENT: Bevorstehender Termin | Titel: ${ev.summary || 'Termin'} | Beginn: ${timeStr} | In: ${diffMinutes} Minuten]`,
            { isBackgroundSystemEvent: true }
          );
          break;
        }
      }
    }
  }, [calendarEvents, processUserQuery]);

  // Clean up pending countdown timers on unmount
  useEffect(() => {
    return () => {
      activeTimersRef.current.forEach((id) => window.clearTimeout(id));
      activeTimersRef.current = [];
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
          voice.speakText('Posteingang wird synchronisiert und geprüft, Sir.');
          const res = await loadWorkspaceData(true);
          if (!res.authenticated) {
            const msg =
              'Sir, für den Zugriff auf Ihren Gmail-Posteingang verbinden Sie bitte oben rechts kurz Ihr Google-Konto.';
            voice.speakText(msg);
            appendMessagesToChat(targetChatId, [
              { id: createUniqueMessageId('jarvis'), sender: 'jarvis', text: msg, timestamp: new Date().toISOString() },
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
              ? `Posteingang synchronisiert, Sir. Sie haben **${unread} ungelesene** von ${res.emails.length} aktuellen E-Mails:\n\n${previewLines}`
              : 'Posteingang synchronisiert, Sir. Es liegen aktuell keine neuen Nachrichten vor.';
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
          voice.speakText('Kalenderdaten werden abgerufen, Sir.');
          const res = await loadWorkspaceData();
          if (!res.authenticated) {
            const msg =
              'Sir, für den Zugriff auf Ihren Google Kalender verbinden Sie bitte oben rechts kurz Ihr Google-Konto.';
            voice.speakText(msg);
            appendMessagesToChat(targetChatId, [
              { id: createUniqueMessageId('jarvis'), sender: 'jarvis', text: msg, timestamp: new Date().toISOString() },
            ]);
            return;
          }
          const previewLines = res.events
            .slice(0, 5)
            .map((ev) => {
              const startRaw = ev.start?.dateTime || ev.start?.date || '';
              const when = startRaw ? new Date(startRaw).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : 'Demnächst';
              return `• **${ev.summary || 'Termin'}** (${when})`;
            })
            .join('\n');
          const summaryText =
            res.events.length > 0
              ? `Ihre bevorstehende Tagesagenda (${res.events.length} Termine), Sir:\n\n${previewLines}`
              : 'Ihr Kalender zeigt für die kommenden Tage keine eingetragenen Termine, Sir.';
          appendMessagesToChat(targetChatId, [
            {
              id: createUniqueMessageId('jarvis'),
              sender: 'jarvis',
              text: summaryText,
              timestamp: new Date().toISOString(),
            },
          ]);
        } catch (err) {
          console.error('Refresh calendar error:', err);
        }
      })();
    } else if (type === 'send_email') {
      const to = (act.payload?.to || user?.email || '').trim();
      const subject = act.payload?.subject || 'Mitteilung via J.A.R.V.I.S.';
      const body =
        act.payload?.body ||
        act.payload?.text ||
        `Hallo,\n\nich wollte mich kurz bei dir melden.\n\nBeste Grüße,\n${user?.displayName || 'Ihr Nutzer'}`;

      if (!to || !to.includes('@')) {
        handleTriggerAction({
          type: 'compose_email',
          payload: { to: '', subject, body },
        });
        return;
      }

      (async () => {
        try {
          const { sendEmail } = await import('./services/gmail');
          await sendEmail({ to, subject, body });
          addActionLog('email_sent', `E-Mail an ${to} versendet: "${subject}"`);
          setActionLogs(loadActionLogs());
          playJarvisActionComplete();
          voice.speakText(`E-Mail an ${to} wurde erfolgreich versendet, Sir.`);
          appendMessagesToChat(targetChatId, [
            {
              id: createUniqueMessageId('jarvis'),
              sender: 'jarvis',
              text: `E-Mail an **${to}** ("${subject}") wurde erfolgreich versendet, Sir.`,
              timestamp: new Date().toISOString(),
            },
          ]);
        } catch (err: any) {
          const errText =
            'Sir, die E-Mail konnte nicht versendet werden. Bitte prüfen Sie Ihre Verbindung zu Google Workspace.';
          voice.speakText(errText);
          appendMessagesToChat(targetChatId, [
            { id: createUniqueMessageId('jarvis'), sender: 'jarvis', text: errText, timestamp: new Date().toISOString() },
          ]);
        }
      })();
    } else if (type === 'draft_email' || type === 'compose_email') {
      const to = (act.payload?.to || user?.email || '').trim();
      const subject = act.payload?.subject || 'Projekt-Update';
      const body =
        act.payload?.body ||
        act.payload?.text ||
        `Hallo,\n\nich wollte dir ein kurzes Update zu unseren aktuellen Fortschritten geben.\n\nBeste Grüße,\n${user?.displayName || 'Ihr Nutzer'}`;

      setConfirmationReq({
        type: 'send_email',
        title: 'E-Mail absenden',
        description: to
          ? `Jarvis schlägt vor, folgende E-Mail an ${to} zu senden:`
          : 'Bitte geben Sie eine gültige Empfänger-Adresse ein:',
        details: {
          Empfänger: to || '(Empfänger eingeben)',
          Betreff: subject,
          Inhalt: body,
        },
        emailDraft: {
          to,
          subject,
          body,
        },
        onConfirm: async (editedData?: { to: string; subject: string; body: string }) => {
          const finalTo = (editedData?.to || to).trim();
          const finalSubject = editedData?.subject || subject;
          const finalBody = editedData?.body || body;
          const { sendEmail } = await import('./services/gmail');
          await sendEmail({
            to: finalTo,
            subject: finalSubject,
            body: finalBody,
          });
          addActionLog('email_sent', `E-Mail an ${finalTo} versendet: "${finalSubject}"`);
          setActionLogs(loadActionLogs());
          playJarvisActionComplete();
          voice.speakText(`E-Mail an ${finalTo} wurde erfolgreich versendet, Sir.`);
        },
      });
    } else if (type === 'create_event') {
      const summary = String(act.payload?.summary || act.title || 'Neuer Termin').trim();
      const rawStart = String(act.payload?.startDateTime || '').trim();
      const parsedStartMs = rawStart ? Date.parse(rawStart.replace(' ', 'T')) : NaN;
      const startIso = rawStart && !Number.isNaN(parsedStartMs)
        ? rawStart.replace(' ', 'T')
        : new Date(Date.now() + 3600000).toISOString();
      const rawEnd = String(act.payload?.endDateTime || '').trim();
      const parsedEndMs = rawEnd ? Date.parse(rawEnd.replace(' ', 'T')) : NaN;
      const baseStartMs = !Number.isNaN(Date.parse(startIso)) ? Date.parse(startIso) : Date.now() + 3600000;
      const endIso = rawEnd && !Number.isNaN(parsedEndMs)
        ? rawEnd.replace(' ', 'T')
        : new Date(baseStartMs + 3600000).toISOString();
      const description = typeof act.payload?.description === 'string' ? act.payload.description.trim() : undefined;
      const location = typeof act.payload?.location === 'string' ? act.payload.location.trim() : undefined;

      const formatDe = (iso: string) => {
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return iso;
        return d.toLocaleString('de-DE', {
          timeZone: 'Europe/Berlin',
          dateStyle: 'medium',
          timeStyle: 'short',
        });
      };

      setConfirmationReq({
        type: 'create_event',
        title: 'Kalendertermin eintragen',
        description: 'Soll J.A.R.V.I.S. diesen Termin in deinem Google Kalender anlegen?',
        details: {
          Titel: summary,
          Beginn: formatDe(startIso),
          Ende: formatDe(endIso),
          ...(location ? { Ort: location } : {}),
          ...(description ? { Notiz: description } : {}),
        },
        onConfirm: async () => {
          const token = await getAccessToken();
          if (!token) {
            throw new Error('Bitte melde dich zuerst oben links im Menü mit Google an, um Termine einzutragen.');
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
          const confirmText = `Termin "${summary}" am ${formatDe(startIso)} wurde in deinem Google Kalender eingetragen.`;
          voice.speakText(confirmText);
          appendMessagesToChat(targetChatId, [
            {
              id: createUniqueMessageId('jarvis-cal'),
              sender: 'jarvis',
              text: confirmText,
              timestamp: new Date().toISOString(),
            },
          ]);
          void loadWorkspaceData();
        },
      });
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
    if (t === 'open_learning') { setActiveTab('learning'); return; }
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

        const anyDiscordAlarm = (data.triaged || []).some((t: any) => t.discordAlertSent);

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
        if (anyDiscordAlarm) {
          voice.speakText(
            'Wichtige E-Mail erkannt: Ich habe sofort einen Alarm an den Discord-Kanal gesendet.'
          );
        } else {
          voice.speakText(
            'Die E-Mail-Auswertung ist fertig. Prioritäten stehen und Entwürfe liegen bereit.'
          );
        }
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
  const handleAddTask = async (title: string, opts?: { notes?: string; due?: string }) => {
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
    } catch (err) {
      console.error(err);
    }
  };

  const handleMarkEmailRead = async (emailId: string) => {
    await markEmailAsRead(emailId);
    setEmails((prev) => prev.map((e) => (e.id === emailId ? { ...e, isUnread: false } : e)));
  };

  const handleArchiveEmail = async (emailId: string) => {
    await archiveEmail(emailId);
    setEmails((prev) => prev.filter((e) => e.id !== emailId));
    addActionLog('email_triaged', 'E-Mail archiviert');
    setActionLogs(loadActionLogs());
    playJarvisActionComplete();
  };

  const handleToggleTask = async (id: string, currentStatus: 'needsAction' | 'completed') => {
    const newStatus = currentStatus === 'completed' ? 'needsAction' : 'completed';
    setTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, status: newStatus } : t))
    );
    try {
      await toggleGoogleTaskStatus(id, newStatus);
    } catch (err) {
      console.error('Toggle task error:', err);
      // Rollback optimistic update on failure
      setTasks((prev) =>
        prev.map((t) => (t.id === id ? { ...t, status: currentStatus } : t))
      );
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
    } catch (err) {
      console.error('Delete task error:', err);
      setTasks(previousTasks);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-cyan-500 selection:text-slate-950">
      {/* Top-Left Minimal 3-Line Menu Trigger */}
      <HeaderNav onOpenDrawer={() => setIsDrawerOpen(true)} />

      {/* Corner 3-Line Menu Drawer: Camera Toggle, Account & Chat History */}
      <ChatHistoryDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        user={user}
        chats={chatSessions}
        activeChatId={activeChatId}
        isLoadingChats={isLoadingChats}
        isLoggingIn={isLoggingIn}
        isCameraEnabled={isCameraEnabled}
        onToggleCamera={(next) => {
          setIsCameraAutoInit(false);
          const resolved = typeof next === 'boolean' ? next : !isCameraEnabledRef.current;
          setIsCameraEnabled(resolved);
          liveVoiceCameraSyncRef.current(resolved);
        }}
        isScreenShared={isScreenShared}
        onToggleScreenShare={toggleScreenShare}
        isAlwaysListening={voice.isAlwaysListening}
        isSpeaking={voice.isSpeaking}
        onToggleAlwaysListening={voice.toggleAlwaysListening}
        onStopSpeaking={voice.stopSpeaking}
        onSelectChat={handleSelectChat}
        onNewChat={handleNewChat}
        onDeleteChat={handleDeleteChat}
        isLiveVoiceActive={liveVoice.isActive}
        onToggleLiveVoice={toggleLiveVoiceCoordinated}
        onOpenBlueprints={() => setIsBlueprintStudioOpen(true)}
        onOpenLearning={() => {
          setLearningInitialTab('personality');
          setActiveTab('learning');
        }}
        onLogin={handleLogin}
        onLogout={handleLogout}
      />

      {/* Main Layout: Pure Core View or Sub-Hub */}
      {activeTab === 'core' ? (
        <main className="w-full h-screen flex items-center justify-center overflow-hidden">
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
            onCameraAutoFailed={handleCameraAutoFailed}
            onRegisterFrameCapture={registerCameraFrameCapture}
            spreadGestureOptions={CAMERA_SPREAD_GESTURE_OPTIONS}
            onEvaluateZoomSample={evaluateCameraZoomGesture}
            onResetSphereView={handleResetSphereView}
            isInsideSphereView={isInsideSphereView}
            isLiveVoiceActive={liveVoice.isActive}
            onEndLiveVoice={stopLiveVoiceCoordinated}
            isScreenShared={isScreenShared}
            onToggleScreenShare={toggleScreenShare}
            hologramMode={hologramMode}
            onHologramModeChange={setHologramMode}
          />
        </main>
      ) : (
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 pt-14 pb-6 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <button
              type="button"
              onClick={() => setActiveTab('core')}
              className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-slate-800 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Zurück</span>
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
            isLoading={isLoadingWorkspace}
            onRefresh={() => loadWorkspaceData(true)}
            onRunTriage={() => handleRunEmailTriage()}
            onRequestSendEmail={(req) => setConfirmationReq(req)}
            onRequestCreateMeeting={(req) => setConfirmationReq(req)}
            calendarEvents={calendarEvents}
            isWorkspaceConnected={hasWorkspaceToken}
            onConnectGoogle={handleLogin}
            userMd={userMd}
            onOpenUserMdSettings={() => {
              setLearningInitialTab('skills');
              setActiveTab('learning');
            }}
            onEmailReplyConfirmed={(emailId) => {
              addActionLog('email_sent', `Kundenanfrage / E-Mail-Antwort bestätigt und gesendet (${emailId})`);
              setActionLogs(loadActionLogs());
            }}
            onMarkAsRead={handleMarkEmailRead}
            onArchiveEmail={handleArchiveEmail}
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
                setIsCameraAutoInit(false);
                setIsCameraEnabled(true);
              }
              liveVoice.toggleCameraShared();
            }}
            onSendTextTurn={liveVoice.sendTextTurn}
            onClearTranscript={liveVoice.clearTranscript}
            onOpenSphere={() => setActiveTab('core')}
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
      />

      {/* Bottom Persistent Website Corner Dock */}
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
        />
      )}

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
      />

      {/* Bottom Persistent Technical Blueprint Corner Dock */}
      {!isBlueprintStudioOpen && (
        <BlueprintCornerDock
          blueprint={activeBlueprint}
          historyVersions={blueprintHistory}
          isBuilding={isBuildingBlueprint}
          buildPercent={blueprintBuildPercent}
          buildError={blueprintBuildError}
          isMinimized={isBlueprintDockMinimized}
          hasWebsiteDockBelow={Boolean(activeWebsite || isBuildingWebsite || websiteBuildError)}
          onToggleMinimize={setIsBlueprintDockMinimized}
          onExpandStudio={(bp) => {
            setActiveBlueprint(bp);
            setIsBlueprintStudioOpen(true);
          }}
          onSelectVersion={(bp) => setActiveBlueprint(bp)}
          onDismissError={() => setBlueprintBuildError(null)}
        />
      )}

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
    </div>
  );
}
