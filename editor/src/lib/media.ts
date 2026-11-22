/**
 * Media URL helpers shared by the editor (preview) and the learner app (playback).
 *
 * ⚠ Duplicated in apprenant/src/lib/media.ts — keep both copies in sync.
 */
import { i18n } from '../i18n';

/** Only http(s) URLs — a `javascript:` iframe src would run in our origin. */
export function isHttpUrl(url: string | undefined | null): url is string {
  if (!url) return false;
  try {
    const { protocol } = new URL(url);
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
}

export type VideoSource =
  | { kind: 'iframe'; src: string; provider: 'YouTube' | 'Vimeo' | 'Dailymotion' | 'PeerTube' | 'Embed' }
  | { kind: 'file'; src: string };

const VIDEO_FILE_RE = /\.(mp4|m4v|webm|mov|ogv)(\?.*)?$/i;
export const AUDIO_FILE_RE = /\.(mp3|m4a|aac|ogg|oga|opus|wav|weba)(\?.*)?$/i;

/**
 * Turn whatever the editor pasted (watch page, short link, share link, embed URL,
 * direct file) into something playable. Unknown hosts are assumed to already be an
 * embeddable player URL and are used as an iframe as-is.
 */
export function parseVideoUrl(raw: string): VideoSource | null {
  if (!isHttpUrl(raw)) return null;
  const url = new URL(raw);
  const host = url.hostname.replace(/^www\.|^m\./, '');

  if (VIDEO_FILE_RE.test(url.pathname)) return { kind: 'file', src: url.toString() };

  // YouTube — watch?v=, youtu.be/, /shorts/, /embed/, /live/
  let yt: string | null = null;
  if (host === 'youtu.be') yt = url.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    yt = url.searchParams.get('v') || url.pathname.match(/^\/(?:shorts|embed|live)\/([^/?#]+)/)?.[1] || null;
  }
  if (yt && /^[\w-]{6,}$/.test(yt)) {
    const start = parseInt(url.searchParams.get('t') || url.searchParams.get('start') || '', 10);
    const params = new URLSearchParams({ playsinline: '1', rel: '0' });
    if (!isNaN(start) && start > 0) params.set('start', String(start));
    return { kind: 'iframe', provider: 'YouTube', src: `https://www.youtube-nocookie.com/embed/${yt}?${params}` };
  }

  // Vimeo — vimeo.com/123, vimeo.com/channels/x/123, player.vimeo.com/video/123
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const id = url.pathname.match(/(\d{5,})/)?.[1];
    if (id) return { kind: 'iframe', provider: 'Vimeo', src: `https://player.vimeo.com/video/${id}?playsinline=1` };
  }

  // Dailymotion — dailymotion.com/video/x7tgad0, dai.ly/x7tgad0
  if (host === 'dailymotion.com' || host === 'dai.ly') {
    const id = host === 'dai.ly' ? url.pathname.slice(1) : url.pathname.match(/\/(?:embed\/)?video\/([^/?#_]+)/)?.[1];
    if (id) return { kind: 'iframe', provider: 'Dailymotion', src: `https://www.dailymotion.com/embed/video/${id}` };
  }

  // PeerTube — any instance: /w/<id> or /videos/watch/<id> → /videos/embed/<id>
  const pt = url.pathname.match(/^\/(?:w|videos\/watch)\/([\w-]+)/)?.[1];
  if (pt) return { kind: 'iframe', provider: 'PeerTube', src: `${url.origin}/videos/embed/${pt}` };

  return { kind: 'iframe', provider: 'Embed', src: url.toString() };
}

// ─── Documents (type "document": any file or link) ───────────────────────

export type DocumentKind = 'pdf' | 'text' | 'sheet' | 'slides' | 'image' | 'video' | 'audio' | 'archive' | 'other';

/** Labels: locales `docKind.<kind>`. */
const DOC_KINDS: Array<[Exclude<DocumentKind, 'other'>, RegExp]> = [
  ['pdf', /^pdf$/],
  ['text', /^(docx?|odt|rtf|txt|md|pages)$/],
  ['sheet', /^(xlsx?|ods|csv|numbers)$/],
  ['slides', /^(pptx?|odp|key)$/],
  ['image', /^(jpe?g|png|gif|webp|svg|heic|tiff?)$/],
  ['video', /^(mp4|webm|mov|m4v|avi|mkv)$/],
  ['audio', /^(mp3|m4a|aac|ogg|oga|opus|wav|weba|flac)$/],
  ['archive', /^(zip|7z|rar|tar|gz|tgz)$/],
];

/**
 * Human file name of an uploaded file: PocketBase appends "_<10 random chars>" before the
 * extension ("procedure_a1b2c3d4e5.pdf" → "procedure.pdf"). For a link: last path segment.
 */
export function documentName(fileOrUrl: string): string {
  let name = fileOrUrl;
  if (isHttpUrl(fileOrUrl)) {
    const url = new URL(fileOrUrl);
    name = decodeURIComponent(url.pathname.split('/').filter(Boolean).pop() || url.hostname);
  }
  return name.replace(/_[a-z0-9]{10}(\.[^.]+)$/i, '$1');
}

/** Kind + short label ("PDF", "Tableur"…) + upper-case extension of a file name or link. */
export function documentInfo(fileOrUrl: string): { kind: DocumentKind; label: string; ext: string } {
  const name = documentName(fileOrUrl);
  const ext = (name.match(/\.([a-z0-9]{1,8})$/i)?.[1] ?? '').toLowerCase();
  const found = DOC_KINDS.find(([, re]) => re.test(ext));
  if (found) return { kind: found[0], label: i18n.t(`docKind.${found[0]}` as const), ext: ext.toUpperCase() };
  return { kind: 'other', label: i18n.t(isHttpUrl(fileOrUrl) && !ext ? 'docKind.link' : 'docKind.file'), ext: ext.toUpperCase() };
}
