// The story, told in fragments. Each one unlocks at a milestone and can be reread at the terminal at home.
// Add more by appending to FRAGMENTS and giving them a trigger.

export const FRAGMENTS = [
  {
    id: "risveglio", trigger: { start: true }, title: "Il risveglio",
    lines: [
      ["Terminale", "Messaggio non letto. Mittente: Mira Ostrava, Gilda dei Runisti."],
      ["Mira", "Wren. Il Lattice sotto il quartiere ha perso un altro nodo stanotte. Le lanterne di via Ferrolume si sono spente tutte insieme."],
      ["Mira", "Gli Hexborn salgono dal Pozzo più spesso di prima. Ti aspetto all'Arena del Rintocco: voglio vederti combattere prima di mandarti giù."],
      ["Wren", "La lama ronza di nuovo. Da quando l'ho forgiata da quel frammento, non ha mai smesso."],
    ],
  },
  {
    id: "eco", trigger: { wave: 3 }, title: "Eco nel nucleo",
    lines: [
      ["Mira", "I nuclei che usiamo nell'Arena vengono dagli Hexborn abbattuti. Li ricarichiamo e li facciamo combattere di nuovo."],
      ["Mira", "Ma questo ha detto qualcosa mentre si spezzava. Una parola sola, ripetuta."],
      ["Wren", "Che parola?"],
      ["Mira", "\"Casa\". Con la voce di un bambino."],
    ],
  },
  {
    id: "mura", trigger: { floor: 2 }, title: "Le mura che respirano",
    lines: [
      ["Wren", "Qui sotto le pareti sono calde. I glifi magenta pulsano come vene."],
      ["Wren", "Non sono incisi. Sono cresciuti nella pietra, seguendo i vecchi canali del Lattice."],
      ["Ottone", "(dalla corda, in alto) Se senti battere, ragazza, non è il tuo cuore. Torna su prima del sesto piano."],
    ],
  },
  {
    id: "lama", trigger: { wave: 6 }, title: "La lama che ricorda",
    lines: [
      ["Mira", "Hai parato un colpo che non avresti dovuto vedere arrivare."],
      ["Wren", "L'ho sentito prima. La lama si è fatta fredda un istante prima che il Mutaforma alzasse gli artigli."],
      ["Mira", "Il frammento da cui l'hai forgiata viene dal nodo centrale. Il cuore del Lattice. Nessuno sa come sia finito nella tua officina."],
    ],
  },
  {
    id: "custode", trigger: { floor: 4 }, title: "Il primo Custode",
    lines: [
      ["Wren", "Un'armatura d'oro, più antica della città. Porta il sigillo della Gilda sul petto."],
      ["Wren", "I Custodi proteggevano i nodi prima della Frattura. Questo protegge il Pozzo. Da chi?"],
    ],
  },
  {
    id: "rintocco", trigger: { wave: 10 }, title: "Rintocco",
    lines: [
      ["Mira", "Dieci ondate. Nessuno dalla Frattura in poi ci era arrivato."],
      ["Mira", "Quando hai chiamato il fulmine, tutte le lanterne di Velgrim si sono accese per un secondo. Tutte."],
      ["Wren", "Allora il Lattice risponde ancora. Risponde a me."],
    ],
  },
  {
    id: "nome", trigger: { floor: 6 }, title: "Il nome",
    lines: [
      ["???", "Wren."],
      ["Wren", "Chi parla?"],
      ["???", "Hai qualcosa che mi appartiene. Scendi, e te lo dirò io cosa sei."],
    ],
  },
];

export const NPCS = {
  mira: {
    name: "Mira Ostrava",
    lines: [
      ["Mira", "L'Arena è dietro di me. Ogni ondata è una registrazione di Hexborn veri: impara i loro colori."],
      ["Mira", "Oro: puoi parare col tasto destro, all'ultimo istante. Magenta: scatta via, non pensarci."],
    ],
  },
  ottone: {
    name: "Ottone",
    lines: [
      ["Ottone", "Il Pozzo di Velgrim. Ogni piano è diverso da come lo ricordavi."],
      ["Ottone", "Quando entri in una sala, le barriere si chiudono finché non è vuota. Le scale si aprono nella sala più lontana."],
    ],
  },
  lume: {
    name: "Lume",
    lines: [
      ["Lume", "Il mio lampione si è spento ieri notte e poi si è riacceso da solo. Di magenta."],
      ["Lume", "Tu che giri con quella spada luminosa: è normale?"],
    ],
  },
  sera: {
    name: "Sera",
    lines: [
      ["Sera", "La bancarella è chiusa finché la Gilda non riapre le forniture."],
      ["Sera", "Torna più avanti: avrò rune nuove per la tua forgia."],
    ],
  },
  bimbo: {
    name: "Teo",
    lines: [["Teo", "Mia sorella dice che sotto il Pozzo c'è una città uguale alla nostra, ma rovesciata."], ["Teo", "Io non ci credo. Però ieri l'ho sognata."]],
  },
};
