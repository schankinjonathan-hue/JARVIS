import React, { useEffect, useRef, useCallback, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  captureVideoFrameJpegBase64,
  createTwoHandPinchZoomTracker,
  getHandLandmarker,
  startCameraStream,
  stopCameraStream,
} from '../services/cameraGesture';

interface Props {
  isListening: boolean;
  isAlwaysListening: boolean;
  isSpeaking: boolean;
  isThinking: boolean;
  audioLevel: number;
  interimTranscript: string;
  micPermissionState?: 'prompt' | 'granted' | 'denied';
  errorMessage?: string | null;
  isRecordingFallback?: boolean;
  onToggleAlwaysListening?: () => void;
  onStartListeningOnce: () => void;
  onStopListening?: () => void;
  onStopSpeaking: () => void;
  onRequestMicPermission?: () => Promise<boolean>;
  onStartFallbackRecording?: () => void;
  onStopFallbackRecording?: () => void;
  isCameraEnabled?: boolean;
  isCameraAutoInit?: boolean;
  onCameraAutoFailed?: () => void;
  onRegisterFrameCapture?: (captureFn: (() => string | null) | null) => void;
}

interface SphereDot {
  x: number;
  y: number;
  z: number;
  theta: number;
  phi: number;
  layer: 'outer' | 'inner';
}

