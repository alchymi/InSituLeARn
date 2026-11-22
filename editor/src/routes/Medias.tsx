import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { pb } from '../lib/pb';
import { useAuth } from '../stores/auth';
import { loadMediaLibrary, MEDIA_KINDS, mediaKindLabel, usageLabel, type MediaItem, type MediaKind } from '../lib/mediaLibrary';
import { documentName } from '../lib/media';
import { Badge, Button, Card, EmptyState, Input, Spinner } from '../ui';
import { MediaThumb } from '../ui/MediaThumb';

type SourceFilter = 'all' | 'library' | 'quest';
const KINDS = MEDIA_KINDS;
const MAX_BYTES = 50 * 1024 * 1024;

/**
 * Médiathèque: the editor's own uploads + every file used in their quests. Any file can be
 * reused in a content ("Choisir dans la médiathèque" in the content form).
 */
export default function MediasPage() {
  const user = useAuth((s) => s.user);
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const fileInput = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<MediaKind | 'all'>('all');
  const [source, setSource] = useState<SourceFilter>('all');
  const [search, setSearch] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['media-library', user?.id],
    queryFn: () => loadMediaLibrary(user!.id),
    enabled: !!user,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['media-library', user?.id] });

  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      const tooBig = files.find((f) => f.size > MAX_BYTES);
      if (tooBig) throw new Error(t('medias.errors.tooBig', { name: tooBig.name }));
      for (const file of files) {
        const form = new FormData();
        form.append('owner', user!.id);
        form.append('title', file.name.replace(/\.[^.]+$/, ''));
        form.append('file', file);
        await pb.collection('library').create(form);
      }
    },
    onSuccess: () => { setUploadError(null); refresh(); },
    onError: (err) => setUploadError((err as Error).message || t('medias.errors.importFailed')),
  });

  const all = data ?? [];
  const bySource = all.filter((m) => source === 'all' || m.source === source);
  const counts = useMemo(() => Object.fromEntries(KINDS.map((k) => [k, bySource.filter((m) => m.kind === k).length])), [bySource]);
  const q = search.trim().toLowerCase();
  const visible = bySource
    .filter((m) => kind === 'all' || m.kind === kind)
    .filter((m) => !q || `${m.title} ${m.name} ${m.usage?.questTitle ?? ''} ${m.usage?.spotName ?? ''}`.toLowerCase().includes(q));

  return (
    <div>
      <div className="border-b border-white/[0.06] px-8 h-14 flex items-center gap-4">
        <h1 className="text-[14px] font-semibold heading-tight">{t('medias.title')}</h1>
        <span className="text-[12px] text-zinc-500">{t('medias.fileCount', { count: all.length })}</span>
        <div className="ml-auto">
          <input ref={fileInput} type="file" multiple className="hidden" aria-label={t('medias.import')}
                 onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ''; if (files.length) upload.mutate(files); }} />
          <Button size="sm" onClick={() => fileInput.current?.click()} loading={upload.isPending}>{t('medias.import')}</Button>
        </div>
      </div>

      <div className="p-8 max-w-6xl space-y-5">
        <p className="text-[12px] text-zinc-500 max-w-2xl">
          {t('medias.intro')}
        </p>
        {uploadError && <p className="text-[12px] text-red-300" role="alert">{uploadError}</p>}

        <div className="flex flex-wrap items-center gap-2">
          <Chip active={kind === 'all'} onClick={() => setKind('all')}>{t('medias.filterAll')} · {bySource.length}</Chip>
          {KINDS.map((k) => (
            <Chip key={k} active={kind === k} onClick={() => setKind(k)}>{mediaKindLabel(k)} · {counts[k]}</Chip>
          ))}
          <div className="ml-auto flex items-center gap-2">
            <div className="flex gap-1 bg-white/[0.04] border border-white/[0.08] rounded-lg p-0.5" role="radiogroup" aria-label={t('medias.sourceLabel')}>
              {([['all', t('medias.sourceAll')], ['library', t('medias.sourceLibrary')], ['quest', t('medias.sourceQuests')]] as const).map(([v, label]) => (
                <button key={v} role="radio" aria-checked={source === v} onClick={() => setSource(v)}
                        className={`h-7 px-3 rounded-md text-[12px] font-medium ${source === v ? 'bg-white/[0.10] text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'}`}>
                  {label}
                </button>
              ))}
            </div>
            <Input className="!w-56 !h-8" placeholder={t('medias.searchPlaceholder')} value={search} onChange={(e) => setSearch(e.target.value)} aria-label={t('medias.searchLabel')} />
          </div>
        </div>

        {isLoading && <p className="flex items-center gap-2 text-[13px] text-zinc-500"><Spinner className="w-4 h-4" /> {t('common.loading')}</p>}
        {error && <p className="text-[13px] text-red-300">{t('medias.loadError')}</p>}
        {!isLoading && visible.length === 0 && (
          <EmptyState title={all.length === 0 ? t('medias.emptyTitle') : t('medias.noMatchTitle')}
                      hint={all.length === 0 ? t('medias.emptyHint') : t('medias.noMatchHint')} />
        )}

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {visible.map((m) => <MediaCard key={m.key} media={m} onChanged={refresh} />)}
        </div>
      </div>
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-pressed={active}
            className={`h-8 px-3 rounded-full text-[12px] font-medium border transition-colors ${
              active ? 'bg-blue-500/15 border-blue-500/40 text-blue-300' : 'border-white/10 text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]'
            }`}>
      {children}
    </button>
  );
}

