# Runewake — documento di design

Titolo di lavoro: **Runewake** (la cartella si può rinominare `runewake`).
Ambientazione: **Velgrim**, una città costruita sul *Lattice*, una griglia di rune che alimenta
sia gli incantesimi sia le macchine. Fantasy e cyber non sono due stili sovrapposti: sono la stessa
tecnologia. Le rune sono circuiti, i circuiti sono rune.

## Palette — "Velgrim al crepuscolo"

Sette colori portanti. Tutto il resto (rampe di tile, ombre, luci) deriva da questi.

| Nome | Hex | Ruolo |
|---|---|---|
| Notte di Velgrim | `#140f22` | sfondo, vuoto, inchiostro delle ombre |
| Pietra runica | `#2b2742` | pavimenti, muri, pannelli UI |
| Cenere lavanda | `#8c86ad` | i "blocchi grigi" della città, testo secondario |
| Osso lunare | `#efe6d8` | testo, luci calde, carta e pergamena |
| Ciano etere | `#3ff0d8` | il giocatore, la sua lama, i circuiti vivi, accento UI |
| Oro sigillo | `#f2b63d` | attacchi **parabili**, parry perfetto, ricompense |
| Magenta hex | `#ff3d7f` | nemici (Hexborn), attacchi **solo schivabili**, pericolo |

Il colore è anche regola di gioco: quando un nemico lampeggia **oro** puoi parare,
quando lampeggia **magenta** devi schivare. Non esiste un terzo colore di pericolo.

Rampe derivate (scuro → chiaro) in `src/palette.js`: `stone`, `aether`, `seal`, `hex`, `bone`, `wood`.

## Tipografia

Niente font di sistema. Due famiglie, entrambe OFL, incluse in `assets/fonts/`:

- **Jacquard 24** — un blackletter costruito su griglia di pixel (ispirato ai telai jacquard).
  È il lato fantasy: titoli, nomi dei luoghi, numeri delle combo, richiami "Perfetta".
- **Handjet** — un carattere modulare a elementi geometrici, sembra un display a matrice.
  È il lato cyber: HUD, dialoghi, menu, comandi.
- Dentro il canvas (numeri del danno, etichette sopra le teste) si usa il font pixel di pixelfx,
  così restano sulla stessa griglia dei pixel di gioco.

## Resa

- Canvas interno **480×270**, scalato a intero con `image-rendering: pixelated`.
- Pipeline pixelfx: buffer `color` (opaco, dissolvenze in dithering Bayer) + buffer `light`
  (bagliore additivo) → `composite`.
- Personaggi: lo **scheletro 3D di pixelfx** (`rig.js`) ricolorato con la palette.
  L'asse `yaw` gira davvero il corpo: mirando in basso il personaggio ti guarda, in alto ti dà
  le spalle. È la base del 2.5D: niente sprite a 8 direzioni da disegnare a mano.
- Mondo 2.5D: ogni tile ha un'altezza. I muri e gli edifici sono estrusi (faccia superiore +
  facciata) e ordinati per profondità insieme a personaggi ed effetti.

## Combattimento (riferimento: Zenless Zone Zero)

Base: i comandi di Zenless Zone Zero. Tutti rimappabili da **Comandi e impostazioni** (due tasti per azione,
mouse compreso), salvati nel browser.

| Azione | Predefinito | Note |
|---|---|---|
| Combo | Clic sinistro | 4 colpi con buffer d'input 0.3 s |
| Schivata | Clic destro / Shift sinistro | invulnerabile 0.3 s, annulla il recupero; senza direzione è un passo indietro. Tenuta: corsa (168 px/s contro 96), finisce fermandosi o con la schivata successiva; attaccare in corsa fa l'affondo |
| Parata | Spazio | finestra 0.2 s, poi 0.25 s scoperto |
| Abilità | E | Lancia d'etere, costa 40 Etere |
| Suprema | Q | Rintocco, richiede Flusso pieno |
| Aggancio | Clic rotella | solo in mira "Movimento e aggancio"; la rotella cambia bersaglio |
| Interagisci | F | |

