"""
Generate the media of the demo "laboratory" quest (posters, chart, GLB, PDFs, CSV, video).

    python make_media.py <out dir> <fonts dir> [fr|en] [--speech]

French media live in assets/, English ones in assets/en/ (English file names: FILES below; the
tutorials map each French name to the English one the same way, see tutorials/i18n/en.json).
--speech (Windows): narrated sound and video with the Windows voices (make_speech.ps1) + ffmpeg.
"""
import json, math, random, struct, subprocess, sys, wave
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)
FONTS = Path(sys.argv[2])  # style pack fonts dir (Bebas Neue / PT Sans, OFL)
LANG = next((a for a in sys.argv[3:] if a in ('fr', 'en')), 'fr')
SPEECH = '--speech' in sys.argv
BEBAS = str(next(FONTS.glob('font-bebasneue-regular-*.ttf')))
PTSANS = str(next(FONTS.glob('font-ptsans-regular-*.ttf')))
PTSANS_B = str(next(FONTS.glob('font-ptsans-bold-*.ttf')))

FILES = {
    'fr': {'poster_microscope': 'poster-microscope.png', 'poster_cleanroom': 'poster-salle-blanche.png', 'iso': 'classes-iso.png',
           'glb': 'cristal-nacl.glb', 'rules': 'reglement-securite-laboratoire.pdf', 'sem': 'fiche-technique-meb.pdf',
           'spill': 'fiche-reflexe-deversement.pdf', 'csv': 'releve-particules-exemple.csv',
           'welcome': 'accueil.mp3', 'gowning': 'habillage-salle-blanche.mp4'},
    'en': {'poster_microscope': 'poster-microscope.png', 'poster_cleanroom': 'poster-cleanroom.png', 'iso': 'iso-classes.png',
           'glb': 'salt-crystal-nacl.glb', 'rules': 'laboratory-safety-rules.pdf', 'sem': 'sem-technical-sheet.pdf',
           'spill': 'spill-response-sheet.pdf', 'csv': 'particle-count-sample.csv',
           'welcome': 'welcome.mp3', 'gowning': 'cleanroom-gowning.mp4'},
}[LANG]

INK = '#111827'
PALETTE = ['#111827', '#487b9d', '#005282', '#00c4c2', '#f5e400', '#ff0063', '#5D606D', '#E9E9E9']


# ─── AR target posters: dense, non-repetitive features (good for MindAR) ─────────────
def poster(path, title, subtitle, seed):
    rnd = random.Random(seed)
    W = H = 1000
    img = Image.new('RGB', (W, H), 'white')
    d = ImageDraw.Draw(img)
    for _ in range(260):
        c = rnd.choice(PALETTE)
        x, y = rnd.randint(-40, W), rnd.randint(-40, H)
        s = rnd.randint(14, 120)
        kind = rnd.random()
        if kind < 0.3:
            d.ellipse([x, y, x + s, y + s], fill=c if rnd.random() < 0.6 else None, outline=c, width=rnd.randint(3, 9))
        elif kind < 0.6:
            d.rectangle([x, y, x + s, y + rnd.randint(10, 90)], fill=c if rnd.random() < 0.7 else None, outline=c, width=5)
        elif kind < 0.85:
            d.polygon([(x, y), (x + s, y + rnd.randint(-60, 60)), (x + rnd.randint(-60, 60), y + s)], fill=c)
        else:
            d.line([(x, y), (x + rnd.randint(-200, 200), y + rnd.randint(-200, 200))], fill=c, width=rnd.randint(4, 12))
    # Title band
    d.rectangle([0, 380, W, 620], fill=INK)
    big = ImageFont.truetype(BEBAS, 118)
    small = ImageFont.truetype(PTSANS_B, 38)
    d.text((W / 2, 470), title, font=big, fill='white', anchor='mm')
    d.text((W / 2, 565), subtitle, font=small, fill='#00c4c2', anchor='mm')
    img.save(path)


AIM = {'fr': 'Vise cette affiche avec InSitu', 'en': 'Point InSitu at this poster'}[LANG]
poster(OUT / FILES['poster_microscope'], {'fr': 'MICROSCOPE ÉLECTRONIQUE', 'en': 'ELECTRON MICROSCOPE'}[LANG], AIM, 11)
poster(OUT / FILES['poster_cleanroom'], {'fr': 'SALLE BLANCHE', 'en': 'CLEANROOM'}[LANG], AIM, 23)


