/**
 * Interface translations (FR / DE / EN) — i18next. Same file in editor/ and apprenant/ (copy).
 *
 * French is the source language: bundled, and the fallback for any missing key. The other
 * languages are separate chunks loaded on demand. Texts live in ./locales/<lang>.json (one file
 * per language, nested by screen); keys are type-checked against fr.json (see i18next.d.ts), so
 * `pnpm build` fails on an unknown key. The e2e test "i18n" checks that the three files have
 * the same keys and placeholders.
 *
 * Language resolution: `?lang=xx` in the URL (not remembered) > choice stored in this browser >
 * browser languages > French. The editor also stores the choice on the account (users.language).
 */
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import fr from './locales/fr.json';

export const LANGUAGES = [
  { code: 'fr', label: 'Français' },
  { code: 'de', label: 'Deutsch' },
  { code: 'en', label: 'English' },
] as const;
export type Lang = (typeof LANGUAGES)[number]['code'];

const STORAGE_KEY = 'insitu:lang';
const LOCALES: Record<Lang, string> = { fr: 'fr-FR', de: 'de-DE', en: 'en-GB' };
const loaders = import.meta.glob<{ default: Record<string, unknown> }>(['./locales/de.json', './locales/en.json']);

export const isLang = (v: unknown): v is Lang => v === 'fr' || v === 'de' || v === 'en';

export function detectLanguage(): Lang {
  const fromUrl = new URLSearchParams(window.location.search).get('lang');
  if (isLang(fromUrl)) return fromUrl;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (isLang(stored)) return stored;
  } catch { /* storage blocked */ }
  for (const l of navigator.languages ?? [navigator.language]) {
    const code = l?.slice(0, 2).toLowerCase();
    if (isLang(code)) return code;
  }
  return 'fr';
}

async function loadBundle(lang: Lang) {
  if (lang === 'fr' || i18n.hasResourceBundle(lang, 'translation')) return;
  const mod = await loaders[`./locales/${lang}.json`]();
  i18n.addResourceBundle(lang, 'translation', mod.default, true, true);
}

/** Call once before the first render. */
export async function initI18n() {
  await i18n.use(initReactI18next).init({
    resources: { fr: { translation: fr } },
    lng: 'fr',
    fallbackLng: 'fr',
    interpolation: { escapeValue: false }, // React escapes
    returnNull: false,
  });
  const lang = detectLanguage();
  if (lang !== 'fr') await setLanguage(lang, false);
  document.documentElement.lang = currentLang();
}

/** Switch the interface language; `remember` stores the choice in this browser. */
export async function setLanguage(lang: Lang, remember = true) {
  try {
    await loadBundle(lang);
    await i18n.changeLanguage(lang);
  } catch {
    return; // chunk failed to load (offline): stay in the current language
  }
  document.documentElement.lang = lang;
  if (remember) {
    try { localStorage.setItem(STORAGE_KEY, lang); } catch { /* storage blocked */ }
  }
}

export const currentLang = (): Lang => (isLang(i18n.language) ? i18n.language : 'fr');

/** BCP 47 locale of the current language, for toLocaleString / Intl. */
export const dateLocale = () => LOCALES[currentLang()];

export { i18n };