export const JarvisHologramCore: React.FC<Props> = ({
  isListening,
  isSpeaking,
  isThinking,
  audioLevel,
  interimTranscript,
  micPermissionState = 'prompt',
  errorMessage,
  isRecordingFallback = false,
  onStartListeningOnce,
  onStopSpeaking,
  onRequestMicPermission,
  onStopFallbackRecording,
  isCameraEnabled = false,
  isCameraAutoInit = false,
  onCameraAutoFailed,
  onRegisterFrameCapture,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);

  const animStateRef = useRef({
    isListening,
    isSpeaking,
    isThinking,
    isRecordingFallback,
    audioLevel,
    smoothAudio: 0,
    targetRotX: 0.16,
    targetRotY: 0,
    rotX: 0.16,
    rotY: 0,
    targetDive: 0,
    dive: 0,
    pulseStartedAt: -10,
  });

  useEffect(() => {
    animStateRef.current.isListening = isListening;
    animStateRef.current.isSpeaking = isSpeaking;
    animStateRef.current.isThinking = isThinking;
    animStateRef.current.isRecordingFallback = isRecordingFallback;
    animStateRef.current.audioLevel = audioLevel;
  }, [isListening, isSpeaking, isThinking, isRecordingFallback, audioLevel]);

  // Register frame capture callback so J.A.R.V.I.S. can inspect a frame strictly as fallback text context
  useEffect(() => {
    if (!onRegisterFrameCapture) return;
    if (!isCameraEnabled || !cameraReady) {
      onRegisterFrameCapture(null);
      return;
    }
    onRegisterFrameCapture(() => captureVideoFrameJpegBase64(videoRef.current, 640));
    return () => {
      onRegisterFrameCapture(null);
    };
  }, [isCameraEnabled, cameraReady, onRegisterFrameCapture]);

  // Passive headless camera stream (no self-view; strictly for emergency text help & exact 2-hand zoom)
  useEffect(() => {
    if (!isCameraEnabled) {
      setCameraReady(false);
      setCameraError(null);
      if (streamRef.current) {
        stopCameraStream(streamRef.current);
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
      return;
    }

    let cancelled = false;
    setCameraError(null);

    startCameraStream('user')
      .then((stream) => {
        if (cancelled) {
          stopCameraStream(stream);
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          video.play().catch(() => {});
        }
        setCameraReady(true);
      })
      .catch((err: any) => {
        if (cancelled) return;
        setCameraReady(false);
        if (isCameraAutoInit && onCameraAutoFailed) {
          onCameraAutoFailed();
        } else {
          setCameraError(err?.message || 'Kamera konnte nicht aktiviert werden.');
        }
      });

    return () => {
      cancelled = true;
      if (streamRef.current) {
        stopCameraStream(streamRef.current);
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };
  }, [isCameraEnabled, isCameraAutoInit, onCameraAutoFailed]);

  // Headless two-hand thumb-and-index dive-into-sphere tracking loop
  useEffect(() => {
    if (!isCameraEnabled || !cameraReady) {
      return;
    }

    let cancelled = false;
    let rafTimer: number | null = null;
    const tracker = createTwoHandPinchZoomTracker();
    let lastDetectAt = 0;
    let lastVideoTime = -1;
    let lastTimestampMs = 0;

    getHandLandmarker()
      .then((landmarker) => {
        if (cancelled) return;

        const step = () => {
          if (cancelled) return;
          const now = performance.now();
          if (now - lastDetectAt >= 48) {
            lastDetectAt = now;
            const video = videoRef.current;
            if (
              video &&
              video.readyState >= 2 &&
              video.videoWidth > 0 &&
              video.videoHeight > 0 &&
              video.currentTime !== lastVideoTime
            ) {
              lastVideoTime = video.currentTime;
              const ts = Math.max(lastTimestampMs + 1, Math.floor(now));
              lastTimestampMs = ts;
              try {
                const results = landmarker.detectForVideo(video, ts);
                const sample = tracker.update(results?.landmarks);
                if (sample.isGestureActive && sample.zoomDelta !== 0) {
                  // Spreading both thumbs & index fingers moves the camera INTO the sphere (0 -> 1);
                  // bringing them back together moves back out (1 -> 0).
                  const nextDive = animStateRef.current.targetDive + sample.zoomDelta * 0.95;
                  animStateRef.current.targetDive = Math.max(0, Math.min(1, nextDive));
                }
              } catch {
                // Skip isolated video frame error
              }
            }
          }
          rafTimer = window.setTimeout(step, 26);
        };

        step();
      })
      .catch(() => {
        // HandLandmarker unavailable; emergency frame capture remains active
      });

    return () => {
      cancelled = true;
      tracker.reset();
      if (rafTimer !== null) {
        window.clearTimeout(rafTimer);
      }
    };
  }, [isCameraEnabled, cameraReady]);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    animStateRef.current.targetRotY = x * 0.78;
    animStateRef.current.targetRotX = 0.16 - y * 0.5;
  }, []);

  const handlePointerLeave = useCallback(() => {
    animStateRef.current.targetRotY = 0;
    animStateRef.current.targetRotX = 0.16;
  }, []);

  // Multi-Shell Volumetric Futuristic 3D Dot-Sphere Engine (Pure Uniform Dark Blue)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let animId: number;
    let baseAngleY = 0;
    let innerAngleY = 0;

    const dots: SphereDot[] = [];
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    // 1. Primary Outer Holographic Sphere (820 Fibonacci dots)
    const outerCount = 820;
    for (let i = 0; i < outerCount; i++) {
      const y = 1 - (i / (outerCount - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      dots.push({
        x,
        y,
        z,
        theta: Math.atan2(z, x),
        phi: Math.acos(Math.max(-1, Math.min(1, y))),
        layer: 'outer',
      });
    }

    // 2. Counter-Rotating Inner Quantum Core Sphere (240 denser dots at 0.56 radius)
    const innerCount = 240;
    for (let i = 0; i < innerCount; i++) {
      const y = 1 - (i / (innerCount - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      dots.push({
        x: x * 0.56,
        y: y * 0.56,
        z: z * 0.56,
        theta: Math.atan2(z, x),
        phi: Math.acos(Math.max(-1, Math.min(1, y))),
        layer: 'inner',
      });
    }

    let lastTime = performance.now();

    const render = (now: number) => {
      const delta = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const elapsedSec = now * 0.001;
      const motionScale = prefersReducedMotion ? 0.25 : 1;

      const state = animStateRef.current;
      state.smoothAudio += (state.audioLevel - state.smoothAudio) * Math.min(1, delta * 14);
      state.rotX += (state.targetRotX - state.rotX) * Math.min(1, delta * 5.2);
      state.rotY += (state.targetRotY - state.rotY) * Math.min(1, delta * 5.2);
      state.dive += (state.targetDive - state.dive) * Math.min(1, delta * 6.5);

      let spinSpeed = 0.26;
      if (state.isSpeaking) {
        spinSpeed = 0.78;
      } else if (state.isThinking) {
        spinSpeed = 1.25;
      } else if (state.isListening || state.isRecordingFallback) {
        spinSpeed = 0.54;
      }

      // Single uniform rich dark-blue palette across every dot and volumetric glow
      const dotRgb = '29, 78, 216';
      const diveFactor = state.dive;
      const coreSingularity = `rgba(29, 78, 216, ${(0.42 - diveFactor * 0.14).toFixed(3)})`;
      const coreMidGlow = `rgba(30, 58, 138, ${(0.18 + diveFactor * 0.08).toFixed(3)})`;
      const coreOuterFade = 'rgba(15, 23, 42, 0.04)';

      baseAngleY += delta * spinSpeed * motionScale;
      innerAngleY -= delta * spinSpeed * 1.65 * motionScale;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width === 0 || height === 0) {
        animId = requestAnimationFrame(render);
        return;
      }
      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const cx = width / 2;
      const cy = height / 2;
      const audioBoost = state.smoothAudio / 100;
      const breath = Math.sin(elapsedSec * 1.65) * 0.016 * motionScale;
      // As dive moves 0 -> 1, expand sphere volume and move camera forward right into the center of the sphere
      const sphereRadius =
        Math.min(width, height) *
        0.315 *
        (1 + diveFactor * 1.65) *
        (1 + breath + audioBoost * 0.1);
      const fov = 560;
      const cameraDistFromCenter = fov * (1 - diveFactor * 0.98);

      // Central deep dark-blue quantum singularity glow (opens into an encompassing interior aura inside the sphere)
      const aura = ctx.createRadialGradient(
        cx,
        cy,
        sphereRadius * (0.02 + diveFactor * 0.12),
        cx,
        cy,
        sphereRadius * (1.55 + diveFactor * 1.1)
      );
      aura.addColorStop(0, coreSingularity);
      aura.addColorStop(0.28, coreMidGlow);
      aura.addColorStop(0.7, coreOuterFade);
      aura.addColorStop(1, 'transparent');
      ctx.fillStyle = aura;
      ctx.fillRect(0, 0, width, height);

      const activeWave =
        state.isSpeaking || state.isListening || state.isRecordingFallback || state.isThinking;
      const waveSpeed = state.isThinking ? 5.4 : state.isSpeaking ? 4.5 : 2.3;
      const scanCenterPhi =
        ((elapsedSec * (state.isThinking ? 1.85 : 0.78)) % 1.4) * Math.PI - 0.2 * Math.PI;
      const clickAge = elapsedSec - state.pulseStartedAt;
      const hasClickRipple = clickAge >= 0 && clickAge < 1.35;
      const clickPhi = clickAge * 2.5;

      const rx = state.rotX;
      const cosX = Math.cos(rx);
      const sinX = Math.sin(rx);

      const outerRy = baseAngleY + state.rotY;
      const innerRy = innerAngleY + state.rotY * 1.25;

      const rotMats = {
        outer: { cosY: Math.cos(outerRy), sinY: Math.sin(outerRy) },
        inner: { cosY: Math.cos(innerRy), sinY: Math.sin(innerRy) },
      };

      const projected: Array<{
        px: number;
        py: number;
        z: number;
        size: number;
        alpha: number;
        haloAlpha: number;
      }> = [];

      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        const { cosY, sinY } = rotMats[d.layer];

        const scanDist = Math.abs(d.phi - scanCenterPhi);
        const baseScanPulse = Math.max(0, 1 - scanDist / 0.38);
        const clickPulse = hasClickRipple
          ? Math.max(0, 1 - Math.abs(d.phi - clickPhi) / 0.45) * (1 - clickAge / 1.35)
          : 0;
        const harmonic =
          Math.sin(elapsedSec * waveSpeed + d.phi * 4.2 + d.theta * 2.5) *
          (activeWave ? 0.028 + audioBoost * 0.085 : 0.011);
        const radialScale =
          1 +
          (harmonic + baseScanPulse * (activeWave ? 0.032 : 0.016) + clickPulse * 0.065) *
            motionScale;
        const scanPulse = Math.min(1, baseScanPulse + clickPulse);

        const sx = d.x * radialScale;
        const sy = d.y * radialScale;
        const sz = d.z * radialScale;

        const xy = sx * cosY + sz * sinY;
        const zy = -sx * sinY + sz * cosY;
        const yx = sy * cosX - zy * sinX;
        const zx = sy * sinX + zy * cosX;

        const denom = cameraDistFromCenter + zx * sphereRadius;
        if (denom < 18) continue;

        const scale = fov / denom;
        const px = cx + xy * sphereRadius * scale;
        const py = cy + yx * sphereRadius * scale;
        if (px < -80 || px > width + 80 || py < -80 || py > height + 80) continue;

        const nearFade = Math.min(1, (denom - 18) / 72);
        const depthNorm = Math.max(0, Math.min(1, 1 - denom / (cameraDistFromCenter + sphereRadius + 80)));
        const outsideMix = Math.max(0, Math.min(1, (1 - zx) * 0.5));
        const frontMix = outsideMix * (1 - diveFactor) + depthNorm * diveFactor;
        const rimBoost =
          d.layer === 'outer' ? Math.pow(1 - Math.abs(zx), 2.4) * 0.28 * (1 - diveFactor * 0.65) : 0;

        const baseDotSize = d.layer === 'inner' ? 1.25 : 1.45;

        const alpha =
          nearFade *
          (d.layer === 'inner'
            ? Math.min(0.96, 0.24 + frontMix * 0.66 + scanPulse * 0.16)
            : Math.min(
                1,
                0.16 + Math.pow(frontMix, 1.3) * 0.78 + scanPulse * 0.2 + rimBoost
              ));

        const clampedScale = Math.min(6.2, scale);
        const size = Math.min(
          7.5,
          baseDotSize *
            Math.pow(clampedScale, 0.78) *
            (0.75 + frontMix * 0.48 + scanPulse * 0.26 + audioBoost * 0.16)
        );

        const haloAlpha =
          nearFade *
          (frontMix > 0.36
            ? (frontMix - 0.36) * 0.22 + scanPulse * 0.14 + audioBoost * 0.12
            : 0);

        projected.push({
          px,
          py,
          z: denom,
          size,
          alpha,
          haloAlpha,
        });
      }

      projected.sort((a, b) => b.z - a.z);

      for (let i = 0; i < projected.length; i++) {
        const p = projected[i];
        if (p.haloAlpha > 0.015) {
          ctx.fillStyle = `rgba(${dotRgb}, ${Math.min(0.28, p.haloAlpha).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(p.px, p.py, p.size * 2.55, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = `rgba(${dotRgb}, ${p.alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.px, p.py, p.size, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, []);

  const listeningNow = isListening || isRecordingFallback;

  const handleCoreClick = () => {
    animStateRef.current.pulseStartedAt = performance.now() * 0.001;
    if (isSpeaking) {
      onStopSpeaking();
    } else if (micPermissionState === 'denied' && onRequestMicPermission) {
      onRequestMicPermission();
    } else if (!listeningNow) {
      onStartListeningOnce();
    } else if (isRecordingFallback && interimTranscript && onStopFallbackRecording) {
      onStopFallbackRecording();
    }
  };

  return (
    <div className="relative flex flex-col justify-center items-center w-full h-full bg-[radial-gradient(circle_at_center,#071636_0%,#020617_54%,#01030a_100%)] overflow-hidden select-none">
      {/* In-viewport invisible webcam video so Chrome decodes frames without showing self-view */}
      {isCameraEnabled && (
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 w-16 h-16 opacity-[0.001] -z-10"
        />
      )}

      {/* Show permission alert ONLY when mic or camera access is blocked/errored */}
      {(errorMessage || cameraError) && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-30 w-full max-w-md px-4">
          <div className="p-2.5 rounded-xl bg-rose-950/85 backdrop-blur-xl border border-rose-500/40 text-rose-200 text-xs flex items-center justify-between gap-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span className="leading-snug">{cameraError || errorMessage}</span>
            </div>
            {errorMessage && onRequestMicPermission && (
              <button
                type="button"
                onClick={onRequestMicPermission}
                className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs transition cursor-pointer shrink-0 whitespace-nowrap"
              >
                Freigeben
              </button>
            )}
          </div>
        </div>
      )}

      {/* Pure Round Multi-Shell Holographic Dot-Sphere Core */}
      <div
        className="relative w-full h-full flex items-center justify-center cursor-pointer"
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onClick={handleCoreClick}
        onDoubleClick={() => {
          animStateRef.current.targetDive = 0;
        }}
        title={isSpeaking ? 'Klicken zum Stummschalten' : 'J.A.R.V.I.S. hört zu'}
      >
        <div className="relative w-full h-full max-w-[680px] max-h-[680px] aspect-square flex items-center justify-center">
          <canvas ref={canvasRef} className="w-full h-full pointer-events-none" />
        </div>
      </div>

      {/* Live spoken interim caption only while actively hearing words */}
      {interimTranscript && (
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-20 max-w-md px-4 py-1.5 rounded-xl bg-[#030712]/90 backdrop-blur-xl border border-blue-500/35 shadow-[0_0_24px_rgba(29,78,216,0.28)] text-blue-200 font-mono text-xs text-center line-clamp-2">
          „{interimTranscript}“
        </div>
      )}
    </div>
  );
};
