import { useId, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { pb, pbFileUrl } from '../lib/pb';
import type { ArContentRecord, ArContentType, TargetRecord } from '../types';
import { Badge, Button, Card, EmptyState, Input, Label, Select, Spinner, Textarea } from '../ui';
import { QuillEditor } from '../ui/QuillEditor';
import { VisualEditor } from '../ar/VisualEditor';
import { AUDIO_FILE_RE, documentName, isHttpUrl, parseVideoUrl } from '../lib/media';
import { getConfig } from '../lib/config';
import { spotKind, spotUrl } from '../lib/spots';
import { QrCode } from '../ui/QrCode';
import { QuizEditor } from '../ui/QuizEditor';
import { MediaPicker } from '../ui/MediaPicker';
import type { MediaKind } from '../lib/mediaLibrary';

export default function TargetPage() {
  const { id: questId, targetId } = useParams<{ id: string; targetId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [view, setView] = useState<'list' | 'visual'>('list');
  const [editingId, setEditingId] = useState<string | null>(null);

  const { data: target, isLoading: tLoading } = useQuery({
    queryKey: ['target', targetId],
    queryFn: async () => pb.collection('targets').getOne<TargetRecord>(targetId!),
    enabled: !!targetId,
  });

  const { data: contents, isLoading: cLoading } = useQuery({
    queryKey: ['contents', targetId],
    queryFn: async () => {
      const res = await pb.collection('ar_contents').getList<ArContentRecord>(1, 200, {
        filter: pb.filter('target = {:targetId}', { targetId }),
        sort: 'order,created',
      });
      return res.items;
    },
    enabled: !!targetId,
  });

  const updateTarget = useMutation({
    mutationFn: async (patch: Partial<TargetRecord>) => pb.collection('targets').update<TargetRecord>(targetId!, patch),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['target', targetId] }),
  });

  const deleteTarget = useMutation({
    mutationFn: async () => pb.collection('targets').delete(targetId!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['targets', questId] });
      navigate(`/quests/${questId}`);
    },
  });

  if (tLoading || !target) {
    return (
      <div className="p-8 flex items-center gap-2 text-zinc-500 text-[13px]">
        <Spinner className="w-4 h-4" /> Chargement…
      </div>
    );
  }

  const sourceUrl = target.sourceImage ? pbFileUrl(target, target.sourceImage) : '';
  const isQr = spotKind(target) === 'qr';
  // On the spot (AR scene / QR sheet) vs. the collectible info sheet ("fiche")
  const sceneContents = contents?.filter((c) => c.placement !== 'fiche');
  const ficheContents = contents?.filter((c) => c.placement === 'fiche');
  const currentView = isQr ? 'list' : view; // QR spots show their contents as a 2D sheet: no 3D layout

  return (
    <div>
      <div className="border-b border-white/[0.06] px-8 h-14 flex items-center gap-4">
        <Link to={`/quests/${questId}`} className="text-[12px] text-zinc-500 hover:text-zinc-300 flex items-center gap-1.5">
          <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2"><path d="M15 18l-6-6 6-6" /></svg>
          Retour à la quête
        </Link>
        <div className="h-4 w-px bg-white/10" />
        <h1 className="text-[14px] font-semibold heading-tight truncate">{target.name}</h1>
        <Badge color={isQr ? 'blue' : 'zinc'}>{isQr ? 'spot QR' : 'spot AR'}</Badge>
        <Badge color={target.isActive ? 'emerald' : 'zinc'}>
          {target.isActive ? 'active' : 'inactive'}
        </Badge>
      </div>

      <div className="p-8 max-w-6xl space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-[260px_1fr] gap-6">
          {isQr ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0E0E11] p-4">
              <QrCode value={spotUrl(getConfig('PUBLIC_APP_URL', ''), target.id)} label={target.name} size={220} />
              <p className="mt-3 text-[11px] text-zinc-500 leading-relaxed text-center">
                Imprime ce QR code et place-le sur le terrain. Il reste valable si tu renommes le spot ou la quête.
              </p>
            </div>
          ) : (
            <div>
              <div className="aspect-square rounded-2xl overflow-hidden border border-white/[0.08] bg-zinc-900">
                {sourceUrl && <img src={sourceUrl} alt={target.name} className="w-full h-full object-cover" />}
              </div>
              <p className="mt-2 text-[11px] text-zinc-500">Image AR · compilée avec les autres à la publication.</p>
            </div>
          )}

          <Card>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label>Nom</Label>
                <Input
                  defaultValue={target.name}
                  onBlur={(e) => { if (e.target.value !== target.name) updateTarget.mutate({ name: e.target.value }); }}
                />
              </div>
              <div>
                <Label>Ordre dans la quête</Label>
                <Input
                  type="number"
                  defaultValue={target.order ?? 0}
                  onBlur={(e) => { const v = parseInt(e.target.value, 10) || 0; if (v !== (target.order ?? 0)) updateTarget.mutate({ order: v }); }}
                />
              </div>
              {!isQr && <div>
                <Label>Largeur physique (cm)</Label>
                <Input
                  type="number"
                  step="0.5"
                  defaultValue={target.physicalWidthCm ?? ''}
                  placeholder="ex: 21"
                  onBlur={(e) => { const v = parseFloat(e.target.value); if (!isNaN(v)) updateTarget.mutate({ physicalWidthCm: v }); }}
                />
              </div>}
              <div>
                <Label>État</Label>
                <Select
                  defaultValue={target.isActive ? 'true' : 'false'}
                  onChange={(e) => updateTarget.mutate({ isActive: e.target.value === 'true' })}
                >
                  <option value="true">Active</option>
                  <option value="false">Inactive</option>
                </Select>
              </div>
              <div className="sm:col-span-2">
                <Label>Description</Label>
                <Textarea
                  defaultValue={target.description || ''}
                  rows={2}
                  placeholder="Note interne (non visible côté apprenant)"
                  onBlur={(e) => { if (e.target.value !== (target.description || '')) updateTarget.mutate({ description: e.target.value }); }}
                />
              </div>
            </div>
          </Card>
        </div>

        <section>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-3">
              <h2 className="text-[18px] font-semibold heading-tight">{isQr ? 'Contenus du spot' : 'Contenus AR'}</h2>
              <span className="text-[12px] text-zinc-500">{sceneContents?.length ?? 0}</span>
            </div>
            {!isQr && <ViewToggle view={view} setView={setView} />}
          </div>

          {currentView === 'list' && (
            <>
              <AddContentForm questId={questId!} targetId={targetId!} placement="scene" />

              {cLoading && (
                <div className="mt-4 flex items-center gap-2 text-zinc-500 text-[13px]">
                  <Spinner className="w-4 h-4" /> Chargement…
                </div>
              )}
              {sceneContents && sceneContents.length === 0 && (
                <div className="mt-4">
                  <EmptyState
                    title="Pas encore de contenu"
                    hint="Ajoute un panneau de texte ou une carte info pour commencer."
                  />
                </div>
              )}
              {sceneContents && sceneContents.length > 0 && (
                <div className="mt-4 space-y-2">
                  {sceneContents.map((c) =>
                    editingId === c.id
                      ? <EditContentForm
                          key={c.id}
                          content={c}
                          onClose={() => setEditingId(null)}
                        />
                      : <ContentRow
                          key={c.id}
                          content={c}
                          onEdit={() => setEditingId(c.id)}
                        />
                  )}
                </div>
              )}
            </>
          )}

          {currentView === 'visual' && sceneContents && sceneContents.length === 0 && (
            <div className="mt-4">
              <EmptyState
                title="Pas encore de contenu à positionner"
                hint="Bascule en vue Liste pour en ajouter un."
              />
            </div>
          )}

          {currentView === 'visual' && sceneContents && sceneContents.length > 0 && (
            <VisualEditor
              target={target}
              contents={sceneContents}
              onContentChanged={() => queryClient.invalidateQueries({ queryKey: ['contents', targetId] })}
            />
          )}
        </section>

        <section data-testid="fiche-section">
          <div className="flex items-center gap-3 mb-1">
            <h2 className="text-[18px] font-semibold heading-tight">Fiche à collecter</h2>
            <span className="text-[12px] text-zinc-500">{ficheContents?.length ?? 0}</span>
          </div>
          <p className="text-[12px] text-zinc-500 mb-3 max-w-2xl">
            Optionnelle. L'apprenant la récupère dans sa collection en découvrant le spot et peut la rouvrir à tout moment :
            documents (PDF, Word, Excel, PowerPoint, ZIP…), liens, images, vidéos, sons, cartes info.
          </p>
          <AddContentForm questId={questId!} targetId={targetId!} placement="fiche" />
          {ficheContents && ficheContents.length > 0 && (
            <div className="mt-4 space-y-2">
              {ficheContents.map((c) =>
                editingId === c.id
                  ? <EditContentForm key={c.id} content={c} onClose={() => setEditingId(null)} />
                  : <ContentRow key={c.id} content={c} onEdit={() => setEditingId(c.id)} />
              )}
            </div>
          )}
        </section>

        <section>
          <div className="flex items-center gap-3 mb-3">
            <h2 className="text-[18px] font-semibold heading-tight">Quiz</h2>
            <span className="text-[12px] text-zinc-500">proposé à l'apprenant après le spot</span>
          </div>
          <QuizEditor questId={questId!} targetId={targetId!} />
        </section>

        <Card className="border-red-500/20 bg-red-500/[0.03]">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-[13px] font-semibold text-zinc-200">Supprimer ce spot</p>
              <p className="text-[12px] text-zinc-500 mt-0.5">Les contenus liés seront aussi supprimés.</p>
            </div>
            <Button
              variant="danger"
              onClick={() => {
                if (confirm(`Supprimer le spot "${target.name}" ? Cette action est irréversible.`)) deleteTarget.mutate();
              }}
              loading={deleteTarget.isPending}
            >
              Supprimer
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}

