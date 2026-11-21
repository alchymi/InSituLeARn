import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { pb } from '../lib/pb';
import { useAuth } from '../stores/auth';
import { loadMediaLibrary, MEDIA_KIND_LABELS, type MediaItem, type MediaKind } from '../lib/mediaLibrary';
import { documentName } from '../lib/media';
import { Badge, Button, Card, EmptyState, Input, Spinner } from '../ui';
import { MediaThumb } from '../ui/MediaThumb';

type SourceFilter = 'all' | 'library' | 'quest';
const KINDS = Object.keys(MEDIA_KIND_LABELS) as MediaKind[];
const MAX_BYTES = 50 * 1024 * 1024;

/**
 * Médiathèque: the editor's own uploads + every file used in their quests. Any file can be
 * reused in a content ("Choisir dans la médiathèque" in the content form).
 */
export default function MediasPage() {
  const user = useAuth((s) => s.user);
  const queryClient = useQueryClient();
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
      if (tooBig) throw new Error(`« ${tooBig.name} » dépasse 50 Mo.`);
      for (const file of files) {
        const form = new FormData();
        form.append('owner', user!.id);
        form.append('title', file.name.replace(/\.[^.]+$/, ''));
        form.append('file', file);
        await pb.collection('library').create(form);
      }
    },
    onSuccess: () => { setUploadError(null); refresh(); },
    onError: (err) => setUploadError((err as Error).message || 'Import impossible'),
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
        <h1 className="text-[14px] font-semibold heading-tight">Médiathèque</h1>
        <span className="text-[12px] text-zinc-500">{all.length} fichier{all.length > 1 ? 's' : ''}</span>
        <div className="ml-auto">
          <input ref={fileInput} type="file" multiple className="hidden" aria-label="Importer des fichiers"
                 onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ''; if (files.length) upload.mutate(files); }} />
          <Button size="sm" onClick={() => fileInput.current?.click()} loading={upload.isPending}>Importer des fichiers</Button>
        </div>
      </div>

      <div className="p-8 max-w-6xl space-y-5">
        <p className="text-[12px] text-zinc-500 max-w-2xl">
          Tes fichiers importés et tous ceux déjà utilisés dans tes quêtes. Dans un contenu, « Choisir dans la médiathèque »
          en fait une copie : supprimer un fichier ici ne casse jamais une quête.
        </p>
        {uploadError && <p className="text-[12px] text-red-300" role="alert">{uploadError}</p>}

        <div className="flex flex-wrap items-center gap-2">
          <Chip active={kind === 'all'} onClick={() => setKind('all')}>Tous · {bySource.length}</Chip>
          {KINDS.map((k) => (
            <Chip key={k} active={kind === k} onClick={() => setKind(k)}>{MEDIA_KIND_LABELS[k]} · {counts[k]}</Chip>
          ))}
          <div className="ml-auto flex items-center gap-2">
            <div className="flex gap-1 bg-white/[0.04] border border-white/[0.08] rounded-lg p-0.5" role="radiogroup" aria-label="Origine">
              {([['all', 'Tout'], ['library', 'Ma bibliothèque'], ['quest', 'Dans mes quêtes']] as const).map(([v, label]) => (
                <button key={v} role="radio" aria-checked={source === v} onClick={() => setSource(v)}
                        className={`h-7 px-3 rounded-md text-[12px] font-medium ${source === v ? 'bg-white/[0.10] text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'}`}>
                  {label}
                </button>
              ))}
            </div>
            <Input className="!w-56 !h-8" placeholder="Rechercher…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Rechercher un média" />
          </div>
        </div>

        {isLoading && <p className="flex items-center gap-2 text-[13px] text-zinc-500"><Spinner className="w-4 h-4" /> Chargement…</p>}
        {error && <p className="text-[13px] text-red-300">Impossible de charger la médiathèque.</p>}
        {!isLoading && visible.length === 0 && (
          <EmptyState title={all.length === 0 ? 'Médiathèque vide' : 'Aucun fichier ne correspond'}
                      hint={all.length === 0 ? 'Importe des images, vidéos, sons, modèles 3D ou documents pour les réutiliser dans tes quêtes.' : 'Change de filtre ou de recherche.'} />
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
      <a href={media.url} target="_blank" rel="noopener noreferrer" className="block" aria-label={`Ouvrir ${media.title}`}>
        <MediaThumb media={media} className="aspect-video" />
      </a>
      <div className="p-3 flex-1 flex flex-col gap-1.5">
        {editing ? (
          <form onSubmit={(e) => { e.preventDefault(); rename.mutate(); }} className="flex gap-1.5">
            <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} className="!h-8" aria-label="Nom du média" />
            <Button size="sm" type="submit" loading={rename.isPending}>OK</Button>
          </form>
        ) : (
          <p className="text-[13px] font-medium truncate" title={media.title}>{media.title}</p>
        )}
        <p className="text-[11px] text-zinc-500 truncate" title={media.name}>{media.name}</p>
        <div className="flex items-center gap-1.5 flex-wrap">
          <Badge color={media.source === 'library' ? 'blue' : 'zinc'}>{media.source === 'library' ? 'bibliothèque' : media.usage?.label}</Badge>
          {media.usage && (
            <Link to={media.usage.spotId ? `/quests/${media.usage.questId}/targets/${media.usage.spotId}` : `/quests/${media.usage.questId}`}
                  className="text-[11px] text-zinc-400 hover:text-zinc-200 truncate max-w-full">
              {media.usage.questTitle}{media.usage.spotName ? ` › ${media.usage.spotName}` : ''}
            </Link>
          )}
        </div>
        <div className="mt-auto pt-1.5 flex items-center gap-1">
          <a href={media.downloadUrl} className="text-[11px] text-zinc-400 hover:text-zinc-200 px-1.5 py-1 rounded hover:bg-white/[0.05]">Télécharger</a>
          {lib && !editing && (
            <>
              <button onClick={() => setEditing(true)} className="text-[11px] text-zinc-400 hover:text-zinc-200 px-1.5 py-1 rounded hover:bg-white/[0.05]">Renommer</button>
              <button onClick={() => { if (confirm(`Supprimer « ${media.title} » de ta bibliothèque ?`)) remove.mutate(); }}
                      className="ml-auto text-[11px] text-red-400/80 hover:text-red-300 px-1.5 py-1 rounded hover:bg-red-500/10">Supprimer</button>
            </>
          )}
        </div>
      </div>
    </Card>
  );
}
