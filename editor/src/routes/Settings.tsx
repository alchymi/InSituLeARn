import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { pb, pbFileUrl } from '../lib/pb';
import { isSuperAdmin, useAuth } from '../stores/auth';
import { DEFAULT_THEME, HEX_RE, THEMES, getTheme, themeDescription, themeName } from '../lib/themes';
import type { UserRecord } from '../types';
import { Badge, Button, Card, Input, Label, Select } from '../ui';
import { LanguageSelect } from '../ui/LanguageSelect';
import { dateLocale, i18n } from '../i18n';

/** Editor settings: profile, defaults applied to new quests, password, linked SSO accounts. */
export default function SettingsPage() {
  const user = useAuth((s) => s.user);
  const { t } = useTranslation();
  if (!user) return null;
  return (
    <div>
      <div className="border-b border-white/[0.06] px-8 h-14 flex items-center gap-4">
        <h1 className="text-[14px] font-semibold heading-tight">{t('settings.title')}</h1>
      </div>
      <div className="p-8 max-w-3xl space-y-6">
        <ProfileCard user={user} />
        <Section title={t('settings.language.title')} hint={t('settings.language.hint')} testId="settings-language">
          <LanguageSelect className="w-48" />
        </Section>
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
  return field || e.message || i18n.t('settings.errors.saveFailed');
};

function ProfileCard({ user }: { user: UserRecord }) {
  const { t } = useTranslation();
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
      setMsg({ ok: t('settings.profile.saved') });
    } catch (err) {
      setMsg({ error: errorText(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title={t('settings.profile.title')} testId="settings-profile">
      <div className="flex items-start gap-5">
        <div className="w-16 h-16 rounded-full overflow-hidden bg-gradient-to-br from-violet-500 to-blue-500 flex items-center justify-center text-[18px] font-semibold shrink-0">
          {avatarUrl ? <img src={avatarUrl} alt={t('settings.profile.avatarAlt')} className="w-full h-full object-cover" /> : (user.name || user.email).slice(0, 2).toUpperCase()}
        </div>
        <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <Label htmlFor="settings-name">{t('settings.profile.displayName')}</Label>
            <Input id="settings-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          </div>
          <div>
            <Label>{t('settings.profile.email')}</Label>
            <div className="h-10 flex items-center gap-2 text-[13px] text-zinc-300">
              <span className="truncate">{user.email}</span>
              <Badge color={user.verified ? 'emerald' : 'zinc'}>{user.verified ? t('settings.profile.verified') : t('settings.profile.notVerified')}</Badge>
              {isSuperAdmin(user) && <Badge color="amber">{t('settings.profile.superAdmin')}</Badge>}
            </div>
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="settings-avatar">{t('settings.profile.avatar')}</Label>
            <div className="flex items-center gap-3">
              <input id="settings-avatar" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                     onChange={(e) => setAvatar(e.target.files?.[0] ?? null)}
                     className="block flex-1 text-[12px] text-zinc-400 file:mr-3 file:h-9 file:px-3 file:rounded-md file:border file:border-white/10 file:bg-white/[0.04] file:text-zinc-200 file:text-[12px] file:font-medium file:cursor-pointer hover:file:bg-white/[0.08]" />
              {user.avatar && !avatar && <Button variant="ghost" size="sm" onClick={() => save(true)}>{t('common.remove')}</Button>}
            </div>
          </div>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Button onClick={() => save()} loading={busy}>{t('settings.profile.save')}</Button>
        <Feedback {...msg} />
      </div>
    </Section>
  );
}

function QuestDefaultsCard({ user }: { user: UserRecord }) {
  const { t } = useTranslation();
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
    if (!colorOk) return setMsg({ error: t('settings.defaults.colorError') });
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
      setMsg({ ok: t('settings.defaults.saved') });
    } catch (err) {
      setMsg({ error: errorText(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title={t('settings.defaults.title')} testId="settings-defaults"
             hint={t('settings.defaults.hint')}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <Label htmlFor="settings-theme">{t('settings.defaults.theme')}</Label>
          <Select id="settings-theme" value={theme} onChange={(e) => setTheme(e.target.value)}>
            <option value="">{t('settings.defaults.themeDefault', { name: themeName(getTheme(DEFAULT_THEME)) })}</option>
            {THEMES.map((th) => <option key={th.id} value={th.id}>{themeName(th)}</option>)}
          </Select>
          <p className="mt-1 text-[11px] text-zinc-500">{themeDescription(def)}</p>
        </div>
        <div>
          <Label htmlFor="settings-brand-color">{t('settings.defaults.brandColor')}</Label>
          <div className="flex gap-2">
            <input type="color" aria-label={t('settings.defaults.pickColor')} value={HEX_RE.test(brandColor) ? brandColor : def.colors.accent}
                   onChange={(e) => setBrandColor(e.target.value.toUpperCase())} className="w-10 h-10 rounded-lg bg-transparent border border-white/10 cursor-pointer" />
            <Input id="settings-brand-color" value={brandColor} onChange={(e) => setBrandColor(e.target.value.trim())} placeholder={def.colors.accent} maxLength={7} className="font-mono" />
          </div>
          {!colorOk && <p className="mt-1 text-[11px] text-red-400">{t('settings.defaults.colorFormat')}</p>}
        </div>
        <div>
          <Label htmlFor="settings-brand-name">{t('settings.defaults.brandName')}</Label>
          <Input id="settings-brand-name" value={brandName} onChange={(e) => setBrandName(e.target.value)} maxLength={80} placeholder={t('settings.defaults.brandNamePlaceholder')} />
        </div>
        <div>
          <Label htmlFor="settings-logo">{t('settings.defaults.logo')}</Label>
          <div className="flex items-center gap-3">
            {logoUrl && <img src={logoUrl} alt={t('settings.defaults.logoAlt')} className="h-9 max-w-[90px] object-contain rounded bg-white/[0.04] p-1" />}
            <input id="settings-logo" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={(e) => setLogo(e.target.files?.[0] ?? null)}
                   className="block flex-1 min-w-0 text-[12px] text-zinc-400 file:mr-3 file:h-9 file:px-3 file:rounded-md file:border file:border-white/10 file:bg-white/[0.04] file:text-zinc-200 file:text-[12px] file:font-medium file:cursor-pointer hover:file:bg-white/[0.08]" />
            {user.defaultLogo && !logo && <Button variant="ghost" size="sm" onClick={() => save(true)}>{t('common.remove')}</Button>}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Button onClick={() => save()} loading={busy}>{t('settings.defaults.save')}</Button>
        <Feedback {...msg} />
      </div>
    </Section>
  );
}

function PasswordCard({ user }: { user: UserRecord }) {
  const { t } = useTranslation();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (next.length < 8) return setMsg({ error: t('settings.password.tooShort') });
    if (next !== confirm) return setMsg({ error: t('settings.password.mismatch') });
    setBusy(true);
    setMsg({});
    // Changing the password invalidates the current token. A request running meanwhile then gets a 401,
    // and the SDK (≥ 0.29) would clear the session before we sign in again: suspend that until we have.
    pb.autoClearAuthStore(false);
    try {
      await pb.collection('users').update(user.id, { oldPassword: current, password: next, passwordConfirm: confirm });
      // Sign in again with the new password
      await pb.collection('users').authWithPassword(user.email, next);
      setCurrent(''); setNext(''); setConfirm('');
      setMsg({ ok: t('settings.password.changed') });
    } catch (err) {
      setMsg({ error: (err as { status?: number }).status === 400 ? t('settings.password.wrongCurrent') : errorText(err) });
    } finally {
      pb.autoClearAuthStore(true);
      setBusy(false);
    }
  }

  return (
    <Section title={t('settings.password.title')} testId="settings-password"
             hint={t('settings.password.hint')}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <Label htmlFor="settings-old-password">{t('settings.password.current')}</Label>
            <Input id="settings-old-password" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="settings-new-password">{t('settings.password.new')}</Label>
            <Input id="settings-new-password" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="settings-confirm-password">{t('settings.password.confirm')}</Label>
            <Input id="settings-confirm-password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Button type="submit" variant="secondary" loading={busy} disabled={!current || !next}>{t('settings.password.submit')}</Button>
          <Feedback {...msg} />
        </div>
      </form>
    </Section>
  );
}

function LinkedAccountsCard({ user }: { user: UserRecord }) {
  const { t } = useTranslation();
  const { data, refetch, isLoading } = useQuery({
    queryKey: ['external-auths', user.id],
    queryFn: () => pb.collection('users').listExternalAuths(user.id),
  });
  const [error, setError] = useState<string | null>(null);

  async function unlink(provider: string) {
    if (!confirm(t('settings.linked.unlinkConfirm', { provider }))) return;
    try {
      await pb.collection('users').unlinkExternalAuth(user.id, provider);
      refetch();
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <Section title={t('settings.linked.title')} testId="settings-linked"
             hint={t('settings.linked.hint')}>
      {isLoading && <p className="text-[12px] text-zinc-500">{t('common.loading')}</p>}
      {data && data.length === 0 && <p className="text-[13px] text-zinc-400">{t('settings.linked.none')}</p>}
      {data?.map((a) => (
        <div key={a.id} className="flex items-center gap-3 rounded-lg border border-white/10 px-3 py-2">
          <Badge color="blue">{a.provider}</Badge>
          <span className="text-[12px] text-zinc-500 font-mono truncate">{a.providerId}</span>
          <Button variant="ghost" size="sm" className="ml-auto" onClick={() => unlink(a.provider)}>{t('settings.linked.unlink')}</Button>
        </div>
      ))}
      <Feedback error={error} />
    </Section>
  );
}

function SessionCard() {
  const logout = useAuth((s) => s.logout);
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  useEffect(() => {
    try {
      const payload = JSON.parse(atob(pb.authStore.token.split('.')[1] ?? ''));
      if (payload.exp) setExpiresAt(payload.exp * 1000);
    } catch { /* not a JWT */ }
  }, []);
  // Formatted at render time so it follows the interface language
  const expires = expiresAt ? new Date(expiresAt).toLocaleString(dateLocale(), { dateStyle: 'medium', timeStyle: 'short' }) : '';
  return (
    <Section title={t('settings.session.title')} hint={expires ? t('settings.session.hint', { date: expires }) : undefined}>
      <Button variant="secondary" onClick={() => { logout(); navigate('/login', { replace: true }); }}>{t('common.logout')}</Button>
    </Section>
  );
}
