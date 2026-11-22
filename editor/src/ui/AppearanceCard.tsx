import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { pb, pbFileUrl } from '../lib/pb';
import { DEFAULT_THEME, HEX_RE, THEMES, fontStack, resolveTheme, themeDescription, themeFontsHref, themeName, type ResolvedTheme } from '../lib/themes';
import type { ExperienceRecord } from '../types';
import { Button, Card, Input, Label } from './index';

/**
 * Learner-side template + branding of a quest, with a live phone preview.
 * Every change is saved immediately (the learner app reads it on next load).
 */
export function AppearanceCard({ quest }: { quest: ExperienceRecord }) {
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const [themeId, setThemeId] = useState(quest.theme || DEFAULT_THEME);
  const [brandColor, setBrandColor] = useState(quest.brandColor || '');
  const [brandName, setBrandName] = useState(quest.brandName || '');
  const [error, setError] = useState<string | null>(null);
  const colorTimer = useRef<number>();

  useEffect(() => () => window.clearTimeout(colorTimer.current), []);

  async function save(patch: Partial<ExperienceRecord> | FormData) {
    setError(null);
    try {
      await pb.collection('experiences').update(quest.id, patch);
      await queryClient.invalidateQueries({ queryKey: ['experience', quest.id] });
    } catch (err) {
      setError((err as Error).message || t('common.saveFailed'));
    }
  }

  function pickColor(value: string) {
    setBrandColor(value);
    window.clearTimeout(colorTimer.current);
    if (value === '' || HEX_RE.test(value)) {
      colorTimer.current = window.setTimeout(() => save({ brandColor: value }), 400);
    }
  }

  async function uploadLogo(file: File | null) {
    const form = new FormData();
    form.append('logo', file ?? '');
    await save(form);
  }

  const theme = resolveTheme(themeId, brandColor);
  const logoUrl = quest.logo ? pbFileUrl(quest, quest.logo) : '';

  return (
    <Card data-testid="appearance-card">
      <div className="flex flex-col lg:flex-row gap-8">
        <div className="flex-1 space-y-5 min-w-0">
          <div>
            <h2 className="text-[15px] font-semibold heading-tight">{t('appearance.title')}</h2>
            <p className="text-[12px] text-zinc-500 mt-1">{t('appearance.subtitle')}</p>
          </div>

          <div>
            <Label>{t('appearance.theme')}</Label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2" role="radiogroup" aria-label={t('appearance.theme')}>
              {THEMES.map((th) => {
                const on = th.id === themeId;
                return (
                  <button key={th.id} type="button" role="radio" aria-checked={on} aria-label={themeName(th)} title={themeDescription(th)}
                          onClick={() => { setThemeId(th.id); save({ theme: th.id }); }}
                          className={`text-left rounded-xl border p-2.5 transition-colors ${on ? 'border-blue-500/70 bg-blue-500/[0.08]' : 'border-white/[0.08] hover:border-white/20'}`}>
                    <div className="h-9 rounded-md flex items-end gap-1 p-1.5" style={{ background: th.colors.bg, border: `1px solid ${th.colors.elevated}` }}>
                      <span className="h-2 w-8 rounded-full" style={{ background: th.colors.fg, opacity: 0.85 }} />
                      <span className="h-2 w-4 rounded-full ml-auto" style={{ background: th.colors.accent }} />
                    </div>
                    <p className="mt-1.5 text-[12px] font-medium truncate">{themeName(th)}</p>
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-[11px] text-zinc-500">{themeDescription(theme.def)}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="brand-color">{t('appearance.brandColor')}</Label>
              <div className="flex items-center gap-2">
                <input type="color" aria-label={t('appearance.pickColor')} value={HEX_RE.test(brandColor) ? brandColor : theme.def.colors.accent}
                       onChange={(e) => pickColor(e.target.value)} className="h-10 w-12 rounded-lg bg-transparent border border-white/10 cursor-pointer" />
                <Input id="brand-color" value={brandColor} placeholder={theme.def.colors.accent} maxLength={7} className="font-mono"
                       onChange={(e) => pickColor(e.target.value.trim())} invalid={brandColor !== '' && !HEX_RE.test(brandColor)} />
              </div>
              {brandColor ? (
                <button type="button" className="mt-1.5 text-[11px] text-zinc-500 hover:text-zinc-300" onClick={() => pickColor('')}>
                  {t('appearance.resetColor')}
                </button>
              ) : (
                <p className="mt-1.5 text-[11px] text-zinc-500">{t('appearance.emptyColorHint')}</p>
              )}
            </div>
            <div>
              <Label htmlFor="brand-name">{t('appearance.brandName')}</Label>
              <Input id="brand-name" value={brandName} maxLength={80} placeholder={t('appearance.brandNamePlaceholder')}
                     onChange={(e) => setBrandName(e.target.value)}
                     onBlur={() => { if (brandName !== (quest.brandName || '')) save({ brandName: brandName.trim() }); }} />
            </div>
          </div>

          <div>
            <Label htmlFor="brand-logo">{t('appearance.logo')}</Label>
            <div className="flex items-center gap-3">
              {logoUrl && <img src={logoUrl} alt={t('appearance.logoAlt')} className="h-10 max-w-[120px] object-contain rounded bg-white/[0.04] p-1" />}
              <input id="brand-logo" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml"
                     onChange={(e) => uploadLogo(e.target.files?.[0] ?? null)}
                     className="block flex-1 text-[12px] text-zinc-400 file:mr-3 file:h-9 file:px-3 file:rounded-md file:border file:border-white/10 file:bg-white/[0.04] file:text-zinc-200 file:text-[12px] file:font-medium file:cursor-pointer hover:file:bg-white/[0.08]" />
              {logoUrl && <Button type="button" variant="ghost" size="sm" onClick={() => uploadLogo(null)}>{t('common.remove')}</Button>}
            </div>
          </div>

          {error && <p className="text-[12px] text-red-300" role="alert">{error}</p>}
        </div>

        <PhonePreview theme={theme} title={quest.title} brandName={brandName} logoUrl={logoUrl} />
      </div>
    </Card>
  );
}

/** Miniature of the learner landing screen, drawn with the resolved theme colours. */
function PhonePreview({ theme, title, brandName, logoUrl }: { theme: ResolvedTheme; title: string; brandName: string; logoUrl: string }) {
  const { t } = useTranslation();
  const c = theme.def.colors;
  const { def } = theme;
  // Load the template's web fonts so the preview matches the learner app
  useEffect(() => {
    const href = themeFontsHref(def);
    if (!href || document.querySelector(`link[data-theme-fonts="${def.id}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.dataset.themeFonts = def.id;
    document.head.appendChild(link);
  }, [def]);
  return (
    <div className="shrink-0 self-center" data-testid="theme-preview" data-accent={theme.accent}>
      <div className="w-[200px] h-[400px] rounded-[28px] border-[6px] border-zinc-800 overflow-hidden flex flex-col"
           style={{ background: def.flat ? c.bg : `radial-gradient(circle at 50% 22%, ${theme.accent}33, transparent 55%), ${c.bg}`, color: c.fg,
                    fontFamily: fontStack(def.font) }}>
        <div className="px-3 pt-4 flex items-center gap-1.5 h-9">
          {logoUrl && <img src={logoUrl} alt="" className="h-5 max-w-[60px] object-contain" />}
          <span className="text-[9px] font-semibold truncate" style={{ color: c.fg2 }}>{brandName || 'In Situ AR'}</span>
        </div>
        <div className="px-3 flex-1">
          <p className={`mt-2 leading-tight ${def.displayFont ? 'text-[20px] tracking-wide' : 'text-[17px] font-semibold'}`}
             style={def.displayFont ? { fontFamily: fontStack(def.displayFont) } : undefined} data-testid="preview-title">{title}</p>
          <div className="mt-3 h-[3px] rounded-full overflow-hidden" style={{ background: `${c.fg}14` }}>
            <div className="h-full w-1/3" style={{ background: theme.accent }} />
          </div>
          <p className="mt-1.5 text-[8px]" style={{ color: c.muted }}>{t('appearance.previewProgress')}</p>
          <div className="mt-3 grid grid-cols-3 gap-1.5">
            {[0, 1, 2].map((i) => (
              <div key={i} className="aspect-square rounded-lg" style={{ background: i === 0 ? `${theme.accent}55` : c.elevated }} />
            ))}
          </div>
        </div>
        <div className="p-3">
          <div className="h-8 rounded-xl flex items-center justify-center text-[10px] font-semibold" style={{ background: theme.accent, color: theme.accentFg }}>
            {t('appearance.previewScan')}
          </div>
        </div>
      </div>
      <p className="mt-2 text-center text-[10px] text-zinc-500">{t('appearance.previewLabel')}</p>
    </div>
  );
}
