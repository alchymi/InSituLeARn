const v = (name) => `rgb(var(--t-${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--t-font)'],
        mono: ['JetBrains Mono', 'ui-monospace', 'monospace'],
      },
      // Themable palette (src/lib/themes.ts). The UI was written for a dark theme with
      // white / zinc text and blue accents: those names now resolve to CSS variables, so a
      // quest's template restyles every screen without touching the components.
      // Defaults (= "nuit" theme) live in src/index.css; `.theme-dark` re-applies them
      // where the UI sits on the camera feed.
      colors: {
        base: v('bg'),
        surface: v('surface'),
        elevated: v('elevated'),
        white: v('fg'),
        zinc: { 100: v('fg'), 200: v('fg-2'), 300: v('fg-2'), 400: v('muted'), 500: v('muted-2'), 600: v('muted-3'), 700: v('muted-3') },
        blue: { 300: v('accent-soft'), 400: v('accent-soft'), 500: v('accent'), 600: v('accent-strong') },
        accent: { DEFAULT: v('accent'), fg: v('accent-fg') },
      },
      letterSpacing: {
        tight2: '-0.02em',
        tight3: '-0.03em',
      },
      boxShadow: {
        cta: 'inset 0 1px 0 rgba(255,255,255,0.15), 0 1px 2px rgba(0,0,0,0.3), 0 8px 24px rgb(var(--t-accent) / 0.18)',
      },
      animation: {
        'dot-pulse': 'dotPulse 1.6s ease-out infinite',
        'vf-pulse': 'vfPulse 2s ease-in-out infinite',
        'unlock': 'unlock 500ms cubic-bezier(0.16, 1, 0.3, 1)',
      },
      keyframes: {
        dotPulse: {
          '0%, 100%': { boxShadow: '0 0 0 0 rgba(16,185,129,0.5)' },
          '50%': { boxShadow: '0 0 0 6px rgba(16,185,129,0)' },
        },
        vfPulse: {
          '0%, 100%': { opacity: '0.55' },
          '50%': { opacity: '1' },
        },
        unlock: {
          '0%': { opacity: '0', transform: 'scale(0.92)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
      },
    },
  },
  plugins: [],
};
