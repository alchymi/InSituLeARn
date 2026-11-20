import { test, expect } from '@playwright/test';
import { anonClient, expectRejected, MP3_TINY, newUser, seedExperience, uid, type Seeded, type TestUser } from './helpers';

/**
 * API rules — run against a real PocketBase 0.22.57 with the repo's migrations.
 * "alice" is a legitimate author with a published experience; "mallory" is any
 * self-registered account trying to tamper with it.
 */
test.describe('PocketBase API rules', () => {
  let alice: TestUser;
  let mallory: TestUser;
  let aliceExp: Seeded;
  let malloryExp: Seeded;

  test.beforeAll(async () => {
    alice = await newUser('alice');
    mallory = await newUser('mallory');
    aliceExp = await seedExperience(alice, { published: true, title: 'Quête d’Alice' });
    malloryExp = await seedExperience(mallory, { published: false, contentTitle: 'Contenu injecté' });
  });

  test.describe('public (anonymous) access', () => {
    test('reads a published + public experience and its contents', async () => {
      const pb = anonClient();
      const exp = await pb.collection('experiences').getOne(aliceExp.experience.id);
      expect(exp.title).toBe('Quête d’Alice');
      const contents = await pb.collection('ar_contents').getFullList({
        filter: pb.filter('experience = {:id}', { id: aliceExp.experience.id }),
      });
      expect(contents.map((c) => c.id)).toEqual([aliceExp.content.id]);
    });

    test('cannot read a draft experience', async () => {
      await expectRejected(anonClient().collection('experiences').getOne(malloryExp.experience.id));
    });

    test('cannot write anything', async () => {
      const pb = anonClient();
      await expectRejected(pb.collection('ar_contents').update(aliceExp.content.id, { title: 'pwned' }));
      await expectRejected(pb.collection('experiences').delete(aliceExp.experience.id));
    });
  });

  test.describe('cross-tenant tampering', () => {
    test('cannot move own content into another author’s experience', async () => {
      await expectRejected(
        mallory.pb.collection('ar_contents').update(malloryExp.content.id, {
          experience: aliceExp.experience.id,
          target: aliceExp.target.id,
        })
      );
      // What learners see on alice's published experience is unchanged.
      const pb = anonClient();
      const contents = await pb.collection('ar_contents').getFullList({
        filter: pb.filter('experience = {:id}', { id: aliceExp.experience.id }),
      });
      expect(contents.map((c) => c.title)).toEqual(['Contenu légitime']);
    });

    test('cannot re-point own content to another author’s target', async () => {
      await expectRejected(
        mallory.pb.collection('ar_contents').update(malloryExp.content.id, { target: aliceExp.target.id })
      );
    });

    test('cannot create content attached to another author’s target', async () => {
      await expectRejected(
        mallory.pb.collection('ar_contents').create({
          experience: malloryExp.experience.id,
          target: aliceExp.target.id,
          type: 'text',
          title: 'Contenu injecté',
          isVisible: true,
        })
      );
    });

    test('cannot move own target into another author’s experience', async () => {
      await expectRejected(
        mallory.pb.collection('targets').update(malloryExp.target.id, { experience: aliceExp.experience.id })
      );
    });

    test('cannot create an experience on behalf of someone else', async () => {
      await expectRejected(
        mallory.pb.collection('experiences').create({
          title: 'Spam',
          slug: uid('spam-'),
          status: 'draft',
          navigationMode: 'free',
          createdBy: alice.id,
        })
      );
    });

    test('cannot hand over own experience to someone else', async () => {
      await expectRejected(
        mallory.pb.collection('experiences').update(malloryExp.experience.id, { createdBy: alice.id })
      );
    });

    test('cannot edit or delete another author’s records', async () => {
      await expectRejected(mallory.pb.collection('ar_contents').update(aliceExp.content.id, { title: 'pwned' }));
      await expectRejected(mallory.pb.collection('targets').delete(aliceExp.target.id));
      await expectRejected(mallory.pb.collection('experiences').update(aliceExp.experience.id, { title: 'pwned' }));
    });
  });

  test.describe('users', () => {
    test('cannot self-register with a role', async () => {
      const pb = anonClient();
      const email = `${uid('role-')}@e2e.test`;
      await expectRejected(
        pb.collection('users').create({ email, password: 'e2e-password-123', passwordConfirm: 'e2e-password-123', role: 'admin' })
      );
    });

    test('cannot grant themselves a role', async () => {
      await expectRejected(mallory.pb.collection('users').update(mallory.id, { role: 'admin' }));
    });

    test('can still update their own profile', async () => {
      const updated = await mallory.pb.collection('users').update(mallory.id, { name: 'Mallory renamed' });
      expect(updated.name).toBe('Mallory renamed');
    });
  });

  test.describe('QR spots', () => {
    test('a QR spot needs no image and resolves publicly to its quest', async () => {
      const spot = await alice.pb.collection('targets').create({
        experience: aliceExp.experience.id, name: 'Spot QR', kind: 'qr', isActive: true,
      });
      expect(spot.sourceImage).toBe('');
      const pub = await anonClient().collection('targets').getOne(spot.id, { expand: 'experience' });
      expect(pub.expand?.experience?.slug).toBe(aliceExp.experience.slug);
      await alice.pb.collection('targets').delete(spot.id);
    });

    test('a QR spot of a draft quest is not public', async () => {
      const spot = await mallory.pb.collection('targets').create({
        experience: malloryExp.experience.id, name: 'Spot QR', kind: 'qr', isActive: true,
      });
      await expectRejected(anonClient().collection('targets').getOne(spot.id));
    });

    test('an unknown spot kind is refused', async () => {
      await expectRejected(
        alice.pb.collection('targets').create({ experience: aliceExp.experience.id, name: 'X', kind: 'nfc', isActive: true })
      );
    });
  });

  test.describe('media content types', () => {
    test('video (link) and audio (uploaded file) contents are accepted and publicly readable', async () => {
      const video = await alice.pb.collection('ar_contents').create({
        experience: aliceExp.experience.id,
        target: aliceExp.target.id,
        type: 'video',
        title: 'Démo',
        embedUrl: 'https://youtu.be/dQw4w9WgXcQ',
        isVisible: true,
      });
      const form = new FormData();
      form.append('experience', aliceExp.experience.id);
      form.append('target', aliceExp.target.id);
      form.append('type', 'audio');
      form.append('title', 'Consigne audio');
      form.append('isVisible', 'true');
      form.append('media', new Blob([MP3_TINY], { type: 'audio/mpeg' }), 'consigne.mp3');
      const audio = await alice.pb.collection('ar_contents').create(form);
      expect(audio.media).toMatch(/\.mp3$/);

      const pb = anonClient();
      const types = (await pb.collection('ar_contents').getFullList({
        filter: pb.filter('experience = {:id}', { id: aliceExp.experience.id }),
      })).map((c) => c.type);
      expect(types).toEqual(expect.arrayContaining(['video', 'audio']));

      await alice.pb.collection('ar_contents').delete(video.id);
      await alice.pb.collection('ar_contents').delete(audio.id);
    });

    test('an unknown content type is refused', async () => {
      await expectRejected(
        alice.pb.collection('ar_contents').create({
          experience: aliceExp.experience.id, target: aliceExp.target.id, type: 'h5p', isVisible: true,
        })
      );
    });
  });

  test.describe('legitimate editor operations keep working', () => {
    test('owner updates content fields, including resending the same relations', async () => {
      const updated = await alice.pb.collection('ar_contents').update(aliceExp.content.id, {
        title: 'Contenu légitime',
        positionX: 0.25,
        rotationZ: 45,
        experience: aliceExp.experience.id,
        target: aliceExp.target.id,
      });
      expect(updated.positionX).toBe(0.25);
    });

    test('owner publishes / unpublishes', async () => {
      const draft = await alice.pb.collection('experiences').update(aliceExp.experience.id, { status: 'draft' });
      expect(draft.status).toBe('draft');
      const back = await alice.pb.collection('experiences').update(aliceExp.experience.id, { status: 'published' });
      expect(back.status).toBe('published');
    });

    test('owner deletes own content', async () => {
      const extra = await alice.pb.collection('ar_contents').create({
        experience: aliceExp.experience.id,
        target: aliceExp.target.id,
        type: 'text',
        title: 'À supprimer',
        isVisible: true,
      });
      await alice.pb.collection('ar_contents').delete(extra.id);
    });
  });
});
