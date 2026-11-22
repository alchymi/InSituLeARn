/**
 * Tutorial recorder: drives the real app with Playwright and records, for each step, a
 * screenshot before the action, one after it, where the cursor goes and the narration.
 * render.py turns chapter.json + the voice files (tts.mjs) into a video.
 *
 * Narration, chapter titles, typed values and demo file names are written in French and
 * translated here for another capture language (see lang.ts).
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Locator, Page } from '@playwright/test';
import { LANG, tx } from './lang';

const HERE = dirname(fileURLToPath(import.meta.url));
/** Captures of the current language: out/<lang>/<chapter>/. */
export const OUT_DIR = join(HERE, 'out', LANG);
/** Demo media of the current language (French: assets/, others: assets/<lang>/ with translated names). */
export const ASSETS = LANG === 'fr' ? join(HERE, 'assets') : join(HERE, 'assets', LANG);
/** Path of a demo file, by its French name. */
export const asset = (frName: string) => join(ASSETS, tx(frName));

export interface Box { x: number; y: number; w: number; h: number }

export interface Step {
  /** Screenshot shown at the start of the step (null = generated title card). */
  image: string | null;
  /** Screenshot after the action, cross-faded in once the cursor has clicked. */
  after?: string;
  narration: string;
  /** Cursor destination (screenshot pixels). Undefined = cursor stays where it was. */
  cursor?: { x: number; y: number };
  /** Area highlighted while the narration plays. */
  box?: Box;
  action: 'click' | 'type' | 'point' | 'none';
  /** Hide the cursor (title cards, full-screen views). */
  hideCursor?: boolean;
}

export interface Chapter {
  id: string;
  title: string;
  summary: string;
  device: 'desktop' | 'mobile';
  steps: Step[];
}

type Target = Locator | null | undefined;

export class Recorder {
  readonly chapter: Chapter;
  private dir: string;
  private n = 0;

  constructor(private page: Page, meta: Omit<Chapter, 'steps'>) {
    this.chapter = { ...meta, title: tx(meta.title), summary: tx(meta.summary), steps: [] };
    this.dir = join(OUT_DIR, meta.id);
    rmSync(this.dir, { recursive: true, force: true }); // previous capture of this chapter
    mkdirSync(this.dir, { recursive: true });
  }

  private async shot(): Promise<string> {
    const name = `${String(++this.n).padStart(3, '0')}.png`;
    await this.page.screenshot({ path: join(this.dir, name), animations: 'disabled', caret: 'hide' });
    return name;
  }

  private async locate(target: Target): Promise<{ box?: Box; cursor?: { x: number; y: number } }> {
    if (!target) return {};
    await target.scrollIntoViewIfNeeded();
    await this.page.waitForTimeout(150);
    const b = await target.boundingBox();
    if (!b) return {};
    const dpr = await this.page.evaluate(() => window.devicePixelRatio);
    const box = { x: b.x * dpr, y: b.y * dpr, w: b.width * dpr, h: b.height * dpr };
    return { box, cursor: { x: box.x + box.w / 2, y: box.y + box.h / 2 } };
  }

  private async settle(ms = 600) {
    await this.page.waitForLoadState('networkidle').catch(() => {});
    await this.page.waitForTimeout(ms);
  }

  /** Chapter title card (drawn by the renderer) with its spoken introduction. */
  intro(narration: string) {
    this.chapter.steps.push({ image: null, narration: tx(narration), action: 'none', hideCursor: true });
  }

  /** Explain the current screen, optionally pointing at (and highlighting) an element. */
  async show(narration: string, target?: Target, opts: { highlight?: boolean; hideCursor?: boolean } = {}) {
    const { box, cursor } = await this.locate(target);
    const image = await this.shot();
    this.chapter.steps.push({
      image, narration: tx(narration), cursor, box: opts.highlight === false ? undefined : box,
      action: target ? 'point' : 'none', hideCursor: opts.hideCursor,
    });
  }

  /** Move to an element, click it, show the result. */
  async click(target: Locator, narration: string, opts: { settle?: number; waitFor?: () => Promise<unknown>; highlight?: boolean } = {}) {
    const { box, cursor } = await this.locate(target);
    const image = await this.shot();
    await target.click();
    if (opts.waitFor) await opts.waitFor();
    await this.settle(opts.settle);
    const after = await this.shot();
    this.chapter.steps.push({ image, after, narration: tx(narration), cursor, box: opts.highlight ? box : undefined, action: 'click' });
  }

  /** Move to a field, type a value (French source, translated), show it filled. */
  async fill(target: Locator, value: string, narration: string, opts: { press?: string; waitFor?: () => Promise<unknown> } = {}) {
    const { box, cursor } = await this.locate(target);
    const image = await this.shot();
    await target.fill(tx(value));
    if (opts.press) await target.press(opts.press);
    if (opts.waitFor) await opts.waitFor();
    await this.settle(300);
    const after = await this.shot();
    this.chapter.steps.push({ image, after, narration: tx(narration), cursor, box, action: 'type' });
  }

  /** Point at a visible control (button / drop zone) while a file is set on its <input type=file>. */
  async upload(visible: Locator, input: Locator, file: string | string[], narration: string, opts: { waitFor?: () => Promise<unknown> } = {}) {
    const { box, cursor } = await this.locate(visible);
    const image = await this.shot();
    await input.setInputFiles(Array.isArray(file) ? file.map(asset) : asset(file));
    if (opts.waitFor) await opts.waitFor();
    await this.settle(500);
    const after = await this.shot();
    this.chapter.steps.push({ image, after, narration: tx(narration), cursor, box, action: 'click' });
  }

  /** Generic: point at `target`, run `action`, show the result. */
  async act(target: Target, narration: string, action: () => Promise<unknown>, kind: Step['action'] = 'click', opts: { settle?: number; highlight?: boolean } = {}) {
    const { box, cursor } = await this.locate(target);
    const image = await this.shot();
    await action();
    await this.settle(opts.settle);
    const after = await this.shot();
    this.chapter.steps.push({ image, after, narration: tx(narration), cursor, box: opts.highlight === false ? undefined : box, action: target ? kind : 'none' });
  }

  /** Run an action whose result is shown, narrated, with no cursor movement (e.g. a page change). */
  async transition(narration: string, action: () => Promise<unknown>, opts: { settle?: number } = {}) {
    const image = await this.shot();
    await action();
    await this.settle(opts.settle);
    const after = await this.shot();
    this.chapter.steps.push({ image, after, narration: tx(narration), action: 'none' });
  }

  save() {
    writeFileSync(join(this.dir, 'chapter.json'), JSON.stringify(this.chapter, null, 2));
  }
}

/** State shared between the chapter files (editor → learner → admin). */
export const STATE_FILE = join(OUT_DIR, 'state.json');
