/**
 * Learner-side templates (themes) + per-quest branding.
 *
 * Adding a template = adding an entry to THEMES (no migration: `experiences.theme` is a
 * free text id; unknown ids fall back to the default). The learner app maps its Tailwind
 * colours to CSS variables (see tailwind.config.js), so applying a theme is just setting
 * those variables on the page root.
 *
 * ⚠ Duplicated in editor/src/lib/themes.ts (picker + preview) — keep both copies in sync.
 */
import { i18n } from '../i18n';

export interface ThemeDef {
  id: string;
  name: string;
  description: string;
  /** Light themes: camera views and media overlays still use the dark palette. */
  light: boolean;
  /** Body font. */
  font: ThemeFont;
  /** Display font for the big titles (quest title, score); body font otherwise. */
  displayFont?: ThemeFont;
  /** Flat look: no decorative gradients (background glow, progress bar). */
  flat?: boolean;
  colors: {
    bg: string;
    surface: string;
    elevated: string;
    /** Main text */
    fg: string;
    /** Secondary text */
    fg2: string;
    muted: string;
    muted2: string;
    muted3: string;
    accent: string;
  };
}

export type ThemeFont = 'Inter' | 'Nunito' | 'PT Sans' | 'Bebas Neue';

const FONT_STACKS: Record<ThemeFont, string> = {
  Inter: "'Inter', system-ui, -apple-system, sans-serif",
  Nunito: "'Nunito', 'Inter', system-ui, sans-serif",
  'PT Sans': "'PT Sans', 'Inter', system-ui, sans-serif",
  'Bebas Neue': "'Bebas Neue', 'PT Sans', Impact, 'Arial Narrow', sans-serif",
};

/** Google Fonts families (OFL) — Inter is already loaded by index.html. */
const FONT_QUERY: Partial<Record<ThemeFont, string>> = {
  Nunito: 'family=Nunito:wght@400;600;700;800',
  'PT Sans': 'family=PT+Sans:ital,wght@0,400;0,700;1,400',
  'Bebas Neue': 'family=Bebas+Neue',
};

export function fontStack(font: ThemeFont): string {
  return FONT_STACKS[font];
}

/** Stylesheet URL for the template's web fonts, or null when it only uses Inter. */
export function themeFontsHref(def: ThemeDef): string | null {
  const families = [def.font, def.displayFont].filter((f): f is ThemeFont => !!f && !!FONT_QUERY[f]);
  if (families.length === 0) return null;
  return `https://fonts.googleapis.com/css2?${[...new Set(families)].map((f) => FONT_QUERY[f]).join('&')}&display=swap`;
}

export const DEFAULT_THEME = 'nuit';

export const THEMES: ThemeDef[] = [
  {
    id: 'nuit', name: 'Nuit', description: 'Sombre et sobre — le thème d’origine.', light: false, font: 'Inter',
    colors: { bg: '#09090B', surface: '#111114', elevated: '#18181B', fg: '#FFFFFF', fg2: '#D4D4D8', muted: '#A1A1AA', muted2: '#71717A', muted3: '#52525B', accent: '#3B82F6' },
  },
  {
    id: 'clair', name: 'Clair institutionnel', description: 'Fond clair, lisible en plein jour.', light: true, font: 'Inter',
    colors: { bg: '#F8FAFC', surface: '#FFFFFF', elevated: '#F1F5F9', fg: '#0F172A', fg2: '#334155', muted: '#475569', muted2: '#64748B', muted3: '#94A3B8', accent: '#2563EB' },
  },
  {
    id: 'atelier', name: 'Atelier', description: 'Graphite et jaune sécurité — industrie, maintenance.', light: false, font: 'Inter',
    colors: { bg: '#121212', surface: '#1A1A1A', elevated: '#222222', fg: '#FAFAFA', fg2: '#D6D3D1', muted: '#A8A29E', muted2: '#78716C', muted3: '#57534E', accent: '#F59E0B' },
  },
  {
    id: 'foret', name: 'Forêt', description: 'Verts profonds — nature, environnement, patrimoine.', light: false, font: 'Inter',
    colors: { bg: '#0A120E', surface: '#0F1A14', elevated: '#16241C', fg: '#F0FDF4', fg2: '#D1E7D8', muted: '#9FB8A8', muted2: '#6E8A78', muted3: '#4B6455', accent: '#22C55E' },
  },
  {
    id: 'ocean', name: 'Océan', description: 'Bleu-vert profond — sciences, musées.', light: false, font: 'Inter',
    colors: { bg: '#061219', surface: '#0A1A23', elevated: '#10242F', fg: '#ECFEFF', fg2: '#CFE8EE', muted: '#94B8C2', muted2: '#648793', muted3: '#46646E', accent: '#06B6D4' },
  },
  {
    id: 'ludique', name: 'Ludique', description: 'Violet et typographie arrondie — jeunes publics.', light: false, font: 'Nunito',
    colors: { bg: '#140B1F', surface: '#1C1029', elevated: '#251636', fg: '#FDF4FF', fg2: '#EBD9F2', muted: '#BBA3C7', muted2: '#8B7399', muted3: '#644F72', accent: '#D946EF' },
  },
  {
    // From the LIST style pack (list.lu, 2026-11-21): white, black text, #111827 actions,
    // greys 100/200/500/600, PT Sans + Bebas Neue titles, flat (no gradients).
    id: 'list', name: 'LIST', description: 'Blanc et encre, titres Bebas Neue — charte du LIST.', light: true,
    font: 'PT Sans', displayFont: 'Bebas Neue', flat: true,
    colors: { bg: '#FFFFFF', surface: '#F9F9F9', elevated: '#E9E9E9', fg: '#000000', fg2: '#111827', muted: '#5D606D', muted2: '#787878', muted3: '#AFAFAF', accent: '#111827' },
  },
];