**Mira**, a scelta nelle impostazioni:
- *Mirino*: si colpisce verso il cursore, con una leggera correzione sul nemico vicino.
- *Movimento e aggancio*: Wren guarda dove si muove e i colpi cercano da soli il nemico davanti a lei;
  il clic rotella aggancia un bersaglio (parentesi sul nemico, la camera inquadra entrambi), se muore
  l'aggancio passa al più vicino.

- **Schivata perfetta**: scatti nei 0.16 s prima che il colpo arrivi → il mondo rallenta,
  anello ciano, +30 Etere, il prossimo attacco entro 1.2 s è un **contrattacco**.
- **Parata perfetta** (solo attacchi oro, anche i proiettili, che vengono respinti) →
  impact frame, hitstop, grosso danno da stordimento.
- **Stordimento**: ogni colpo riempie la barra del nemico; piena = 3 s di vulnerabilità, danno ×1.6.
- Feedback: hitstop, scossa, kick della camera, scintille pixelfx, numeri, contatore combo,
  impact frame a due tempi (silhouette, poi negativo) con linee cinetiche.
- Difficoltà: telegrafi leggibili (0.45–0.7 s), colpi che fanno male (12–28% della vita),
  al massimo due nemici attaccano insieme.

## Struttura

Casa → Città → (Arena del Rintocco: **ondate**) / (Pozzo di Velgrim: **dungeon a piani procedurali**).
La storia arriva a frammenti: ondate 3, 6, 10 e piani 2, 4, 6. I frammenti si rileggono dal
terminale di casa.

## Verso il 3D simulato (prossime tappe)

Obiettivo: niente più top-down piatto. Un mondo 3D vero proiettato in pixel art a tre quarti, dove pavimento,
edifici, NPC e personaggi stanno tutti nello stesso spazio.

1. **Quota del terreno.** *(fatto: terrazze, scarpate e scale in città; restano rampe laterali e salti)* Ogni tile ha un'elevazione a gradini (es. 8 px) oltre all'altezza degli oggetti.
   Rampe e scale come tile dedicati. I dislivelli mostrano le facce laterali (scarpate, banchine, gradinate),
   indispensabili per la città.
2. **Coordinata z per tutto.** Personaggi, proiettili, effetti e pickup hanno `z`; lo schermo è
   `y_schermo = y - z - quota`. Le ombre cadono sulla quota del terreno sotto di loro, i salti diventano possibili,
   le collisioni tengono conto del gradino massimo superabile.
3. **Depth buffer per pixel.** *(fatto: profondità = y al suolo + altezza; pavimenti, scarpate, muri, corpi ed effetti pixelfx si coprono pixel per pixel)* Al posto dell'ordinamento per riga, ogni pixel scritto porta la sua profondità.
   Il rig di pixelfx conosce già la `z` di ogni parte (`posedParts`), quindi braccia, armi e muri si
   intersecano correttamente anche in geometrie complesse.
4. **Edifici e props in sprite stacking.** Volumi costruiti a strati sovrapposti: restano pixel art ma hanno
   un volume reale, e permettono in seguito la rotazione della camera.
5. **NPC sullo stesso rig del giocatore** *(fatto: abitanti e Hexborn vestiti con `makeOutfit` in `body.js`)*, con skin e pose proprie, al posto dei blocchi grigi.

## Progressione

- Esperienza dai nemici (Mutaforma 10, Cecchino 12, Lanciere 16, Custode 120, scalati con ondata e piano).
  Soglia del livello l: `60 + 40·(l-1)^1.35`. Ogni livello: +8 vita, +4% danno.
- Le mosse della combo si sbloccano col livello. Abilità e supreme richiedono il livello e un prezzo in frammenti, pagato alla Forgia di casa.
- I dati stanno tutti in `src/game/moves.js`: una voce nuova compare da sola nella Forgia.
