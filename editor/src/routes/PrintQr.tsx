import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { pb } from '../lib/pb';
import { getConfig } from '../lib/config';
import { questUrl, spotKind, spotUrl } from '../lib/spots';
import type { ExperienceRecord, TargetRecord } from '../types';
import { QrCode } from '../ui/QrCode';
import { Spinner } from '../ui';

/**
 * Printable sheet: the quest QR + one card per QR spot (name + short instruction).
 * Rendered outside the AppShell, white background, cards don't break across pages.
 */
export default function PrintQrPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const publicAppUrl = getConfig('PUBLIC_APP_URL', '');

  const { data, isLoading } = useQuery({
    queryKey: ['print-qr', id],
    queryFn: async () => {
      const [quest, targets] = await Promise.all([
        pb.collection('experiences').getOne<ExperienceRecord>(id!),
        pb.collection('targets').getFullList<TargetRecord>({
          filter: pb.filter('experience = {:id}', { id }),
          sort: 'order,created',
        }),
      ]);
      return { quest, spots: targets.filter((s) => spotKind(s) === 'qr') };
    },
    enabled: !!id,
  });

  if (isLoading || !data) {
    return <div className="p-8 flex items-center gap-2 text-zinc-500 text-[13px]"><Spinner className="w-4 h-4" /> {t('common.loading')}</div>;
  }
  const { quest, spots } = data;

  return (
    <div className="min-h-full bg-white text-zinc-900">
      <div className="print:hidden border-b border-zinc-200 px-8 h-14 flex items-center gap-4 bg-zinc-50">
        <Link to={`/quests/${quest.id}`} className="text-[12px] text-zinc-500 hover:text-zinc-900">← {t('common.backToQuest')}</Link>
        <p className="text-[12px] text-zinc-500 flex-1">{t('print.summary', { count: spots.length })}</p>
        <button onClick={() => window.print()} className="h-9 px-4 rounded-lg bg-blue-600 text-white text-[13px] font-medium hover:bg-blue-700">
          {t('print.print')}
        </button>
      </div>

      <div className="p-8 print:p-0 grid grid-cols-2 gap-6 print:gap-4 max-w-4xl mx-auto">
        <PrintCard
          title={quest.title}
          subtitle={t('print.questSubtitle')}
          value={questUrl(publicAppUrl, quest.id)}
          highlight
        />
        {spots.map((s) => (
          <PrintCard
            key={s.id}
            title={s.name}
            subtitle={t('print.spotSubtitle', { quest: quest.title })}
            value={spotUrl(publicAppUrl, s.id)}
          />
        ))}
      </div>
    </div>
  );
}

function PrintCard({ title, subtitle, value, highlight }: { title: string; subtitle: string; value: string; highlight?: boolean }) {
  return (
    <div className={`break-inside-avoid rounded-2xl border-2 ${highlight ? 'border-blue-600' : 'border-zinc-300'} p-6 flex flex-col items-center text-center`}
         data-testid="print-card">
      <QrCode value={value} label={title} size={220} actions={false} />
      <p className="mt-4 text-[18px] font-semibold leading-tight">{title}</p>
      <p className="mt-1 text-[11px] text-zinc-500">{subtitle}</p>
    </div>
  );
}
