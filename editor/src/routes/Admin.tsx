import { Link, Navigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { RecordModel } from 'pocketbase';
import { pb } from '../lib/pb';
import { getConfig } from '../lib/config';
import { isSuperAdmin, useAuth } from '../stores/auth';
import type { ExperienceRecord, UserRecord } from '../types';
import { Badge, Card, Select, Spinner } from '../ui';

const SETTINGS_ID = 'insitusettings1';
type SignupMode = 'open' | 'sso' | 'closed';
type Settings = RecordModel & { signupMode: SignupMode };
type QuestWithAuthor = ExperienceRecord & { expand?: { createdBy?: UserRecord } };

const SIGNUP_MODES: Array<{ value: SignupMode; title: string; hint: string }> = [
  { value: 'open', title: 'Ouvertes', hint: 'Tout le monde peut créer un compte éditeur (email + mot de passe ou SSO).' },
  { value: 'sso', title: 'SSO uniquement', hint: 'Les comptes sont créés à la première connexion SSO. Inscription par mot de passe refusée.' },
  { value: 'closed', title: 'Fermées', hint: 'Aucune inscription libre, même en SSO : seuls les comptes existants peuvent se connecter.' },
];

/**
 * Super admin console: sign-up policy, editor roles, every quest (with ownership transfer).
 * Server-side, all of this is guarded by the API rules (role = admin), not by this page.
 */
export default function AdminPage() {
  const me = useAuth((s) => s.user);
  const queryClient = useQueryClient();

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
    return <div className="p-8 flex items-center gap-2 text-zinc-500 text-[13px]"><Spinner className="w-4 h-4" /> Chargement…</div>;
  }

  const { settings, users, quests } = data;
  const questCount = (uid: string) => quests.filter((q) => q.createdBy === uid).length;
  const pbAdminUrl = `${getConfig('POCKETBASE_URL', 'http://localhost:8092').replace(/\/+$/, '')}/_/`;

  return (
    <div className="p-8 max-w-6xl space-y-8">
      <div>
        <h1 className="heading-tighter text-[28px] font-semibold">Administration</h1>
        <p className="text-zinc-400 text-[13px] mt-1">Réservé aux super admins.</p>
      </div>

      <section className="space-y-3">
        <h2 className="text-[16px] font-semibold heading-tight">Inscriptions des éditeurs</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3" role="radiogroup" aria-label="Inscriptions des éditeurs">
          {SIGNUP_MODES.map((m) => {
            const on = settings.signupMode === m.value;
            return (
              <button key={m.value} role="radio" aria-checked={on} onClick={() => setSignup.mutate(m.value)}
                      disabled={setSignup.isPending}
                      className={`text-left rounded-2xl border p-4 transition-colors ${on ? 'border-blue-500/60 bg-blue-500/[0.08]' : 'border-white/[0.08] bg-[#0E0E11] hover:border-white/15'}`}>
                <p className="text-[13px] font-semibold">{m.title}</p>
                <p className="mt-1 text-[12px] text-zinc-400 leading-relaxed">{m.hint}</p>
              </button>
            );
          })}
        </div>
        <p className="text-[12px] text-zinc-500">
          Les fournisseurs d'identité (Authentik, Keycloak, Entra ID, Google…) se configurent dans{' '}
          <a href={pbAdminUrl} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline">PocketBase → Settings → Auth providers</a>
          {' '}— la page de connexion les propose automatiquement. Voir <code className="font-mono">docs/SSO-Authentik.md</code>.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-[16px] font-semibold heading-tight">Comptes éditeurs <span className="text-zinc-500 font-normal text-[13px]">{users.length}</span></h2>
        <div className="overflow-x-auto rounded-2xl border border-white/[0.08]">
          <table className="w-full text-[12px]" data-testid="admin-users">
            <thead className="bg-white/[0.03] text-zinc-400 text-left">
              <tr>
                <th className="px-3 py-2 font-medium">Compte</th>
                <th className="px-3 py-2 font-medium">Email vérifié</th>
                <th className="px-3 py-2 font-medium">Quêtes</th>
                <th className="px-3 py-2 font-medium">Rôle</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-t border-white/[0.06]" data-testid="admin-user-row">
                  <td className="px-3 py-2"><span className="text-zinc-200">{u.name || '—'}</span> <span className="text-zinc-500">{u.email}</span></td>
                  <td className="px-3 py-2">{u.verified ? <Badge color="emerald">oui</Badge> : <Badge>non</Badge>}</td>
                  <td className="px-3 py-2 text-zinc-300">{questCount(u.id)}</td>
                  <td className="px-3 py-2 w-44">
                    <Select aria-label={`Rôle de ${u.email}`} value={u.role === 'admin' ? 'admin' : 'editor'} disabled={u.id === me!.id || setRole.isPending}
                            onChange={(e) => setRole.mutate({ id: u.id, role: e.target.value as 'admin' | 'editor' })}>
                      <option value="editor">Éditeur</option>
                      <option value="admin">Super admin</option>
                    </Select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-[16px] font-semibold heading-tight">Toutes les quêtes <span className="text-zinc-500 font-normal text-[13px]">{quests.length}</span></h2>
        <div className="overflow-x-auto rounded-2xl border border-white/[0.08]">
          <table className="w-full text-[12px]" data-testid="admin-quests">
            <thead className="bg-white/[0.03] text-zinc-400 text-left">
              <tr>
                <th className="px-3 py-2 font-medium">Quête</th>
                <th className="px-3 py-2 font-medium">Statut</th>
                <th className="px-3 py-2 font-medium">Propriétaire</th>
              </tr>
            </thead>
            <tbody>
              {quests.map((q) => (
                <tr key={q.id} className="border-t border-white/[0.06]">
                  <td className="px-3 py-2"><Link to={`/quests/${q.id}`} className="text-zinc-200 hover:text-blue-300">{q.title}</Link></td>
                  <td className="px-3 py-2"><Badge color={q.status === 'published' ? 'emerald' : 'amber'}>{q.status}</Badge></td>
                  <td className="px-3 py-2 w-72">
                    <Select aria-label={`Propriétaire de ${q.title}`} value={q.createdBy} disabled={transfer.isPending}
                            onChange={(e) => {
                              const target = users.find((u) => u.id === e.target.value);
                              if (target && confirm(`Transférer « ${q.title} » à ${target.email} ?`)) transfer.mutate({ id: q.id, createdBy: target.id });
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
        Bootstrap : les emails listés dans la variable <code className="font-mono">INSITU_SUPERADMINS</code> deviennent super admin
        à leur connexion, <strong className="text-zinc-200">si l'email est vérifié</strong> (connexion SSO, ou compte vérifié dans le tableau de bord PocketBase).
      </Card>
    </div>
  );
}
