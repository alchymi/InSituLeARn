# Tutoriels vidéo InSitu

Quinze vidéos qui couvrent toute la plateforme : création d’une quête, spots QR et AR, tous les types de contenus, fiches à collecter, quiz, publication, parcours apprenant (QR, réalité augmentée, carte), résultats, médiathèque, paramètres, administration et SSO.

Chaque vidéo est **générée automatiquement** à partir de l’application réelle :

1. **Capture** : Playwright pilote l’éditeur et l’app apprenant sur le banc de test isolé (base vierge, comme `pnpm test`). À chaque étape, il enregistre une capture avant et après l’action, la position du curseur et le texte de la narration. L’apprenant est filmé sur un Pixel 7 simulé, avec une fausse caméra qui montre un QR code imprimé, puis les affiches AR (MindAR les reconnaît vraiment).
2. **Voix** : fal.ai (`google/gemini-3.8-flash-tts`) lit chaque phrase. Les phrases sont mises en cache (`out/.tts-cache`) : seules les phrases nouvelles ou modifiées sont refacturées.
3. **Rendu** : `render.py` assemble captures, curseur animé (clic, surlignage), cadre de téléphone pour l’apprenant, voix et sous-titres (piste `mov_text` + `.srt`) avec ffmpeg.

Les scénarios et les textes lus sont dans `editor.tuto.ts` (chapitres 1 à 8), `learner.tuto.ts` (9 à 11) et `admin.tuto.ts` (12 à 15). Ils sont écrits en français ; la version anglaise est produite à partir des mêmes scénarios (voir « Autres langues »).

## Régénérer

Prérequis : `pnpm install` et `pnpm run install-browsers` dans `e2e/`, **ffmpeg** dans le PATH, Python 3 avec **Pillow** et **numpy**, une clé fal.ai.

```bash
cd e2e
pnpm tutorials:capture              # ≈ 6 min — captures dans tutorials/out/fr/<chapitre>/
FAL_KEY=… pnpm tutorials:voice      # ou FAL_KEY_FILE=chemin (défaut : ../tocken.git, 1re ligne « api: <clé> »)
pnpm tutorials:render               # vidéos + index.html dans tutorials/out/videos/fr/
pnpm tutorials:render 05 09         # seulement certains chapitres
```

Résultat : `tutorials/out/videos/<langue>/index.html` (lecteur avec la liste des chapitres et l’enchaînement automatique), un `.mp4` et un `.srt` par chapitre, et toute la série en une seule vidéo : `tutoriels-insitu-complet.mp4` / `insitu-tutorials-complete.mp4` (+ `.srt`), avec un chapitre MP4 par tutoriel (navigables dans VLC, QuickTime…). Elle est assemblée sans réencodage (quelques secondes) à chaque rendu. Le dossier `out/` n’est pas versionné.

- Voix : `TUTO_VOICE` (défaut `Achird` ; 30 voix Gemini, par exemple `Kore`, `Aoede`, `Charon`, `Sulafat`), style : `TUTO_STYLE`.
- Les liens et QR codes affichés utilisent l’adresse fictive `https://ar.example.com` (voir `playwright.tutorials.config.ts`).
- Les médias de démonstration sont dans `assets/` (affiches AR, modèle 3D, PDF, son, vidéo). `assets/make_media.py` les a générés (polices Bebas Neue / PT Sans, voix Windows pour le son et la vidéo).

## Autres langues (anglais)

```bash
pnpm tutorials:capture:en           # interface en anglais (navigateur en-GB), captures dans out/en/
pnpm tutorials:voice:en             # même clé fal.ai ; style de voix anglais par défaut
pnpm tutorials:render:en            # out/videos/en/ ; out/videos/index.html relie les langues
pnpm tutorials:en                   # les trois à la suite
```

- **Textes d’interface** (boutons, libellés) : les scénarios les écrivent en français dans `ui('Publier')` ; `lang.ts` retrouve ce texte dans `editor|apprenant/src/i18n/locales/fr.json` et renvoie la même clé dans la langue cible. Les tutoriels suivent donc toujours les vraies traductions des apps ; un texte introuvable ou ambigu arrête la capture avec un message clair (`uiKey()` pour viser une clé précise).
- **Narration, contenus saisis, données de démo, noms de fichiers** : traduits par `i18n/en.json` (« phrase française » → traduction). Une traduction peut citer un bouton avec `{{ui:Texte français}}` : il est remplacé par le libellé réel de l’interface. Une phrase sans traduction arrête la capture.
- **Médias** : `assets/en/` (affiches, PDF, CSV, son et vidéo en anglais), générés par `python assets/make_media.py assets/en <polices> en --speech` (voix Windows « Zira » ; `make_speech.ps1`).
- Ajouter une langue (ex. allemand) : `TUTO_LANG`/`LANG` dans `lang.ts`, `tts.mjs`, `render.py`, un `i18n/de.json` et des médias `assets/de/`.

## Après une modification de l’interface

Relancer les trois commandes. Si un libellé a changé, la capture échoue sur l’étape concernée (délai de 30 s par action) : corriger le sélecteur dans le fichier `*.tuto.ts`, ou le texte lu si le fonctionnement a changé. La clé fal.ai ne doit jamais être commitée (`tocken.git` et `*.key` sont dans le `.gitignore` racine).
