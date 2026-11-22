"""
Render the tutorial videos: screenshots + animated cursor + narration + subtitles.

    python tutorials/render.py [chapter-id-prefix …]        (TUTO_LANG=en for the English captures)

Needs Pillow, numpy and ffmpeg on PATH. Reads out/<lang>/<chapter>/chapter.json (capture + tts.mjs)
and writes out/videos/<lang>/<chapter>.mp4 (+ .srt), out/videos/<lang>/index.html and the whole
series in one file (chapters + subtitles, assembled without re-encoding); out/videos/index.html
links the languages rendered so far.
"""
import json, math, os, subprocess, sys, wave
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).resolve().parent
LANG = 'en' if os.environ.get('TUTO_LANG') == 'en' else 'fr'
OUT = HERE / 'out' / LANG
VIDEOS_ROOT = HERE / 'out' / 'videos'
VIDEOS = VIDEOS_ROOT / LANG

# Texts drawn by the renderer / written in the player page
TEXT = {
    'fr': {'chapter': 'CHAPITRE', 'series': 'TUTORIEL INSITU · CHAPITRE', 'title': 'Tutoriels InSitu', 'srt_lang': 'fre',
           'complete': 'tutoriels-insitu-complet', 'lang_name': 'Français',
           'lead': 'Toute la plateforme, de la création d’une quête au suivi des résultats. Sous-titres disponibles dans le lecteur.',
           'download': 'Télécharger la série complète en une vidéo', 'videos': 'vidéo(s)'},
    'en': {'chapter': 'CHAPTER', 'series': 'INSITU TUTORIAL · CHAPTER', 'title': 'InSitu tutorials', 'srt_lang': 'eng',
           'complete': 'insitu-tutorials-complete', 'lang_name': 'English',
           'lead': 'The whole platform, from creating a quest to following the results. Subtitles available in the player.',
           'download': 'Download the whole series as one video', 'videos': 'video(s)'},
}
T = TEXT[LANG]
W, H, FPS = 1600, 900, 25
RATE = 24000
ACCENT = (251, 191, 36)      # highlight / ripple (amber, readable on dark and light screens)
BG = (11, 13, 18)


def font(size, bold=False):
    names = (['arialbd.ttf', 'DejaVuSans-Bold.ttf'] if bold else ['arial.ttf', 'DejaVuSans.ttf'])
    for n in names:
        try:
            return ImageFont.truetype(n, size)
        except OSError:
            continue
    return ImageFont.load_default()


def wrap(draw, text, fnt, width):
    lines, line = [], ''
    for word in text.split():
        test = f'{line} {word}'.strip()
        if draw.textlength(test, font=fnt) > width and line:
            lines.append(line); line = word
        else:
            line = test
    if line: lines.append(line)
    return lines


def ease(t):
    t = min(max(t, 0.0), 1.0)
    return 4 * t ** 3 if t < 0.5 else 1 - (-2 * t + 2) ** 3 / 2


# ─── Cursor sprites ─────────────────────────────────────────────────────────────────────
def arrow_sprite(scale=1.5):
    pts = [(0, 0), (0, 22), (6, 17), (10, 26), (14, 24.5), (10, 15.5), (17, 15.5)]
    pts = [(x * scale + 6, y * scale + 6) for x, y in pts]
    size = (int(30 * scale), int(40 * scale))
    shadow = Image.new('RGBA', size, (0, 0, 0, 0))
    ImageDraw.Draw(shadow).polygon([(x + 2, y + 3) for x, y in pts], fill=(0, 0, 0, 120))
    shadow = shadow.filter(ImageFilter.GaussianBlur(3))
    img = Image.new('RGBA', size, (0, 0, 0, 0))
    img.alpha_composite(shadow)
    d = ImageDraw.Draw(img)
    d.polygon(pts, fill=(255, 255, 255, 255), outline=(0, 0, 0, 255))
    d.line(pts + [pts[0]], fill=(0, 0, 0, 255), width=2)
    return img, (6, 6)  # hotspot


