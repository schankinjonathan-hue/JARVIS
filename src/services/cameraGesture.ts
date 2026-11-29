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

export async function getHandLandmarker(): Promise<HandLandmarker> {
  if (!handLandmarkerPromise) {
    handLandmarkerPromise = (async () => {
      let vision;
      const localWasmPath =
        typeof window !== 'undefined' ? `${window.location.origin}/mediapipe-wasm` : '/mediapipe-wasm';
      try {
        vision = await FilesetResolver.forVisionTasks(localWasmPath);
      } catch {
        vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
        );
      }

      const modelAssetPath =
        'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

      try {
        return await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.62,
          minHandPresenceConfidence: 0.62,
          minTrackingConfidence: 0.62,
        });
      } catch {
        return await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.62,
          minHandPresenceConfidence: 0.62,
          minTrackingConfidence: 0.62,
        });
      }
    })().catch((err) => {
      handLandmarkerPromise = null;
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

interface AnalyzedHandPinch {
  isValidThumbIndexPose: boolean;
  pinchRatio: number;
  centerX: number;
  centerY: number;
}

function analyzeThumbIndexPose(hand: NormalizedLandmark[]): AnalyzedHandPinch {
  if (!hand || hand.length < 21) {
    return { isValidThumbIndexPose: false, pinchRatio: 0, centerX: 0, centerY: 0 };
  }

  const wrist = hand[0];
  const thumbTip = hand[4];
  const indexMcp = hand[5];
  const indexTip = hand[8];
  const middleMcp = hand[9];
  const ringPip = hand[14];
  const ringTip = hand[16];
  const pinkyPip = hand[18];
  const pinkyTip = hand[20];

  const handScale = lmDist(wrist, middleMcp);
  if (handScale < 0.035) {
    return { isValidThumbIndexPose: false, pinchRatio: 0, centerX: 0, centerY: 0 };
  }

  const indexExtension = lmDist(indexTip, wrist) / Math.max(0.01, lmDist(indexMcp, wrist));
  const thumbClearance = lmDist(thumbTip, indexMcp) / handScale;
  const pinchRatio = lmDist(thumbTip, indexTip) / handScale;

  // Reject flat open waving palms & closed fists:
  // Ring and pinky must be curled or tucked clearly below the active index tip
  const ringDist = lmDist(ringTip, wrist);
  const ringPipDist = lmDist(ringPip, wrist);
  const pinkyDist = lmDist(pinkyTip, wrist);
  const pinkyPipDist = lmDist(pinkyPip, wrist);
  const indexDist = lmDist(indexTip, wrist);

  const ringTucked = ringDist < ringPipDist * 1.18 || ringDist < indexDist * 0.9;
  const pinkyTucked = pinkyDist < pinkyPipDist * 1.18 || pinkyDist < indexDist * 0.86;

  const isValidThumbIndexPose =
    indexExtension > 1.15 &&
    thumbClearance > 0.22 &&
    pinchRatio >= 0.04 &&
    pinchRatio <= 1.65 &&
    ringTucked &&
    pinkyTucked;

  return {
    isValidThumbIndexPose,
    pinchRatio,
    centerX: (thumbTip.x + indexTip.x) * 0.5,
    centerY: (thumbTip.y + indexTip.y) * 0.5,
  };
}

export interface TwoHandZoomSample {
  /** Positive = zoom in, negative = zoom out, 0 = no change */
  zoomDelta: number;
  isGestureActive: boolean;
}

/**
 * Strictly detects ONLY the exact two-hand gesture where ALL 2 thumbs and index fingers
 * separate from each other (or converge back together in the exact same pose).
 */
export function createTwoHandPinchZoomTracker() {
  let consecutiveValidFrames = 0;
  let prevPinchLeft: number | null = null;
  let prevPinchRight: number | null = null;
  let prevSpan: number | null = null;

  const reset = () => {
    consecutiveValidFrames = 0;
    prevPinchLeft = null;
    prevPinchRight = null;
    prevSpan = null;
  };

  const update = (landmarks: NormalizedLandmark[][] | undefined): TwoHandZoomSample => {
    if (!landmarks || landmarks.length !== 2) {
      reset();
      return { zoomDelta: 0, isGestureActive: false };
    }

    const first = analyzeThumbIndexPose(landmarks[0]);
    const second = analyzeThumbIndexPose(landmarks[1]);

    if (!first.isValidThumbIndexPose || !second.isValidThumbIndexPose) {
      reset();
      return { zoomDelta: 0, isGestureActive: false };
    }

    // Order consistently by horizontal screen coordinate so left/right hand never swaps mid-motion
    const [leftHand, rightHand] =
      first.centerX <= second.centerX ? [first, second] : [second, first];

    const spanX = leftHand.centerX - rightHand.centerX;
    const spanY = leftHand.centerY - rightHand.centerY;
    const pairSpan = Math.sqrt(spanX * spanX + spanY * spanY);

    // Require distinct separation between the two hands (ignore overlapping single-hand phantom double detections)
    if (pairSpan < 0.045) {
      reset();
      return { zoomDelta: 0, isGestureActive: false };
    }

    consecutiveValidFrames += 1;

    if (
      consecutiveValidFrames < 3 ||
      prevPinchLeft === null ||
      prevPinchRight === null ||
      prevSpan === null
    ) {
      prevPinchLeft = leftHand.pinchRatio;
      prevPinchRight = rightHand.pinchRatio;
      prevSpan = pairSpan;
      return { zoomDelta: 0, isGestureActive: consecutiveValidFrames >= 3 };
    }

    // Smooth deltas against landmark micro-jitter
    const smoothLeft = prevPinchLeft * 0.45 + leftHand.pinchRatio * 0.55;
    const smoothRight = prevPinchRight * 0.45 + rightHand.pinchRatio * 0.55;
    const smoothSpan = prevSpan * 0.45 + pairSpan * 0.55;

    const dPinchLeft = smoothLeft - prevPinchLeft;
    const dPinchRight = smoothRight - prevPinchRight;
    const dSpan = smoothSpan - prevSpan;

    prevPinchLeft = smoothLeft;
    prevPinchRight = smoothRight;
    prevSpan = smoothSpan;

    let zoomDelta = 0;

    // 1. Both thumbs & index fingers spreading apart on BOTH hands simultaneously -> Zoom In
    if (dPinchLeft > 0.007 && dPinchRight > 0.007) {
      zoomDelta = (dPinchLeft + dPinchRight) * 1.15;
    }
    // 2. Both thumb-index pairs pulling away from each other horizontally/diagonally -> Zoom In
    else if (dSpan > 0.0055 && dPinchLeft > -0.025 && dPinchRight > -0.025) {
      zoomDelta = dSpan * 3.4;
    }
    // 3. Reverse exact 2-hand gesture (both thumb-index pairs closing/coming back together) -> Zoom Out
    else if (dPinchLeft < -0.007 && dPinchRight < -0.007) {
      zoomDelta = (dPinchLeft + dPinchRight) * 1.15;
    } else if (dSpan < -0.0055 && dPinchLeft < 0.025 && dPinchRight < 0.025) {
      zoomDelta = dSpan * 3.4;
    }

    // Clamp single-frame jump so zooming stays silky smooth
    const clampedDelta = Math.max(-0.18, Math.min(0.18, zoomDelta));

    return {
      zoomDelta: Math.abs(clampedDelta) < 0.004 ? 0 : clampedDelta,
      isGestureActive: true,
    };
  };

  return { update, reset };
}
