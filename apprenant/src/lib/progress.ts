export interface QuizResult {
  percent: number;
  passed: boolean;
  at: string;
}

export interface ProgressState {
  discovered: string[]; // target IDs
  completedAt?: string;
  /** Best quiz result per spot id. */
  quizzes?: Record<string, QuizResult>;
}

const KEY_PREFIX = 'insitu:progress:';

export function loadProgress(slug: string): ProgressState {
  try {
    const raw = localStorage.getItem(KEY_PREFIX + slug);
    if (!raw) return { discovered: [] };
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.discovered)) return { discovered: [] };
    return parsed as ProgressState;
  } catch {
    return { discovered: [] };
  }
}

export function saveProgress(slug: string, state: ProgressState) {
  try {
    localStorage.setItem(KEY_PREFIX + slug, JSON.stringify(state));
  } catch { /* quota / private mode */ }
}

export function markDiscovered(slug: string, targetId: string): ProgressState {
  const current = loadProgress(slug);
  if (current.discovered.includes(targetId)) return current;
  const next: ProgressState = {
    ...current,
    discovered: [...current.discovered, targetId],
  };
  saveProgress(slug, next);
  return next;
}

/**
 * A quest is complete when every active spot is discovered and every REQUIRED quiz is passed
 * (optional quizzes never block completion).
 */
export function isQuestComplete(state: ProgressState, spotIds: string[], requiredQuizSpots: string[]): boolean {
  if (spotIds.length === 0) return false;
  const found = new Set(state.discovered);
  return spotIds.every((id) => found.has(id)) && requiredQuizSpots.every((id) => state.quizzes?.[id]?.passed);
}

/** Stamp `completedAt` the first time the quest is complete. Returns the new state, or null if unchanged. */
export function stampCompletion(slug: string, spotIds: string[], requiredQuizSpots: string[]): ProgressState | null {
  const current = loadProgress(slug);
  if (current.completedAt || !isQuestComplete(current, spotIds, requiredQuizSpots)) return null;
  const next = { ...current, completedAt: new Date().toISOString() };
  saveProgress(slug, next);
  return next;
}

export function resetProgress(slug: string) {
  try { localStorage.removeItem(KEY_PREFIX + slug); } catch { /* ignore */ }
}

/** Deterministic hue triplet derived from a target id for locked slot pattern. */
export function targetHues(targetId: string): { h1: number; h2: number; h3: number; rot: number } {
  let h = 0;
  for (let i = 0; i < targetId.length; i++) h = (h * 31 + targetId.charCodeAt(i)) >>> 0;
  return {
    h1: h % 360,
    h2: (h * 7) % 360,
    h3: (h * 13) % 360,
    rot: (h * 17) % 360,
  };
}

/** Keep the best result per spot (a retake never lowers the recorded score). */
export function recordQuizResult(slug: string, spotId: string, result: QuizResult): ProgressState {
  const current = loadProgress(slug);
  const prev = current.quizzes?.[spotId];
  const better = !prev || result.percent > prev.percent || (result.passed && !prev.passed);
  if (!better) return current;
  const next: ProgressState = { ...current, quizzes: { ...current.quizzes, [spotId]: result } };
  saveProgress(slug, next);
  return next;
}
