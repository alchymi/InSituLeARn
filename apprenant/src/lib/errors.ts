import { i18n } from '../i18n';

/**
 * User-facing error texts. Messages from PocketBase, the browser (DOMException) or MindAR are
 * English-only and technical: never show them as is, show a translated text instead.
 */

/** An error whose message is already translated and meant for the learner. */
export class UserError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
    this.name = 'UserError';
  }
}

/** HTTP status of a PocketBase SDK error (0 = network failure), undefined for other errors. */
export function pbStatus(err: unknown): number | undefined {
  const status = (err as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : undefined;
}

/** Our own (translated) message, or the translated `fallback` for anything else. */
export function errorText(err: unknown, fallback: string): string {
  return err instanceof UserError ? err.message : fallback;
}

/** Camera / AR start failure: the common getUserMedia errors get a specific text. */
export function cameraErrorText(err: unknown, fallback: string): string {
  if (err instanceof UserError) return err.message;
  switch ((err as { name?: unknown } | null)?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return i18n.t('camera.denied');
    case 'NotFoundError':
    case 'OverconstrainedError':
      return i18n.t('camera.notFound');
    case 'NotReadableError':
    case 'AbortError':
      return i18n.t('camera.busy');
    default:
      return fallback;
  }
}
