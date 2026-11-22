// Narration of the tutorials with fal.ai (google/gemini-3.8-flash-tts).
//
//   FAL_KEY=… node tutorials/tts.mjs          (or FAL_KEY_FILE=path, default ../tocken.git; TUTO_LANG=en)
//
// One WAV per step, cached by hash(voice + style + text) in out/.tts-cache (shared by all
// languages): re-running after a UI change only voices the new or edited sentences. Adds `audio`
// + `duration` to each step of out/<lang>/<chapter>/chapter.json. Optional: TUTO_VOICE (default
// Achird), TUTO_STYLE (default: per language, below).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const LANG = process.env.TUTO_LANG === 'en' ? 'en' : 'fr';
const OUT = join(HERE, 'out', LANG);
const CACHE = join(HERE, 'out', '.tts-cache');
const ENDPOINT = 'https://fal.run/google/gemini-3.8-flash-tts';
const VOICE = process.env.TUTO_VOICE || 'Achird';
const STYLE = process.env.TUTO_STYLE || {
  fr: 'Français de France. Voix chaleureuse et claire d’une personne qui présente un logiciel en formation : rythme posé, ton encourageant, articulation nette, sans emphase excessive.',
  en: 'Clear, neutral international English. Warm voice of someone presenting software in a training session: steady pace, encouraging tone, crisp articulation, no exaggerated emphasis.',
}[LANG];

function falKey() {
  if (process.env.FAL_KEY) return process.env.FAL_KEY.trim();
  const file = process.env.FAL_KEY_FILE || join(HERE, '..', '..', 'tocken.git');
  if (!existsSync(file)) throw new Error('Set FAL_KEY (or FAL_KEY_FILE pointing to a file whose first line is the key).');
  return readFileSync(file, 'utf8').split(/\r?\n/)[0].replace(/^\s*api\s*:\s*/i, '').trim();
}

/** Duration of a PCM WAV file, from its header. */
function wavDuration(buf) {
  let off = 12;
  let byteRate = 0;
  while (off + 8 <= buf.length) {
    const id = buf.toString('ascii', off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    if (id === 'fmt ') byteRate = buf.readUInt32LE(off + 16);
    if (id === 'data') return byteRate ? Math.min(size, buf.length - off - 8) / byteRate : 0;
    off += 8 + size + (size % 2);
  }
  return 0;
}

/** Spoken form of a few written abbreviations. */
const spoken = (text) => text
  .replace(/\bGLB\b/g, 'G L B')
  .replace(/\bMP4\b/g, 'M P 4').replace(/\bMP3\b/g, 'M P 3')
  .replace(/\bCSV\b/g, 'C S V').replace(/\bSSO\b/g, 'S S O')
  .replace(/\bAR\b/g, 'A R');

async function synthesize(key, text, attempt = 1) {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { Authorization: `Key ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: spoken(text), voice: VOICE, style_instructions: STYLE }),
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    if (attempt < 4 && (res.status === 429 || res.status >= 500)) {
      await new Promise((r) => setTimeout(r, 2000 * attempt));
      return synthesize(key, text, attempt + 1);
    }
    throw new Error(`fal.ai HTTP ${res.status}: ${detail}`);
  }
  const { audio } = await res.json();
  const wav = Buffer.from(await (await fetch(audio.url)).arrayBuffer());
  return wav;
}

const chapters = readdirSync(OUT, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(OUT, d.name, 'chapter.json')))
  .map((d) => d.name).sort();
if (chapters.length === 0) throw new Error('No captured chapter: run `pnpm tutorials:capture` first.');
mkdirSync(CACHE, { recursive: true });

const key = falKey();
const jobs = [];
const files = {};
for (const id of chapters) {
  const path = join(OUT, id, 'chapter.json');
  const chapter = JSON.parse(readFileSync(path, 'utf8'));
  files[id] = { path, chapter };
  for (const step of chapter.steps) {
    const hash = createHash('sha1').update(`${VOICE}\n${STYLE}\n${step.narration}`).digest('hex').slice(0, 16);
    step.audio = `../../.tts-cache/${hash}.wav`;
    const wavPath = join(CACHE, `${hash}.wav`);
    if (!existsSync(wavPath)) jobs.push({ wavPath, text: step.narration, step });
  }
}

console.log(`${jobs.length} phrase(s) à synthétiser (voix ${VOICE}), ${Object.values(files).reduce((n, f) => n + f.chapter.steps.length, 0)} au total.`);
let done = 0;
const queue = [...jobs];
await Promise.all(Array.from({ length: 4 }, async () => {
  while (queue.length) {
    const job = queue.shift();
    const wav = await synthesize(key, job.text);
    writeFileSync(job.wavPath, wav);
    done++;
    if (done % 10 === 0 || done === jobs.length) console.log(`  ${done}/${jobs.length}`);
  }
}));

let total = 0;
for (const { path, chapter } of Object.values(files)) {
  for (const step of chapter.steps) {
    step.duration = Number(wavDuration(readFileSync(join(OUT, chapter.id, step.audio))).toFixed(3));
    total += step.duration;
  }
  writeFileSync(path, JSON.stringify(chapter, null, 2));
}
console.log(`Narration : ${Math.round(total / 60)} min ${Math.round(total % 60)} s au total.`);
