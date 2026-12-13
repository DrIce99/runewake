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
| Spazio | parata. Parata, abilità e suprema interrompono all'istante qualsiasi attacco in corso |
| E | Lancia d'etere (40 Etere) |
| R | cambia arma (anche a metà combo: la nuova arma continua l'attacco) |
| Q | Rintocco (Flusso pieno) |
| Clic rotella | aggancio bersaglio, in mira "Movimento e aggancio" (rotella: cambia bersaglio) |
| F | interagire |
| Esc | pausa, indietro nei menu; in un dialogo lo salta |
| M | mappa (anche un clic sulla minimappa) |
| Tab o I | equipaggiamento (Q/E cambiano scheda, 1-4 scelgono lo slot della combo) |
| O | comandi e impostazioni |
| J | archivio dei frammenti |
| P | pausa |
| H | nasconde o mostra l'interfaccia |
| F2 | schermo intero |
| F9 | foto della schermata (PNG 4x, senza interfaccia) |

Ogni scorciatoia apre il suo menu da qualsiasi punto e lo richiude se è già aperto. In **Comandi e impostazioni > Gioco**:
volume, intensità degli scossoni, numeri del danno, pausa automatica quando la finestra perde il focus, ombre dinamiche.

**Armi.** Otto armi, ognuna col suo moveset (combo, attacchi caricati, contrattacchi) che si sblocca col livello
dell'arma, che sale con i colpi messi a segno: spada, spadone, pugnali gemelli, lancia, falce, martello, staffa d'etere
(dardi, sfere, raggio) e arco (frecce, freccia perforante, pioggia). Si trovano nel Pozzo, nell'Arena e una in città;
due si portano addosso, R le scambia. Un'arma che hai già diventa esperienza.

**Attacco caricato.** Tieni premuto l'attacco: dopo il colpo Wren carica, rilascia per colpire (tre livelli, a carica
piena critico). Si sceglie nella scheda *Caricato*.

**Stance.** Nemici e Wren hanno una stance nascosta: finché regge, i colpi fanno danno senza interrompere l'azione.
Quella di Wren dipende dall'arma (il martello regge tantissimo, i pugnali quasi niente). Abilità e supreme danno i-frame.
Gli attacchi nemici si annunciano con un bagliore: oro si può parare, magenta va schivato.

**Abilità passive.** Posture runiche (ogni pressione di E cambia il tipo di attacco: Taglio per il danno, Impatto per
lo stordimento, Eco per Etere e Flusso) e Mantello d'etere (acceso consuma Etere e riduce i danni subiti del 40%).

**Contrattacco.** Dopo una schivata perfetta o una parata il prossimo attacco è il contrattacco, che si sceglie nella
scheda *Contrattacco* dell'equipaggiamento: Vortice, Stoccata, Montante stordente, Tempesta di lame, Frustata, Sisma.

**Mappa.** La minimappa in alto a destra segue Wren; M apre la mappa intera, inquadrata su ciò che hai esplorato.
Si scopre solo ciò che Wren vede: raggio di 9 tile, i muri fermano la vista. Nel Pozzo le sale ancora da liberare
sono tinte di magenta; i nemici compaiono solo se sono in vista. Città e casa ricordano l'esplorazione tra una visita e l'altra.

Mira: *Mirino* (verso il cursore) oppure *Movimento e aggancio* (dove ti muovi, con mira semiautomatica).

Arena e sale del Pozzo sono ampie (arena 58×42 tile, sale fino a 24×17, corridoi larghi 5) per lasciare spazio a schivate e corsa.
I piani del Pozzo sono il doppio di prima: griglia 6×5 di celle e da 14 a 22 sale per piano. La corsa va a 336 px/s,
con la falcata accelerata e la camera che anticipa la direzione, per attraversarli in fretta.

**Oro** si para, **magenta** si schiva. Schivata all'ultimo istante: rallentatore e contrattacco.
Parata perfetta: impact frame, stordimento, e i proiettili d'oro tornano indietro.

## Editor della skin

