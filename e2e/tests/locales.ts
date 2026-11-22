import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Interface text of an app in a language, by i18n key (tests assert the real translations). */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export function text(app: 'editor' | 'apprenant', lang: 'fr' | 'de' | 'en', key: string): string {
  let node: unknown = JSON.parse(readFileSync(join(ROOT, app, 'src/i18n/locales', `${lang}.json`), 'utf8'));
  for (const part of key.split('.')) node = (node as Record<string, unknown>)?.[part];
  if (typeof node !== 'string') throw new Error(`no ${app}/${lang} text for ${key}`);
  return node;
}
