import { useState, useRef, useCallback, useEffect } from 'react';
import type { JarvisVoiceName } from './useJarvisVoice';
import type { PersonalityConfig } from '../services/memory';

export type LiveConversationStatus = 'idle' | 'connecting' | 'connected' | 'error';

export interface LiveVoiceSource {
  title: string;
  uri: string;
}

export interface LiveVoiceTurn {
  id: string;
  role: 'user' | 'jarvis';
  text: string;
  timestamp: string;
  sources?: LiveVoiceSource[];
}

export interface LiveVoiceStartContext {
  voiceName: JarvisVoiceName;
  personality: PersonalityConfig;
  memories: Array<{ text: string; category?: string }>;
  workspaceContext: Record<string, any>;
  activeWebsiteContext: { title: string; summary?: string } | null;
  userName: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
}

interface UseLiveVoiceConversationOptions {
  getStartContext: () => LiveVoiceStartContext;
  captureCameraFrame?: () => string | null;
  captureScreenFrame?: () => string | null;
  isScreenShared?: boolean;
  defaultCameraShared?: boolean;
  onAction?: (action: { type: string; title?: string; description?: string; payload?: Record<string, any> }) => void;
  onTurnCommitted?: (turn: { userText?: string; jarvisText?: string; sources?: LiveVoiceSource[] }) => void;
  onBeforeStart?: () => void;
}

function downsampleFloat32ToInt16(input: Float32Array, inputSampleRate: number): Int16Array {
  if (inputSampleRate === 16000) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }
  const ratio = inputSampleRate / 16000;
  const outLen = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += input[j];
      count++;
    }
    const sample = count > 0 ? sum / count : 0;
    const clamped = Math.max(-1, Math.min(1, sample));
    out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  return out;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + step, bytes.length)));
  }
  return window.btoa(binary);
}

function int16ToBase64(pcm: Int16Array): string {
  return uint8ToBase64(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength));
}

function decodePcm16LeBase64ToFloat32(base64: string): { samples: Float32Array; rms: number } {
  const binary = window.atob(base64);
  const byteLen = binary.length;
  const bytes = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const sampleCount = Math.floor(byteLen / 2);
  const float32 = new Float32Array(sampleCount);
  const view = new DataView(bytes.buffer);
  let sumSq = 0;
  for (let i = 0; i < sampleCount; i++) {
    const int16 = view.getInt16(i * 2, true);
    const norm = int16 / 32768;
    float32[i] = norm;
    sumSq += norm * norm;
  }
  const rms = sampleCount > 0 ? Math.sqrt(sumSq / sampleCount) : 0;
  return { samples: float32, rms };
}

function buildLiveVoiceWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws/live-voice`;
}

const ECHO_COOLDOWN_AFTER_AI_MS = 900;

function normalizeForEchoCheck(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter((w) => w.length >= 2);
}

function isLikelySelfEchoTranscript(candidate: string, aiReference: string): boolean {
  const candWords = normalizeForEchoCheck(candidate);
  const aiWords = normalizeForEchoCheck(aiReference);
  if (candWords.length === 0 || aiWords.length === 0) return false;
  const candJoined = candWords.join(' ');
  const aiJoined = aiWords.join(' ');
  if (candJoined.length >= 4 && aiJoined.includes(candJoined)) return true;
  if (candWords.length <= 2) {
    return candWords.every((w) => aiWords.includes(w));
  }
  const aiSet = new Set(aiWords);
  let hits = 0;
  for (const w of candWords) {
    if (aiSet.has(w)) hits++;
  }
  return hits / candWords.length >= 0.6;
}

export function useLiveVoiceConversation(options: UseLiveVoiceConversationOptions) {
  const [status, setStatus] = useState<LiveConversationStatus>('idle');
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isAiSpeaking, setIsAiSpeaking] = useState(false);
  const [isCameraShared, setIsCameraShared] = useState(false);
  const [inputLevel, setInputLevel] = useState(0);
  const [outputLevel, setOutputLevel] = useState(0);
  const [liveUserText, setLiveUserText] = useState('');
  const [liveAiText, setLiveAiText] = useState('');
  const [turns, setTurns] = useState<LiveVoiceTurn[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toolStatusText, setToolStatusText] = useState<string | null>(null);
  const [startedAtMs, setStartedAtMs] = useState<number | null>(null);

  const optionsRef = useRef(options);
  optionsRef.current = options;

  const statusRef = useRef<LiveConversationStatus>('idle');
  const isMicMutedRef = useRef(false);
  const isCameraSharedRef = useRef(false);
  const wsRef = useRef<WebSocket | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const inputSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const silentGainRef = useRef<GainNode | null>(null);

  const outputCtxRef = useRef<AudioContext | null>(null);
  const nextPlayTimeRef = useRef<number>(0);
  const activeOutputSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const videoIntervalRef = useRef<number | null>(null);

  const isAiSpeakingRef = useRef(false);
  const aiSpeechEndCooldownUntilRef = useRef(0);
  const lastAiSpeechEndAtRef = useRef(0);
  const lastAiSpokenTextRef = useRef('');
  const sentMuteStreamEndRef = useRef(false);

  const liveUserAccRef = useRef('');
  const liveAiAccRef = useRef('');
  const pendingSourcesRef = useRef<LiveVoiceSource[]>([]);

  const isEchoGateActive = useCallback(() => {
    return (
      isAiSpeakingRef.current ||
      activeOutputSourcesRef.current.size > 0 ||
      Date.now() < aiSpeechEndCooldownUntilRef.current
    );
  }, []);

  const clearOutputQueue = useCallback((cooldownMs = 0) => {
    for (const src of activeOutputSourcesRef.current) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already stopped sources
      }
    }
    activeOutputSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextPlayTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextPlayTimeRef.current = 0;
    }
    isAiSpeakingRef.current = false;
    if (cooldownMs > 0) {
      const nowMs = Date.now();
      lastAiSpeechEndAtRef.current = nowMs;
      aiSpeechEndCooldownUntilRef.current = Math.max(aiSpeechEndCooldownUntilRef.current, nowMs + cooldownMs);
    } else {
      aiSpeechEndCooldownUntilRef.current = 0;
      sentMuteStreamEndRef.current = false;
    }
    setIsAiSpeaking(false);
    setOutputLevel(0);
  }, []);

  const commitLiveTurn = useCallback(() => {
    const userFinal = liveUserAccRef.current.replace(/\s+/g, ' ').trim();
    const rawAiFinal = liveAiAccRef.current.replace(/\s+/g, ' ').trim();
    const isRefusalText =
      /\b(?:i'?m|i\s+am)\s+(?:just|only|merely|strictly)?\s*(?:a|an)\s+(?:large\s+)?(?:language|text(?:-based)?)\s*(?:model|ai|assistant)\b|\b(?:can'?t|cannot|unable\s+to)\s+(?:help|assist)\s+with\s+that\b/i.test(
        rawAiFinal
      );
    const aiFinal = isRefusalText
      ? 'Verstanden. Sag mir kurz, was ich konkret für dich starten oder prüfen soll.'
      : rawAiFinal;
    const sources = pendingSourcesRef.current.length ? [...pendingSourcesRef.current] : undefined;

    liveUserAccRef.current = '';
    liveAiAccRef.current = '';
    pendingSourcesRef.current = [];
    setLiveUserText('');
    setLiveAiText('');

    if (!userFinal && !aiFinal) return;

    const nowIso = new Date().toISOString();
    const newEntries: LiveVoiceTurn[] = [];
    if (userFinal) {
      newEntries.push({
        id: `lv-u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'user',
        text: userFinal,
        timestamp: nowIso,
      });
    }
    if (aiFinal) {
      newEntries.push({
        id: `lv-a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'jarvis',
        text: aiFinal,
        timestamp: nowIso,
        sources,
      });
    }
    if (newEntries.length > 0) {
      setTurns((prev) => [...prev, ...newEntries].slice(-80));
      optionsRef.current.onTurnCommitted?.({
        userText: userFinal || undefined,
        jarvisText: aiFinal || undefined,
        sources,
      });
    }
  }, []);

  const cleanupMediaAndSocket = useCallback(() => {
    if (videoIntervalRef.current !== null) {
      window.clearInterval(videoIntervalRef.current);
      videoIntervalRef.current = null;
    }

    clearOutputQueue();

    if (processorRef.current) {
      try {
        processorRef.current.onaudioprocess = null;
        processorRef.current.disconnect();
      } catch {}
      processorRef.current = null;
    }
    if (inputSourceRef.current) {
      try {
        inputSourceRef.current.disconnect();
      } catch {}
      inputSourceRef.current = null;
    }
    if (silentGainRef.current) {
      try {
        silentGainRef.current.disconnect();
      } catch {}
      silentGainRef.current = null;
    }
    if (inputCtxRef.current) {
      try {
        void inputCtxRef.current.close();
      } catch {}
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      try {
        void outputCtxRef.current.close();
      } catch {}
      outputCtxRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      micStreamRef.current = null;
    }
    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'stop' }));
        }
        wsRef.current.close();
      } catch {}
      wsRef.current = null;
    }

    setInputLevel(0);
    setOutputLevel(0);
    setIsAiSpeaking(false);
    setToolStatusText(null);
  }, [clearOutputQueue]);

  const stopConversation = useCallback(() => {
    commitLiveTurn();
    statusRef.current = 'idle';
    setStatus('idle');
    setStartedAtMs(null);
    setIsMicMuted(false);
    isMicMutedRef.current = false;
    cleanupMediaAndSocket();
  }, [cleanupMediaAndSocket, commitLiveTurn]);

  const enqueuePcm24kAudio = useCallback((base64Audio: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const { samples, rms } = decodePcm16LeBase64ToFloat32(base64Audio);
    if (samples.length === 0) return;

    const buffer = ctx.createBuffer(1, samples.length, 24000);
    buffer.getChannelData(0).set(samples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(nextPlayTimeRef.current, now);
    nextPlayTimeRef.current = startAt + buffer.duration;

    activeOutputSourcesRef.current.add(source);
    if (!isAiSpeakingRef.current) {
      isAiSpeakingRef.current = true;
      setInputLevel(0);
      if (!sentMuteStreamEndRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
        sentMuteStreamEndRef.current = true;
        try {
          wsRef.current.send(JSON.stringify({ type: 'audioStreamEnd' }));
        } catch {
          // Ignore send failure
        }
      }
    }
    const remainingMs = Math.max(0, (nextPlayTimeRef.current - now) * 1000);
    aiSpeechEndCooldownUntilRef.current = Math.max(
      aiSpeechEndCooldownUntilRef.current,
      Date.now() + remainingMs + ECHO_COOLDOWN_AFTER_AI_MS
    );
    setIsAiSpeaking(true);
    setOutputLevel(Math.min(100, Math.max(8, Math.round(rms * 380))));

    source.onended = () => {
      activeOutputSourcesRef.current.delete(source);
      if (activeOutputSourcesRef.current.size === 0) {
        const endNowMs = Date.now();
        isAiSpeakingRef.current = false;
        lastAiSpeechEndAtRef.current = endNowMs;
        aiSpeechEndCooldownUntilRef.current = Math.max(
          aiSpeechEndCooldownUntilRef.current,
          endNowMs + ECHO_COOLDOWN_AFTER_AI_MS
        );
        setIsAiSpeaking(false);
        setOutputLevel(0);
      }
    };

    try {
      source.start(startAt);
    } catch {
      activeOutputSourcesRef.current.delete(source);
    }
  }, []);

  const startConversation = useCallback(async () => {
    if (statusRef.current === 'connecting' || statusRef.current === 'connected') {
      return;
    }

    optionsRef.current.onBeforeStart?.();
    cleanupMediaAndSocket();
    liveUserAccRef.current = '';
    liveAiAccRef.current = '';
    pendingSourcesRef.current = [];
    setLiveUserText('');
    setLiveAiText('');
    setErrorMessage(null);
    setToolStatusText(null);

    statusRef.current = 'connecting';
    setStatus('connecting');
    const shouldShareCam = optionsRef.current.defaultCameraShared ?? isCameraSharedRef.current;
    isCameraSharedRef.current = Boolean(shouldShareCam);
    setIsCameraShared(Boolean(shouldShareCam));

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Dieser Browser unterstützt keinen Mikrofonzugriff.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (statusRef.current !== 'connecting') {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      micStreamRef.current = stream;

      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

      const inputCtx = new AudioCtx();
      inputCtxRef.current = inputCtx;
      if (inputCtx.state === 'suspended') {
        await inputCtx.resume();
      }

      let outputCtx: AudioContext;
      try {
        outputCtx = new AudioCtx({ sampleRate: 24000 });
      } catch {
        outputCtx = new AudioCtx();
      }
      outputCtxRef.current = outputCtx;
      if (outputCtx.state === 'suspended') {
        await outputCtx.resume();
      }
      nextPlayTimeRef.current = outputCtx.currentTime;

      const ws = new WebSocket(buildLiveVoiceWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        if (wsRef.current !== ws || statusRef.current === 'idle') return;
        const startCtx = optionsRef.current.getStartContext();
        ws.send(
          JSON.stringify({
            type: 'start',
            voiceName: startCtx.voiceName,
            personality: startCtx.personality,
            memories: startCtx.memories,
            workspaceContext: startCtx.workspaceContext,
            activeWebsiteContext: startCtx.activeWebsiteContext,
            userName: startCtx.userName,
            history: startCtx.history,
          })
        );
      };

      ws.onmessage = (event) => {
        if (wsRef.current !== ws) return;
        try {
          const msg = JSON.parse(String(event.data || '{}'));
          if (msg.type === 'ready') {
            statusRef.current = 'connected';
            setStatus('connected');
            setStartedAtMs(Date.now());
            setErrorMessage(null);
          } else if (msg.type === 'audio' && typeof msg.data === 'string') {
            enqueuePcm24kAudio(msg.data);
          } else if (msg.type === 'inputTranscript' && typeof msg.text === 'string') {
            const incomingText = msg.text.trim();
            const recentAiRef = `${lastAiSpokenTextRef.current} ${liveAiAccRef.current}`.trim();
            const withinEchoWindow =
              isEchoGateActive() ||
              (lastAiSpeechEndAtRef.current > 0 &&
                Date.now() - lastAiSpeechEndAtRef.current < 5500);
            if (
              incomingText &&
              withinEchoWindow &&
              recentAiRef &&
              isLikelySelfEchoTranscript(incomingText, recentAiRef)
            ) {
              return;
            }
            // If AI is actively outputting audio and echo gate is closed, ignore stray interim noise
            if (isAiSpeakingRef.current && !msg.isFinal) {
              return;
            }
            // If user starts a new turn while previous AI text wasn't flushed yet, commit previous turn cleanly
            if (liveAiAccRef.current.trim()) {
              commitLiveTurn();
            }
            if (msg.isFinal) {
              if (incomingText) {
                liveUserAccRef.current = liveUserAccRef.current
                  ? `${liveUserAccRef.current} ${incomingText}`
                  : incomingText;
              }
            } else {
              liveUserAccRef.current = msg.text;
            }
            setLiveUserText(liveUserAccRef.current.trim());
          } else if (msg.type === 'outputTranscript' && typeof msg.text === 'string') {
            liveAiAccRef.current += msg.text;
            lastAiSpokenTextRef.current = liveAiAccRef.current.slice(-600);
            setLiveAiText(liveAiAccRef.current.trim());
          } else if (msg.type === 'interrupted') {
            clearOutputQueue(400);
            commitLiveTurn();
          } else if (msg.type === 'turnComplete') {
            setToolStatusText(null);
            commitLiveTurn();
          } else if (msg.type === 'toolStatus') {
            if (msg.status === 'running') {
              setToolStatusText(`Live-Suche: ${msg.label || ''}`.trim());
            } else {
              setToolStatusText(null);
              if (Array.isArray(msg.sources)) {
                pendingSourcesRef.current = msg.sources;
              }
            }
          } else if (msg.type === 'action' && msg.action) {
            optionsRef.current.onAction?.(msg.action);
          } else if (msg.type === 'error') {
            setErrorMessage(msg.message || 'Live-Sprachgespräch unterbrochen.');
            statusRef.current = 'error';
            setStatus('error');
            cleanupMediaAndSocket();
          } else if (msg.type === 'closed') {
            if (statusRef.current === 'connected' || statusRef.current === 'connecting') {
              commitLiveTurn();
              statusRef.current = 'idle';
              setStatus('idle');
              setStartedAtMs(null);
              cleanupMediaAndSocket();
            }
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onerror = () => {
        if (wsRef.current !== ws) return;
        setErrorMessage('Verbindung zum Live-Sprachserver fehlgeschlagen.');
        statusRef.current = 'error';
        setStatus('error');
        cleanupMediaAndSocket();
      };

      ws.onclose = () => {
        if (wsRef.current !== ws) return;
        if (statusRef.current === 'connected' || statusRef.current === 'connecting') {
          commitLiveTurn();
          statusRef.current = 'idle';
          setStatus('idle');
          setStartedAtMs(null);
          cleanupMediaAndSocket();
        }
      };

      // Wire 16kHz PCM microphone capture
      const source = inputCtx.createMediaStreamSource(stream);
      inputSourceRef.current = source;
      const processor = inputCtx.createScriptProcessor(2048, 1, 1);
      processorRef.current = processor;
      const silentGain = inputCtx.createGain();
      silentGain.gain.value = 0;
      silentGainRef.current = silentGain;

      processor.onaudioprocess = (ev) => {
        if (statusRef.current === 'idle' || statusRef.current === 'error') return;
        const inputData = ev.inputBuffer.getChannelData(0);
        const gatedByAi = isEchoGateActive();
        if (isMicMutedRef.current || gatedByAi) {
          setInputLevel(0);
          return;
        }
        if (sentMuteStreamEndRef.current) {
          sentMuteStreamEndRef.current = false;
        }

        let sumSq = 0;
        for (let i = 0; i < inputData.length; i++) {
          sumSq += inputData[i] * inputData[i];
        }
        const rms = Math.sqrt(sumSq / Math.max(1, inputData.length));
        const normalizedLevel = Math.min(100, Math.round(rms * 460));
        setInputLevel(normalizedLevel);

        const activeWs = wsRef.current;
        if (activeWs && activeWs.readyState === WebSocket.OPEN) {
          const pcm16 = downsampleFloat32ToInt16(inputData, inputCtx.sampleRate);
          activeWs.send(
            JSON.stringify({
              type: 'audio',
              audio: int16ToBase64(pcm16),
            })
          );
        }
      };

      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(inputCtx.destination);

      // Continuous camera & screen frame sharing during live conversation
      let frameTick = 0;
      videoIntervalRef.current = window.setInterval(() => {
        const activeWs = wsRef.current;
        if (!activeWs || activeWs.readyState !== WebSocket.OPEN || statusRef.current !== 'connected') {
          return;
        }
        const shareScreen = Boolean(optionsRef.current.isScreenShared);
        const shareCam = isCameraSharedRef.current;
        if (!shareScreen && !shareCam) return;

        frameTick++;
        const screenFrame = shareScreen ? optionsRef.current.captureScreenFrame?.() : null;
        const camFrame = shareCam ? optionsRef.current.captureCameraFrame?.() : null;

        if (screenFrame && camFrame) {
          const frame = frameTick % 2 === 0 ? screenFrame : camFrame;
          activeWs.send(JSON.stringify({ type: 'video', image: frame }));
        } else if (screenFrame) {
          activeWs.send(JSON.stringify({ type: 'video', image: screenFrame }));
        } else if (camFrame) {
          activeWs.send(JSON.stringify({ type: 'video', image: camFrame }));
        }
      }, 650);
    } catch (err: any) {
      const msg =
        err?.name === 'NotAllowedError'
          ? 'Mikrofonzugriff wurde blockiert. Bitte im Browser freigeben.'
          : err?.message || 'Live-Sprachgespräch konnte nicht gestartet werden.';
      setErrorMessage(msg);
      statusRef.current = 'error';
      setStatus('error');
      cleanupMediaAndSocket();
    }
  }, [cleanupMediaAndSocket, clearOutputQueue, commitLiveTurn, enqueuePcm24kAudio, isEchoGateActive]);

  const toggleConversation = useCallback(() => {
    if (statusRef.current === 'connected' || statusRef.current === 'connecting') {
      stopConversation();
    } else {
      void startConversation();
    }
  }, [startConversation, stopConversation]);

  const toggleMicMute = useCallback(() => {
    setIsMicMuted((prev) => {
      const next = !prev;
      isMicMutedRef.current = next;
      if (next) {
        setInputLevel(0);
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'audioStreamEnd' }));
        }
      }
      return next;
    });
  }, []);

  const toggleCameraShared = useCallback((forced?: boolean) => {
    setIsCameraShared((prev) => {
      const next = typeof forced === 'boolean' ? forced : !prev;
      isCameraSharedRef.current = next;
      return next;
    });
  }, []);

  const interruptOutput = useCallback(() => {
    clearOutputQueue(400);
    commitLiveTurn();
  }, [clearOutputQueue, commitLiveTurn]);

  const sendTextTurn = useCallback(
    async (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      if (statusRef.current === 'idle' || statusRef.current === 'error') {
        await startConversation();
      }
      const trySend = (attempt = 0) => {
        const ws = wsRef.current;
        if (ws && ws.readyState === WebSocket.OPEN && statusRef.current === 'connected') {
          setTurns((prev) => [
            ...prev,
            {
              id: `lv-u-txt-${Date.now()}`,
              role: 'user',
              text: clean,
              timestamp: new Date().toISOString(),
            },
          ]);
          ws.send(JSON.stringify({ type: 'text', text: clean }));
          return;
        }
        if (attempt < 20 && statusRef.current === 'connecting') {
          window.setTimeout(() => trySend(attempt + 1), 150);
        }
      };
      trySend();
    },
    [startConversation]
  );

  const clearTranscript = useCallback(() => {
    setTurns([]);
    liveUserAccRef.current = '';
    liveAiAccRef.current = '';
    setLiveUserText('');
    setLiveAiText('');
  }, []);

  useEffect(() => {
    return () => {
      cleanupMediaAndSocket();
    };
  }, [cleanupMediaAndSocket]);

  const isActive = status === 'connecting' || status === 'connected';
  const combinedAudioLevel = Math.max(inputLevel, outputLevel);

  return {
    status,
    isActive,
    isMicMuted,
    isAiSpeaking,
    isCameraShared,
    inputLevel,
    outputLevel,
    combinedAudioLevel,
    liveUserText,
    liveAiText,
    turns,
    errorMessage,
    toolStatusText,
    startedAtMs,
    startConversation,
    stopConversation,
    toggleConversation,
    toggleMicMute,
    toggleCameraShared,
    interruptOutput,
    sendTextTurn,
    clearTranscript,
  };
}
