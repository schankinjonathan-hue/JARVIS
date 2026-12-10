import { FilesetResolver, HandLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision';

export async function startCameraStream(
  facingMode: 'user' | 'environment' = 'user'
): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('Kamerazugriff wird von diesem Browser oder dieser Umgebung nicht unterstützt.');
  }

  try {
    return await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 640 },
        height: { ideal: 480 },
        facingMode,
      },
      audio: false,
    });
  } catch (err: any) {
    const name = err?.name || '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      throw new Error('Kamerazugriff wurde verweigert. Bitte erlaube die Kamera im Browser.');
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      throw new Error('Keine Kamera gefunden. Bitte schließe eine Webcam an.');
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      throw new Error('Die Kamera wird gerade von einer anderen Anwendung verwendet.');
    }
    throw new Error(err?.message || 'Kamera konnte nicht gestartet werden.');
  }
}

export function stopCameraStream(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // ignore track stop errors
    }
  }
}

let snapshotCanvas: HTMLCanvasElement | null = null;

export function captureVideoFrameJpegBase64(
  video: HTMLVideoElement | null,
  maxWidth = 640
): string | null {
  if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
    return null;
  }
  if (!snapshotCanvas) {
    snapshotCanvas = document.createElement('canvas');
  }
  const scale = Math.min(1, maxWidth / video.videoWidth);
  const w = Math.max(64, Math.round(video.videoWidth * scale));
  const h = Math.max(48, Math.round(video.videoHeight * scale));
  if (snapshotCanvas.width !== w || snapshotCanvas.height !== h) {
    snapshotCanvas.width = w;
    snapshotCanvas.height = h;
  }
  const ctx = snapshotCanvas.getContext('2d');
  if (!ctx) return null;
  try {
    ctx.drawImage(video, 0, 0, w, h);
    const dataUrl = snapshotCanvas.toDataURL('image/jpeg', 0.78);
    const commaIdx = dataUrl.indexOf(',');
    return commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : null;
  } catch {
    return null;
  }
}

let handLandmarkerPromise: Promise<HandLandmarker> | null = null;
let handLandmarkerDelegate: 'GPU' | 'CPU' | null = null;

export async function getHandLandmarker(forceCpu = false): Promise<HandLandmarker> {
  if (forceCpu && handLandmarkerDelegate === 'GPU') {
    handLandmarkerPromise = null;
  }
  if (!handLandmarkerPromise) {
    handLandmarkerPromise = (async () => {
      let vision;
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      try {
        vision = await FilesetResolver.forVisionTasks(`${origin}/mediapipe/wasm`);
      } catch {
        try {
          vision = await FilesetResolver.forVisionTasks(`${origin}/mediapipe-wasm`);
        } catch {
          vision = await FilesetResolver.forVisionTasks(
            'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
          );
        }
      }

      const localModelPath = `${origin}/mediapipe/hand_landmarker.task`;
      const remoteModelPath =
        'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

      const createLandmarker = async (modelAssetPath: string, delegate: 'GPU' | 'CPU') => {
        const lm = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath,
            delegate,
          },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.42,
          minHandPresenceConfidence: 0.42,
          minTrackingConfidence: 0.42,
        });
        handLandmarkerDelegate = delegate;
        return lm;
      };

      if (forceCpu) {
        try {
          return await createLandmarker(localModelPath, 'CPU');
        } catch {
          return await createLandmarker(remoteModelPath, 'CPU');
        }
      }

      try {
        return await createLandmarker(localModelPath, 'GPU');
      } catch {
        try {
          return await createLandmarker(localModelPath, 'CPU');
        } catch {
          try {
            return await createLandmarker(remoteModelPath, 'GPU');
          } catch {
            return await createLandmarker(remoteModelPath, 'CPU');
          }
        }
      }
    })().catch((err) => {
      handLandmarkerPromise = null;
      handLandmarkerDelegate = null;
      throw err;
    });
  }
  return handLandmarkerPromise;
}

function lmDist(a: NormalizedLandmark, b: NormalizedLandmark): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = (a.z || 0) - (b.z || 0);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function dist2D(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}

interface AnalyzedHandPinch {
  isValidThumbIndexPose: boolean;
  pinchDist2D: number;
  handScale: number;
  thumbX: number;
  thumbY: number;
  indexX: number;
  indexY: number;
  centerX: number;
  centerY: number;
}

