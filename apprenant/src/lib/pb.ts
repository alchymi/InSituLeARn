import PocketBase, { type RecordModel } from 'pocketbase';

/** A record of one of our collections. SDK ≥ 0.22 no longer types `created`/`updated` (plain autodate fields since PocketBase 0.23); all InSitu collections have both. */
export interface PbRecord extends RecordModel {
  created: string;
  updated: string;
}
import { getConfig } from './config';
import { isHttpUrl } from './media';

const url = getConfig('POCKETBASE_URL', '');

export const pb = new PocketBase(url || undefined);
// PocketBase ≥ 0.41 rejects (401) any request carrying an invalid token — sign-ins included, where
// 0.22 ignored it (e.g. signing in again after a password change, or a returning user whose session
// expired). Never send a token with a sign-in request, nor an already expired one.
pb.beforeSend = (url, options) => {
  const signIn = /\/auth-with-(password|oauth2|otp)(\?|$)/.test(url);
  if (signIn || !pb.authStore.isValid) {
    const headers = (options.headers ?? {}) as Record<string, string>;
    for (const key of Object.keys(headers)) if (key.toLowerCase() === 'authorization') delete headers[key];
    options.headers = headers;
  }
  return { url, options };
};

export function pbFileUrl(record: RecordModel, fileName: string, queryParams?: Record<string, string>) {
  if (!fileName) return '';
  return pb.files.getURL(record, fileName, queryParams);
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

export interface ExperienceRecord extends PbRecord {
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

export interface TargetRecord extends PbRecord {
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

export interface ArContentRecord extends PbRecord {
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
