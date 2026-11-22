/**
 * Language of a tutorial capture (TUTO_LANG = fr | en, default fr). The scenarios are written in
 * French; for another language:
 *  - narration, typed content, seeded data and demo file names go through `tx()`, translated by
 *    tutorials/i18n/<lang>.json (a flat "French source" → "translation" map);
 *  - interface texts used as selectors go through `ui()`, which finds the French text in the
 *    apps' own locale files (editor / apprenant src/i18n/locales) and returns the same key in the
 *    target language — so the tutorials follow the real translations of the apps.
 * In French every helper returns its input unchanged.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type TutoLang = 'fr' | 'en';
export const LANG: TutoLang = process.env.TUTO_LANG === 'en' ? 'en' : 'fr';
/** Browser locale of the capture (the apps follow it). */
export const BROWSER_LOCALE = LANG === 'en' ? 'en-GB' : 'fr-FR';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');

const DICT: Record<string, string> = LANG === 'fr' ? {} : JSON.parse(readFileSync(join(HERE, 'i18n', `${LANG}.json`), 'utf8'));

/**
 * Narration / content / file name in the capture language (French source). A translation may
 * quote an interface text as {{ui:<French text>}} (or {{key:<app>:<i18n key>}} when the French
 * text is ambiguous): it is replaced by the app's own translation, so the narration always names
 * the buttons exactly as the screen shows them.
 */
export function tx(fr: string): string {
  if (LANG === 'fr') return fr;
  const v = DICT[fr];
  if (v === undefined) throw new Error(`tutorials/i18n/${LANG}.json: no translation for ${JSON.stringify(fr)}`);
  return v
    .replace(/\{\{ui:([^}]+)\}\}/g, (_, text: string) => ui(text))
    .replace(/\{\{key:(editor|apprenant):([\w.]+)\}\}/g, (_, app: 'editor' | 'apprenant', key: string) => uiKey(app, key));
}

// ─── Interface texts, from the apps' locale files ────────────────────────────────────────
type Tree = { [k: string]: string | Tree };
function flatten(tree: Tree, prefix = '', out: Map<string, string> = new Map()) {
  for (const [k, v] of Object.entries(tree)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out.set(key, v);
    else flatten(v, key, out);
  }
  return out;
}
const locale = (app: string, lang: string) => {
  const file = join(ROOT, app, 'src/i18n/locales', `${lang}.json`);
  return existsSync(file) ? flatten(JSON.parse(readFileSync(file, 'utf8'))) : new Map<string, string>();
};
const APPS = ['editor', 'apprenant'] as const;
const FR = Object.fromEntries(APPS.map((a) => [a, locale(a, 'fr')]));
const TARGET = Object.fromEntries(APPS.map((a) => [a, LANG === 'fr' ? FR[a] : locale(a, LANG)]));

/** Every translation of a French interface text (any app, any key with exactly that text). */
function candidates(fr: string): string[] {
  const found = new Set<string>();
  for (const app of APPS) {
    for (const [key, value] of FR[app]) {
      // i18next plural keys (_one / _other) and plain keys alike
      if (value === fr) found.add(TARGET[app].get(key) ?? value);
    }
  }
  return [...found];
}

/** An interface text (button, label, heading…) of the apps, in the capture language. */
export function ui(fr: string): string {
  if (LANG === 'fr') return fr;
  const all = candidates(fr);
  if (all.length === 0) throw new Error(`ui(): no interface text ${JSON.stringify(fr)} in the apps' fr.json`);
  if (all.length > 1) throw new Error(`ui(): ${JSON.stringify(fr)} has several translations (${all.join(' | ')}) — use uiKey()`);
  return all[0];
}

/** Interface text by its i18n key (app + key), for texts that are ambiguous in French. */
export function uiKey(app: (typeof APPS)[number], key: string, vars: Record<string, string> = {}): string {
  const map = TARGET[app];
  const text = map.get(key);
  if (text === undefined) throw new Error(`uiKey(): no key ${app}:${key}`);
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, v: string) => vars[v] ?? '');
}

/** A French template with {{placeholders}} ("Voir la fiche · {{name}}"), filled, in the capture language. */
export function uiFmt(frTemplate: string, vars: Record<string, string>): string {
  return ui(frTemplate).replace(/\{\{\s*(\w+)\s*\}\}/g, (_, v: string) => vars[v] ?? '');
}

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Exact match of any of these interface texts. */
export const uiAny = (...fr: string[]) => new RegExp(`^(${fr.map((t) => escapeRe(ui(t))).join('|')})$`);
/** Text starting with this interface text (labels followed by a hint, a size…). */
export const uiStart = (fr: string) => new RegExp(`^${escapeRe(ui(fr))}`);
/** Text containing this interface text. */
export const uiHas = (fr: string) => new RegExp(escapeRe(ui(fr)));
