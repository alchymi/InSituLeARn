import { pb, pbFileUrl } from './pb';
import { documentInfo, documentName } from './media';
import type { ArContentRecord, ExperienceRecord, LibraryRecord, TargetRecord } from '../types';
import { i18n } from '../i18n';

/**
 * Editor media library: the editor's own uploads (`library` collection) + every file already
 * used in their quests (content media / 3D / documents, AR images, logos). Files are reused by
 * copy (download → re-upload), so a quest never depends on a library item.
 */

export type MediaKind = 'image' | 'video' | 'audio' | 'model3d' | 'document';

export const MEDIA_KINDS: MediaKind[] = ['image', 'video', 'audio', 'model3d', 'document'];

/** Plural label of a kind ("Images", "Vidéos"…): locales `medias.kinds.<kind>`. */
export const mediaKindLabel = (kind: MediaKind): string => i18n.t(`medias.kinds.${kind}`);

/** Where a quest file is used: a content of some type (possibly in the info sheet), a spot's AR image, a quest logo. */
export interface MediaUsage {
  questId: string;
  questTitle: string;
  spotId?: string;
  spotName?: string;
  role: 'content' | 'arImage' | 'logo';
  contentType?: string;
  inFiche?: boolean;
}

/** Short label of a usage ("Vidéo · fiche", "Image AR", "Logo"), translated at render time. */
export function usageLabel(u: MediaUsage): string {
  if (u.role === 'arImage') return i18n.t('medias.usage.arImage');
  if (u.role === 'logo') return i18n.t('medias.usage.logo');
  const type = i18n.t(`medias.usage.types.${u.contentType}` as never, { defaultValue: u.contentType ?? '' }) as string;
  return u.inFiche ? i18n.t('medias.usage.inFiche', { type }) : type;
}

export interface MediaItem {
  key: string;
  kind: MediaKind;
  /** Human file name (PocketBase suffix removed). */
  name: string;
  /** Stored file name, used to rebuild a File when reused. */
  fileName: string;
  title: string;
  url: string;
  downloadUrl: string;
  source: 'library' | 'quest';
  /** Library record (source = 'library'). */
  library?: LibraryRecord;
  /** Where the file is used (source = 'quest'). */
  usage?: MediaUsage;
  created: string;
}

export function kindOfFile(name: string): MediaKind {
  if (/\.(glb|gltf)$/i.test(name)) return 'model3d';
  const { kind } = documentInfo(name);
  return kind === 'image' || kind === 'video' || kind === 'audio' ? kind : 'document';
}

export async function loadMediaLibrary(userId: string): Promise<MediaItem[]> {
  const viaQuest = pb.filter('experience.createdBy = {:u}', { u: userId });
  const [library, quests, spots, contents] = await Promise.all([
    pb.collection('library').getFullList<LibraryRecord>({ filter: pb.filter('owner = {:u}', { u: userId }), sort: '-created' }),
    pb.collection('experiences').getFullList<ExperienceRecord>({ filter: pb.filter('createdBy = {:u}', { u: userId }) }),
    pb.collection('targets').getFullList<TargetRecord>({ filter: viaQuest }),
    pb.collection('ar_contents').getFullList<ArContentRecord>({ filter: viaQuest, sort: '-created' }),
  ]);
  const questTitle = (id: string) => quests.find((q) => q.id === id)?.title ?? i18n.t('medias.fallbackQuest');
  const spotName = (id: string) => spots.find((s) => s.id === id)?.name ?? i18n.t('medias.fallbackSpot');

  const item = (record: { id: string; collectionId?: string; collectionName?: string; created: string }, fileName: string,
    rest: Omit<MediaItem, 'key' | 'kind' | 'name' | 'fileName' | 'url' | 'downloadUrl' | 'created'> & { kind?: MediaKind }): MediaItem => ({
    key: `${record.id}:${fileName}`,
    kind: rest.kind ?? kindOfFile(fileName),
    name: documentName(fileName),
    fileName,
    url: pbFileUrl(record, fileName),
    downloadUrl: pbFileUrl(record, fileName, { download: '1' }),
    created: record.created,
    ...rest,
  });

  const items: MediaItem[] = library.map((l) => item(l, l.file, { title: l.title || documentName(l.file), source: 'library', library: l }));
  for (const c of contents) {
    for (const field of ['media', 'model3d', 'document'] as const) {
      const file = c[field];
      if (!file) continue;
      items.push(item(c, file, {
        title: c.title || documentName(file), source: 'quest',
        usage: {
          questId: c.experience, questTitle: questTitle(c.experience), spotId: c.target, spotName: spotName(c.target),
          role: 'content', contentType: c.type, inFiche: c.placement === 'fiche',
        },
      }));
    }
  }
  for (const s of spots) {
    if (!s.sourceImage) continue;
    items.push(item(s, s.sourceImage, {
      kind: 'image', title: s.name, source: 'quest',
      usage: { questId: s.experience, questTitle: questTitle(s.experience), spotId: s.id, spotName: s.name, role: 'arImage' },
    }));
  }
  for (const q of quests) {
    if (!q.logo) continue;
    items.push(item(q, q.logo, { kind: 'image', title: i18n.t('medias.logoTitle', { title: q.title }), source: 'quest', usage: { questId: q.id, questTitle: q.title, role: 'logo' } }));
  }
  return items;
}

/** Download a media item as a File, ready to be uploaded into another record. */
export async function mediaToFile(media: MediaItem): Promise<File> {
  const res = await fetch(media.url);
  if (!res.ok) throw new Error(i18n.t('medias.errors.downloadFailed', { status: res.status }));
  const blob = await res.blob();
  return new File([blob], media.name, { type: blob.type || 'application/octet-stream' });
}
