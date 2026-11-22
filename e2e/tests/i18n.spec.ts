import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Translation files (FR / DE / EN) of both apps: same keys, no empty text, same {{placeholders}}
 * and the same <tags> (used by <Trans>) in every language. French is the reference.
 */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const LANGS = ['fr', 'de', 'en'] as const;

type Tree = { [k: string]: string | Tree };

function flatten(tree: Tree, prefix = '', out: Record<string, string> = {}): Record<string, string> {
  for (const [k, v] of Object.entries(tree)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out[key] = v;
    else flatten(v, key, out);
  }
  return out;
}

const tokens = (s: string, re: RegExp) => [...s.matchAll(re)].map((m) => m[0]).sort();

for (const app of ['editor', 'apprenant']) {
  test.describe(`${app} translations`, () => {
    const files = Object.fromEntries(
      LANGS.map((l) => [l, flatten(JSON.parse(readFileSync(join(ROOT, app, 'src/i18n/locales', `${l}.json`), 'utf8')))]),
    ) as Record<(typeof LANGS)[number], Record<string, string>>;
    const reference = Object.keys(files.fr).sort();

    test('every language has exactly the French keys, none empty', () => {
      expect(reference.length).toBeGreaterThan(20);
      for (const lang of LANGS) {
        expect(Object.keys(files[lang]).sort(), `${app}/${lang}.json keys`).toEqual(reference);
        const empty = Object.entries(files[lang]).filter(([, v]) => !v.trim()).map(([k]) => k);
        expect(empty, `${app}/${lang}.json empty texts`).toEqual([]);
      }
    });

    test('placeholders and inline tags match the French text', () => {
      const problems: string[] = [];
      for (const key of reference) {
        const fr = files.fr[key];
        for (const lang of ['de', 'en'] as const) {
          const other = files[lang][key] ?? '';
          for (const re of [/\{\{\s*[\w.]+\s*\}\}/g, /<\/?[\w-]+\s*\/?>/g]) {
            if (JSON.stringify(tokens(fr, re)) !== JSON.stringify(tokens(other, re))) problems.push(`${lang}:${key}`);
          }
        }
      }
      expect(problems, 'keys whose {{placeholders}} or <tags> differ from French').toEqual([]);
    });
  });
}
