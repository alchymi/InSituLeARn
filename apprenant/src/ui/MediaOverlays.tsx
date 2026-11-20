import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { contentMediaUrl, pbFileUrl, type ArContentRecord } from '../lib/pb';
import { isHttpUrl, parseVideoUrl } from '../lib/media';

/** Three.js GLB viewer, loaded on demand. */
export const GlbViewerLazy = lazy(() => import('../ar/GlbViewer'));

/** Third-party content authored by any editor: no top-level navigation, no downloads. */
export const IFRAME_SANDBOX =
  'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation';
export const IFRAME_ALLOW = 'accelerometer; gyroscope; autoplay; encrypted-media; fullscreen; picture-in-picture';

/** Contents that open in an overlay when tapped in AR. */
export function hasOverlay(content: ArContentRecord): boolean {
  switch (content.type) {
    case 'embed':
      return isHttpUrl(content.embedUrl);
    case 'video':
    case 'audio':
      return !!contentMediaUrl(content);
    case 'model3d':
      return !!content.model3d;
    default:
      return false;
  }
}

/** Fullscreen overlay (iframe / video / 3D) or bottom player (audio) for a tapped content. */
export function ContentOverlay({ content, onClose }: { content: ArContentRecord; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const title = content.title;

  if (content.type === 'audio') {
    const src = contentMediaUrl(content);
    if (!src) return null;
    return (
      <div className="theme-dark fixed left-3 right-3 z-50 rounded-2xl bg-black/85 backdrop-blur-md border border-white/10 p-3 animate-unlock"
           style={{ bottom: 'max(env(safe-area-inset-bottom, 0px), 16px)' }} role="dialog" aria-label={title || 'Audio'}>
        <div className="flex items-center gap-3 mb-2">
          <span className="w-8 h-8 rounded-full bg-blue-500/20 border border-blue-500/40 flex items-center justify-center text-blue-300 shrink-0">
            <SpeakerIcon />
          </span>
          <p className="flex-1 text-[13px] font-semibold text-white truncate">{title || 'Audio'}</p>
          <CloseButton onClose={onClose} />
        </div>
        {/* Opened from a tap → autoplay with sound is allowed, even on iOS */}
        <audio src={src} controls autoPlay className="w-full" />
      </div>
    );
  }

  let body: ReactNode = null;
  let external: string | null = null;

  if (content.type === 'embed' && isHttpUrl(content.embedUrl)) {
    external = content.embedUrl;
    body = <iframe src={content.embedUrl} title={title || 'Contenu'} className="flex-1 w-full bg-white"
                   allow={IFRAME_ALLOW} referrerPolicy="no-referrer" sandbox={IFRAME_SANDBOX} />;
  } else if (content.type === 'video') {
    const src = contentMediaUrl(content);
    const parsed = content.media ? (src ? { kind: 'file' as const, src } : null) : src ? parseVideoUrl(src) : null;
    if (parsed?.kind === 'file') {
      body = (
        <div className="flex-1 flex items-center justify-center bg-black">
          <video src={parsed.src} controls autoPlay playsInline className="max-w-full max-h-full" />
        </div>
      );
    } else if (parsed) {
      external = src;
      body = (
        <div className="flex-1 flex items-center justify-center bg-black p-2">
          <iframe src={parsed.src} title={title || 'Vidéo'} className="w-full aspect-video max-h-full rounded-lg"
                  allow={IFRAME_ALLOW} allowFullScreen referrerPolicy="strict-origin-when-cross-origin" sandbox={IFRAME_SANDBOX} />
        </div>
      );
    }
  } else if (content.type === 'model3d' && content.model3d) {
    body = (
      <Suspense fallback={<div className="flex-1" />}>
        <GlbViewerLazy src={pbFileUrl(content, content.model3d)} className="flex-1 w-full" />
      </Suspense>
    );
  }
  if (!body) return null;

  return (
    <div className="theme-dark fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex flex-col" role="dialog" aria-label={title || 'Contenu'}>
      <header className="flex items-center gap-3 px-4 h-14 border-b border-white/10 shrink-0" style={{ marginTop: 'env(safe-area-inset-top, 0px)' }}>
        <CloseButton onClose={onClose} />
        <h2 className="text-[14px] font-semibold truncate flex-1 text-white">{title || defaultTitle(content.type)}</h2>
        {external && (
          <a href={external} target="_blank" rel="noopener noreferrer"
             className="text-[12px] text-zinc-400 hover:text-zinc-200 underline-offset-4 hover:underline">
            Ouvrir ↗
          </a>
        )}
      </header>
      {content.type === 'model3d' && (
        <p className="text-center text-[11px] text-zinc-500 pt-2">Glisse pour tourner · pince pour zoomer</p>
      )}
      {body}
    </div>
  );
}

function defaultTitle(type: ArContentRecord['type']) {
  return type === 'video' ? 'Vidéo' : type === 'model3d' ? 'Modèle 3D' : 'Contenu interactif';
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button onClick={onClose} aria-label="Fermer"
            className="w-10 h-10 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white active:scale-95 shrink-0">
      <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6L6 18M6 6l12 12" /></svg>
    </button>
  );
}

function SpeakerIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M11 5L6 9H2v6h4l5 4V5z" /><path d="M15.54 8.46a5 5 0 0 1 0 7.07" /><path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
    </svg>
  );
}
