import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { pb } from '../lib/pb';
import type { ExperienceRecord, LearnerProgressRecord, QuizAttemptRecord, QuizRecord, TargetRecord } from '../types';
import { Badge, Button, Card, EmptyState, Spinner } from '../ui';
import { dateLocale } from '../i18n';

interface LearnerRow {
  id: string;
  code: string;
  name: string;
  discovered: number;
  /** Every active spot discovered and every required quiz passed. */
  complete: boolean;
  discoveredIds: Set<string>;
  /** quizId → best attempt */
  best: Record<string, { percent: number; passed: boolean }>;
  attempts: number;
  last: string;
}

/**
 * Quest results: learners (by card code — no personal data), spots discovered, quiz scores,
 * per-question success rates, CSV exports.
 */
export default function ResultsPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();

  const { data, isLoading, error } = useQuery({
    queryKey: ['results', id],
    queryFn: async () => {
      const filter = pb.filter('experience = {:id}', { id });
      const [quest, targets, quizzes, attempts, progress] = await Promise.all([
        pb.collection('experiences').getOne<ExperienceRecord>(id!),
        pb.collection('targets').getFullList<TargetRecord>({ filter, sort: 'order,created' }),
        pb.collection('quizzes').getFullList<QuizRecord>({ filter }),
        pb.collection('quiz_attempts').getFullList<QuizAttemptRecord>({ filter, sort: 'created' }),
        pb.collection('learner_progress').getFullList<LearnerProgressRecord>({ filter }),
      ]);
      return { quest, targets, quizzes, attempts, progress };
    },
    enabled: !!id,
  });

  if (isLoading) return <div className="p-8 flex items-center gap-2 text-zinc-500 text-[13px]"><Spinner className="w-4 h-4" /> {t('common.loading')}</div>;
  if (error || !data) return <div className="p-8 text-red-300 text-[13px]">{t('results.loadError')}</div>;

  const { quest, targets, quizzes, attempts, progress } = data;
  const spotName = (targetId: string) => targets.find((s) => s.id === targetId)?.name ?? '—';
  const activeSpots = targets.filter((s) => s.isActive);
  const totalSpots = activeSpots.length;
  // Optional quizzes are a bonus: only required (active) quizzes on active spots gate completion.
  const requiredQuizzes = quizzes.filter((q) => q.required && q.isActive && activeSpots.some((s) => s.id === q.target));

  // ── Learners: progress records + attempts, keyed by learner id
  const learners = new Map<string, LearnerRow>();
  const row = (lid: string) => {
    let r = learners.get(lid);
    if (!r) {
      r = { id: lid, code: lid.slice(0, 9), name: '', discovered: 0, complete: false, discoveredIds: new Set(), best: {}, attempts: 0, last: '' };
      learners.set(lid, r);
    }
    return r;
  };
  for (const p of progress) {
    const r = row(p.learner);
    if (p.learnerCode) r.code = p.learnerCode;
    if (p.learnerName) r.name = p.learnerName;
    r.discoveredIds = new Set(p.discovered ?? []);
    r.discovered = activeSpots.filter((s) => r.discoveredIds.has(s.id)).length;
    if (p.updated > r.last) r.last = p.updated;
  }
  for (const a of attempts) {
    const r = row(a.learner);
    if (a.learnerCode) r.code = a.learnerCode;
    if (a.learnerName) r.name = a.learnerName;
    r.attempts++;
    const prev = r.best[a.quiz];
    if (!prev || a.percent > prev.percent) r.best[a.quiz] = { percent: a.percent, passed: a.passed };
    if (a.created > r.last) r.last = a.created;
  }
  const rows = [...learners.values()].sort((a, b) => (a.last < b.last ? 1 : -1));
  for (const r of rows) {
    r.complete = totalSpots > 0 && r.discovered >= totalSpots && requiredQuizzes.every((q) => r.best[q.id]?.passed);
  }
  const completed = rows.filter((r) => r.complete).length;

  // ── Per-quiz stats
  const quizStats = quizzes.map((q) => {
    const list = attempts.filter((a) => a.quiz === q.id);
    const people = new Set(list.map((a) => a.learner));
    const passedPeople = new Set(list.filter((a) => a.passed).map((a) => a.learner));
    const avg = list.length ? Math.round(list.reduce((s, a) => s + a.percent, 0) / list.length) : 0;
    const perQuestion = (q.questions ?? []).map((question) => {
      const answered = list.map((a) => a.results?.find((r) => r.questionId === question.id)).filter(Boolean);
      const ok = answered.filter((r) => r!.correct).length;
      return { text: question.text, rate: answered.length ? Math.round((ok / answered.length) * 100) : null };
    });
    return { quiz: q, attempts: list.length, people: people.size, passRate: people.size ? Math.round((passedPeople.size / people.size) * 100) : 0, avg, perQuestion };
  });

  function exportLearners() {
    const head = [t('results.csv.code'), t('results.csv.name'), t('results.csv.completed'), t('results.csv.discovered'), t('results.csv.totalSpots'),
      ...quizzes.map((q) => t(q.required ? 'results.csv.quizRequired' : 'results.csv.quiz', { spot: spotName(q.target) })), t('results.csv.lastActivity')];
    const lines = rows.map((r) => [
      r.code, r.name, r.complete ? t('common.yesLower') : t('common.noLower'), r.discovered, totalSpots,
      ...quizzes.map((q) => (r.best[q.id] ? r.best[q.id].percent : '')),
      r.last ? new Date(r.last).toLocaleString(dateLocale()) : '',
    ]);
    downloadCsv(`resultats-${quest.slug}-apprenants.csv`, [head, ...lines]);
  }

  function exportAttempts() {
    const head = [t('results.csv.date'), t('results.csv.code'), t('results.csv.name'), t('results.csv.spot'), t('results.csv.score'), t('results.csv.outOf'), '%', t('results.csv.passed')];
    const lines = attempts.map((a) => [
      new Date(a.created).toLocaleString(dateLocale()), a.learnerCode ?? '', a.learnerName ?? '', spotName(a.target),
      a.score, a.maxScore, a.percent, a.passed ? t('common.yesLower') : t('common.noLower'),
    ]);
    downloadCsv(`resultats-${quest.slug}-tentatives.csv`, [head, ...lines]);
  }

  return (
    <div>
      <div className="border-b border-white/[0.06] px-8 h-14 flex items-center gap-4">
        <Link to={`/quests/${quest.id}`} className="text-[12px] text-zinc-500 hover:text-zinc-300">← {quest.title}</Link>
        <div className="h-4 w-px bg-white/10" />
        <h1 className="text-[14px] font-semibold heading-tight">{t('results.title')}</h1>
        <div className="ml-auto flex gap-2">
          <Button variant="secondary" size="sm" onClick={exportLearners} disabled={rows.length === 0}>{t('results.csvLearners')}</Button>
          <Button variant="secondary" size="sm" onClick={exportAttempts} disabled={attempts.length === 0}>{t('results.csvAttempts')}</Button>
        </div>
      </div>

      <div className="p-8 max-w-6xl space-y-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Stat label={t('results.learners')} value={rows.length} testId="stat-learners" />
          <Stat label={t('results.completed')} value={`${completed} / ${rows.length}`} />
          <Stat label={t('results.quizAttempts')} value={attempts.length} testId="stat-attempts" />
          <Stat label={t('common.quiz')} value={quizzes.length} />
        </div>

        {rows.length === 0 && (
          <EmptyState title={t('results.emptyTitle')} hint={t('results.emptyHint')} />
        )}

        {quizStats.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-[16px] font-semibold heading-tight">{t('common.quiz')}</h2>
            {quizStats.map((s) => (
              <Card key={s.quiz.id} data-testid="quiz-stats">
                <div className="flex items-center gap-3 flex-wrap">
                  <p className="text-[14px] font-semibold">{s.quiz.title || t('common.quiz')} <span className="text-zinc-500 font-normal">· {spotName(s.quiz.target)}</span></p>
                  {!s.quiz.isActive && <Badge>{t('results.disabled')}</Badge>}
                  <Badge color={s.quiz.required ? 'amber' : 'zinc'}>{s.quiz.required ? t('quiz.badgeRequired') : t('quiz.badgeOptional')}</Badge>
                  <p className="ml-auto text-[12px] text-zinc-400">
                    {t('results.attemptsCount', { count: s.attempts })} · {t('results.learnersCount', { count: s.people })} · {t('results.average', { value: s.avg })} · {t('results.passRate', { value: s.passRate })}
                  </p>
                </div>
                <div className="mt-3 space-y-1.5">
                  {s.perQuestion.map((q, i) => (
                    <div key={i} className="flex items-center gap-3 text-[12px]">
                      <span className="flex-1 truncate text-zinc-300">{i + 1}. {q.text}</span>
                      <div className="w-40 h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                        <div className={`h-full ${q.rate === null ? '' : q.rate >= 70 ? 'bg-emerald-500' : q.rate >= 40 ? 'bg-amber-500' : 'bg-red-500'}`} style={{ width: `${q.rate ?? 0}%` }} />
                      </div>
                      <span className="w-12 text-right font-mono text-zinc-400">{q.rate === null ? '—' : t('results.percent', { value: q.rate })}</span>
                    </div>
                  ))}
                </div>
              </Card>
            ))}
          </section>
        )}

        {rows.length > 0 && (
          <section>
            <h2 className="text-[16px] font-semibold heading-tight mb-3">{t('results.learners')}</h2>
            <div className="overflow-x-auto rounded-2xl border border-white/[0.08]">
              <table className="w-full text-[12px]" data-testid="learners-table">
                <thead className="bg-white/[0.03] text-zinc-400 text-left">
                  <tr>
                    <th className="px-3 py-2 font-medium">{t('results.colCard')}</th>
                    <th className="px-3 py-2 font-medium">{t('results.colSpots')}</th>
                    {quizzes.map((q) => (
                      <th key={q.id} className="px-3 py-2 font-medium">
                        {t('common.quiz')} · {spotName(q.target)}{q.required && <span className="ml-1 text-amber-300" title={t('results.requiredTitle')}>*</span>}
                      </th>
                    ))}
                    <th className="px-3 py-2 font-medium">{t('results.colCompleted')}</th>
                    <th className="px-3 py-2 font-medium">{t('results.colLastActivity')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-t border-white/[0.06]">
                      <td className="px-3 py-2"><span className="font-mono text-zinc-200">{r.code}</span> <span className="text-zinc-500">{r.name}</span></td>
                      <td className="px-3 py-2 text-zinc-300">{r.discovered} / {totalSpots}</td>
                      {quizzes.map((q) => {
                        const b = r.best[q.id];
                        return (
                          <td key={q.id} className="px-3 py-2">
                            {b ? <span className={b.passed ? 'text-emerald-400' : 'text-amber-300'}>{t('results.percent', { value: b.percent })}{b.passed ? ' ✓' : ''}</span> : <span className="text-zinc-600">—</span>}
                          </td>
                        );
                      })}
                      <td className="px-3 py-2" data-testid="learner-complete">
                        {r.complete ? <span className="text-emerald-400">{t('common.yesLower')}</span> : <span className="text-zinc-500">{t('common.noLower')}</span>}
                      </td>
                      <td className="px-3 py-2 text-zinc-500">{r.last ? new Date(r.last).toLocaleString(dateLocale(), { dateStyle: 'short', timeStyle: 'short' }) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value, testId }: { label: string; value: string | number; testId?: string }) {
  return (
    <Card className="!p-4">
      <p className="text-[11px] text-zinc-500">{label}</p>
      <p className="mt-1 text-[22px] font-semibold heading-tight" data-testid={testId}>{value}</p>
    </Card>
  );
}

/** CSV for French Excel: `;` separator + UTF-8 BOM. */
function downloadCsv(filename: string, rows: Array<Array<string | number>>) {
  const esc = (v: string | number) => {
    const s = String(v ?? '');
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = '﻿' + rows.map((r) => r.map(esc).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
