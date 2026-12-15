import { create } from 'zustand';
import { pb } from '../lib/pb';
import type { UserRecord } from '../types';
import { currentLang, isLang, setLanguage } from '../i18n';

/** The language saved on the account wins over this browser's (same editor on every device). */
function applyAccountLanguage(user: UserRecord | null) {
  if (user && isLang(user.language) && user.language !== currentLang()) void setLanguage(user.language);
}

interface AuthState {
  user: UserRecord | null;
  ready: boolean;
  hydrate: () => void;
  login: (email: string, password: string) => Promise<void>;
  /** Any OAuth2 / OpenID Connect provider enabled in PocketBase (Authentik, Entra ID, Google…). */
  loginWithProvider: (provider: string) => Promise<void>;
  register: (email: string, password: string, name?: string) => Promise<void>;
  logout: () => void;
}

export const isSuperAdmin = (user: UserRecord | null) => user?.role === 'admin';

export const useAuth = create<AuthState>((set) => {
  // Hydrate listener
  pb.authStore.onChange(() => {
    const user = (pb.authStore.record as UserRecord | null) ?? null;
    set({ user });
    applyAccountLanguage(user);
  }, false);

  return {
    user: (pb.authStore.record as UserRecord | null) ?? null,
    ready: false,

    hydrate: () => {
      // PB SDK restores the session from localStorage on import. Refresh it in the
      // background so role changes (e.g. promoted to super admin) are picked up.
      const user = (pb.authStore.record as UserRecord | null) ?? null;
      set({ user, ready: true });
      applyAccountLanguage(user);
      if (pb.authStore.isValid) {
        pb.collection('users').authRefresh().catch((err) => {
          if ((err as { status?: number }).status === 401 || (err as { status?: number }).status === 404) pb.authStore.clear();
        });
      }
    },

    login: async (email, password) => {
      await pb.collection('users').authWithPassword(email, password);
    },

    loginWithProvider: async (provider) => {
      // Open the popup synchronously (inside the click) so Safari / iOS don't block it,
      // then let the SDK point it to the provider once its realtime channel is ready.
      const popup = window.open('', 'insitu-sso', 'width=520,height=720');
      try {
        await pb.collection('users').authWithOAuth2({
          provider,
          urlCallback: (url) => {
            if (popup && !popup.closed) popup.location.href = url;
            else window.location.href = url;
          },
        });
      } finally {
        if (popup && !popup.closed) popup.close();
      }
    },

    register: async (email, password, name) => {
      await pb.collection('users').create({
        email,
        password,
        passwordConfirm: password,
        name: name || email.split('@')[0],
        emailVisibility: true,
      });
      await pb.collection('users').authWithPassword(email, password);
    },

    logout: () => {
      pb.authStore.clear();
    },
  };
});
