let activeScreenStream: MediaStream | null = null;
let screenVideoEl: HTMLVideoElement | null = null;
let screenCanvas: HTMLCanvasElement | null = null;
let endedCallback: (() => void) | null = null;

function cleanupVideoElement() {
  if (screenVideoEl) {
    try {
      screenVideoEl.pause();
      screenVideoEl.srcObject = null;
      if (screenVideoEl.parentNode) {
        screenVideoEl.parentNode.removeChild(screenVideoEl);
      }
    } catch {
      // ignore cleanup errors
    }
    screenVideoEl = null;
  }
}

export function stopScreenShareSession(): void {
  if (activeScreenStream) {
    for (const track of activeScreenStream.getTracks()) {
      try {
        track.onended = null;
        track.stop();
      } catch {
        // ignore track stop errors
      }
    }
    activeScreenStream = null;
  }
  cleanupVideoElement();
}

export function isScreenShareActive(): boolean {
  if (!activeScreenStream) return false;
  const videoTracks = activeScreenStream.getVideoTracks();
  return videoTracks.some((t) => t.readyState === 'live');
}

export async function startScreenShareSession(onEnded?: () => void): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
    throw new Error('Bildschirmfreigabe wird von diesem Browser oder dieser Umgebung nicht unterstützt.');
  }

  stopScreenShareSession();
  endedCallback = onEnded || null;

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: {
        frameRate: { ideal: 5, max: 10 },
      },
      audio: false,
    });
  } catch (err: any) {
    const name = err?.name || '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'AbortError') {
      throw new Error('Bildschirmfreigabe wurde abgebrochen oder nicht erlaubt.');
    }
    throw new Error(err?.message || 'Bildschirmfreigabe konnte nicht gestartet werden.');
  }

  activeScreenStream = stream;

  const [videoTrack] = stream.getVideoTracks();
  if (videoTrack) {
    videoTrack.onended = () => {
      const cb = endedCallback;
      stopScreenShareSession();
      cb?.();
    };
  }

  const video = document.createElement('video');
  video.playsInline = true;
  video.muted = true;
  video.autoplay = true;
  video.setAttribute('aria-hidden', 'true');
  video.style.position = 'fixed';
  video.style.top = '0';
  video.style.left = '0';
  video.style.width = '160px';
  video.style.height = '90px';
  video.style.opacity = '0.002';
  video.style.pointerEvents = 'none';
  video.style.zIndex = '-1';
  document.body.appendChild(video);
  video.srcObject = stream;
  screenVideoEl = video;

  await new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    const timer = window.setTimeout(finish, 1500);
    video.onloadedmetadata = () => {
      window.clearTimeout(timer);
      video.play().catch(() => {});
      finish();
    };
    video.play().catch(() => {});
  });

  return stream;
}

export function captureScreenFrameJpegBase64(maxWidth = 1280): string | null {
  const video = screenVideoEl;
  if (!video || !isScreenShareActive() || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
    return null;
  }
  if (!screenCanvas) {
    screenCanvas = document.createElement('canvas');
  }
  const scale = Math.min(1, maxWidth / video.videoWidth);
  const w = Math.max(128, Math.round(video.videoWidth * scale));
  const h = Math.max(72, Math.round(video.videoHeight * scale));
  if (screenCanvas.width !== w || screenCanvas.height !== h) {
    screenCanvas.width = w;
    screenCanvas.height = h;
  }
  const ctx = screenCanvas.getContext('2d');
  if (!ctx) return null;
  try {
    ctx.drawImage(video, 0, 0, w, h);
    const dataUrl = screenCanvas.toDataURL('image/jpeg', 0.8);
    const commaIdx = dataUrl.indexOf(',');
    return commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : null;
  } catch {
    return null;
  }
}
