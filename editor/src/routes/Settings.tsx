import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { pb, pbFileUrl } from '../lib/pb';
import { isSuperAdmin, useAuth } from '../stores/auth';
import { HEX_RE, THEMES, getTheme } from '../lib/themes';
import type { UserRecord } from '../types';
import { Badge, Button, Card, Input, Label, Select } from '../ui';

/** Editor settings: profile, defaults applied to new quests, password, linked SSO accounts. */
export default function SettingsPage() {
  const user = useAuth((s) => s.user);
  if (!user) return null;
  return (
    <div>
      <div className="border-b border-white/[0.06] px-8 h-14 flex items-center gap-4">
        <h1 className="text-[14px] font-semibold heading-tight">Paramètres</h1>
      </div>
      <div className="p-8 max-w-3xl space-y-6">
        <ProfileCard user={user} />
        <QuestDefaultsCard user={user} />
        <PasswordCard user={user} />
        <LinkedAccountsCard user={user} />
        <SessionCard />
      </div>
    </div>
  );
}

function Section({ title, hint, children, testId }: { title: string; hint?: string; children: React.ReactNode; testId?: string }) {
  return (
    <Card data-testid={testId}>
      <h2 className="text-[15px] font-semibold heading-tight">{title}</h2>
      {hint && <p className="text-[12px] text-zinc-500 mt-0.5">{hint}</p>}
      <div className="mt-4 space-y-4">{children}</div>
    </Card>
  );
}

function Feedback({ ok, error }: { ok?: string | null; error?: string | null }) {
  if (error) return <p className="text-[12px] text-red-300" role="alert">{error}</p>;
  if (ok) return <p className="text-[12px] text-emerald-400" role="status">{ok}</p>;
  return null;
}

const errorText = (err: unknown) => {
  const e = err as { response?: { data?: Record<string, { message?: string }> }; message?: string };
  const field = e.response?.data && Object.values(e.response.data)[0]?.message;
  return field || e.message || 'Échec de l’enregistrement';
};

