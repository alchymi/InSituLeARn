/**
 * QR code detection on a live <video>. Uses the native BarcodeDetector when the browser has
 * it (Chrome Android), otherwise jsQR (iOS Safari, desktop) — loaded on demand.
 */

type Detect = (source: HTMLVideoElement) => Promise<string | null>;

interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<Array<{ rawValue: string }>>;
}
declare global {
  interface Window {
    BarcodeDetector?: {
      new (opts: { formats: string[] }): BarcodeDetectorLike;
      getSupportedFormats?: () => Promise<string[]>;
    };
  }
}

const MAX_DIM = 640; // downscale frames before decoding — plenty for a QR at arm's length

async function nativeDetector(): Promise<Detect | null> {
  const BD = window.BarcodeDetector;
  if (!BD) return null;
  try {
    const formats = (await BD.getSupportedFormats?.()) ?? ['qr_code'];
    if (!formats.includes('qr_code')) return null;
    const detector = new BD({ formats: ['qr_code'] });
    return async (video) => {
      const codes = await detector.detect(video);
      return codes[0]?.rawValue ?? null;
    };
  } catch {
    return null;
  }
}

async function jsQrDetector(): Promise<Detect> {
  const { default: jsQR } = await import('jsqr');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  return async (video) => {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return null;
    const k = Math.min(1, MAX_DIM / Math.max(vw, vh));
    const w = Math.round(vw * k);
    const h = Math.round(vh * k);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    ctx.drawImage(video, 0, 0, w, h);
    const img = ctx.getImageData(0, 0, w, h);
    return jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' })?.data ?? null;
  };
}

let detectorPromise: Promise<Detect> | null = null;
function getDetector() {
  if (!detectorPromise) detectorPromise = nativeDetector().then((d) => d ?? jsQrDetector());
  return detectorPromise;
}

/**
 * Poll `video` for QR codes until stopped. Calls `onCode` for each decoded text
 * (the same text is not reported twice within `dedupeMs`).
 */
export function startQrScan(
  getVideo: () => HTMLVideoElement | null,
  onCode: (text: string) => void,
  { intervalMs = 350, dedupeMs = 2500 } = {}
): () => void {
  let stopped = false;
  let busy = false;
  let last = { text: '', at: 0 };

  const tick = async () => {
    if (stopped || busy) return;
    const video = getVideo();
    if (!video || video.readyState < 2) return;
    busy = true;
    try {
      const detect = await getDetector();
      const text = await detect(video);
      const now = Date.now();
      if (text && !stopped && (text !== last.text || now - last.at > dedupeMs)) {
        last = { text, at: now };
        onCode(text);
      }
    } catch {
      /* transient decode errors are expected */
    } finally {
      busy = false;
    }
  };

  const timer = window.setInterval(tick, intervalMs);
  return () => {
    stopped = true;
    window.clearInterval(timer);
  };
}
