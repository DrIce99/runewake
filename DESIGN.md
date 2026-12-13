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
| Schivata | Clic destro / Shift sinistro | invulnerabile 0.3 s, annulla il recupero; senza direzione è un passo indietro. Tenuta: corsa (336 px/s contro 96, falcata 1.75x, la camera anticipa), finisce fermandosi o con la schivata successiva; attaccare in corsa fa l'affondo |
| Parata | Spazio | finestra 0.2 s, poi 0.25 s scoperto. Parata, abilità e suprema tagliano subito qualsiasi attacco (non un incantesimo già avviato) |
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
Il Pozzo: griglia 6×5 di celle da 30×23 tile, 12 + 2·piano sale (massimo 22), collegate da corridoi a Z.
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

## Aspetto e corporatura

- La corporatura è una patch del rig di pixelfx (`registerBody` in `vendor/pixelfx/core/rig.js`): moltiplicatori dello
  spessore delle parti e della larghezza delle spalle. Le lunghezze degli arti non cambiano, così ogni mossa atterra mani
  e piedi dove deve. Una posa la richiede con `body: "wren"`; la cache delle pose distingue le corporature.
- Il volto si disegna sopra la parte "viso" del rig: frangia (0-2 righe), occhi anime (ciglia, iride che scurisce,
  riflesso se c'è spazio), a punto o sottili, guance, bocca, banda di luce sui capelli. A 480x270 la testa è di pochi
  pixel: gli occhi anime rendono di più con la testa al 115-130%.
- Il vento sugli accessori (sciarpa, coda, falde): ogni catena ha fase casuale e frequenza ~1/sqrt(lunghezza), con un
  piccolo scarto casuale, e la raffica scende lungo la catena; non oscillano mai all'unisono.

## Armi e moveset

`src/game/weapons.js`. Ogni arma: statistiche (danno, velocità, stordimento, portata, critico, Etere), il modo in cui
si porta a riposo, e tre tabelle di mosse (combo, caricati, contrattacchi) più l'affondo in corsa. Le mosse corpo a
corpo sono gli act di pixelfx con l'arma in mano; staffa e arco sparano (`hit.shot`: numero, apertura, velocità,
portata, perforante, esplosione). La staffa è una patch del rig di pixelfx; l'arco usa tracce fatte a mano.
- Livello dell'arma 1-10, esperienza = colpi a segno (`wxpFor`). Le mosse si sbloccano col livello dell'arma; abilità e
  supreme col livello di Wren.
- Salvataggio: `weapons: { id: { xp, level, combo, charged, counter } }`, `equip: { main, alt }`. I salvataggi vecchi
  diventano una spada col livello di Wren e la combo che avevano.
