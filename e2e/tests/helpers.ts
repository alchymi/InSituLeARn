import PocketBase, { ClientResponseError, type RecordModel } from 'pocketbase';
import { expect, type Page } from '@playwright/test';
import { EDITOR_URL, MOCK_OIDC_URL, PB_ADMIN, PB_URL } from './env';

/** Smallest valid PNG (1×1, transparent) — enough to satisfy the sourceImage mime check. */
export const PNG_1x1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

/** Minimal MP3 (ID3v2 header + one silent MPEG frame header) — detected as audio/mpeg. */
// PocketBase ≥ 0.23 sniffs the content: a lone MPEG frame is not recognized as audio/mpeg any more,
// 3+ consecutive frames are. 4 frames of 417 bytes (MPEG-1 Layer III, 128 kbit/s, 44.1 kHz).
const MP3_FRAME = Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x64]), Buffer.alloc(413)]);
export const MP3_TINY = Buffer.concat([
  Buffer.from('ID3'),
  Buffer.from([0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]),
  MP3_FRAME, MP3_FRAME, MP3_FRAME, MP3_FRAME,
]);

export function uid(prefix = '') {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function anonClient() {
  const pb = new PocketBase(PB_URL);
  pb.autoCancellation(false);
  return pb;
}

export interface TestUser {
  pb: PocketBase;
  id: string;
  email: string;
  password: string;
}

/** Self-register a fresh editor account through the public API and log in. */
export async function newUser(label: string): Promise<TestUser> {
  const pb = anonClient();
  const email = `${uid(label + '-')}@e2e.test`;
  const password = 'e2e-password-123';
  await pb.collection('users').create({ email, password, passwordConfirm: password, name: label });
  await pb.collection('users').authWithPassword(email, password);
  return { pb, id: pb.authStore.record!.id, email, password };
}

export interface Seeded {
  experience: RecordModel;
  target: RecordModel;
  content: RecordModel;
}

/** Create experience → target → text content owned by `user`, exactly like the editor does. */
export async function seedExperience(
  user: TestUser,
  opts: { published?: boolean; title?: string; contentTitle?: string } = {}
): Promise<Seeded> {
  const published = opts.published ?? true;
  const experience = await user.pb.collection('experiences').create({
    title: opts.title ?? 'Quête e2e',
    slug: uid('e2e-'),
    status: published ? 'published' : 'draft',
    navigationMode: 'free',
    isPublic: published,
    createdBy: user.id,
  });

  const form = new FormData();
  form.append('experience', experience.id);
  form.append('name', 'Cible 1');
  form.append('sourceImage', new Blob([PNG_1x1], { type: 'image/png' }), 'target.png');
  form.append('compiledTarget', new Blob([new Uint8Array([1, 2, 3])]), 'target.mind');
  form.append('order', '0');
  form.append('isActive', 'true');
  const target = await user.pb.collection('targets').create(form);

  if (published) {
    // Placeholder .mind so the learner app treats the quest as AR-capable (not a real MindAR file).
    // compiledTargetIds is left unset on purpose: it mimics a publication made before it existed.
    const mind = new FormData();
    mind.append('compiledTargets', new Blob([new Uint8Array([4, 5, 6])]), 'experience.mind');
    await user.pb.collection('experiences').update(experience.id, mind);
  }

  const content = await user.pb.collection('ar_contents').create({
    experience: experience.id,
    target: target.id,
    type: 'text',
    title: opts.contentTitle ?? 'Contenu légitime',
    body: 'Texte pédagogique',
    isVisible: true,
    actionType: 'none',
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
  });

  return { experience, target, content };
}

/** PocketBase dashboard admin ("superuser") — bypasses API rules, used to configure the instance. */
export async function pbAdmin() {
  const pb = anonClient();
  await pb.collection('_superusers').authWithPassword(PB_ADMIN.email, PB_ADMIN.password);
  return pb;
}

export type SignupMode = 'open' | 'sso' | 'closed';

export async function setSignupMode(mode: SignupMode) {
  await (await pbAdmin()).collection('app_settings').update('insitusettings1', { signupMode: mode });
}

/** Enable (or disable) the generic OIDC provider pointing at the mock IdP — what an admin does for Authentik. */
export async function configureOidc(enabled: boolean, displayName = 'Authentik (test)') {
  // PocketBase ≥ 0.23: OAuth2 providers are configured per auth collection (users → Options → OAuth2).
  const admin = await pbAdmin();
  const users = await admin.collections.getOne('users');
  await admin.collections.update('users', {
    oauth2: {
      ...users.oauth2,
      enabled,
      providers: enabled ? [{
        name: 'oidc',
        clientId: 'insitu-editor',
        clientSecret: 'e2e-secret',
        authURL: `${MOCK_OIDC_URL}/authorize`,
        tokenURL: `${MOCK_OIDC_URL}/token`,
        userInfoURL: `${MOCK_OIDC_URL}/userinfo`,
        displayName,
        pkce: true,
      }] : [],
    },
  });
}

/** Choose who "logs in" at the mock identity provider. */
export async function setIdpIdentity(identity: { sub: string; email: string; name: string; email_verified?: boolean }) {
  const res = await fetch(`${MOCK_OIDC_URL}/__e2e/identity`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email_verified: true, ...identity }),
  });
  if (!res.ok) throw new Error(`mock IdP: HTTP ${res.status}`);
}

