import 'i18next';
import type fr from './locales/fr.json';

// Type-checked keys: t('unknown.key') fails `tsc` (French is the reference file).
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation';
    resources: { translation: typeof fr };
    returnNull: false;
  }
}
