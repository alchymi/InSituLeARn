import { pb } from './pb';
import { currentLang, i18n } from '../i18n';
import { UserError } from './errors';

/**
 * Learner ID card — an anonymous identity generated on the device.
 *
 *  code   = PocketBase username of the `learners` auth collection (e.g. "K7Q4-M2XD")
 *  secret = its password (16 random chars)
 *
 * Both are kept in localStorage and printed on the card (QR → /carte#c=<code>&s=<secret>; the
 * fragment never reaches the server logs). Whoever holds the card can resume the progress on
 * any device. No email, no personal data.
 */

export interface LearnerCard {
  id: string;
  code: string;
  secret: string;
  displayName: string;
  created: string;
}

const STORAGE_KEY = 'insitu:learner';
// Crockford base32: no I, L, O, U — easy to read and to type
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function randomChars(n: number) {
  const bytes = new Uint8Array(n);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ALPHABET[b % 32]).join('');
}

/**
 * Pseudonym word lists per interface language: the name is generated in the language in use when
 * the card is created, then stored on the card (never re-translated).
 *  fr: "<Animal> <trait>": masculine nouns + masculine adjectives ("Hibou curieux").
 *  en: "<Trait> <Animal>" ("Curious Owl").
 *  de: "<Trait> <Animal>": adjective without article = strong declension, -er / -e / -es for a
 *      masculine / feminine / neuter noun ("Neugieriger Fuchs", "Kluge Eule", "Flinkes Reh").
 */
const FR_ANIMALS = ['Lynx', 'Hibou', 'Renard', 'Castor', 'Faucon', 'Loup', 'Héron', 'Dauphin', 'Colibri', 'Bison', 'Panda', 'Koala', 'Tigre', 'Manchot', 'Chamois', 'Blaireau', 'Goéland', 'Cerf', 'Ours', 'Martin-pêcheur'];
const FR_TRAITS = ['agile', 'curieux', 'habile', 'brave', 'calme', 'sage', 'malin', 'tenace', 'lucide', 'intrépide', 'attentif', 'patient', 'rapide', 'discret', 'vaillant', 'inventif'];
const EN_ANIMALS = ['Lynx', 'Owl', 'Fox', 'Beaver', 'Falcon', 'Wolf', 'Heron', 'Dolphin', 'Hummingbird', 'Bison', 'Panda', 'Koala', 'Tiger', 'Penguin', 'Chamois', 'Badger', 'Seagull', 'Stag', 'Bear', 'Kingfisher'];
const EN_TRAITS = ['Agile', 'Curious', 'Clever', 'Brave', 'Calm', 'Wise', 'Smart', 'Tenacious', 'Bright', 'Fearless', 'Attentive', 'Patient', 'Swift', 'Quiet', 'Valiant', 'Inventive'];
const DE_ANIMALS: Array<[name: string, gender: 'm' | 'f' | 'n']> = [
  ['Luchs', 'm'], ['Uhu', 'm'], ['Fuchs', 'm'], ['Biber', 'm'], ['Falke', 'm'], ['Wolf', 'm'], ['Reiher', 'm'], ['Delfin', 'm'],
  ['Kolibri', 'm'], ['Bison', 'm'], ['Panda', 'm'], ['Koala', 'm'], ['Tiger', 'm'], ['Pinguin', 'm'], ['Dachs', 'm'], ['Hirsch', 'm'],
  ['Bär', 'm'], ['Eisvogel', 'm'], ['Eule', 'f'], ['Gämse', 'f'], ['Möwe', 'f'], ['Reh', 'n'], ['Murmeltier', 'n'], ['Eichhörnchen', 'n'],
];
/** Adjective stems (lower case). */
const DE_TRAITS = ['flink', 'neugierig', 'geschickt', 'mutig', 'ruhig', 'weise', 'schlau', 'zäh', 'klug', 'kühn', 'aufmerksam', 'geduldig', 'schnell', 'leise', 'tapfer', 'erfinderisch'];
const DE_ENDINGS = { m: 'er', f: 'e', n: 'es' } as const;

function pick<T>(list: readonly T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}