- Dove: città (la lancia, nell'angolo più lontano), Pozzo (pugnali, falce, staffa; spadone dal piano 3: 12% per sala,
  sempre nella sala delle scale dei piani pari), Arena (arco all'ondata 3, martello alla 6, poi ogni 4 ondate).
- R cambia arma; a metà combo la nuova continua subito con la sua prima mossa.

## Attacco caricato e passive

Tenere premuto l'attacco oltre 0.3 s (dopo il colpo, o da fermi) carica: tre livelli (75%, 100%, 155% e critico),
sempre pesante. Posture runiche: Taglio, Impatto, Eco in ciclo, si applicano ai colpi di arma. Mantello d'etere:
6 Etere al secondo, danni subiti -40%.

## Stance (poise)

Nascosta, separata dallo stordimento. Ogni colpo la intacca (i pesanti x1.8); finché regge, il colpo fa danno ma non
interrompe ciò che il bersaglio sta facendo; quando si rompe, il colpo interrompe e la stance torna piena. Si
ricarica dopo 1.6 s (nemici) o 2 s (Wren) senza colpi.
- Nemici: Mutaforma 8, Cecchino 6, Veggente 14, Lanciere 30, Custode 120.
- Wren: dipende dall'arma (pugnali e arco 8, staffa 10, spada 18, lancia 22, falce 26, spadone 42, martello 55),
  x1.5 mentre carica; vale durante attacchi, incantesimi e cariche. Da ferma o mentre corre ogni colpo la interrompe.

## Telegrafi

Niente più aree a terra: 0.3 s prima del colpo (tipo Zenless) sull'arma del nemico si apre una croce di luce,
oro se parabile, magenta se solo schivabile, col suono d'avviso; il nemico si accende di un bagliore leggero. La portata non si mostra: la schivata con gli i-frame fa il resto.
Abilità (E, non passive) e supreme (Q) danno i-frame: 0.5 s e 1.1 s.

## Ritmo dei nemici

Gli Hexborn non aspettano: `AGGRO` in `src/game/enemies.js` scala tutti i tipi. Pause tra un attacco e l'altro al 45%,
telegrafi all'80% (mai sotto 0.28 s, il tempo minimo per reagire), velocità +20%, comparsa in 0.45 s, recupero dopo
una parata in 0.5 s, tre nemici possono attaccare insieme (erano due). Il primo attacco arriva entro 0.25-0.7 s dall'ingaggio.

## Mosse dei nemici

Ogni tipo ha attacchi d'apertura e catene (`next`, `chain`): stringhe dello stesso colore da parare una dopo l'altra.
- Mutaforma: tre artigli oro sempre più rapidi; balzo magenta da lontano; artiglio singolo.
- Lanciere: affondo magenta; spazzata; tre affondi (oro, oro, magenta); spazzata e affondo.
- Cecchino: raffica; rosa di pallini (5 oro); granata lanciata dove sei (magenta, esplode).
- Veggente (nuovo, piano 2 e ondata 3): tre lance di ghiaccio oro; palla di fuoco magenta; sfera del vuoto che insegue.
- Custode: le sue due catene, quattro fendenti oro di fila, e colonne di fuoco sotto i piedi.
Sale del Pozzo: 2-3 nemici (fino a 5 in profondità) invece di 3-9; le ondate dell'Arena un quarto più leggere.

## Copertura di pixelfx

L'obiettivo è usare tutti i 244 effetti della libreria (ora tutti in `vendor/pixelfx/fx`; nel bundle entrano solo
quelli importati). In uso: 78 (gli incantesimi del grimorio, `status/burning`, `status/slowed`, `status/rage` per le élite, `pickups/*` per
bottega e tesoro, `holy/halo` e `holy/blessing` per il santuario, `spawn/spawn-portal`, `spawn/respawn-beam`, `ui/coin-collect`).
Prossimi candidati: altri `status/*`, `shadow/*` e `holy/*` per nuove abilità e supreme, `critters/*` e `weather/*` per dare
vita a città e Pozzo, `transitions/*` per i passaggi di scena, `ui/*` per numeri e combo, `water/*` per la città,
`pickups/*` per forzieri e drop, `moves/*` come riferimento per nuove mosse.

## Luce e ombre

- Luce vera (alla Godot, `src/engine/lighting.js`): ogni scena ha una luce ambiente scura e una mappa di luce a celle
  di 4 px. Il colore di ogni pixel viene *moltiplicato* per (ambiente + luce), interpolato e retinato: le lampade
  illuminano davvero ciò che toccano invece di dipingerci sopra. Le luci statiche tracciano raggi fino a muri,
  blocchi e terreno più alto (ombre nette); ogni frame si aggiungono le luci dinamiche: l'aura di Wren, i nemici
  che caricano, la croce d'avviso, nemici in fiamme, proiettili, pickup, lampi degli impatti.
- Ombre dinamiche: chi sta vicino a una lampada proietta un cuneo d'ombra in direzione opposta, più lungo quanto più
  è lontano, più scuro quanto più la luce è forte; contano le due lampade più forti, con un leggero tremolio. L'ombra
  scurisce il colore e blocca la luce della lampada in quel punto. Si disattiva in Impostazioni > Gioco.

## Pozzo: ruoli delle stanze

`src/game/rooms.js`. Ingresso e sala delle scale restano; le altre stanze diventano speciali (prima i vicoli
ciechi: ci si va apposta) o sale di combattimento con forma, trappole e incontro. Le speciali non si sigillano e
non contano tra le sale da ripulire. Benedizioni e lavori di forgia vivono in `game.run`, che si azzera quando Wren
esce dal Pozzo e si fonde con le statistiche come i materiali e i punti abilità.

## Terza persona

