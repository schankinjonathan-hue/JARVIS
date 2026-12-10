import React, { useEffect, useRef, useCallback, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { AlertTriangle, RotateCcw, PhoneOff, Monitor, MonitorOff } from 'lucide-react';
import {
  captureVideoFrameJpegBase64,
  createHandSwipeTracker,
  createTwoHandPinchZoomTracker,
  getHandLandmarker,
  startCameraStream,
  stopCameraStream,
  TwoHandZoomOptions,
  TwoHandZoomSample,
} from '../services/cameraGesture';
import {
  getHologramModelData,
  HOLOGRAM_LABELS,
  HOLOGRAM_POINT_COUNT,
  HOLOGRAM_SEQUENCE,
  HologramMode,
  SPHERE_INNER_COUNT,
  SPHERE_OUTER_COUNT,
} from '../services/hologramModels';
import { createMark85PbrTextures } from '../services/mark85Textures';
import {
  buildMark85ArcReactorGroup,
  buildMark85BootsGroup,
  buildMark85HandGroup,
  buildMark85SuitGroup,
  createMark85Palette,
  Mark85AnimatedHandles,
} from '../services/mark85ThreeModels';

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
  spreadGestureOptions?: TwoHandZoomOptions;
  onEvaluateZoomSample?: (sample: TwoHandZoomSample, currentDive: number) => number;
  onResetSphereView?: () => void;
  isInsideSphereView?: boolean;
  isLiveVoiceActive?: boolean;
  onEndLiveVoice?: () => void;
  isScreenShared?: boolean;
  onToggleScreenShare?: () => void;
  hologramMode?: HologramMode;
  onHologramModeChange?: (mode: HologramMode) => void;
}

const _camTarget = new THREE.Vector3(0, 0, 0);

function createGlowDotTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255, 255, 255, 1)');
    g.addColorStop(0.28, 'rgba(191, 219, 254, 0.92)');
    g.addColorStop(0.62, 'rgba(59, 130, 246, 0.32)');
    g.addColorStop(1, 'rgba(30, 58, 138, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function disposeObjectTree(obj: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  obj.traverse((child) => {
    const anyChild = child as THREE.Mesh;
    if (anyChild.geometry) geometries.add(anyChild.geometry);
    if (anyChild.material) {
      if (Array.isArray(anyChild.material)) {
        anyChild.material.forEach((m) => materials.add(m));
      } else {
        materials.add(anyChild.material);
      }
    }
  });
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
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
  spreadGestureOptions,
  onEvaluateZoomSample,
  onResetSphereView,
  isInsideSphereView = false,
  isLiveVoiceActive = false,
  onEndLiveVoice,
  isScreenShared = false,
  onToggleScreenShare,
  hologramMode: controlledHologramMode,
  onHologramModeChange,
}) => {
  const threeMountRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const onEvaluateZoomSampleRef = useRef(onEvaluateZoomSample);
  onEvaluateZoomSampleRef.current = onEvaluateZoomSample;
  const onResetSphereViewRef = useRef(onResetSphereView);
  onResetSphereViewRef.current = onResetSphereView;

  const [internalHologramMode, setInternalHologramMode] = useState<HologramMode>('sphere');
  const hologramMode = controlledHologramMode ?? internalHologramMode;
  const hologramModeRef = useRef<HologramMode>(hologramMode);
  hologramModeRef.current = hologramMode;

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const animStateRef = useRef({
    isListening,
    isSpeaking,
    isThinking,
    isRecordingFallback,
    audioLevel,
    smoothAudio: 0,
    targetRotX: 0.14,
    targetRotY: 0,
    rotX: 0.14,
    rotY: 0,
    dragOffsetX: 0,
    dragOffsetY: 0,
    targetDive: 0,
    dive: 0,
    pulseStartedAt: -10,
    morphStartedAt: -10,
    morphScale: 1,
    swipeSpinVel: 0,
    swipeImpulseDir: 1,
  });

  const dragStateRef = useRef({
    isDragging: false,
    startX: 0,
    startY: 0,
    startOffsetX: 0,
    startOffsetY: 0,
    didMove: false,
  });

  const applyHologramMode = useCallback(
    (nextMode: HologramMode, swipeDir: 'left' | 'right' = 'right') => {
      const prevMode = hologramModeRef.current;
      if (nextMode === prevMode) return;
      hologramModeRef.current = nextMode;
      if (controlledHologramMode === undefined) {
        setInternalHologramMode(nextMode);
      }
      onHologramModeChange?.(nextMode);

      const dirSign = swipeDir === 'right' ? 1 : -1;
      const nowSec = performance.now() * 0.001;
      animStateRef.current.morphStartedAt = nowSec;
      animStateRef.current.morphScale = 0.72;
      animStateRef.current.swipeSpinVel = dirSign * 6.2;
      animStateRef.current.swipeImpulseDir = dirSign;
      animStateRef.current.pulseStartedAt = nowSec;
      animStateRef.current.dragOffsetX = 0;
      animStateRef.current.dragOffsetY = 0;

      if (nextMode !== 'sphere') {
        animStateRef.current.targetDive = 0;
        onResetSphereViewRef.current?.();
      }
    },
    [controlledHologramMode, onHologramModeChange]
  );

  const cycleHologramMode = useCallback(
    (step: 1 | -1 = 1, swipeDir: 'left' | 'right' = 'right') => {
      const idx = HOLOGRAM_SEQUENCE.indexOf(hologramModeRef.current);
      const safeIdx = idx >= 0 ? idx : 0;
      const nextIdx = (safeIdx + step + HOLOGRAM_SEQUENCE.length) % HOLOGRAM_SEQUENCE.length;
      applyHologramMode(HOLOGRAM_SEQUENCE[nextIdx], swipeDir);
    },
    [applyHologramMode]
  );

  const cycleHologramModeRef = useRef(cycleHologramMode);
  cycleHologramModeRef.current = cycleHologramMode;

  useEffect(() => {
    animStateRef.current.isListening = isListening;
    animStateRef.current.isSpeaking = isSpeaking;
    animStateRef.current.isThinking = isThinking;
    animStateRef.current.isRecordingFallback = isRecordingFallback;
    animStateRef.current.audioLevel = audioLevel;
  }, [isListening, isSpeaking, isThinking, isRecordingFallback, audioLevel]);

  // Keyboard arrow shortcuts for switching holograms manually
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight') {
        cycleHologramModeRef.current(1, 'right');
      } else if (e.key === 'ArrowLeft') {
        cycleHologramModeRef.current(-1, 'left');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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

  // Passive headless camera stream (no self-view; strictly for fallback frame help, 2-hand zoom & flat-hand swipe)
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

  // Headless camera gesture loop: 2-hand spread dive (on sphere) + flat whole-hand left-to-right swipe
  useEffect(() => {
    if (!isCameraEnabled || !cameraReady) {
      return;
    }

    let cancelled = false;
    let rafTimer: number | null = null;
    const zoomTracker = createTwoHandPinchZoomTracker(spreadGestureOptions);
    const swipeTracker = createHandSwipeTracker({ direction: 'right' });
    let lastDetectAt = 0;
    let lastVideoTime = -1;
    let lastVideoAdvanceAt = performance.now();
    let lastTimestampMs = 0;
    let consecutiveErrors = 0;
    let switchedToCpu = false;
    let activeLandmarker: Awaited<ReturnType<typeof getHandLandmarker>> | null = null;

    getHandLandmarker()
      .then((landmarker) => {
        if (cancelled) return;
        activeLandmarker = landmarker;

        const step = () => {
          if (cancelled) return;
          const now = performance.now();
          if (now - lastDetectAt >= 42) {
            lastDetectAt = now;
            const video = videoRef.current;
            if (video && video.paused) {
              video.play().catch(() => {});
            }
            const timeChanged = Boolean(video && (video.currentTime === 0 || video.currentTime !== lastVideoTime));
            const stalledStream = Boolean(video && now - lastVideoAdvanceAt >= 180);

            if (
              activeLandmarker &&
              video &&
              video.readyState >= 2 &&
              video.videoWidth > 0 &&
              video.videoHeight > 0 &&
              (timeChanged || stalledStream)
            ) {
              if (timeChanged) {
                lastVideoTime = video.currentTime;
                lastVideoAdvanceAt = now;
              }
              const ts = Math.max(lastTimestampMs + 1, Math.floor(now));
              lastTimestampMs = ts;
              try {
                const results = activeLandmarker.detectForVideo(video, ts);
                consecutiveErrors = 0;
                const landmarks = results?.landmarks;

                // 1. Two-hand 4-finger spread -> dive inside / out of sphere (always prioritized over swipe)
                const sample = zoomTracker.update(landmarks);
                if (hologramModeRef.current === 'sphere') {
                  const evaluator = onEvaluateZoomSampleRef.current;
                  if (evaluator) {
                    const nextDive = evaluator(sample, animStateRef.current.targetDive);
                    animStateRef.current.targetDive = Math.max(0, Math.min(1, nextDive));
                  } else if (sample.isGestureActive && sample.zoomDelta !== 0) {
                    const nextDive = animStateRef.current.targetDive + sample.zoomDelta * 1.9;
                    animStateRef.current.targetDive = Math.max(0, Math.min(1, nextDive));
                  }
                }

                // 2. Single-hand flat open left-to-right swipe -> cycle holograms
                // Blocked while zoomed inside sphere or during two-hand spread activity
                if (sample.isGestureActive || animStateRef.current.targetDive >= 0.15) {
                  swipeTracker.reset();
                } else {
                  const swipe = swipeTracker.update(landmarks, now);
                  if (swipe.triggered) {
                    cycleHologramModeRef.current(1, swipe.direction || 'right');
                  }
                }
              } catch {
                consecutiveErrors++;
                if (consecutiveErrors >= 3 && !switchedToCpu) {
                  switchedToCpu = true;
                  consecutiveErrors = 0;
                  getHandLandmarker(true)
                    .then((cpuLm) => {
                      if (!cancelled) activeLandmarker = cpuLm;
                    })
                    .catch(() => {});
                }
              }
            }
          }
          rafTimer = window.setTimeout(step, 24);
        };

        step();
      })
      .catch(() => {
        // HandLandmarker unavailable; emergency frame capture remains active
      });

    return () => {
      cancelled = true;
      zoomTracker.reset();
      swipeTracker.reset();
      if (rafTimer !== null) {
        window.clearTimeout(rafTimer);
      }
    };
  }, [isCameraEnabled, cameraReady, spreadGestureOptions]);

  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    dragStateRef.current = {
      isDragging: true,
      startX: e.clientX,
      startY: e.clientY,
      startOffsetX: animStateRef.current.dragOffsetX,
      startOffsetY: animStateRef.current.dragOffsetY,
      didMove: false,
    };
  }, []);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);

    if (dragStateRef.current.isDragging) {
      const dx = e.clientX - dragStateRef.current.startX;
      const dy = e.clientY - dragStateRef.current.startY;
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
        dragStateRef.current.didMove = true;
      }
      animStateRef.current.dragOffsetY = dragStateRef.current.startOffsetY + dx * 0.0085;
      animStateRef.current.dragOffsetX = Math.max(
        -1.05,
        Math.min(1.05, dragStateRef.current.startOffsetX + dy * 0.0065)
      );
      return;
    }

    animStateRef.current.targetRotY = x * 0.72 + animStateRef.current.dragOffsetY;
    animStateRef.current.targetRotX = 0.14 - y * 0.45 + animStateRef.current.dragOffsetX;
  }, []);

  const handlePointerUp = useCallback(() => {
    dragStateRef.current.isDragging = false;
  }, []);

  const handlePointerLeave = useCallback(() => {
    dragStateRef.current.isDragging = false;
    animStateRef.current.targetRotY = animStateRef.current.dragOffsetY;
    animStateRef.current.targetRotX = 0.14 + animStateRef.current.dragOffsetX;
  }, []);

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (hologramModeRef.current !== 'sphere') return;
      const delta = -e.deltaY * 0.0008;
      const nextDive = Math.max(0, Math.min(1, animStateRef.current.targetDive + delta));
      animStateRef.current.targetDive = nextDive;
      if (nextDive <= 0.03 && isInsideSphereView && onResetSphereView) {
        onResetSphereView();
      }
    },
    [isInsideSphereView, onResetSphereView]
  );

  // Three.js WebGL 3D Hologram Stage (J.A.R.V.I.S. Dot-Sphere + Mark 85 Suit / Hand / Boots)
  useEffect(() => {
    const mount = threeMountRef.current;
    if (!mount) return;

    const isSoftwareGl = (() => {
      const probeCanvas = document.createElement('canvas');
      const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) || '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    setWebglUnavailable(false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.pointerEvents = 'none';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      42,
      Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight),
      0.08,
      40
    );
    camera.position.set(0, 0.05, 3.65);

    // PBR Studio Environment Map & 3-Point Stark Lighting Rig (crisp non-glowing metallic reflections)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRenderTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRenderTarget.texture;
    roomEnv.dispose();

    const ambientLight = new THREE.AmbientLight(0x1e3a8a, 0.42);
    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 1.85);
    keyLight.position.set(3.2, 4.4, 4.2);
    const fillLight = new THREE.DirectionalLight(0x38bdf8, 0.95);
    fillLight.position.set(-4.0, 1.4, 2.8);
    const rimLight = new THREE.DirectionalLight(0x7dd3fc, 1.4);
    rimLight.position.set(0.3, 2.6, -4.6);
    scene.add(ambientLight, keyLight, fillLight, rimLight);

    // Studio softbox area panels for crisp metallic clearcoat reflections without glow
    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      const keySoftbox = new THREE.RectAreaLight(0xe0f2fe, 3.8, 2.2, 5.2);
      keySoftbox.position.set(2.6, 2.1, 3.5);
      keySoftbox.lookAt(0, -0.1, 0);
      const rimSoftbox = new THREE.RectAreaLight(0x38bdf8, 2.6, 1.8, 4.8);
      rimSoftbox.position.set(-3.0, 1.4, -2.2);
      rimSoftbox.lookAt(0, -0.1, 0);
      scene.add(keySoftbox, rimSoftbox);
    }

    // 1. J.A.R.V.I.S. 3-Shell Dot-Sphere Group
    const sphereGroup = new THREE.Group();
    scene.add(sphereGroup);

    const dotTexture = createGlowDotTexture();
    const sphereModel = getHologramModelData('sphere');

    const createShellPoints = (start: number, count: number, colorHex: number, size: number, opacity: number) => {
      const geo = new THREE.BufferGeometry();
      const basePos = new Float32Array(count * 3);
      const pos = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const pt = sphereModel.points[start + i];
        basePos[i * 3] = pt.x;
        basePos[i * 3 + 1] = -pt.y;
        basePos[i * 3 + 2] = pt.z;
        pos[i * 3] = pt.x;
        pos[i * 3 + 1] = -pt.y;
        pos[i * 3 + 2] = pt.z;
      }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.PointsMaterial({
        size,
        map: dotTexture,
        color: colorHex,
        transparent: true,
        opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
      });
      return { pts: new THREE.Points(geo, mat), basePos };
    };

    const outerShell = createShellPoints(0, SPHERE_OUTER_COUNT, 0x3b82f6, 0.068, 0.92);
    const innerShell = createShellPoints(SPHERE_OUTER_COUNT, SPHERE_INNER_COUNT, 0x60a5fa, 0.058, 0.78);
    const coreShell = createShellPoints(
      SPHERE_OUTER_COUNT + SPHERE_INNER_COUNT,
      HOLOGRAM_POINT_COUNT - SPHERE_OUTER_COUNT - SPHERE_INNER_COUNT,
      0x67e8f9,
      0.052,
      0.95
    );
    sphereGroup.add(outerShell.pts, innerShell.pts, coreShell.pts);

    const sphereRingMat1 = new THREE.MeshBasicMaterial({
      color: 0x2563eb,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sphereOrbital1 = new THREE.Mesh(new THREE.RingGeometry(1.14, 1.155, 72), sphereRingMat1);
    sphereOrbital1.rotation.x = Math.PI * 0.42;
    const sphereOrbital2 = new THREE.Mesh(new THREE.RingGeometry(1.26, 1.272, 72), sphereRingMat1);
    sphereOrbital2.rotation.x = -Math.PI * 0.38;
    sphereOrbital2.rotation.y = 0.32;
    sphereGroup.add(sphereOrbital1, sphereOrbital2);

    // 2. Photorealistic PBR Mark 45/85 Models + Stark Projection Pedestal
    const pbrTextures = createMark85PbrTextures();
    const palette = createMark85Palette(pbrTextures);
    const animHandles: Mark85AnimatedHandles = {
      reactorRings: [],
      thrusterPlumes: [],
      holoReticles: [],
      wingBlades: [],
    };

    const markStageGroup = new THREE.Group();
    scene.add(markStageGroup);

    const ironmanGroup = buildMark85SuitGroup(palette, animHandles);
    const handGroup = buildMark85HandGroup(palette, animHandles);
    const bootsGroup = buildMark85BootsGroup(palette, animHandles);
    const reactorGroup = buildMark85ArcReactorGroup(palette, animHandles);

    ironmanGroup.scale.setScalar(1.04);
    handGroup.scale.setScalar(1.12);
    bootsGroup.scale.setScalar(1.12);
    reactorGroup.scale.setScalar(1.12);

    markStageGroup.add(ironmanGroup, handGroup, bootsGroup, reactorGroup);

    // Clean Matte Floor Pedestal Rings (zero additive glow beam or floating glow sparks)
    const pedestalGroup = new THREE.Group();
    pedestalGroup.position.set(0, -1.25, 0);
    markStageGroup.add(pedestalGroup);

    const pedRoyalMat = new THREE.MeshBasicMaterial({
      color: 0x1d4ed8,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const pedCyanMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const pedOuter = new THREE.Mesh(new THREE.RingGeometry(0.96, 0.985, 64), pedRoyalMat);
    pedOuter.rotation.x = -Math.PI / 2;
    const pedInner = new THREE.Mesh(new THREE.RingGeometry(0.72, 0.74, 48), pedCyanMat);
    pedInner.rotation.x = -Math.PI / 2;
    const pedHex = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.44, 6), pedCyanMat);
    pedHex.rotation.x = -Math.PI / 2;
    const swipePulseRing = new THREE.Mesh(new THREE.RingGeometry(0.76, 0.80, 64), pedCyanMat.clone());
    swipePulseRing.rotation.x = -Math.PI / 2;
    pedestalGroup.add(pedOuter, pedInner, pedHex, swipePulseRing);

    const cadRing1Mat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const cadRing2Mat = new THREE.MeshBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const cadRing3Mat = new THREE.MeshBasicMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.10,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const cadRing1 = new THREE.Mesh(new THREE.RingGeometry(1.12, 1.14, 72), cadRing1Mat);
    cadRing1.rotation.set(-Math.PI / 2, 0, 0);
    cadRing1.position.y = -1.25;
    const cadRing2 = new THREE.Mesh(new THREE.RingGeometry(1.24, 1.255, 48), cadRing2Mat);
    cadRing2.rotation.set(-Math.PI / 2, 0, 0);
    cadRing2.position.y = -1.26;
    const cadRing3 = new THREE.Mesh(new THREE.RingGeometry(0.84, 0.856, 48), cadRing3Mat);
    cadRing3.rotation.set(-Math.PI / 2, 0, 0);
    cadRing3.position.y = -1.24;
    markStageGroup.add(cadRing1, cadRing2, cadRing3);

    const updateSize = () => {
      const w = Math.max(1, mount.clientWidth);
      const h = Math.max(1, mount.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    updateSize();
    const resizeObs = new ResizeObserver(updateSize);
    resizeObs.observe(mount);

    if (!isSoftwareGl) {
      try {
        renderer.compile(scene, camera);
      } catch {
        // Ignore shader pre-warm hiccup
      }
    }

    let contextLost = false;
    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl?.fenceSync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const animateShell = (
      shell: { pts: THREE.Points; basePos: Float32Array },
      elapsed: number,
      waveSpeed: number,
      amp: number
    ) => {
      const posAttr = shell.pts.geometry.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const base = shell.basePos;
      for (let i = 0; i < arr.length; i += 3) {
        const bx = base[i];
        const by = base[i + 1];
        const bz = base[i + 2];
        const mod = 1 + Math.sin(elapsed * waveSpeed + by * 4.5 + bx * 3.1) * amp;
        arr[i] = bx * mod;
        arr[i + 1] = by * mod;
        arr[i + 2] = bz * mod;
      }
      posAttr.needsUpdate = true;
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const delta = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const elapsedSec = now * 0.001;
      const motionScale = prefersReducedMotion ? 0.25 : 1;

      const state = animStateRef.current;
      const currentMode = hologramModeRef.current;

      state.smoothAudio += (state.audioLevel - state.smoothAudio) * Math.min(1, delta * 14);
      const effRotY = dragStateRef.current.isDragging ? state.dragOffsetY : state.targetRotY;
      const effRotX = dragStateRef.current.isDragging ? 0.14 + state.dragOffsetX : state.targetRotX;
      state.rotX = THREE.MathUtils.damp(state.rotX, effRotX, 6.5, delta);
      state.rotY = THREE.MathUtils.damp(state.rotY, effRotY, 6.5, delta);
      state.dive = THREE.MathUtils.damp(state.dive, currentMode === 'sphere' ? state.targetDive : 0, 6.5, delta);

      state.swipeSpinVel *= Math.exp(-delta * 4.0);
      if (Math.abs(state.swipeSpinVel) < 0.005) state.swipeSpinVel = 0;
      state.morphScale = THREE.MathUtils.damp(state.morphScale, 1.0, 9.0, delta);

      const audioBoost = state.smoothAudio / 100;
      const activeWave =
        state.isSpeaking || state.isListening || state.isRecordingFallback || state.isThinking;

      // Visibility & Morph Reveal
      const isSphere = currentMode === 'sphere';
      sphereGroup.visible = isSphere;
      markStageGroup.visible = !isSphere;
      ironmanGroup.visible = currentMode === 'ironman';
      handGroup.visible = currentMode === 'hand';
      bootsGroup.visible = currentMode === 'boots';
      reactorGroup.visible = currentMode === 'reactor';

      if (isSphere) {
        const spinSpeed = state.isThinking
          ? 1.15
          : state.isSpeaking
            ? 0.72
            : state.isListening || state.isRecordingFallback
              ? 0.5
              : 0.24;
        outerShell.pts.rotation.y += (delta * spinSpeed + delta * state.swipeSpinVel) * motionScale;
        innerShell.pts.rotation.y -= (delta * spinSpeed * 1.55 - delta * state.swipeSpinVel * 0.6) * motionScale;
        coreShell.pts.rotation.y += (delta * spinSpeed * 1.85) * motionScale;

        sphereGroup.rotation.x = state.rotX;
        sphereGroup.rotation.y = state.rotY;
        sphereGroup.scale.setScalar(state.morphScale * (1 + audioBoost * 0.08));

        const amp = (activeWave ? 0.024 + audioBoost * 0.075 : 0.01) * motionScale;
        const wSpeed = state.isThinking ? 5.2 : state.isSpeaking ? 4.4 : 2.2;
        animateShell(outerShell, elapsedSec, wSpeed, amp);
        animateShell(innerShell, elapsedSec, wSpeed * 1.15, amp * 0.85);

        sphereRingMat1.opacity = (activeWave ? 0.42 + audioBoost * 0.3 : 0.22) * (1 - state.dive);
        sphereOrbital1.rotation.z += delta * 0.32 * motionScale;
        sphereOrbital2.rotation.z -= delta * 0.45 * motionScale;

        // Dive-inside-sphere camera distance
        camera.position.z = THREE.MathUtils.lerp(3.65, 0.24, state.dive);
        camera.position.y = THREE.MathUtils.lerp(0.05, 0.0, state.dive);
        camera.lookAt(_camTarget);
      } else {
        const aspectZoom = camera.aspect < 0.78 ? 0.78 / Math.max(0.55, camera.aspect) : 1;
        camera.position.set(0, 0.05, 4.05 * aspectZoom);
        camera.lookAt(_camTarget);

        const morphAge = Math.max(0, elapsedSec - state.morphStartedAt);
        const swipePulse = morphAge < 0.7 ? (1 - morphAge / 0.7) * 0.65 : 0;
        const holoPulse = Math.max(swipePulse, activeWave ? 0.25 + audioBoost * 0.65 : 0.08);
        for (const shaderMat of palette.shaderMaterials) {
          if (shaderMat.uniforms.uTime) shaderMat.uniforms.uTime.value = elapsedSec;
          if (shaderMat.uniforms.uPulse) shaderMat.uniforms.uPulse.value = holoPulse;
        }
        for (const pbrU of palette.pbrUniforms) {
          pbrU.uTime.value = elapsedSec;
          pbrU.uPulse.value = holoPulse;
        }

        const activeHero =
          currentMode === 'ironman'
            ? ironmanGroup
            : currentMode === 'hand'
              ? handGroup
              : currentMode === 'boots'
                ? bootsGroup
                : reactorGroup;

        activeHero.rotation.y += (delta * 0.34 + delta * state.swipeSpinVel) * motionScale;
        markStageGroup.rotation.x = state.rotX * 0.45;
        markStageGroup.rotation.y = state.rotY * 0.65;

        const floatY = Math.sin(elapsedSec * 1.8) * 0.042 * motionScale;
        activeHero.position.y = floatY;
        markStageGroup.scale.setScalar(state.morphScale);

        // Animate Mark 85 Reactor rings, dorsal wing blades, reticles & boot plumes
        for (const ring of animHandles.reactorRings) {
          ring.rotation.z += delta * (activeWave ? 2.4 : 0.9) * motionScale;
        }
        for (let bi = 0; bi < animHandles.wingBlades.length; bi++) {
          const blade = animHandles.wingBlades[bi];
          const sideSign = bi < 3 ? 1 : -1;
          blade.rotation.y = sideSign * (0.36 + Math.sin(elapsedSec * 2.1 + bi) * 0.04 * motionScale);
        }
        for (const ret of animHandles.holoReticles) {
          ret.rotation.z -= delta * 1.2 * motionScale;
          const pulse = 1 + Math.sin(elapsedSec * 4.2) * 0.06;
          ret.scale.setScalar(pulse);
        }
        const flicker = 0.88 + Math.abs(Math.sin(elapsedSec * 18)) * 0.26 + audioBoost * 0.25;
        for (const plume of animHandles.thrusterPlumes) {
          plume.scale.set(1, flicker, 1);
        }

        // Subtle floor-stage telemetry rings
        cadRing1.rotation.z += delta * 0.28 * motionScale;
        cadRing2.rotation.z -= delta * 0.38 * motionScale;
        cadRing3.rotation.z += delta * 0.21 * motionScale;

        // Expanding pulse wave ring on mode switch
        if (morphAge < 0.75) {
          const t = morphAge / 0.75;
          swipePulseRing.visible = true;
          swipePulseRing.scale.setScalar(0.85 + t * 1.45);
          (swipePulseRing.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.35;
        } else {
          swipePulseRing.visible = false;
        }

        pedInner.rotation.z += delta * 0.55 * motionScale;
        pedOuter.rotation.z -= delta * 0.25 * motionScale;
        pedHex.rotation.z += delta * 0.85 * motionScale;
      }

      if (!contextLost) {
        renderer.render(scene, camera);
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      disposeObjectTree(sphereGroup);
      disposeObjectTree(markStageGroup);
      pbrTextures.dispose();
      dotTexture.dispose();
      envRenderTarget.dispose();
      pmremGenerator.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  const listeningNow = isListening || isRecordingFallback;

  const handleCoreClick = () => {
    if (dragStateRef.current.didMove) {
      dragStateRef.current.didMove = false;
      return;
    }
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
      {/* In-viewport passive webcam element so browser decodes frames reliably without self-view */}
      {isCameraEnabled && (
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          onLoadedMetadata={() => {
            videoRef.current?.play().catch(() => {});
          }}
          onCanPlay={() => {
            videoRef.current?.play().catch(() => {});
          }}
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 w-40 h-32 opacity-[0.004] z-10"
        />
      )}

      {/* Top-right quick controls (screen share, live voice end, exit sphere) */}
      {(isInsideSphereView || isLiveVoiceActive || onToggleScreenShare) && (
        <div className="fixed top-3.5 right-4 z-30 flex items-center gap-2">
          {onToggleScreenShare && (
            <button
              type="button"
              onClick={onToggleScreenShare}
              className={`px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 shadow-[0_8px_24px_rgba(2,6,23,0.7)] transition cursor-pointer whitespace-nowrap shrink-0 ${
                isScreenShared
                  ? 'bg-sky-600/25 border-sky-400/60 text-sky-100 hover:bg-rose-950/80 hover:border-rose-400/60 hover:text-rose-100'
                  : 'bg-[#030712]/80 border-white/15 hover:border-sky-400/55 text-slate-300 hover:text-white'
              }`}
              title={isScreenShared ? 'Bildschirmfreigabe beenden' : 'Bildschirm für J.A.R.V.I.S. freigeben'}
            >
              {isScreenShared ? (
                <Monitor className="w-3.5 h-3.5 text-sky-300" />
              ) : (
                <MonitorOff className="w-3.5 h-3.5 text-slate-400" />
              )}
              <span>{isScreenShared ? 'Bildschirm aktiv' : 'Bildschirm teilen'}</span>
            </button>
          )}
          {isLiveVoiceActive && onEndLiveVoice && (
            <button
              type="button"
              onClick={onEndLiveVoice}
              className="px-3 py-1.5 rounded-xl bg-[#030712]/90 border border-emerald-500/40 hover:border-rose-400/70 text-xs font-medium text-emerald-200 hover:text-rose-200 flex items-center gap-1.5 shadow-[0_8px_24px_rgba(2,6,23,0.7)] transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              <span>Live-Gespräch beenden</span>
            </button>
          )}
          {isInsideSphereView && onResetSphereView && (
            <button
              type="button"
              onClick={() => {
                animStateRef.current.targetDive = 0;
                onResetSphereView();
              }}
              className="px-3 py-1.5 rounded-xl bg-[#030712]/90 border border-blue-500/35 hover:border-blue-400/70 text-xs font-medium text-blue-200 hover:text-white flex items-center gap-1.5 shadow-[0_8px_24px_rgba(2,6,23,0.7)] transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Sphäre verlassen</span>
            </button>
          )}
        </div>
      )}

      {/* Show permission alert ONLY when mic or camera access is blocked/errored */}
      {(errorMessage || cameraError) && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-30 w-full max-w-md px-4">
          <div className="p-2.5 rounded-xl bg-rose-950/90 border border-rose-500/40 text-rose-200 text-xs flex items-center justify-between gap-2">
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

      {/* Full-Viewport 3D Hologram Stage */}
      <div
        className="relative z-10 w-full h-full flex items-center justify-center cursor-grab active:cursor-grabbing"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        onWheel={handleWheel}
        onClick={handleCoreClick}
        onDoubleClick={() => {
          animStateRef.current.targetDive = 0;
          animStateRef.current.dragOffsetX = 0;
          animStateRef.current.dragOffsetY = 0;
          onResetSphereView?.();
        }}
        title={isSpeaking ? 'Klicken zum Stummschalten' : 'J.A.R.V.I.S. hört zu'}
      >
        <div ref={threeMountRef} className="relative w-full h-full pointer-events-none">
          {webglUnavailable && (
            <div className="w-full h-full flex items-center justify-center">
              <div className="w-56 h-56 rounded-full border border-blue-500/40 bg-radial from-blue-600/25 via-slate-900/60 to-transparent flex items-center justify-center text-xs text-blue-200">
                {HOLOGRAM_LABELS[hologramMode]}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Live spoken interim caption */}
      {interimTranscript && (
        <div className="fixed bottom-16 left-1/2 -translate-x-1/2 z-20 max-w-md px-4 py-1.5 rounded-xl bg-[#030712]/90 border border-blue-500/35 shadow-[0_0_24px_rgba(29,78,216,0.28)] text-blue-200 font-mono text-xs text-center line-clamp-2 pointer-events-none">
          „{interimTranscript}“
        </div>
      )}

      {/* Subtle segmented hologram switcher (responds to flat-hand left-to-right swipe or direct click) */}
      <div
        role="tablist"
        aria-label="Hologramm-Ansicht"
        className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 p-1 rounded-xl bg-[#030712]/90 border border-blue-500/25 shadow-[0_8px_28px_rgba(2,6,23,0.75)] max-w-[calc(100vw-1.5rem)] overflow-x-auto"
      >
        {HOLOGRAM_SEQUENCE.map((mode) => {
          const active = hologramMode === mode;
          return (
            <button
              key={mode}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => applyHologramMode(mode, 'right')}
              className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                active
                  ? mode === 'sphere'
                    ? 'bg-blue-600/30 text-blue-100 border border-blue-400/50'
                    : 'bg-sky-500/25 text-sky-100 border border-sky-400/55'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {HOLOGRAM_LABELS[mode]}
            </button>
          );
        })}
      </div>
    </div>
  );
};
