# Plan - Extension Chrome "Quick Add RSS"

Ajoute en un clic une chaîne YouTube à FreshRSS depuis la page vidéo.

## Architecture

```
extension-quick-add-rss/
├── manifest.json        # Manifest V3
├── content.js           # Injecté sur YouTube
├── background.js        # Service worker (appels API FreshRSS)
├── options.html         # Page d'options
├── options.js           # Logique des options
└── options.css          # Style des options
```

## Flux

```
[Page YouTube]                    [Background SW]              [FreshRSS]
     │                                   │                          │
     │-- message({feedUrl}) ----------->│                          │
     │                                  │-- POST /quickadd ------->│
     │                                  │   Auth: GoogleLogin auth │
     │                                  │<-- 200 OK ---------------│
     │<-- { success: true } -----------│                          │
```

## Fichiers

### `manifest.json`
- Manifest V3
- Permissions: `storage`
- Host permissions: `*://*.youtube.com/*` + `https://*/`
- Content script: `*://*.youtube.com/watch?*`
- Page d'options dédiée

### `options.html` / `options.js` / `options.css`
- Champ URL FreshRSS (défaut: `http://localhost:8080`)
- Bouton "Tester la connexion"
- Bouton "Sauvegarder"
- Stockage: `chrome.storage.sync`

### `background.js`
- Écoute les messages du content script
- Lit la config depuis `chrome.storage.sync`
- Appelle `POST {baseUrl}/api/greader.php/reader/api/0/subscription/quickadd`
- Body: `quickadd={feedUrl}`
- Renvoie succès/erreur

### `content.js`
- Sur `youtube.com/watch?v=...`
- MutationObserver sur `#top-level-buttons-computed`
- Injecte un bouton texte "Ajouter à FreshRSS"
- Au clic: extrait `meta[itemprop="channelId"]`, construit l'URL RSS
- Envoie au background, affiche notification temporaire

## Choix techniques
- Manifest V3
- Pas d'authentification (serveur local FreshRSS)
- URL FreshRSS configurable dans les options (défaut: http://localhost:8080)
- Bouton en texte simple (sans icône)
- Vidéo seulement (pas les pages chaîne)
