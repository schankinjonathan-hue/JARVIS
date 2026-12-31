import React, { useEffect, useRef, useCallback, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Image as ImageIcon,
  Laptop,
  Layers,
  Loader2,
  Monitor,
  MonitorOff,
  PhoneOff,
  RotateCcw,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  captureVideoFrameJpegBase64,
  createHandSwipeTracker,
  createSingleHandThumbIndexDiveTracker,
  createTwoHandPinchZoomTracker,
  createWeaponHandInteractionTracker,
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
  IRONMAN_WORKBENCH_SEQUENCE,
  WEAPONS_WORKBENCH_SEQUENCE,
  HologramMode,
  SPHERE_INNER_COUNT,
  SPHERE_OUTER_COUNT,
} from '../services/hologramModels';
import {
  applyMark85FinishMode,
  buildMark85ArcReactorGroup,
  buildMark85BootsGroup,
  buildMark85HandGroup,
  buildMark85SuitGroup,
  buildStarkHoloPedestalGroup,
  buildStarkWorkbenchFloorGrid,
  createMark85FinishMaterials,
  createMark85Palette,
  Mark85AnimatedHandles,
  Mark85ArmorFinishMode,
} from '../services/mark85ThreeModels';
import {
  buildWeaponBombGroup,
  buildWeaponGrenadeGroup,
  buildWeaponPistolGroup,
  buildWeaponRifleGroup,
  buildWeaponSniperGroup,
} from '../services/weaponsThreeModels';
import { createMark85PbrTextures } from '../services/mark85Textures';
import {
  buildShowroomEnvironment,
  createShowroomPostProcessing,
  SHOWROOM_MOOD_PRESETS,
  ShowroomLightingMood,
} from '../services/showroomEffects';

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
  cameraPermissionState?: 'prompt' | 'granted' | 'denied' | 'unknown';
  isCameraRequesting?: boolean;
  cameraErrorExternal?: string | null;
  onDismissCameraError?: () => void;
  onRequestCameraPermission?: () => Promise<boolean>;
  onToggleCamera?: () => void;
  onCameraAutoFailed?: () => void;
  onRegisterFrameCapture?: (captureFn: (() => string | null) | null) => void;
  spreadGestureOptions?: TwoHandZoomOptions;
  onEvaluateZoomSample?: (sample: TwoHandZoomSample, currentDive: number) => number;
  onResetSphereView?: () => void;
  isInsideSphereView?: boolean;
  isLiveVoiceActive?: boolean;
  onEndLiveVoice?: () => void;
  isScreenShared?: boolean;
  isScreenShareStarting?: boolean;
  screenShareError?: { message: string; isIframeBlocked?: boolean } | null;
  onDismissScreenShareError?: () => void;
  onToggleScreenShare?: () => void;
  hologramMode?: HologramMode;
  onHologramModeChange?: (mode: HologramMode) => void;
  ironManUnlocked?: boolean;
  onCloseIronMan?: () => void;
  weaponsUnlocked?: boolean;
  onDismissWeapons?: (swipeDir?: 'left' | 'right') => void;
  hiddenHologramItems?: HologramMode[];
  onGrabbedWeaponChange?: (mode: HologramMode | null) => void;
  onRemoveHologramItem?: (mode: HologramMode) => void;
  isPcBridgeConnected?: boolean;
  onOpenPcBridge?: () => void;
}

type WeaponSingleMode =
  | 'weapon_pistol'
  | 'weapon_sniper'
  | 'weapon_bomb'
  | 'weapon_rifle'
  | 'weapon_grenade';

type IronManSingleMode = 'ironman' | 'hand' | 'boots' | 'reactor';
type GrabbedWorkbenchMode = WeaponSingleMode | IronManSingleMode;

const WEAPON_SINGLE_MODES: WeaponSingleMode[] = [
  'weapon_pistol',
  'weapon_sniper',
  'weapon_bomb',
  'weapon_rifle',
  'weapon_grenade',
];

const IRONMAN_SINGLE_MODES: IronManSingleMode[] = ['ironman', 'hand', 'boots', 'reactor'];

function isWeaponHologramMode(mode: HologramMode): boolean {
  return mode === 'weapons' || WEAPON_SINGLE_MODES.includes(mode as WeaponSingleMode);
}

function isIronManHologramMode(mode: HologramMode): boolean {
  return IRONMAN_WORKBENCH_SEQUENCE.includes(mode);
}