# ─── ISO 14644-1 chart (max particles ≥ 0.5 µm per m³) ─────────────────────────────────
def iso_chart(path):
    W, H = 1000, 640
    img = Image.new('RGB', (W, H), 'white')
    d = ImageDraw.Draw(img)
    f_title = ImageFont.truetype(BEBAS, 64)
    f = ImageFont.truetype(PTSANS, 28)
    f_b = ImageFont.truetype(PTSANS_B, 30)
    d.text((50, 40), {'fr': 'CLASSES DE PROPRETÉ ISO 14644-1', 'en': 'ISO 14644-1 CLEANLINESS CLASSES'}[LANG], font=f_title, fill=INK)
    d.text((50, 112), {'fr': 'Particules ≥ 0,5 µm par m³ (maximum, échelle logarithmique)',
                       'en': 'Particles ≥ 0.5 µm per m³ (maximum, logarithmic scale)'}[LANG], font=f, fill='#5D606D')
    data = [('ISO 5', 3520), ('ISO 6', 35200), ('ISO 7', 352000), ('ISO 8', 3520000)]
    base_y, top_y = 580, 190
    colors = ['#00c4c2', '#487b9d', '#005282', INK]
    for i, (label, v) in enumerate(data):
        x = 90 + i * 220
        h = (math.log10(v) - 3) / (math.log10(3520000) - 3) * (base_y - top_y)
        d.rectangle([x, base_y - h, x + 150, base_y], fill=colors[i])
        d.text((x + 75, base_y - h - 22), f'{v:,}'.replace(',', ' ' if LANG == 'fr' else ','), font=f_b, fill=INK, anchor='mm')
        d.text((x + 75, base_y + 30), label, font=f_b, fill=INK, anchor='mm')
    img = img.crop((0, 0, W, H))
    img.save(path)


iso_chart(OUT / FILES['iso'])


# ─── Cleanroom gowning video slides (1280×720) ────────────────────────────────────────
STEPS = {
    'fr': [('1', 'CHARLOTTE ET MASQUE', 'On couvre d’abord cheveux et visage.'),
           ('2', 'COMBINAISON INTÉGRALE', 'Sans qu’elle touche le sol.'),
           ('3', 'SURBOTTES', 'En passant le banc de séparation.'),
           ('4', 'GANTS ET LUNETTES', 'Toujours en dernier.')],
    'en': [('1', 'HAIR COVER AND MASK', 'Hair and face are covered first.'),
           ('2', 'FULL COVERALL', 'Without letting it touch the floor.'),
           ('3', 'OVERSHOES', 'While crossing the bench.'),
           ('4', 'GLOVES AND GOGGLES', 'Always last.')],
}[LANG]
for i, (n, title, sub) in enumerate(STEPS):
    img = Image.new('RGB', (1280, 720), 'white')
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, 1280, 120], fill=INK)
    d.text((60, 60), {'fr': 'PROTOCOLE D’HABILLAGE · SALLE BLANCHE', 'en': 'GOWNING PROTOCOL · CLEANROOM'}[LANG],
           font=ImageFont.truetype(BEBAS, 60), fill='white', anchor='lm')
    d.ellipse([90, 250, 330, 490], fill='#00c4c2')
    d.text((210, 372), n, font=ImageFont.truetype(BEBAS, 190), fill=INK, anchor='mm')
    d.text((400, 330), title, font=ImageFont.truetype(BEBAS, 96), fill=INK, anchor='lm')
    d.text((402, 430), sub, font=ImageFont.truetype(PTSANS, 44), fill='#5D606D', anchor='lm')
    for k in range(4):
        d.rectangle([60 + k * 295, 640, 60 + k * 295 + 270, 652], fill=INK if k <= i else '#E9E9E9')
    img.save(OUT / f'slide-{i + 1}.png')


# ─── GLB: rock-salt (NaCl) crystal, 3×3×3 ions + bonds ───────────────────────────────
def sphere(cx, cy, cz, r, seg=20, rings=14):
    pos, nor, idx = [], [], []
    for i in range(rings + 1):
        th = math.pi * i / rings
        for j in range(seg + 1):
            ph = 2 * math.pi * j / seg
            nx, ny, nz = math.sin(th) * math.cos(ph), math.cos(th), math.sin(th) * math.sin(ph)
            pos.append((cx + r * nx, cy + r * ny, cz + r * nz)); nor.append((nx, ny, nz))
    for i in range(rings):
        for j in range(seg):
            a = i * (seg + 1) + j; b = a + seg + 1
            idx += [a, b, a + 1, b, b + 1, a + 1]
    return pos, nor, idx