`skin-editor.html` (con `npm run dev`: http://localhost:5173/skin-editor.html, oppure `dist/skin-editor.html` con un doppio clic).
Non si disegna nulla: per ogni zona (capelli, pelle, cappotto, fascia, bracciali, lama...) scegli un colore e i
4 toni di pixel art si calcolano da soli (luce verso l'oro, ombre verso il viola). Un clic su un tono lo ritocca a mano.
Ci sono preset, una palette casuale coerente, un cursore che ruota tutte le tinte, la corporatura (testa, volume dei
capelli, collo, spalle, torace, seno, vita, fianchi, braccia, gambe: lo spessore, non la lunghezza), il volto (occhi anime,
punto o sottili, frangia, riflesso sui capelli, guance, bocca), la lunghezza di sciarpa, coda e falde, e un'anteprima
animata (fermo, corsa, scatto, combo, parata) con primo piano del volto, disegnata con lo stesso codice del gioco.
L'arma non fa parte della skin: le armi diventeranno oggetti con un moveset proprio (vedi DESIGN.md); la skin ne decide solo la tinta.

- **Applica al gioco**: se il gioco è aperto in un'altra scheda dello stesso indirizzo si aggiorna subito.
- **Esporta / Importa .json**: per passare la skin a mano; nel gioco, *Comandi e impostazioni > Aspetto > Importa skin*.

## Progressione

- **Livelli**: ogni nemico dà esperienza. Ogni livello aumenta vita (+8) e danno (+4%) e sblocca nuove voci alla Forgia (max 20).
- **Forgia** (a casa, tasto F) o **Equipaggiamento** (menu di pausa):
  - *Combo*: 4 slot, 10 mosse prese dagli attacchi di pixelfx (fendente, doppio taglio, rotazione, fendente pesante,
    affondo, montante, raffica, frustata, mietitura, maglio). La combo si ferma al primo slot vuoto.
  - *Abilità* (E): Lancia d'etere, Nova di gelo, Catena di fulmini, Passo runico, Pilastri del Lattice, Rombo.
  - *Suprema* (Q): Rintocco, Pioggia di meteore, Tempo fermo, Colonna d'alba.
  - Abilità e supreme nuove si forgiano solo a casa, spendendo frammenti; equipaggiarle si può ovunque.
  - *Materiali*: 3 slot (4 dal livello 8). 18 materiali comuni, rari e unici che cadono dai nemici (sempre dal boss):
    attacco, critico, danno critico, daze, vita, rigenerazione, stance, finestra perfetta, cura sulla perfetta,
    danno a vita bassa, bruciatura, gelo, furto vita, un colpo in più sull'ultimo colpo di ogni mossa, raffiche più lunghe.
- **Statistiche** (C): i numeri di Wren e, per ogni arma, il danno base di ogni colpo di ogni mossa (e quanto fa adesso).
  Ogni livello dà un **punto abilità** da spendere su vita, rigenerazione, attacco, critico, danno critico, stordimento,
  etere o stance; a casa si possono ridistribuire gratis.
- **Terza persona** (predefinita, stile ZZZ): la camera sta alle spalle di Wren. Clicca sul gioco per catturare il
  mouse e girare la camera (Esc lo libera); correndo, la camera si rimette da sola dietro di lei; con un nemico
  agganciato lo tiene inquadrato. WASD si muove rispetto alla camera; la mira è automatica sul nemico agganciato o più
  vicino davanti a te.
- **Vista dall'alto** (V passa dalla terza persona alla vista dall'alto e tra i suoi livelli di prospettiva):
  il mondo visto da una camera inclinata, stile HD-2D. Lontano è più piccolo, alto è più vicino: i palazzi si inclinano e scorrono in parallasse mentre ti muovi.
  Se il PC fatica, abbassala o spegnila.
- **Vista**: la finestra si adatta allo schermo (scala intera dei pixel, la vista si allarga o si stringe attorno a 480x270).
  In Impostazioni si può tornare alla vista fissa 16:9 e spegnere le luci realistiche.
- **Pozzo, stanze speciali** (alla Soul Knight), segnate a colori sulla mappa:
  - *Bottega*: tre oggetti su piedistalli, si pagano in frammenti (cuore, fiala d'etere, materiale, pergamena).
  - *Forgia*: tempra l'arma in mano (+1 livello), affila (+12% danno) o rinforza (+30 vita) fino alla risalita.
  - *Teletrasporto*: cerchi all'ingresso, nella sala delle scale e nella stanza del cerchio; porta a quelli già visti.
  - *Tesoro*: uno scrigno con un materiale, frammenti e a volte una pergamena.
  - *Santuario*: una benedizione su tre (Furia, Vigore, Lama di vetro...) che dura fino alla risalita in città.
  - *Sfida* (dal piano 2): le porte si chiudono, un'élite con scorta e una seconda ondata; premio raro o meglio.
- **Pozzo, sale dei nemici**: sale rettangolari, ovali, a croce, con macerie o con una pedana rialzata;
  dal piano 2 trappole a punte (lampeggiano magenta prima di scattare, colpiscono anche i nemici).
  Incontri diversi: normale, sciame (tanti Mutaforma deboli), ondate (una seconda ondata), élite (bordo d'oro,
  più vita e danno, lascia sempre un materiale).
- **Gioca con gli amici** (menu di pausa o schermata iniziale): crea una stanza e condividi il codice di 5 lettere,
  oppure entra con quello di un amico. Fino a 4 giocatori; l'host decide dove si va e gli altri lo seguono.
  Ognuno ha il suo bottino e la sua esperienza; i nemici hanno più vita in gruppo. Chi cade si rialza dopo 6 secondi
  accanto a un compagno, finché qualcuno è in piedi. Si collega tramite il server gratuito di PeerJS (WebRTC,
  browser con browser): non serve un server tuo.
- **Grimorio** (B): le pergamene trovate (casa, Pozzo, ondate dell'Arena) insegnano incantesimi, 12 in tutto.
  Si memorizzano negli slot (2, poi fino a 4 col livello) e si lanciano con 1-4, consumando Etere.

## Struttura

```
index.html, styles.css     interfaccia (HUD, dialoghi, menu) sopra il canvas
DESIGN.md                  palette, font, regole di combattimento
src/palette.js             i sette colori e le rampe derivate
src/engine/                renderer pixelfx, livelli 2.5D, input, audio sintetizzato
src/game/body.js           personaggi: lo scheletro 3D di pixelfx vestito parte per parte, catene fisiche (capelli, falde, sciarpa)
src/game/moves.js          catalogo di mosse, abilità, supreme, curva dei livelli
src/game/skin.js           la skin come dati: colori base, rampe automatiche, corporatura, volto, lunghezza degli accessori
skin-editor.html, editor.css, src/editor/   l'editor della skin
src/game/abilities.js      gli incantesimi: tempi d'impatto, danni, effetti pixelfx
src/game/player.js         Wren: combo, scatto, parata, abilità, sciarpa fisica, x-ray dietro i muri
src/game/enemies.js        Hexborn: Mutaforma, Lanciere, Cecchino, Custode (boss)
src/game/scenes.js         casa, città, Arena (ondate), Pozzo (piani procedurali)
src/game/rooms.js          stanze speciali, forme delle sale, trappole, élite
src/net/coop.js            online con PeerJS: stanza, compagni, nemici sincronizzati
vendor/peerjs/peer.mjs     PeerJS 1.5 (MIT) in un solo modulo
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
