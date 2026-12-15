import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LanguageSelect } from '../ui/LanguageSelect';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useNavigate } from 'react-router-dom';
import { pb } from '../lib/pb';
import { useAuth } from '../stores/auth';
import { Button, Input, Label, FieldError, Logo, Spinner } from '../ui';
import { i18n } from '../i18n';
import { translateServerError } from '../lib/serverErrors';

// Built at validation time so the messages follow the interface language.
const loginSchema = () => z.object({
  email: z.string().email(i18n.t('auth.errors.invalidEmail')),
  password: z.string().min(8, i18n.t('auth.errors.passwordMin')),
});

const registerSchema = () => loginSchema().extend({
  name: z.string().min(1, i18n.t('common.required')).max(80, i18n.t('auth.errors.tooLong')),
});

type RegisterInput = z.infer<ReturnType<typeof registerSchema>>;

type SignupMode = 'open' | 'sso' | 'closed';

interface AuthOptions {
  /** OAuth2 / OIDC providers enabled in PocketBase (Settings → Auth providers). */
  providers: Array<{ name: string; displayName: string }>;
  /** Email + password enabled on the users collection. */
  password: boolean;
  signupMode: SignupMode;
}

/**
 * Provider-agnostic login: whatever PocketBase has enabled is offered — SSO buttons for
 * each OAuth2/OIDC provider (Authentik, Keycloak, Entra ID, Google…) and/or the
 * email + password form. Nothing to change here to plug a new identity provider.
 */
async function loadAuthOptions(): Promise<AuthOptions> {
  const [methods, config] = await Promise.all([
    pb.collection('users').listAuthMethods(),
    pb.send<{ signupMode: SignupMode }>('/api/insitu/auth-config', { method: 'GET' }).catch(() => ({ signupMode: 'open' as SignupMode })),
  ]);
  return {
    providers: (methods.oauth2?.enabled ? methods.oauth2.providers ?? [] : []).map((p) => ({ name: p.name, displayName: p.displayName || p.name })),
    password: !!methods.password?.enabled,
    signupMode: config.signupMode,
  };
}