def cylinder(p0, p1, r, seg=12):
    axis = [k for k in range(3) if abs(p1[k] - p0[k]) > 1e-6][0]
    length = p1[axis] - p0[axis]
    pos, nor, idx = [], [], []
    for end in (0, 1):
        for j in range(seg + 1):
            ph = 2 * math.pi * j / seg
            u, v = math.cos(ph), math.sin(ph)
            local = [0.0, 0.0, 0.0]; n = [0.0, 0.0, 0.0]
            others = [k for k in range(3) if k != axis]
            local[others[0]], local[others[1]] = r * u, r * v
            n[others[0]], n[others[1]] = u, v
            local[axis] = end * length
            pos.append(tuple(p0[k] + local[k] for k in range(3))); nor.append(tuple(n))
    for j in range(seg):
        a, b = j, j + seg + 1
        idx += [a, b, a + 1, b, b + 1, a + 1]
    return pos, nor, idx


groups = {'Na': ([], [], []), 'Cl': ([], [], []), 'bond': ([], [], [])}


def add(group, mesh):
    P, N, I = groups[group]
    off = len(P)
    P += mesh[0]; N += mesh[1]; I += [i + off for i in mesh[2]]


S = 1.0
for x in range(3):
    for y in range(3):
        for z in range(3):
            c = ((x - 1) * S, (y - 1) * S, (z - 1) * S)
            if (x + y + z) % 2 == 0:
                add('Cl', sphere(*c, 0.36))
            else:
                add('Na', sphere(*c, 0.22))
            for dx, dy, dz in ((1, 0, 0), (0, 1, 0), (0, 0, 1)):
                if x + dx < 3 and y + dy < 3 and z + dz < 3:
                    add('bond', cylinder(c, (c[0] + dx * S, c[1] + dy * S, c[2] + dz * S), 0.06))

materials = {
    'Cl': {'name': 'Chlore', 'pbrMetallicRoughness': {'baseColorFactor': [0.18, 0.80, 0.44, 1], 'metallicFactor': 0.05, 'roughnessFactor': 0.35}},
    'Na': {'name': 'Sodium', 'pbrMetallicRoughness': {'baseColorFactor': [0.55, 0.27, 0.68, 1], 'metallicFactor': 0.05, 'roughnessFactor': 0.35}},
    'bond': {'name': 'Liaison', 'pbrMetallicRoughness': {'baseColorFactor': [0.75, 0.75, 0.78, 1], 'metallicFactor': 0.2, 'roughnessFactor': 0.5}},
}
binary = bytearray(); views = []; accessors = []; prims = []; mats = []


def push(data: bytes, target):
    while len(binary) % 4: binary.append(0)
    views.append({'buffer': 0, 'byteOffset': len(binary), 'byteLength': len(data), 'target': target})
    binary.extend(data)
    return len(views) - 1


for gi, (name, (P, N, I)) in enumerate(groups.items()):
    mats.append(materials[name])
    pv = push(struct.pack(f'<{len(P) * 3}f', *[c for p in P for c in p]), 34962)
    nv = push(struct.pack(f'<{len(N) * 3}f', *[c for n in N for c in n]), 34962)
    iv = push(struct.pack(f'<{len(I)}H', *I), 34963)
    mins = [min(p[k] for p in P) for k in range(3)]; maxs = [max(p[k] for p in P) for k in range(3)]
    accessors += [
        {'bufferView': pv, 'componentType': 5126, 'count': len(P), 'type': 'VEC3', 'min': mins, 'max': maxs},
        {'bufferView': nv, 'componentType': 5126, 'count': len(N), 'type': 'VEC3'},
        {'bufferView': iv, 'componentType': 5123, 'count': len(I), 'type': 'SCALAR'},
    ]
    a = len(accessors) - 3
    prims.append({'attributes': {'POSITION': a, 'NORMAL': a + 1}, 'indices': a + 2, 'material': gi})
