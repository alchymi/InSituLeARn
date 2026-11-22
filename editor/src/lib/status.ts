import { i18n } from '../i18n';
import type { ExperienceStatus } from '../types';

/** Displayed quest status (locales `questStatus.*`; the French text is the stored value itself). */
export const statusLabel = (status: ExperienceStatus | string): string =>
  i18n.t(`questStatus.${status}` as never, { defaultValue: status }) as string;
