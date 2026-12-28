import { useState, useEffect, useRef, useCallback } from 'react';
import { playJarvisWakeChime, playJarvisAckChime } from '../services/audioFeedback';

export type JarvisVoiceName = 'Charon' | 'Fenrir' | 'Puck' | 'Kore' | 'Zephyr';

export interface JarvisVoiceProfile {
  voiceName: JarvisVoiceName;
  styleDescription: string;
}

const VOICE_PROFILE_STORAGE_KEY = 'jarvis_voice_profile_v1';
const DEFAULT_VOICE_PROFILE: JarvisVoiceProfile = {
  voiceName: 'Charon',
  styleDescription:
    'Calm, composed, slightly dry-British AI co-pilot with natural German pronunciation, crisp articulation, and measured authority',
};

function loadSavedVoiceProfile(): JarvisVoiceProfile {
  if (typeof window === 'undefined') return DEFAULT_VOICE_PROFILE;
  try {
    const raw = window.localStorage.getItem(VOICE_PROFILE_STORAGE_KEY);
    if (!raw) return DEFAULT_VOICE_PROFILE;
    const parsed = JSON.parse(raw);
    const validVoices = new Set<JarvisVoiceName>(['Charon', 'Fenrir', 'Puck', 'Kore', 'Zephyr']);
    return {
      voiceName: validVoices.has(parsed?.voiceName) ? parsed.voiceName : DEFAULT_VOICE_PROFILE.voiceName,
      styleDescription:
        typeof parsed?.styleDescription === 'string' && parsed.styleDescription.trim()
          ? parsed.styleDescription.trim()
          : DEFAULT_VOICE_PROFILE.styleDescription,
    };
  } catch {
    return DEFAULT_VOICE_PROFILE;
  }
}

interface LiveUtteranceSession {
  id: number;
  startedAt: number;
  pcmChunks: Int16Array[];
  ws: WebSocket | null;
  wsOpen: boolean;
  wsFailed: boolean;
  sentIndex: number;
  interimText: string;
  finalRaw: string;
  turnComplete: boolean;
  resolveWaiter: (() => void) | null;
}

function hasUsableSpeechEnergy(chunks: Int16Array[]): boolean {
  if (!chunks.length) return false;
  let totalSamples = 0;
  let peakWindowRms = 0;
  for (const chunk of chunks) {
    totalSamples += chunk.length;
    let sumSq = 0;
    for (let i = 0; i < chunk.length; i++) {
      const s = chunk[i] / 32768;
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, chunk.length));
    if (rms > peakWindowRms) peakWindowRms = rms;
  }
  const durationMs = (totalSamples / 16000) * 1000;
  return durationMs >= 180 && peakWindowRms >= 0.0022;
}

function getPcmDurationMs(chunks: Int16Array[]): number {
  let totalSamples = 0;
  for (const c of chunks) totalSamples += c.length;
  return (totalSamples / 16000) * 1000;
}

function isPlausibleLiveTranscript(text: string, chunks: Int16Array[]): boolean {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return false;
  if (
    /^(?:\[STILLE\]|\[SILENCE\]|SILENCE|STILLE|you\.?|thank you\.?|thanks\.?|thanks for watching\.?|okay\.?|ok\.?|uh+|um+|hm+|\.+)$/i.test(
      cleaned
    )
  ) {
    return false;
  }
  const durationMs = getPcmDurationMs(chunks);
  const words = cleaned.split(/\s+/).filter(Boolean);
  // If the user spoke for >= 1.5s but Live STT only returned a tiny fragment, verify via lossless WAV HTTP STT
  if (durationMs >= 1500 && words.length <= 1 && cleaned.length < 9) {
    return false;
  }
  return true;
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

function encodePcmChunksToWavBase64(chunks: Int16Array[]): string {
  let totalSamples = 0;
  let peakAbs = 0;
  for (const c of chunks) {
    totalSamples += c.length;
    for (let i = 0; i < c.length; i++) {
      const a = Math.abs(c[i]);
      if (a > peakAbs) peakAbs = a;
    }
  }
  const peakNorm = peakAbs / 32768;
  // Boost quiet microphone recordings toward -2dB (capped at 6x) for crisp German STT
  const gain = peakNorm >= 0.012 && peakNorm < 0.55 ? Math.min(6, 0.78 / peakNorm) : 1;

  const dataByteLen = totalSamples * 2;
  const buf = new ArrayBuffer(44 + dataByteLen);
  const view = new DataView(buf);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLen, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true);
  view.setUint32(28, 32000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataByteLen, true);
  const outInt16 = new Int16Array(buf, 44, totalSamples);
  let offset = 0;
  for (const c of chunks) {
    if (gain === 1) {
      outInt16.set(c, offset);
    } else {
      for (let i = 0; i < c.length; i++) {
        const scaled = Math.round(c[i] * gain);
        outInt16[offset + i] = Math.max(-32768, Math.min(32767, scaled));
      }
    }
    offset += c.length;
  }
  return uint8ToBase64(new Uint8Array(buf));
}

const POST_SPEECH_COOLDOWN_MS = 950;
const SELF_ECHO_MEMORY_WINDOW_MS = 10000;

function normalizeEchoTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter((w) => w.length >= 2);
}

function isLikelySelfEchoText(
  candidate: string,
  lastSpokenText: string,
  lastSpokenEndedAt: number,
  nowMs: number
): boolean {
  if (!lastSpokenText) return false;
  if (lastSpokenEndedAt > 0 && nowMs - lastSpokenEndedAt > SELF_ECHO_MEMORY_WINDOW_MS) {
    return false;
  }
  const candWords = normalizeEchoTokens(candidate);
  const spokenWords = normalizeEchoTokens(lastSpokenText);
  if (candWords.length === 0 || spokenWords.length === 0) return false;
  const candJoined = candWords.join(' ');
  const spokenJoined = spokenWords.join(' ');
  if (candJoined.length >= 4 && spokenJoined.includes(candJoined)) return true;
  if (candWords.length <= 2) {
    return candWords.every((w) => spokenWords.includes(w));
  }
  const spokenSet = new Set(spokenWords);
  let hits = 0;
  for (const w of candWords) {
    if (spokenSet.has(w)) hits++;
  }
  return hits / candWords.length >= 0.58;
}

interface UseJarvisVoiceOptions {
  onCommandDetected: (text: string) => Promise<void> | void;
  getSpeechContextHints?: () => string[];
  isExternalActive?: () => boolean;
  lang?: string;
}

