import PocketBase, { ClientResponseError, type RecordModel } from 'pocketbase';
import { expect } from '@playwright/test';
import { PB_URL } from './env';

/** Smallest valid PNG (1×1, transparent) — enough to satisfy the sourceImage mime check. */
export const PNG_1x1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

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
  return { pb, id: pb.authStore.model!.id, email, password };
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

/** Assert that a PocketBase call is refused by the API rules (400/403/404 depending on the rule). */
export async function expectRejected(call: Promise<unknown>) {
  let error: unknown = null;
  try {
    await call;
  } catch (e) {
    error = e;
  }
  expect(error, 'the request should have been rejected by the API rules').toBeInstanceOf(ClientResponseError);
  expect([400, 403, 404]).toContain((error as ClientResponseError).status);
}