function analyzeThumbIndexPose(hand: NormalizedLandmark[]): AnalyzedHandPinch {
  if (!hand || hand.length < 21) {
    return {
      isValidThumbIndexPose: false,
      pinchDist2D: 0,
      handScale: 0,
      thumbX: 0,
      thumbY: 0,
      indexX: 0,
      indexY: 0,
      centerX: 0,
      centerY: 0,
    };
  }

  const wrist = hand[0];
  const thumbTip = hand[4];
  const indexMcp = hand[5];
  const indexTip = hand[8];
  const middleMcp = hand[9];

  const handScale = lmDist(wrist, middleMcp);
  if (handScale < 0.03) {
    return {
      isValidThumbIndexPose: false,
      pinchDist2D: 0,
      handScale: 0,
      thumbX: 0,
      thumbY: 0,
      indexX: 0,
      indexY: 0,
      centerX: 0,
      centerY: 0,
    };
  }

  const indexExtension = lmDist(indexTip, wrist) / Math.max(0.01, lmDist(indexMcp, wrist));
  const thumbExtension = lmDist(thumbTip, wrist) / handScale;
  const pinchDist2D = dist2D(thumbTip.x, thumbTip.y, indexTip.x, indexTip.y);
  const pinchRatio = pinchDist2D / handScale;

  // Accept natural thumb+index pinch/spread poses without dropping when ring/pinky are relaxed,
  // while still rejecting closed fists. The strict 4-point mutual expansion check below enforces
  // that ONLY simultaneous separation of all 4 fingertips moves into the sphere.
  const isValidThumbIndexPose =
    indexExtension > 0.85 &&
    thumbExtension > 0.35 &&
    pinchRatio >= 0.015 &&
    pinchRatio <= 2.4;

  return {
    isValidThumbIndexPose,
    pinchDist2D,
    handScale,
    thumbX: thumbTip.x,
    thumbY: thumbTip.y,
    indexX: indexTip.x,
    indexY: indexTip.y,
    centerX: (thumbTip.x + indexTip.x) * 0.5,
    centerY: (thumbTip.y + indexTip.y) * 0.5,
  };
}

export interface TwoHandZoomOptions {
  /** Minimum consecutive frames where both hands' thumb-index distances increase simultaneously */
  minStableSpreadFrames?: number;
  /** Minimum normalized per-frame thumb-to-index distance delta required on BOTH hands */
  minPinchIncreaseDelta?: number;
  /** Minimum normalized per-frame separation delta between left and right hands */
  minHandSpanIncreaseDelta?: number;
  /** Minimum normalized outward delta per fingertip from the 4-tip centroid */
  minRadialDelta?: number;
}

export interface TwoHandZoomSample {
  /** Positive = dive into sphere, negative = pull out of sphere, 0 = no change */
  zoomDelta: number;
  isGestureActive: boolean;
  leftPinchDelta: number;
  rightPinchDelta: number;
  handSpanDelta: number;
  consecutiveSpreadFrames: number;
  consecutiveCloseFrames: number;
  isSpreadStable: boolean;
  isCloseStable: boolean;
}

const EMPTY_ZOOM_SAMPLE: TwoHandZoomSample = {
  zoomDelta: 0,
  isGestureActive: false,
  leftPinchDelta: 0,
  rightPinchDelta: 0,
  handSpanDelta: 0,
  consecutiveSpreadFrames: 0,
  consecutiveCloseFrames: 0,
  isSpreadStable: false,
  isCloseStable: false,
};

/**
 * Strictly detects ONLY the two-hand gesture where ALL 4 fingertips
 * (left thumb, left index, right thumb, right index) move away from each other
 * simultaneously for at least `minStableSpreadFrames` consecutive frames
 * (or all 4 move back toward each other to exit).
 */
