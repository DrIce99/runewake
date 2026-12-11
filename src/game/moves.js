// The arsenal. Combo moves are pixelfx acts (the body's wind-up, snap and follow-through) played with Wren's
// blade; abilities and ultimates are pixelfx spells recoloured in Velgrim's palette. Everything is data:
// add an entry and it appears in the Forge.
import * as slash from "../../vendor/pixelfx/fx/melee/sword-slash.js";
import * as double from "../../vendor/pixelfx/fx/melee/double-slash.js";
import * as spin from "../../vendor/pixelfx/fx/melee/spin-slash.js";
import * as cleave from "../../vendor/pixelfx/fx/melee/heavy-cleave.js";
import * as thrust from "../../vendor/pixelfx/fx/melee/thrust.js";
import * as uppercut from "../../vendor/pixelfx/fx/melee/uppercut.js";
import * as flurry from "../../vendor/pixelfx/fx/melee/dagger-flurry.js";
import * as reap from "../../vendor/pixelfx/fx/melee/scythe-reap.js";
import * as smash from "../../vendor/pixelfx/fx/melee/hammer-smash.js";
import * as whip from "../../vendor/pixelfx/fx/melee/whip-crack.js";

/** A pixelfx act's poses with Wren's weapon in hand (and, if given, extra pose keys: two hands, an off-hand blade). */
export const trackFor = (mod, weapon = "sword", extra = {}) => mod.act.poses.map(([t, q, h]) => {
  const { offWeapon, sb, ...rest } = q;
  return [t, { ...rest, weapon, ...extra }, h];
});
const blade = (mod) => trackFor(mod, "sword");
export const hit = (dmg, daze, o = {}) => ({ dmg, daze, range: 50, arc: 1.3, knock: 80, stop: 0.05, shake: 2, ...o });

/** Combo moves. unlock: level at which the move can be slotted. */
export const MOVES = {
  fendente: { name: "Fendente", desc: "Un taglio obliquo, rapido. Il colpo che apre tutto.", unlock: 1, mod: slash, start: -0.2, end: 0.5, cancel: 0.1, speed: 1.3, sfx: 0, hits: [hit(10, 9, { knock: 90, stop: 0.06 })] },
  doppio: { name: "Doppio taglio", desc: "Due tagli incrociati in un solo respiro.", unlock: 1, mod: double, start: -0.16, end: 0.52, cancel: 0.2, speed: 1.25, sfx: 1, hits: [hit(7, 6, { knock: 40, stop: 0.04 }), hit(9, 8, { knock: 90, stop: 0.06 })] },
  rotazione: { name: "Rotazione", desc: "Un giro completo: colpisce tutto intorno.", unlock: 1, mod: spin, start: -0.2, end: 0.6, cancel: 0.24, speed: 1.2, sfx: 2, hits: [hit(13, 12, { range: 54, arc: 7, knock: 120, stop: 0.07, shake: 3 })] },
  pesante: { name: "Fendente pesante", desc: "A due mani, dall'alto, fino al pavimento. Lento, devastante.", unlock: 1, mod: cleave, start: -0.14, end: 1.05, cancel: 0.75, speed: 1.3, sfx: 3, heavy: true, slam: 70, hits: [hit(26, 30, { range: 60, arc: 1.1, knock: 220, stop: 0.13, shake: 6, impact: true })] },
  affondo: { name: "Affondo", desc: "Un passo lungo e la punta avanti. Raggiunge chi scappa.", unlock: 2, mod: thrust, start: -0.14, end: 0.55, cancel: 0.18, speed: 1.3, sfx: 1, lunge: 200, hits: [hit(14, 12, { range: 66, arc: 0.7, knock: 150, stop: 0.07, shake: 3 })] },
  montante: { name: "Montante", desc: "Dal basso verso l'alto: stordisce molto più di quanto ferisca.", unlock: 3, mod: uppercut, start: -0.16, end: 0.6, cancel: 0.2, speed: 1.25, sfx: 2, hits: [hit(9, 26, { range: 48, arc: 1.4, knock: 60, stop: 0.09, shake: 4 })] },
  raffica: { name: "Raffica", desc: "Sette colpi leggeri in rapida successione. Riempie il Flusso.", unlock: 4, mod: flurry, start: -0.12, end: 0.72, cancel: 0.45, speed: 1.15, sfx: 0, hits: Array.from({ length: 7 }, (_, i) => hit(4, 3, { range: 46, arc: 1.2, knock: i === 6 ? 110 : 15, stop: i === 6 ? 0.06 : 0.02, shake: 1 })) },
  frusta: { name: "Frustata d'etere", desc: "La lama si allunga come una frusta di luce. Portata enorme, arco stretto.", unlock: 5, mod: whip, start: -0.14, end: 0.6, cancel: 0.3, speed: 1.2, sfx: 1, hits: [hit(15, 10, { range: 96, arc: 0.5, knock: 70, stop: 0.07, shake: 2 })] },
  mietitura: { name: "Mietitura", desc: "Un arco amplissimo a due mani. Pulisce lo spazio intorno.", unlock: 6, mod: reap, start: -0.22, end: 0.95, cancel: 0.6, speed: 1.25, sfx: 3, heavy: true, hits: [hit(20, 18, { range: 62, arc: 7, knock: 180, stop: 0.1, shake: 5 })] },
  maglio: { name: "Maglio", desc: "La lama piatta come un martello: onda d'urto e stordimento enorme.", unlock: 8, mod: smash, start: -0.26, end: 1.0, cancel: 0.7, speed: 1.3, sfx: 3, heavy: true, slam: 84, hits: [hit(24, 42, { range: 58, arc: 1.2, knock: 200, stop: 0.14, shake: 7, impact: true })] },
};
for (const m of Object.values(MOVES)) { m.track = blade(m.mod); m.times = m.mod.act.hits.map((h) => h.t); }

