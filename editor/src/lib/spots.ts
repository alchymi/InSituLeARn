/**
 * Spots = `targets` records. A spot is unlocked either by AR image tracking (kind "image",
 * the default) or by scanning a printed QR code (kind "qr").
 *
 * Printed QR codes encode *stable* URLs that survive a slug rename:
 *   /s/<spotId>   → opens the quest and unlocks that spot
 *   /q/<questId>  → opens the quest
 *
 * ⚠ Duplicated in apprenant/src/lib/spots.ts — keep both copies in sync.
 */

export type SpotKind = 'image' | 'qr';

export function spotKind(t: { kind?: string | null }): SpotKind {
  return t.kind === 'qr' ? 'qr' : 'image';
}

const ID_RE = /^[a-z0-9]{15}$/;

function base(publicAppUrl: string) {
  return (publicAppUrl || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/+$/, '');
}

export function spotUrl(publicAppUrl: string, spotId: string) {
  return `${base(publicAppUrl)}/s/${spotId}`;
}

export function questUrl(publicAppUrl: string, questId: string) {
  return `${base(publicAppUrl)}/q/${questId}`;
}

export type ScanResult =
  | { kind: 'spot'; spotId: string }
  | { kind: 'quest'; questId?: string; slug?: string }
  | null;

/**
 * Interpret the text of a scanned QR code. Only the *path* matters (the code may have been
 * printed with another public hostname of the same deployment); ids are validated.
 */
export function parseScan(text: string): ScanResult {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const parts = url.pathname.split('/').filter(Boolean);

  if (parts[0] === 's' && ID_RE.test(parts[1] || '')) return { kind: 'spot', spotId: parts[1] };
  if (parts[0] === 'q' && ID_RE.test(parts[1] || '')) return { kind: 'quest', questId: parts[1] };
  if (parts[0] === 'e' && parts[1]) {
    const spot = url.searchParams.get('spot');
    if (spot && ID_RE.test(spot)) return { kind: 'spot', spotId: spot };
    return { kind: 'quest', slug: decodeURIComponent(parts[1]) };
  }
  return null;
}

/**
 * Image spots in MindAR anchor order. `compiledTargetIds` (written at publish time) is the
 * source of truth; older publications without it fall back to order, then creation date.
 */
export function imageSpotsInAnchorOrder<T extends { id: string; kind?: string | null; order?: number; created: string }>(
  spots: T[],
  compiledTargetIds?: unknown
): Array<T | null> {
  if (Array.isArray(compiledTargetIds) && compiledTargetIds.length > 0) {
    // Keep the index positions: a spot deactivated since publication becomes a null slot.
    return compiledTargetIds.map((id) => spots.find((s) => s.id === id) ?? null);
  }
  return spots
    .filter((s) => spotKind(s) === 'image')
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.created < b.created ? -1 : 1));
}
