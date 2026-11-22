import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { pb, type ExperienceRecord, type TargetRecord } from '../lib/pb';
import { Spinner } from '../ui';

/**
 * Stable URLs printed in QR codes — they survive a slug rename.
 *   /s/:spotId  → /e/<slug>?spot=<spotId>
 *   /q/:questId → /e/<slug>
 */
export function SpotRedirect() {
  const { spotId } = useParams<{ spotId: string }>();
  return (
    <Resolver
      resolve={async () => {
        const spot = await pb.collection('targets').getOne<TargetRecord & { expand?: { experience?: ExperienceRecord } }>(
          spotId!, { expand: 'experience' }
        );
        const slug = spot.expand?.experience?.slug;
        if (!slug) throw new Error('not found');
        return `/e/${encodeURIComponent(slug)}?spot=${spot.id}`;
      }}
    />
  );
}

export function QuestRedirect() {
  const { questId } = useParams<{ questId: string }>();
  return (
    <Resolver
      resolve={async () => {
        const exp = await pb.collection('experiences').getOne<ExperienceRecord>(questId!);
        return `/e/${encodeURIComponent(exp.slug)}`;
      }}
    />
  );
}

function Resolver({ resolve }: { resolve: () => Promise<string> }) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    resolve()
      .then((to) => { if (!cancelled) navigate(to, { replace: true }); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="h-full flex flex-col items-center justify-center p-8 text-center bg-base">
      {failed ? (
        <>
          <p className="text-[16px] font-semibold">{t('redirect.unknownQr')}</p>
          <p className="mt-2 max-w-sm text-[13px] text-zinc-400">{t('redirect.unknownQrText')}</p>
        </>
      ) : (
        <Spinner className="w-7 h-7 text-blue-400" />
      )}
    </div>
  );
}