// fixed moves (not slotted): the dash attack and the counter after a perfect dodge or parry
export const DASH_ATTACK = { ...MOVES.affondo, start: -0.06, end: 0.5, cancel: 0.15, speed: 1.35, lunge: 220, hits: [hit(14, 14, { range: 66, arc: 0.7, knock: 160, stop: 0.07, shake: 3 })] };

/**
 * Counters: the blow after a perfect dodge or a parry, chosen in the Forge. Each is a combo move played faster,
 * always critical, with its own character: wide, long, stunning or relentless.
 */
const counter = (base, o, hits) => ({ ...MOVES[base], start: -0.08, cancel: 0.25, speed: 1.4, ...o, counter: true, hits });
export const COUNTERS = {
  vortice: counter("rotazione", { name: "Vortice di risposta", desc: "Un giro completo e critico: punisce tutti quelli intorno.", unlock: 1, end: 0.6 },
    [hit(30, 40, { range: 62, arc: 7, knock: 200, stop: 0.14, shake: 6, impact: true, crit: true })]),
  stoccata: counter("affondo", { name: "Stoccata fulminea", desc: "Attraversi lo spazio fino al nemico e lo trafiggi. Il danno più alto su un solo bersaglio.", unlock: 2, end: 0.55, lunge: 320 },
    [hit(46, 34, { range: 84, arc: 0.8, knock: 240, stop: 0.16, shake: 6, impact: true, crit: true })]),
  rintronata: counter("montante", { name: "Montante stordente", desc: "Ferisce poco ma riempie quasi del tutto lo stordimento: apre la strada alla raffica.", unlock: 3, end: 0.6 },
    [hit(18, 80, { range: 56, arc: 1.6, knock: 90, stop: 0.18, shake: 5, impact: true, crit: true })]),
  tempesta: counter("raffica", { name: "Tempesta di lame", desc: "Sette colpi critici a bruciapelo. Carica il Flusso più di ogni altra mossa.", unlock: 4, end: 0.72, cancel: 0.45, speed: 1.3 },
    Array.from({ length: 7 }, (_, i) => hit(7, 6, { range: 50, arc: 1.4, knock: i === 6 ? 160 : 20, stop: i === 6 ? 0.1 : 0.03, shake: i === 6 ? 5 : 1, crit: true, flux: 2 }))),
  frusta: counter("frusta", { name: "Frustata di ritorno", desc: "La lama di luce colpisce lontano: per punire chi attacca dalla distanza.", unlock: 5, end: 0.6 },
    [hit(34, 30, { range: 120, arc: 0.6, knock: 160, stop: 0.12, shake: 5, impact: true, crit: true })]),
  sisma: counter("maglio", { name: "Sisma", desc: "La lama piatta al suolo: un'onda d'urto ampia che stordisce tutto il gruppo.", unlock: 7, end: 0.9, speed: 1.5, slam: 110 },
    [hit(34, 55, { range: 72, arc: 7, knock: 220, stop: 0.16, shake: 8, impact: true, crit: true })]),
};
export const DEFAULT_COUNTER = "vortice";

/**
 * Charged attacks: hold the attack button. The longer the charge, the harder the blow: three levels
 * (CHARGE_LEVELS: seconds held and multiplier). Every charged attack is heavy (it breaks armour).
 */