`src/engine/view3d.js`. Il livello è una mappa di altezze (gradini, muri, blocchi): per ogni colonna dello schermo un
raggio parte dalla camera dietro Wren e avanza da vicino a lontano (stile voxel space), e ogni campione disegna la
parte di colonna non ancora coperta. Le texture sono l'arte del livello: le superfici in alto usano il pavimento
cotto visto dall'alto, le pareti la faccia frontale della tile disegnata in 3/4 (mattoni, finestre, neon), più la luce
emissiva e la mappa di luce vera. Nebbia verso il fondo, cielo a gradiente.

Personaggi, oggetti ed effetti si disegnano come in 3/4 in un fotogramma attorno a Wren, ma ogni pixel si ricorda
quale oggetto l'ha disegnato (patch al painter di pixelfx: `frame.ids`, `frame.flat`). Poi ogni oggetto diventa un
cartonato: i suoi pixel stanno nella sua posizione nel mondo, rivolti alla camera, con il test di profondità contro il
terreno; i pixel disegnati piatti (telegrafi, decalcomanie, cerchi) restano a terra; la luce da sola (aloni) si somma.
Il rig dei corpi viene girato dell'angolo della camera (`setViewYaw`), così correndo via dalla camera si vede la schiena.

## Camera prospettica

`Renderer.warp` (src/engine/renderer.js). Il mondo si disegna come prima (vista obliqua 3/4 con buffer di profondità),
in un fotogramma un po' più grande della vista; poi ogni pixel viene riproiettato da una camera inclinata. Dalla
profondità (y a terra + altezza) e dalla riga del pixel si ricavano dove sta a terra e quanto è alto; la scala è
`D / (D + distanza_a_nord * t - altezza * u)` (D = 420, u = 0.6 t). Ogni pixel diventa un piccolo rettangolo nella tela
(il doppio della vista, per restare nitida) e vince il più vicino, con un secondo test di profondità. Il mouse usa la
proiezione inversa sul terreno (`unproject`). Livelli di t: 0, 0.3, 0.5, 0.75.

## Online (PeerJS)

`src/net/coop.js`. L'host è l'autorità sui nemici (IA, comparse, stanze, ondate) e manda uno snapshot 15 volte al
secondo; ogni giocatore simula la propria Wren in locale (niente ritardo sui comandi) e manda il suo stato 20 volte al
secondo, che l'host rimbalza agli altri. Sugli ospiti i nemici sono marionette: seguono le posizioni dell'host e,
quando l'host avvia un attacco, lo ripetono in locale, così bagliore, schivata e colpo si giudicano sulla macchina di
chi schiva. I colpi di un ospite vanno all'host, che possiede la vita dei nemici; la morte arriva nello snapshot e
ognuno raccoglie il proprio bottino e la propria esperienza. I nemici scelgono il giocatore più vicino; i gettoni di
attacco crescono di uno per compagno e la vita dei nemici del 45% per compagno.

## Città

Velgrim sale su una collina in cinque livelli dai bordi irregolari: Città bassa col Mercato e la casa di Wren (0),
l'Anello di mezzo attorno al Pozzo (1), i quartieri Ovest ed Est (2), l'Alto Rintocco con l'Arena (3) e il Belvedere (4).
Le strade curvano da piazza a piazza e salgono con scalinate; gli edifici sono forme composte (a L, a T, a gradoni)
generate con un seme fisso, mai sopra una strada né a cavallo di un dislivello.

## Mappa

Esplorazione a raggi (120 raggi, 9 tile, fermati dai muri) ogni 0.1 s. `level.seen` è la memoria, `level.inView` ciò
che si vede ora. Minimappa a 2 px per tile; mappa intera inquadrata sul riquadro esplorato, fino a 8 px per tile.

## Contrattacchi

Sei contrattacchi in `COUNTERS` (`src/game/moves.js`), uno equipaggiato (`loadout.counter`), scelti nella Forgia:
Vortice (giro critico, liv. 1), Stoccata fulminea (affondo lungo, il più forte su un bersaglio, liv. 2), Montante
stordente (80 di stordimento, liv. 3), Tempesta di lame (7 critici, carica il Flusso, liv. 4), Frustata di ritorno
(portata 120, liv. 5), Sisma (onda d'urto, liv. 7). Quando arriveranno le armi, ogni arma avrà i suoi.

## Proiettili

Si muovono a passi di 2 px e si fermano anche sugli spigoli tra due muri in diagonale; chi spara addossato a un
muro spara dal corpo, non da una canna già oltre la pietra. Quando un colpo si ferma su un muro c'è una scintilla.
