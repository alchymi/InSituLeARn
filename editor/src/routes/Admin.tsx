import { Link, Navigate } from 'react-router-dom';
import { Trans, useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { RecordModel } from 'pocketbase';
import { pb } from '../lib/pb';
import { getConfig } from '../lib/config';
import { isSuperAdmin, useAuth } from '../stores/auth';
import type { ExperienceRecord, UserRecord } from '../types';
import { Badge, Card, Select, Spinner } from '../ui';
import { statusLabel } from '../lib/status';

const SETTINGS_ID = 'insitusettings1';
type SignupMode = 'open' | 'sso' | 'closed';
type Settings = RecordModel & { signupMode: SignupMode };
type QuestWithAuthor = ExperienceRecord & { expand?: { createdBy?: UserRecord } };

/** Labels: locales `admin.signup.<mode>.{title,hint}`. */
const SIGNUP_MODES: SignupMode[] = ['open', 'sso', 'closed'];

/**
 * Super admin console: sign-up policy, editor roles, every quest (with ownership transfer).
 * Server-side, all of this is guarded by the API rules (role = admin), not by this page.
 */
export default function AdminPage() {
  const me = useAuth((s) => s.user);
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  const { data, isLoading } = useQuery({
    queryKey: ['admin'],
    queryFn: async () => {
      const [settings, users, quests] = await Promise.all([
        pb.collection('app_settings').getOne<Settings>(SETTINGS_ID),
        pb.collection('users').getFullList<UserRecord>({ sort: 'created' }),
        pb.collection('experiences').getFullList<QuestWithAuthor>({ sort: '-updated', expand: 'createdBy' }),
      ]);
      return { settings, users, quests };
    },
    enabled: isSuperAdmin(me),
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin'] });
  const setSignup = useMutation({
    mutationFn: (signupMode: SignupMode) => pb.collection('app_settings').update(SETTINGS_ID, { signupMode }),
    onSuccess: refresh,
  });
  const setRole = useMutation({
    mutationFn: ({ id, role }: { id: string; role: 'admin' | 'editor' }) => pb.collection('users').update(id, { role }),
    onSuccess: refresh,
  });
  const transfer = useMutation({
    mutationFn: ({ id, createdBy }: { id: string; createdBy: string }) => pb.collection('experiences').update(id, { createdBy }),
    onSuccess: refresh,
  });

  if (!isSuperAdmin(me)) return <Navigate to="/" replace />;
  if (isLoading || !data) {
    return <div className="p-8 flex items-center gap-2 text-zinc-500 text-[13px]"><Spinner className="w-4 h-4" /> {t('common.loading')}</div>;
  }

  const { settings, users, quests } = data;
  const questCount = (uid: string) => quests.filter((q) => q.createdBy === uid).length;
  const pbAdminUrl = `${getConfig('POCKETBASE_URL', 'http://localhost:8092').replace(/\/+$/, '')}/_/`;

  return (
    <div className="p-8 max-w-6xl space-y-8">
      <div>
        <h1 className="heading-tighter text-[28px] font-semibold">{t('admin.title')}</h1>
        <p className="text-zinc-400 text-[13px] mt-1">{t('admin.subtitle')}</p>
      </div>

      <section className="space-y-3">
        <h2 className="text-[16px] font-semibold heading-tight">{t('admin.signupTitle')}</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3" role="radiogroup" aria-label={t('admin.signupTitle')}>
          {SIGNUP_MODES.map((m) => {
            const on = settings.signupMode === m;
            return (
              <button key={m} role="radio" aria-checked={on} onClick={() => setSignup.mutate(m)}
                      disabled={setSignup.isPending}
                      className={`text-left rounded-2xl border p-4 transition-colors ${on ? 'border-blue-500/60 bg-blue-500/[0.08]' : 'border-white/[0.08] bg-[#0E0E11] hover:border-white/15'}`}>
                <p className="text-[13px] font-semibold">{t(`admin.signup.${m}.title`)}</p>
                <p className="mt-1 text-[12px] text-zinc-400 leading-relaxed">{t(`admin.signup.${m}.hint`)}</p>
              </button>
            );
          })}
        </div>
        <p className="text-[12px] text-zinc-500">
          <Trans i18nKey="admin.providersHint" components={{
            pblink: <a href={pbAdminUrl} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline" />,
            code: <code className="font-mono" />,
          }} />
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-[16px] font-semibold heading-tight">{t('admin.usersTitle')} <span className="text-zinc-500 font-normal text-[13px]">{users.length}</span></h2>
        <div className="overflow-x-auto rounded-2xl border border-white/[0.08]">
          <table className="w-full text-[12px]" data-testid="admin-users">
            <thead className="bg-white/[0.03] text-zinc-400 text-left">
              <tr>
                <th className="px-3 py-2 font-medium">{t('admin.colAccount')}</th>
                <th className="px-3 py-2 font-medium">{t('admin.colVerified')}</th>
                <th className="px-3 py-2 font-medium">{t('admin.colQuests')}</th>
                <th className="px-3 py-2 font-medium">{t('admin.colRole')}</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-t border-white/[0.06]" data-testid="admin-user-row">
                  <td className="px-3 py-2"><span className="text-zinc-200">{u.name || '—'}</span> <span className="text-zinc-500">{u.email}</span></td>
                  <td className="px-3 py-2">{u.verified ? <Badge color="emerald">{t('common.yesLower')}</Badge> : <Badge>{t('common.noLower')}</Badge>}</td>
                  <td className="px-3 py-2 text-zinc-300">{questCount(u.id)}</td>
                  <td className="px-3 py-2 w-44">
                    <Select aria-label={t('admin.roleOf', { email: u.email })} value={u.role === 'admin' ? 'admin' : 'editor'} disabled={u.id === me!.id || setRole.isPending}
                            onChange={(e) => setRole.mutate({ id: u.id, role: e.target.value as 'admin' | 'editor' })}>
                      <option value="editor">{t('admin.roleEditor')}</option>
                      <option value="admin">{t('admin.roleAdmin')}</option>
                    </Select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-[16px] font-semibold heading-tight">{t('admin.questsTitle')} <span className="text-zinc-500 font-normal text-[13px]">{quests.length}</span></h2>
        <div className="overflow-x-auto rounded-2xl border border-white/[0.08]">
          <table className="w-full text-[12px]" data-testid="admin-quests">
            <thead className="bg-white/[0.03] text-zinc-400 text-left">
              <tr>
                <th className="px-3 py-2 font-medium">{t('admin.colQuest')}</th>
                <th className="px-3 py-2 font-medium">{t('admin.colStatus')}</th>
                <th className="px-3 py-2 font-medium">{t('admin.colOwner')}</th>
              </tr>
            </thead>
            <tbody>
              {quests.map((q) => (
                <tr key={q.id} className="border-t border-white/[0.06]">
                  <td className="px-3 py-2"><Link to={`/quests/${q.id}`} className="text-zinc-200 hover:text-blue-300">{q.title}</Link></td>
                  <td className="px-3 py-2"><Badge color={q.status === 'published' ? 'emerald' : 'amber'}>{statusLabel(q.status)}</Badge></td>
                  <td className="px-3 py-2 w-72">
                    <Select aria-label={t('admin.ownerOf', { title: q.title })} value={q.createdBy} disabled={transfer.isPending}
                            onChange={(e) => {
                              const target = users.find((u) => u.id === e.target.value);
                              if (target && confirm(t('admin.transferConfirm', { title: q.title, email: target.email }))) transfer.mutate({ id: q.id, createdBy: target.id });
                            }}>
                      {users.map((u) => <option key={u.id} value={u.id}>{u.name ? `${u.name} · ${u.email}` : u.email}</option>)}
                    </Select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <Card className="!p-4 text-[12px] text-zinc-400 leading-relaxed">
        <Trans i18nKey="admin.bootstrap" components={{ code: <code className="font-mono" />, strong: <strong className="text-zinc-200" /> }} />
      </Card>
    </div>
  );
}