export const CHARGE_LEVELS = [{ t: 0, k: 0.75 }, { t: 0.35, k: 1 }, { t: 0.9, k: 1.55 }];
const charged = (base, o, hits) => ({ ...MOVES[base], start: -0.06, cancel: 0.5, speed: 1.3, ...o, charged: true, heavy: true, hits });
export const CHARGED = {
  squarcio: charged("pesante", { name: "Squarcio", desc: "Il fendente pesante, caricato: spacca il pavimento davanti a te.", unlock: 1, end: 1.0, slam: 96 },
    [hit(34, 40, { range: 66, arc: 1.2, knock: 240, stop: 0.14, shake: 7, impact: true })]),
  trapasso: charged("affondo", { name: "Trapasso", desc: "Uno scatto lunghissimo che attraversa la fila di nemici.", unlock: 2, end: 0.62, lunge: 430 },
    [hit(28, 26, { range: 72, arc: 0.9, knock: 200, stop: 0.1, shake: 5, impact: true })]),
  ciclone: charged("rotazione", { name: "Ciclone", desc: "Tre giri di lama di fila: tutto intorno, tre volte.", unlock: 3, end: 0.95, speed: 1.0, times: [0, 0.22, 0.44] },
    [0, 1, 2].map((i) => hit(14, 14, { range: 58, arc: 7, knock: i === 2 ? 200 : 40, stop: i === 2 ? 0.1 : 0.04, shake: i === 2 ? 5 : 2 }))),
  terremoto: charged("maglio", { name: "Terremoto", desc: "Il colpo più lento: un'onda d'urto enorme che stordisce tutto.", unlock: 5, end: 1.05, slam: 128 },
    [hit(36, 75, { range: 70, arc: 7, knock: 240, stop: 0.16, shake: 9, impact: true })]),
  falciata: charged("mietitura", { name: "Grande mietitura", desc: "Un arco a tutto campo, con la portata della frusta.", unlock: 7, end: 0.95 },
    [hit(30, 26, { range: 92, arc: 7, knock: 200, stop: 0.12, shake: 6 })]),
};
export const DEFAULT_CHARGED = "squarcio";

/** The Runic Postures (a passive ability): each press of the ability key moves to the next, in a loop. */
export const POSTURES = [
  { id: "taglio", name: "Taglio", desc: "danno +30%, stordimento -20%", dmg: 1.3, daze: 0.8, res: 1, color: "etere" },
  { id: "impatto", name: "Impatto", desc: "stordimento +70%, danno -15%", dmg: 0.85, daze: 1.7, res: 1, color: "sigillo" },
  { id: "eco", name: "Eco", desc: "Etere e Flusso dai colpi +80%, danno -10%", dmg: 0.9, daze: 1, res: 1.8, color: "hex" },
];

export const DEFAULT_LOADOUT = { combo: ["fendente", "doppio", "rotazione", "pesante"], counter: DEFAULT_COUNTER, charged: DEFAULT_CHARGED, skill: "lancia", ult: "rintocco" };

/** Abilities (E): cost in Etere, level to forge, price in shards. The cast lives in abilities.js. */
export const SKILLS = {
  lancia: { name: "Lancia d'etere", desc: "Un dardo di luce che trapassa tutti i nemici sulla sua linea.", cost: 40, unlock: 1, price: 0 },
  nova: { name: "Nova di gelo", desc: "Un fiore di cristalli intorno a te: ferisce, stordisce e rallenta per tre secondi.", cost: 50, unlock: 2, price: 30 },
  catena: { name: "Catena di fulmini", desc: "Un fulmine salta da un nemico all'altro, fino a quattro.", cost: 45, unlock: 3, price: 45 },
  passo: { name: "Passo runico", desc: "Svanisci e ricompari alle spalle del nemico, colpendolo con un critico.", cost: 35, unlock: 4, price: 60 },
  pilastri: { name: "Pilastri del Lattice", desc: "Quattro guglie di pietra runica emergono in fila davanti a te.", cost: 50, unlock: 5, price: 80 },
  rombo: { name: "Rombo", desc: "Un tuono intorno a te: respinge e stordisce chiunque sia vicino.", cost: 60, unlock: 7, price: 110 },
  // passive: they don't strike, they change how you fight
  posture: { name: "Posture runiche", short: "Postura", desc: "Passiva. Ogni pressione cambia il tipo di attacco, in ciclo: Taglio (danno), Impatto (stordimento), Eco (Etere e Flusso).", cost: 0, unlock: 2, price: 40, passive: true },
  mantello: { name: "Mantello d'etere", short: "Mantello", desc: "Passiva. Si accende e si spegne: finché è acceso consuma 6 Etere al secondo e i colpi che subisci fanno il 40% in meno.", cost: 0, unlock: 4, price: 70, passive: true },
};
/** Ultimates (Q): need a full Flusso. */
export const ULTS = {
  rintocco: { name: "Rintocco", desc: "Fulmini su tutti i nemici vicini, uno dopo l'altro.", unlock: 1, price: 0 },
  meteora: { name: "Pioggia di meteore", desc: "Tre meteore d'oro sui nemici più vicini.", unlock: 3, price: 90 },
  tempo: { name: "Tempo fermo", desc: "Il quadrante si apre e i nemici si fermano per quattro secondi. Tu no.", unlock: 6, price: 150 },
  colonna: { name: "Colonna d'alba", desc: "Una colonna di luce su di te: danno enorme intorno e cura.", unlock: 8, price: 200 },
};

// ---------------------------------------------------------------- levels
export const MAX_LEVEL = 20;
/** XP needed to go from level l to l + 1. */
export const xpFor = (l) => Math.round(60 + 40 * Math.pow(l - 1, 1.35));
export const statsFor = (l) => ({ maxHp: 100 + 8 * (l - 1), dmg: 1 + 0.04 * (l - 1) });