/** Translated name / description of a template (locales `themes.<id>.*`, French text as fallback). */
export const themeName = (def: ThemeDef): string => i18n.t(`themes.${def.id}.name` as never, { defaultValue: def.name }) as string;
export const themeDescription = (def: ThemeDef): string =>
  i18n.t(`themes.${def.id}.description` as never, { defaultValue: def.description }) as string;

export function getTheme(id?: string | null): ThemeDef {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

export const HEX_RE = /^#[0-9a-fA-F]{6}$/;

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(hex: string, target: string, amount: number): string {
  const a = hexToRgb(hex);
  const b = hexToRgb(target);
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * amount));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** WCAG relative luminance. */
function luminance(hex: string) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Text colour on the accent: white as long as it reaches 3:1 (WCAG, large text / UI
 * components — keeps the classic white-on-blue buttons), near-black otherwise
 * (amber, green, cyan… accents).
 */
export function readableOn(hex: string): string {
  const contrastWithWhite = 1.05 / (luminance(hex) + 0.05);
  return contrastWithWhite >= 3 ? '#FFFFFF' : '#0B0B0F';
}

export interface ResolvedTheme {
  def: ThemeDef;
  accent: string;
  accentFg: string;
  /** CSS custom properties ("r g b" triplets) for the learner app. */
  vars: Record<string, string>;
}

const rgb = (hex: string) => hexToRgb(hex).join(' ');

/** Theme preset + optional brand colour (replaces the accent). */
export function resolveTheme(themeId?: string | null, brandColor?: string | null): ResolvedTheme {
  const def = getTheme(themeId);
  const accent = brandColor && HEX_RE.test(brandColor) ? brandColor : def.colors.accent;
  const c = def.colors;
  return {
    def,
    accent,
    accentFg: readableOn(accent),
    vars: {
      '--t-bg': rgb(c.bg),
      '--t-surface': rgb(c.surface),
      '--t-elevated': rgb(c.elevated),
      '--t-fg': rgb(c.fg),
      '--t-fg-2': rgb(c.fg2),
      '--t-muted': rgb(c.muted),
      '--t-muted-2': rgb(c.muted2),
      '--t-muted-3': rgb(c.muted3),
      '--t-accent': rgb(accent),
      '--t-accent-soft': rgb(def.light ? mix(accent, '#000000', 0.15) : mix(accent, '#FFFFFF', 0.3)),
      '--t-accent-strong': rgb(mix(accent, '#000000', 0.18)),
      '--t-accent-fg': rgb(readableOn(accent)),
      '--t-font': FONT_STACKS[def.font],
      '--t-font-display': FONT_STACKS[def.displayFont ?? def.font],
    },
  };
}
