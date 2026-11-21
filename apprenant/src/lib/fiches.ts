import { pb, type ArContentRecord, type ExperienceRecord, type TargetRecord } from './pb';
import { ensureLearner } from './learner';

/**
 * The learner's collection across quests: info sheets ("fiches") of the spots they discovered,
 * read from their server-side progress (learner_progress) — so it follows the card to any device.
 */

export interface CollectedFiche {
  spotId: string;
  spotName: string;
  items: number;
}

export interface FicheGroup {
  questId: string;
  questTitle: string;
  slug: string;
  fiches: CollectedFiche[];
}

type ProgressWithQuest = { experience: string; discovered: string[] | null; expand?: { experience?: ExperienceRecord } };
type FicheItem = ArContentRecord & { expand?: { target?: TargetRecord } };

export async function loadCollectedFiches(): Promise<FicheGroup[]> {
  const card = await ensureLearner();
  const progress = await pb.collection('learner_progress').getFullList<ProgressWithQuest>({
    filter: pb.filter('learner = {:l}', { l: card.id }),
    expand: 'experience', // only published + public quests expand (their view rule)
    sort: '-updated',
  });
  const quests = progress.filter((p) => p.expand?.experience && (p.discovered ?? []).length > 0);
  if (quests.length === 0) return [];

  const params: Record<string, string> = {};
  const anyQuest = quests.map((p, i) => { params[`e${i}`] = p.experience; return `experience = {:e${i}}`; }).join(' || ');
  const items = await pb.collection('ar_contents').getFullList<FicheItem>({
    filter: pb.filter(`placement = "fiche" && isVisible = true && target.isActive = true && (${anyQuest})`, params),
    expand: 'target',
  });

  const groups: FicheGroup[] = [];
  for (const p of quests) {
    const quest = p.expand!.experience!;
    const found = new Set(p.discovered ?? []);
    const bySpot = new Map<string, CollectedFiche>();
    for (const item of items) {
      if (item.experience !== quest.id || !found.has(item.target)) continue;
      const entry = bySpot.get(item.target) ?? { spotId: item.target, spotName: item.expand?.target?.name ?? 'Spot', items: 0 };
      entry.items++;
      bySpot.set(item.target, entry);
    }
    if (bySpot.size > 0) groups.push({ questId: quest.id, questTitle: quest.title, slug: quest.slug, fiches: [...bySpot.values()] });
  }
  return groups;
}