export function createTwoHandPinchZoomTracker(options: TwoHandZoomOptions = {}) {
  const minStableSpreadFrames = Math.max(1, Math.round(options.minStableSpreadFrames ?? 3));
  const minPinchIncreaseDelta = options.minPinchIncreaseDelta ?? 0.0020;
  const minHandSpanIncreaseDelta = options.minHandSpanIncreaseDelta ?? 0.0010;
  const minRadialDelta = options.minRadialDelta ?? 0.0002;

  let consecutiveValidFrames = 0;
  let consecutiveSpreadFrames = 0;
  let consecutiveCloseFrames = 0;
  let missedFrames = 0;

  let prevLeftPinch: number | null = null;
  let prevRightPinch: number | null = null;
  let prevRawLeftPinch: number | null = null;
  let prevRawRightPinch: number | null = null;
  let prevHandSpan: number | null = null;
  let prevRawHandSpan: number | null = null;
  let prevRLT: number | null = null;
  let prevRLI: number | null = null;
  let prevRRT: number | null = null;
  let prevRRI: number | null = null;

  const reset = () => {
    consecutiveValidFrames = 0;
    consecutiveSpreadFrames = 0;
    consecutiveCloseFrames = 0;
    missedFrames = 0;
    prevLeftPinch = null;
    prevRightPinch = null;
    prevRawLeftPinch = null;
    prevRawRightPinch = null;
    prevHandSpan = null;
    prevRawHandSpan = null;
    prevRLT = null;
    prevRLI = null;
    prevRRT = null;
    prevRRI = null;
  };

  const handleMiss = (): TwoHandZoomSample => {
    missedFrames += 1;
    consecutiveSpreadFrames = 0;
    consecutiveCloseFrames = 0;
    if (missedFrames > 3) {
      reset();
    }
    return EMPTY_ZOOM_SAMPLE;
  };

  const update = (landmarks: NormalizedLandmark[][] | undefined): TwoHandZoomSample => {
    if (!landmarks || landmarks.length !== 2) {
      return handleMiss();
    }

    const first = analyzeThumbIndexPose(landmarks[0]);
    const second = analyzeThumbIndexPose(landmarks[1]);

    if (!first.isValidThumbIndexPose || !second.isValidThumbIndexPose) {
      return handleMiss();
    }

    // Order consistently by horizontal screen coordinate so left/right hand never swaps mid-motion
    const [leftHand, rightHand] =
      first.centerX <= second.centerX ? [first, second] : [second, first];

    const pairSpan = dist2D(leftHand.centerX, leftHand.centerY, rightHand.centerX, rightHand.centerY);

    // Require distinct separation between the two hands (ignore overlapping single-hand phantom double detections)
    if (pairSpan < 0.045) {
      return handleMiss();
    }

    missedFrames = 0;
    consecutiveValidFrames += 1;

    const avgScale = Math.max(0.05, (leftHand.handScale + rightHand.handScale) * 0.5);
    const normLeftPinch = leftHand.pinchDist2D / avgScale;
    const normRightPinch = rightHand.pinchDist2D / avgScale;
    const normSpan = pairSpan / avgScale;

    // 4-tip centroid and each of the 4 fingertips' normalized radial distance from the center
    const centroidX =
      (leftHand.thumbX + leftHand.indexX + rightHand.thumbX + rightHand.indexX) * 0.25;
    const centroidY =
      (leftHand.thumbY + leftHand.indexY + rightHand.thumbY + rightHand.indexY) * 0.25;

    const rLT = dist2D(leftHand.thumbX, leftHand.thumbY, centroidX, centroidY) / avgScale;
    const rLI = dist2D(leftHand.indexX, leftHand.indexY, centroidX, centroidY) / avgScale;
    const rRT = dist2D(rightHand.thumbX, rightHand.thumbY, centroidX, centroidY) / avgScale;
    const rRI = dist2D(rightHand.indexX, rightHand.indexY, centroidX, centroidY) / avgScale;

    if (
      consecutiveValidFrames < 2 ||
      prevLeftPinch === null ||
      prevRightPinch === null ||
      prevRawLeftPinch === null ||
      prevRawRightPinch === null ||
      prevHandSpan === null ||
      prevRawHandSpan === null ||
      prevRLT === null ||
      prevRLI === null ||
      prevRRT === null ||
      prevRRI === null
    ) {
      prevLeftPinch = normLeftPinch;
      prevRightPinch = normRightPinch;
      prevRawLeftPinch = normLeftPinch;
      prevRawRightPinch = normRightPinch;
      prevHandSpan = normSpan;
      prevRawHandSpan = normSpan;
      prevRLT = rLT;
      prevRLI = rLI;
      prevRRT = rRT;
      prevRRI = rRI;
      return {
        ...EMPTY_ZOOM_SAMPLE,
        isGestureActive: consecutiveValidFrames >= 2,
      };
    }

    // Check raw deltas so stopping the hands never produces a ghost EMA-lagged spread frame
    const rawDLeft = normLeftPinch - prevRawLeftPinch;
    const rawDRight = normRightPinch - prevRawRightPinch;
    const rawDSpan = normSpan - prevRawHandSpan;

    // Light smoothing against landmark micro-jitter
    const smooth = (prev: number, curr: number) => prev * 0.35 + curr * 0.65;
    const sLeft = smooth(prevLeftPinch, normLeftPinch);
    const sRight = smooth(prevRightPinch, normRightPinch);
    const sSpan = smooth(prevHandSpan, normSpan);
    const sRLT = smooth(prevRLT, rLT);
    const sRLI = smooth(prevRLI, rLI);
    const sRRT = smooth(prevRRT, rRT);
    const sRRI = smooth(prevRRI, rRI);

    const dLeft = sLeft - prevLeftPinch;
    const dRight = sRight - prevRightPinch;
    const dSpan = sSpan - prevHandSpan;
    const drLT = sRLT - prevRLT;
    const drLI = sRLI - prevRLI;
    const drRT = sRRT - prevRRT;
    const drRI = sRRI - prevRRI;

    prevLeftPinch = sLeft;
    prevRightPinch = sRight;
    prevRawLeftPinch = normLeftPinch;
    prevRawRightPinch = normRightPinch;
    prevHandSpan = sSpan;
    prevRawHandSpan = normSpan;
    prevRLT = sRLT;
    prevRLI = sRLI;
    prevRRT = sRRT;
    prevRRI = sRRI;

    // STRICT: ONLY when ALL 4 fingertips move away from each other simultaneously:
    // 1. Both hands' thumb-to-index distance is actively increasing simultaneously
    // 2. Both hands separate from each other (dSpan > minHandSpanIncreaseDelta)
    // 3. The 4 fingertips expand outward radially without pinching inward
    const bothThumbsIndexIncreasing =
      dLeft > minPinchIncreaseDelta &&
      dRight > minPinchIncreaseDelta &&
      rawDLeft > minPinchIncreaseDelta * 0.4 &&
      rawDRight > minPinchIncreaseDelta * 0.4;

    const allFourSpreadingOut =
      bothThumbsIndexIncreasing &&
      dSpan > minHandSpanIncreaseDelta &&
      rawDSpan > minHandSpanIncreaseDelta * 0.35 &&
      drLT + drLI > minRadialDelta * 2 &&
      drRT + drRI > minRadialDelta * 2 &&
      drLT > -0.0015 &&
      drLI > -0.0015 &&
      drRT > -0.0015 &&
      drRI > -0.0015;

    const bothThumbsIndexDecreasing =
      dLeft < -minPinchIncreaseDelta &&
      dRight < -minPinchIncreaseDelta &&
      rawDLeft < -minPinchIncreaseDelta * 0.4 &&
      rawDRight < -minPinchIncreaseDelta * 0.4;

    const allFourClosingIn =
      bothThumbsIndexDecreasing &&
      dSpan < -minHandSpanIncreaseDelta &&
      rawDSpan < -minHandSpanIncreaseDelta * 0.35 &&
      drLT + drLI < -minRadialDelta * 2 &&
      drRT + drRI < -minRadialDelta * 2 &&
      drLT < 0.0015 &&
      drLI < 0.0015 &&
      drRT < 0.0015 &&
      drRI < 0.0015;

    if (allFourSpreadingOut) {
      consecutiveSpreadFrames += 1;
      consecutiveCloseFrames = 0;
    } else if (allFourClosingIn) {
      consecutiveCloseFrames += 1;
      consecutiveSpreadFrames = 0;
    } else {
      consecutiveSpreadFrames = 0;
      consecutiveCloseFrames = 0;
    }

    const isSpreadStable = consecutiveSpreadFrames >= minStableSpreadFrames;
    const isCloseStable = consecutiveCloseFrames >= minStableSpreadFrames;

    let zoomDelta = 0;
    if (isSpreadStable) {
      const radialGain = drLT + drLI + drRT + drRI;
      const entryBoost = consecutiveSpreadFrames === minStableSpreadFrames ? 1.6 : 1;
      zoomDelta = ((dLeft + dRight) * 1.45 + dSpan * 0.9 + radialGain * 0.65) * entryBoost;
    } else if (isCloseStable) {
      const radialGain = drLT + drLI + drRT + drRI;
      const exitBoost = consecutiveCloseFrames === minStableSpreadFrames ? 1.6 : 1;
      zoomDelta = ((dLeft + dRight) * 1.45 + dSpan * 0.9 + radialGain * 0.65) * exitBoost;
    }

    const clampedDelta = Math.max(-0.28, Math.min(0.28, zoomDelta));

    return {
      zoomDelta: Math.abs(clampedDelta) < 0.005 ? 0 : clampedDelta,
      isGestureActive: true,
      leftPinchDelta: dLeft,
      rightPinchDelta: dRight,
      handSpanDelta: dSpan,
      consecutiveSpreadFrames,
      consecutiveCloseFrames,
      isSpreadStable,
      isCloseStable,
    };
  };

  return { update, reset };
}