export function useJarvisVoice({
  onCommandDetected,
  getSpeechContextHints,
  isExternalActive,
  lang = 'de-DE',
}: UseJarvisVoiceOptions) {
  const [isSupported, setIsSupported] = useState(true);
  const [isAlwaysListening, setIsAlwaysListening] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [isRecordingFallback, setIsRecordingFallback] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [audioLevel, setAudioLevel] = useState(0); // 0 to 100 for reactive HUD visualization
  const [micPermissionState, setMicPermissionState] = useState<'prompt' | 'granted' | 'denied'>('prompt');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeEngine, setActiveEngine] = useState<'webspeech' | 'gemini'>(() => {
    if (typeof window !== 'undefined') {
      const inIframe = window.self !== window.top;
      const hasWebSpeech = Boolean(
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
      );
      if (inIframe || !hasWebSpeech) return 'gemini';
    }
    return 'webspeech';
  });
  const [voiceProfile, setVoiceProfile] = useState<JarvisVoiceProfile>(() => loadSavedVoiceProfile());

  const recognitionRef = useRef<any>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const pcmProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const pcmSilentGainRef = useRef<GainNode | null>(null);
  const pcmPreRollRef = useRef<Int16Array[]>([]);
  const liveUtteranceRef = useRef<LiveUtteranceSession | null>(null);
  const liveSessionCounterRef = useRef<number>(0);
  const micStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const animationFrameRef = useRef<number | null>(null);
  const restartTimeoutRef = useRef<any>(null);
  const silenceTimeoutRef = useRef<any>(null);
  const maxRecordTimeoutRef = useRef<any>(null);
  const speakWatchdogRef = useRef<any>(null);
  const errorClearTimeoutRef = useRef<any>(null);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsObjectUrlRef = useRef<string | null>(null);
  const ttsAbortControllerRef = useRef<AbortController | null>(null);
  const transcribeAbortControllerRef = useRef<AbortController | null>(null);
  const speakTokenRef = useRef<number>(0);
  const ttsCooldownUntilRef = useRef<number>(0);
  const postSpeechCooldownUntilRef = useRef<number>(0);
  const lastSpokenTextRef = useRef<string>('');
  const lastSpokenEndedAtRef = useRef<number>(0);
  const isMountedRef = useRef<boolean>(true);

  const latestInterimRef = useRef<string>('');
  const isSpeakingRef = useRef(false);
  const isThinkingRef = useRef(false);
  const isAlwaysListeningRef = useRef(true);
  const isListeningRef = useRef(false);
  const isRecordingFallbackRef = useRef(false);
  const micPermissionStateRef = useRef<'prompt' | 'granted' | 'denied'>('prompt');
  const activeEngineRef = useRef<'webspeech' | 'gemini'>(activeEngine);
  const voiceProfileRef = useRef<JarvisVoiceProfile>(voiceProfile);
  const onCommandDetectedRef = useRef(onCommandDetected);
  const getSpeechContextHintsRef = useRef(getSpeechContextHints);
  const isExternalActiveRef = useRef(isExternalActive);

  // Adaptive Voice Activity Detection (VAD) & failover tracking refs
  const vadSpeechDetectedRef = useRef(false);
  const vadSpeechFramesRef = useRef(0);
  const vadSpeechStartedAtRef = useRef(0);
  const vadLastLoudTimeRef = useRef(0);
  const noiseFloorRef = useRef(1.2);
  const webSpeechSilentLoudSinceRef = useRef(0);
  const recordingStartedAtRef = useRef(0);
  const manualStopRef = useRef(false);
  const discardRecordingRef = useRef(false);
  const forceProcessOnStopRef = useRef(false);
  const startFallbackRecordingRef = useRef<(existingStream?: MediaStream | null) => Promise<void>>(async () => {});

  isSpeakingRef.current = isSpeaking;
  isThinkingRef.current = isThinking;
  isAlwaysListeningRef.current = isAlwaysListening;
  isListeningRef.current = isListening;
  isRecordingFallbackRef.current = isRecordingFallback;
  micPermissionStateRef.current = micPermissionState;
  activeEngineRef.current = activeEngine;
  voiceProfileRef.current = voiceProfile;
  onCommandDetectedRef.current = onCommandDetected;
  getSpeechContextHintsRef.current = getSpeechContextHints;
  isExternalActiveRef.current = isExternalActive;

  // Check microphone support & permission state
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const hasSpeech =
        typeof window !== 'undefined' &&
        Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
      setIsSupported(hasSpeech);
      if (!hasSpeech) {
        setErrorMessage('Dieser Browser unterstützt keine Mikrofon-Aufnahme (HTTPS/getUserMedia erforderlich).');
      }
      return;
    }

    try {
      if (navigator.permissions && navigator.permissions.query) {
        navigator.permissions
          .query({ name: 'microphone' as PermissionName })
          .then((permissionStatus) => {
            setMicPermissionState(permissionStatus.state as any);
            permissionStatus.onchange = () => {
              setMicPermissionState(permissionStatus.state as any);
              if (permissionStatus.state === 'granted') {
                setErrorMessage(null);
              }
            };
          })
          .catch(() => {
            // Ignored on browsers that don't support microphone permission queries
          });
      }
    } catch {
      // Ignore
    }
  }, []);

  const closeLiveUtteranceSession = useCallback((session: LiveUtteranceSession | null) => {
    if (!session) return;
    if (session.ws) {
      try {
        session.ws.onopen = null;
        session.ws.onmessage = null;
        session.ws.onerror = null;
        session.ws.onclose = null;
        if (session.ws.readyState === WebSocket.OPEN || session.ws.readyState === WebSocket.CONNECTING) {
          session.ws.close();
        }
      } catch {
        // Ignore WS close errors
      }
      session.ws = null;
    }
    session.wsOpen = false;
  }, []);

  const flushLiveAudioChunks = useCallback((session: LiveUtteranceSession) => {
    if (!session.ws || !session.wsOpen || session.wsFailed || session.ws.readyState !== WebSocket.OPEN) {
      return;
    }
    while (session.sentIndex < session.pcmChunks.length) {
      const chunk = session.pcmChunks[session.sentIndex++];
      try {
        session.ws.send(JSON.stringify({ type: 'audio', audio: int16ToBase64(chunk) }));
      } catch {
        session.wsFailed = true;
        session.wsOpen = false;
        break;
      }
    }
  }, []);

  const startLiveUtteranceSession = useCallback(
    (reuseExistingWarm = false) => {
      const existing = liveUtteranceRef.current;
      if (
        reuseExistingWarm &&
        existing &&
        !existing.wsFailed &&
        !existing.turnComplete &&
        !existing.finalRaw.trim() &&
        existing.pcmChunks.length === 0 &&
        Date.now() - existing.startedAt < 75000 &&
        existing.ws &&
        (existing.ws.readyState === WebSocket.OPEN || existing.ws.readyState === WebSocket.CONNECTING)
      ) {
        return existing;
      }

      if (existing) {
        closeLiveUtteranceSession(existing);
        liveUtteranceRef.current = null;
      }

      const session: LiveUtteranceSession = {
        id: ++liveSessionCounterRef.current,
        startedAt: Date.now(),
        pcmChunks: [],
        ws: null,
        wsOpen: false,
        wsFailed: false,
        sentIndex: 0,
        interimText: '',
        finalRaw: '',
        turnComplete: false,
        resolveWaiter: null,
      };
      liveUtteranceRef.current = session;

    if (typeof window === 'undefined' || typeof WebSocket === 'undefined') {
      session.wsFailed = true;
      return session;
    }

    try {
      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${wsProto}//${window.location.host}/ws/transcribe`);
      session.ws = ws;

      ws.onopen = () => {
        if (liveUtteranceRef.current !== session) {
          try {
            ws.close();
          } catch {
            // Ignore
          }
          return;
        }
        session.wsOpen = true;
        flushLiveAudioChunks(session);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg?.type === 'interim' && typeof msg.text === 'string') {
            session.interimText = msg.text;
            if (liveUtteranceRef.current === session && isMountedRef.current) {
              setInterimTranscript(msg.text.trim() || 'Höre Sprache...');
            }
          } else if (msg?.type === 'transcript' && typeof msg.text === 'string') {
            session.finalRaw += msg.text;
            const liveClean = session.finalRaw.replace(/\s+/g, ' ').trim();
            if (liveClean && liveUtteranceRef.current === session && isMountedRef.current) {
              setInterimTranscript(liveClean);
            }
          } else if (msg?.type === 'turnComplete') {
            session.turnComplete = true;
            session.resolveWaiter?.();
          } else if (msg?.type === 'error') {
            session.wsFailed = true;
            session.resolveWaiter?.();
          }
        } catch {
          // Ignore malformed WS message
        }
      };

      ws.onerror = () => {
        session.wsFailed = true;
        session.wsOpen = false;
        session.resolveWaiter?.();
      };

      ws.onclose = () => {
        session.wsOpen = false;
        session.resolveWaiter?.();
      };
    } catch {
      session.wsFailed = true;
    }

    return session;
  }, [closeLiveUtteranceSession, flushLiveAudioChunks]);

  const stopAudioMeter = useCallback(
    (closeAudioContext = false) => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
      if (pcmProcessorRef.current) {
        try {
          pcmProcessorRef.current.onaudioprocess = null;
          pcmProcessorRef.current.disconnect();
        } catch {
          // Ignore
        }
        pcmProcessorRef.current = null;
      }
      if (pcmSilentGainRef.current) {
        try {
          pcmSilentGainRef.current.disconnect();
        } catch {
          // Ignore
        }
        pcmSilentGainRef.current = null;
      }
      pcmPreRollRef.current = [];
      if (liveUtteranceRef.current) {
        closeLiveUtteranceSession(liveUtteranceRef.current);
        liveUtteranceRef.current = null;
      }
      if (audioSourceRef.current) {
        try {
          audioSourceRef.current.disconnect();
        } catch {
          // Ignore
        }
        audioSourceRef.current = null;
      }
      analyserRef.current = null;
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((t) => t.stop());
        micStreamRef.current = null;
      }
      if (closeAudioContext && audioContextRef.current) {
        audioContextRef.current.close().catch(() => {});
        audioContextRef.current = null;
      }
      if (isMountedRef.current) {
        setAudioLevel(0);
      }
    },
    [closeLiveUtteranceSession]
  );

  // Audio Level Metering & VAD via Web Audio Analyser
  const startAudioMeter = useCallback(async (): Promise<MediaStream | null> => {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setErrorMessage('Kein Mikrofon-Zugriff verfügbar (getUserMedia wird vom Browser/iFrame blockiert).');
        return null;
      }

      if (micStreamRef.current && micStreamRef.current.active) {
        const liveAudioTracks = micStreamRef.current.getAudioTracks().filter((t) => t.readyState === 'live');
        if (liveAudioTracks.length > 0) {
          if (audioContextRef.current && audioContextRef.current.state === 'suspended') {
            audioContextRef.current.resume().catch(() => {});
          }
          return micStreamRef.current;
        }
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });

      if (!isMountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return null;
      }

      micStreamRef.current = stream;
      setMicPermissionState('granted');
      setErrorMessage(null);

      // Clean up reference if OS revokes or disconnects mic
      stream.getAudioTracks().forEach((track) => {
        track.onended = () => {
          if (micStreamRef.current === stream) {
            stopAudioMeter();
          }
        };
      });

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        let ctx = audioContextRef.current;
        if (!ctx || ctx.state === 'closed') {
          ctx = new AudioCtx();
          audioContextRef.current = ctx;
        }

        if (pcmProcessorRef.current) {
          try {
            pcmProcessorRef.current.onaudioprocess = null;
            pcmProcessorRef.current.disconnect();
          } catch {
            // Ignore
          }
          pcmProcessorRef.current = null;
        }
        if (pcmSilentGainRef.current) {
          try {
            pcmSilentGainRef.current.disconnect();
          } catch {
            // Ignore
          }
          pcmSilentGainRef.current = null;
        }
        if (audioSourceRef.current) {
          try {
            audioSourceRef.current.disconnect();
          } catch {
            // Ignore
          }
          audioSourceRef.current = null;
        }

        // Non-blocking resume so auto-start on mount never hangs waiting for a user gesture
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.4;
        analyserRef.current = analyser;

        const source = ctx.createMediaStreamSource(stream);
        source.connect(analyser);
        audioSourceRef.current = source;

        // Live 16kHz PCM streaming node for real-time speech-to-text & pre-roll ring buffer
        try {
          const processor = ctx.createScriptProcessor(2048, 1, 1);
          const silentGain = ctx.createGain();
          silentGain.gain.value = 0;
          processor.onaudioprocess = (ev) => {
            const echoGated =
              isSpeakingRef.current ||
              isThinkingRef.current ||
              Date.now() < postSpeechCooldownUntilRef.current ||
              Boolean(isExternalActiveRef.current?.());
            if (!isRecordingFallbackRef.current || echoGated) {
              if (echoGated && pcmPreRollRef.current.length > 0) {
                pcmPreRollRef.current = [];
              }
              return;
            }
            const channelData = ev.inputBuffer.getChannelData(0);
            const pcm16 = downsampleFloat32ToInt16(channelData, ctx.sampleRate || 48000);
            const activeSession = liveUtteranceRef.current;
            if (vadSpeechDetectedRef.current && activeSession) {
              activeSession.pcmChunks.push(pcm16);
              flushLiveAudioChunks(activeSession);
            } else {
              pcmPreRollRef.current.push(pcm16);
              if (pcmPreRollRef.current.length > 28) {
                pcmPreRollRef.current.shift();
              }
            }
          };
          source.connect(processor);
          processor.connect(silentGain);
          silentGain.connect(ctx.destination);
          pcmProcessorRef.current = processor;
          pcmSilentGainRef.current = silentGain;
        } catch {
          // ScriptProcessorNode unavailable; MediaRecorder HTTP fallback remains active
        }

        const bufferLength = analyser.frequencyBinCount;
        const dataArray = new Uint8Array(bufferLength);

        const updateMeter = () => {
          if (!analyserRef.current) return;
          const echoGated =
            isSpeakingRef.current ||
            Date.now() < postSpeechCooldownUntilRef.current ||
            Boolean(isExternalActiveRef.current?.());
          if (echoGated) {
            setAudioLevel(0);
            vadSpeechFramesRef.current = 0;
            webSpeechSilentLoudSinceRef.current = 0;
            if (pcmPreRollRef.current.length > 0) {
              pcmPreRollRef.current = [];
            }
            animationFrameRef.current = requestAnimationFrame(updateMeter);
            return;
          }

          analyserRef.current.getByteTimeDomainData(dataArray);

          // Compute RMS amplitude from time-domain waveform
          let sumSq = 0;
          for (let i = 0; i < bufferLength; i++) {
            const sample = (dataArray[i] - 128) / 128;
            sumSq += sample * sample;
          }
          const rms = Math.sqrt(sumSq / bufferLength);
          const normalized = Math.min(100, Math.round(rms * 420));
          setAudioLevel(normalized);

          const now = performance.now();
          const speechThreshold = Math.max(1.15, Math.min(3.4, noiseFloorRef.current * 1.28 + 0.45));
          const silenceThreshold = Math.max(0.85, Math.min(2.6, noiseFloorRef.current * 1.05 + 0.3));

          // Failover guard: if WebSpeech is active but completely silent for >1.8s while user clearly speaks, switch to Gemini Audio
          if (
            activeEngineRef.current === 'webspeech' &&
            isListeningRef.current &&
            !isRecordingFallbackRef.current &&
            !isSpeakingRef.current &&
            !latestInterimRef.current
          ) {
            if (normalized >= speechThreshold) {
              if (!webSpeechSilentLoudSinceRef.current) {
                webSpeechSilentLoudSinceRef.current = now;
              } else if (now - webSpeechSilentLoudSinceRef.current > 1800) {
                webSpeechSilentLoudSinceRef.current = 0;
                activeEngineRef.current = 'gemini';
                setActiveEngine('gemini');
                try {
                  recognitionRef.current?.stop();
                } catch {
                  // Ignore
                }
                startFallbackRecordingRef.current(stream);
              }
            } else {
              webSpeechSilentLoudSinceRef.current = 0;
            }
          }

          // Adaptive Voice Activity Detection during Gemini MediaRecorder session
          if (isRecordingFallbackRef.current && mediaRecorderRef.current?.state === 'recording') {
            if (!vadSpeechDetectedRef.current) {
              if (normalized < 4.0) {
                noiseFloorRef.current = Math.max(
                  0.55,
                  Math.min(2.2, noiseFloorRef.current * 0.94 + normalized * 0.06)
                );
              }
              if (normalized >= speechThreshold) {
                vadSpeechFramesRef.current += 1;
                if (vadSpeechFramesRef.current >= 2) {
                  vadLastLoudTimeRef.current = now;
                  vadSpeechDetectedRef.current = true;
                  vadSpeechStartedAtRef.current = now;
                  setInterimTranscript('Höre Sprache...');
                  const activeLive = startLiveUtteranceSession(true);
                  if (pcmPreRollRef.current.length > 0) {
                    activeLive.pcmChunks.push(...pcmPreRollRef.current);
                    pcmPreRollRef.current = [];
                    flushLiveAudioChunks(activeLive);
                  }
                }
              } else {
                vadSpeechFramesRef.current = Math.max(0, vadSpeechFramesRef.current - 1);
                // Rolling recycle every 5s of pure silence so leading dead-air never bloats STT audio
                if (now - recordingStartedAtRef.current > 5000) {
                  discardRecordingRef.current = true;
                  try {
                    if (mediaRecorderRef.current.state === 'recording') {
                      mediaRecorderRef.current.stop();
                    }
                  } catch {
                    // Ignore
                  }
                }
              }
            } else {
              const utteranceAge = now - vadSpeechStartedAtRef.current;
              const silenceHangMs = utteranceAge > 3200 ? 680 : 760;
              if (normalized >= silenceThreshold) {
                vadLastLoudTimeRef.current = now;
              } else if (utteranceAge > 350 && now - vadLastLoudTimeRef.current > silenceHangMs) {
                try {
                  if (mediaRecorderRef.current.state === 'recording') {
                    mediaRecorderRef.current.stop();
                  }
                } catch {
                  // Ignore
                }
              }
            }
          }

          animationFrameRef.current = requestAnimationFrame(updateMeter);
        };

        if (animationFrameRef.current) {
          cancelAnimationFrame(animationFrameRef.current);
        }
        updateMeter();
      }

      return stream;
    } catch (err: any) {
      console.warn('Microphone stream error:', err);
      const errName = err?.name || '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError' || errName === 'SecurityError') {
        setMicPermissionState('denied');
        setErrorMessage(
          'Mikrofon-Zugriff verweigert. Bitte erlauben Sie das Mikrofon in der Browser-Adresszeile.'
        );
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setErrorMessage('Kein Mikrofon gefunden. Bitte schließen Sie ein Mikrofon an.');
      } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
        setErrorMessage('Mikrofon wird bereits von einer anderen App verwendet.');
      } else {
        setErrorMessage(`Mikrofon konnte nicht gestartet werden: ${err?.message || errName || 'Unbekannter Fehler'}`);
      }
      return null;
    }
  }, [flushLiveAudioChunks, startLiveUtteranceSession, stopAudioMeter]);

  // Gemini 3.5 Audio Recording Engine (works in iframes, Chrome, Firefox, Safari)
  const startFallbackRecording = useCallback(
    async (existingStream?: MediaStream | null) => {
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
          return;
        }
        if (typeof MediaRecorder === 'undefined') {
          setErrorMessage('MediaRecorder wird in diesem Browser leider nicht unterstützt.');
          return;
        }

        setErrorMessage(null);
        manualStopRef.current = false;
        discardRecordingRef.current = false;
        forceProcessOnStopRef.current = false;

        let stream = existingStream || micStreamRef.current;
        if (!stream || !stream.active) {
          stream = await startAudioMeter();
        }
        if (!stream) {
          setIsListening(false);
          setIsRecordingFallback(false);
          return;
        }

        recordedChunksRef.current = [];
        vadSpeechDetectedRef.current = false;
        vadSpeechFramesRef.current = 0;
        const now = performance.now();
        recordingStartedAtRef.current = now;
        vadSpeechStartedAtRef.current = now;
        vadLastLoudTimeRef.current = now;

        const candidateMimes = [
          'audio/webm;codecs=opus',
          'audio/webm',
          'audio/ogg;codecs=opus',
          'audio/mp4',
        ];
        let chosenMime = '';
        if (typeof MediaRecorder.isTypeSupported === 'function') {
          chosenMime = candidateMimes.find((m) => MediaRecorder.isTypeSupported(m)) || '';
        }

        let mediaRecorder: MediaRecorder;
        try {
          mediaRecorder = new MediaRecorder(stream, {
            ...(chosenMime ? { mimeType: chosenMime } : {}),
            audioBitsPerSecond: 24000,
          });
        } catch {
          mediaRecorder = chosenMime
            ? new MediaRecorder(stream, { mimeType: chosenMime })
            : new MediaRecorder(stream);
        }
        const actualMime = mediaRecorder.mimeType || chosenMime || 'audio/webm';
        mediaRecorderRef.current = mediaRecorder;

        mediaRecorder.ondataavailable = (event) => {
          if (event.data && event.data.size > 0) {
            recordedChunksRef.current.push(event.data);
          }
        };

        mediaRecorder.onerror = (ev: any) => {
          console.warn('MediaRecorder runtime error:', ev);
          isRecordingFallbackRef.current = false;
          setIsRecordingFallback(false);
          setIsListening(false);
          setErrorMessage('Aufnahmefehler beim Mikrofon. Bitte erneut versuchen.');
        };

        mediaRecorder.onstop = async () => {
          if (maxRecordTimeoutRef.current) {
            clearTimeout(maxRecordTimeoutRef.current);
            maxRecordTimeoutRef.current = null;
          }

          const liveSession = liveUtteranceRef.current;
          liveUtteranceRef.current = null;

          const audioBlob = new Blob(recordedChunksRef.current, { type: actualMime });
          const recordedSize = audioBlob.size;
          recordedChunksRef.current = [];

          const ctxWasSuspended = audioContextRef.current?.state === 'suspended';
          const wasSpeechDetected =
            vadSpeechDetectedRef.current ||
            forceProcessOnStopRef.current ||
            (ctxWasSuspended && recordedSize >= 4500 && !discardRecordingRef.current);
          forceProcessOnStopRef.current = false;
          isRecordingFallbackRef.current = false;
          setIsRecordingFallback(false);
          setIsListening(false);

          const pcmWeakOrTooShort =
            liveSession &&
            liveSession.pcmChunks.length > 0 &&
            !hasUsableSpeechEnergy(liveSession.pcmChunks) &&
            !liveSession.finalRaw.trim();

          // Immediately discard & silently recycle on explicit discard, noise-only trigger, OR pure silent buffer
          if (
            discardRecordingRef.current ||
            !wasSpeechDetected ||
            pcmWeakOrTooShort ||
            (recordedSize < 400 && (!liveSession || liveSession.pcmChunks.length === 0))
          ) {
            discardRecordingRef.current = false;
            const canKeepWarm =
              isAlwaysListeningRef.current &&
              !manualStopRef.current &&
              !isSpeakingRef.current &&
              !isThinkingRef.current &&
              liveSession &&
              !liveSession.wsFailed &&
              !liveSession.turnComplete &&
              !liveSession.finalRaw.trim() &&
              liveSession.pcmChunks.length === 0 &&
              Date.now() - liveSession.startedAt < 75000 &&
              liveSession.ws &&
              (liveSession.ws.readyState === WebSocket.OPEN ||
                liveSession.ws.readyState === WebSocket.CONNECTING);
            if (canKeepWarm) {
              liveUtteranceRef.current = liveSession;
            } else {
              closeLiveUtteranceSession(liveSession);
            }
            setInterimTranscript('');
            if (
              isAlwaysListeningRef.current &&
              !manualStopRef.current &&
              !isSpeakingRef.current &&
              !isThinkingRef.current &&
              !isExternalActiveRef.current?.()
            ) {
              const waitMs = Math.max(20, postSpeechCooldownUntilRef.current - Date.now() + 20);
              restartTimeoutRef.current = setTimeout(() => {
                if (
                  isAlwaysListeningRef.current &&
                  !isSpeakingRef.current &&
                  !isThinkingRef.current &&
                  !isExternalActiveRef.current?.() &&
                  Date.now() >= postSpeechCooldownUntilRef.current
                ) {
                  startFallbackRecordingRef.current();
                }
              }, waitMs);
            } else if (!isAlwaysListeningRef.current) {
              stopAudioMeter();
            }
            return;
          }

          setIsThinking(true);
          setInterimTranscript(
            liveSession?.finalRaw.replace(/\s+/g, ' ').trim() ||
              liveSession?.interimText?.trim() ||
              'Verarbeite Sprache...'
          );

          try {
            let transcribed = '';

            // 1. Fast Path: Real-time streamed transcript via Gemini Live STT (prefer finalized transcript)
            if (liveSession && !liveSession.wsFailed && liveSession.ws) {
              if (liveSession.wsOpen && liveSession.ws.readyState === WebSocket.OPEN) {
                flushLiveAudioChunks(liveSession);
                try {
                  liveSession.ws.send(JSON.stringify({ type: 'end' }));
                } catch {
                  // Ignore
                }

                if (!liveSession.turnComplete && !liveSession.wsFailed) {
                  const hasPartialLiveText = Boolean(
                    liveSession.finalRaw.trim() || liveSession.interimText.trim()
                  );
                  const waitCapMs = hasPartialLiveText ? 900 : 450;
                  await new Promise<void>((resolve) => {
                    let done = false;
                    const finish = () => {
                      if (done) return;
                      done = true;
                      window.clearTimeout(timer);
                      liveSession.resolveWaiter = null;
                      resolve();
                    };
                    const timer = window.setTimeout(finish, waitCapMs);
                    liveSession.resolveWaiter = finish;
                    if (
                      liveSession.turnComplete ||
                      liveSession.wsFailed ||
                      liveSession.ws?.readyState === WebSocket.CLOSED
                    ) {
                      finish();
                    }
                  });
                }

                // Prefer clean completed Live transcript when plausible; otherwise fall through to normalized 16kHz WAV HTTP STT
                if (liveSession.turnComplete) {
                  const candidateLive = (
                    liveSession.finalRaw.trim() || liveSession.interimText.trim()
                  )
                    .replace(/\s+/g, ' ')
                    .trim();
                  if (isPlausibleLiveTranscript(candidateLive, liveSession.pcmChunks)) {
                    transcribed = candidateLive;
                  }
                }
              }
            }

            closeLiveUtteranceSession(liveSession);

            // 2. Fallback Path: Normalized 16kHz WAV (or WebM) upload to /api/gemini/transcribe
            if (!transcribed) {
              let base64Audio = '';
              let uploadMime = actualMime;

              if (liveSession && liveSession.pcmChunks.length > 0) {
                base64Audio = encodePcmChunksToWavBase64(liveSession.pcmChunks);
                uploadMime = 'audio/wav';
              } else {
                base64Audio = await new Promise<string>((resolve, reject) => {
                  const reader = new FileReader();
                  reader.onloadend = () => {
                    const resStr = (reader.result as string) || '';
                    const parts = resStr.split(',');
                    resolve(parts[1] || '');
                  };
                  reader.onerror = () => reject(new Error('Audio konnte nicht gelesen werden.'));
                  reader.readAsDataURL(audioBlob);
                });
              }

              if (!base64Audio) {
                throw new Error('Leere Audiodaten.');
              }

              if (transcribeAbortControllerRef.current) {
                transcribeAbortControllerRef.current.abort();
              }
              const abortCtrl = new AbortController();
              transcribeAbortControllerRef.current = abortCtrl;
              const fetchTimeout = window.setTimeout(() => abortCtrl.abort(), 35000);
              const recentContext = (getSpeechContextHintsRef.current?.() || [])
                .map((h) => String(h || '').trim())
                .filter(Boolean)
                .slice(-2);

              let res: Response;
              try {
                res = await fetch('/api/gemini/transcribe', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    audioBase64: base64Audio,
                    mimeType: uploadMime,
                    ...(recentContext.length ? { recentContext } : {}),
                  }),
                  signal: abortCtrl.signal,
                });
              } finally {
                window.clearTimeout(fetchTimeout);
                if (transcribeAbortControllerRef.current === abortCtrl) {
                  transcribeAbortControllerRef.current = null;
                }
              }

              if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                throw new Error(errData.error || `Serverfehler (${res.status})`);
              }

              const data = await res.json();
              if (!isMountedRef.current) return;
              transcribed = (data.text || '').trim();
            }

            if (!isMountedRef.current) return;
            if (transcribed) {
              const nowCheck = Date.now();
              if (
                isSpeakingRef.current ||
                isExternalActiveRef.current?.() ||
                isLikelySelfEchoText(
                  transcribed,
                  lastSpokenTextRef.current,
                  lastSpokenEndedAtRef.current,
                  nowCheck
                )
              ) {
                setInterimTranscript('');
                return;
              }
              setErrorMessage(null);
              playJarvisAckChime();
              setInterimTranscript('');
              await onCommandDetectedRef.current(transcribed);
            }
          } catch (err: any) {
            closeLiveUtteranceSession(liveSession);
            if (!isMountedRef.current || err?.name === 'AbortError') {
              console.warn('Transcription aborted or unmounted.');
            } else {
              console.warn('Transcription temporarily unavailable:', err?.message || err);
              setErrorMessage(`Sprachverarbeitung kurzzeitig nicht verfügbar. Bitte erneut sprechen.`);
              if (errorClearTimeoutRef.current) clearTimeout(errorClearTimeoutRef.current);
              errorClearTimeoutRef.current = setTimeout(() => {
                if (isMountedRef.current) setErrorMessage(null);
              }, 4000);
            }
          } finally {
            if (isMountedRef.current) {
              setIsThinking(false);
              setInterimTranscript('');
              if (!isAlwaysListeningRef.current) {
                stopAudioMeter();
              } else if (!manualStopRef.current && !isSpeakingRef.current && !isExternalActiveRef.current?.()) {
                if (restartTimeoutRef.current) clearTimeout(restartTimeoutRef.current);
                const waitMs = Math.max(40, postSpeechCooldownUntilRef.current - Date.now() + 20);
                restartTimeoutRef.current = setTimeout(() => {
                  if (
                    isMountedRef.current &&
                    isAlwaysListeningRef.current &&
                    !manualStopRef.current &&
                    !isSpeakingRef.current &&
                    !isThinkingRef.current &&
                    !isExternalActiveRef.current?.() &&
                    Date.now() >= postSpeechCooldownUntilRef.current
                  ) {
                    startFallbackRecordingRef.current();
                  }
                }, waitMs);
              }
            }
          }
        };

        mediaRecorder.start(150);
        isRecordingFallbackRef.current = true;
        setIsRecordingFallback(true);
        setIsListening(true);
        setActiveEngine('gemini');
        activeEngineRef.current = 'gemini';
        setInterimTranscript('');

        // Pre-warm Live STT WebSocket before speech starts so first utterance has 0ms handshake overhead
        startLiveUtteranceSession(true);

        // Safety cap at 24 seconds per utterance
        if (maxRecordTimeoutRef.current) clearTimeout(maxRecordTimeoutRef.current);
        maxRecordTimeoutRef.current = setTimeout(() => {
          if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
            if (!vadSpeechDetectedRef.current) {
              discardRecordingRef.current = true;
            }
            try {
              mediaRecorderRef.current.stop();
            } catch {
              // Ignore
            }
          }
        }, 24000);
      } catch (err: any) {
        console.warn('Fallback recorder error:', err);
        isRecordingFallbackRef.current = false;
        setIsRecordingFallback(false);
        setIsListening(false);
        setErrorMessage('Audio-Aufnahme konnte nicht gestartet werden: ' + (err?.message || 'Unbekannt'));
      }
    },
    [closeLiveUtteranceSession, flushLiveAudioChunks, startAudioMeter, startLiveUtteranceSession, stopAudioMeter]
  );

  startFallbackRecordingRef.current = startFallbackRecording;

  const stopFallbackRecording = useCallback((processAudio?: boolean) => {
    const shouldProcess = typeof processAudio === 'boolean' ? processAudio : true;
    manualStopRef.current = !shouldProcess;
    forceProcessOnStopRef.current = shouldProcess;
    if (maxRecordTimeoutRef.current) {
      clearTimeout(maxRecordTimeoutRef.current);
      maxRecordTimeoutRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      try {
        mediaRecorderRef.current.stop();
      } catch (e) {
        console.warn('Error stopping MediaRecorder:', e);
        isRecordingFallbackRef.current = false;
        setIsRecordingFallback(false);
        setIsListening(false);
      }
    } else {
      isRecordingFallbackRef.current = false;
      setIsRecordingFallback(false);
      setIsListening(false);
    }
  }, []);

  // Initialize Web Speech API only outside iframes (inside iframes MediaRecorder + Gemini Audio is primary)
  useEffect(() => {
    const inIframe = typeof window !== 'undefined' && window.self !== window.top;
    const SpeechRecognition =
      typeof window !== 'undefined' &&
      ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);

    if (inIframe || !SpeechRecognition) {
      setActiveEngine('gemini');
      activeEngineRef.current = 'gemini';
      recognitionRef.current = null;
      return;
    }

    let recognition: any = null;
    try {
      recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = lang;

      const triggerDetectedCommand = (text: string) => {
        if (silenceTimeoutRef.current) {
          clearTimeout(silenceTimeoutRef.current);
          silenceTimeoutRef.current = null;
        }
        latestInterimRef.current = '';
        setInterimTranscript('');
        if (
          isSpeakingRef.current ||
          Date.now() < postSpeechCooldownUntilRef.current ||
          isExternalActiveRef.current?.() ||
          isLikelySelfEchoText(text, lastSpokenTextRef.current, lastSpokenEndedAtRef.current, Date.now())
        ) {
          return;
        }
        playJarvisAckChime();
        onCommandDetectedRef.current(text);
        if (!isAlwaysListeningRef.current) {
          try {
            recognition.stop();
          } catch {
            // Ignore
          }
          setIsListening(false);
          stopAudioMeter();
        }
      };

      recognition.onstart = () => {
        setIsListening(true);
        setErrorMessage(null);
        setMicPermissionState('granted');
      };

      recognition.onresult = (event: any) => {
        if (
          isSpeakingRef.current ||
          Date.now() < postSpeechCooldownUntilRef.current ||
          isExternalActiveRef.current?.()
        ) {
          return;
        }

        let currentInterim = '';
        let finalTranscript = '';

        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            finalTranscript += event.results[i][0].transcript;
          } else {
            currentInterim += event.results[i][0].transcript;
          }
        }

        const displayInterim = (finalTranscript || currentInterim).trim();
        if (
          displayInterim &&
          isLikelySelfEchoText(
            displayInterim,
            lastSpokenTextRef.current,
            lastSpokenEndedAtRef.current,
            Date.now()
          )
        ) {
          return;
        }
        setInterimTranscript(displayInterim);
        latestInterimRef.current = currentInterim;

        if (finalTranscript.trim().length > 1) {
          triggerDetectedCommand(finalTranscript.trim());
          return;
        }

        if (currentInterim.trim().length > 2) {
          if (silenceTimeoutRef.current) clearTimeout(silenceTimeoutRef.current);
          silenceTimeoutRef.current = setTimeout(() => {
            if (
              latestInterimRef.current.trim().length > 2 &&
              !isSpeakingRef.current &&
              Date.now() >= postSpeechCooldownUntilRef.current &&
              !isExternalActiveRef.current?.()
            ) {
              const captured = latestInterimRef.current.trim();
              triggerDetectedCommand(captured);
            }
          }, 1150);
        }
      };

      recognition.onerror = (event: any) => {
        if (event.error === 'no-speech' || event.error === 'aborted') {
          if (event.error === 'no-speech' && !isAlwaysListeningRef.current) {
            setIsListening(false);
            setInterimTranscript('');
            stopAudioMeter();
          }
          return;
        }

        console.warn('Speech recognition event error:', event.error);

        // Inside iframes or blocked environments, SpeechRecognition often throws network/service-not-allowed/not-allowed
        // even when MediaRecorder (getUserMedia) works! Seamlessly fail over to Gemini Audio Engine.
        if (
          event.error === 'network' ||
          event.error === 'service-not-allowed' ||
          event.error === 'audio-capture' ||
          event.error === 'language-not-allowed' ||
          event.error === 'not-allowed' ||
          event.error === 'permission-denied'
        ) {
          activeEngineRef.current = 'gemini';
          setActiveEngine('gemini');
          try {
            recognition.stop();
          } catch {
            // Ignore
          }
          setIsListening(false);

          // Automatically retry with MediaRecorder using active stream (or test getUserMedia for real permission check)
          if (
            !manualStopRef.current &&
            !isRecordingFallbackRef.current &&
            !isSpeakingRef.current &&
            !isExternalActiveRef.current?.()
          ) {
            startFallbackRecordingRef.current();
          }
        }
      };

      recognition.onend = () => {
        if (!isAlwaysListeningRef.current && !isRecordingFallbackRef.current) {
          setIsListening(false);
        }

        if (
          isAlwaysListeningRef.current &&
          !manualStopRef.current &&
          !isSpeakingRef.current &&
          !isThinkingRef.current &&
          !isExternalActiveRef.current?.() &&
          micPermissionStateRef.current !== 'denied' &&
          activeEngineRef.current === 'webspeech'
        ) {
          const waitMs = Math.max(250, postSpeechCooldownUntilRef.current - Date.now() + 20);
          restartTimeoutRef.current = setTimeout(() => {
            if (
              isAlwaysListeningRef.current &&
              !isSpeakingRef.current &&
              !isThinkingRef.current &&
              !isExternalActiveRef.current?.() &&
              Date.now() >= postSpeechCooldownUntilRef.current &&
              activeEngineRef.current === 'webspeech'
            ) {
              try {
                recognition.start();
              } catch {
                // Ignore
              }
            }
          }, waitMs);
        }
      };

      recognitionRef.current = recognition;
    } catch (initErr) {
      console.warn('Failed to initialize SpeechRecognition. Defaulting to Gemini Audio Engine.');
      setActiveEngine('gemini');
      activeEngineRef.current = 'gemini';
      recognitionRef.current = null;
    }

    return () => {
      if (restartTimeoutRef.current) clearTimeout(restartTimeoutRef.current);
      if (silenceTimeoutRef.current) clearTimeout(silenceTimeoutRef.current);
      if (recognition) {
        try {
          recognition.abort();
        } catch {
          // Ignore
        }
      }
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
      }
    };
  }, [lang, stopAudioMeter]);

  const cleanupTtsPlayback = useCallback(() => {
    if (ttsAbortControllerRef.current) {
      ttsAbortControllerRef.current.abort();
      ttsAbortControllerRef.current = null;
    }
    if (ttsAudioRef.current) {
      try {
        ttsAudioRef.current.onended = null;
        ttsAudioRef.current.onerror = null;
        ttsAudioRef.current.onloadedmetadata = null;
        ttsAudioRef.current.pause();
        ttsAudioRef.current.src = '';
      } catch {
        // Ignore
      }
      ttsAudioRef.current = null;
    }
    if (ttsObjectUrlRef.current) {
      try {
        URL.revokeObjectURL(ttsObjectUrlRef.current);
      } catch {
        // Ignore
      }
      ttsObjectUrlRef.current = null;
    }
  }, []);

  // Cleanup everything on unmount
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      speakTokenRef.current += 1;
      if (restartTimeoutRef.current) clearTimeout(restartTimeoutRef.current);
      if (silenceTimeoutRef.current) clearTimeout(silenceTimeoutRef.current);
      if (maxRecordTimeoutRef.current) clearTimeout(maxRecordTimeoutRef.current);
      if (speakWatchdogRef.current) clearTimeout(speakWatchdogRef.current);
      if (errorClearTimeoutRef.current) clearTimeout(errorClearTimeoutRef.current);
      if (transcribeAbortControllerRef.current) {
        transcribeAbortControllerRef.current.abort();
        transcribeAbortControllerRef.current = null;
      }
      cleanupTtsPlayback();
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
      stopAudioMeter(true);
    };
  }, [cleanupTtsPlayback, stopAudioMeter]);

  // Request explicit microphone permissions
  const requestMicPermission = useCallback(async () => {
    try {
      setErrorMessage(null);
      const stream = await startAudioMeter();
      if (stream) {
        setMicPermissionState('granted');
        playJarvisWakeChime();
        return true;
      }
      return false;
    } catch (err: any) {
      console.error('Explicit mic request failed:', err);
      setMicPermissionState('denied');
      setErrorMessage('Mikrofon-Zugriff wurde verweigert.');
      return false;
    }
  }, [startAudioMeter]);

  const stopSpeaking = useCallback(() => {
    speakTokenRef.current += 1;
    if (speakWatchdogRef.current) {
      clearTimeout(speakWatchdogRef.current);
      speakWatchdogRef.current = null;
    }
    cleanupTtsPlayback();
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    isSpeakingRef.current = false;
    postSpeechCooldownUntilRef.current = Math.max(postSpeechCooldownUntilRef.current, Date.now() + 350);
    lastSpokenEndedAtRef.current = Date.now();
    pcmPreRollRef.current = [];
    latestInterimRef.current = '';
    setIsSpeaking(false);
  }, [cleanupTtsPlayback]);

  const updateVoiceProfile = useCallback((next: Partial<JarvisVoiceProfile>) => {
    const validVoices = new Set<JarvisVoiceName>(['Charon', 'Fenrir', 'Puck', 'Kore', 'Zephyr']);
    const current = voiceProfileRef.current;
    const merged: JarvisVoiceProfile = {
      voiceName:
        next.voiceName && validVoices.has(next.voiceName)
          ? next.voiceName
          : current.voiceName,
      styleDescription:
        typeof next.styleDescription === 'string' && next.styleDescription.trim()
          ? next.styleDescription.trim()
          : current.styleDescription,
    };
    voiceProfileRef.current = merged;
    setVoiceProfile(merged);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(VOICE_PROFILE_STORAGE_KEY, JSON.stringify(merged));
      } catch {
        // Ignore storage quota issues
      }
    }
  }, []);

  // Push-to-Talk activation
  const startListeningOnce = useCallback(async () => {
    if (isListeningRef.current || isRecordingFallbackRef.current) {
      return;
    }
    if (isSpeakingRef.current) {
      stopSpeaking();
    }

    manualStopRef.current = false;
    setErrorMessage(null);

    // Acquire hardware mic & audio meter first
    const stream = await startAudioMeter();
    if (!stream) {
      return;
    }

    playJarvisWakeChime();

    // Use Web Speech API if available & not failed over, otherwise use Gemini Audio Recorder
    if (activeEngineRef.current === 'webspeech' && recognitionRef.current) {
      try {
        recognitionRef.current.start();
        setIsListening(true);
        setInterimTranscript('Ich höre zu...');
        return;
      } catch (e: any) {
        console.warn('SpeechRecognition.start() failed, switching to Gemini Audio Recorder:', e);
        activeEngineRef.current = 'gemini';
        setActiveEngine('gemini');
      }
    }

    await startFallbackRecording(stream);
  }, [startAudioMeter, startFallbackRecording, stopSpeaking]);

  const stopListening = useCallback(() => {
    manualStopRef.current = true;
    if (restartTimeoutRef.current) {
      clearTimeout(restartTimeoutRef.current);
      restartTimeoutRef.current = null;
    }
    if (silenceTimeoutRef.current) {
      clearTimeout(silenceTimeoutRef.current);
      silenceTimeoutRef.current = null;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
    }

    if (isRecordingFallbackRef.current || mediaRecorderRef.current?.state === 'recording') {
      discardRecordingRef.current = true;
      recordedChunksRef.current = [];
      pcmPreRollRef.current = [];
      stopFallbackRecording(false);
    } else {
      setIsListening(false);
      setInterimTranscript('');
      stopAudioMeter();
    }
  }, [stopFallbackRecording, stopAudioMeter]);

  // Always-On Continuous Listening Starter
  const ensureAlwaysListeningActive = useCallback(async () => {
    isAlwaysListeningRef.current = true;
    setIsAlwaysListening(true);

    if (
      isListeningRef.current ||
      isRecordingFallbackRef.current ||
      isSpeakingRef.current ||
      isThinkingRef.current ||
      isExternalActiveRef.current?.() ||
      Date.now() < postSpeechCooldownUntilRef.current ||
      micPermissionStateRef.current === 'denied'
    ) {
      return;
    }

    manualStopRef.current = false;
    setErrorMessage(null);
    const stream = await startAudioMeter();
    if (!stream) {
      return;
    }

    if (activeEngineRef.current === 'webspeech' && recognitionRef.current) {
      try {
        recognitionRef.current.start();
        setIsListening(true);
        return;
      } catch (e) {
        console.warn('Always listening Web Speech start error, failing over to Gemini Audio:', e);
        activeEngineRef.current = 'gemini';
        setActiveEngine('gemini');
      }
    }

    await startFallbackRecording(stream);
  }, [startAudioMeter, startFallbackRecording]);

  // Auto-start Always-Listening immediately on mount AND unlock smoothly once on first interaction if browser defers autoplay
  const didRetryAfterGestureRef = useRef(false);
  useEffect(() => {
    const startTimer = setTimeout(() => {
      ensureAlwaysListeningActive();
    }, 300);

    const handleFirstUserGesture = () => {
      noiseFloorRef.current = Math.min(noiseFloorRef.current, 1.8);
      if (audioContextRef.current && audioContextRef.current.state === 'suspended') {
        audioContextRef.current.resume().catch(() => {});
      }
      if (
        isAlwaysListeningRef.current &&
        !isListeningRef.current &&
        !isRecordingFallbackRef.current &&
        !isSpeakingRef.current &&
        !isThinkingRef.current &&
        !isExternalActiveRef.current?.() &&
        Date.now() >= postSpeechCooldownUntilRef.current
      ) {
        if (micPermissionStateRef.current === 'denied') {
          if (didRetryAfterGestureRef.current) return;
          didRetryAfterGestureRef.current = true;
          setMicPermissionState('prompt');
          micPermissionStateRef.current = 'prompt';
        }
        ensureAlwaysListeningActive();
      }
    };

    window.addEventListener('pointerdown', handleFirstUserGesture, { passive: true });
    window.addEventListener('keydown', handleFirstUserGesture, { passive: true });

    return () => {
      clearTimeout(startTimer);
      window.removeEventListener('pointerdown', handleFirstUserGesture);
      window.removeEventListener('keydown', handleFirstUserGesture);
    };
  }, [ensureAlwaysListeningActive]);

  // Toggle Always-Listening cleanly between paused and active states
  const toggleAlwaysListening = useCallback(async () => {
    if (isSpeakingRef.current) {
      stopSpeaking();
    }
    if (isAlwaysListeningRef.current) {
      isAlwaysListeningRef.current = false;
      setIsAlwaysListening(false);
      stopListening();
      return;
    }
    manualStopRef.current = false;
    await ensureAlwaysListeningActive();
  }, [ensureAlwaysListeningActive, stopListening, stopSpeaking]);

  // Sanitize residual markdown/symbols so TTS never speaks asterisks or formatting artifacts
  const sanitizeForSpeech = (raw: string): string => {
    return raw
      .replace(/[*#_`~>]+/g, ' ')
      .replace(/^\s*[-•]\s+/gm, '')
      .replace(/(\d+)\s*%/g, '$1 Prozent')
      .replace(/\bz\.?\s*B\./gi, 'zum Beispiel')
      .replace(/\busw\./gi, 'und so weiter')
      .replace(/\bca\./gi, 'circa')
      .replace(/\s+/g, ' ')
      .trim();
  };

  // Voice output: Primary Gemini Neural TTS (/api/gemini/tts) or pre-synthesized Live WAV with seamless SpeechSynthesis fallback
  const speakText = useCallback(
    (text: string, preSynthesizedAudio?: { audioBase64?: string | null; format?: string }) => {
      if (!text) return;
      const trimmedRaw = text.trim();
      if (!trimmedRaw || /^(?:\[SILENCE\]|IGNORE)$/i.test(trimmedRaw)) return;

      const cleanText = sanitizeForSpeech(trimmedRaw);
      if (!cleanText || /^(?:\[SILENCE\]|IGNORE)$/i.test(cleanText)) return;

      const currentToken = ++speakTokenRef.current;

      if (speakWatchdogRef.current) {
        clearTimeout(speakWatchdogRef.current);
        speakWatchdogRef.current = null;
      }
      cleanupTtsPlayback();
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }

      // Pause active mic recognition/recording while Jarvis speaks to avoid feedback loops
      if (restartTimeoutRef.current) {
        clearTimeout(restartTimeoutRef.current);
        restartTimeoutRef.current = null;
      }
      if (silenceTimeoutRef.current) {
        clearTimeout(silenceTimeoutRef.current);
        silenceTimeoutRef.current = null;
      }
      lastSpokenTextRef.current = cleanText;
      lastSpokenEndedAtRef.current = 0;
      pcmPreRollRef.current = [];
      recordedChunksRef.current = [];
      latestInterimRef.current = '';
      vadSpeechDetectedRef.current = false;
      vadSpeechFramesRef.current = 0;
      setInterimTranscript('');
      setAudioLevel(0);

      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore
        }
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        discardRecordingRef.current = true;
        recordedChunksRef.current = [];
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore
        }
      }
      if (liveUtteranceRef.current) {
        closeLiveUtteranceSession(liveUtteranceRef.current);
        liveUtteranceRef.current = null;
      }

      isSpeakingRef.current = true;
      setIsSpeaking(true);

      const finishSpeaking = () => {
        if (currentToken !== speakTokenRef.current) return;
        if (speakWatchdogRef.current) {
          clearTimeout(speakWatchdogRef.current);
          speakWatchdogRef.current = null;
        }
        cleanupTtsPlayback();
        if (!isSpeakingRef.current) return;
        const finishedAt = Date.now();
        lastSpokenEndedAtRef.current = finishedAt;
        postSpeechCooldownUntilRef.current = finishedAt + POST_SPEECH_COOLDOWN_MS;
        pcmPreRollRef.current = [];
        recordedChunksRef.current = [];
        latestInterimRef.current = '';
        vadSpeechDetectedRef.current = false;
        vadSpeechFramesRef.current = 0;
        isSpeakingRef.current = false;
        setIsSpeaking(false);
        setAudioLevel(0);

        if (
          isAlwaysListeningRef.current &&
          !manualStopRef.current &&
          !isThinkingRef.current &&
          !isExternalActiveRef.current?.()
        ) {
          if (restartTimeoutRef.current) clearTimeout(restartTimeoutRef.current);
          restartTimeoutRef.current = setTimeout(() => {
            if (
              !isAlwaysListeningRef.current ||
              manualStopRef.current ||
              isSpeakingRef.current ||
              isThinkingRef.current ||
              isExternalActiveRef.current?.() ||
              Date.now() < postSpeechCooldownUntilRef.current
            ) {
              return;
            }
            if (activeEngineRef.current === 'webspeech' && recognitionRef.current) {
              try {
                recognitionRef.current.start();
                setIsListening(true);
              } catch {
                startFallbackRecordingRef.current();
              }
            } else {
              startFallbackRecordingRef.current();
            }
          }, POST_SPEECH_COOLDOWN_MS + 30);
        }
      };

      const speakWithBrowserFallback = () => {
        if (currentToken !== speakTokenRef.current) return;
        if (typeof window === 'undefined' || !window.speechSynthesis) {
          finishSpeaking();
          return;
        }

        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(cleanText);
        utterance.lang = lang;
        utterance.rate = 1.08;
        utterance.pitch = 0.96;

        const voices = window.speechSynthesis.getVoices();
        const deVoice =
          voices.find(
            (v) =>
              v.lang.startsWith('de') &&
              (v.name.includes('Google') || v.name.includes('Daniel') || v.name.includes('Markus'))
          ) ||
          voices.find((v) => v.lang.startsWith('de')) ||
          voices.find((v) => v.name.includes('Natural') || v.name.includes('Male')) ||
          voices[0];

        if (deVoice) utterance.voice = deVoice;
        utterance.onend = finishSpeaking;
        utterance.onerror = finishSpeaking;

        const fallbackMs = Math.max(5000, Math.min(30000, cleanText.length * 110));
        if (speakWatchdogRef.current) clearTimeout(speakWatchdogRef.current);
        speakWatchdogRef.current = setTimeout(finishSpeaking, fallbackMs);

        window.speechSynthesis.speak(utterance);
      };

      const playAudioBase64 = async (audioBase64: string, format = 'audio/wav') => {
        const binaryString = window.atob(audioBase64);
        const byteLength = binaryString.length;
        const bytes = new Uint8Array(byteLength);
        for (let i = 0; i < byteLength; i++) {
          bytes[i] = binaryString.charCodeAt(i);
        }

        const wavBlob = new Blob([bytes], { type: format });
        const objectUrl = URL.createObjectURL(wavBlob);
        ttsObjectUrlRef.current = objectUrl;

        const audio = new Audio(objectUrl);
        ttsAudioRef.current = audio;

        audio.onloadedmetadata = () => {
          if (currentToken !== speakTokenRef.current) return;
          if (Number.isFinite(audio.duration) && audio.duration > 0) {
            if (speakWatchdogRef.current) clearTimeout(speakWatchdogRef.current);
            speakWatchdogRef.current = setTimeout(
              finishSpeaking,
              Math.round(audio.duration * 1000) + 3500
            );
          }
        };

        audio.onended = finishSpeaking;
        audio.onerror = () => {
          if (currentToken !== speakTokenRef.current) return;
          cleanupTtsPlayback();
          speakWithBrowserFallback();
        };

        await audio.play();
      };

      // Safety watchdog in case TTS fetch or audio playback stalls
      const initialWatchdogMs = Math.max(12000, Math.min(45000, cleanText.length * 140));
      speakWatchdogRef.current = setTimeout(finishSpeaking, initialWatchdogMs);

      if (preSynthesizedAudio?.audioBase64 && typeof preSynthesizedAudio.audioBase64 === 'string') {
        playAudioBase64(preSynthesizedAudio.audioBase64, preSynthesizedAudio.format || 'audio/wav').catch(() => {
          if (currentToken !== speakTokenRef.current) return;
          cleanupTtsPlayback();
          speakWithBrowserFallback();
        });
        return;
      }

      if (Date.now() < ttsCooldownUntilRef.current) {
        speakWithBrowserFallback();
        return;
      }

      const abortController = new AbortController();
      ttsAbortControllerRef.current = abortController;
      let timedOut = false;
      const ttsFetchTimeout = window.setTimeout(() => {
        timedOut = true;
        abortController.abort();
      }, 5400);
      const profile = voiceProfileRef.current;

      (async () => {
        try {
          let response: Response;
          try {
            response = await fetch('/api/gemini/tts', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                text: cleanText,
                voice: profile.voiceName,
                style: profile.styleDescription,
              }),
              signal: abortController.signal,
            });
          } finally {
            window.clearTimeout(ttsFetchTimeout);
          }

          if (currentToken !== speakTokenRef.current) return;
          if (!response.ok) {
            speakWithBrowserFallback();
            return;
          }

          const data = await response.json();
          if (currentToken !== speakTokenRef.current) return;
          if (data?.fallback === 'speechSynthesis' || !data?.audioBase64 || typeof data.audioBase64 !== 'string') {
            const cooldownMs = Math.min(Number(data?.retryAfterMs || 300000), 60 * 60 * 1000);
            ttsCooldownUntilRef.current = Date.now() + cooldownMs;
            speakWithBrowserFallback();
            return;
          }

          await playAudioBase64(data.audioBase64, data.format || 'audio/wav');
        } catch (err: any) {
          if (currentToken !== speakTokenRef.current) {
            return;
          }
          if (err?.name === 'AbortError' && !timedOut) {
            return;
          }
          cleanupTtsPlayback();
          speakWithBrowserFallback();
        }
      })();
    },
    [cleanupTtsPlayback, closeLiveUtteranceSession, lang]
  );

  return {
    isSupported,
    isAlwaysListening,
    isListening,
    isSpeaking,
    isThinking,
    isRecordingFallback,
    setIsThinking,
    interimTranscript,
    audioLevel,
    micPermissionState,
    errorMessage,
    activeEngine,
    setActiveEngine,
    voiceProfile,
    updateVoiceProfile,
    requestMicPermission,
    toggleAlwaysListening,
    startListeningOnce,
    stopListening,
    startFallbackRecording,
    stopFallbackRecording,
    speakText,
    stopSpeaking,
  };
}
