import { pb } from './pb';
import { ensureLearner, loadCard } from './learner';
import { loadProgress, saveProgress, type ProgressState } from './progress';

/**
 * Server copy of the local progress, attached to the learner card (`learner_progress`).
 * Local storage stays the source of truth while offline; both sides are merged (union of
 * discovered spots) so nothing is ever lost.
 */

interface ProgressRecord {
  id: string;
  learner: string;
  experience: string;
  discovered: string[] | null;
  completedAt?: string;
}

function merge(a: string[] = [], b: string[] = []) {
  return Array.from(new Set([...a, ...b]));
}

async function fetchRecord(learnerId: string, experienceId: string): Promise<ProgressRecord | null> {
  try {
    return await pb.collection('learner_progress').getFirstListItem<ProgressRecord>(
      pb.filter('learner = {:l} && experience = {:e}', { l: learnerId, e: experienceId })
    );
  } catch {
    return null;
  }
}

/** On quest load: if this device has a card, merge its server progress into the local one. */
export async function pullProgress(experienceId: string, slug: string): Promise<ProgressState | null> {
  if (!loadCard()) return null;
  const card = await ensureLearner();
  const [remote, attempts] = await Promise.all([
    fetchRecord(card.id, experienceId),
    pb.collection('quiz_attempts').getFullList<{ target: string; percent: number; passed: boolean; created: string }>({
      filter: pb.filter('learner = {:l} && experience = {:e}', { l: card.id, e: experienceId }),
      fields: 'target,percent,passed,created',
    }).catch(() => []),
  ]);
  if (!remote && attempts.length === 0) return null;
  const local = loadProgress(slug);
  const discovered = merge(local.discovered, remote?.discovered ?? []);
  // Best quiz result per spot, local and server attempts combined
  const quizzes = { ...local.quizzes };
  for (const a of attempts) {
    const prev = quizzes[a.target];
    if (!prev || a.percent > prev.percent) quizzes[a.target] = { percent: a.percent, passed: a.passed, at: a.created };
  }
  const merged: ProgressState = {
    ...local,
    discovered,
    quizzes,
    // Completion (spots + required quizzes) is stamped by the quest page once quiz info is known.
    completedAt: local.completedAt || remote?.completedAt || undefined,
  };
  saveProgress(slug, merged);
  return merged;
}

const chains = new Map<string, Promise<unknown>>();

/** After an unlock: push the local progress (creates the card on first use). Serialized per quest. */
export function pushProgress(experienceId: string, slug: string): Promise<void> {
  const run = async () => {
    const card = await ensureLearner();
    const local = loadProgress(slug);
    const remote = await fetchRecord(card.id, experienceId);
    const discovered = merge(remote?.discovered ?? [], local.discovered);
    const body = {
      discovered,
      completedAt: local.completedAt || remote?.completedAt || null,
      // Shown to the quest owner on the results page (the code must be ours — checked by the API rule)
      learnerCode: card.code,
      learnerName: card.displayName,
    };
    if (remote) await pb.collection('learner_progress').update(remote.id, body);
    else await pb.collection('learner_progress').create({ ...body, learner: card.id, experience: experienceId });
  };
  const prev = chains.get(experienceId) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(run);
  chains.set(experienceId, next);
  return next;
}

/** "Reset my progress" must also clear the server copy, or the next pull would bring it back. */
export async function resetServerProgress(experienceId: string): Promise<void> {
  if (!loadCard()) return;
  const card = await ensureLearner();
  const remote = await fetchRecord(card.id, experienceId);
  if (remote) await pb.collection('learner_progress').delete(remote.id);
}