while len(binary) % 4: binary.append(0)
gltf = {
    'asset': {'version': '2.0', 'generator': 'insitu-demo'},
    'scene': 0, 'scenes': [{'nodes': [0]}],
    'nodes': [{'mesh': 0, 'name': 'NaCl', 'rotation': [0.2798, 0.3647, 0.1159, 0.8805]}],
    'meshes': [{'name': 'Cristal NaCl', 'primitives': prims}],
    'materials': mats, 'accessors': accessors, 'bufferViews': views,
    'buffers': [{'byteLength': len(binary)}],
}
js = json.dumps(gltf, separators=(',', ':')).encode()
js += b' ' * ((4 - len(js) % 4) % 4)
glb = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(binary))
glb += struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(binary), 0x004E4942) + bytes(binary)
(OUT / FILES['glb']).write_bytes(glb)



# ─── PDFs (one A4 page, Helvetica / WinAnsi) ─────────────────────────────────────────
def pdf(path, title, lines):
    esc = lambda s: s.replace('\\', '\\\\').replace('(', '\\(').replace(')', '\\)')
    ops = ['BT', '56 770 Td', '18 TL', '/F2 22 Tf', f'({esc(title)}) Tj T* T*', '/F1 11 Tf']
    for line in lines:
        if line.startswith('## '):
            ops += ['T*', '/F2 13 Tf', f'({esc(line[3:])}) Tj T*', '/F1 11 Tf']
        else:
            ops.append(f'({esc(line)}) Tj T*')
    ops += ['ET', '0.067 0.094 0.153 rg', '0 812 595 30 re f']
    stream = '\n'.join(ops).encode('cp1252', errors='replace')
    objs = [
        b'<< /Type /Catalog /Pages 2 0 R >>',
        b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
        b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
        b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
        b'<< /Length %d >>\nstream\n' % len(stream) + stream + b'\nendstream',
    ]
    out = bytearray(b'%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'); offs = []
    for i, o in enumerate(objs, 1):
        offs.append(len(out)); out += b'%d 0 obj\n' % i + o + b'\nendobj\n'
    xref = len(out)
    out += b'xref\n0 %d\n0000000000 65535 f \n' % (len(objs) + 1)
    for o in offs: out += b'%010d 00000 n \n' % o
    out += b'trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n' % (len(objs) + 1, xref)
    Path(path).write_bytes(out)



