import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { loadCard, type LearnerCard } from '../lib/learner';

/** Current learner card of this device, kept in sync with lib/learner.ts events. */
export function useLearnerCard(): LearnerCard | null {
  const [card, setCard] = useState<LearnerCard | null>(() => loadCard());
  useEffect(() => {
    const sync = () => setCard(loadCard());
    window.addEventListener('insitu:learner', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('insitu:learner', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return card;
}

/** Header link to the ID card page. */
export function LearnerChip() {
  const { t } = useTranslation();
  const card = useLearnerCard();
  return (
    <Link to="/carte" data-testid="learner-chip"
          className="h-7 px-2.5 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] text-[11px] text-zinc-300 hover:bg-white/[0.08]">
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="2" y="5" width="20" height="14" rx="2" /><circle cx="8" cy="12" r="2" /><path d="M13 10h5M13 14h3" />
      </svg>
      {card ? <span className="font-mono">{card.code}</span> : t('card.chip')}
    </Link>
  );
}
