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

| Azione | Comando | Note |
|---|---|---|
| Combo | Clic sinistro | 4 colpi: fendente, doppio taglio, rotazione, fendente pesante. Buffer d'input 0.3 s |
| Scatto | Spazio / Shift | invulnerabile 0.26 s, annulla il recupero di qualsiasi colpo |
| Parata | Clic destro | finestra 0.2 s, poi 0.3 s scoperto |
| Abilità | E | Lancia d'etere, costa 40 Etere |
| Suprema | Q | Rintocco, richiede Flusso pieno |
| Interagisci | F | |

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