export interface HandSwipeOptions {
  /** Minimum normalized horizontal hand travel inside windowMs (0..1 screen coords) */
  minTravelX?: number;
  /** Maximum time window in ms to evaluate a deliberate swipe */
  windowMs?: number;
  /** Minimum average horizontal velocity (normalized units per second) */
  minSpeedX?: number;
  /** Cooldown in ms after triggering a swipe before another can fire */
  cooldownMs?: number;
  /** Required visual swipe direction from the user's perspective (default: 'right', i.e. left-to-right) */
  direction?: 'right' | 'left' | 'any';
}

export interface HandSwipeSample {
  triggered: boolean;
  /** Visual swipe direction from user's perspective ('left' | 'right' | null) */
  direction: 'left' | 'right' | null;
  velocityX: number;
}

const EMPTY_SWIPE_SAMPLE: HandSwipeSample = {
  triggered: false,
  direction: null,
  velocityX: 0,
};

function isWholeFlatOpenHand(hand: NormalizedLandmark[]): boolean {
  if (!hand || hand.length < 21) return false;

  // 1. Whole hand (wrist + all 5 digits) must stay inside the visible camera frame
  for (let i = 0; i < 21; i++) {
    const lm = hand[i];
    if (!lm || lm.x < -0.03 || lm.x > 1.03 || lm.y < -0.03 || lm.y > 1.03) {
      return false;
    }
  }

  const wrist = hand[0];
  const thumbCmc = hand[1];
  const thumbTip = hand[4];
  const middleMcp = hand[9];

  const handScale = lmDist(wrist, middleMcp);
  if (handScale < 0.03) return false;

  // 2. Open / flat hand posture (supports upright open palm, angled palm, or horizontal flat hand)
  const fingerChains: Array<[number, number, number, number]> = [
    [5, 6, 7, 8],
    [9, 10, 11, 12],
    [13, 14, 15, 16],
    [17, 18, 19, 20],
  ];

  let extendedCount = 0;
  let extensionRatioSum = 0;
  let indexExtended = false;
  let middleExtended = false;

  for (let fIdx = 0; fIdx < fingerChains.length; fIdx++) {
    const [mcpIdx, pipIdx, dipIdx, tipIdx] = fingerChains[fIdx];
    const mcp = hand[mcpIdx];
    const pip = hand[pipIdx];
    const dip = hand[dipIdx];
    const tip = hand[tipIdx];

    const tipWrist = lmDist(wrist, tip);
    const pipWrist = lmDist(wrist, pip);
    const mcpWrist = Math.max(0.01, lmDist(wrist, mcp));
    const segSum = lmDist(mcp, pip) + lmDist(pip, dip) + lmDist(dip, tip);
    const chord = lmDist(mcp, tip);

    const ratio = tipWrist / mcpWrist;
    extensionRatioSum += ratio;

    const isStraightAndOut =
      tipWrist > pipWrist * 0.96 &&
      ratio > 1.08 &&
      chord / Math.max(0.001, segSum) > 0.56;

    if (isStraightAndOut) {
      extendedCount++;
      if (fIdx === 0) indexExtended = true;
      if (fIdx === 1) middleExtended = true;
    }
  }

  if (extendedCount < 3 || !indexExtended || !middleExtended || extensionRatioSum / 4 < 1.14) {
    return false;
  }

  // 3. Reject closed fists / tucked thumb
  if (lmDist(wrist, thumbTip) <= lmDist(wrist, thumbCmc) * 1.04) {
    return false;
  }

  return true;
}

