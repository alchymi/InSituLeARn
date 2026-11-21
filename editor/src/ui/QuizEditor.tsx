import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { pb } from '../lib/pb';
import type { QuizChoice, QuizQuestion, QuizRecord } from '../types';
import { Badge, Button, Card, Input, Label, Textarea } from './index';

const rid = () => Math.random().toString(36).slice(2, 8);

function newQuestion(): QuizQuestion {
  return {
    id: rid(),
    text: '',
    multiple: false,
    explanation: '',
    choices: [
      { id: rid(), text: '', correct: true },
      { id: rid(), text: '', correct: false },
    ],
  };
}

interface Draft {
  title: string;
  intro: string;
  passPercent: number;
  isActive: boolean;
  required: boolean;
  questions: QuizQuestion[];
}

function draftOf(q: QuizRecord | null): Draft {
  return {
    title: q?.title ?? '',
    intro: q?.intro ?? '',
    passPercent: q?.passPercent ?? 60,
    isActive: q?.isActive ?? true,
    required: q?.required ?? false,
    questions: q?.questions?.length ? q.questions : [newQuestion()],
  };
}

/** Returns an error message, or null when the quiz can be saved. */
function validate(d: Draft): string | null {
  if (d.questions.length === 0) return 'Ajoute au moins une question.';
  for (const [i, q] of d.questions.entries()) {
    const n = `Question ${i + 1}`;
    if (!q.text.trim()) return `${n} : l'énoncé est vide.`;
    const filled = q.choices.filter((c) => c.text.trim());
    if (filled.length < 2) return `${n} : il faut au moins 2 réponses.`;
    const correct = filled.filter((c) => c.correct).length;
    if (correct === 0) return `${n} : coche au moins une bonne réponse.`;
    if (!q.multiple && correct > 1) return `${n} : une seule bonne réponse, ou active « plusieurs réponses ».`;
  }
  return null;
}

/**
 * Quiz of a spot (one per spot). The answers stay server-side: learners only receive the
 * questions and their attempts are graded by PocketBase (pb_hooks/insitu_quiz.pb.js).
 */
