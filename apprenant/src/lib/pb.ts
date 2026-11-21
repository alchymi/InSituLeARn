import PocketBase, { type RecordModel } from 'pocketbase';
import { getConfig } from './config';
import { isHttpUrl } from './media';

const url = getConfig('POCKETBASE_URL', '');

export const pb = new PocketBase(url || undefined);

export function pbFileUrl(record: RecordModel, fileName: string, queryParams?: Record<string, string>) {
  if (!fileName) return '';
  return pb.files.getUrl(record, fileName, queryParams);
}

/** URL of the uploaded media file, else the external link (video / audio contents). */
export function contentMediaUrl(content: ArContentRecord): string | null {
  if (content.media) return pbFileUrl(content, content.media);
  return isHttpUrl(content.embedUrl) ? content.embedUrl : null;
}

/** Uploaded document (open in a new tab), else its external link. */
export function contentDocumentUrl(content: ArContentRecord): string | null {
  if (content.document) return pbFileUrl(content, content.document);
  return isHttpUrl(content.embedUrl) ? content.embedUrl : null;
}

/** Same file, served as an attachment (PocketBase `?download=1`). Null for links. */
export function contentDownloadUrl(content: ArContentRecord): string | null {
  return content.document ? pbFileUrl(content, content.document, { download: '1' }) : null;
}

export const isFicheItem = (c: ArContentRecord) => c.placement === 'fiche';

export type ExperienceStatus = 'draft' | 'published' | 'archived';
export type NavigationMode = 'free' | 'sequential';

export interface ExperienceRecord extends RecordModel {
  title: string;
  slug: string;
  description?: string;
  cover?: string;
  status: ExperienceStatus;
  navigationMode: NavigationMode;
  isPublic: boolean;
  publishedAt?: string;
  compiledTargets?: string;
  /** Target ids in the order they were compiled into compiledTargets (anchor index). */
  compiledTargetIds?: string[] | null;
  /** Learner-side template id (lib/themes.ts) + branding. */
  theme?: string;
  brandColor?: string;
  brandName?: string;
  logo?: string;
  createdBy: string;
}

export interface TargetRecord extends RecordModel {
  experience: string;
  name: string;
  description?: string;
  /** 'image' (AR image target, default) or 'qr' (unlocked by scanning a QR code). */
  kind?: 'image' | 'qr' | '';
  sourceImage?: string;
  compiledTarget?: string;
  physicalWidthCm?: number;
  order?: number;
  isActive: boolean;
}

export type ArContentType = 'text' | 'image' | 'model3d' | 'embed' | 'info' | 'video' | 'audio' | 'document';

export interface ArContentRecord extends RecordModel {
  experience: string;
  target: string;
  type: ArContentType;
  title?: string;
  body?: string;
  media?: string;
  model3d?: string;
  /** Any file (type "document"). */
  document?: string;
  embedUrl?: string;
  /** '' / 'scene' = shown on the spot; 'fiche' = item of the spot's collectible info sheet. */
  placement?: '' | 'scene' | 'fiche';
  positionX: number;
  positionY: number;
  positionZ: number;
  rotationX: number;
  rotationY: number;
  rotationZ: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  actionType?: 'none' | 'open_modal' | 'open_url' | 'next_step';
  actionValue?: string;
  order?: number;
  isVisible: boolean;
}