export interface TestLearner {
  pb: PocketBase;
  id: string;
  code: string;
  secret: string;
}

/** A learner ID card created through the public API, like the learner app does. */
export async function newLearner(): Promise<TestLearner> {
  const pb = anonClient();
  const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  const pick = (n: number) => Array.from({ length: n }, () => alphabet[Math.floor(Math.random() * 32)]).join('');
  const code = `${pick(4)}-${pick(4)}`;
  const secret = pick(16);
  await pb.collection('learners').create({ username: code, password: secret, passwordConfirm: secret, displayName: 'Testeur' });
  await pb.collection('learners').authWithPassword(code, secret);
  return { pb, id: pb.authStore.record!.id, code, secret };
}

export interface ContentSeed {
  type: 'text' | 'info' | 'image' | 'video' | 'audio' | 'model3d' | 'embed' | 'document';
  title?: string;
  body?: string;
  embedUrl?: string;
  /** Uploaded into `media`. */
  file?: { data: Buffer; name: string; type: string };
  /** Uploaded into `document` (type "document", any file). */
  document?: { data: Buffer; name: string; type: string };
  /** 'fiche' = item of the spot's collectible info sheet. */
  placement?: 'scene' | 'fiche';
}

/** Minimal PDF — served inline by PocketBase (the browser's viewer opens it). */
export const PDF_TINY = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

/** A quest made only of QR spots (no AR image, no .mind) — what the editor produces for QR-only quests. */
export async function seedQrQuest(
  user: TestUser,
  opts: {
    published?: boolean; title?: string; spotId?: string; spotName?: string; contents?: ContentSeed[];
    /** Extra experience fields (theme, brandColor, brandName…). */
    experience?: Record<string, unknown>;
  } = {}
) {
  const published = opts.published ?? true;
  const experience = await user.pb.collection('experiences').create({
    title: opts.title ?? 'Quête QR',
    slug: uid('qr-'),
    status: published ? 'published' : 'draft',
    navigationMode: 'free',
    isPublic: published,
    createdBy: user.id,
    compiledTargetIds: [],
    ...opts.experience,
  });
  const spot = await user.pb.collection('targets').create({
    ...(opts.spotId ? { id: opts.spotId } : {}),
    experience: experience.id,
    name: opts.spotName ?? 'Spot QR',
    kind: 'qr',
    order: 0,
    isActive: true,
  });
  const contents: RecordModel[] = [];
  for (const [i, c] of (opts.contents ?? [{ type: 'text', title: 'Consigne', body: 'Porter les EPI.' }]).entries()) {
    const form = new FormData();
    form.append('experience', experience.id);
    form.append('target', spot.id);
    form.append('type', c.type);
    form.append('order', String(i));
    form.append('isVisible', 'true');
    if (c.title) form.append('title', c.title);
    if (c.body) form.append('body', c.body);
    if (c.embedUrl) form.append('embedUrl', c.embedUrl);
    if (c.file) form.append('media', new Blob([c.file.data], { type: c.file.type }), c.file.name);
    if (c.document) form.append('document', new Blob([c.document.data], { type: c.document.type }), c.document.name);
    if (c.placement) form.append('placement', c.placement);
    contents.push(await user.pb.collection('ar_contents').create(form));
  }
  return { experience, spot, contents };
}

export const SAMPLE_QUESTIONS = [
  {
    id: 'q1', text: 'Que fait-on avant d’ouvrir l’armoire ?', multiple: false, explanation: 'Toujours consigner d’abord.',
    choices: [{ id: 'a', text: 'On consigne', correct: true }, { id: 'b', text: 'On ouvre directement', correct: false }],
  },
  {
    id: 'q2', text: 'Quels EPI sont obligatoires ?', multiple: true,
    choices: [{ id: 'a', text: 'Gants isolants', correct: true }, { id: 'b', text: 'Écran facial', correct: true }, { id: 'c', text: 'Casquette', correct: false }],
  },
];

export async function seedQuiz(
  user: TestUser, experienceId: string, targetId: string, questions = SAMPLE_QUESTIONS, extra: Record<string, unknown> = {}
) {
  return user.pb.collection('quizzes').create({
    experience: experienceId, target: targetId, title: 'Quiz sécurité', questions, passPercent: 60, isActive: true, ...extra,
  });
}

/** Log an API-created editor into the back-office UI. */
export async function loginEditor(page: Page, user: TestUser) {
  await page.goto(`${EDITOR_URL}/login`);
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Mot de passe').fill(user.password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('heading', { name: 'Mes quêtes' })).toBeVisible();
}

/** Assert that a PocketBase call is refused (400/401/403/404 depending on the rule or route). */
export async function expectRejected(call: Promise<unknown>) {
  let error: unknown = null;
  try {
    await call;
  } catch (e) {
    error = e;
  }
  expect(error, 'the request should have been rejected by the API rules').toBeInstanceOf(ClientResponseError);
  expect([400, 401, 403, 404]).toContain((error as ClientResponseError).status);
}
