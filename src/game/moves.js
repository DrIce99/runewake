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

const blade = (mod) => mod.act.poses.map(([t, q, h]) => {
  const { offWeapon, sb, ...rest } = q;
  return [t, { ...rest, weapon: "sword" }, h];
});
const hit = (dmg, daze, o = {}) => ({ dmg, daze, range: 50, arc: 1.3, knock: 80, stop: 0.05, shake: 2, ...o });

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
export const COUNTER = { ...MOVES.rotazione, start: -0.08, end: 0.6, cancel: 0.25, speed: 1.4, counter: true, hits: [hit(30, 40, { range: 62, arc: 7, knock: 200, stop: 0.14, shake: 6, impact: true, crit: true })] };

export const DEFAULT_LOADOUT = { combo: ["fendente", "doppio", "rotazione", "pesante"], skill: "lancia", ult: "rintocco" };

/** Abilities (E): cost in Etere, level to forge, price in shards. The cast lives in abilities.js. */
export const SKILLS = {
  lancia: { name: "Lancia d'etere", desc: "Un dardo di luce che trapassa tutti i nemici sulla sua linea.", cost: 40, unlock: 1, price: 0 },
  nova: { name: "Nova di gelo", desc: "Un fiore di cristalli intorno a te: ferisce, stordisce e rallenta per tre secondi.", cost: 50, unlock: 2, price: 30 },
  catena: { name: "Catena di fulmini", desc: "Un fulmine salta da un nemico all'altro, fino a quattro.", cost: 45, unlock: 3, price: 45 },
  passo: { name: "Passo runico", desc: "Svanisci e ricompari alle spalle del nemico, colpendolo con un critico.", cost: 35, unlock: 4, price: 60 },
  pilastri: { name: "Pilastri del Lattice", desc: "Quattro guglie di pietra runica emergono in fila davanti a te.", cost: 50, unlock: 5, price: 80 },
  rombo: { name: "Rombo", desc: "Un tuono intorno a te: respinge e stordisce chiunque sia vicino.", cost: 60, unlock: 7, price: 110 },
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