def touch_sprite(r=24):
    size = r * 2 + 8
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    c = size // 2
    d.ellipse([c - r, c - r, c + r, c + r], fill=(255, 255, 255, 110), outline=(255, 255, 255, 230), width=3)
    return img, (c, c)


ARROW = arrow_sprite()
TOUCH = touch_sprite()


# ─── Screens ────────────────────────────────────────────────────────────────────────────
class Layout:
    """Maps screenshot pixels to canvas pixels (identity on desktop, phone frame on mobile)."""
    def __init__(self, device, sample: Image.Image, chapter):
        self.device = device
        self.chapter = chapter
        if device == 'desktop':
            self.s = min(W / sample.width, H / sample.height)
            self.ox = (W - sample.width * self.s) / 2
            self.oy = (H - sample.height * self.s) / 2
        else:
            ph = 820
            self.s = ph / sample.height
            pw = sample.width * self.s
            self.ox = W * 0.66 - pw / 2
            self.oy = (H - ph) / 2
            self.pw, self.ph = int(pw), ph
            self.backdrop = self._mobile_backdrop()

    def _mobile_backdrop(self):
        img = Image.new('RGB', (W, H), BG)
        d = ImageDraw.Draw(img)
        for y in range(H):  # subtle vertical gradient
            k = y / H
            d.line([(0, y), (W, y)], fill=(int(11 + 10 * k), int(13 + 12 * k), int(18 + 22 * k)))
        x0, y0 = int(self.ox), int(self.oy)
        d.rounded_rectangle([x0 - 16, y0 - 16, x0 + self.pw + 16, y0 + self.ph + 16], radius=54, fill=(4, 4, 6), outline=(60, 62, 70), width=2)
        num, title = self.chapter['id'].split('-', 1)[0], self.chapter['title']
        d.text((110, 300), f"{T['chapter']} {int(num)}", font=font(26, True), fill=ACCENT)
        y = 350
        for line in wrap(d, title, font(52, True), 560):
            d.text((110, y), line, font=font(52, True), fill=(245, 245, 247)); y += 64
        for line in wrap(d, self.chapter['summary'], font(26), 560):
            d.text((110, y + 20), line, font=font(26), fill=(161, 161, 170)); y += 36
        return img

    def compose(self, shot: Image.Image) -> Image.Image:
        if self.device == 'desktop':
            if shot.size == (W, H):
                return shot.convert('RGB')
            canvas = Image.new('RGB', (W, H), BG)
            canvas.paste(shot.resize((int(shot.width * self.s), int(shot.height * self.s)), Image.LANCZOS), (int(self.ox), int(self.oy)))
            return canvas
        canvas = self.backdrop.copy()
        screen = shot.convert('RGB').resize((self.pw, self.ph), Image.LANCZOS)
        mask = Image.new('L', screen.size, 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, self.pw - 1, self.ph - 1], radius=40, fill=255)
        canvas.paste(screen, (int(self.ox), int(self.oy)), mask)
        return canvas

    def point(self, p):
        return (self.ox + p['x'] * self.s, self.oy + p['y'] * self.s)

    def box(self, b):
        return (self.ox + b['x'] * self.s, self.oy + b['y'] * self.s, b['w'] * self.s, b['h'] * self.s)


def title_card(chapter):
    img = Image.new('RGB', (W, H), BG)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([110, 330, 118, 560], radius=4, fill=ACCENT)
    num = int(chapter['id'].split('-', 1)[0])
    d.text((150, 330), f"{T['series']} {num}", font=font(28, True), fill=ACCENT)
    y = 380
    for line in wrap(d, chapter['title'], font(76, True), 1300):
        d.text((150, y), line, font=font(76, True), fill=(245, 245, 247)); y += 92
    for line in wrap(d, chapter['summary'], font(32), 1250):
        d.text((150, y + 18), line, font=font(32), fill=(161, 161, 170)); y += 44
    return img


