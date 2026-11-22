import { i18n } from '../i18n';

/**
 * French messages thrown by the PocketBase hooks (server/pocketbase/pb_hooks/insitu_auth.pb.js)
 * → translated text. Any other message is shown unchanged.
 */
const SERVER_ERRORS = {
  'Inscription par mot de passe désactivée : utilise la connexion SSO.': 'serverErrors.passwordSignupDisabled',
  'Les inscriptions sont fermées : demande un compte à un administrateur.': 'serverErrors.signupClosed',
  'Compte inconnu : demande un accès à un administrateur.': 'serverErrors.unknownAccount',
} as const;

export function translateServerError(message: string): string {
  const key = SERVER_ERRORS[message.trim() as keyof typeof SERVER_ERRORS];
  return key ? i18n.t(key) : message;
}
