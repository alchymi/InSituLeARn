import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { pb, pbFileUrl } from '../lib/pb';
import { compileMergedMindTargets, fetchImage, readFileAsDataUrl } from '../lib/compile';
import { getConfig } from '../lib/config';
import { questUrl, spotKind, spotUrl } from '../lib/spots';
import { QrCode } from '../ui/QrCode';
import { AppearanceCard } from '../ui/AppearanceCard';
import type { ExperienceRecord, ExperienceStatus, TargetRecord } from '../types';
import { Badge, Button, Card, EmptyState, Input, Label, Select, Spinner } from '../ui';

export default function ExperiencePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data: quest, isLoading: qLoading, error: qError } = useQuery({
    queryKey: ['experience', id],
    queryFn: async () => pb.collection('experiences').getOne<ExperienceRecord>(id!),
    enabled: !!id,
  });

  const { data: targets, isLoading: tLoading } = useQuery({
    queryKey: ['targets', id],
    queryFn: async () => {
      const res = await pb.collection('targets').getList<TargetRecord>(1, 200, {
        filter: pb.filter('experience = {:id}', { id }),
        sort: 'order,created',
      });
      return res.items;
    },
    enabled: !!id,
  });

  const updateQuest = useMutation({
    mutationFn: async (patch: Partial<ExperienceRecord> | FormData) =>
      pb.collection('experiences').update<ExperienceRecord>(id!, patch as any),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['experience', id] });
      queryClient.invalidateQueries({ queryKey: ['experiences'] });
    },
  });

  const [publishProgress, setPublishProgress] = useState<{ label: string; pct: number } | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);
  const publishMutation = useMutation({
    mutationFn: async () => {
      if ((targets ?? []).length === 0) throw new Error('Ajoute au moins un spot avant de publier');
      const list = arSpots(targets);
      const form = new FormData();

      if (list.length > 0) {
        setPublishProgress({ label: 'Téléchargement des images cibles…', pct: 5 });
        const images: HTMLImageElement[] = [];
        for (let i = 0; i < list.length; i++) {
          const t = list[i];
          images.push(await fetchImage(pbFileUrl(t, t.sourceImage!)));
          setPublishProgress({ label: 'Téléchargement…', pct: 5 + ((i + 1) / list.length) * 15 });
        }

        setPublishProgress({ label: `Compilation MindAR · ${list.length} image${list.length > 1 ? 's' : ''}…`, pct: 22 });
        const merged = await compileMergedMindTargets(images, (p) => {
          // Compilation goes from ~22 to ~92
          setPublishProgress({ label: 'Compilation MindAR…', pct: 22 + (p / 100) * 70 });
        });
        form.append('compiledTargets', merged, 'experience.mind');
      } else {
        form.append('compiledTargets', ''); // QR-only quest: no AR image to track
      }
      // Anchor index -> spot id: the learner app relies on this exact order.
      form.append('compiledTargetIds', JSON.stringify(list.map((t) => t.id)));

      setPublishProgress({ label: 'Publication…', pct: 95 });
      form.append('status', 'published');
      form.append('isPublic', 'true');
      form.append('publishedAt', new Date().toISOString());
      return pb.collection('experiences').update<ExperienceRecord>(id!, form);
    },
    onSuccess: () => {
      setPublishProgress(null);
      setPublishError(null);
      queryClient.invalidateQueries({ queryKey: ['experience', id] });
      queryClient.invalidateQueries({ queryKey: ['experiences'] });
    },
    onError: (err) => {
      setPublishProgress(null);
      setPublishError((err as Error)?.message || 'Échec de la publication');
    },
  });

  const deleteQuest = useMutation({
    mutationFn: async () => pb.collection('experiences').delete(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['experiences'] });
      navigate('/');
    },
  });

  if (qLoading) {
    return (
      <div className="p-8 flex items-center gap-2 text-zinc-500 text-[13px]">
        <Spinner className="w-4 h-4" /> Chargement…
      </div>
    );
  }
  if (qError || !quest) {
    return (
      <div className="p-8">
        <div className="rounded-lg border border-red-500/30 bg-red-500/[0.06] p-4 text-[13px] text-red-300">
          Quête introuvable.
        </div>
        <Link to="/" className="mt-4 inline-block text-blue-400 text-[13px]">← Mes quêtes</Link>
      </div>
    );
  }

  const isPublished = quest.status === 'published';
  const publicAppUrl = getConfig('PUBLIC_APP_URL', '');
  const publicUrl = `${publicAppUrl}/e/${quest.slug}`;
  // AR spots changed since publication (added, removed, (de)activated, reordered): the
  // compiled .mind no longer matches, the editor must republish.
  const expectedIds = arSpots(targets).map((t) => t.id);
  const publishedIds = Array.isArray(quest.compiledTargetIds) ? quest.compiledTargetIds : null;
  const arStale = isPublished && !publishMutation.isPending && (
    publishedIds === null ? expectedIds.length > 0 : JSON.stringify(publishedIds) !== JSON.stringify(expectedIds)
  );
  const qrSpots = (targets ?? []).filter((t) => spotKind(t) === 'qr');
  const statusColor = quest.status === 'published' ? 'emerald' : quest.status === 'archived' ? 'zinc' : 'amber';

  function togglePublish() {
    if (isPublished) {
      updateQuest.mutate({ status: 'draft', isPublic: false });
    } else {
      publishMutation.mutate();
    }
  }

  return (
    <div>
      {/* Sub-header */}
      <div className="border-b border-white/[0.06] px-8 h-14 flex items-center gap-4">
        <Link to="/" className="text-[12px] text-zinc-500 hover:text-zinc-300 flex items-center gap-1.5">
          <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M15 18l-6-6 6-6" />
          </svg>
          Mes quêtes
        </Link>
        <div className="h-4 w-px bg-white/10" />
        <h1 className="text-[14px] font-semibold heading-tight truncate">{quest.title}</h1>
        <Badge color={statusColor}>
          <span className="w-1 h-1 rounded-full bg-current" />
          {quest.status}
        </Badge>

        <div className="ml-auto flex items-center gap-2">
          <Link to={`/quests/${quest.id}/results`}
                className="h-9 px-3 rounded-lg bg-white/[0.04] border border-white/10 text-[12px] text-zinc-200 hover:bg-white/[0.08] flex items-center">
            Résultats
          </Link>
          {isPublished && (
            <button
              onClick={() => navigator.clipboard?.writeText(publicUrl)}
              className="h-9 px-3 rounded-lg bg-white/[0.04] border border-white/10 text-[12px] text-zinc-200 hover:bg-white/[0.08] flex items-center gap-1.5"
              title="Copier le lien public"
            >
              <CopyIcon />
              Copier le lien
            </button>
          )}
          <Button
            variant={isPublished ? 'secondary' : 'primary'}
            onClick={togglePublish}
            loading={updateQuest.isPending || publishMutation.isPending}
            disabled={!isPublished && (targets?.length ?? 0) === 0}
            data-testid="publish-toggle"
          >
            {isPublished ? 'Dépublier' : 'Publier'}
          </Button>
        </div>
      </div>

      {arStale && !publishProgress && (
        <div className="border-b border-amber-500/20 px-8 py-3 bg-amber-500/[0.06] flex items-center gap-4" data-testid="ar-stale">
          <p className="text-[12px] text-amber-200 flex-1">
            Les spots AR ont changé depuis la publication : republie pour que les apprenants voient la bonne version.
          </p>
          <Button size="sm" onClick={() => publishMutation.mutate()} loading={publishMutation.isPending}>Republier</Button>
        </div>
      )}

      {(publishProgress || publishError) && (
        <div className="border-b border-white/[0.06] px-8 py-3 bg-blue-500/[0.04]">
          {publishProgress && (
            <div>
              <div className="flex items-center justify-between text-[12px] text-zinc-300">
                <span>{publishProgress.label}</span>
                <span className="font-mono text-zinc-500">{Math.round(publishProgress.pct)}%</span>
              </div>
              <div className="mt-2 h-1 rounded-full bg-white/[0.06] overflow-hidden">
                <div className="h-full bg-blue-500 transition-all" style={{ width: `${publishProgress.pct}%` }} />
              </div>
            </div>
          )}
          {publishError && (
            <p className="text-[12px] text-red-300">{publishError}</p>
          )}
        </div>
      )}

      <div className="p-8 max-w-6xl space-y-6">
        {/* Quest meta */}
        <Card>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="quest-title">Titre</Label>
              <Input
                id="quest-title"
                defaultValue={quest.title}
                onBlur={(e) => { if (e.target.value !== quest.title) updateQuest.mutate({ title: e.target.value }); }}
              />
            </div>
            <div>
              <Label htmlFor="quest-slug">Slug · URL publique</Label>
              <div className="flex items-center gap-2">
                <Input
                  id="quest-slug"
                  defaultValue={quest.slug}
                  onBlur={(e) => { if (e.target.value !== quest.slug) updateQuest.mutate({ slug: e.target.value }); }}
                  className="font-mono"
                />
              </div>
              {isPublished && (
                <p className="mt-1.5 text-[11px] text-zinc-500 font-mono break-all">{publicUrl}</p>
              )}
            </div>
            <div>
              <Label htmlFor="quest-mode">Mode parcours</Label>
              <Select
                id="quest-mode"
                defaultValue={quest.navigationMode}
                onChange={(e) => updateQuest.mutate({ navigationMode: e.target.value as ExperienceRecord['navigationMode'] })}
              >
                <option value="free">Libre — scan dans n'importe quel ordre</option>
                <option value="sequential">Séquentiel — ordre imposé</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="quest-description">Description</Label>
              <Input
                id="quest-description"
                defaultValue={quest.description || ''}
                placeholder="Décris brièvement la quête"
                onBlur={(e) => { if (e.target.value !== (quest.description || '')) updateQuest.mutate({ description: e.target.value }); }}
              />
            </div>
          </div>
        </Card>

        {/* Share: quest QR code + printable sheet */}
        <Card>
          <div className="flex flex-col sm:flex-row gap-6 items-center sm:items-start">
            <QrCode value={questUrl(publicAppUrl, quest.id)} label={`quete-${quest.slug}`} size={150} />
            <div className="flex-1 space-y-2">
              <h2 className="text-[15px] font-semibold heading-tight">Partager la quête</h2>
              <p className="text-[12px] text-zinc-400 leading-relaxed">
                Ce QR code ouvre la quête sur le téléphone de l'apprenant, sans installation.
                Il reste valable même si tu changes le slug.
                {!isPublished && <span className="text-amber-300"> La quête doit être publiée pour être accessible.</span>}
              </p>
              <p className="text-[12px] text-zinc-400 leading-relaxed">
                {qrSpots.length > 0
                  ? `${qrSpots.length} spot${qrSpots.length > 1 ? 's' : ''} QR à imprimer et placer sur le terrain.`
                  : 'Ajoute des spots QR pour les parcours sans image AR.'}
              </p>
              <Link to={`/quests/${quest.id}/print`}
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-white/[0.04] border border-white/10 text-[12px] text-zinc-200 hover:bg-white/[0.08]">
                <PrintIcon /> Imprimer les QR codes
              </Link>
            </div>
          </div>
        </Card>

        <AppearanceCard key={quest.id} quest={quest} />

        {/* Spots */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-3">
              <h2 className="text-[18px] font-semibold heading-tight">Spots</h2>
              <span className="text-[12px] text-zinc-500">{targets?.length ?? 0}</span>
            </div>
          </div>

          <AddTargetForm questId={quest.id} nextOrder={(targets ?? []).reduce((m, t) => Math.max(m, (t.order ?? 0) + 1), 0)} />

          {tLoading && (
            <div className="mt-4 flex items-center gap-2 text-zinc-500 text-[13px]">
              <Spinner className="w-4 h-4" /> Chargement…
            </div>
          )}

          {targets && targets.length === 0 && (
            <div className="mt-4">
              <EmptyState
                title="Pas encore de spot"
                hint="Un spot se débloque en scannant une image (AR) ou un QR code imprimé."
              />
            </div>
          )}

          {targets && targets.length > 0 && (
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {targets.map((t) => (
                <TargetCard key={t.id} target={t} questId={quest.id} publicAppUrl={publicAppUrl} />
              ))}
            </div>
          )}
        </section>

        {/* Danger zone */}
        <Card className="border-red-500/20 bg-red-500/[0.03]">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-[13px] font-semibold text-zinc-200">Supprimer cette quête</p>
              <p className="text-[12px] text-zinc-500 mt-0.5">Les cibles et contenus liés seront aussi supprimés.</p>
            </div>
            <Button
              variant="danger"
              onClick={() => {
                if (confirm(`Supprimer "${quest.title}" ? Cette action est irréversible.`)) deleteQuest.mutate();
              }}
              loading={deleteQuest.isPending}
            >
              Supprimer
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}

function TargetCard({ target, questId, publicAppUrl }: { target: TargetRecord; questId: string; publicAppUrl: string }) {
  const isQr = spotKind(target) === 'qr';
  const thumb = target.sourceImage ? pbFileUrl(target, target.sourceImage, { thumb: '200x200' }) : '';
  return (
    <Link
      to={`/quests/${questId}/targets/${target.id}`}
      className="rounded-2xl bg-[#0E0E11] border border-white/[0.08] overflow-hidden hover:border-white/15 transition-colors block"
      data-testid="spot-card"
    >
      <div className="aspect-[16/10] relative bg-zinc-900 flex items-center justify-center">
        {isQr ? (
          <QrCode value={spotUrl(publicAppUrl, target.id)} label={target.name} size={120} actions={false} />
        ) : (
          thumb && <img src={thumb} alt={target.name} className="absolute inset-0 w-full h-full object-cover" />
        )}
        <div className="absolute top-2 left-2">
          <Badge color={isQr ? 'blue' : 'zinc'}>{isQr ? 'QR' : 'AR'}</Badge>
        </div>
        <div className="absolute top-2 right-2">
          <Badge color={target.isActive ? 'emerald' : 'zinc'}>
            {target.isActive ? 'active' : 'inactive'}
          </Badge>
        </div>
      </div>
      <div className="p-3">
        <p className="text-[13px] font-medium truncate">{target.name}</p>
        <p className="text-[11px] text-zinc-500 mt-0.5">ordre #{target.order ?? 0}</p>
      </div>
    </Link>
  );
}

function AddTargetForm({ questId, nextOrder }: { questId: string; nextOrder: number }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<'image' | 'qr'>('image');
  const [name, setName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ label: string; pct: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function reset() {
    setKind('image');
    setName('');
    setFile(null);
    setPreview(null);
    setProgress(null);
    setError(null);
    setDragOver(false);
  }

  async function acceptFile(f: File) {
    if (!f.type.startsWith('image/')) {
      setError('Le fichier doit être une image (PNG, JPG, WebP).');
      return;
    }
    setError(null);
    setFile(f);
    setName((n) => n || f.name.replace(/\.[^.]+$/, ''));
    const url = await readFileAsDataUrl(f);
    setPreview(url);
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (f) await acceptFile(f);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name || (kind === 'image' && !file)) return;
    setError(null);
    setProgress({ label: 'Envoi vers PocketBase…', pct: 60 });

    try {
      // The .mind is compiled once for the whole quest at publish time (all AR images merged).
      const form = new FormData();
      form.append('experience', questId);
      form.append('name', name);
      form.append('kind', kind);
      if (kind === 'image' && file) form.append('sourceImage', file);
      form.append('order', String(nextOrder));
      form.append('isActive', 'true');
      await pb.collection('targets').create(form);

      setProgress(null);
      reset();
      setOpen(false);
      queryClient.invalidateQueries({ queryKey: ['targets', questId] });
    } catch (err) {
      setProgress(null);
      setError((err as Error)?.message || 'Échec de l\'envoi');
    }
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="w-full rounded-2xl border border-dashed border-white/15 px-4 py-5 hover:bg-white/[0.03] hover:border-white/25 transition-colors flex items-center justify-center gap-2.5 text-[13px] text-zinc-300"
      >
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M12 5v14M5 12h14" />
        </svg>
        Ajouter un spot
      </button>
    );
  }

  return (
    <Card>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex gap-1 bg-white/[0.04] border border-white/[0.08] rounded-lg p-0.5 w-fit" role="radiogroup" aria-label="Type de spot">
          {([['image', 'Image AR'], ['qr', 'QR code']] as const).map(([k, label]) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
                    className={`h-8 px-3 rounded-md text-[12px] font-medium transition-colors ${kind === k ? 'bg-white/[0.10] text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'}`}>
              {label}
            </button>
          ))}
        </div>

        {kind === 'qr' ? (
          <div className="space-y-3">
            <div>
              <Label htmlFor="targetName">Nom du spot</Label>
              <Input id="targetName" value={name} onChange={(e) => setName(e.target.value)} placeholder="Atelier — poste de soudure" required />
            </div>
            <p className="text-[12px] text-zinc-500 leading-relaxed">
              Un QR code unique est généré pour ce spot : imprime-le et place-le sur le terrain. L'apprenant le scanne
              dans l'app (ou avec l'appareil photo de son téléphone) pour débloquer les contenus, affichés en fiche.
            </p>
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-[200px_1fr] gap-4 items-start">
          {/* Dropzone */}
          <label
            className="block cursor-pointer"
            onDragEnter={(e) => { e.preventDefault(); e.stopPropagation(); setDragOver(true); }}
            onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setDragOver(true); }}
            onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); setDragOver(false); }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setDragOver(false);
              const f = e.dataTransfer?.files?.[0];
              if (f) acceptFile(f);
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={handleFileChange}
            />
            <div
              className={`aspect-square rounded-xl border-2 border-dashed transition-colors flex items-center justify-center overflow-hidden ${
                dragOver
                  ? 'border-blue-500 bg-blue-500/[0.08]'
                  : 'border-white/15 hover:border-blue-500/60 hover:bg-blue-500/[0.04]'
              }`}
            >
              {preview ? (
                <img src={preview} alt="" className="w-full h-full object-cover pointer-events-none" />
              ) : (
                <div className="text-center px-4 pointer-events-none">
                  <div className="w-10 h-10 rounded-full bg-white/[0.04] border border-white/10 mx-auto flex items-center justify-center mb-2">↑</div>
                  <p className="text-[12px] font-medium">Glisse ou clique</p>
                  <p className="text-[10px] text-zinc-500 mt-1">PNG · JPG · WebP</p>
                </div>
              )}
            </div>
          </label>

          <div className="space-y-3">
            <div>
              <Label htmlFor="targetName">Nom de la cible</Label>
              <Input
                id="targetName"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Armoire électrique"
                required
              />
            </div>
            <p className="text-[12px] text-zinc-500 leading-relaxed">
              Toutes les images AR de la quête sont compilées ensemble en <code className="font-mono text-[11px] bg-[#0E0E11] px-1 py-0.5 rounded border border-white/10">.mind</code> dans ton navigateur, au moment de la publication.
              Privilégie une image très détaillée (poster, photo riche en textures) — les aplats lisses se trackent mal.
            </p>
          </div>
        </div>
        )}

        {progress && (
          <div className="rounded-lg bg-[#0E0E11] border border-white/10 p-3">
            <div className="flex items-center justify-between text-[12px] text-zinc-300">
              <span>{progress.label}</span>
              <span className="font-mono text-zinc-500">{Math.round(progress.pct)}%</span>
            </div>
            <div className="mt-2 h-1 rounded-full bg-white/[0.06] overflow-hidden">
              <div className="h-full bg-blue-500 transition-all" style={{ width: `${progress.pct}%` }} />
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/[0.06] px-3 py-2 text-[12px] text-red-300">{error}</div>
        )}

        <div className="flex items-center gap-2 justify-end">
          <Button type="button" variant="ghost" onClick={() => { setOpen(false); reset(); }}>Annuler</Button>
          <Button type="submit" loading={!!progress} disabled={!name || (kind === 'image' && !file)}>Ajouter le spot</Button>
        </div>
      </form>
    </Card>
  );
}

function CopyIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

/** Active AR image spots, in compilation (= MindAR anchor) order. */
function arSpots(targets: TargetRecord[] | undefined): TargetRecord[] {
  return (targets ?? []).filter((t) => t.isActive && spotKind(t) === 'image' && !!t.sourceImage);
}

function PrintIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M6 9V2h12v7" /><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /><rect x="6" y="14" width="12" height="8" />
    </svg>
  );
}