/** Random pseudonym in the current interface language. */
function randomName(): string {
  switch (currentLang()) {
    case 'en':
      return `${pick(EN_TRAITS)} ${pick(EN_ANIMALS)}`;
    case 'de': {
      const [animal, gender] = pick(DE_ANIMALS);
      const stem = pick(DE_TRAITS);
      const ending = DE_ENDINGS[gender];
      const adjective = stem.endsWith('e') ? stem + ending.slice(1) : stem + ending; // weise → weiser / weise / weises
      return `${adjective[0].toUpperCase()}${adjective.slice(1)} ${animal}`;
    }
    default:
      return `${pick(FR_ANIMALS)} ${pick(FR_TRAITS)}`;
  }
}

/** "k7q4 m2xd" → "K7Q4-M2XD"; returns null if it can't be a card code. */
export function normalizeCode(input: string): string | null {
  const raw = input.toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (raw.length !== 8 || [...raw].some((ch) => !ALPHABET.includes(ch))) return null;
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}

export function normalizeSecret(input: string): string {
  return input.toUpperCase().replace(/[^0-9A-Z]/g, '');
}

/** Secret shown in groups of 4 for manual entry. */
export function formatSecret(secret: string) {
  return secret.match(/.{1,4}/g)?.join('-') ?? secret;
}

export function cardUrl(card: Pick<LearnerCard, 'code' | 'secret'>) {
  return `${window.location.origin}/carte#c=${encodeURIComponent(card.code)}&s=${encodeURIComponent(card.secret)}`;
}

/** Parse the fragment of a card URL (also accepts a full URL scanned from a QR code). */
export function parseCardUrl(input: string): { code: string; secret: string } | null {
  const hash = input.includes('#') ? input.slice(input.indexOf('#') + 1) : input;
  const params = new URLSearchParams(hash);
  const code = normalizeCode(params.get('c') || '');
  const secret = normalizeSecret(params.get('s') || '');
  return code && secret.length >= 12 ? { code, secret } : null;
}

export function loadCard(): LearnerCard | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as LearnerCard) : null;
  } catch {
    return null;
  }
}

function saveCard(card: LearnerCard) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(card)); } catch { /* private mode */ }
  window.dispatchEvent(new Event('insitu:learner'));
}

function isLearnerSession() {
  return pb.authStore.isValid && (pb.authStore.record as { collectionName?: string } | null)?.collectionName === 'learners';
}

async function login(code: string, secret: string) {
  const auth = await pb.collection('learners').authWithPassword(code, secret);
  return auth.record;
}

async function createCard(): Promise<LearnerCard> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const code = normalizeCode(randomChars(8))!;
    const secret = randomChars(16);
    const displayName = randomName();
    try {
      await pb.collection('learners').create({ username: code, password: secret, passwordConfirm: secret, displayName });
    } catch (err) {
      if ((err as { status?: number }).status === 400 && attempt < 2) continue; // code already taken
      throw err;
    }
    const record = await login(code, secret);
    const card = { id: record.id, code, secret, displayName, created: record.created };
    saveCard(card);
    return card;
  }
  throw new UserError(i18n.t('card.errors.cannotCreate'));
}

let pending: Promise<LearnerCard> | null = null;

/** Current card, logged in — created on first use. Concurrent callers share one creation. */
export function ensureLearner(): Promise<LearnerCard> {
  if (!pending) {
    pending = (async () => {
      const card = loadCard();
      if (card) {
        if (isLearnerSession() && pb.authStore.record?.id === card.id) return card;
        try {
          await login(card.code, card.secret);
          return card;
        } catch (err) {
          // Card deleted server-side → start a fresh one; network errors propagate.
          if ((err as { status?: number }).status !== 400) throw err;
        }
      }
      return createCard();
    })().finally(() => { pending = null; });
  }
  return pending;
}

/** Use an existing card on this device (scanned or typed). */
export async function restoreCard(code: string, secret: string): Promise<LearnerCard> {
  const record = await login(code, secret);
  const card = { id: record.id, code, secret, displayName: (record.displayName as string) || code, created: record.created };
  saveCard(card);
  return card;
}

export async function renameCard(displayName: string): Promise<LearnerCard> {
  const card = await ensureLearner();
  await pb.collection('learners').update(card.id, { displayName });
  const next = { ...card, displayName };
  saveCard(next);
  return next;
}

/** Forget the card on this device only (it still exists and can be restored). */
export function forgetCard() {
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
  if (isLearnerSession()) pb.authStore.clear();
  window.dispatchEvent(new Event('insitu:learner'));
}

/** Delete the card and all its server-side data (progress, quiz results). */
export async function deleteCard() {
  if (!loadCard()) return;
  const card = await ensureLearner();
  await pb.collection('learners').delete(card.id);
  forgetCard();
}