function ViewToggle({ view, setView }: { view: 'list' | 'visual'; setView: (v: 'list' | 'visual') => void }) {
  return (
    <div className="bg-white/[0.04] border border-white/[0.08] rounded-lg p-0.5 flex gap-0.5">
      <button
        onClick={() => setView('list')}
        className={`h-7 px-3 rounded-md text-[12px] font-medium transition-colors ${view === 'list' ? 'bg-white/[0.10] text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'}`}
      >
        Liste
      </button>
      <button
        onClick={() => setView('visual')}
        className={`h-7 px-3 rounded-md text-[12px] font-medium transition-colors ${view === 'visual' ? 'bg-white/[0.10] text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'}`}
      >
        Visuel
      </button>
    </div>
  );
}

// ─── Content types ────────────────────────────────────────────

const TYPE_ORDER: ArContentType[] = ['text', 'info', 'image', 'video', 'audio', 'document', 'model3d', 'embed'];

const TYPE_LABELS: Record<ArContentType, string> = {
  text: 'Texte simple',
  info: 'Carte info riche',
  image: 'Image',
  video: 'Vidéo (lien ou fichier)',
  audio: 'Son (fichier ou lien)',
  model3d: 'Modèle 3D (GLB)',
  embed: 'Iframe (page web)',
  document: 'Document (fichier ou lien)',
};