function ProfileCard({ user }: { user: UserRecord }) {
  const [name, setName] = useState(user.name ?? '');
  const [avatar, setAvatar] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const avatarUrl = avatar ? URL.createObjectURL(avatar) : user.avatar ? pbFileUrl(user, user.avatar, { thumb: '100x100' }) : '';

  async function save(removeAvatar = false) {
    setBusy(true);
    setMsg({});
    try {
      const form = new FormData();
      form.append('name', name.trim());
      if (avatar) form.append('avatar', avatar);
      else if (removeAvatar) form.append('avatar', '');
      await pb.collection('users').update(user.id, form); // the SDK refreshes the auth store
      setAvatar(null);
      setMsg({ ok: 'Profil enregistré.' });
    } catch (err) {
      setMsg({ error: errorText(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Profil" testId="settings-profile">
      <div className="flex items-start gap-5">
        <div className="w-16 h-16 rounded-full overflow-hidden bg-gradient-to-br from-violet-500 to-blue-500 flex items-center justify-center text-[18px] font-semibold shrink-0">
          {avatarUrl ? <img src={avatarUrl} alt="Avatar" className="w-full h-full object-cover" /> : (user.name || user.email).slice(0, 2).toUpperCase()}
        </div>
        <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <Label htmlFor="settings-name">Nom affiché</Label>
            <Input id="settings-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          </div>
          <div>
            <Label>Email</Label>
            <div className="h-10 flex items-center gap-2 text-[13px] text-zinc-300">
              <span className="truncate">{user.email}</span>
              <Badge color={user.verified ? 'emerald' : 'zinc'}>{user.verified ? 'vérifié' : 'non vérifié'}</Badge>
              {isSuperAdmin(user) && <Badge color="amber">super admin</Badge>}
            </div>
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="settings-avatar">Avatar (image, 5 Mo max)</Label>
            <div className="flex items-center gap-3">
              <input id="settings-avatar" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                     onChange={(e) => setAvatar(e.target.files?.[0] ?? null)}
                     className="block flex-1 text-[12px] text-zinc-400 file:mr-3 file:h-9 file:px-3 file:rounded-md file:border file:border-white/10 file:bg-white/[0.04] file:text-zinc-200 file:text-[12px] file:font-medium file:cursor-pointer hover:file:bg-white/[0.08]" />
              {user.avatar && !avatar && <Button variant="ghost" size="sm" onClick={() => save(true)}>Retirer</Button>}
            </div>
          </div>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Button onClick={() => save()} loading={busy}>Enregistrer le profil</Button>
        <Feedback {...msg} />
      </div>
    </Section>
  );
}

function QuestDefaultsCard({ user }: { user: UserRecord }) {
  const [theme, setTheme] = useState(user.defaultTheme ?? '');
  const [brandColor, setBrandColor] = useState(user.defaultBrandColor ?? '');
  const [brandName, setBrandName] = useState(user.defaultBrandName ?? '');
  const [logo, setLogo] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const def = getTheme(theme || undefined);
  const colorOk = !brandColor || HEX_RE.test(brandColor);
  const logoUrl = logo ? URL.createObjectURL(logo) : user.defaultLogo ? pbFileUrl(user, user.defaultLogo) : '';

  async function save(removeLogo = false) {
    if (!colorOk) return setMsg({ error: 'Couleur au format #RRGGBB.' });
    setBusy(true);
    setMsg({});
    try {
      const form = new FormData();
      form.append('defaultTheme', theme);
      form.append('defaultBrandColor', brandColor);
      form.append('defaultBrandName', brandName.trim());
      if (logo) form.append('defaultLogo', logo);
      else if (removeLogo) form.append('defaultLogo', '');
      await pb.collection('users').update(user.id, form);
      setLogo(null);
      setMsg({ ok: 'Appliqué à tes prochaines quêtes.' });
    } catch (err) {
      setMsg({ error: errorText(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Identité par défaut des nouvelles quêtes" testId="settings-defaults"
             hint="Modèle, couleur, nom et logo appliqués automatiquement à chaque quête que tu crées (modifiables ensuite quête par quête).">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <Label htmlFor="settings-theme">Modèle apprenant</Label>
          <Select id="settings-theme" value={theme} onChange={(e) => setTheme(e.target.value)}>
            <option value="">Par défaut (Nuit)</option>
            {THEMES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
          <p className="mt-1 text-[11px] text-zinc-500">{def.description}</p>
        </div>
        <div>
          <Label htmlFor="settings-brand-color">Couleur de marque</Label>
          <div className="flex gap-2">
            <input type="color" aria-label="Choisir la couleur par défaut" value={HEX_RE.test(brandColor) ? brandColor : def.colors.accent}
                   onChange={(e) => setBrandColor(e.target.value.toUpperCase())} className="w-10 h-10 rounded-lg bg-transparent border border-white/10 cursor-pointer" />
            <Input id="settings-brand-color" value={brandColor} onChange={(e) => setBrandColor(e.target.value.trim())} placeholder={def.colors.accent} maxLength={7} className="font-mono" />
          </div>
          {!colorOk && <p className="mt-1 text-[11px] text-red-400">Format attendu : #RRGGBB</p>}
        </div>
        <div>
          <Label htmlFor="settings-brand-name">Nom de l’organisation</Label>
          <Input id="settings-brand-name" value={brandName} onChange={(e) => setBrandName(e.target.value)} maxLength={80} placeholder="Ex. Service formation" />
        </div>
        <div>
          <Label htmlFor="settings-logo">Logo (PNG, JPG, WebP ou SVG · 2 Mo)</Label>
          <div className="flex items-center gap-3">
            {logoUrl && <img src={logoUrl} alt="Logo par défaut" className="h-9 max-w-[90px] object-contain rounded bg-white/[0.04] p-1" />}
            <input id="settings-logo" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={(e) => setLogo(e.target.files?.[0] ?? null)}
                   className="block flex-1 min-w-0 text-[12px] text-zinc-400 file:mr-3 file:h-9 file:px-3 file:rounded-md file:border file:border-white/10 file:bg-white/[0.04] file:text-zinc-200 file:text-[12px] file:font-medium file:cursor-pointer hover:file:bg-white/[0.08]" />
            {user.defaultLogo && !logo && <Button variant="ghost" size="sm" onClick={() => save(true)}>Retirer</Button>}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Button onClick={() => save()} loading={busy}>Enregistrer les valeurs par défaut</Button>
        <Feedback {...msg} />
      </div>
    </Section>
  );
}

function PasswordCard({ user }: { user: UserRecord }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (next.length < 8) return setMsg({ error: 'Au moins 8 caractères.' });
    if (next !== confirm) return setMsg({ error: 'Les deux mots de passe ne correspondent pas.' });
    setBusy(true);
    setMsg({});
    try {
      await pb.collection('users').update(user.id, { oldPassword: current, password: next, passwordConfirm: confirm });
      // Changing the password invalidates the current token: sign in again with the new one
      await pb.collection('users').authWithPassword(user.email, next);
      setCurrent(''); setNext(''); setConfirm('');
      setMsg({ ok: 'Mot de passe modifié.' });
    } catch (err) {
      setMsg({ error: (err as { status?: number }).status === 400 ? 'Mot de passe actuel incorrect.' : errorText(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Mot de passe" testId="settings-password"
             hint="Si tu te connectes uniquement par SSO (Authentik…), ton mot de passe est géré par ton fournisseur d’identité.">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <Label htmlFor="settings-old-password">Mot de passe actuel</Label>
            <Input id="settings-old-password" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="settings-new-password">Nouveau mot de passe</Label>
            <Input id="settings-new-password" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="settings-confirm-password">Confirmation</Label>
            <Input id="settings-confirm-password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Button type="submit" variant="secondary" loading={busy} disabled={!current || !next}>Changer le mot de passe</Button>
          <Feedback {...msg} />
        </div>
      </form>
    </Section>
  );
}

function LinkedAccountsCard({ user }: { user: UserRecord }) {
  const { data, refetch, isLoading } = useQuery({
    queryKey: ['external-auths', user.id],
    queryFn: () => pb.collection('users').listExternalAuths(user.id),
  });
  const [error, setError] = useState<string | null>(null);

  async function unlink(provider: string) {
    if (!confirm(`Délier le compte ${provider} ? Tu ne pourras plus te connecter avec lui tant qu’il n’est pas relié.`)) return;
    try {
      await pb.collection('users').unlinkExternalAuth(user.id, provider);
      refetch();
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <Section title="Comptes liés (SSO)" testId="settings-linked"
             hint="Fournisseurs d’identité reliés à ton compte. Un compte se relie en te connectant une fois avec le bouton SSO de la page de connexion.">
      {isLoading && <p className="text-[12px] text-zinc-500">Chargement…</p>}
      {data && data.length === 0 && <p className="text-[13px] text-zinc-400">Aucun compte SSO lié — connexion par email et mot de passe.</p>}
      {data?.map((a) => (
        <div key={a.id} className="flex items-center gap-3 rounded-lg border border-white/10 px-3 py-2">
          <Badge color="blue">{a.provider}</Badge>
          <span className="text-[12px] text-zinc-500 font-mono truncate">{a.providerId}</span>
          <Button variant="ghost" size="sm" className="ml-auto" onClick={() => unlink(a.provider)}>Délier</Button>
        </div>
      ))}
      <Feedback error={error} />
    </Section>
  );
}

function SessionCard() {
  const logout = useAuth((s) => s.logout);
  const navigate = useNavigate();
  const [expires, setExpires] = useState('');
  useEffect(() => {
    try {
      const payload = JSON.parse(atob(pb.authStore.token.split('.')[1] ?? ''));
      if (payload.exp) setExpires(new Date(payload.exp * 1000).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }));
    } catch { /* not a JWT */ }
  }, []);
  return (
    <Section title="Session" hint={expires ? `Session valable jusqu’au ${expires} (prolongée à chaque visite).` : undefined}>
      <Button variant="secondary" onClick={() => { logout(); navigate('/login', { replace: true }); }}>Se déconnecter</Button>
    </Section>
  );
}
