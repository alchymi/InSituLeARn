import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { contentDocumentUrl, contentDownloadUrl, contentMediaUrl, pbFileUrl, type ArContentRecord } from '../lib/pb';
import { documentInfo, documentName, isHttpUrl, parseVideoUrl, type DocumentKind } from '../lib/media';
import { i18n } from '../i18n';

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
    case 'document':
      return !!contentDocumentUrl(content);
    default:
      return false;
  }
}

/** Fullscreen overlay (iframe / video / 3D) or bottom player (audio) for a tapped content. */
export function ContentOverlay({ content, onClose }: { content: ArContentRecord; onClose: () => void }) {
  const { t } = useTranslation();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const title = content.title;

  if (content.type === 'document') {
    // Tapped in AR: a bottom card with the document; opening / downloading is a real link (user gesture).
    return (
      <div className="theme-dark fixed left-3 right-3 z-50 rounded-2xl bg-black/85 backdrop-blur-md border border-white/10 p-3 animate-unlock"
           style={{ bottom: 'max(env(safe-area-inset-bottom, 0px), 16px)' }} role="dialog" aria-label={title || t('media.document')}>
        <div className="flex justify-end mb-1"><CloseButton onClose={onClose} /></div>
        <DocumentItem content={content} />
      </div>
    );
  }

  if (content.type === 'audio') {
    const src = contentMediaUrl(content);
    if (!src) return null;
    return (
      <div className="theme-dark fixed left-3 right-3 z-50 rounded-2xl bg-black/85 backdrop-blur-md border border-white/10 p-3 animate-unlock"
           style={{ bottom: 'max(env(safe-area-inset-bottom, 0px), 16px)' }} role="dialog" aria-label={title || t('media.audio')}>
        <div className="flex items-center gap-3 mb-2">
          <span className="w-8 h-8 rounded-full bg-blue-500/20 border border-blue-500/40 flex items-center justify-center text-blue-300 shrink-0">
            <SpeakerIcon />
          </span>
          <p className="flex-1 text-[13px] font-semibold text-white truncate">{title || t('media.audio')}</p>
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
    body = <iframe src={content.embedUrl} title={title || t('media.content')} className="flex-1 w-full bg-white"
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
          <iframe src={parsed.src} title={title || t('media.video')} className="w-full aspect-video max-h-full rounded-lg"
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
    <div className="theme-dark fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex flex-col" role="dialog" aria-label={title || t('media.content')}>
      <header className="flex items-center gap-3 px-4 h-14 border-b border-white/10 shrink-0" style={{ marginTop: 'env(safe-area-inset-top, 0px)' }}>
        <CloseButton onClose={onClose} />
        <h2 className="text-[14px] font-semibold truncate flex-1 text-white">{title || defaultTitle(content.type)}</h2>
        {external && (
          <a href={external} target="_blank" rel="noopener noreferrer"
             className="text-[12px] text-zinc-400 hover:text-zinc-200 underline-offset-4 hover:underline">
            {t('media.openExternal')}
          </a>
        )}
      </header>
      {content.type === 'model3d' && (
        <p className="text-center text-[11px] text-zinc-500 pt-2">{t('media.glbHint')}</p>
      )}
      {body}
    </div>
  );
}

const DOC_TINT: Record<DocumentKind, string> = {
  pdf: 'bg-red-600',
  text: 'bg-sky-600',
  sheet: 'bg-emerald-600',
  slides: 'bg-orange-600',
  image: 'bg-violet-600',
  video: 'bg-violet-600',
  audio: 'bg-violet-600',
  archive: 'bg-stone-600',
  other: 'bg-slate-600',
};

/**
 * A document of a spot (any file or link): name, kind, "Ouvrir" (new tab — the browser shows PDFs
 * and images, other files download) and "Télécharger" for uploaded files.
 */
export function DocumentItem({ content }: { content: ArContentRecord }) {
  const { t } = useTranslation();
  const url = contentDocumentUrl(content);
  if (!url) return null;
  const source = content.document || content.embedUrl || '';
  const name = documentName(source);
  const info = documentInfo(source);
  const download = contentDownloadUrl(content);
  return (
    <div data-content-type="document" data-testid="document-item"
         className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
      <span className={`w-11 h-12 rounded-lg ${DOC_TINT[info.kind]} flex flex-col items-center justify-center shrink-0 text-[#fff]`} aria-hidden="true">
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" />
        </svg>
        <span className="mt-0.5 text-[8px] font-bold tracking-wide">{info.ext.slice(0, 4) || (isHttpUrl(source) ? 'URL' : '')}</span>
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-[14px] font-semibold text-white leading-snug line-clamp-2 break-words">{content.title || name}</p>
        <p className="text-[11px] text-zinc-500 truncate">
          {info.label}{content.title && name !== content.title ? ` · ${name}` : ''}
        </p>
      </div>
      <a href={url} target="_blank" rel="noopener noreferrer"
         className="h-9 px-3.5 rounded-full bg-accent text-accent-fg text-[12px] font-semibold flex items-center shrink-0 active:scale-95">
        {t('common.open')}
      </a>
      {download && (
        <a href={download} download={name} aria-label={t('media.downloadName', { name })} title={t('media.download')}
           className="w-9 h-9 rounded-full border border-white/15 bg-white/[0.06] text-white flex items-center justify-center shrink-0 active:scale-95">
          <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="M7 10l5 5 5-5" /><path d="M12 15V3" />
          </svg>
        </a>
      )}
    </div>
  );
}

function defaultTitle(type: ArContentRecord['type']) {
  return i18n.t(type === 'video' ? 'media.video' : type === 'model3d' ? 'media.model3d' : 'media.interactive');
}

function CloseButton({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <button onClick={onClose} aria-label={t('common.close')}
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
