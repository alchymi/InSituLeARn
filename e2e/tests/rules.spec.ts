import { test, expect } from '@playwright/test';
import {
  anonClient, expectRejected, MP3_TINY, newLearner, newUser, pbAdmin, seedExperience, setSignupMode, uid,
  type Seeded, type TestLearner, type TestUser,
} from './helpers';
import { EXTERNAL } from './env';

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

  test.describe('super admins', () => {
    test.skip(EXTERNAL, 'needs the PocketBase dashboard admin and INSITU_SUPERADMINS of the e2e harness');
    test('INSITU_SUPERADMINS promotes a listed email only once it is verified', async () => {
      const boss = anonClient();
      const password = 'boss-password-123';
      const email = 'boss@e2e.test'; // listed in INSITU_SUPERADMINS by the harness
      await boss.collection('users').create({ email, password, passwordConfirm: password, name: 'Boss' });
      // Unverified (anyone could have registered this address): no promotion
      const first = await boss.collection('users').authWithPassword(email, password);
      expect(first.record.role).toBe('');

      // Verified in the PocketBase dashboard → promoted at next sign-in / refresh
      const admin = await pbAdmin();
      await admin.collection('users').update(first.record.id, { verified: true });
      const refreshed = await boss.collection('users').authRefresh();
      expect(refreshed.record.role).toBe('admin');

      // Full access to other editors' content
      const draft = await boss.collection('experiences').getOne(malloryExp.experience.id);
      expect(draft.status).toBe('draft');
      await boss.collection('ar_contents').update(malloryExp.content.id, { title: 'Corrigé par un admin' });
      expect((await boss.collection('users').getFullList()).length).toBeGreaterThanOrEqual(3);

      // Role management and quest transfer
      await boss.collection('users').update(mallory.id, { role: 'admin' });
      await boss.collection('users').update(mallory.id, { role: 'editor' });
      await boss.collection('experiences').update(malloryExp.experience.id, { createdBy: alice.id });
      await boss.collection('experiences').update(malloryExp.experience.id, { createdBy: mallory.id });
    });

    test('a regular editor gets none of it', async () => {
      expect((await mallory.pb.collection('users').getFullList()).map((u) => u.id)).toEqual([mallory.id]);
      await expectRejected(mallory.pb.collection('users').update(alice.id, { role: 'editor' }));
      await expectRejected(mallory.pb.collection('app_settings').update('insitusettings1', { signupMode: 'open' }));
      await expectRejected(mallory.pb.collection('app_settings').getOne('insitusettings1'));
    });
  });

  test.describe('editor sign-up policy', () => {
    test.skip(EXTERNAL, 'needs the PocketBase dashboard admin and INSITU_SUPERADMINS of the e2e harness');
    test.afterAll(async () => { await setSignupMode('open'); });

    test('open (default): anyone may register; the policy is public', async () => {
      expect(await anonClient().send('/api/insitu/auth-config', { method: 'GET' })).toEqual({ signupMode: 'open' });
    });

    test('sso / closed: password self-registration is refused', async () => {
      for (const mode of ['sso', 'closed'] as const) {
        await setSignupMode(mode);
        expect((await anonClient().send('/api/insitu/auth-config', { method: 'GET' })).signupMode).toBe(mode);
        const email = `${uid(mode + '-')}@e2e.test`;
        await expectRejected(anonClient().collection('users').create({ email, password: 'pw-12345678', passwordConfirm: 'pw-12345678' }));
      }
    });

    test('closed: a super admin can still create accounts', async () => {
      await setSignupMode('closed');
      const boss = anonClient();
      await boss.collection('users').authWithPassword('boss@e2e.test', 'boss-password-123');
      const email = `${uid('invited-')}@e2e.test`;
      const created = await boss.collection('users').create({ email, password: 'pw-12345678', passwordConfirm: 'pw-12345678', name: 'Invitée', emailVisibility: true });
      expect(created.email).toBe(email);
    });
  });

  test.describe('learner cards', () => {
    let learner: TestLearner;
    let other: TestLearner;
    test.beforeAll(async () => {
      learner = await newLearner();
      other = await newLearner();
    });

    test('a card is private to its holder', async () => {
      const self = await learner.pb.collection('learners').getOne(learner.id);
      expect(self.username).toBe(learner.code);
      await expectRejected(learner.pb.collection('learners').getOne(other.id));
      expect((await learner.pb.collection('learners').getFullList()).map((l) => l.id)).toEqual([learner.id]);
      await expectRejected(anonClient().collection('learners').getOne(learner.id));
    });

    test('the code cannot be changed, the display name can', async () => {
      await expectRejected(learner.pb.collection('learners').update(learner.id, { username: 'HACK-0000' }));
      const renamed = await learner.pb.collection('learners').update(learner.id, { displayName: 'Hibou sage' });
      expect(renamed.displayName).toBe('Hibou sage');
    });

    test('no email can be attached (no personal data)', async () => {
      await expectRejected(
        anonClient().collection('learners').create({ username: 'MAIL-0001', email: 'x@y.z', password: 'aaaaaaaaaaaaaaaa', passwordConfirm: 'aaaaaaaaaaaaaaaa' })
      );
    });

    test('progress: own, on published quests only; visible to the quest owner', async () => {
      const rec = await learner.pb.collection('learner_progress').create({
        learner: learner.id, experience: aliceExp.experience.id, discovered: [aliceExp.target.id],
      });
      // Not for a draft quest, not on behalf of another learner, not movable
      await expectRejected(learner.pb.collection('learner_progress').create({ learner: learner.id, experience: malloryExp.experience.id, discovered: [] }));
      await expectRejected(learner.pb.collection('learner_progress').create({ learner: other.id, experience: aliceExp.experience.id, discovered: [] }));
      await expectRejected(learner.pb.collection('learner_progress').update(rec.id, { experience: malloryExp.experience.id }));
      // One record per learner and quest
      await expectRejected(learner.pb.collection('learner_progress').create({ learner: learner.id, experience: aliceExp.experience.id, discovered: [] }));

      // Owner sees it, another editor and another learner don't
      const seen = await alice.pb.collection('learner_progress').getFullList({ filter: alice.pb.filter('experience = {:e}', { e: aliceExp.experience.id }) });
      expect(seen.map((r) => r.id)).toContain(rec.id);
      await expectRejected(mallory.pb.collection('learner_progress').getOne(rec.id));
      await expectRejected(other.pb.collection('learner_progress').getOne(rec.id));
    });

    test('the code shown to the quest owner must be the learner’s own', async () => {
      const temp = await newLearner();
      await expectRejected(temp.pb.collection('learner_progress').create({
        learner: temp.id, experience: aliceExp.experience.id, discovered: [], learnerCode: other.code,
      }));
      const ok = await temp.pb.collection('learner_progress').create({
        learner: temp.id, experience: aliceExp.experience.id, discovered: [], learnerCode: temp.code, learnerName: 'Moi',
      });
      await expectRejected(temp.pb.collection('learner_progress').update(ok.id, { learnerCode: other.code }));
    });

    test('a learner cannot edit quests', async () => {
      await expectRejected(learner.pb.collection('ar_contents').update(aliceExp.content.id, { title: 'pwned' }));
      await expectRejected(
        learner.pb.collection('experiences').create({ title: 'x', slug: uid('l-'), status: 'draft', navigationMode: 'free', createdBy: learner.id })
      );
    });

    test('deleting the card deletes its progress', async () => {
      const temp = await newLearner();
      await temp.pb.collection('learner_progress').create({ learner: temp.id, experience: aliceExp.experience.id, discovered: [] });
      await temp.pb.collection('learners').delete(temp.id);
      const left = await alice.pb.collection('learner_progress').getFullList({ filter: alice.pb.filter('learner = {:l}', { l: temp.id }) });
      expect(left).toHaveLength(0);
    });
  });

  test.describe('quizzes (server-side grading)', () => {
    const QUESTIONS = [
      { id: 'q1', text: 'Avant d’ouvrir l’armoire ?', multiple: false, explanation: 'On consigne d’abord.',
        choices: [{ id: 'a', text: 'Consigner', correct: true }, { id: 'b', text: 'Ouvrir', correct: false }] },
      { id: 'q2', text: 'EPI obligatoires ?', multiple: true,
        choices: [{ id: 'a', text: 'Gants', correct: true }, { id: 'b', text: 'Lunettes', correct: true }, { id: 'c', text: 'Casquette', correct: false }] },
    ];
    let quizId: string;
    let learner: TestLearner;

    test.beforeAll(async () => {
      const quiz = await alice.pb.collection('quizzes').create({
        experience: aliceExp.experience.id, target: aliceExp.target.id, title: 'Quiz sécurité',
        questions: QUESTIONS, passPercent: 60, isActive: true,
      });
      quizId = quiz.id;
      learner = await newLearner();
    });

    test('answers are never exposed: the collection is private, the route strips them', async () => {
      expect(await anonClient().collection('quizzes').getFullList()).toHaveLength(0);
      await expectRejected(anonClient().collection('quizzes').getOne(quizId));
      await expectRejected(learner.pb.collection('quizzes').getOne(quizId));

      const { quiz } = await anonClient().send(`/api/insitu/spots/${aliceExp.target.id}/quiz`, { method: 'GET' });
      expect(quiz.id).toBe(quizId);
      expect(quiz.questions).toHaveLength(2);
      expect(JSON.stringify(quiz)).not.toMatch(/correct|explanation|On consigne/);

      const { items } = await anonClient().send(`/api/insitu/experiences/${aliceExp.experience.id}/quizzes`, { method: 'GET' });
      expect(items).toEqual([{ id: quizId, spot: aliceExp.target.id, title: 'Quiz sécurité', questionCount: 2, required: false }]);
    });

    test('the required flag (optional by default) is public, the answers still are not', async () => {
      const route = `/api/insitu/spots/${aliceExp.target.id}/quiz`;
      expect((await anonClient().send(route, { method: 'GET' })).quiz.required).toBe(false);
      await alice.pb.collection('quizzes').update(quizId, { required: true });
      try {
        const { quiz } = await anonClient().send(route, { method: 'GET' });
        expect(quiz.required).toBe(true);
        expect(JSON.stringify(quiz)).not.toMatch(/correct|explanation/);
        const { items } = await anonClient().send(`/api/insitu/experiences/${aliceExp.experience.id}/quizzes`, { method: 'GET' });
        expect(items[0].required).toBe(true);
      } finally {
        await alice.pb.collection('quizzes').update(quizId, { required: false });
      }
    });

    test('a spot without quiz returns null; a draft quest is not reachable', async () => {
      const spot = await alice.pb.collection('targets').create({ experience: aliceExp.experience.id, name: 'Sans quiz', kind: 'qr', isActive: true });
      expect((await anonClient().send(`/api/insitu/spots/${spot.id}/quiz`, { method: 'GET' })).quiz).toBeNull();
      await alice.pb.collection('targets').delete(spot.id);
      await expectRejected(anonClient().send(`/api/insitu/spots/${malloryExp.target.id}/quiz`, { method: 'GET' }));
    });

    test('grading is done by the server and stored', async () => {
      // Anonymous submissions are refused
      await expectRejected(anonClient().send(`/api/insitu/quizzes/${quizId}/attempts`, { method: 'POST', body: { answers: {} } }));

      const half = await learner.pb.send(`/api/insitu/quizzes/${quizId}/attempts`, {
        method: 'POST', body: { answers: { q1: ['a'], q2: ['a'] } }, // q2 incomplete → wrong
      });
      expect(half.attempt).toMatchObject({ score: 1, maxScore: 2, percent: 50, passed: false });
      expect(half.results[1]).toMatchObject({ questionId: 'q2', correct: false, correctChoiceIds: ['a', 'b'] });
      expect(half.results[0].explanation).toBe('On consigne d’abord.');

      const full = await learner.pb.send(`/api/insitu/quizzes/${quizId}/attempts`, {
        method: 'POST', body: { answers: { q1: ['a'], q2: ['b', 'a', 'zzz'] } }, // unknown ids ignored
      });
      expect(full.attempt).toMatchObject({ score: 2, percent: 100, passed: true });

      // Stored with the learner code; visible to the learner and to the quest owner only
      const mine = await learner.pb.collection('quiz_attempts').getFullList({ sort: 'created' });
      expect(mine.map((a) => a.percent)).toEqual([50, 100]);
      const ownerView = await alice.pb.collection('quiz_attempts').getFullList({ filter: alice.pb.filter('quiz = {:q}', { q: quizId }) });
      expect(ownerView.every((a) => a.learnerCode === learner.code)).toBe(true);
      expect(await mallory.pb.collection('quiz_attempts').getFullList()).toHaveLength(0);
    });

    test('scores cannot be forged through the generic API', async () => {
      await expectRejected(learner.pb.collection('quiz_attempts').create({
        quiz: quizId, experience: aliceExp.experience.id, target: aliceExp.target.id, learner: learner.id, score: 2, maxScore: 2, percent: 100, passed: true,
      }));
      const [first] = await learner.pb.collection('quiz_attempts').getFullList();
      await expectRejected(learner.pb.collection('quiz_attempts').update(first.id, { percent: 100 }));
    });

    test('another author cannot attach a quiz to someone else’s spot', async () => {
      await expectRejected(mallory.pb.collection('quizzes').create({
        experience: malloryExp.experience.id, target: aliceExp.target.id, questions: QUESTIONS, isActive: true,
      }));
    });
  });

  test.describe('quest branding', () => {
    test('template id and brand colour are validated', async () => {
      const ok = await alice.pb.collection('experiences').update(aliceExp.experience.id, { theme: 'atelier', brandColor: '#E11D48', brandName: 'Atelier Nord' });
      expect(ok).toMatchObject({ theme: 'atelier', brandColor: '#E11D48', brandName: 'Atelier Nord' });
      await expectRejected(alice.pb.collection('experiences').update(aliceExp.experience.id, { brandColor: 'red' }));
      await expectRejected(alice.pb.collection('experiences').update(aliceExp.experience.id, { brandColor: '#E11D48;background:url(x)' }));
      await expectRejected(alice.pb.collection('experiences').update(aliceExp.experience.id, { theme: '../../etc' }));
      const reset = await alice.pb.collection('experiences').update(aliceExp.experience.id, { theme: '', brandColor: '', brandName: '' });
      expect(reset.brandColor).toBe('');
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

  test.describe('collectible info sheet (fiche) and documents', () => {
    test('any file type is accepted as a document, readable publicly, but never served inline as a page', async () => {
      const upload = async (name: string, type: string, body: string) => {
        const form = new FormData();
        form.append('experience', aliceExp.experience.id);
        form.append('target', aliceExp.target.id);
        form.append('type', 'document');
        form.append('placement', 'fiche');
        form.append('isVisible', 'true');
        form.append('document', new Blob([body], { type }), name);
        return alice.pb.collection('ar_contents').create(form);
      };
      const html = await upload('page.html', 'text/html', '<script>alert(document.domain)</script>');
      const pdf = await upload('procedure.pdf', 'application/pdf', '%PDF-1.4\n%%EOF');
      try {
        const pub = await anonClient().collection('ar_contents').getOne(html.id);
        expect(pub.placement).toBe('fiche');
        expect(pub.document).toMatch(/^page_\w{10}\.html$/);

        // Uploaded HTML / SVG must not run on the PocketBase origin (it hosts the admin dashboard)
        const served = await fetch(anonClient().files.getUrl(html, html.document));
        expect(served.status).toBe(200);
        expect(served.headers.get('content-disposition')).toMatch(/^attachment/);
        expect(served.headers.get('content-security-policy')).toContain('sandbox');

        // PDFs open in the browser; ?download=1 forces the download
        expect((await fetch(anonClient().files.getUrl(pdf, pdf.document))).headers.get('content-disposition')).toMatch(/^inline/);
        expect((await fetch(anonClient().files.getUrl(pdf, pdf.document, { download: true }))).headers.get('content-disposition')).toMatch(/^attachment/);
      } finally {
        await alice.pb.collection('ar_contents').delete(html.id);
        await alice.pb.collection('ar_contents').delete(pdf.id);
      }
    });

    test('an unknown placement is refused', async () => {
      await expectRejected(alice.pb.collection('ar_contents').create({
        experience: aliceExp.experience.id, target: aliceExp.target.id, type: 'text', body: 'x', isVisible: true, placement: 'ailleurs',
      }));
    });
  });

  test.describe('media library and editor defaults', () => {
    const libraryForm = (owner: string, name = 'notice.pdf') => {
      const form = new FormData();
      form.append('owner', owner);
      form.append('title', 'Notice');
      form.append('file', new Blob(['%PDF-1.4\n%%EOF'], { type: 'application/pdf' }), name);
      return form;
    };

    test('a library is private to its owner', async () => {
      const item = await alice.pb.collection('library').create(libraryForm(alice.id));
      try {
        expect((await alice.pb.collection('library').getFullList()).map((i) => i.id)).toContain(item.id);
        expect(await mallory.pb.collection('library').getFullList()).toHaveLength(0);
        expect(await anonClient().collection('library').getFullList()).toHaveLength(0);
        await expectRejected(mallory.pb.collection('library').getOne(item.id));
        await expectRejected(mallory.pb.collection('library').update(item.id, { title: 'piraté' }));
        await expectRejected(mallory.pb.collection('library').delete(item.id));
        // Nobody can file an item under someone else's name, or hand theirs over
        await expectRejected(mallory.pb.collection('library').create(libraryForm(alice.id)));
        await expectRejected(alice.pb.collection('library').update(item.id, { owner: mallory.id }));
        const learner = await newLearner();
        await expectRejected(learner.pb.collection('library').create(libraryForm(learner.id)));
      } finally {
        await alice.pb.collection('library').delete(item.id);
      }
    });

    test('an editor sets their own quest defaults (validated), nobody else can', async () => {
      const updated = await alice.pb.collection('users').update(alice.id, { defaultTheme: 'list', defaultBrandColor: '#005282', defaultBrandName: 'Labo' });
      expect([updated.defaultTheme, updated.defaultBrandColor, updated.defaultBrandName]).toEqual(['list', '#005282', 'Labo']);
      await expectRejected(alice.pb.collection('users').update(alice.id, { defaultBrandColor: 'rouge' }));
      await expectRejected(alice.pb.collection('users').update(alice.id, { defaultTheme: '<script>' }));
      await expectRejected(mallory.pb.collection('users').update(alice.id, { defaultBrandName: 'Mallory' }));
    });

    test('an editor sets their own interface language (fr / de / en only), nobody else can', async () => {
      for (const language of ['de', 'en', 'fr', '']) {
        expect((await alice.pb.collection('users').update(alice.id, { language })).language).toBe(language);
      }
      await expectRejected(alice.pb.collection('users').update(alice.id, { language: 'xx' }));
      await expectRejected(alice.pb.collection('users').update(alice.id, { language: '<b>' }));
      await expectRejected(mallory.pb.collection('users').update(alice.id, { language: 'en' }));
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