const TYPE_BADGE: Record<ArContentType, { label: string; color: 'blue' | 'emerald' | 'amber' | 'red' | 'zinc' }> = {
  text: { label: 'texte', color: 'blue' },
  info: { label: 'info', color: 'blue' },
  image: { label: 'image', color: 'emerald' },
  video: { label: 'vidéo', color: 'red' },
  audio: { label: 'son', color: 'amber' },
  model3d: { label: '3D', color: 'amber' },
  embed: { label: 'iframe', color: 'zinc' },
  document: { label: 'document', color: 'emerald' },
};

const FILE_ACCEPT: Partial<Record<ArContentType, string>> = {
  image: 'image/*',
  video: 'video/mp4,video/webm,video/quicktime',
  audio: 'audio/*',
  model3d: '.glb,.gltf,model/gltf-binary,model/gltf+json',
};

const FILE_FIELD: Partial<Record<ArContentType, 'media' | 'model3d' | 'document'>> = {
  image: 'media',
  video: 'media',
  audio: 'media',
  model3d: 'model3d',
  document: 'document',
};

/** Media library kinds a content type can reuse. */
const PICKER_KINDS: Partial<Record<ArContentType, MediaKind[]>> = {
  image: ['image'],
  video: ['video'],
  audio: ['audio'],
  model3d: ['model3d'],
  document: ['document', 'image', 'video', 'audio', 'model3d'],
};

