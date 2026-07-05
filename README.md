<p align="center">
  <img src="build/icon.png" width="110" alt="Icône Bobine">
</p>

<h1 align="center">Bobine</h1>

<p align="center">
  Téléchargeur universel de vidéos pour Windows — YouTube, TikTok, Instagram, Facebook,
  X (Twitter), Vimeo, Twitch, Dailymotion et plus de 1 800 sites,
  propulsé par <a href="https://github.com/yt-dlp/yt-dlp">yt-dlp</a> et ffmpeg.
</p>

<p align="center">
  <img src="docs/screenshot.png" width="820" alt="Bobine — analyse d'une vidéo et téléchargement terminé">
</p>

## Fonctionnalités

- **Coller · Analyser · Télécharger** : collez un lien, l'app affiche le titre, la miniature, la durée et les qualités réellement disponibles.
- **Choix de la qualité** : meilleure qualité (fusion vidéo+audio en MP4), 1080p, 720p, 480p, ou extraction **audio MP3**.
- **Sous-titres** : langue d'origine, ou **français traduit automatiquement** pour les vidéos dans une autre langue, incrustés dans le fichier.
- **Téléchargements simultanés** avec progression en pellicule animée (vitesse, temps restant, pourcentage) et annulation.
- **Sites avec compte** : cookies du navigateur (Chrome, Edge, Firefox…) ou import d'un **fichier cookies.txt** pour les contenus qui demandent d'être connecté (Instagram privé, X sensible…).
- **Réglages** : dossier par défaut, limite de vitesse, notification Windows à la fin du téléchargement.
- **Moteur auto-géré** : yt-dlp est téléchargé à la première ouverture puis mis à jour automatiquement à chaque démarrage ; ffmpeg est embarqué.
- Historique des téléchargements, ouverture directe du fichier ou du dossier.

## Lancer en développement

```bash
npm install
npm start
```

À la première ouverture, l'app télécharge le moteur yt-dlp (~18 Mo) — une connexion internet est nécessaire.

## Créer l'installateur Windows

```bash
npm run dist
```

L'installateur `.exe` est généré dans `dist/`.

## Tests

```bash
npx electron test-main.js        # test de bout en bout (fenêtre invisible)
npx electron shoot-screenshot.js # régénère docs/screenshot.png
```

## Notes

- Si un site cesse de fonctionner, relancez l'app : le moteur se met à jour au démarrage (les sites changent souvent leurs protections).
- **Usage responsable** : téléchargez uniquement des contenus que vous avez le droit d'enregistrer (vos propres vidéos, contenus libres, usage privé selon la loi applicable). Respectez les conditions d'utilisation des plateformes et les droits d'auteur.