export default function AuthPage() {
  const [options, setOptions] = useState<AuthOptions | null>(null);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { login, loginWithProvider, register: registerUser } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const [ssoBusy, setSsoBusy] = useState<string | null>(null);

  useEffect(() => {
    loadAuthOptions()
      .then(setOptions)
      .catch(() => setOptions({ providers: [], password: true, signupMode: 'open' }));
  }, []);

  const canRegister = !!options && options.password && options.signupMode === 'open';
  const isRegister = mode === 'register' && canRegister;

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
  } = useForm<RegisterInput>({
    resolver: zodResolver(isRegister ? registerSchema() : loginSchema()),
    defaultValues: { email: '', password: '', name: '' },
  });

  async function onSubmit(values: RegisterInput) {
    setServerError(null);
    try {
      if (isRegister) {
        await registerUser(values.email, values.password, values.name);
      } else {
        await login(values.email, values.password);
      }
      navigate('/', { replace: true });
    } catch (err) {
      const msg = (err as { message?: string })?.message;
      setServerError(msg ? translateServerError(msg) : t('auth.errors.failed'));
    }
  }

  async function sso(provider: string) {
    setServerError(null);
    setSsoBusy(provider);
    try {
      await loginWithProvider(provider);
      navigate('/', { replace: true });
    } catch (err) {
      const data = err as { response?: { message?: string }; message?: string };
      const msg = data.response?.message || data.message;
      setServerError(msg ? translateServerError(msg) : t('auth.errors.ssoFailed'));
    } finally {
      setSsoBusy(null);
    }
  }

  function switchMode(next: 'login' | 'register') {
    setMode(next);
    reset();
    setServerError(null);
  }

  return (
    <div className="relative min-h-full grid place-items-center p-8" style={{ background: 'radial-gradient(circle at 50% 0%, rgba(59,130,246,0.10), transparent 50%), #09090B' }}>
      <LanguageSelect className="absolute top-4 right-4 w-36" />
      <div className="w-full max-w-[400px]">
        <div className="flex items-center gap-2.5 mb-10">
          <Logo size={36} />
          <span className="font-semibold text-[15px]">InSitu AR</span>
        </div>

        <h1 className="heading-tighter text-[32px] font-semibold leading-tight">
          {isRegister ? t('auth.registerTitle') : t('auth.loginTitle')}
        </h1>
        {canRegister && (
          <p className="mt-3 text-zinc-400 text-[14px]">
            {isRegister ? t('auth.haveAccount') : t('auth.firstTime')}
            <button
              type="button"
              onClick={() => switchMode(isRegister ? 'login' : 'register')}
              className="text-blue-400 hover:text-blue-300 underline-offset-4 hover:underline"
            >
              {isRegister ? t('auth.login') : t('auth.createAccount')}
            </button>.
          </p>
        )}

        {!options && (
          <div className="mt-8 flex items-center gap-2 text-zinc-500 text-[13px]"><Spinner className="w-4 h-4" /> {t('common.loading')}</div>
        )}

        {options && !isRegister && options.providers.length > 0 && (
          <div className="mt-8 space-y-2" data-testid="sso-providers">
            {options.providers.map((p) => (
              <Button key={p.name} type="button" variant="secondary" size="lg" className="w-full"
                      loading={ssoBusy === p.name} disabled={!!ssoBusy} onClick={() => sso(p.name)}>
                {t('auth.continueWith', { provider: p.displayName })}
              </Button>
            ))}
            {options.signupMode === 'sso' && (
              <p className="text-[12px] text-zinc-500 pt-1">{t('auth.ssoAutoCreate')}</p>
            )}
          </div>
        )}

        {options && !isRegister && options.providers.length > 0 && options.password && (
          <div className="mt-6 flex items-center gap-3 text-[11px] text-zinc-600 uppercase tracking-wider">
            <span className="h-px flex-1 bg-white/10" /> {t('auth.or')} <span className="h-px flex-1 bg-white/10" />
          </div>
        )}

        {options && options.password && (
          <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
            {isRegister && (
              <div>
                <Label htmlFor="name">{t('auth.displayName')}</Label>
                <Input id="name" {...register('name')} invalid={!!errors.name} placeholder="Jimmy" />
                <FieldError>{errors.name?.message}</FieldError>
              </div>
            )}

            <div>
              <Label htmlFor="email">{t('auth.email')}</Label>
              <Input id="email" type="email" {...register('email')} invalid={!!errors.email} placeholder="hello@example.com" autoComplete="email" />
              <FieldError>{errors.email?.message}</FieldError>
            </div>

            <div>
              <Label htmlFor="password">{t('auth.password')}</Label>
              <Input id="password" type="password" {...register('password')} invalid={!!errors.password} placeholder="••••••••" autoComplete={isRegister ? 'new-password' : 'current-password'} />
              <FieldError>{errors.password?.message}</FieldError>
            </div>

            <Button type="submit" loading={isSubmitting} size="lg" className="w-full mt-2">
              {isRegister ? t('auth.createAccountSubmit') : t('auth.login')}
            </Button>
          </form>
        )}

        {options && !options.password && options.providers.length === 0 && (
          <p className="mt-8 text-[13px] text-amber-300">{t('auth.noMethod')}</p>
        )}

        {serverError && (
          <div className="mt-4 rounded-lg border border-red-500/30 bg-red-500/[0.06] px-3 py-2 text-[12px] text-red-300" role="alert">
            {serverError}
          </div>
        )}

        {options?.signupMode === 'closed' && (
          <p className="mt-6 text-[12px] text-zinc-500">{t('auth.noAccountClosed')}</p>
        )}

        <p className="mt-6 text-center text-[11px] text-zinc-500">InSitu AR · PocketBase 0.43.1</p>
      </div>
    </div>
  );
}