# ─── Frames ─────────────────────────────────────────────────────────────────────────────
def draw_overlay(frame: Image.Image, cursor, sprite, ripple, box, box_alpha):
    if box is not None and box_alpha > 0:
        x, y, w, h = box
        pad = 6
        layer = Image.new('RGBA', frame.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(layer)
        a = int(255 * box_alpha)
        d.rounded_rectangle([x - pad, y - pad, x + w + pad, y + h + pad], radius=10, outline=ACCENT + (a,), width=4)
        frame.paste(Image.alpha_composite(frame.convert('RGBA'), layer).convert('RGB'))
    if ripple is not None:
        (cx, cy), t = ripple
        r = 10 + 34 * t
        layer = Image.new('RGBA', frame.size, (0, 0, 0, 0))
        ImageDraw.Draw(layer).ellipse([cx - r, cy - r, cx + r, cy + r], outline=ACCENT + (int(230 * (1 - t)),), width=5)
        frame.paste(Image.alpha_composite(frame.convert('RGBA'), layer).convert('RGB'))
    if cursor is not None:
        img, (hx, hy) = sprite
        rgba = frame.convert('RGBA')
        rgba.alpha_composite(img, (int(cursor[0] - hx), int(cursor[1] - hy)))
        frame.paste(rgba.convert('RGB'))
    return frame


def render_chapter(chapter_dir: Path):
    chapter = json.loads((chapter_dir / 'chapter.json').read_text(encoding='utf-8'))
    steps = chapter['steps']
    missing = [s for s in steps if 'duration' not in s]
    if missing:
        raise SystemExit(f'{chapter["id"]}: narration missing — run `pnpm tutorials:voice` first.')
    first_shot = next(Image.open(chapter_dir / s['image']) for s in steps if s.get('image'))
    layout = Layout(chapter['device'], first_shot, chapter)
    sprite = ARROW if chapter['device'] == 'desktop' else TOUCH

    VIDEOS.mkdir(parents=True, exist_ok=True)
    out = VIDEOS / f'{chapter["id"]}.mp4'
    wav_path = VIDEOS / f'{chapter["id"]}.wav'
    srt_path = VIDEOS / f'{chapter["id"]}.srt'

    # Timeline
    LEAD = 0.25
    timeline, t0 = [], 0.0
    for s in steps:
        minimum = 2.0 if s['action'] in ('click', 'type') else 1.4
        dur = max(s['duration'] + LEAD + 0.55, minimum)
        timeline.append((t0, dur)); t0 += dur
    total = t0

    # Audio track + subtitles
    track = np.zeros(int(total * RATE) + RATE, dtype=np.float32)
    cues = []
    for s, (start, dur) in zip(steps, timeline):
        with wave.open(str(chapter_dir / s['audio']), 'rb') as w:
            raw = w.readframes(w.getnframes())
            data = np.frombuffer(raw, dtype=np.int16).astype(np.float32)
            if w.getnchannels() > 1:
                data = data.reshape(-1, w.getnchannels()).mean(axis=1)
            if w.getframerate() != RATE:
                n = int(len(data) * RATE / w.getframerate())
                data = np.interp(np.linspace(0, len(data) - 1, n), np.arange(len(data)), data)
        i = int((start + LEAD) * RATE)
        track[i:i + len(data)] += data[: len(track) - i]
        cues.append((start + LEAD, start + LEAD + s['duration'], s['narration']))
    pcm = np.clip(track, -32768, 32767).astype(np.int16)
    with wave.open(str(wav_path), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes(pcm.tobytes())

    def ts(t):
        ms = int(round(t * 1000))
        return f'{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}'
    srt = []
    for n, (a, b, text) in enumerate(cues, 1):
        d = ImageDraw.Draw(Image.new('RGB', (1, 1)))
        lines = wrap(d, text, font(20), 760)
        srt.append(f'{n}\n{ts(a)} --> {ts(b)}\n' + '\n'.join(lines) + '\n')
    srt_path.write_text('\n'.join(srt), encoding='utf-8')

    # Video frames → ffmpeg
    ff = subprocess.Popen([
        'ffmpeg', '-y', '-loglevel', 'error',
        '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
        '-i', str(wav_path), '-i', str(srt_path),
        '-map', '0:v', '-map', '1:a', '-map', '2:s',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '128k', '-c:s', 'mov_text', '-metadata:s:s:0', f"language={T['srt_lang']}",
        '-movflags', '+faststart', '-shortest', str(out),
    ], stdin=subprocess.PIPE)

    cache = {}
    def screen(name):
        if name not in cache:
            cache[name] = title_card(chapter) if name is None else layout.compose(Image.open(chapter_dir / name))
        return cache[name]

    cursor_pos = (W * 0.55, H * 0.6)
    prev_last = None
    last_key, last_bytes = None, None
    for s, (start, dur) in zip(steps, timeline):
        before = screen(s.get('image'))
        after = screen(s['after']) if s.get('after') else None
        target = layout.point(s['cursor']) if s.get('cursor') and s['image'] else None
        box = layout.box(s['box']) if s.get('box') and s['image'] else None
        origin = cursor_pos
        act = s['action']
        swap_at = 1.0 if act == 'click' else 1.25 if act == 'type' else 0.9
        if act == 'none' and after is not None:
            swap_at = min(1.0, dur * 0.35)
        n = max(1, int(round(dur * FPS)))
        for f in range(n):
            t = f / FPS
            # cursor
            if target is not None:
                k = ease((t - 0.15) / 0.75)
                pos = (origin[0] + (target[0] - origin[0]) * k, origin[1] + (target[1] - origin[1]) * k)
            else:
                pos = origin
            # base image: crossfade from previous screen, then to the "after" screen
            mix_prev = 1 - min(t / 0.25, 1.0) if prev_last is not None and prev_last is not before else 0.0
            mix_after = min(max((t - swap_at) / 0.3, 0.0), 1.0) if after is not None else 0.0
            ripple = None
            if act == 'click' and target is not None and 0.95 <= t <= 1.4:
                ripple = (target, (t - 0.95) / 0.45)
            box_alpha = 0.0
            if box is not None:
                box_alpha = min(max((t - 0.8) / 0.3, 0.0), 1.0) * (1 - mix_after)
            show_cursor = not s.get('hideCursor') and s['image'] is not None
            key = (id(before), id(after), round(mix_prev, 2), round(mix_after, 2), round(pos[0]), round(pos[1]),
                   None if ripple is None else round(ripple[1], 2), round(box_alpha, 2), show_cursor)
            if key != last_key:
                frame = before
                if mix_after > 0: frame = Image.blend(before, after, mix_after)
                if mix_prev > 0: frame = Image.blend(frame, prev_last, mix_prev)
                frame = frame.copy()
                draw_overlay(frame, pos if show_cursor else None, sprite, ripple, box, box_alpha)
                last_key, last_bytes = key, frame.tobytes()
            ff.stdin.write(last_bytes)
        cursor_pos = target if target is not None else origin
        prev_last = after if after is not None else before
    ff.stdin.close()
    ff.wait()
    wav_path.unlink(missing_ok=True)
    if ff.returncode != 0:
        raise SystemExit(f'ffmpeg failed for {chapter["id"]}')
    print(f'  {out.name}  {int(total // 60)} min {int(total % 60):02d} s')
    return {'id': chapter['id'], 'title': chapter['title'], 'summary': chapter['summary'], 'duration': total}


INDEX = """<!doctype html>
<html lang="__LANG__"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>__TITLE__</title>
<style>
:root{color-scheme:dark;--bg:#0b0d12;--card:#14161c;--line:#262832;--fg:#f4f4f5;--muted:#a1a1aa;--accent:#fbbf24}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,sans-serif}
header{padding:28px 24px 8px;max-width:1280px;margin:auto}header a{color:var(--accent)}h1{margin:0;font-size:26px}header p{color:var(--muted);margin:6px 0 0}
main{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:20px;max-width:1280px;margin:auto;padding:16px 24px 40px}
video{width:100%;border-radius:12px;background:#000;aspect-ratio:16/9}
#now h2{margin:14px 0 4px;font-size:20px}#now p{margin:0;color:var(--muted)}
ol{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;max-height:calc(100vh - 140px);overflow:auto}
button{all:unset;cursor:pointer;display:grid;grid-template-columns:34px 1fr auto;gap:8px;align-items:center;width:100%;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--card)}
button:hover{border-color:#3f3f46}button[aria-current=true]{border-color:var(--accent)}
.n{color:var(--accent);font-weight:700}.t{font-weight:600}.d{color:var(--muted);font-size:12px}
@media (max-width:900px){main{grid-template-columns:1fr}ol{max-height:none}}
</style></head><body>
<header><h1>__TITLE__</h1><p>__LEAD__ <a href="__COMPLETE__.mp4" download>__DOWNLOAD__</a>.</p></header>
<main><section><video id="v" controls preload="metadata"></video><div id="now"><h2></h2><p></p></div></section><ol id="list"></ol></main>
<script>
const CH = __CHAPTERS__;
const v = document.getElementById('v'), list = document.getElementById('list');
const fmt = (s) => `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, '0')}`;
let cur = 0;
function play(i, auto) {
  cur = i; const c = CH[i];
  v.src = c.id + '.mp4';
  v.querySelectorAll('track').forEach((t) => t.remove());
  document.querySelector('#now h2').textContent = c.title;
  document.querySelector('#now p').textContent = c.summary;
  list.querySelectorAll('button').forEach((b, j) => b.setAttribute('aria-current', j === i));
  if (auto) v.play().catch(() => {});
}
CH.forEach((c, i) => {
  const li = document.createElement('li'); const b = document.createElement('button');
  b.innerHTML = `<span class="n">${i + 1}</span><span><span class="t"></span><br><span class="d"></span></span><span class="d">${fmt(c.duration)}</span>`;
  b.querySelector('.t').textContent = c.title; b.querySelector('.d').textContent = c.summary;
  b.onclick = () => play(i, true); li.append(b); list.append(li);
});
v.addEventListener('ended', () => { if (cur + 1 < CH.length) play(cur + 1, true); });
play(0, false);
</script></body></html>
"""


COMPLETE = T['complete']


def srt_time(t):
    ms = int(round(t * 1000))
    return f'{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}'


def parse_srt_time(v):
    h, m, rest = v.strip().split(':')
    sec, ms = rest.split(',')
    return int(h) * 3600 + int(m) * 60 + int(sec) + int(ms) / 1000


def assemble(chapters):
    """Concatenate every chapter into one MP4 (stream copy: all chapters share the same encoding),
    with one MP4 chapter per tutorial and the subtitles shifted onto the global timeline."""
    out, srt_out = VIDEOS / f'{COMPLETE}.mp4', VIDEOS / f'{COMPLETE}.srt'
    concat, meta = VIDEOS / f'{COMPLETE}.concat.txt', VIDEOS / f'{COMPLETE}.ffmeta.txt'
    esc = lambda v: ''.join('\\' + ch if ch in '=;#\\\n' else ch for ch in v)  # ffmetadata escaping
    lines, chapters_meta, cues, t = ['ffconcat version 1.0'], [';FFMETADATA1', f"title={T['title']}"], [], 0.0
    for i, c in enumerate(chapters, 1):
        lines += [f"file '{c['id']}.mp4'", f"duration {c['duration']:.6f}"]
        chapters_meta += ['[CHAPTER]', 'TIMEBASE=1/1000', f'START={round(t * 1000)}',
                          f"END={round((t + c['duration']) * 1000)}", f"title={esc(f'{i}. ' + c['title'])}"]
        for block in (VIDEOS / f"{c['id']}.srt").read_text(encoding='utf-8').strip().split('\n\n'):
            rows = block.strip().split('\n')
            if len(rows) < 3 or '-->' not in rows[1]:
                continue
            a, b = (parse_srt_time(x) for x in rows[1].split('-->'))
            cues.append((t + a, t + b, rows[2:]))
        t += c['duration']
    concat.write_text('\n'.join(lines) + '\n', encoding='utf-8')
    meta.write_text('\n'.join(chapters_meta) + '\n', encoding='utf-8')
    srt_out.write_text('\n'.join(f'{n}\n{srt_time(a)} --> {srt_time(b)}\n' + '\n'.join(text) + '\n'
                                 for n, (a, b, text) in enumerate(cues, 1)), encoding='utf-8')
    done = subprocess.run([
        'ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', str(concat),
        '-i', str(meta), '-i', str(srt_out),
        '-map', '0:v', '-map', '0:a', '-map', '2:s', '-map_metadata', '1', '-map_chapters', '1',
        '-c:v', 'copy', '-c:a', 'copy', '-c:s', 'mov_text', '-metadata:s:s:0', f"language={T['srt_lang']}",
        # Without a millisecond movie timescale the QuickTime chapter track overflows (garbled chapters).
        '-movie_timescale', '1000', '-movflags', '+faststart', str(out),
    ])
    concat.unlink(missing_ok=True)
    meta.unlink(missing_ok=True)
    if done.returncode != 0:
        raise SystemExit('ffmpeg failed while assembling the complete video')
    print(f'  {out.name}  {int(t // 60)} min {int(t % 60):02d} s, {len(chapters)} chapitres')


def main():
    prefixes = sys.argv[1:]
    dirs = sorted(d for d in OUT.iterdir() if d.is_dir() and (d / 'chapter.json').exists())
    selected = [d for d in dirs if not prefixes or any(d.name.startswith(p) for p in prefixes)]
    print(f'Rendu de {len(selected)} chapitre(s)…')
    for d in selected:
        render_chapter(d)
    # Index of everything rendered so far
    chapters = []
    for d in dirs:
        meta = json.loads((d / 'chapter.json').read_text(encoding='utf-8'))
        if (VIDEOS / f'{meta["id"]}.mp4').exists():
            dur = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0',
                                        str(VIDEOS / f'{meta["id"]}.mp4')], capture_output=True, text=True).stdout or 0)
            chapters.append({'id': meta['id'], 'title': meta['title'], 'summary': meta['summary'], 'duration': dur})
    if chapters:
        assemble(chapters)
    page = INDEX
    for k, v in {'__LANG__': LANG, '__TITLE__': T['title'], '__LEAD__': T['lead'], '__COMPLETE__': COMPLETE,
                 '__DOWNLOAD__': T['download'], '__CHAPTERS__': json.dumps(chapters, ensure_ascii=False)}.items():
        page = page.replace(k, v)
    (VIDEOS / 'index.html').write_text(page, encoding='utf-8')
    write_language_index()
    total = sum(c['duration'] for c in chapters)
    print(f"{len(chapters)} {T['videos']}, {int(total // 60)} min {int(total % 60):02d} s — {VIDEOS / 'index.html'}")


def write_language_index():
    """out/videos/index.html: one link per rendered language."""
    links = ''.join(f'<li><a href="{lang}/index.html">{TEXT[lang]["title"]} · {TEXT[lang]["lang_name"]}</a></li>'
                    for lang in TEXT if (VIDEOS_ROOT / lang / 'index.html').exists())
    (VIDEOS_ROOT / 'index.html').write_text(
        '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
        '<title>InSitu</title><style>:root{color-scheme:dark}body{margin:0;min-height:100vh;display:grid;place-items:center;'
        'background:#0b0d12;color:#f4f4f5;font:16px/1.5 system-ui,sans-serif}ul{list-style:none;padding:0;display:grid;gap:12px}'
        'a{display:block;padding:16px 24px;border:1px solid #262832;border-radius:12px;background:#14161c;color:inherit;'
        'text-decoration:none}a:hover{border-color:#fbbf24}</style></head><body><ul>' + links + '</ul></body></html>',
        encoding='utf-8')


if __name__ == '__main__':
    main()