/**
 * Detects deliberate single-hand horizontal swipes in front of the camera.
 * Requires the entire flat open hand to be visible and defaults strictly to left-to-right movement.
 * Applies a two-hand lockout cooldown whenever two hands are seen so transitioning into/out of
 * the two-hand sphere spread gesture never triggers a false swipe.
 */
export function createHandSwipeTracker(options: HandSwipeOptions = {}) {
  const minTravelX = options.minTravelX ?? 0.105;
  const windowMs = options.windowMs ?? 800;
  const minSpeedX = options.minSpeedX ?? 0.14;
  const cooldownMs = options.cooldownMs ?? 600;
  const twoHandCooldownMs = 600;
  const requiredDirection = options.direction ?? 'right';

  const history: Array<{ x: number; y: number; t: number }> = [];
  let lastTriggerAt = -Infinity;
  let twoHandLockoutUntil = -Infinity;
  let missedFrames = 0;

  const reset = () => {
    history.length = 0;
    missedFrames = 0;
  };

  const update = (
    landmarks: NormalizedLandmark[][] | undefined,
    nowMs: number = typeof performance !== 'undefined' ? performance.now() : Date.now()
  ): HandSwipeSample => {
    // Immediately cancel single-hand swipe and lock out briefly whenever two hands are present
    if (landmarks && landmarks.length >= 2) {
      twoHandLockoutUntil = nowMs + twoHandCooldownMs;
      reset();
      return EMPTY_SWIPE_SAMPLE;
    }

    if (nowMs < twoHandLockoutUntil) {
      reset();
      return EMPTY_SWIPE_SAMPLE;
    }

    if (!landmarks || landmarks.length === 0) {
      missedFrames++;
      if (missedFrames >= 4) {
        reset();
      }
      return EMPTY_SWIPE_SAMPLE;
    }

    const hand = landmarks[0];
    if (!isWholeFlatOpenHand(hand)) {
      missedFrames++;
      if (missedFrames >= 4) {
        reset();
      }
      return EMPTY_SWIPE_SAMPLE;
    }

    missedFrames = 0;
    const wrist = hand[0];
    const indexMcp = hand[5];
    const middleMcp = hand[9];
    const pinkyMcp = hand[17];

    const palmX = (wrist.x + indexMcp.x + middleMcp.x + pinkyMcp.x) * 0.25;
    const palmY = (wrist.y + indexMcp.y + middleMcp.y + pinkyMcp.y) * 0.25;

    history.push({ x: palmX, y: palmY, t: nowMs });
    while (history.length > 0 && nowMs - history[0].t > windowMs) {
      history.shift();
    }

    if (nowMs - lastTriggerAt < cooldownMs || history.length < 3) {
      return EMPTY_SWIPE_SAMPLE;
    }

    // Find best starting anchor matching the required direction
    // For unmirrored front-camera left-to-right ('right'), palmX decreases (anchor.x > palmX)
    let bestAnchor = history[0];
    let bestDirExcursion = -Infinity;
    for (let i = 0; i < history.length - 1; i++) {
      const candidate = history[i];
      const excursion =
        requiredDirection === 'right'
          ? candidate.x - palmX
          : requiredDirection === 'left'
            ? palmX - candidate.x
            : Math.abs(palmX - candidate.x);
      if (excursion > bestDirExcursion) {
        bestDirExcursion = excursion;
        bestAnchor = candidate;
      }
    }

    const dtMs = nowMs - bestAnchor.t;
    if (dtMs < 55 || dtMs > windowMs) {
      return EMPTY_SWIPE_SAMPLE;
    }

    const dx = palmX - bestAnchor.x;
    const dy = palmY - bestAnchor.y;
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);
    const speedX = absDx / (dtMs / 1000);

    // In unmirrored front-camera coords, moving hand left-to-right decreases x (dx < 0)
    const visualDirection: 'left' | 'right' = dx < 0 ? 'right' : 'left';
    if (requiredDirection !== 'any' && visualDirection !== requiredDirection) {
      return EMPTY_SWIPE_SAMPLE;
    }

    if (absDx >= minTravelX && absDx > absDy * 1.25 && speedX >= minSpeedX) {
      lastTriggerAt = nowMs;
      history.length = 0;
      missedFrames = 0;
      return {
        triggered: true,
        direction: visualDirection,
        velocityX: visualDirection === 'right' ? speedX : -speedX,
      };
    }

    return EMPTY_SWIPE_SAMPLE;
  };

  return { update, reset };
}