/** Types whose source can be either an uploaded file or a link. */
const LINK_OR_FILE = new Set<ArContentType>(['video', 'audio', 'document']);

/** Default source when picking a type: a link for video, a file for audio and documents. */
const defaultSource = (type: ArContentType): 'link' | 'file' => (type === 'audio' || type === 'document' ? 'file' : 'link');

interface ContentDraft {
  type: ArContentType;
  title: string;
  body: string;
  embedUrl: string;
  source: 'link' | 'file';
  file: File | null;
  removeFile: boolean;
}

function newDraft(type: ArContentType = 'text'): ContentDraft {
  return { type, title: '', body: '', embedUrl: '', source: defaultSource(type), file: null, removeFile: false };
}

function draftFromContent(c: ArContentRecord): ContentDraft {
  const fileField = FILE_FIELD[c.type];
  const hasFile = !!fileField && !!c[fileField];
  return {
    type: c.type,
    title: c.title || '',
    body: c.body || '',
    embedUrl: c.embedUrl || '',
    source: LINK_OR_FILE.has(c.type) ? (!hasFile && c.embedUrl ? 'link' : 'file') : 'link',
    file: null,
    removeFile: false,
  };
}

/** Client-side validation — returns an error message or null. */
function validateDraft(d: ContentDraft, existing?: ArContentRecord): string | null {
  const hasExistingFile = !!existing && !!existing[FILE_FIELD[d.type] ?? 'media'] && !d.removeFile;
  switch (d.type) {
    case 'text':
      return d.body.trim() ? null : 'Le texte est vide.';
    case 'embed':
      return isHttpUrl(d.embedUrl) ? null : 'Indique une URL http(s) valide.';
    case 'image':
    case 'model3d':
      return d.file || hasExistingFile ? null : 'Choisis un fichier.';
    case 'video':
    case 'audio':
    case 'document':
      if (d.source === 'link') {
        if (!isHttpUrl(d.embedUrl)) return 'Indique un lien http(s) valide.';
        return null;
      }
      return d.file || hasExistingFile ? null : 'Choisis un fichier.';
    default:
      return null;
  }
}

/** Build the multipart payload. On update, switching link ↔ file clears the other source. */
function draftToForm(d: ContentDraft, existing?: ArContentRecord): FormData {
  const form = new FormData();
  form.append('title', d.title);
  if (d.type === 'text' || d.type === 'info') form.append('body', d.body);

  const fileField = FILE_FIELD[d.type];
  if (d.type === 'embed') form.append('embedUrl', d.embedUrl.trim());

  if (LINK_OR_FILE.has(d.type) && fileField) {
    if (d.source === 'link') {
      form.append('embedUrl', d.embedUrl.trim());
      if (existing?.[fileField]) form.append(fileField, '');
    } else {
      form.append('embedUrl', '');
      if (d.file) form.append(fileField, d.file);
      else if (d.removeFile) form.append(fileField, '');
    }
  } else if (fileField) {
    if (d.file) form.append(fileField, d.file);
    else if (d.removeFile && existing) form.append(fileField, '');
  }
  return form;
}

