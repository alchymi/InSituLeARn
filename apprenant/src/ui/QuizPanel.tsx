import { useEffect, useState } from 'react';
import { fetchSpotQuiz, submitAttempt, type AttemptResult, type PublicQuiz } from '../lib/quiz';
import { loadProgress, recordQuizResult } from '../lib/progress';
import { Button, Spinner } from '.';

type Step =
  | { kind: 'loading' }
  | { kind: 'none' }
  | { kind: 'error'; message: string }
  | { kind: 'intro' }
  | { kind: 'question'; index: number }
  | { kind: 'submitting' }
  | { kind: 'result'; result: AttemptResult };

/**
 * Quiz at the bottom of a spot sheet. Questions come without answers; the server grades
 * the attempt (and stores it on the learner card), then returns the corrections.
 */
export function QuizPanel({ spotId, slug, onResult }: { spotId: string; slug: string; onResult?: () => void }) {
  const [quiz, setQuiz] = useState<PublicQuiz | null>(null);
  const [step, setStep] = useState<Step>({ kind: 'loading' });
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const best = loadProgress(slug).quizzes?.[spotId];

  useEffect(() => {
    let cancelled = false;
    fetchSpotQuiz(spotId)
      .then((q) => {
        if (cancelled) return;
        setQuiz(q);
        setStep(q && q.questions.length > 0 ? { kind: 'intro' } : { kind: 'none' });
      })
      .catch(() => { if (!cancelled) setStep({ kind: 'none' }); }); // offline / no quiz: just hide
    return () => { cancelled = true; };
  }, [spotId]);

  if (step.kind === 'loading' || step.kind === 'none' || !quiz) return null;

  const total = quiz.questions.length;

  function toggle(questionId: string, choiceId: string, multiple: boolean) {
    setAnswers((prev) => {
      const current = prev[questionId] ?? [];
      const next = multiple
        ? current.includes(choiceId) ? current.filter((c) => c !== choiceId) : [...current, choiceId]
        : [choiceId];
      return { ...prev, [questionId]: next };
    });
  }

  async function submit() {
    setStep({ kind: 'submitting' });
    try {
      const result = await submitAttempt(quiz!.id, answers);
      recordQuizResult(slug, spotId, { percent: result.attempt.percent, passed: result.attempt.passed, at: result.attempt.created });
      setStep({ kind: 'result', result });
      onResult?.();
    } catch (err) {
      setStep({ kind: 'error', message: (err as Error).message || 'Envoi impossible — vérifie ta connexion.' });
    }
  }

  function restart() {
    setAnswers({});
    setStep({ kind: 'question', index: 0 });
  }

  return (
    <section className="rounded-3xl border border-blue-500/25 bg-blue-500/[0.06] p-5" data-testid="quiz-panel" aria-label="Quiz">
      <div className="flex items-center gap-2 mb-1">
        <span className="text-[10px] uppercase tracking-wider text-blue-300 font-semibold">Quiz</span>
        <span className="text-[10px] text-zinc-500">· {total} question{total > 1 ? 's' : ''}</span>
        <span data-testid="quiz-requirement"
              className={`ml-auto text-[10px] font-medium px-2 py-0.5 rounded-full border ${
                quiz.required ? 'border-amber-400/40 bg-amber-400/10 text-amber-300' : 'border-white/10 bg-white/[0.04] text-zinc-400'
              }`}>
          {quiz.required ? 'Obligatoire' : 'Facultatif'}
        </span>
      </div>

      {step.kind === 'intro' && (
        <>
          <h3 className="text-[17px] font-semibold text-white heading-tight">{quiz.title || 'Vérifie ce que tu as retenu'}</h3>
          {quiz.intro && <p className="mt-2 text-[14px] text-zinc-300 leading-relaxed whitespace-pre-line">{quiz.intro}</p>}
          {best && (
            <p className={`mt-3 text-[12px] ${best.passed ? 'text-emerald-400' : 'text-amber-300'}`} data-testid="quiz-best">
              Meilleur score : {best.percent} %{best.passed ? ' · validé' : ''}
            </p>
          )}
          <Button className="w-full mt-4" onClick={restart}>{best ? 'Refaire le quiz' : 'Commencer le quiz'}</Button>
        </>
      )}

      {step.kind === 'question' && (() => {
        const q = quiz.questions[step.index];
        const picked = answers[q.id] ?? [];
        const last = step.index === total - 1;
        return (
          <div>
            <div className="h-1 rounded-full bg-white/10 overflow-hidden mb-4 mt-2">
              <div className="h-full bg-blue-500 transition-all" style={{ width: `${((step.index + 1) / total) * 100}%` }} />
            </div>
            <p className="text-[11px] text-zinc-500">Question {step.index + 1} / {total}</p>
            <h3 className="mt-1 text-[16px] font-semibold text-white leading-snug">{q.text}</h3>
            {q.multiple && <p className="mt-1 text-[11px] text-blue-300">Plusieurs réponses possibles</p>}
            <div className="mt-4 space-y-2" role={q.multiple ? 'group' : 'radiogroup'} aria-label={q.text}>
              {q.choices.map((c) => {
                const on = picked.includes(c.id);
                return (
                  <button key={c.id} type="button"
                          role={q.multiple ? 'checkbox' : 'radio'} aria-checked={on}
                          onClick={() => toggle(q.id, c.id, q.multiple)}
                          className={`w-full min-h-12 px-4 py-3 rounded-2xl border text-left text-[14px] flex items-center gap-3 transition-colors ${
                            on ? 'border-blue-400 bg-blue-500/20 text-white' : 'border-white/10 bg-white/[0.03] text-zinc-200'
                          }`}>
                    <span className={`w-5 h-5 shrink-0 border-2 flex items-center justify-center ${q.multiple ? 'rounded-md' : 'rounded-full'} ${on ? 'border-blue-400 bg-blue-500' : 'border-white/30'}`}>
                      {on && <svg viewBox="0 0 24 24" className="w-3 h-3 text-accent-fg" fill="none" stroke="currentColor" strokeWidth="4"><polyline points="20 6 9 17 4 12" /></svg>}
                    </span>
                    {c.text}
                  </button>
                );
              })}
            </div>
            <div className="mt-5 flex gap-2">
              {step.index > 0 && (
                <Button variant="secondary" onClick={() => setStep({ kind: 'question', index: step.index - 1 })}>Précédente</Button>
              )}
              <Button className="flex-1" disabled={picked.length === 0}
                      onClick={() => (last ? submit() : setStep({ kind: 'question', index: step.index + 1 }))}>
                {last ? 'Valider mes réponses' : 'Question suivante'}
              </Button>
            </div>
          </div>
        );
      })()}

      {step.kind === 'submitting' && (
        <div className="py-8 flex items-center justify-center gap-2 text-zinc-400 text-[13px]">
          <Spinner className="w-4 h-4" /> Correction…
        </div>
      )}

      {step.kind === 'error' && (
        <div className="py-4">
          <p className="text-[13px] text-red-300" role="alert">{step.message}</p>
          <Button className="w-full mt-3" variant="secondary" onClick={submit}>Réessayer</Button>
        </div>
      )}

      {step.kind === 'result' && (() => {
        const { attempt, results } = step.result;
        return (
          <div data-testid="quiz-result">
            <div className="flex items-baseline gap-2 mt-2">
              <span className={`text-[40px] font-semibold heading-tighter ${attempt.passed ? 'text-emerald-400' : 'text-amber-300'}`}>{attempt.percent} %</span>
              <span className="text-[13px] text-zinc-400">{attempt.score} / {attempt.maxScore} bonne{attempt.score > 1 ? 's' : ''} réponse{attempt.score > 1 ? 's' : ''}</span>
            </div>
            <p className="text-[14px] text-white font-medium">
              {attempt.passed ? 'Quiz validé, bravo !' : `Pas encore : il faut ${quiz.passPercent} % pour valider.`}
            </p>
            <ol className="mt-4 space-y-3">
              {quiz.questions.map((q) => {
                const r = results.find((x) => x.questionId === q.id);
                const correctTexts = q.choices.filter((c) => r?.correctChoiceIds.includes(c.id)).map((c) => c.text);
                return (
                  <li key={q.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
                    <p className="text-[13px] text-white flex gap-2">
                      <span className={r?.correct ? 'text-emerald-400' : 'text-red-400'} aria-label={r?.correct ? 'juste' : 'faux'}>{r?.correct ? '✓' : '✗'}</span>
                      {q.text}
                    </p>
                    {!r?.correct && <p className="mt-1 text-[12px] text-zinc-400">Réponse attendue : {correctTexts.join(', ')}</p>}
                    {r?.explanation && <p className="mt-1 text-[12px] text-zinc-500 italic">{r.explanation}</p>}
                  </li>
                );
              })}
            </ol>
            <Button variant="secondary" className="w-full mt-4" onClick={restart}>Recommencer</Button>
          </div>
        );
      })()}
    </section>
  );
}
