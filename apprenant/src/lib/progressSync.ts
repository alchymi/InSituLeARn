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
export async function pullProgress(experienceId: string, slug: string, totalSpots: number): Promise<ProgressState | null> {
  if (!loadCard()) return null;
  const card = await ensureLearner();
  const remote = await fetchRecord(card.id, experienceId);
  if (!remote) return null;
  const local = loadProgress(slug);
  const discovered = merge(local.discovered, remote.discovered ?? []);
  const merged: ProgressState = {
    discovered,
    completedAt: local.completedAt || remote.completedAt || (discovered.length >= totalSpots ? new Date().toISOString() : undefined),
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
    const body = { discovered, completedAt: local.completedAt || remote?.completedAt || null };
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