export function QuizEditor({ questId, targetId }: { questId: string; targetId: string }) {
  const queryClient = useQueryClient();
  const { data: quiz, isLoading } = useQuery({
    queryKey: ['quiz', targetId],
    queryFn: async () => {
      try {
        return await pb.collection('quizzes').getFirstListItem<QuizRecord>(pb.filter('target = {:t}', { t: targetId }));
      } catch (err) {
        if ((err as { status?: number }).status === 404) return null;
        throw err;
      }
    },
  });

  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(() => draftOf(null));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (quiz !== undefined) setDraft(draftOf(quiz));
  }, [quiz]);

  if (isLoading) return null;

  const patchQuestion = (qid: string, patch: Partial<QuizQuestion>) =>
    setDraft((d) => ({ ...d, questions: d.questions.map((q) => (q.id === qid ? { ...q, ...patch } : q)) }));

  const patchChoice = (q: QuizQuestion, cid: string, patch: Partial<QuizChoice>) => {
    let choices = q.choices.map((c) => (c.id === cid ? { ...c, ...patch } : c));
    // Single-answer question: ticking a choice unticks the others
    if (patch.correct && !q.multiple) choices = choices.map((c) => ({ ...c, correct: c.id === cid }));
    patchQuestion(q.id, { choices });
  };

  async function save() {
    const invalid = validate(draft);
    if (invalid) return setError(invalid);
    setError(null);
    setSaving(true);
    try {
      const body = {
        title: draft.title.trim(),
        intro: draft.intro.trim(),
        passPercent: Math.max(0, Math.min(100, Math.round(draft.passPercent))),
        isActive: draft.isActive,
        required: draft.required,
        // Drop empty choices before saving
        questions: draft.questions.map((q) => ({
          ...q,
          text: q.text.trim(),
          explanation: q.explanation?.trim() ?? '',
          choices: q.choices.filter((c) => c.text.trim()).map((c) => ({ ...c, text: c.text.trim() })),
        })),
      };
      if (quiz) await pb.collection('quizzes').update(quiz.id, body);
      else await pb.collection('quizzes').create({ ...body, experience: questId, target: targetId });
      await queryClient.invalidateQueries({ queryKey: ['quiz', targetId] });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      setError((err as Error).message || 'Échec de l\'enregistrement');
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!quiz || !confirm('Supprimer ce quiz et tous ses résultats ?')) return;
    await pb.collection('quizzes').delete(quiz.id);
    await queryClient.invalidateQueries({ queryKey: ['quiz', targetId] });
    setOpen(false);
  }

  if (!quiz && !open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="w-full rounded-2xl border border-dashed border-white/15 px-4 py-5 hover:bg-white/[0.03] hover:border-white/25 transition-colors flex items-center justify-center gap-2.5 text-[13px] text-zinc-300"
      >
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 5v14M5 12h14" /></svg>
        Ajouter un quiz à ce spot
      </button>
    );
  }

  return (
    <Card data-testid="quiz-editor">
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <Badge color={draft.isActive ? 'emerald' : 'zinc'}>{draft.isActive ? 'quiz actif' : 'quiz désactivé'}</Badge>
          <Badge color={draft.required ? 'amber' : 'zinc'}>{draft.required ? 'obligatoire' : 'facultatif'}</Badge>
          <label className="flex items-center gap-1.5 text-[12px] text-zinc-400 cursor-pointer ml-auto">
            <input type="checkbox" checked={draft.isActive} onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })} className="accent-blue-500" />
            Proposé aux apprenants
          </label>
        </div>
        <label className="flex items-start gap-2 text-[12px] text-zinc-300 cursor-pointer">
          <input type="checkbox" checked={draft.required} onChange={(e) => setDraft({ ...draft, required: e.target.checked })}
                 className="accent-blue-500 mt-0.5" aria-describedby="quiz-required-help" />
          <span>
            Obligatoire pour terminer la quête
            <span id="quiz-required-help" className="block text-[11px] text-zinc-500">
              Décoché : quiz bonus, l'apprenant peut le passer sans bloquer sa progression.
            </span>
          </span>
        </label>

        <div className="grid grid-cols-1 md:grid-cols-[1fr_140px] gap-3">
          <div>
            <Label htmlFor="quiz-title">Titre du quiz</Label>
            <Input id="quiz-title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="Vérifie ce que tu as retenu" />
          </div>
          <div>
            <Label htmlFor="quiz-pass">Seuil de réussite (%)</Label>
            <Input id="quiz-pass" type="number" min={0} max={100} value={draft.passPercent}
                   onChange={(e) => setDraft({ ...draft, passPercent: parseInt(e.target.value, 10) || 0 })} />
          </div>
        </div>
        <div>
          <Label htmlFor="quiz-intro">Introduction (optionnelle)</Label>
          <Textarea id="quiz-intro" rows={2} value={draft.intro} onChange={(e) => setDraft({ ...draft, intro: e.target.value })} />
        </div>

        {draft.questions.map((q, i) => (
          <div key={q.id} className="rounded-xl border border-white/10 bg-white/[0.02] p-4 space-y-3" data-testid="quiz-question">
            <div className="flex items-center gap-3">
              <span className="text-[12px] font-semibold text-zinc-300">Question {i + 1}</span>
              <label className="flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer">
                <input type="checkbox" checked={q.multiple} className="accent-blue-500"
                       onChange={(e) => patchQuestion(q.id, { multiple: e.target.checked })} />
                Plusieurs réponses possibles
              </label>
              <button type="button" className="ml-auto text-[11px] text-zinc-500 hover:text-red-300"
                      onClick={() => setDraft((d) => ({ ...d, questions: d.questions.filter((x) => x.id !== q.id) }))}>
                Supprimer
              </button>
            </div>
            <Textarea aria-label={`Énoncé de la question ${i + 1}`} rows={2} value={q.text}
                      onChange={(e) => patchQuestion(q.id, { text: e.target.value })} placeholder="Que faut-il faire avant d'ouvrir l'armoire ?" />
            <div className="space-y-2">
              {q.choices.map((c, j) => (
                <div key={c.id} className="flex items-center gap-2">
                  <input type={q.multiple ? 'checkbox' : 'radio'} name={`correct-${q.id}`} checked={c.correct}
                         aria-label={`Réponse ${j + 1} correcte`} className="accent-emerald-500 w-4 h-4"
                         onChange={(e) => patchChoice(q, c.id, { correct: e.target.checked })} />
                  <Input aria-label={`Réponse ${j + 1} de la question ${i + 1}`} value={c.text}
                         onChange={(e) => patchChoice(q, c.id, { text: e.target.value })} placeholder={`Réponse ${j + 1}`} className="!h-9" />
                  <button type="button" aria-label="Retirer la réponse" className="text-zinc-500 hover:text-red-300 text-[13px] px-1"
                          onClick={() => patchQuestion(q.id, { choices: q.choices.filter((x) => x.id !== c.id) })}>✕</button>
                </div>
              ))}
              <button type="button" className="text-[12px] text-blue-400 hover:text-blue-300"
                      onClick={() => patchQuestion(q.id, { choices: [...q.choices, { id: rid(), text: '', correct: false }] })}>
                + Ajouter une réponse
              </button>
            </div>
            <Input aria-label={`Explication de la question ${i + 1}`} value={q.explanation ?? ''}
                   onChange={(e) => patchQuestion(q.id, { explanation: e.target.value })}
                   placeholder="Explication affichée après correction (optionnelle)" />
          </div>
        ))}

        <button type="button" className="text-[13px] text-blue-400 hover:text-blue-300"
                onClick={() => setDraft((d) => ({ ...d, questions: [...d.questions, newQuestion()] }))}>
          + Ajouter une question
        </button>

        {error && <div className="rounded-lg border border-red-500/30 bg-red-500/[0.06] px-3 py-2 text-[12px] text-red-300" role="alert">{error}</div>}

        <div className="flex items-center gap-2 justify-end pt-1">
          <p className="text-[11px] text-zinc-500 mr-auto">Les bonnes réponses ne sont jamais envoyées aux apprenants : la correction se fait sur le serveur.</p>
          {quiz ? (
            <Button type="button" variant="danger" onClick={remove}>Supprimer le quiz</Button>
          ) : (
            <Button type="button" variant="ghost" onClick={() => { setOpen(false); setDraft(draftOf(null)); }}>Annuler</Button>
          )}
          <Button type="button" onClick={save} loading={saving}>{saved ? 'Enregistré ✓' : 'Enregistrer le quiz'}</Button>
        </div>
      </div>
    </Card>
  );
}
