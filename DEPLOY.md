# Pubblicare Runewake

Il gioco è un sito statico: `npm run build` produce `dist/index.html` (il gioco, tutto in un file, font compresi) e
`dist/skin-editor.html` (l'editor dell'aspetto). Qualunque hosting statico va bene; ogni amico ha i suoi salvataggi
nel proprio browser. Il gioco online vero e proprio (lobby con codice) è nella TODO: per ora ognuno gioca la sua partita.

## GitHub Pages

Il workflow è in `deploy/github-pages.yml`: spostalo in `.github/workflows/pages.yml` (Claude non può scrivere nella cartella `.github`).
 (consigliato: si aggiorna da solo a ogni push)

1. Sul repository GitHub: Settings > Pages > Build and deployment > Source: **GitHub Actions**.
2. Fai push su `main`. Il workflow `.github/workflows/pages.yml` installa, compila e pubblica `dist/`.
3. L'indirizzo compare in Settings > Pages (di solito `https://<utente>.github.io/<repository>/`). Mandalo agli amici.

## Vercel

1. Su vercel.com: Add New > Project > importa il repository.
2. Le impostazioni sono già in `vercel.json` (build `npm run build`, cartella `dist`). Deploy.
3. Ogni push su `main` ripubblica; ogni altro branch ha un'anteprima con il suo indirizzo.

## itch.io

1. `npm run build`.
2. Comprimi `dist/index.html` e `dist/skin-editor.html` in uno zip (index.html alla radice dello zip).
3. Su itch.io: Create new project > Kind of project: HTML > carica lo zip, spunta "This file will be played in the
   browser", dimensioni consigliate 1440 x 810 con "Fullscreen button" attivo.

## Netlify o un server qualsiasi

Basta servire la cartella `dist/` così com'è (per Netlify: build command `npm run build`, publish directory `dist`).

## Giocare online con gli amici

Il gioco usa PeerJS per collegare i browser tra loro (WebRTC). La segnalazione, cioè il modo in cui due browser si
trovano, passa dal server pubblico gratuito di PeerJS: non serve configurare nulla. Basta che il gioco sia online
(GitHub Pages va benissimo) e che tutti aprano lo stesso indirizzo.

Per usare un tuo server PeerJS (`npx peerjs --port 9000`), definisci prima che il gioco si carichi:

```html
<script>globalThis.RUNEWAKE_PEER = { host: "tuo-server", port: 443, path: "/", secure: true };</script>
```

Su alcune reti aziendali o con NAT molto restrittivi WebRTC non riesce a collegarsi senza un server TURN: in quel caso
il codice della stanza viene trovato ma la connessione non parte.