const _camTarget = new THREE.Vector3(0, 0, 0);
const _targetOuterCol = new THREE.Color(0x3b82f6);
const _targetInnerCol = new THREE.Color(0x38bdf8);
const _targetCoreCol = new THREE.Color(0xe0f2fe);
const _targetRingCol = new THREE.Color(0x38bdf8);
const _targetHoloTint = new THREE.Color(0xffffff);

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
  cameraPermissionState = 'prompt',
  isCameraRequesting = false,
  cameraErrorExternal = null,
  onDismissCameraError,
  onRequestCameraPermission,
  onToggleCamera,
  onCameraAutoFailed,
  onRegisterFrameCapture,
  spreadGestureOptions,
  onEvaluateZoomSample,
  onResetSphereView,
  isInsideSphereView = false,
  isLiveVoiceActive = false,
  onEndLiveVoice,
  isScreenShared = false,
  isScreenShareStarting = false,
  screenShareError = null,
  onDismissScreenShareError,
  onToggleScreenShare,
  hologramMode: controlledHologramMode,
  onHologramModeChange,
  ironManUnlocked = false,
  onCloseIronMan,
  weaponsUnlocked = false,
  onDismissWeapons,
  hiddenHologramItems = [],
  onGrabbedWeaponChange,
  onRemoveHologramItem,
  isPcBridgeConnected = false,
  onOpenPcBridge,
}) => {
  const threeMountRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const onEvaluateZoomSampleRef = useRef(onEvaluateZoomSample);
  onEvaluateZoomSampleRef.current = onEvaluateZoomSample;
  const onResetSphereViewRef = useRef(onResetSphereView);
  onResetSphereViewRef.current = onResetSphereView;

  const ironManUnlockedRef = useRef(ironManUnlocked);
  ironManUnlockedRef.current = ironManUnlocked;
  const weaponsUnlockedRef = useRef(weaponsUnlocked);
  weaponsUnlockedRef.current = weaponsUnlocked;
  const onDismissWeaponsRef = useRef(onDismissWeapons);
  onDismissWeaponsRef.current = onDismissWeapons;
  const hiddenHologramItemsRef = useRef<Set<HologramMode>>(new Set(hiddenHologramItems));
  hiddenHologramItemsRef.current = new Set(hiddenHologramItems);
  const onGrabbedWeaponChangeRef = useRef(onGrabbedWeaponChange);
  onGrabbedWeaponChangeRef.current = onGrabbedWeaponChange;

  const [internalHologramMode, setInternalHologramMode] = useState<HologramMode>('sphere');
  const rawMode = controlledHologramMode ?? internalHologramMode;
  const hologramMode: HologramMode =
    weaponsUnlocked && isWeaponHologramMode(rawMode)
      ? rawMode
      : ironManUnlocked && isIronManHologramMode(rawMode)
        ? rawMode
        : weaponsUnlocked
          ? 'weapons'
          : ironManUnlocked
            ? 'arsenal'
            : 'sphere';
  const hologramModeRef = useRef<HologramMode>(hologramMode);
  hologramModeRef.current = hologramMode;

  const [explodePercent, setExplodePercent] = useState(0);
  const explodeTargetRef = useRef(0);
  const workbenchActive = ironManUnlocked || weaponsUnlocked;
  explodeTargetRef.current = workbenchActive ? explodePercent / 100 : 0;

  const [weaponsOpened, setWeaponsOpened] = useState(false);
  const weaponsOpenedRef = useRef(false);
  weaponsOpenedRef.current = weaponsOpened;

  const [grabbedItemMode, setGrabbedItemMode] = useState<GrabbedWorkbenchMode | null>(null);
  const [handCursorHud, setHandCursorHud] = useState<{
    visible: boolean;
    x: number;
    y: number;
    grabbing: boolean;
    open: boolean;
  }>({ visible: false, x: 0.5, y: 0.5, grabbing: false, open: false });

  const [isInsideModelView, setIsInsideModelView] = useState(false);
  const isInsideModelViewRef = useRef(false);
  isInsideModelViewRef.current = isInsideModelView;
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [activeViewPreset, setActiveViewPreset] = useState<'front' | 'side' | 'top' | 'inside'>('front');
  const [mark85FinishMode, setMark85FinishMode] = useState<Mark85ArmorFinishMode>('reference');
  const [showReferenceImage, setShowReferenceImage] = useState(false);
  const [lightingMood, setLightingMood] = useState<ShowroomLightingMood>('studio');
  const [bloomEnabled, setBloomEnabled] = useState(true);
  const mark85FinishModeRef = useRef<Mark85ArmorFinishMode>('reference');
  mark85FinishModeRef.current = mark85FinishMode;
  const lightingMoodRef = useRef<ShowroomLightingMood>('studio');
  lightingMoodRef.current = lightingMood;
  const bloomEnabledRef = useRef(true);
  bloomEnabledRef.current = bloomEnabled;
  const applyMark85FinishRef = useRef<((mode: Mark85ArmorFinishMode) => void) | null>(null);

  useEffect(() => {
    applyMark85FinishRef.current?.(mark85FinishMode);
  }, [mark85FinishMode]);

  useEffect(() => {
    if (!workbenchActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [workbenchActive]);


  const weaponHandRef = useRef<{
    hasHand: boolean;
    cursorX: number;
    cursorY: number;
    handTiltZ: number;
    isGrabbing: boolean;
    grabbedMode: GrabbedWorkbenchMode | null;
    dismissActive: boolean;
    dismissDir: 1 | -1;
    dismissProgress: number;
  }>({
    hasHand: false,
    cursorX: 0.5,
    cursorY: 0.5,
    handTiltZ: 0,
    isGrabbing: false,
    grabbedMode: null,
    dismissActive: false,
    dismissDir: 1,
    dismissProgress: 0,
  });

  useEffect(() => {
    if (!ironManUnlocked && !weaponsUnlocked) {
      setExplodePercent(0);
      explodeTargetRef.current = 0;
      animStateRef.current.targetDive = 0;
      setIsInsideModelView(false);
      setDockCollapsed(false);
      setActiveViewPreset('front');
      setGrabbedItemMode(null);
      onGrabbedWeaponChangeRef.current?.(null);
      setHandCursorHud({ visible: false, x: 0.5, y: 0.5, grabbing: false, open: false });
      weaponHandRef.current.grabbedMode = null;
      weaponHandRef.current.isGrabbing = false;
    }
    if (!weaponsUnlocked) {
      setWeaponsOpened(false);
      weaponsOpenedRef.current = false;
      weaponHandRef.current.dismissActive = false;
      weaponHandRef.current.dismissProgress = 0;
      if (
        weaponHandRef.current.grabbedMode &&
        WEAPON_SINGLE_MODES.includes(weaponHandRef.current.grabbedMode as WeaponSingleMode)
      ) {
        weaponHandRef.current.grabbedMode = null;
        weaponHandRef.current.isGrabbing = false;
        setGrabbedItemMode(null);
        onGrabbedWeaponChangeRef.current?.(null);
      }
    } else {
      // Fresh weapons entrance
      weaponHandRef.current.dismissActive = false;
      weaponHandRef.current.dismissProgress = 0;
    }
    if (!ironManUnlocked) {
      if (
        weaponHandRef.current.grabbedMode &&
        IRONMAN_SINGLE_MODES.includes(weaponHandRef.current.grabbedMode as IronManSingleMode)
      ) {
        weaponHandRef.current.grabbedMode = null;
        weaponHandRef.current.isGrabbing = false;
        setGrabbedItemMode(null);
        onGrabbedWeaponChangeRef.current?.(null);
      }
    }
    if (
      weaponHandRef.current.grabbedMode &&
      hiddenHologramItemsRef.current.has(weaponHandRef.current.grabbedMode)
    ) {
      weaponHandRef.current.grabbedMode = null;
      setGrabbedItemMode(null);
      onGrabbedWeaponChangeRef.current?.(null);
    }
  }, [ironManUnlocked, weaponsUnlocked, hiddenHologramItems]);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [dismissedErrorAlert, setDismissedErrorAlert] = useState(false);

  useEffect(() => {
    setDismissedErrorAlert(false);
  }, [errorMessage, cameraError]);

  const raycastWorkbenchRef = useRef<((clientX: number, clientY: number) => HologramMode | null) | null>(null);
  const pickWeaponNearClientRef = useRef<((clientX: number, clientY: number) => WeaponSingleMode | null) | null>(null);
  const pickIronManNearClientRef = useRef<((clientX: number, clientY: number) => IronManSingleMode | null) | null>(null);
  const dismissTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (dismissTimerRef.current) window.clearTimeout(dismissTimerRef.current);
    };
  }, []);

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
    startAt: 0,
    startOffsetX: 0,
    startOffsetY: 0,
    didMove: false,
  });

  const applyHologramMode = useCallback(
    (nextMode: HologramMode, swipeDir: 'left' | 'right' = 'right', preserveDive = false) => {
      const canEnterWeapon = weaponsUnlockedRef.current && isWeaponHologramMode(nextMode);
      const canEnterIronMan = ironManUnlockedRef.current && isIronManHologramMode(nextMode);
      const guardedMode: HologramMode = canEnterWeapon || canEnterIronMan ? nextMode : 'sphere';
      const prevMode = hologramModeRef.current;
      if (guardedMode === prevMode) return;
      hologramModeRef.current = guardedMode;
      if (controlledHologramMode === undefined) {
        setInternalHologramMode(guardedMode);
      }
      onHologramModeChange?.(guardedMode);

      const dirSign = swipeDir === 'right' ? 1 : -1;
      const nowSec = performance.now() * 0.001;
      animStateRef.current.morphStartedAt = nowSec;
      animStateRef.current.morphScale = 0.78;
      animStateRef.current.swipeSpinVel = dirSign * 4.8;
      animStateRef.current.swipeImpulseDir = dirSign;
      animStateRef.current.pulseStartedAt = nowSec;
      animStateRef.current.dragOffsetX = 0;
      animStateRef.current.dragOffsetY = 0;

      if (!preserveDive && guardedMode !== 'sphere') {
        animStateRef.current.targetDive = 0;
        setIsInsideModelView(false);
        setActiveViewPreset('front');
        onResetSphereViewRef.current?.();
      }
    },
    [controlledHologramMode, onHologramModeChange]
  );

  const syncDiveLevel = useCallback(
    (nextDiveRaw: number, _focusX = 0.5, _focusY = 0.5) => {
      // Never dive inside weapons or Iron Man suit parts — diving is strictly for the core sphere
      if (hologramModeRef.current !== 'sphere') {
        animStateRef.current.targetDive = 0;
        if (isInsideModelViewRef.current) setIsInsideModelView(false);
        setActiveViewPreset((prev) => (prev === 'inside' ? 'front' : prev));
        return;
      }

      const nextDive = Math.max(0, Math.min(1, nextDiveRaw));
      animStateRef.current.targetDive = nextDive;

      if (nextDive > 0.10) {
        if (!isInsideModelViewRef.current) setIsInsideModelView(true);
        setActiveViewPreset('inside');
      } else {
        if (isInsideModelViewRef.current) setIsInsideModelView(false);
        if (nextDive <= 0.03) {
          setActiveViewPreset((prev) => (prev === 'inside' ? 'front' : prev));
          onResetSphereViewRef.current?.();
        }
      }
    },
    []
  );

  const applyViewPreset = useCallback(
    (preset: 'front' | 'side' | 'top' | 'inside') => {
      const effectivePreset =
        preset === 'inside' && hologramModeRef.current !== 'sphere' ? 'front' : preset;
      setActiveViewPreset(effectivePreset);
      const st = animStateRef.current;
      if (effectivePreset === 'front') {
        st.dragOffsetX = 0;
        st.dragOffsetY = 0;
        st.targetRotX = 0.14;
        st.targetRotY = 0;
        syncDiveLevel(0);
      } else if (effectivePreset === 'side') {
        st.dragOffsetX = 0.02;
        st.dragOffsetY = 1.48;
        st.targetRotX = 0.12;
        st.targetRotY = 1.48;
        syncDiveLevel(0);
      } else if (effectivePreset === 'top') {
        st.dragOffsetX = 0.92;
        st.dragOffsetY = 0;
        st.targetRotX = 0.92;
        st.targetRotY = 0;
        syncDiveLevel(0);
      } else {
        st.dragOffsetX = 0;
        st.dragOffsetY = 0;
        st.targetRotX = 0.10;
        st.targetRotY = 0;
        syncDiveLevel(0.92);
      }
    },
    [syncDiveLevel]
  );

  const triggerWeaponsSwipeDismiss = useCallback((dir: 'left' | 'right' = 'right') => {
    if (!weaponsUnlockedRef.current || weaponHandRef.current.dismissActive) return;
    weaponHandRef.current.dismissActive = true;
    weaponHandRef.current.dismissDir = dir === 'right' ? 1 : -1;
    weaponHandRef.current.dismissProgress = 0;
    weaponHandRef.current.grabbedMode = null;
    setGrabbedItemMode(null);
    onGrabbedWeaponChangeRef.current?.(null);
    if (dismissTimerRef.current) window.clearTimeout(dismissTimerRef.current);
    dismissTimerRef.current = window.setTimeout(() => {
      dismissTimerRef.current = null;
      weaponHandRef.current.dismissActive = false;
      weaponHandRef.current.dismissProgress = 0;
      onDismissWeaponsRef.current?.(dir);
    }, 420);
  }, []);

  const cycleHologramMode = useCallback(
    (step: 1 | -1 = 1, swipeDir: 'left' | 'right' = 'right') => {
      const hiddenSet = hiddenHologramItemsRef.current;
      if (weaponsUnlockedRef.current && isWeaponHologramMode(hologramModeRef.current)) {
        const available = WEAPONS_WORKBENCH_SEQUENCE.filter((m) => !hiddenSet.has(m));
        if (available.length === 0) return;
        const idx = available.indexOf(hologramModeRef.current);
        const safeIdx = idx >= 0 ? idx : 0;
        const nextIdx = (safeIdx + step + available.length) % available.length;
        applyHologramMode(available[nextIdx], swipeDir);
        return;
      }
      if (!ironManUnlockedRef.current) return;
      const available = IRONMAN_WORKBENCH_SEQUENCE.filter((m) => !hiddenSet.has(m));
      if (available.length === 0) return;
      const idx = available.indexOf(hologramModeRef.current);
      const safeIdx = idx >= 0 ? idx : 0;
      const nextIdx = (safeIdx + step + available.length) % available.length;
      applyHologramMode(available[nextIdx], swipeDir);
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

  // Keyboard arrow shortcuts when Iron Man or Weapons workbench is unlocked
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!ironManUnlockedRef.current && !weaponsUnlockedRef.current) return;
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
          setDismissedErrorAlert(false);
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

  // Headless camera gesture loop: 2-hand spread dive + single-hand thumb-index dive into Weapons/Iron Man + hand weapon grab & swipe
  useEffect(() => {
    if (!isCameraEnabled || !cameraReady) {
      return;
    }

    let cancelled = false;
    let rafTimer: number | null = null;
    const zoomTracker = createTwoHandPinchZoomTracker(spreadGestureOptions);
    const singleHandDiveTracker = createSingleHandThumbIndexDiveTracker();
    const swipeTracker = createHandSwipeTracker({ direction: 'right' });
    const weaponHandTracker = createWeaponHandInteractionTracker();
    let lastDetectAt = 0;
    let lastVideoTime = -1;
    let lastVideoAdvanceAt = performance.now();
    let lastTimestampMs = 0;
    let consecutiveErrors = 0;
    let switchedToCpu = false;
    let lastHudSyncAt = 0;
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

                // 1. Two-hand spread OR Single-hand thumb-index zoom -> STRICTLY for core 'sphere' mode (never dive inside weapons or armor parts)
                const sample = zoomTracker.update(landmarks);
                const singleDive = singleHandDiveTracker.update(landmarks);

                if (hologramModeRef.current === 'sphere') {
                  if (sample.isGestureActive) {
                    const evaluator = onEvaluateZoomSampleRef.current;
                    let nextDive = animStateRef.current.targetDive;
                    if (evaluator) {
                      nextDive = evaluator(sample, animStateRef.current.targetDive);
                    } else if (sample.zoomDelta !== 0) {
                      nextDive = animStateRef.current.targetDive + sample.zoomDelta * 1.9;
                    }
                    syncDiveLevel(nextDive);
                  } else if (singleDive.isActive && singleDive.zoomDelta !== 0) {
                    syncDiveLevel(
                      animStateRef.current.targetDive + singleDive.zoomDelta,
                      singleDive.cursorX,
                      singleDive.cursorY
                    );
                  }
                } else if (animStateRef.current.targetDive !== 0) {
                  syncDiveLevel(0);
                }

                // 2. Hand Tracking for Weapons AND Iron Man Armor Parts (grab & move at constant distance)
                const isWeaponsActive =
                  weaponsUnlockedRef.current && isWeaponHologramMode(hologramModeRef.current);
                const isIronManActive =
                  ironManUnlockedRef.current && isIronManHologramMode(hologramModeRef.current);

                if (isWeaponsActive || isIronManActive) {
                  const wHand = weaponHandTracker.update(landmarks, sample, now);
                  weaponHandRef.current.hasHand = wHand.hasHand;
                  weaponHandRef.current.cursorX = wHand.cursorX;
                  weaponHandRef.current.cursorY = wHand.cursorY;
                  weaponHandRef.current.handTiltZ = wHand.handTiltZ;
                  weaponHandRef.current.isGrabbing = wHand.isGrabbing;

                  if (isWeaponsActive && wHand.openTriggered && !weaponsOpenedRef.current) {
                    weaponsOpenedRef.current = true;
                    setWeaponsOpened(true);
                    animStateRef.current.pulseStartedAt = now * 0.001;
                  }

                  if (wHand.grabJustStarted && !weaponHandRef.current.dismissActive) {
                    const currentHMode = hologramModeRef.current;
                    let picked: GrabbedWorkbenchMode | null = null;
                    if (isWeaponsActive) {
                      if (WEAPON_SINGLE_MODES.includes(currentHMode as WeaponSingleMode)) {
                        picked = currentHMode as WeaponSingleMode;
                      } else if (threeMountRef.current && pickWeaponNearClientRef.current) {
                        const rect = threeMountRef.current.getBoundingClientRect();
                        const cx = rect.left + wHand.cursorX * rect.width;
                        const cy = rect.top + wHand.cursorY * rect.height;
                        picked = pickWeaponNearClientRef.current(cx, cy);
                      }
                    } else if (isIronManActive) {
                      if (IRONMAN_SINGLE_MODES.includes(currentHMode as IronManSingleMode)) {
                        picked = currentHMode as IronManSingleMode;
                      } else if (threeMountRef.current && pickIronManNearClientRef.current) {
                        const rect = threeMountRef.current.getBoundingClientRect();
                        const cx = rect.left + wHand.cursorX * rect.width;
                        const cy = rect.top + wHand.cursorY * rect.height;
                        picked = pickIronManNearClientRef.current(cx, cy);
                      }
                    }

                    if (picked && !hiddenHologramItemsRef.current.has(picked)) {
                      weaponHandRef.current.grabbedMode = picked;
                      setGrabbedItemMode(picked);
                      onGrabbedWeaponChangeRef.current?.(picked);
                      if (isWeaponsActive && !weaponsOpenedRef.current) {
                        weaponsOpenedRef.current = true;
                        setWeaponsOpened(true);
                      }
                      animStateRef.current.pulseStartedAt = now * 0.001;
                    }
                  } else if (wHand.grabJustEnded) {
                    if (weaponHandRef.current.grabbedMode) {
                      weaponHandRef.current.grabbedMode = null;
                      setGrabbedItemMode(null);
                      onGrabbedWeaponChangeRef.current?.(null);
                    }
                  }

                  if (isWeaponsActive) {
                    swipeTracker.reset();
                    if (wHand.swipeDismissed.triggered) {
                      triggerWeaponsSwipeDismiss(wHand.swipeDismissed.direction || 'right');
                    }
                  } else {
                    // Single-hand flat open left-to-right swipe cycles Iron Man parts only when NOT grabbing
                    if (sample.isGestureActive || wHand.isGrabbing) {
                      swipeTracker.reset();
                    } else {
                      const swipe = swipeTracker.update(landmarks, now);
                      if (swipe.triggered) {
                        cycleHologramModeRef.current(1, swipe.direction || 'right');
                      }
                    }
                  }

                  if (now - lastHudSyncAt >= 55) {
                    lastHudSyncAt = now;
                    setHandCursorHud({
                      visible: wHand.hasHand,
                      x: wHand.cursorX,
                      y: wHand.cursorY,
                      grabbing: wHand.isGrabbing,
                      open: wHand.handOpenness >= 0.72,
                    });
                  }
                } else {
                  weaponHandTracker.reset();
                  swipeTracker.reset();
                  if (weaponHandRef.current.grabbedMode) {
                    weaponHandRef.current.grabbedMode = null;
                    setGrabbedItemMode(null);
                    onGrabbedWeaponChangeRef.current?.(null);
                  }
                  if (weaponHandRef.current.hasHand) {
                    weaponHandRef.current.hasHand = false;
                    setHandCursorHud((prev) => (prev.visible ? { ...prev, visible: false } : prev));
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
        // HandLandmarker unavailable; mouse/touch fallback remains active
      });

    return () => {
      cancelled = true;
      zoomTracker.reset();
      singleHandDiveTracker.reset();
      swipeTracker.reset();
      weaponHandTracker.reset();
      if (rafTimer !== null) {
        window.clearTimeout(rafTimer);
      }
    };
  }, [isCameraEnabled, cameraReady, spreadGestureOptions, syncDiveLevel, triggerWeaponsSwipeDismiss]);

  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    dragStateRef.current = {
      isDragging: true,
      startX: e.clientX,
      startY: e.clientY,
      startAt: performance.now(),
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

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (dragStateRef.current.isDragging && weaponsUnlockedRef.current) {
        const dx = e.clientX - dragStateRef.current.startX;
        const dy = e.clientY - dragStateRef.current.startY;
        const dt = performance.now() - dragStateRef.current.startAt;
        // Fast horizontal mouse/touch flick across viewport dismisses weapons ("wegwischen")
        if (dt < 340 && Math.abs(dx) > 165 && Math.abs(dx) > Math.abs(dy) * 1.6) {
          dragStateRef.current.isDragging = false;
          triggerWeaponsSwipeDismiss(dx > 0 ? 'right' : 'left');
          return;
        }
      }
      dragStateRef.current.isDragging = false;
    },
    [triggerWeaponsSwipeDismiss]
  );

  const handlePointerLeave = useCallback(() => {
    dragStateRef.current.isDragging = false;
    animStateRef.current.targetRotY = animStateRef.current.dragOffsetY;
    animStateRef.current.targetRotX = 0.14 + animStateRef.current.dragOffsetX;
  }, []);

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (hologramModeRef.current !== 'sphere') return;
      const rect = e.currentTarget.getBoundingClientRect();
      const normX = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
      const normY = rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0.5;
      const delta = -e.deltaY * 0.00085;
      syncDiveLevel(animStateRef.current.targetDive + delta, normX, normY);
    },
    [syncDiveLevel]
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
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    setWebglUnavailable(false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    const pixelRatio = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(pixelRatio);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.pointerEvents = 'none';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x020817);
    scene.fog = new THREE.FogExp2(0x020817, 0.032);
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmremGenerator.dispose();

    const ambientLight = new THREE.AmbientLight(0xcbe2ff, 0.42);
    const hemiLight = new THREE.HemisphereLight(0xd8ecff, 0x0f172a, 1.05);
    const keyLight = new THREE.DirectionalLight(0xfff4e2, 2.95);
    keyLight.position.set(3.2, 4.4, 3.8);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 16;
    keyLight.shadow.camera.left = -3.8;
    keyLight.shadow.camera.right = 3.8;
    keyLight.shadow.camera.top = 3.6;
    keyLight.shadow.camera.bottom = -2.6;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.025;
    const fillLight = new THREE.DirectionalLight(0x8cc2ff, 0.95);
    fillLight.position.set(-3.4, 1.6, 2.4);
    const rimLight = new THREE.DirectionalLight(0x67e8f9, 2.1);
    rimLight.position.set(-1.8, 2.8, -3.6);
    scene.add(ambientLight, hemiLight, keyLight, fillLight, rimLight);

    const maxAniso = isSoftwareGl ? 1 : renderer.capabilities.getMaxAnisotropy();
    const pbrTextures = createMark85PbrTextures(maxAniso);
    const showroom = buildShowroomEnvironment(pbrTextures, isSoftwareGl, pixelRatio);
    scene.add(showroom.group);

    const camera = new THREE.PerspectiveCamera(
      44,
      Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight),
      0.025,
      64
    );
    camera.position.set(0, 0.05, 3.65);

    const postFx = !isSoftwareGl
      ? createShowroomPostProcessing(
          renderer,
          scene,
          camera,
          Math.max(1, mount.clientWidth),
          Math.max(1, mount.clientHeight)
        )
      : null;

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

    const outerShell = createShellPoints(0, SPHERE_OUTER_COUNT, 0x3b82f6, 0.070, 0.94);
    const innerShell = createShellPoints(SPHERE_OUTER_COUNT, SPHERE_INNER_COUNT, 0x38bdf8, 0.060, 0.84);
    const coreShell = createShellPoints(
      SPHERE_OUTER_COUNT + SPHERE_INNER_COUNT,
      HOLOGRAM_POINT_COUNT - SPHERE_OUTER_COUNT - SPHERE_INNER_COUNT,
      0xe0f2fe,
      0.056,
      0.98
    );
    sphereGroup.add(outerShell.pts, innerShell.pts, coreShell.pts);

    // Volumetric procedural plasma core glow sprite inside the sphere
    const coreGlowCanvas = document.createElement('canvas');
    coreGlowCanvas.width = 256;
    coreGlowCanvas.height = 256;
    const cgCtx = coreGlowCanvas.getContext('2d');
    if (cgCtx) {
      const grad = cgCtx.createRadialGradient(128, 128, 2, 128, 128, 128);
      grad.addColorStop(0, 'rgba(240, 249, 255, 0.90)');
      grad.addColorStop(0.16, 'rgba(125, 211, 252, 0.56)');
      grad.addColorStop(0.38, 'rgba(14, 165, 233, 0.24)');
      grad.addColorStop(0.70, 'rgba(30, 64, 175, 0.06)');
      grad.addColorStop(1, 'rgba(2, 6, 23, 0.0)');
      cgCtx.fillStyle = grad;
      cgCtx.fillRect(0, 0, 256, 256);
    }
    const sphereCoreGlowTex = new THREE.CanvasTexture(coreGlowCanvas);
    sphereCoreGlowTex.colorSpace = THREE.SRGBColorSpace;
    const sphereCoreGlowMat = new THREE.SpriteMaterial({
      map: sphereCoreGlowTex,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sphereCoreGlow = new THREE.Sprite(sphereCoreGlowMat);
    sphereCoreGlow.scale.set(1.65, 1.65, 1);
    sphereGroup.add(sphereCoreGlow);

    // Procedural holographic radial tick-dial orbiting around the core
    const sphereDialCanvas = document.createElement('canvas');
    sphereDialCanvas.width = 512;
    sphereDialCanvas.height = 512;
    const sdCtx = sphereDialCanvas.getContext('2d');
    if (sdCtx) {
      const c = 256;
      sdCtx.clearRect(0, 0, 512, 512);
      sdCtx.strokeStyle = 'rgba(56, 189, 248, 0.34)';
      sdCtx.lineWidth = 1.6;
      sdCtx.beginPath();
      sdCtx.arc(c, c, 232, 0, Math.PI * 2);
      sdCtx.stroke();
      for (let i = 0; i < 60; i++) {
        const a = (i / 60) * Math.PI * 2;
        const maj = i % 5 === 0;
        const r0 = maj ? 210 : 220;
        sdCtx.strokeStyle = maj ? 'rgba(224, 242, 254, 0.78)' : 'rgba(56, 189, 248, 0.42)';
        sdCtx.lineWidth = maj ? 2.2 : 1.1;
        sdCtx.beginPath();
        sdCtx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
        sdCtx.lineTo(c + Math.cos(a) * 230, c + Math.sin(a) * 230);
        sdCtx.stroke();
      }
      for (let k = 0; k < 4; k++) {
        const s = k * (Math.PI / 2) + 0.14;
        sdCtx.strokeStyle = 'rgba(125, 211, 252, 0.72)';
        sdCtx.lineWidth = 3.2;
        sdCtx.beginPath();
        sdCtx.arc(c, c, 244, s, s + 0.72);
        sdCtx.stroke();
      }
    }
    const sphereDialTex = new THREE.CanvasTexture(sphereDialCanvas);
    sphereDialTex.colorSpace = THREE.SRGBColorSpace;
    sphereDialTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const sphereDialMat = new THREE.MeshBasicMaterial({
      map: sphereDialTex,
      transparent: true,
      opacity: 0.56,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sphereDialPlane = new THREE.Mesh(new THREE.PlaneGeometry(2.96, 2.96), sphereDialMat);
    sphereDialPlane.rotation.x = Math.PI * 0.42;
    sphereGroup.add(sphereDialPlane);

    const sphereRingMat1 = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sphereRingMat2 = new THREE.MeshBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sphereOrbital1 = new THREE.Mesh(new THREE.RingGeometry(1.14, 1.158, 84), sphereRingMat1);
    sphereOrbital1.rotation.x = Math.PI * 0.42;
    const sphereOrbital2 = new THREE.Mesh(new THREE.RingGeometry(1.26, 1.274, 84), sphereRingMat1);
    sphereOrbital2.rotation.x = -Math.PI * 0.38;
    sphereOrbital2.rotation.y = 0.32;
    const sphereOrbital3 = new THREE.Mesh(new THREE.RingGeometry(1.38, 1.392, 84), sphereRingMat2);
    sphereOrbital3.rotation.x = Math.PI * 0.16;
    sphereOrbital3.rotation.y = -0.52;
    sphereGroup.add(sphereOrbital1, sphereOrbital2, sphereOrbital3);

    // Ambient drifting holographic data-dust particles around sphere for depth
    const ambientDustCount = 120;
    const ambientDustPos = new Float32Array(ambientDustCount * 3);
    for (let i = 0; i < ambientDustCount; i++) {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / ambientDustCount);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const rad = 1.48 + ((i * 29) % 100) * 0.011;
      ambientDustPos[i * 3] = Math.sin(phi) * Math.cos(theta) * rad;
      ambientDustPos[i * 3 + 1] = Math.cos(phi) * rad;
      ambientDustPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * rad;
    }
    const ambientDustGeo = new THREE.BufferGeometry();
    ambientDustGeo.setAttribute('position', new THREE.BufferAttribute(ambientDustPos, 3));
    const ambientDust = new THREE.Points(
      ambientDustGeo,
      new THREE.PointsMaterial({
        size: 0.036,
        map: dotTexture,
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    sphereGroup.add(ambientDust);

    // 2. Stark Translucent Holographic Mark 45/85 Models + Multi-Unit Workbench
    const palette = createMark85Palette(pbrTextures);
    const mark85Finishes = createMark85FinishMaterials(pbrTextures);
    const animHandles: Mark85AnimatedHandles = {
      reactorRings: [],
      thrusterPlumes: [],
      holoReticles: [],
      wingBlades: [],
      explodeParts: [],
    };

    const markStageGroup = new THREE.Group();
    scene.add(markStageGroup);

    const workbenchGrid = buildStarkWorkbenchFloorGrid();
    workbenchGrid.position.set(0, -1.242, 0);
    markStageGroup.add(workbenchGrid);

    const ironmanGroup = buildMark85SuitGroup(palette, animHandles);
    const handGroup = buildMark85HandGroup(palette, animHandles);
    const bootsGroup = buildMark85BootsGroup(palette, animHandles);
    const reactorGroup = buildMark85ArcReactorGroup(palette, animHandles);

    const enableShadowTree = (obj: THREE.Object3D) => {
      if (isSoftwareGl) return;
      obj.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });
    };
    enableShadowTree(ironmanGroup);
    enableShadowTree(handGroup);
    enableShadowTree(bootsGroup);
    enableShadowTree(reactorGroup);

    const suitPedestal = buildStarkHoloPedestalGroup(0.86, 2.28, 'suit');
    const bootsPedestal = buildStarkHoloPedestalGroup(0.70, 1.85, 'boots');
    const reactorPedestal = buildStarkHoloPedestalGroup(0.70, 1.56, 'reactor');
    const handPedestal = buildStarkHoloPedestalGroup(0.64, 1.48, 'hand');

    const suitSlot = new THREE.Group();
    const bootsSlot = new THREE.Group();
    const reactorSlot = new THREE.Group();
    const handSlot = new THREE.Group();

    const tagPickMode = (obj: THREE.Object3D, mode: HologramMode) => {
      obj.userData.pickMode = mode;
      obj.traverse((child) => {
        child.userData.pickMode = mode;
      });
    };
    tagPickMode(ironmanGroup, 'ironman');
    tagPickMode(bootsGroup, 'boots');
    tagPickMode(reactorGroup, 'reactor');
    tagPickMode(handGroup, 'hand');

    suitPedestal.group.position.set(0, -1.25, 0);
    bootsPedestal.group.position.set(0, -1.25, 0);
    reactorPedestal.group.position.set(0, -1.25, 0);
    handPedestal.group.position.set(0, -1.25, 0);

    suitSlot.add(ironmanGroup, suitPedestal.group);
    bootsSlot.add(bootsGroup, bootsPedestal.group);
    reactorSlot.add(reactorGroup, reactorPedestal.group);
    handSlot.add(handGroup, handPedestal.group);
    markStageGroup.add(suitSlot, bootsSlot, reactorSlot, handSlot);

    const slotsAndPedestals = [
      { slot: suitSlot, hero: ironmanGroup, pedestal: suitPedestal, baseScale: 1.04 },
      { slot: handSlot, hero: handGroup, pedestal: handPedestal, baseScale: 1.10 },
      { slot: bootsSlot, hero: bootsGroup, pedestal: bootsPedestal, baseScale: 1.08 },
      { slot: reactorSlot, hero: reactorGroup, pedestal: reactorPedestal, baseScale: 1.08 },
    ];

    const ironManEntries: Array<{
      mode: IronManSingleMode;
      slot: THREE.Group;
      hero: THREE.Group;
      pedestal: ReturnType<typeof buildStarkHoloPedestalGroup>;
      arsenalPos: [number, number, number];
      arsenalScale: number;
      singleScale: number;
      baseHeroY: number;
      rotSpeed: number;
      floatMult: number;
      phaseOffset: number;
    }> = [
      {
        mode: 'ironman',
        slot: suitSlot,
        hero: ironmanGroup,
        pedestal: suitPedestal,
        arsenalPos: [-1.04, 0.02, -0.18],
        arsenalScale: 0.84,
        singleScale: 1.04,
        baseHeroY: 0,
        rotSpeed: 0.24,
        floatMult: 1.0,
        phaseOffset: 0,
      },
      {
        mode: 'boots',
        slot: bootsSlot,
        hero: bootsGroup,
        pedestal: bootsPedestal,
        arsenalPos: [0.06, 0.08, -0.82],
        arsenalScale: 0.68,
        singleScale: 1.08,
        baseHeroY: -0.38,
        rotSpeed: 0.30,
        floatMult: -0.8,
        phaseOffset: 0,
      },
      {
        mode: 'reactor',
        slot: reactorSlot,
        hero: reactorGroup,
        pedestal: reactorPedestal,
        arsenalPos: [1.08, -0.02, -0.26],
        arsenalScale: 0.66,
        singleScale: 1.08,
        baseHeroY: 0,
        rotSpeed: 0.34,
        floatMult: 0.7,
        phaseOffset: 0,
      },
      {
        mode: 'hand',
        slot: handSlot,
        hero: handGroup,
        pedestal: handPedestal,
        arsenalPos: [0.76, -0.16, 0.92],
        arsenalScale: 0.72,
        singleScale: 1.10,
        baseHeroY: 0,
        rotSpeed: 0.22,
        floatMult: 0.9,
        phaseOffset: 1.2,
      },
    ];

    // 3. Stark Tactical Hand Weapons Workbench (Pistol, Sniper, Bomb, Assault Rifle, Grenade)
    const weaponsStageGroup = new THREE.Group();
    scene.add(weaponsStageGroup);

    const weaponsFloorGrid = buildStarkWorkbenchFloorGrid();
    weaponsFloorGrid.position.set(0, -1.242, 0);
    weaponsStageGroup.add(weaponsFloorGrid);

    const pistolGroup = buildWeaponPistolGroup(palette, animHandles);
    const sniperGroup = buildWeaponSniperGroup(palette, animHandles);
    const bombGroup = buildWeaponBombGroup(palette, animHandles);
    const rifleGroup = buildWeaponRifleGroup(palette, animHandles);
    const grenadeGroup = buildWeaponGrenadeGroup(palette, animHandles);

    enableShadowTree(pistolGroup);
    enableShadowTree(sniperGroup);
    enableShadowTree(bombGroup);
    enableShadowTree(rifleGroup);
    enableShadowTree(grenadeGroup);

    const applyFinishToAll = (mode: Mark85ArmorFinishMode) => {
      applyMark85FinishMode(ironmanGroup, mode, mark85Finishes, 'armor');
      applyMark85FinishMode(handGroup, mode, mark85Finishes, 'armor');
      applyMark85FinishMode(bootsGroup, mode, mark85Finishes, 'armor');
      applyMark85FinishMode(reactorGroup, mode, mark85Finishes, 'armor');
      applyMark85FinishMode(pistolGroup, mode, mark85Finishes, 'weapon');
      applyMark85FinishMode(sniperGroup, mode, mark85Finishes, 'weapon');
      applyMark85FinishMode(bombGroup, mode, mark85Finishes, 'weapon');
      applyMark85FinishMode(rifleGroup, mode, mark85Finishes, 'weapon');
      applyMark85FinishMode(grenadeGroup, mode, mark85Finishes, 'weapon');
    };
    applyFinishToAll(mark85FinishModeRef.current);
    applyMark85FinishRef.current = applyFinishToAll;

    const pistolPedestal = buildStarkHoloPedestalGroup(0.60, 1.38, 'hand');
    const sniperPedestal = buildStarkHoloPedestalGroup(0.76, 1.52, 'suit');
    const bombPedestal = buildStarkHoloPedestalGroup(0.68, 1.48, 'reactor');
    const riflePedestal = buildStarkHoloPedestalGroup(0.74, 1.50, 'suit');
    const grenadePedestal = buildStarkHoloPedestalGroup(0.56, 1.35, 'boots');

    const pistolSlot = new THREE.Group();
    const sniperSlot = new THREE.Group();
    const bombSlot = new THREE.Group();
    const rifleSlot = new THREE.Group();
    const grenadeSlot = new THREE.Group();

    tagPickMode(pistolGroup, 'weapon_pistol');
    tagPickMode(sniperGroup, 'weapon_sniper');
    tagPickMode(bombGroup, 'weapon_bomb');
    tagPickMode(rifleGroup, 'weapon_rifle');
    tagPickMode(grenadeGroup, 'weapon_grenade');

    pistolPedestal.group.position.set(0, -1.25, 0);
    sniperPedestal.group.position.set(0, -1.25, 0);
    bombPedestal.group.position.set(0, -1.25, 0);
    riflePedestal.group.position.set(0, -1.25, 0);
    grenadePedestal.group.position.set(0, -1.25, 0);

    pistolSlot.add(pistolGroup, pistolPedestal.group);
    sniperSlot.add(sniperGroup, sniperPedestal.group);
    bombSlot.add(bombGroup, bombPedestal.group);
    rifleSlot.add(rifleGroup, riflePedestal.group);
    grenadeSlot.add(grenadeGroup, grenadePedestal.group);
    weaponsStageGroup.add(pistolSlot, sniperSlot, bombSlot, rifleSlot, grenadeSlot);

    const weaponEntries: Array<{
      mode: WeaponSingleMode;
      slot: THREE.Group;
      hero: THREE.Group;
      pedestal: ReturnType<typeof buildStarkHoloPedestalGroup>;
      rackPos: [number, number, number];
      openedPos: [number, number, number];
      rackScale: number;
      singleScale: number;
      baseHeroY: number;
      badgeY: number;
    }> = [
      {
        mode: 'weapon_pistol',
        slot: pistolSlot,
        hero: pistolGroup,
        pedestal: pistolPedestal,
        rackPos: [-0.82, -0.14, 0.56],
        openedPos: [-1.06, -0.02, 0.92],
        rackScale: 0.72,
        singleScale: 1.24,
        baseHeroY: 0.04,
        badgeY: 0.85,
      },
      {
        mode: 'weapon_sniper',
        slot: sniperSlot,
        hero: sniperGroup,
        pedestal: sniperPedestal,
        rackPos: [-1.42, 0.14, -0.36],
        openedPos: [-1.66, 0.28, 0.04],
        rackScale: 0.66,
        singleScale: 1.08,
        baseHeroY: 0.06,
        badgeY: 0.96,
      },
      {
        mode: 'weapon_bomb',
        slot: bombSlot,
        hero: bombGroup,
        pedestal: bombPedestal,
        rackPos: [0.0, 0.06, -0.58],
        openedPos: [0.0, 0.18, 0.10],
        rackScale: 0.74,
        singleScale: 1.20,
        baseHeroY: 0.02,
        badgeY: 0.92,
      },
      {
        mode: 'weapon_grenade',
        slot: grenadeSlot,
        hero: grenadeGroup,
        pedestal: grenadePedestal,
        rackPos: [0.82, -0.14, 0.56],
        openedPos: [1.06, -0.02, 0.92],
        rackScale: 0.74,
        singleScale: 1.26,
        baseHeroY: 0.02,
        badgeY: 0.82,
      },
      {
        mode: 'weapon_rifle',
        slot: rifleSlot,
        hero: rifleGroup,
        pedestal: riflePedestal,
        rackPos: [1.42, 0.12, -0.36],
        openedPos: [1.66, 0.26, 0.04],
        rackScale: 0.68,
        singleScale: 1.12,
        baseHeroY: 0.05,
        badgeY: 0.94,
      },
    ];

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const pickTargets = [ironmanGroup, handGroup, bootsGroup, reactorGroup];
    const weaponPickTargets = [pistolGroup, sniperGroup, bombGroup, rifleGroup, grenadeGroup];
    const _projVec = new THREE.Vector3();

    raycastWorkbenchRef.current = (clientX: number, clientY: number): HologramMode | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -(((clientY - rect.top) / rect.height) * 2 - 1);
      raycaster.setFromCamera(pointerNdc, camera);

      if (weaponsUnlockedRef.current && hologramModeRef.current === 'weapons') {
        const hits = raycaster.intersectObjects(weaponPickTargets, true);
        for (const hit of hits) {
          const picked = hit.object?.userData?.pickMode as HologramMode | undefined;
          if (
            picked &&
            WEAPON_SINGLE_MODES.includes(picked as WeaponSingleMode) &&
            !hiddenHologramItemsRef.current.has(picked)
          ) {
            return picked;
          }
        }
        return null;
      }

      if (ironManUnlockedRef.current && hologramModeRef.current === 'arsenal') {
        const hits = raycaster.intersectObjects(pickTargets, true);
        for (const hit of hits) {
          const picked = hit.object?.userData?.pickMode as HologramMode | undefined;
          if (picked && picked !== 'sphere' && picked !== 'arsenal' && !hiddenHologramItemsRef.current.has(picked)) {
            return picked;
          }
        }
      }
      return null;
    };

    pickWeaponNearClientRef.current = (clientX: number, clientY: number): WeaponSingleMode | null => {
      if (!weaponsUnlockedRef.current) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;

      // 1. Direct raycast first
      const direct = raycastWorkbenchRef.current?.(clientX, clientY);
      if (direct && WEAPON_SINGLE_MODES.includes(direct as WeaponSingleMode)) {
        return direct as WeaponSingleMode;
      }

      // 2. Magnetic nearest-weapon pick in normalized screen space
      const normX = (clientX - rect.left) / rect.width;
      const normY = (clientY - rect.top) / rect.height;
      let bestMode: WeaponSingleMode | null = null;
      let bestDist = 0.26;

      for (const entry of weaponEntries) {
        if (!entry.slot.visible) continue;
        entry.hero.getWorldPosition(_projVec);
        _projVec.project(camera);
        const sx = (_projVec.x + 1) * 0.5;
        const sy = (1 - _projVec.y) * 0.5;
        const d = Math.hypot(sx - normX, sy - normY);
        if (d < bestDist) {
          bestDist = d;
          bestMode = entry.mode;
        }
      }
      return bestMode;
    };

    pickIronManNearClientRef.current = (clientX: number, clientY: number): IronManSingleMode | null => {
      if (!ironManUnlockedRef.current) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;

      // 1. Direct raycast first
      const direct = raycastWorkbenchRef.current?.(clientX, clientY);
      if (direct && IRONMAN_SINGLE_MODES.includes(direct as IronManSingleMode)) {
        return direct as IronManSingleMode;
      }

      // 2. Magnetic nearest-part pick in normalized screen space
      const normX = (clientX - rect.left) / rect.width;
      const normY = (clientY - rect.top) / rect.height;
      let bestMode: IronManSingleMode | null = null;
      let bestDist = 0.28;

      for (const entry of ironManEntries) {
        if (!entry.slot.visible) continue;
        entry.hero.getWorldPosition(_projVec);
        _projVec.project(camera);
        const sx = (_projVec.x + 1) * 0.5;
        const sy = (1 - _projVec.y) * 0.5;
        const d = Math.hypot(sx - normX, sy - normY);
        if (d < bestDist) {
          bestDist = d;
          bestMode = entry.mode;
        }
      }
      return bestMode;
    };

    const updateSize = () => {
      const w = Math.max(1, mount.clientWidth);
      const h = Math.max(1, mount.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      postFx?.setSize(w, h, pixelRatio);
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
    let currentExplode = 0;
    let lastAppliedExplode = -1;
    let camPosZ = 3.65;
    let camPosY = 0.05;
    let lookAtY = 0.0;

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
        const wave1 = Math.sin(elapsed * waveSpeed + by * 4.5 + bx * 3.1);
        const wave2 = Math.cos(elapsed * (waveSpeed * 0.65) - bz * 3.8 + bx * 2.2) * 0.45;
        const mod = 1 + (wave1 + wave2) * amp * 0.76;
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
      const rawCurrentMode = hologramModeRef.current;
      const currentMode: HologramMode =
        weaponsUnlockedRef.current && isWeaponHologramMode(rawCurrentMode)
          ? rawCurrentMode
          : ironManUnlockedRef.current && isIronManHologramMode(rawCurrentMode)
            ? rawCurrentMode
            : weaponsUnlockedRef.current
              ? 'weapons'
              : ironManUnlockedRef.current
                ? 'arsenal'
                : 'sphere';

      state.smoothAudio += (state.audioLevel - state.smoothAudio) * Math.min(1, delta * 14);
      const effRotY = dragStateRef.current.isDragging ? state.dragOffsetY : state.targetRotY;
      const effRotX = dragStateRef.current.isDragging ? 0.14 + state.dragOffsetX : state.targetRotX;
      state.rotX = THREE.MathUtils.damp(state.rotX, effRotX, 6.5, delta);
      state.rotY = THREE.MathUtils.damp(state.rotY, effRotY, 6.5, delta);
      state.dive = THREE.MathUtils.damp(state.dive, state.targetDive, 6.5, delta);

      state.swipeSpinVel *= Math.exp(-delta * 4.0);
      if (Math.abs(state.swipeSpinVel) < 0.005) state.swipeSpinVel = 0;
      state.morphScale = THREE.MathUtils.damp(state.morphScale, 1.0, 9.0, delta);

      const audioBoost = state.smoothAudio / 100;
      const activeWave =
        state.isSpeaking || state.isListening || state.isRecordingFallback || state.isThinking;

      const isSphere = currentMode === 'sphere';
      const isWeaponsMode = isWeaponHologramMode(currentMode);
      const isArsenal = currentMode === 'arsenal';
      sphereGroup.visible = isSphere;
      markStageGroup.visible = !isSphere && !isWeaponsMode;
      weaponsStageGroup.visible = !isSphere && isWeaponsMode;

      const currentMood = lightingMoodRef.current;
      showroom.applyMood(
        currentMood,
        {
          ambient: ambientLight,
          hemi: hemiLight,
          key: keyLight,
          fill: fillLight,
          rim: rimLight,
        },
        scene,
        isSphere,
        delta
      );
      showroom.update(elapsedSec, delta, isSphere);
      postFx?.setMoodGrade(currentMood, bloomEnabledRef.current, isSphere, elapsedSec);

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
        animateShell(coreShell, elapsedSec, wSpeed * 1.45, amp * 0.55);

        // Smooth dynamic color-state transitions (Idle: Sapphire, Listen: Turquoise, Think: Indigo/Gold, Speak: Platinum Ice)
        if (state.isThinking) {
          _targetOuterCol.setHex(0x6366f1);
          _targetInnerCol.setHex(0xa855f7);
          _targetCoreCol.setHex(0xfde68a);
          _targetRingCol.setHex(0x818cf8);
        } else if (state.isSpeaking) {
          _targetOuterCol.setHex(0x0ea5e9);
          _targetInnerCol.setHex(0x67e8f9);
          _targetCoreCol.setHex(0xffffff);
          _targetRingCol.setHex(0xbae6fd);
        } else if (state.isListening || state.isRecordingFallback) {
          _targetOuterCol.setHex(0x14b8a6);
          _targetInnerCol.setHex(0x2dd4bf);
          _targetCoreCol.setHex(0xccfbf1);
          _targetRingCol.setHex(0x5eead4);
        } else {
          _targetOuterCol.setHex(0x3b82f6);
          _targetInnerCol.setHex(0x38bdf8);
          _targetCoreCol.setHex(0xe0f2fe);
          _targetRingCol.setHex(0x38bdf8);
        }
        const cLerp = Math.min(1, delta * 4.5);
        (outerShell.pts.material as THREE.PointsMaterial).color.lerp(_targetOuterCol, cLerp);
        (innerShell.pts.material as THREE.PointsMaterial).color.lerp(_targetInnerCol, cLerp);
        (coreShell.pts.material as THREE.PointsMaterial).color.lerp(_targetCoreCol, cLerp);
        sphereRingMat1.color.lerp(_targetRingCol, cLerp);
        sphereRingMat2.color.lerp(_targetCoreCol, cLerp);

        sphereRingMat1.opacity = (activeWave ? 0.48 + audioBoost * 0.34 : 0.26) * (1 - state.dive);
        sphereRingMat2.opacity = (activeWave ? 0.36 + audioBoost * 0.26 : 0.18) * (1 - state.dive);
        sphereDialMat.opacity = (activeWave ? 0.68 + audioBoost * 0.25 : 0.42) * (1 - state.dive);
        const glowPulse = (1.58 + Math.sin(elapsedSec * 2.4) * 0.10 + audioBoost * 0.55) * (1 - state.dive * 0.4);
        sphereCoreGlow.scale.set(glowPulse, glowPulse, 1);
        sphereCoreGlowMat.opacity = (activeWave ? 0.85 : 0.62) * (1 - state.dive * 0.55);
        sphereOrbital1.rotation.z += delta * 0.32 * motionScale;
        sphereOrbital2.rotation.z -= delta * 0.45 * motionScale;
        sphereOrbital3.rotation.z += delta * 0.22 * motionScale;
        sphereDialPlane.rotation.z -= delta * 0.16 * motionScale;
        ambientDust.rotation.y -= delta * 0.06 * motionScale;
        ambientDust.rotation.x += delta * 0.025 * motionScale;

        camPosZ = THREE.MathUtils.damp(camPosZ, THREE.MathUtils.lerp(3.65, 0.24, state.dive), 7.5, delta);
        camPosY = THREE.MathUtils.damp(camPosY, THREE.MathUtils.lerp(0.05, 0.0, state.dive), 7.5, delta);
        lookAtY = THREE.MathUtils.damp(lookAtY, 0, 7.5, delta);
        camera.position.set(0, camPosY, camPosZ);
        _camTarget.set(0, lookAtY, 0);
        camera.lookAt(_camTarget);
      } else if (isWeaponsMode) {
        const isWeaponsOverview = currentMode === 'weapons';
        const aspectZoom = camera.aspect < 0.78 ? 0.78 / Math.max(0.55, camera.aspect) : 1;
        const singleBaseZ = 3.55 * aspectZoom;
        const targetCamZ = isWeaponsOverview ? 4.95 * aspectZoom : singleBaseZ;
        const targetCamY = isWeaponsOverview ? 0.42 : 0.12;
        const targetLookY = isWeaponsOverview ? -0.10 : 0.0;
        camPosZ = THREE.MathUtils.damp(camPosZ, targetCamZ, 7.2, delta);
        camPosY = THREE.MathUtils.damp(camPosY, targetCamY, 7.2, delta);
        lookAtY = THREE.MathUtils.damp(lookAtY, targetLookY, 7.2, delta);
        camera.position.set(0, camPosY, camPosZ);
        _camTarget.set(0, lookAtY, 0);
        camera.lookAt(_camTarget);

        weaponsFloorGrid.visible = isWeaponsOverview && mark85FinishModeRef.current === 'holo';

        const morphAge = Math.max(0, elapsedSec - state.morphStartedAt);
        const swipePulse = morphAge < 0.7 ? (1 - morphAge / 0.7) * 0.65 : 0;
        const holoPulse = Math.max(swipePulse, activeWave ? 0.25 + audioBoost * 0.55 : 0.10);
        if (state.isThinking) _targetHoloTint.setHex(0xc4b5fd);
        else if (state.isSpeaking) _targetHoloTint.setHex(0xe0f7ff);
        else if (state.isListening || state.isRecordingFallback) _targetHoloTint.setHex(0x99f6e4);
        else _targetHoloTint.setHex(0xffffff);
        for (const shaderMat of palette.shaderMaterials) {
          if (shaderMat.uniforms.uTime) shaderMat.uniforms.uTime.value = elapsedSec;
          if (shaderMat.uniforms.uPulse) shaderMat.uniforms.uPulse.value = holoPulse;
          if (shaderMat.uniforms.uStateTint) {
            (shaderMat.uniforms.uStateTint.value as THREE.Color).lerp(_targetHoloTint, Math.min(1, delta * 4.5));
          }
        }

        // Smooth exploded-view damping (controlled strictly by the Explosion slider — never camera dive)
        const effectiveExplode = explodeTargetRef.current;
        currentExplode = THREE.MathUtils.damp(currentExplode, effectiveExplode, 7.5, delta);
        if (animHandles.explodeParts && Math.abs(currentExplode - lastAppliedExplode) > 0.0005) {
          lastAppliedExplode = currentExplode;
          for (let ei = 0; ei < animHandles.explodeParts.length; ei++) {
            const ep = animHandles.explodeParts[ei];
            ep.obj.position.copy(ep.basePos).addScaledVector(ep.offset, currentExplode);
          }
        }

        // Swipe-away fly-off progress ("meine hand so weg wische sollen sie weggehen")
        const wh = weaponHandRef.current;
        if (wh.dismissActive) {
          wh.dismissProgress = Math.min(1, wh.dismissProgress + delta * 2.5);
        } else {
          wh.dismissProgress = 0;
        }
        const dismissOffsetX = wh.dismissActive ? wh.dismissDir * Math.pow(wh.dismissProgress, 1.4) * 6.5 : 0;
        const dismissScaleMult = wh.dismissActive ? Math.max(0.05, 1 - wh.dismissProgress * 0.85) : 1;

        const hiddenSet = hiddenHologramItemsRef.current;
        if (wh.grabbedMode && hiddenSet.has(wh.grabbedMode)) {
          wh.grabbedMode = null;
          setGrabbedItemMode(null);
          onGrabbedWeaponChangeRef.current?.(null);
        }

        const isOpened = weaponsOpenedRef.current;
        const floatY = Math.sin(elapsedSec * 1.9) * 0.032 * motionScale;
        const fovRad = THREE.MathUtils.degToRad(camera.fov * 0.5);

        for (let wi = 0; wi < weaponEntries.length; wi++) {
          const entry = weaponEntries[wi];
          const isHidden = hiddenSet.has(entry.mode);
          const isGrabbed = !isHidden && wh.grabbedMode === entry.mode;
          const isVisible = !isHidden && (isWeaponsOverview || currentMode === entry.mode);
          entry.slot.visible = isVisible;
          if (!isVisible) continue;

          const targetP = isOpened ? entry.openedPos : entry.rackPos;
          const sameDistanceZ = isWeaponsOverview ? targetP[2] : 0;
          const sameDistanceScale =
            (isWeaponsOverview
              ? isOpened
                ? entry.rackScale * 1.12
                : entry.rackScale
              : entry.singleScale) * dismissScaleMult;

          if (isGrabbed) {
            // Taken in hand: follow mirrored hand reticle across X/Y while locking exact same Z distance and size!
            const depthDist = Math.max(0.6, camPosZ - sameDistanceZ);
            const halfH = Math.tan(fovRad) * depthDist;
            const halfW = halfH * camera.aspect;
            const holdX = THREE.MathUtils.clamp((wh.cursorX - 0.5) * 2 * halfW * 0.88, -halfW * 0.85, halfW * 0.85);
            const holdY = THREE.MathUtils.clamp(-(wh.cursorY - 0.5) * 2 * halfH * 0.88 + camPosY * 0.65, -1.15, 1.45);
            entry.slot.position.set(
              THREE.MathUtils.damp(entry.slot.position.x, holdX + dismissOffsetX, 13, delta),
              THREE.MathUtils.damp(entry.slot.position.y, holdY, 13, delta),
              THREE.MathUtils.damp(entry.slot.position.z, sameDistanceZ, 13, delta)
            );
            entry.slot.scale.setScalar(
              THREE.MathUtils.damp(entry.slot.scale.x, sameDistanceScale, 13, delta)
            );
            entry.hero.rotation.z = THREE.MathUtils.damp(entry.hero.rotation.z, -wh.handTiltZ * 0.55, 10, delta);
            entry.hero.rotation.y += delta * 0.48 * motionScale;
            entry.hero.position.y = entry.baseHeroY + floatY * 0.35;
            entry.pedestal.group.visible = false;
          } else if (isWeaponsOverview) {
            entry.pedestal.group.visible = !wh.dismissActive;
            entry.slot.position.set(
              THREE.MathUtils.damp(entry.slot.position.x, targetP[0] + dismissOffsetX, 8, delta),
              THREE.MathUtils.damp(entry.slot.position.y, targetP[1], 8, delta),
              THREE.MathUtils.damp(entry.slot.position.z, sameDistanceZ, 8, delta)
            );
            entry.slot.scale.setScalar(THREE.MathUtils.damp(entry.slot.scale.x, sameDistanceScale, 8, delta));
            entry.hero.rotation.z = THREE.MathUtils.damp(entry.hero.rotation.z, 0, 8, delta);
            entry.hero.rotation.y += delta * (0.28 + wi * 0.03) * motionScale;
            entry.hero.position.y = entry.baseHeroY + Math.sin(elapsedSec * 2.0 + wi * 0.9) * 0.034 * motionScale;
          } else {
            entry.pedestal.group.visible = !wh.dismissActive;
            entry.slot.position.set(
              THREE.MathUtils.damp(entry.slot.position.x, dismissOffsetX, 8, delta),
              THREE.MathUtils.damp(entry.slot.position.y, 0, 8, delta),
              THREE.MathUtils.damp(entry.slot.position.z, sameDistanceZ, 8, delta)
            );
            entry.slot.scale.setScalar(
              THREE.MathUtils.damp(entry.slot.scale.x, sameDistanceScale, 8, delta)
            );
            entry.hero.rotation.z = THREE.MathUtils.damp(entry.hero.rotation.z, 0, 8, delta);
            entry.hero.rotation.y += (delta * 0.36 + delta * state.swipeSpinVel) * motionScale;
            entry.hero.position.y = entry.baseHeroY + floatY;
          }

          entry.pedestal.group.position.y = (-1.25 - entry.slot.position.y) / Math.max(0.25, entry.slot.scale.y);
          entry.pedestal.outerSegRing.rotation.y += delta * 0.28 * (wi % 2 === 0 ? 1 : -1) * motionScale;
          entry.pedestal.innerTickRing.rotation.y -= delta * 0.44 * (wi % 2 === 0 ? 1 : -1) * motionScale;
          entry.pedestal.schematicBadge.rotation.y += delta * 0.9 * motionScale;
          entry.pedestal.schematicBadge.position.y =
            entry.badgeY + Math.sin(elapsedSec * 2.2 + wi) * 0.04 * motionScale;
          if (morphAge < 0.75) {
            const t = morphAge / 0.75;
            entry.pedestal.pulseRing.visible = true;
            entry.pedestal.pulseRing.scale.setScalar(0.85 + t * 1.35);
            (entry.pedestal.pulseRing.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.52;
          } else {
            entry.pedestal.pulseRing.visible = false;
          }
        }

        for (const ring of animHandles.reactorRings) {
          ring.rotation.z += delta * 1.15 * motionScale;
        }
        for (const ret of animHandles.holoReticles) {
          ret.rotation.y += delta * 1.0 * motionScale;
          ret.rotation.z -= delta * 0.8 * motionScale;
        }

        weaponsStageGroup.rotation.x = state.rotX * (isWeaponsOverview ? 0.25 : 0.42);
        weaponsStageGroup.rotation.y = state.rotY * (isWeaponsOverview ? 0.35 : 0.58);
        weaponsStageGroup.scale.setScalar(state.morphScale);
      } else {
        const aspectZoom = camera.aspect < 0.78 ? 0.78 / Math.max(0.55, camera.aspect) : 1;
        const targetCamZ = isArsenal ? 4.85 * aspectZoom : 3.92 * aspectZoom;
        const targetCamY = isArsenal ? 0.42 : 0.08;
        const targetLookY = isArsenal ? -0.14 : -0.02;
        camPosZ = THREE.MathUtils.damp(camPosZ, targetCamZ, 7.2, delta);
        camPosY = THREE.MathUtils.damp(camPosY, targetCamY, 7.2, delta);
        lookAtY = THREE.MathUtils.damp(lookAtY, targetLookY, 7.2, delta);
        camera.position.set(0, camPosY, camPosZ);
        _camTarget.set(0, lookAtY, 0);
        camera.lookAt(_camTarget);

        workbenchGrid.visible = isArsenal && mark85FinishModeRef.current === 'holo';

        const morphAge = Math.max(0, elapsedSec - state.morphStartedAt);
        const swipePulse = morphAge < 0.7 ? (1 - morphAge / 0.7) * 0.65 : 0;
        const holoPulse = Math.max(swipePulse, activeWave ? 0.25 + audioBoost * 0.55 : 0.08);
        if (state.isThinking) _targetHoloTint.setHex(0xc4b5fd);
        else if (state.isSpeaking) _targetHoloTint.setHex(0xe0f7ff);
        else if (state.isListening || state.isRecordingFallback) _targetHoloTint.setHex(0x99f6e4);
        else _targetHoloTint.setHex(0xffffff);
        for (const shaderMat of palette.shaderMaterials) {
          if (shaderMat.uniforms.uTime) shaderMat.uniforms.uTime.value = elapsedSec;
          if (shaderMat.uniforms.uPulse) shaderMat.uniforms.uPulse.value = holoPulse;
          if (shaderMat.uniforms.uStateTint) {
            (shaderMat.uniforms.uStateTint.value as THREE.Color).lerp(_targetHoloTint, Math.min(1, delta * 4.5));
          }
        }

        // Smooth armor layer explosion damping (controlled strictly by the Explosion slider — never camera dive)
        const effectiveExplode = explodeTargetRef.current;
        currentExplode = THREE.MathUtils.damp(currentExplode, effectiveExplode, 7.5, delta);
        if (animHandles.explodeParts && Math.abs(currentExplode - lastAppliedExplode) > 0.0005) {
          lastAppliedExplode = currentExplode;
          for (let ei = 0; ei < animHandles.explodeParts.length; ei++) {
            const ep = animHandles.explodeParts[ei];
            ep.obj.position.copy(ep.basePos).addScaledVector(ep.offset, currentExplode);
          }
        }

        // Slot visibility & multi-unit Stark Workbench layout vs centered single inspection + distance-locked hand grab
        const hiddenIronSet = hiddenHologramItemsRef.current;
        const wh = weaponHandRef.current;
        if (wh.grabbedMode && hiddenIronSet.has(wh.grabbedMode)) {
          wh.grabbedMode = null;
          setGrabbedItemMode(null);
          onGrabbedWeaponChangeRef.current?.(null);
        }

        const floatY = Math.sin(elapsedSec * 1.8) * 0.036 * motionScale;
        const fovRad = THREE.MathUtils.degToRad(camera.fov * 0.5);

        for (let ii = 0; ii < ironManEntries.length; ii++) {
          const entry = ironManEntries[ii];
          const isHidden = hiddenIronSet.has(entry.mode);
          const isVisible = !isHidden && (isArsenal || currentMode === entry.mode);
          entry.slot.visible = isVisible;
          if (!isVisible) continue;

          const isGrabbed = wh.grabbedMode === entry.mode;
          const sameDistanceZ = isArsenal ? entry.arsenalPos[2] : 0;
          const sameDistanceScale = isArsenal ? entry.arsenalScale : entry.singleScale;

          if (isGrabbed) {
            // Taken in hand: move smoothly with hand cursor while keeping exact same Z distance and scale!
            const depthDist = Math.max(0.6, camPosZ - sameDistanceZ);
            const halfH = Math.tan(fovRad) * depthDist;
            const halfW = halfH * camera.aspect;
            const holdX = THREE.MathUtils.clamp((wh.cursorX - 0.5) * 2 * halfW * 0.88, -halfW * 0.85, halfW * 0.85);
            const holdY = THREE.MathUtils.clamp(-(wh.cursorY - 0.5) * 2 * halfH * 0.88 + camPosY * 0.65, -1.15, 1.45);
            entry.slot.position.set(
              THREE.MathUtils.damp(entry.slot.position.x, holdX, 13, delta),
              THREE.MathUtils.damp(entry.slot.position.y, holdY, 13, delta),
              THREE.MathUtils.damp(entry.slot.position.z, sameDistanceZ, 13, delta)
            );
            entry.slot.scale.setScalar(
              THREE.MathUtils.damp(entry.slot.scale.x, sameDistanceScale, 13, delta)
            );
            if (entry.mode === 'hand') {
              entry.hero.rotation.x = THREE.MathUtils.damp(entry.hero.rotation.x, isArsenal ? 0.34 : 0, 10, delta);
            }
            entry.hero.rotation.z = THREE.MathUtils.damp(entry.hero.rotation.z, -wh.handTiltZ * 0.55, 10, delta);
            entry.hero.rotation.y += delta * 0.42 * motionScale;
            entry.hero.position.y = (entry.mode === 'boots' && !isArsenal ? -0.36 : entry.baseHeroY) + floatY * 0.35;
            entry.pedestal.group.visible = false;
          } else if (isArsenal) {
            entry.pedestal.group.visible = true;
            entry.slot.position.set(
              THREE.MathUtils.damp(entry.slot.position.x, entry.arsenalPos[0], 8, delta),
              THREE.MathUtils.damp(entry.slot.position.y, entry.arsenalPos[1], 8, delta),
              THREE.MathUtils.damp(entry.slot.position.z, sameDistanceZ, 8, delta)
            );
            entry.slot.scale.setScalar(THREE.MathUtils.damp(entry.slot.scale.x, sameDistanceScale, 8, delta));
            if (entry.mode === 'hand') {
              entry.hero.rotation.x = THREE.MathUtils.damp(entry.hero.rotation.x, 0.34, 8, delta);
              entry.hero.rotation.z = THREE.MathUtils.damp(entry.hero.rotation.z, 0.22, 8, delta);
              entry.hero.position.y = Math.sin(elapsedSec * 2.1 + entry.phaseOffset) * 0.032 * motionScale;
            } else {
              entry.hero.rotation.z = THREE.MathUtils.damp(entry.hero.rotation.z, 0, 8, delta);
              entry.hero.position.y = entry.baseHeroY + floatY * entry.floatMult;
            }
            entry.hero.rotation.y += delta * entry.rotSpeed * motionScale;
          } else {
            entry.pedestal.group.visible = true;
            entry.slot.position.set(
              THREE.MathUtils.damp(entry.slot.position.x, 0, 8, delta),
              THREE.MathUtils.damp(entry.slot.position.y, 0, 8, delta),
              THREE.MathUtils.damp(entry.slot.position.z, sameDistanceZ, 8, delta)
            );
            entry.slot.scale.setScalar(THREE.MathUtils.damp(entry.slot.scale.x, sameDistanceScale, 8, delta));
            if (entry.mode === 'hand') {
              entry.hero.rotation.x = THREE.MathUtils.damp(entry.hero.rotation.x, 0, 8, delta);
            }
            entry.hero.rotation.z = THREE.MathUtils.damp(entry.hero.rotation.z, 0, 8, delta);
            entry.hero.rotation.y += (delta * 0.34 + delta * state.swipeSpinVel) * motionScale;
            entry.hero.position.y = (entry.mode === 'boots' ? -0.36 : 0) + floatY;
          }
        }

        markStageGroup.rotation.x = state.rotX * (isArsenal ? 0.32 : 0.45);
        markStageGroup.rotation.y = state.rotY * (isArsenal ? 0.45 : 0.65);
        markStageGroup.scale.setScalar(state.morphScale);

        // Animate internal reactor rings, wing blades, reticles & Stark pedestal emitter rings
        for (const ring of animHandles.reactorRings) {
          ring.rotation.z += delta * (activeWave ? 2.4 : 0.9) * motionScale;
        }
        for (let bi = 0; bi < animHandles.wingBlades.length; bi++) {
          const blade = animHandles.wingBlades[bi];
          const sideSign = bi % 2 === 0 ? -1 : 1;
          blade.rotation.y = sideSign * (-0.26 + Math.sin(elapsedSec * 2.1 + bi) * 0.04 * motionScale);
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

        for (let pi = 0; pi < slotsAndPedestals.length; pi++) {
          const { slot, pedestal } = slotsAndPedestals[pi];
          const itemMode = IRONMAN_SINGLE_MODES[pi];
          if (!slot.visible) continue;
          pedestal.group.visible = wh.grabbedMode !== itemMode;
          pedestal.group.position.y = (-1.25 - slot.position.y) / Math.max(0.25, slot.scale.y);
          pedestal.outerSegRing.rotation.y += delta * 0.26 * (pi % 2 === 0 ? 1 : -1) * motionScale;
          pedestal.innerTickRing.rotation.y -= delta * 0.42 * (pi % 2 === 0 ? 1 : -1) * motionScale;
          pedestal.schematicBadge.rotation.y += delta * 0.85 * motionScale;
          pedestal.schematicBadge.position.y =
            (pi === 0 ? 1.28 : pi === 2 ? 1.02 : 0.86) + Math.sin(elapsedSec * 2.2 + pi) * 0.045 * motionScale;

          if (morphAge < 0.75) {
            const t = morphAge / 0.75;
            pedestal.pulseRing.visible = true;
            pedestal.pulseRing.scale.setScalar(0.85 + t * 1.35);
            (pedestal.pulseRing.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.52;
          } else {
            pedestal.pulseRing.visible = false;
          }
        }
      }

      if (!contextLost) {
        if (postFx) {
          postFx.render();
        } else {
          renderer.render(scene, camera);
        }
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
      raycastWorkbenchRef.current = null;
      pickWeaponNearClientRef.current = null;
      pickIronManNearClientRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      disposeObjectTree(sphereGroup);
      disposeObjectTree(markStageGroup);
      disposeObjectTree(weaponsStageGroup);
      showroom.dispose();
      postFx?.dispose();
      applyMark85FinishRef.current = null;
      mark85Finishes.dispose();
      pbrTextures.dispose();
      envRT.dispose();
      dotTexture.dispose();
      sphereCoreGlowTex.dispose();
      sphereDialTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  const listeningNow = isListening || isRecordingFallback;

  const handleCoreClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (dragStateRef.current.didMove) {
      dragStateRef.current.didMove = false;
      return;
    }
    if (
      ((ironManUnlockedRef.current && hologramModeRef.current === 'arsenal') ||
        (weaponsUnlockedRef.current && hologramModeRef.current === 'weapons')) &&
      raycastWorkbenchRef.current
    ) {
      const picked = raycastWorkbenchRef.current(e.clientX, e.clientY);
      if (picked) {
        applyHologramMode(picked, 'right');
        return;
      }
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

      {/* Top-right quick controls (Kamera erlauben, PC-Brücke, screen share, live voice end, exit interior view) */}
      {(isInsideSphereView ||
        isInsideModelView ||
        isLiveVoiceActive ||
        onToggleScreenShare ||
        onOpenPcBridge ||
        onRequestCameraPermission ||
        onToggleCamera) && (
        <div
          className="fixed top-3 right-3 z-[45] flex items-center flex-wrap justify-end gap-2 pointer-events-auto"
          onPointerDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
        >
          {(onRequestCameraPermission || onToggleCamera) && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setDismissedErrorAlert(false);
                if (isCameraEnabled && onToggleCamera) {
                  onToggleCamera();
                } else if (onRequestCameraPermission) {
                  void onRequestCameraPermission();
                } else {
                  onToggleCamera?.();
                }
              }}
              aria-busy={isCameraRequesting}
              className={`min-h-[38px] px-3 py-2 rounded-xl border text-xs font-medium flex items-center gap-1.5 shadow-[0_10px_28px_rgba(2,6,23,0.8)] transition active:scale-95 cursor-pointer whitespace-nowrap shrink-0 select-none ${
                isCameraEnabled
                  ? 'bg-blue-600/30 border-blue-400/70 text-blue-100 hover:bg-blue-600/40'
                  : cameraPermissionState === 'denied'
                    ? 'bg-amber-950/85 border-amber-400/60 text-amber-100 hover:border-amber-300'
                    : 'bg-[#071127]/95 border-cyan-400/45 hover:border-cyan-300/80 text-slate-100 hover:text-white'
              }`}
              title={
                isCameraEnabled
                  ? 'Kamera ist aktiv (Klicken zum Ausschalten)'
                  : 'Kamerazugriff erlauben (für Live-Sicht & Handgesten)'
              }
            >
              {isCameraRequesting ? (
                <Loader2 className="w-3.5 h-3.5 text-cyan-300 animate-spin" />
              ) : isCameraEnabled ? (
                <Camera className="w-3.5 h-3.5 text-cyan-300" />
              ) : (
                <CameraOff className="w-3.5 h-3.5 text-amber-300" />
              )}
              <span>
                {isCameraRequesting
                  ? 'Kamera prüfen...'
                  : isCameraEnabled
                    ? 'Kamera aktiv'
                    : 'Kamera erlauben'}
              </span>
            </button>
          )}
          {onOpenPcBridge && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenPcBridge();
              }}
              className={`min-h-[38px] px-3 py-2 rounded-xl border text-xs font-medium flex items-center gap-1.5 shadow-[0_10px_28px_rgba(2,6,23,0.8)] transition active:scale-95 cursor-pointer whitespace-nowrap shrink-0 select-none ${
                isPcBridgeConnected
                  ? 'bg-emerald-600/25 border-emerald-400/65 text-emerald-100 hover:bg-emerald-600/35'
                  : 'bg-[#071127]/95 border-sky-400/40 hover:border-sky-300/80 text-slate-100 hover:text-white'
              }`}
              title={
                isPcBridgeConnected
                  ? 'PC-Brücke aktiv — überall schreiben, Maus & Apps steuern'
                  : 'PC-Brücke einrichten (Maus, Apps & überall auf dem PC schreiben)'
              }
            >
              <Laptop className={`w-3.5 h-3.5 ${isPcBridgeConnected ? 'text-emerald-300' : 'text-sky-300'}`} />
              <span>{isPcBridgeConnected ? 'PC-Brücke aktiv' : 'PC-Brücke'}</span>
            </button>
          )}
          {onToggleScreenShare && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleScreenShare();
              }}
              aria-busy={isScreenShareStarting}
              className={`min-h-[38px] px-3.5 py-2 rounded-xl border text-xs font-medium flex items-center gap-1.5 shadow-[0_10px_28px_rgba(2,6,23,0.8)] transition active:scale-95 cursor-pointer whitespace-nowrap shrink-0 select-none ${
                isScreenShared
                  ? 'bg-sky-600/30 border-sky-400/70 text-sky-100 hover:bg-rose-950/85 hover:border-rose-400/70 hover:text-rose-100'
                  : isScreenShareStarting
                    ? 'bg-sky-950/90 border-sky-400/60 text-sky-100'
                    : 'bg-[#071127]/95 border-sky-400/40 hover:border-sky-300/80 text-slate-100 hover:text-white'
              }`}
              title={
                isScreenShared
                  ? 'Bildschirmfreigabe beenden'
                  : 'Bildschirm für J.A.R.V.I.S. freigeben'
              }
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
          )}
          {isLiveVoiceActive && onEndLiveVoice && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEndLiveVoice();
              }}
              className="min-h-[38px] px-3 py-2 rounded-xl bg-[#030712]/90 border border-emerald-500/40 hover:border-rose-400/70 text-xs font-medium text-emerald-200 hover:text-rose-200 flex items-center gap-1.5 shadow-[0_8px_24px_rgba(2,6,23,0.7)] transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              <span>Live-Gespräch beenden</span>
            </button>
          )}
          {(isInsideSphereView || isInsideModelView) && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                applyViewPreset('front');
              }}
              className="min-h-[38px] px-3 py-2 rounded-xl bg-[#030712]/90 border border-blue-500/35 hover:border-blue-400/70 text-xs font-medium text-blue-200 hover:text-white flex items-center gap-1.5 shadow-[0_8px_24px_rgba(2,6,23,0.7)] transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{hologramMode === 'sphere' ? 'Sphäre verlassen' : 'Außenansicht'}</span>
            </button>
          )}
        </div>
      )}

      {/* Actionable Screen Share Error / Iframe Permissions Notice */}
      {screenShareError && (
        <div
          className="fixed top-14 left-1/2 -translate-x-1/2 z-[45] w-full max-w-lg px-4 pointer-events-auto"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="p-3 rounded-xl bg-[#071127]/95 border border-sky-400/45 text-slate-100 text-xs shadow-[0_14px_38px_rgba(2,6,23,0.88)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span className="leading-snug text-slate-200">{screenShareError.message}</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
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
              {onToggleScreenShare && (
                <button
                  type="button"
                  onClick={onToggleScreenShare}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 text-slate-100 font-medium text-xs transition cursor-pointer whitespace-nowrap"
                >
                  Erneut
                </button>
              )}
              {onDismissScreenShareError && (
                <button
                  type="button"
                  onClick={onDismissScreenShareError}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                  title="Hinweis schließen"
                  aria-label="Hinweis schließen"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Show permission alert ONLY when mic or camera access is blocked/errored */}
      {(errorMessage || cameraError || cameraErrorExternal) && !dismissedErrorAlert && (
        <div
          className={`fixed ${screenShareError ? 'top-32' : 'top-14'} left-1/2 -translate-x-1/2 z-[45] w-full max-w-lg px-4 pointer-events-auto`}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="p-2.5 rounded-xl bg-rose-950/90 border border-rose-500/40 text-rose-100 text-xs flex flex-wrap items-center justify-between gap-2 shadow-[0_14px_38px_rgba(2,6,23,0.88)]">
            <div className="flex items-start gap-2 min-w-0 flex-1">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span className="leading-snug">{cameraErrorExternal || cameraError || errorMessage}</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {(cameraError || cameraErrorExternal) && typeof window !== 'undefined' && window.self !== window.top && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold text-xs flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Neuer Tab</span>
                </a>
              )}
              {(cameraError || cameraErrorExternal) && onRequestCameraPermission && (
                <button
                  type="button"
                  onClick={() => {
                    setCameraError(null);
                    void onRequestCameraPermission();
                  }}
                  className="px-2.5 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition cursor-pointer whitespace-nowrap"
                >
                  Kamera erlauben
                </button>
              )}
              {errorMessage && !(cameraError || cameraErrorExternal) && onRequestMicPermission && (
                <button
                  type="button"
                  onClick={onRequestMicPermission}
                  className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs transition cursor-pointer whitespace-nowrap"
                >
                  Freigeben
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setDismissedErrorAlert(true);
                  setCameraError(null);
                  onDismissCameraError?.();
                }}
                className="p-1 rounded-lg text-rose-300 hover:text-white hover:bg-rose-900/60 transition cursor-pointer"
                title="Hinweis schließen"
                aria-label="Hinweis schließen"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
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
          applyViewPreset('front');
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

      {/* Hand Gesture Target Reticle when Hand Weapons or Iron Man Arsenal is active */}
      {(weaponsUnlocked || ironManUnlocked) && handCursorHud.visible && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-30 -translate-x-1/2 -translate-y-1/2 transition-transform duration-75"
          style={{
            left: `${handCursorHud.x * 100}%`,
            top: `${handCursorHud.y * 100}%`,
          }}
        >
          <div
            className={`w-10 h-10 rounded-full border-2 flex items-center justify-center transition-all ${
              handCursorHud.grabbing
                ? 'scale-75 border-cyan-300 bg-cyan-400/25 shadow-[0_0_20px_rgba(56,189,248,0.65)]'
                : handCursorHud.open
                  ? 'scale-110 border-sky-300/90 bg-sky-500/10'
                  : 'border-blue-400/75 bg-blue-500/10'
            }`}
          >
            <div className="w-1.5 h-1.5 rounded-full bg-cyan-200" />
          </div>
          {grabbedItemMode && (
            <div className="mt-1 px-2 py-0.5 rounded bg-[#020817]/90 border border-cyan-400/50 text-[11px] font-medium text-cyan-200 whitespace-nowrap text-center">
              {HOLOGRAM_LABELS[grabbedItemMode]} genommen
            </div>
          )}
        </div>
      )}


      {/* Compact Collapse/Expand Toggle when HUD Dock is minimized */}
      {(ironManUnlocked || weaponsUnlocked) && dockCollapsed && (
        <button
          type="button"
          onClick={() => setDockCollapsed(false)}
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 px-3.5 py-2 rounded-xl bg-[#020817]/95 border border-sky-400/45 text-xs font-medium text-sky-100 hover:border-sky-300 flex items-center gap-1.5 shadow-[0_8px_24px_rgba(2,6,23,0.85)] cursor-pointer"
        >
          <ChevronUp className="w-3.5 h-3.5 text-sky-400" />
          <span>{weaponsUnlocked ? 'Waffen-Dock öffnen' : 'Iron Man Dock öffnen'}</span>
        </button>
      )}

      {ironManUnlocked && !isWeaponHologramMode(hologramMode) && showReferenceImage && (
        <div className="fixed bottom-20 right-4 z-20 w-56 rounded-xl bg-[#020817]/95 border border-sky-400/35 p-2 shadow-[0_14px_38px_rgba(2,6,23,0.9)]">
          <div className="flex items-center justify-between mb-1.5 px-1">
            <span className="text-[11px] font-medium text-slate-200">Mark 85 Referenz</span>
            <button
              type="button"
              onClick={() => setShowReferenceImage(false)}
              aria-label="Referenzbild schließen"
              className="p-0.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <img
            src="/assets/aistudio/817f60b13ec5a1ca0b31d3ed44d579a3_98d4cb9c.webp"
            alt="Iron Man Mark 85 3D-Referenzmodell"
            referrerPolicy="no-referrer"
            className="w-full h-auto rounded-lg object-cover border border-white/10"
          />
        </div>
      )}

      {/* Stark Holographic Workbench HUD Dock — STRICTLY visible ONLY when Iron Man is unlocked */}
      {ironManUnlocked && !isWeaponHologramMode(hologramMode) && !dockCollapsed && (
        <div
          role="tablist"
          aria-label="Stark Hologramm-Werkbank"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-wrap sm:flex-nowrap items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#020817]/95 border border-sky-400/35 shadow-[0_8px_28px_rgba(2,6,23,0.85)] max-w-[calc(100vw-1.25rem)] overflow-x-auto"
        >
          {IRONMAN_WORKBENCH_SEQUENCE.filter((m) => !hiddenHologramItems.includes(m)).map((mode) => {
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
                    ? 'bg-sky-500/25 text-sky-100 border border-sky-400/60'
                    : 'text-slate-400 hover:text-sky-100 border border-transparent'
                }`}
              >
                {HOLOGRAM_LABELS[mode]}
              </button>
            );
          })}

          <div className="h-4 w-px bg-sky-500/25 mx-0.5 shrink-0 hidden sm:block" />

          {/* Quick 3D Camera Views */}
          {(['front', 'side', 'top'] as const).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => applyViewPreset(preset)}
              className={`px-2 py-1 rounded-lg text-[11px] font-medium transition cursor-pointer whitespace-nowrap shrink-0 border ${
                activeViewPreset === preset
                  ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-100'
                  : 'border-transparent text-slate-400 hover:text-sky-100'
              }`}
              title={`Ansicht: ${preset}`}
            >
              {preset === 'front' ? 'Front' : preset === 'side' ? 'Seite' : 'Oben'}
            </button>
          ))}

          <div className="h-4 w-px bg-sky-500/25 mx-0.5 shrink-0 hidden sm:block" />

          <label className="flex items-center gap-1.5 px-1.5 py-1 text-[11px] text-sky-200 whitespace-nowrap shrink-0 cursor-pointer">
            <Layers className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="hidden lg:inline">Explosion</span>
            <input
              type="range"
              min={0}
              max={100}
              value={explodePercent}
              onChange={(e) => setExplodePercent(Number(e.target.value))}
              aria-label="Explosionsansicht"
              className="w-14 sm:w-16 accent-sky-400 cursor-pointer"
            />
            <span className="w-7 text-right font-mono text-[10px] text-sky-300 tabular-nums">
              {explodePercent}%
            </span>
          </label>

          <div className="h-4 w-px bg-sky-500/25 mx-0.5 shrink-0 hidden sm:block" />

          {/* Mark 85 Material Finish Selector (matches user's attached reference image) */}
          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-900 border border-white/10 shrink-0">
            {(
              [
                { id: 'reference', label: 'Mark 85' },
                { id: 'yellow', label: '3D-Druck' },
                { id: 'holo', label: 'Holo' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMark85FinishMode(opt.id)}
                className={`px-2 py-1 rounded-md text-[11px] font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                  mark85FinishMode === opt.id
                    ? opt.id === 'yellow'
                      ? 'bg-amber-400 text-slate-950 font-semibold'
                      : opt.id === 'reference'
                        ? 'bg-red-600 text-white font-semibold'
                        : 'bg-cyan-500/30 text-cyan-100 border border-cyan-400/50'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
                title={`Oberfläche: ${opt.label}`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Sky Lighting Mood Selector */}
          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-900 border border-white/10 shrink-0">
            <Sun className="w-3 h-3 text-amber-300 mx-1 shrink-0" />
            {(Object.keys(SHOWROOM_MOOD_PRESETS) as ShowroomLightingMood[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setLightingMood(m)}
                className={`px-1.5 py-1 rounded-md text-[10px] font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                  lightingMood === m
                    ? 'bg-sky-500/30 text-sky-100 border border-sky-400/50'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
                title={`Lichtstimmung: ${SHOWROOM_MOOD_PRESETS[m].label}`}
              >
                {SHOWROOM_MOOD_PRESETS[m].label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setBloomEnabled((prev) => !prev)}
            className={`px-2 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0 ${
              bloomEnabled
                ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-100'
                : 'border-white/10 text-slate-400 hover:text-slate-100'
            }`}
            title="Bloom & Color Grading ein-/ausschalten"
            aria-label="Bloom ein-/ausschalten"
          >
            <Sparkles className="w-3 h-3" />
            <span className="hidden lg:inline">Bloom</span>
          </button>

          <button
            type="button"
            onClick={() => setShowReferenceImage((prev) => !prev)}
            className={`p-1.5 rounded-lg border transition cursor-pointer shrink-0 ${
              showReferenceImage
                ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-100'
                : 'border-transparent text-slate-400 hover:text-cyan-200 hover:bg-slate-800/80'
            }`}
            title="Referenzbild ein-/ausblenden"
            aria-label="Referenzbild ein-/ausblenden"
          >
            <ImageIcon className="w-3.5 h-3.5" />
          </button>

          {onRemoveHologramItem && (grabbedItemMode || hologramMode !== 'arsenal') && (
            <button
              type="button"
              onClick={() => onRemoveHologramItem(grabbedItemMode || hologramMode)}
              className="px-2 py-1.5 rounded-lg text-xs font-medium text-rose-300 hover:text-white hover:bg-rose-950/80 border border-rose-500/35 flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0"
              title={`${HOLOGRAM_LABELS[grabbedItemMode || hologramMode]} löschen`}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setExplodePercent(0);
              applyViewPreset('front');
            }}
            className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-200 hover:bg-slate-800/80 transition cursor-pointer shrink-0"
            title="Ansicht zurücksetzen"
            aria-label="Ansicht zurücksetzen"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setDockCollapsed(true)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition cursor-pointer shrink-0"
            title="Leiste einklappen (Taste H)"
            aria-label="Leiste einklappen"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>

          {onCloseIronMan && (
            <button
              type="button"
              onClick={onCloseIronMan}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800/90 border border-slate-700/70 flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0"
              title="Iron Man Hologramme wieder ausblenden"
            >
              <X className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Ausblenden</span>
            </button>
          )}
        </div>
      )}

      {/* Tactical Hand Weapons Arsenal HUD Dock — visible ONLY when Weapons Arsenal is unlocked */}
      {weaponsUnlocked && isWeaponHologramMode(hologramMode) && !dockCollapsed && (
        <div
          role="tablist"
          aria-label="Handwaffen-Arsenal"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-wrap sm:flex-nowrap items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#020817]/95 border border-sky-400/35 shadow-[0_8px_28px_rgba(2,6,23,0.85)] max-w-[calc(100vw-1.25rem)] overflow-x-auto"
        >
          {WEAPONS_WORKBENCH_SEQUENCE.filter((m) => !hiddenHologramItems.includes(m)).map((mode) => {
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
                    ? 'bg-sky-500/25 text-sky-100 border border-sky-400/60'
                    : 'text-slate-400 hover:text-sky-100 border border-transparent'
                }`}
              >
                {HOLOGRAM_LABELS[mode]}
              </button>
            );
          })}

          <div className="h-4 w-px bg-sky-500/25 mx-0.5 shrink-0 hidden sm:block" />

          <button
            type="button"
            onClick={() => {
              const next = !weaponsOpened;
              setWeaponsOpened(next);
              weaponsOpenedRef.current = next;
              animStateRef.current.pulseStartedAt = performance.now() * 0.001;
            }}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 border ${
              weaponsOpened
                ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-100'
                : 'border-slate-700/70 text-slate-300 hover:text-white hover:bg-slate-800/80'
            }`}
            title="Waffen ausfahren und greifbar öffnen"
          >
            {weaponsOpened ? 'Geöffnet' : 'Öffnen'}
          </button>

          {/* Quick 3D Camera Views */}
          {(['front', 'side', 'top'] as const).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => applyViewPreset(preset)}
              className={`px-2 py-1 rounded-lg text-[11px] font-medium transition cursor-pointer whitespace-nowrap shrink-0 border ${
                activeViewPreset === preset
                  ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-100'
                  : 'border-transparent text-slate-400 hover:text-sky-100'
              }`}
              title={`Ansicht: ${preset}`}
            >
              {preset === 'front' ? 'Front' : preset === 'side' ? 'Seite' : 'Oben'}
            </button>
          ))}

          <label className="flex items-center gap-1.5 px-1.5 py-1 text-[11px] text-sky-200 whitespace-nowrap shrink-0 cursor-pointer">
            <Layers className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="hidden lg:inline">Explosion</span>
            <input
              type="range"
              min={0}
              max={100}
              value={explodePercent}
              onChange={(e) => setExplodePercent(Number(e.target.value))}
              aria-label="Waffen-Explosionsansicht"
              className="w-14 sm:w-16 accent-sky-400 cursor-pointer"
            />
            <span className="w-7 text-right font-mono text-[10px] text-sky-300 tabular-nums">
              {explodePercent}%
            </span>
          </label>

          <div className="h-4 w-px bg-sky-500/25 mx-0.5 shrink-0 hidden sm:block" />

          {/* Weapon Material Finish Selector (PBR / 3D-Druck / Holo) */}
          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-900 border border-white/10 shrink-0">
            {(
              [
                { id: 'reference', label: 'PBR' },
                { id: 'yellow', label: '3D-Druck' },
                { id: 'holo', label: 'Holo' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMark85FinishMode(opt.id)}
                className={`px-2 py-1 rounded-md text-[11px] font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                  mark85FinishMode === opt.id
                    ? opt.id === 'yellow'
                      ? 'bg-amber-400 text-slate-950 font-semibold'
                      : opt.id === 'reference'
                        ? 'bg-sky-600 text-white font-semibold'
                        : 'bg-cyan-500/30 text-cyan-100 border border-cyan-400/50'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
                title={`Waffen-Oberfläche: ${opt.label}`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Sky Lighting Mood Selector */}
          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-900 border border-white/10 shrink-0">
            <Sun className="w-3 h-3 text-amber-300 mx-1 shrink-0" />
            {(Object.keys(SHOWROOM_MOOD_PRESETS) as ShowroomLightingMood[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setLightingMood(m)}
                className={`px-1.5 py-1 rounded-md text-[10px] font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                  lightingMood === m
                    ? 'bg-sky-500/30 text-sky-100 border border-sky-400/50'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
                title={`Lichtstimmung: ${SHOWROOM_MOOD_PRESETS[m].label}`}
              >
                {SHOWROOM_MOOD_PRESETS[m].label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setBloomEnabled((prev) => !prev)}
            className={`px-2 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0 ${
              bloomEnabled
                ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-100'
                : 'border-white/10 text-slate-400 hover:text-slate-100'
            }`}
            title="Bloom & Color Grading ein-/ausschalten"
            aria-label="Bloom ein-/ausschalten"
          >
            <Sparkles className="w-3 h-3" />
            <span className="hidden lg:inline">Bloom</span>
          </button>

          {onRemoveHologramItem && (grabbedItemMode || hologramMode !== 'weapons') && (
            <button
              type="button"
              onClick={() => onRemoveHologramItem(grabbedItemMode || hologramMode)}
              className="px-2 py-1.5 rounded-lg text-xs font-medium text-rose-300 hover:text-white hover:bg-rose-950/80 border border-rose-500/35 flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0"
              title={`${HOLOGRAM_LABELS[grabbedItemMode || hologramMode]} löschen`}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setExplodePercent(0);
              applyViewPreset('front');
            }}
            className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-200 hover:bg-slate-800/80 transition cursor-pointer shrink-0"
            title="Ansicht zurücksetzen"
            aria-label="Ansicht zurücksetzen"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setDockCollapsed(true)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition cursor-pointer shrink-0"
            title="Leiste einklappen (Taste H)"
            aria-label="Leiste einklappen"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>

          {onDismissWeapons && (
            <button
              type="button"
              onClick={() => triggerWeaponsSwipeDismiss('right')}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800/90 border border-slate-700/70 flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0"
              title="Alle Waffen wegwischen"
            >
              <X className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Wegwischen</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
