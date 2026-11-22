import { useEffect, useRef } from 'react';
import { startQrScan } from '../lib/qrScan';
import { UserError } from '../lib/errors';
import { i18n } from '../i18n';

/**
 * Plain camera + QR detection, for quests without AR image spots.
 * (When AR runs, QR codes are read from MindAR's own camera feed instead.)
 */
export function QrCamera({
  onCode,
  onReady,
  onError,
}: {
  onCode: (text: string) => void;
  onReady?: () => void;
  onError?: (err: unknown) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const cb = useRef({ onCode, onReady, onError });
  cb.current = { onCode, onReady, onError };

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopScan = () => {};
    let cancelled = false;

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new UserError(i18n.t('camera.unsupported'));
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        if (cancelled) return;
        const video = videoRef.current!;
        video.srcObject = stream;
        await video.play().catch(() => { /* autoplay muted+inline: should not fail */ });
        cb.current.onReady?.();
        stopScan = startQrScan(() => videoRef.current, (text) => cb.current.onCode(text));
      } catch (err) {
        if (!cancelled) cb.current.onError?.(err);
      }
    })();

    return () => {
      cancelled = true;
      stopScan();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <video ref={videoRef} playsInline muted autoPlay data-testid="qr-camera"
           className="absolute inset-0 w-full h-full object-cover bg-black" />
  );
}
