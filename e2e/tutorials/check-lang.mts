/**
 * Dry check of a tutorial translation, without the apps running:
 *   node tutorials/check-lang.mts en
 * Every ui('…') / uiAny / uiStart / uiHas / uiFmt text of the scenarios must exist in the apps'
 * fr.json with a single translation, and every entry of tutorials/i18n/<lang>.json must resolve
 * (including its {{ui:…}} references). Lists all problems at once (the capture stops at the first).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const lang = process.argv[2] ?? 'en';
process.env.TUTO_LANG = lang;
const { tx, ui } = await import('./lang.ts');

const HERE = dirname(fileURLToPath(import.meta.url));
const problems: string[] = [];
const attempt = (label: string, fn: () => unknown) => {
  try { fn(); } catch (e) { problems.push(`${label}: ${(e as Error).message}`); }
};

const LIT = /'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"/g;
for (const file of ['editor.tuto.ts', 'learner.tuto.ts', 'admin.tuto.ts']) {
  const src = readFileSync(join(HERE, file), 'utf8');
  for (const m of src.matchAll(/\bui(Any|Start|Has|Fmt)?\(([^)]*)\)/g)) {
    const args = m[2];
    const literals = [...args.matchAll(LIT)].map((l) => (l[1] ?? l[2]).replace(/\\'/g, "'"));
    // uiFmt(template, vars): only the first literal is an interface text
    for (const text of m[1] === 'Fmt' ? literals.slice(0, 1) : literals) attempt(`${file} ui${m[1] ?? ''}`, () => ui(text));
  }
}
const dict = JSON.parse(readFileSync(join(HERE, 'i18n', `${lang}.json`), 'utf8')) as Record<string, string>;
for (const fr of Object.keys(dict)) attempt(`i18n/${lang}.json`, () => tx(fr));

const unique = [...new Set(problems)];
console.log(unique.length ? unique.join('\n') : `tutorials/${lang}: every interface text and translation resolves.`);
process.exit(unique.length ? 1 : 0);
