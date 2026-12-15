import PocketBase from 'pocketbase';
import { getConfig } from './config';

const url = getConfig('POCKETBASE_URL', 'http://localhost:8092');

export const pb = new PocketBase(url);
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

// Persist auth in localStorage (default behavior, explicit for clarity)
pb.authStore.onChange(() => {
  /* triggers Zustand store refresh elsewhere */
});

export function pbFileUrl(record: { id: string; collectionId?: string; collectionName?: string }, fileName: string, queryParams?: Record<string, string>) {
  if (!fileName) return '';
  return pb.files.getURL(record as any, fileName, queryParams);
}
