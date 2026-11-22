import { useTranslation } from 'react-i18next';
import { LANGUAGES, isLang, setLanguage, type Lang } from '../i18n';

/**
 * Compact interface-language picker (FR / DE / EN), remembered in this browser. The pill shows
 * the short code; a transparent native <select> on top opens the full list ("Deutsch"…).
 */
export function LanguageSelect({ className = '' }: { className?: string }) {
  const { t, i18n } = useTranslation();
  const lang: Lang = isLang(i18n.language) ? i18n.language : 'fr';
  return (
    <label className={`relative h-7 px-2.5 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] text-[11px] text-zinc-300 hover:bg-white/[0.08] focus-within:ring-2 focus-within:ring-blue-500/40 ${className}`}>
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" />
      </svg>
      <span className="font-medium uppercase" aria-hidden="true">{lang}</span>
      <select
        data-testid="language-select"
        aria-label={t('language.label')}
        value={lang}
        onChange={(e) => { if (isLang(e.target.value)) void setLanguage(e.target.value); }}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
      >
        {LANGUAGES.map((l) => (
          <option key={l.code} value={l.code} lang={l.code} style={{ color: '#000', background: '#fff' }}>{l.label}</option>
        ))}
      </select>
    </label>
  );
}
