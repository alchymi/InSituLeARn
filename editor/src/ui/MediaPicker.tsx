import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../stores/auth';
import { loadMediaLibrary, mediaToFile, mediaKindLabel, usageLabel, type MediaItem, type MediaKind } from '../lib/mediaLibrary';
import { Button, Input, Spinner } from './index';
import { MediaThumb } from './MediaThumb';

/** Modal: pick a file from the media library (own uploads + files of the editor's quests). */
export function MediaPicker({ accept, onPick, onClose }: {
  /** Kinds compatible with the content being edited. */
  accept: MediaKind[];
  onPick: (file: File, media: MediaItem) => void;
  onClose: () => void;
}) {
  const user = useAuth((s) => s.user);
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ['media-library', user?.id],
    queryFn: () => loadMediaLibrary(user!.id),
    enabled: !!user,
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const items = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data ?? [])
      .filter((m) => accept.includes(m.kind))
      .filter((m) => !q || `${m.title} ${m.name} ${m.usage?.questTitle ?? ''} ${m.usage?.spotName ?? ''}`.toLowerCase().includes(q));
  }, [data, accept, search]);

  async function pick(m: MediaItem) {
    setBusy(m.key);
    setError(null);
    try {
      onPick(await mediaToFile(m), m);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-6" role="dialog" aria-label={t('medias.title')} onClick={onClose}>
      <div className="w-full max-w-3xl max-h-[80vh] flex flex-col rounded-2xl border border-white/10 bg-[#0E0E11]" onClick={(e) => e.stopPropagation()} data-testid="media-picker">
        <div className="flex items-center gap-3 p-4 border-b border-white/[0.06]">
          <h2 className="text-[15px] font-semibold">{t('mediaPicker.title')}</h2>
          <span className="text-[11px] text-zinc-500">{accept.map((k) => mediaKindLabel(k)).join(' · ')}</span>
          <Button variant="ghost" size="sm" className="ml-auto" onClick={onClose} aria-label={t('common.close')}>✕</Button>
        </div>
        <div className="p-4 pb-0">
          <Input placeholder={t('mediaPicker.searchPlaceholder')} value={search} onChange={(e) => setSearch(e.target.value)} aria-label={t('medias.searchLabel')} />
        </div>
        <div className="p-4 overflow-y-auto scrollbar-thin">
          {isLoading && <p className="flex items-center gap-2 text-[13px] text-zinc-500"><Spinner className="w-4 h-4" /> {t('common.loading')}</p>}
          {!isLoading && items.length === 0 && <p className="text-[13px] text-zinc-500 py-8 text-center">{t('mediaPicker.empty')}</p>}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {items.map((m) => (
              <button key={m.key} type="button" onClick={() => pick(m)} disabled={!!busy} aria-label={t('mediaPicker.use', { title: m.title })}
                      className="text-left rounded-xl border border-white/10 hover:border-blue-500/50 bg-white/[0.02] overflow-hidden disabled:opacity-60">
                <MediaThumb media={m} className="aspect-video" />
                <div className="p-2">
                  <p className="text-[12px] font-medium truncate">{m.title}</p>
                  <p className="text-[10px] text-zinc-500 truncate">{m.source === 'library' ? t('medias.sourceLibrary') : `${m.usage?.questTitle} · ${m.usage ? usageLabel(m.usage) : undefined}`}</p>
                  {busy === m.key && <p className="text-[10px] text-blue-400 mt-0.5">{t('mediaPicker.copying')}</p>}
                </div>
              </button>
            ))}
          </div>
          {error && <p className="mt-3 text-[12px] text-red-300" role="alert">{error}</p>}
        </div>
      </div>
    </div>
  );
}