DOCS = {
    'fr': {
        'note': 'Document de démonstration InSitu AR — contenu d’exemple, non contractuel.',
        'rules': ('Règlement de sécurité du laboratoire', [
            '## 1. Équipements de protection individuelle',
            '- Blouse en coton fermée, lunettes de sécurité et chaussures fermées en permanence.',
            '- Gants adaptés au produit manipulé ; les retirer avant de toucher poignées et claviers.',
            '## 2. Avant toute manipulation',
            '- Lire la fiche de données de sécurité (FDS) des produits utilisés.',
            '- Repérer la douche de sécurité, le rince-oeil et l’extincteur les plus proches.',
            '- Ne jamais travailler seul hors des heures ouvrées.',
            '## 3. Produits et déchets',
            '- Étiqueter tout récipient (nom, date, danger).',
            '- Trier les déchets dans les bidons prévus ; aucun rejet à l’évier.',
            '## 4. En cas d’incident',
            '- Alerter le responsable de salle, sécuriser la zone, puis déclarer l’incident.',
        ]),
        'sem': ('Fiche technique — Microscope électronique à balayage', [
            '## Principe',
            'Un faisceau d’électrons balaie la surface de l’échantillon ; les électrons secondaires émis',
            'forment une image du relief, avec un grossissement bien supérieur au microscope optique.',
            '## Préparation des échantillons',
            '- Échantillons secs et propres, fixés sur un plot avec un adhésif conducteur.',
            '- Matériaux isolants : métallisation (or ou carbone) pour éviter les effets de charge.',
            '## Bonnes pratiques',
            '- Manipuler les plots avec des gants non poudrés et des pinces.',
            '- Respecter les temps de mise sous vide de la chambre.',
            '- Consigner chaque session dans le cahier d’utilisation.',
        ]),
        'spill': ('Fiche réflexe — Déversement sous hotte', [
            '## 1. Se protéger',
            'Garder la vitre de la hotte abaissée, vérifier ses gants et ses lunettes.',
            '## 2. Contenir',
            'Utiliser le kit absorbant adapté au produit (voir la FDS), du bord vers le centre.',
            '## 3. Éliminer',
            'Placer l’absorbant souillé dans un sac étiqueté, puis dans le bidon déchets prévu.',
            '## 4. Signaler',
            'Prévenir le responsable de salle et déclarer l’incident, même mineur.',
        ]),
        'csv': 'Date;Salle;Classe visée;Particules ≥ 0,5 µm / m³;Conforme\n'
               '2026-11-02;SB-01;ISO 7;118 400;oui\n2026-11-09;SB-01;ISO 7;97 650;oui\n'
               '2026-11-16;SB-01;ISO 7;401 200;non\n2026-11-16;SB-02;ISO 6;21 900;oui\n',
    },
    'en': {
        'note': 'InSitu AR demonstration document — sample content, not binding.',
        'rules': ('Laboratory safety rules', [
            '## 1. Personal protective equipment',
            '- Buttoned cotton lab coat, safety glasses and closed shoes at all times.',
            '- Gloves suited to the substance handled; take them off before touching handles and keyboards.',
            '## 2. Before any experiment',
            '- Read the safety data sheet (SDS) of the substances used.',
            '- Locate the nearest safety shower, eyewash station and fire extinguisher.',
            '- Never work alone outside working hours.',
            '## 3. Chemicals and waste',
            '- Label every container (name, date, hazard).',
            '- Sort waste into the containers provided; nothing goes down the sink.',
            '## 4. In case of an incident',
            '- Alert the room supervisor, secure the area, then report the incident.',
        ]),
        'sem': ('Technical sheet — Scanning electron microscope', [
            '## Principle',
            'An electron beam scans the surface of the sample; the secondary electrons emitted',
            'form an image of its relief, at a far higher magnification than an optical microscope.',
            '## Sample preparation',
            '- Dry, clean samples, fixed on a stub with conductive tape.',
            '- Insulating materials: sputter coating (gold or carbon) to avoid charging effects.',
            '## Good practice',
            '- Handle stubs with powder-free gloves and tweezers.',
            '- Respect the chamber pump-down times.',
            '- Record every session in the logbook.',
        ]),
        'spill': ('Quick response sheet — Spill in a fume hood', [
            '## 1. Protect yourself',
            'Keep the fume hood sash lowered, check your gloves and goggles.',
            '## 2. Contain',
            'Use the absorbent kit suited to the substance (see the SDS), from the edge to the centre.',
            '## 3. Dispose',
            'Put the soiled absorbent in a labelled bag, then in the designated waste container.',
            '## 4. Report',
            'Inform the room supervisor and report the incident, even a minor one.',
        ]),
        'csv': 'Date;Room;Target class;Particles ≥ 0.5 µm / m³;Compliant\n'
               '2026-11-02;CR-01;ISO 7;118400;yes\n2026-11-09;CR-01;ISO 7;97650;yes\n'
               '2026-11-16;CR-01;ISO 7;401200;no\n2026-11-16;CR-02;ISO 6;21900;yes\n',
    },
}[LANG]
for key in ('rules', 'sem', 'spill'):
    title, lines = DOCS[key]
    pdf(OUT / FILES[key], title, [DOCS['note'], ''] + lines)
(OUT / FILES['csv']).write_text(DOCS['csv'], encoding='utf-8-sig')


# ─── Narrated sound + video (Windows voices + ffmpeg) ─────────────────────────────────
if SPEECH:
    here = Path(__file__).resolve().parent
    subprocess.run(['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', str(here / 'make_speech.ps1'),
                    '-Out', str(OUT), '-Lang', LANG], check=True)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(OUT / 'welcome.wav'), '-b:a', '64k', str(OUT / FILES['welcome'])], check=True)
    with wave.open(str(OUT / 'gowning.wav'), 'rb') as w:
        slide = w.getnframes() / w.getframerate() / len(STEPS)
    concat = OUT / 'slides.txt'
    concat.write_text(''.join(f"file 'slide-{i + 1}.png'\nduration {slide:.3f}\n" for i in range(len(STEPS)))
                      + f"file 'slide-{len(STEPS)}.png'\n")
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', str(concat), '-i', str(OUT / 'gowning.wav'),
                    '-vf', 'fps=25,format=yuv420p', '-c:v', 'libx264', '-c:a', 'aac', '-b:a', '96k', '-shortest',
                    '-movflags', '+faststart', str(OUT / FILES['gowning'])], check=True)
    for tmp in ['welcome.wav', 'gowning.wav', 'slides.txt']:
        (OUT / tmp).unlink(missing_ok=True)
for i in range(len(STEPS)):
    (OUT / f'slide-{i + 1}.png').unlink(missing_ok=True)
print(f'media ok ({LANG})')