function ContentRow({ content, onEdit }: { content: ArContentRecord; onEdit: () => void }) {
  const queryClient = useQueryClient();
  const deleteContent = useMutation({
    mutationFn: async () => pb.collection('ar_contents').delete(content.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['contents', content.target] }),
  });

  const badge = TYPE_BADGE[content.type] ?? { label: content.type, color: 'zinc' as const };

  // Strip HTML for info cards; show the link / file name for media contents
  const preview =
    content.type === 'info'
      ? (content.body || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
      : content.type === 'text'
        ? content.body
        : content.type === 'document'
          ? documentName(content.document || content.embedUrl || '')
          : content.media || content.model3d || content.embedUrl;

  return (
    <Card className="!p-4" data-testid="content-row">
      <div className="flex items-center gap-4">
        <Badge color={badge.color}>{badge.label}</Badge>
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-medium truncate">{content.title || <span className="text-zinc-500">Sans titre</span>}</p>
          {preview && <p className="text-[12px] text-zinc-500 line-clamp-1">{preview}</p>}
        </div>
        {content.placement !== 'fiche' && (
          <span className="text-[10px] font-mono text-zinc-600">
            [{content.positionX.toFixed(2)}, {content.positionY.toFixed(2)}, {content.positionZ.toFixed(2)}]
          </span>
        )}
        <Button variant="ghost" size="sm" onClick={onEdit} aria-label="Modifier">
          <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
          </svg>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => { if (confirm('Supprimer ce contenu ?')) deleteContent.mutate(); }}
          aria-label="Supprimer"
        >
          ✕
        </Button>
      </div>
    </Card>
  );
}

