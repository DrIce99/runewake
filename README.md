# Runewake

Action top-down in pixel art, fantasy e cyber insieme. Wren, una runista di Velgrim, combatte gli Hexborn
che risalgono dal Pozzo sotto la città. MVP costruito su [pixelfx](https://github.com/patch-gg/pixelfx) di Patch.

## Avvio

- **Subito**: apri `dist/index.html` con un doppio clic. È un file unico con JS, CSS e font dentro.
- **Sviluppo**: `npm install` e poi `npm run dev`, apri http://localhost:5173. I moduli ES vanno serviti via http.
- **Ricostruire il file unico**: `npm run build` rigenera `dist/index.html`.

## Comandi

Base presa da Zenless Zone Zero, tutto rimappabile da **Comandi e impostazioni** (titolo o pausa).

| Predefinito | Azione |
|---|---|
| WASD / frecce | muoversi |
| Clic sinistro | combo in quattro colpi |
| Clic destro / Shift | schivata (annulla il recupero; senza direzione è un passo indietro). Tenuta premuta: corsa, che finisce quando ti fermi o alla schivata successiva |
| Spazio | parata |
| E | Lancia d'etere (40 Etere) |
| Q | Rintocco (Flusso pieno) |
| Clic rotella | aggancio bersaglio, in mira "Movimento e aggancio" (rotella: cambia bersaglio) |
| F | interagire |
| Esc | pausa |

Mira: *Mirino* (verso il cursore) oppure *Movimento e aggancio* (dove ti muovi, con mira semiautomatica).

Arena e sale del Pozzo sono ampie (arena 58×42 tile, sale fino a 24×17, corridoi larghi 5) per lasciare spazio a schivate e corsa.

**Oro** si para, **magenta** si schiva. Schivata all'ultimo istante: rallentatore e contrattacco.
Parata perfetta: impact frame, stordimento, e i proiettili d'oro tornano indietro.

## Progressione

- **Livelli**: ogni nemico dà esperienza. Ogni livello aumenta vita (+8) e danno (+4%) e sblocca nuove voci alla Forgia (max 20).
- **Forgia** (a casa, tasto F) o **Equipaggiamento** (menu di pausa):
  - *Combo*: 4 slot, 10 mosse prese dagli attacchi di pixelfx (fendente, doppio taglio, rotazione, fendente pesante,
    affondo, montante, raffica, frustata, mietitura, maglio). La combo si ferma al primo slot vuoto.
  - *Abilità* (E): Lancia d'etere, Nova di gelo, Catena di fulmini, Passo runico, Pilastri del Lattice, Rombo.
  - *Suprema* (Q): Rintocco, Pioggia di meteore, Tempo fermo, Colonna d'alba.
  - Abilità e supreme nuove si forgiano solo a casa, spendendo frammenti; equipaggiarle si può ovunque.

## Struttura

```
index.html, styles.css     interfaccia (HUD, dialoghi, menu) sopra il canvas
DESIGN.md                  palette, font, regole di combattimento
src/palette.js             i sette colori e le rampe derivate
src/engine/                renderer pixelfx, livelli 2.5D, input, audio sintetizzato
src/game/body.js           personaggi: lo scheletro 3D di pixelfx vestito parte per parte, catene fisiche (capelli, falde, sciarpa)
src/game/moves.js          catalogo di mosse, abilità, supreme, curva dei livelli
src/game/abilities.js      gli incantesimi: tempi d'impatto, danni, effetti pixelfx
src/game/player.js         Wren: combo, scatto, parata, abilità, sciarpa fisica, x-ray dietro i muri
src/game/enemies.js        Hexborn: Mutaforma, Lanciere, Cecchino, Custode (boss)
src/game/scenes.js         casa, città, Arena (ondate), Pozzo (piani procedurali)
src/game/story.js          frammenti di storia e dialoghi degli abitanti
vendor/pixelfx/            pixelfx (MIT): tutto il core e gli effetti usati dal gioco. Gli altri 200+ effetti si copiano da src/fx della repo originale.
                           Patch segnate "Runewake patch": core/rig.js (parte del corpo, tono e profondità per pixel),
                           core/painter.js (test sul depth buffer, così anche gli effetti vengono coperti correttamente)
assets/fonts/              Jacquard 24 e Handjet (OFL)
tools/                     server di sviluppo e build in file unico
```

## Il 2.5D, adesso e dopo

- Il terreno ha quote a gradini (8 px l'uno): terrazze, scarpate visibili e scale. Collisioni e percorsi dei
  nemici rispettano i dislivelli; tutto ciò che sta su una terrazza (personaggi, effetti, lampioni) viene sollevato.
- I muri e gli edifici hanno un'altezza per tile.
- Depth buffer per pixel: profondità = y al suolo + altezza. Una testa sporge sopra un muretto, le gambe restano
  dietro; se qualcosa copre Wren, lei resta visibile in trasparenza ciano.
- I personaggi sono lo scheletro 3D di pixelfx: `yaw` li gira davvero verso la mira, quindi di fronte, di
  spalle e di tre quarti escono dallo stesso rig, senza sprite a 8 direzioni.
- Passo successivo naturale: `posedParts(pose)` di pixelfx restituisce il corpo già diviso in parti
  (testa, busto, braccia, gambe) con profondità `z`. Da lì si possono disegnare i layer separati con
  parallasse e ombre per una tridimensionalità più spinta.

## Aggiungere storia

Aggiungi un oggetto in `FRAGMENTS` (`src/game/story.js`) con un `trigger` (`{ wave: 12 }` oppure `{ floor: 8 }`).
L'archivio a casa lo mostra da solo.

## Crediti

- pixelfx di Patch (patch.gg), MIT: effetti, rig dei personaggi, compositing. Vedi `vendor/pixelfx/LICENSE` e `NOTICE.md`.
- Jacquard 24 (Sarah Cadigan-Fried) e Handjet (Rosetta), SIL Open Font License. Vedi `assets/fonts/`.
