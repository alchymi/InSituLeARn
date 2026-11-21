# Tutoriels vidéo InSitu

Quinze vidéos qui couvrent toute la plateforme : création d’une quête, spots QR et AR, tous les types de contenus, fiches à collecter, quiz, publication, parcours apprenant (QR, réalité augmentée, carte), résultats, médiathèque, paramètres, administration et SSO.

Chaque vidéo est **générée automatiquement** à partir de l’application réelle :

1. **Capture** : Playwright pilote l’éditeur et l’app apprenant sur le banc de test isolé (base vierge, comme `pnpm test`). À chaque étape, il enregistre une capture avant et après l’action, la position du curseur et le texte de la narration. L’apprenant est filmé sur un Pixel 7 simulé, avec une fausse caméra qui montre un QR code imprimé, puis les affiches AR (MindAR les reconnaît vraiment).
2. **Voix** : fal.ai (`google/gemini-3.8-flash-tts`) lit chaque phrase. Les phrases sont mises en cache (`out/.tts-cache`) : seules les phrases nouvelles ou modifiées sont refacturées.
3. **Rendu** : `render.py` assemble captures, curseur animé (clic, surlignage), cadre de téléphone pour l’apprenant, voix et sous-titres (piste `mov_text` + `.srt`) avec ffmpeg.

Les scénarios et les textes lus sont dans `editor.tuto.ts` (chapitres 1 à 8), `learner.tuto.ts` (9 à 11) et `admin.tuto.ts` (12 à 15).

## Régénérer

Prérequis : `pnpm install` et `pnpm run install-browsers` dans `e2e/`, **ffmpeg** dans le PATH, Python 3 avec **Pillow** et **numpy**, une clé fal.ai.

```bash
cd e2e
pnpm tutorials:capture              # ≈ 6 min — captures dans tutorials/out/<chapitre>/
FAL_KEY=… pnpm tutorials:voice      # ou FAL_KEY_FILE=chemin (défaut : ../tocken.git, 1re ligne « api: <clé> »)
pnpm tutorials:render               # vidéos + index.html dans tutorials/out/videos/
pnpm tutorials:render 05 09         # seulement certains chapitres
```

Résultat : `tutorials/out/videos/index.html` (lecteur avec la liste des chapitres et l’enchaînement automatique), un `.mp4` et un `.srt` par chapitre, et toute la série en une seule vidéo : `tutoriels-insitu-complet.mp4` (+ `.srt`), avec un chapitre MP4 par tutoriel (navigables dans VLC, QuickTime…). Elle est assemblée sans réencodage (quelques secondes) à chaque rendu. Le dossier `out/` n’est pas versionné.

- Voix : `TUTO_VOICE` (défaut `Achird` ; 30 voix Gemini, par exemple `Kore`, `Aoede`, `Charon`, `Sulafat`), style : `TUTO_STYLE`.
- Les liens et QR codes affichés utilisent l’adresse fictive `https://ar.example.com` (voir `playwright.tutorials.config.ts`).
- Les médias de démonstration sont dans `assets/` (affiches AR, modèle 3D, PDF, son, vidéo). `assets/make_media.py` les a générés (polices Bebas Neue / PT Sans, voix Windows pour le son et la vidéo).

## Après une modification de l’interface

Relancer les trois commandes. Si un libellé a changé, la capture échoue sur l’étape concernée (délai de 30 s par action) : corriger le sélecteur dans le fichier `*.tuto.ts`, ou le texte lu si le fonctionnement a changé. La clé fal.ai ne doit jamais être commitée (`tocken.git` et `*.key` sont dans le `.gitignore` racine).