/** Type-specific inputs, shared by the add and edit forms. */
function ContentFields({
  draft,
  setDraft,
  existing,
  idPrefix,
}: {
  draft: ContentDraft;
  setDraft: (patch: Partial<ContentDraft>) => void;
  existing?: ArContentRecord;
  /** Unique per form: the spot page holds several content forms. */
  idPrefix: string;
}) {
  const { type } = draft;
  const [picking, setPicking] = useState(false);
  const fileField = FILE_FIELD[type];
  const currentFileName = existing && fileField ? existing[fileField] : '';
  const showFile = fileField && (!LINK_OR_FILE.has(type) || draft.source === 'file');
  const showLink = type === 'embed' || (LINK_OR_FILE.has(type) && draft.source === 'link');

  return (
    <>
      {type === 'text' && (
        <div>
          <Label htmlFor={`${idPrefix}-body`}>Corps du texte (texte brut)</Label>
          <Textarea
            id={`${idPrefix}-body`}
            value={draft.body}
            onChange={(e) => setDraft({ body: e.target.value })}
            rows={4}
            placeholder="Avant intervention, vérifier l'absence de tension avec un VAT calibré."
          />
        </div>
      )}

      {type === 'info' && (
        <div>
          <Label>Contenu de la carte info</Label>
          <QuillEditor value={draft.body} onChange={(body) => setDraft({ body })}
                       placeholder="Mets ici titres, listes, gras… le rendu AR sera stylisé." />
        </div>
      )}

      {LINK_OR_FILE.has(type) && (
        <div className="flex gap-1 bg-white/[0.04] border border-white/[0.08] rounded-lg p-0.5 w-fit" role="radiogroup" aria-label="Source">
          {(['link', 'file'] as const).map((src) => (
            <button
              key={src}
              type="button"
              role="radio"
              aria-checked={draft.source === src}
              onClick={() => setDraft({ source: src })}
              className={`h-7 px-3 rounded-md text-[12px] font-medium transition-colors ${
                draft.source === src ? 'bg-white/[0.10] text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {src === 'link' ? 'Lien' : 'Fichier'}
            </button>
          ))}
        </div>
      )}

      {showLink && (
        <div>
          <Label htmlFor={`${idPrefix}-url`}>
            {type === 'embed' ? 'URL de la page à afficher' : type === 'video' ? 'Lien de la vidéo' : type === 'document' ? 'Lien du document' : 'Lien du fichier audio'}
          </Label>
          <Input
            id={`${idPrefix}-url`}
            type="url"
            value={draft.embedUrl}
            onChange={(e) => setDraft({ embedUrl: e.target.value })}
            placeholder={
              type === 'embed' ? 'https://example.com/contenu-interactif'
                : type === 'video' ? 'https://www.youtube.com/watch?v=… · vimeo.com/… · PeerTube · .mp4'
                : type === 'document' ? 'https://intranet.example.com/procedure.pdf'
                : 'https://example.com/podcast.mp3'
            }
          />
          <LinkHint type={type} url={draft.embedUrl} />
        </div>
      )}

      {showFile && (
        <div>
          <Label htmlFor={`${idPrefix}-file`}>
            {type === 'image' ? 'Image' : type === 'video' ? 'Fichier vidéo (MP4 / WebM, 50 Mo max)' : type === 'audio' ? 'Fichier audio (MP3, M4A, OGG, WAV)'
              : type === 'document' ? 'Fichier (PDF, Word, Excel, PowerPoint, ZIP… 50 Mo max)' : 'Fichier GLB'}
            {currentFileName && <> · actuel : <code className="font-mono text-[11px]">{currentFileName}</code></>}
          </Label>
          <div className="flex items-center gap-2">
            <input
              id={`${idPrefix}-file`}
              type="file"
              accept={FILE_ACCEPT[type]}
              onChange={(e) => setDraft({ file: e.target.files?.[0] || null, removeFile: false })}
              className="block flex-1 min-w-0 text-[12px] text-zinc-400 file:mr-3 file:h-9 file:px-3 file:rounded-md file:border file:border-white/10 file:bg-white/[0.04] file:text-zinc-200 file:text-[12px] file:font-medium file:cursor-pointer hover:file:bg-white/[0.08]"
            />
            {PICKER_KINDS[type] && (
              <Button type="button" variant="secondary" size="sm" onClick={() => setPicking(true)}>Choisir dans la médiathèque</Button>
            )}
          </div>
          {picking && PICKER_KINDS[type] && (
            <MediaPicker accept={PICKER_KINDS[type]!} onClose={() => setPicking(false)}
                         onPick={(file) => setDraft({ file, removeFile: false })} />
          )}
          {draft.file && <p className="mt-1 text-[11px] text-zinc-500">{draft.file.name} · {(draft.file.size / 1024).toFixed(0)} Ko</p>}
          {!draft.file && currentFileName && (
            <label className="mt-2 flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer">
              <input type="checkbox" checked={draft.removeFile} onChange={(e) => setDraft({ removeFile: e.target.checked })} className="accent-red-500" />
              Supprimer le fichier actuel
            </label>
          )}
        </div>
      )}

      {type === 'video' && <p className="text-[11px] text-zinc-500">En AR, un fichier vidéo se joue directement sur la cible (tap = lecture/pause) ; un lien YouTube/Vimeo s'ouvre dans un lecteur plein écran.</p>}
      {type === 'audio' && <p className="text-[11px] text-zinc-500">En AR, l'apprenant touche l'icône haut-parleur pour lancer le son.</p>}
      {type === 'model3d' && <p className="text-[11px] text-zinc-500">Le modèle s'affiche sur la cible ; un tap l'ouvre dans une visionneuse 3D (rotation, zoom).</p>}
      {type === 'document' && <p className="text-[11px] text-zinc-500">L'apprenant ouvre le document dans son navigateur ou le télécharge. En AR, il apparaît comme une icône à toucher.</p>}
      {type === 'embed' && <p className="text-[11px] text-zinc-500">Affichée en plein écran quand l'apprenant touche le marqueur. Certains sites interdisent l'intégration (X-Frame-Options) : teste le lien.</p>}
    </>
  );
}

function LinkHint({ type, url }: { type: ArContentType; url: string }) {
  if (!url) return null;
  if (!isHttpUrl(url)) return <p className="mt-1.5 text-[11px] text-red-400">URL invalide (http ou https uniquement).</p>;
  if (type === 'audio') {
    return AUDIO_FILE_RE.test(new URL(url).pathname)
      ? <p className="mt-1.5 text-[11px] text-emerald-400">Fichier audio direct détecté.</p>
      : <p className="mt-1.5 text-[11px] text-amber-400">Ce lien ne ressemble pas à un fichier audio (.mp3, .m4a, .ogg…). Il doit pointer directement sur le fichier.</p>;
  }
  if (type !== 'video') return null;
  const parsed = parseVideoUrl(url);
  if (!parsed) return null;
  if (parsed.kind === 'file') return <p className="mt-1.5 text-[11px] text-emerald-400">Fichier vidéo direct — lu sur la cible en AR.</p>;
  return (
    <div className="mt-2 space-y-1.5">
      <p className="text-[11px] text-emerald-400" data-testid="video-provider">
        {parsed.provider === 'Embed' ? 'Lien intégré tel quel (lecteur externe).' : `${parsed.provider} détecté — lecteur intégré.`}
      </p>
      <iframe
        src={parsed.src}
        title="Aperçu vidéo"
        className="w-full max-w-sm aspect-video rounded-lg border border-white/10 bg-black"
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
        allowFullScreen
        sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
      />
    </div>
  );
}

function EditContentForm({ content, onClose }: { content: ArContentRecord; onClose: () => void }) {
  const queryClient = useQueryClient();
  const uid = useId();
  const [draft, setDraftState] = useState<ContentDraft>(() => draftFromContent(content));
  const setDraft = (patch: Partial<ContentDraft>) => setDraftState((d) => ({ ...d, ...patch }));
  const [placement, setPlacement] = useState<'scene' | 'fiche'>(content.placement === 'fiche' ? 'fiche' : 'scene');
  const [isVisible, setIsVisible] = useState(content.isVisible);
  const [order, setOrder] = useState(content.order ?? 0);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const invalid = validateDraft(draft, content);
    if (invalid) return setError(invalid);
    setError(null);
    setSubmitting(true);
    try {
      const form = draftToForm(draft, content);
      form.append('isVisible', isVisible ? 'true' : 'false');
      form.append('order', String(order));
      form.append('placement', placement);
      await pb.collection('ar_contents').update(content.id, form);
      queryClient.invalidateQueries({ queryKey: ['contents', content.target] });
      onClose();
    } catch (err) {
      setError((err as Error)?.message || 'Échec de la sauvegarde');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="border-blue-500/30 bg-blue-500/[0.03]">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-center gap-3">
          <Badge color="blue">Édition · {TYPE_LABELS[content.type] ?? content.type}</Badge>
          <span className="text-[11px] text-zinc-500 font-mono">{content.id.slice(0, 12)}</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[1fr_150px_100px_100px] gap-3">
          <div>
            <Label htmlFor={`${uid}-title`}>Titre</Label>
            <Input id={`${uid}-title`} value={draft.title} onChange={(e) => setDraft({ title: e.target.value })} placeholder="Sans titre" />
          </div>
          <div>
            <Label htmlFor={`${uid}-placement`}>Emplacement</Label>
            <Select id={`${uid}-placement`} value={placement} onChange={(e) => setPlacement(e.target.value as 'scene' | 'fiche')}>
              <option value="scene">Sur le spot</option>
              <option value="fiche">Dans la fiche</option>
            </Select>
          </div>
          <div>
            <Label>Ordre</Label>
            <Input type="number" value={order} onChange={(e) => setOrder(parseInt(e.target.value, 10) || 0)} />
          </div>
          <div>
            <Label>Visible</Label>
            <Select value={isVisible ? 'true' : 'false'} onChange={(e) => setIsVisible(e.target.value === 'true')}>
              <option value="true">Oui</option>
              <option value="false">Non</option>
            </Select>
          </div>
        </div>

        <ContentFields draft={draft} setDraft={setDraft} existing={content} idPrefix={uid} />

        {error && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/[0.06] px-3 py-2 text-[12px] text-red-300">{error}</div>
        )}

        <div className="flex items-center gap-2 justify-end pt-1">
          <Button type="button" variant="ghost" onClick={onClose}>Annuler</Button>
          <Button type="submit" loading={submitting}>Enregistrer</Button>
        </div>
      </form>
    </Card>
  );
}

function AddContentForm({ questId, targetId, placement }: { questId: string; targetId: string; placement: 'scene' | 'fiche' }) {
  const queryClient = useQueryClient();
  const uid = useId();
  const inFiche = placement === 'fiche';
  const [open, setOpen] = useState(false);
  const [draft, setDraftState] = useState<ContentDraft>(() => newDraft());
  const setDraft = (patch: Partial<ContentDraft>) => setDraftState((d) => ({ ...d, ...patch }));
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function reset() {
    setDraftState(newDraft());
    setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const invalid = validateDraft(draft);
    if (invalid) return setError(invalid);
    setError(null);
    setSubmitting(true);
    try {
      const form = draftToForm(draft);
      form.append('experience', questId);
      form.append('target', targetId);
      form.append('type', draft.type);
      // Default transform
      ['positionX', 'positionY', 'positionZ', 'rotationX', 'rotationY', 'rotationZ'].forEach((k) => form.append(k, '0'));
      ['scaleX', 'scaleY', 'scaleZ'].forEach((k) => form.append(k, '1'));
      form.append('order', '0');
      form.append('isVisible', 'true');
      form.append('actionType', 'none');
      form.append('placement', placement);

      await pb.collection('ar_contents').create(form);
      queryClient.invalidateQueries({ queryKey: ['contents', targetId] });
      reset();
      setOpen(false);
    } catch (err) {
      setError((err as Error)?.message || 'Échec de l\'ajout');
    } finally {
      setSubmitting(false);
    }
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="w-full rounded-2xl border border-dashed border-white/15 px-4 py-5 hover:bg-white/[0.03] hover:border-white/25 transition-colors flex items-center justify-center gap-2.5 text-[13px] text-zinc-300"
      >
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 5v14M5 12h14" /></svg>
        {inFiche ? 'Ajouter à la fiche' : 'Ajouter un contenu'}
      </button>
    );
  }

  return (
    <Card>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-4">
          <div>
            <Label htmlFor={`${uid}-type`}>Type</Label>
            <Select
              id={`${uid}-type`}
              value={draft.type}
              onChange={(e) => {
                const type = e.target.value as ArContentType;
                setDraft({ type, source: defaultSource(type), file: null });
              }}
            >
              {TYPE_ORDER.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
            </Select>
          </div>
          <div>
            <Label htmlFor={`${uid}-title`}>Titre (optionnel)</Label>
            <Input id={`${uid}-title`} value={draft.title} onChange={(e) => setDraft({ title: e.target.value })} placeholder="Procédure consignation" />
          </div>
        </div>

        <ContentFields draft={draft} setDraft={setDraft} idPrefix={uid} />

        {error && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/[0.06] px-3 py-2 text-[12px] text-red-300">{error}</div>
        )}

        {!inFiche && (
          <p className="text-[11px] text-zinc-500">
            Position 3D par défaut : (0, 0, 0), échelle 1. Ajustable ensuite dans la vue « Visuel ».
          </p>
        )}

        <div className="flex items-center gap-2 justify-end">
          <Button type="button" variant="ghost" onClick={() => { setOpen(false); reset(); }}>Annuler</Button>
          <Button type="submit" loading={submitting}>Ajouter</Button>
        </div>
      </form>
    </Card>
  );
}
