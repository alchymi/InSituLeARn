import { create } from 'zustand';
import { pb } from '../lib/pb';
import type { UserRecord } from '../types';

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
    set({ user: (pb.authStore.model as UserRecord | null) ?? null });
  }, false);

  return {
    user: (pb.authStore.model as UserRecord | null) ?? null,
    ready: false,

    hydrate: () => {
      // PB SDK restores the session from localStorage on import. Refresh it in the
      // background so role changes (e.g. promoted to super admin) are picked up.
      set({ user: (pb.authStore.model as UserRecord | null) ?? null, ready: true });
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