function MediaCard({ media, onChanged }: { media: MediaItem; onChanged: () => void }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(media.title);
  const lib = media.library;

  const rename = useMutation({
    mutationFn: async () => pb.collection('library').update(lib!.id, { title: title.trim() || documentName(media.fileName) }),
    onSuccess: () => { setEditing(false); onChanged(); },
  });
  const remove = useMutation({
    mutationFn: async () => pb.collection('library').delete(lib!.id),
    onSuccess: onChanged,
  });

  return (
    <Card className="!p-0 overflow-hidden flex flex-col" data-testid="media-card" data-kind={media.kind}>
      <a href={media.url} target="_blank" rel="noopener noreferrer" className="block" aria-label={t('medias.open', { title: media.title })}>
        <MediaThumb media={media} className="aspect-video" />
      </a>
      <div className="p-3 flex-1 flex flex-col gap-1.5">
        {editing ? (
          <form onSubmit={(e) => { e.preventDefault(); rename.mutate(); }} className="flex gap-1.5">
            <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} className="!h-8" aria-label={t('medias.nameLabel')} />
            <Button size="sm" type="submit" loading={rename.isPending}>{t('common.ok')}</Button>
          </form>
        ) : (
          <p className="text-[13px] font-medium truncate" title={media.title}>{media.title}</p>
        )}
        <p className="text-[11px] text-zinc-500 truncate" title={media.name}>{media.name}</p>
        <div className="flex items-center gap-1.5 flex-wrap">
          <Badge color={media.source === 'library' ? 'blue' : 'zinc'}>{media.source === 'library' ? t('medias.libraryBadge') : media.usage && usageLabel(media.usage)}</Badge>
          {media.usage && (
            <Link to={media.usage.spotId ? `/quests/${media.usage.questId}/targets/${media.usage.spotId}` : `/quests/${media.usage.questId}`}
                  className="text-[11px] text-zinc-400 hover:text-zinc-200 truncate max-w-full">
              {media.usage.questTitle}{media.usage.spotName ? ` › ${media.usage.spotName}` : ''}
            </Link>
          )}
        </div>
        <div className="mt-auto pt-1.5 flex items-center gap-1">
          <a href={media.downloadUrl} className="text-[11px] text-zinc-400 hover:text-zinc-200 px-1.5 py-1 rounded hover:bg-white/[0.05]">{t('medias.download')}</a>
          {lib && !editing && (
            <>
              <button onClick={() => setEditing(true)} className="text-[11px] text-zinc-400 hover:text-zinc-200 px-1.5 py-1 rounded hover:bg-white/[0.05]">{t('medias.rename')}</button>
              <button onClick={() => { if (confirm(t('medias.deleteConfirm', { title: media.title }))) remove.mutate(); }}
                      className="ml-auto text-[11px] text-red-400/80 hover:text-red-300 px-1.5 py-1 rounded hover:bg-red-500/10">{t('common.delete')}</button>
            </>
          )}
        </div>
      </div>
    </Card>
  );
}
