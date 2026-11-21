import { pb } from './pb';
import { ensureLearner } from './learner';

/** Quiz as served to learners (GET /api/insitu/spots/:id/quiz) — no answers inside. */
export interface PublicQuiz {
  id: string;
  spot: string;
  title: string;
  intro: string;
  passPercent: number;
  /** Required quizzes must be passed to complete the quest; optional ones are a bonus. */
  required: boolean;
  questions: Array<{ id: string; text: string; multiple: boolean; choices: Array<{ id: string; text: string }> }>;
}

export interface QuizCorrection {
  questionId: string;
  correct: boolean;
  correctChoiceIds: string[];
  explanation: string;
}

export interface AttemptResult {
  attempt: { id: string; created: string; score: number; maxScore: number; percent: number; passed: boolean };
  results: QuizCorrection[];
}

export async function fetchSpotQuiz(spotId: string): Promise<PublicQuiz | null> {
  const res = await pb.send<{ quiz: PublicQuiz | null }>(`/api/insitu/spots/${encodeURIComponent(spotId)}/quiz`, { method: 'GET' });
  return res.quiz;
}

export interface QuestQuizInfo {
  questionCount: number;
  required: boolean;
}

/** Spots of a quest that have a quiz → { spotId: { questionCount, required } }. */
export async function fetchQuestQuizzes(experienceId: string): Promise<Record<string, QuestQuizInfo>> {
  const res = await pb.send<{ items: Array<{ spot: string; questionCount: number; required?: boolean }> }>(
    `/api/insitu/experiences/${encodeURIComponent(experienceId)}/quizzes`, { method: 'GET' }
  );
  return Object.fromEntries(res.items.map((i) => [i.spot, { questionCount: i.questionCount, required: !!i.required }]));
}

/** Submit answers — graded by the server. Creates the learner card if needed. */
export async function submitAttempt(quizId: string, answers: Record<string, string[]>): Promise<AttemptResult> {
  await ensureLearner();
  return pb.send<AttemptResult>(`/api/insitu/quizzes/${encodeURIComponent(quizId)}/attempts`, {
    method: 'POST',
    body: { answers },
  });
}
