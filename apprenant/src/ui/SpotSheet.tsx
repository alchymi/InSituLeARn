import { Suspense, useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { contentMediaUrl, pbFileUrl, type ArContentRecord, type TargetRecord } from '../lib/pb';
import { isHttpUrl, parseVideoUrl } from '../lib/media';
import { sanitizeRichHtml } from '../lib/sanitize';
import { spotKind } from '../lib/spots';
import { DocumentItem, GlbViewerLazy, IFRAME_ALLOW, IFRAME_SANDBOX } from './MediaOverlays';

const byOrder = (a: ArContentRecord, b: ArContentRecord) => (a.order ?? 0) - (b.order ?? 0) || (a.created < b.created ? -1 : 1);

/**
 * 2D "spot sheet": every content of a spot, readable without AR. Opened when a QR spot is
 * scanned, and from the landing grid / AR view for any discovered spot. Its collectible
 * info sheet ("fiche", contents with placement = 'fiche') comes after the spot contents;
 * `mode="fiche"` shows the fiche alone (opened from the learner's collection).
 */
export function SpotSheet({
  spot,
  contents,
  onClose,
  onExpand,
  footer,
  mode = 'spot',
}: {
  spot: TargetRecord;
  contents: ArContentRecord[];
  onClose: () => void;
  onExpand: (content: ArContentRecord) => void;
  footer?: ReactNode;
  mode?: 'spot' | 'fiche';
}) {
  const { t } = useTranslation();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const own = contents.filter((c) => c.target === spot.id && c.isVisible);
  const list = mode === 'fiche' ? [] : own.filter((c) => c.placement !== 'fiche').sort(byOrder);
  const fiche = own.filter((c) => c.placement === 'fiche').sort(byOrder);

  return (
    <div className="fixed inset-0 z-40 bg-base flex flex-col animate-unlock" role="dialog" aria-label={spot.name}
         data-testid={mode === 'fiche' ? 'fiche-sheet' : 'spot-sheet'}>
      <header className="flex items-center gap-3 px-4 h-14 border-b border-white/10 shrink-0" style={{ marginTop: 'env(safe-area-inset-top, 0px)' }}>
        <button onClick={onClose} aria-label={t('spot.close')}
                className="w-10 h-10 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white active:scale-95 shrink-0">
          <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M15 18l-6-6 6-6" /></svg>
        </button>
        <div className="flex-1 min-w-0">
          <p className="text-[10px] uppercase tracking-wider text-zinc-500 font-medium">
            {mode === 'fiche' ? t('fiche.collected') : spotKind(spot) === 'qr' ? t('spot.kindQr') : t('spot.kindAr')}
          </p>
          <h2 className="text-[15px] font-semibold truncate text-white heading-tight">{spot.name}</h2>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6" style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 24px)' }}>
        {list.length === 0 && fiche.length === 0 && (
          <p className="text-[13px] text-zinc-500 text-center py-10">{t('spot.empty')}</p>
        )}
        {list.map((c) => (
          <SpotContent key={c.id} content={c} onExpand={() => onExpand(c)} />
        ))}
        {fiche.length > 0 && (
          <section data-testid="spot-fiche" aria-label={t('fiche.collected')}
                   className={mode === 'fiche' ? 'space-y-6' : 'rounded-3xl border border-emerald-500/25 bg-emerald-500/[0.05] p-5 space-y-5'}>
            {mode === 'spot' && (
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                  <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="20 6 9 17 4 12" /></svg>
                </span>
                <p className="text-[12px] font-semibold text-emerald-400">{t('fiche.collected')}</p>
                <p className="text-[11px] text-zinc-500">· {t('fiche.findInMyFiches')}</p>
              </div>
            )}
            {fiche.map((c) => (
              <SpotContent key={c.id} content={c} onExpand={() => onExpand(c)} />
            ))}
          </section>
        )}
        {mode === 'spot' && footer}
      </div>
    </div>
  );
}

function SpotContent({ content, onExpand }: { content: ArContentRecord; onExpand: () => void }) {
  const { t } = useTranslation();
  const title = content.title ? <h3 className="text-[17px] font-semibold text-white heading-tight mb-2">{content.title}</h3> : null;

  switch (content.type) {
    case 'text':
      return (
        <section data-content-type="text">
          {title}
          <p className="text-[15px] leading-relaxed text-zinc-300 whitespace-pre-line">{content.body}</p>
        </section>
      );

    case 'info':
      return (
        <section data-content-type="info">
          {title}
          <div className="spot-rich" dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(content.body || '') }} />
        </section>
      );

    case 'image':
      if (!content.media) return null;
      return (
        <figure data-content-type="image">
          <img src={pbFileUrl(content, content.media)} alt={content.title || ''} loading="lazy" className="w-full rounded-2xl border border-white/10" />
          {content.title && <figcaption className="mt-2 text-[12px] text-zinc-500">{content.title}</figcaption>}
        </figure>
      );

    case 'video': {
      const src = contentMediaUrl(content);
      const parsed = content.media ? (src ? { kind: 'file' as const, src } : null) : src ? parseVideoUrl(src) : null;
      if (!parsed) return null;
      return (
        <section data-content-type="video">
          {title}
          {parsed.kind === 'file' ? (
            <video src={parsed.src} controls playsInline preload="metadata" className="w-full rounded-2xl bg-black" />
          ) : (
            <iframe src={parsed.src} title={content.title || t('media.video')} className="w-full aspect-video rounded-2xl bg-black"
                    allow={IFRAME_ALLOW} allowFullScreen loading="lazy"
                    referrerPolicy="strict-origin-when-cross-origin" sandbox={IFRAME_SANDBOX} />
          )}
        </section>
      );
    }

    case 'audio': {
      const src = contentMediaUrl(content);
      if (!src) return null;
      return (
        <section data-content-type="audio">
          {title}
          <audio src={src} controls preload="none" className="w-full" />
        </section>
      );
    }

    case 'model3d':
      if (!content.model3d) return null;
      return (
        <section data-content-type="model3d">
          {title}
          <div className="relative rounded-2xl overflow-hidden border border-white/10 bg-gradient-to-b from-white/[0.04] to-transparent">
            <Suspense fallback={<div className="aspect-square" />}>
              <GlbViewerLazy src={pbFileUrl(content, content.model3d)} className="w-full aspect-square" />
            </Suspense>
            <ExpandButton onClick={onExpand} label={t('spot.fullscreen')} />
          </div>
        </section>
      );

    case 'document':
      return <DocumentItem content={content} />;

    case 'embed':
      if (!isHttpUrl(content.embedUrl)) return null;
      return (
        <section data-content-type="embed">
          {title}
          <div className="relative rounded-2xl overflow-hidden border border-white/10 bg-white">
            <iframe src={content.embedUrl} title={content.title || t('media.content')} className="w-full aspect-[4/5] sm:aspect-video"
                    allow={IFRAME_ALLOW} loading="lazy" referrerPolicy="no-referrer" sandbox={IFRAME_SANDBOX} />
            <ExpandButton onClick={onExpand} label={t('spot.fullscreen')} />
          </div>
        </section>
      );

    default:
      return null;
  }
}

function ExpandButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button onClick={onClick} aria-label={label}
            className="theme-dark absolute top-2 right-2 h-8 px-2.5 rounded-full bg-black/60 backdrop-blur-md border border-white/15 text-[11px] text-white flex items-center gap-1.5 active:scale-95">
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
      </svg>
      {label}
    </button>
  );
}
