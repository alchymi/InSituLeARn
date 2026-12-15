import { useTranslation } from 'react-i18next';
import { LANGUAGES, isLang, setLanguage, type Lang } from '../i18n';
import { pb } from '../lib/pb';

/**
 * Interface-language picker (FR / DE / EN). Remembered in this browser and, when signed in,
 * on the account (users.language) so the editor opens in that language on every device.
 */
export function LanguageSelect({ className = '' }: { className?: string }) {
  const { t, i18n } = useTranslation();
  const lang: Lang = isLang(i18n.language) ? i18n.language : 'fr';

  async function change(value: string) {
    if (!isLang(value)) return;
    await setLanguage(value);
    const user = pb.authStore.record;
    if (user && user.collectionName === 'users' && user.language !== value) {
      pb.collection('users').update(user.id, { language: value }).catch(() => { /* kept in this browser */ });
    }
  }

  return (
    <label className={`relative h-8 px-2.5 inline-flex items-center gap-2 rounded-md border border-white/10 bg-white/[0.03] text-[12px] text-zinc-300 hover:bg-white/[0.06] focus-within:ring-2 focus-within:ring-blue-500/40 ${className}`}>
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 shrink-0 text-zinc-500" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" />
      </svg>
      <span aria-hidden="true">{LANGUAGES.find((l) => l.code === lang)?.label}</span>
      <svg viewBox="0 0 24 24" className="w-3 h-3 ml-auto text-zinc-500" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      <select
        data-testid="language-select"
        aria-label={t('language.label')}
        value={lang}
        onChange={(e) => void change(e.target.value)}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
      >
        {LANGUAGES.map((l) => (
          <option key={l.code} value={l.code} lang={l.code} style={{ color: '#000', background: '#fff' }}>{l.label}</option>
        ))}
      </select>
    </label>
  );
}
