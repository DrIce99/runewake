# Runewake: cose da fare

Le grandi tappe, in ordine sparso. DESIGN.md descrive com'è il gioco adesso; qui c'è quello che manca.

## QoL update (fatto)
- [x] La finestra del gioco si adatta allo schermo del giocatore (risoluzione interna variabile, non solo 480x270 a scala intera; HUD che segue).
- [x] Schermata del personaggio: statistiche di Wren (vita, rigenerazione, attacco, critico, danno critico, stordimento, stance...).
- [x] Schermata delle armi con le statistiche di ognuna e il danno base di ogni singolo colpo delle mosse.
- [x] Ogni livello dà un punto abilità da spendere in una statistica (vita, rigenerazione, attacco, critico, ...).

## Dungeon update (fatto)
- [x] Stanze diverse alla Soul Knight: negozio, forgia, teletrasporto, stanza del tesoro, santuario, sfida.
- [x] Più varietà nelle stanze con i nemici: forme, ostacoli, trappole, altezze, stanze con ondate, stanze con un'élite.

## Online update (fatto, prima versione)
- [x] Gioco con gli amici condividendo un codice: chi invita ospita la lobby, fino a 4 giocatori (PeerJS, WebRTC).
- [x] Sopra la propria barra della vita, le statistiche essenziali degli altri giocatori.
- [ ] Prossimi passi: vedere gli effetti degli attacchi dei compagni (ora si vede la posa, non la scia né i proiettili),
      la rete che regge una scheda in secondo piano (il browser rallenta i giochi nelle schede nascoste), i compagni
      che si rianimano a vicenda stando vicini invece del timer.

## 3D update (terza persona fatta, prima versione)
- [x] Camera in terza persona simulata, stile ZZZ: alle spalle di Wren, ruota col mouse (clic sul gioco per
      catturare il puntatore, Esc per liberarlo), segue da sola la corsa, inquadra il nemico agganciato, si avvicina
      se un muro si mette in mezzo. WASD si muove rispetto alla camera. Terreno ed edifici in voxel con le texture del
      livello, personaggi ed effetti come cartonati sempre rivolti alla camera.
- [x] Vista dall'alto con prospettiva HD-2D (V passa da una all'altra).
- [ ] Ombre dinamiche in terza persona (oggi solo in vista dall'alto); barriere e scie come pareti verticali;
      sensibilità del mouse nelle impostazioni; effetti orientati con la camera (oggi sono disegnati come visti da sud).

## Open world update
- [ ] Non più solo una città: un mondo intero con regioni, strade, villaggi, dungeon sparsi.
- [ ] Missioni (principali e secondarie), personaggi con dialoghi e ricompense, un diario.

## Piccole cose annotate strada facendo
- [ ] Usare tutti gli effetti di pixelfx (vedi "Copertura di pixelfx" in DESIGN.md).
- [ ] Le colonne di fuoco del Custode e la sfera del vuoto sono molto grandi: valutare se ridurle.
- [ ] Corridoi del Pozzo: le barriere più lunghe arrivano a 23 tile.
