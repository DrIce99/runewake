// Weapons. Each one is an item you find (in the Well, in the Arena, lying somewhere in the city), with its own
// moveset: combo moves, charged attacks and counters, unlocked by the weapon's own level, which rises with the
// blows you land with it. Two can be carried: the main one and a second, swapped with one key (mid-combo too).
// Melee moves are pixelfx acts played with the weapon in hand; the staff and the bow fire shots instead.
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
import * as sweep from "../../vendor/pixelfx/fx/melee/spear-sweep.js";
import { READY } from "../../vendor/pixelfx/core/index.js";
import * as manaBurst from "../../vendor/pixelfx/fx/arcane/mana-burst.js";
import * as runeCircle from "../../vendor/pixelfx/fx/arcane/rune-circle.js";
import * as arcaneBeam from "../../vendor/pixelfx/fx/arcane/arcane-beam.js";
import * as starFall from "../../vendor/pixelfx/fx/arcane/star-fall.js";
import * as magicCircle from "../../vendor/pixelfx/fx/arcane/magic-circle-cast.js";

const AETHER = ["#03161a", "#073036", "#0b5258", "#11857f", "#1fbcaa", "#3ff0d8", "#9ffbee", "#ffffff"];
import { MOVES, CHARGED, COUNTERS, DASH_ATTACK, hit, trackFor } from "./moves.js";

export const WEAPON_MAX = 10;
/** Weapon experience (one per blow that lands) to go from level l to l + 1. */
export const wxpFor = (l) => Math.round(30 + 22 * Math.pow(l - 1, 1.3));

// ---------------------------------------------------------------- move builders
const mv = (mod, o) => ({ mod, start: -0.18, cancel: 0.2, speed: 1.25, sfx: 0, ...o });
const ch = (mod, o) => mv(mod, { start: -0.06, cancel: 0.5, speed: 1.3, ...o, charged: true, heavy: true });
const co = (mod, o) => mv(mod, { start: -0.08, cancel: 0.25, speed: 1.4, ...o, counter: true, hits: o.hits.map((h) => ({ ...h, crit: true })) });
const shot = (dmg, daze, s, o = {}) => hit(dmg, daze, { knock: 70, stop: 0.03, shake: 1, ...o, shot: { n: 1, spread: 0.16, speed: 360, range: 230, kind: "bolt", size: 1, pierce: false, ...s } });

// the bow has its own hand-keyed tracks: draw, loose, nock again
const BOW_REST = { ...READY, weapon: "bow", fx: 11, fy: -15, sa: 1.45 };
const BOW_AIM = { ...READY, weapon: "bow", nocked: true, pull: true, crouch: 3, fx: 18, fy: -27, bx: 4, by: -27, sa: 0, turn: 1.1 };
const BOW_LOOSE = { ...BOW_AIM, nocked: false, pull: false, bx: -3, by: -28, lean: -2 };
/** n arrows, `gap` seconds apart, after a draw of `draw` seconds. */
function bowTrack(n, gap = 0.16, draw = 0.16) {
  const tr = [[-draw - 0.06, BOW_REST], [-0.05, BOW_AIM, "out"]];
  for (let i = 0; i < n; i++) {
    if (i) tr.push([i * gap - 0.06, BOW_AIM, "out"]);
    tr.push([i * gap, BOW_LOOSE, "snap"]);
  }
  tr.push([(n - 1) * gap + 0.2, BOW_LOOSE], [(n - 1) * gap + 0.4, BOW_REST]);
  return { track: tr, times: Array.from({ length: n }, (_, i) => i * gap), start: -draw - 0.06, end: (n - 1) * gap + 0.4 };
}

// ---------------------------------------------------------------- the arsenal
const DEFS = {
  spada: {
    name: "Spada runica", rig: "sword", poise: 18, desc: "Equilibrata: tagli rapidi, un giro, un fendente pesante. Con questa Wren è arrivata a Velgrim.",
    dmg: 1, speed: 1, daze: 1, reach: 0, found: "Sempre con te",
    // the sword keeps the moves Wren already had
    combo: MOVES, charged: CHARGED, counter: COUNTERS, dash: DASH_ATTACK,
    start: { combo: ["fendente", "doppio", "rotazione", "pesante"], charged: "squarcio", counter: "vortice" },
  },
  spadone: {
    name: "Spadone del Custode", rig: "greatsword", poise: 42, pose: { two: true }, hold: { sa: -2.4 }, desc: "Lento e a due mani: ogni colpo stordisce e sposta. Rompe la guardia dei corazzati.",
    dmg: 1.4, speed: 0.82, daze: 1.35, reach: 8, found: "Nel Pozzo, dai piani più profondi",
    combo: {
      largo: mv(slash, { name: "Colpo largo", desc: "Un arco ampio a due mani.", unlock: 1, end: 0.6, heavy: true, hits: [hit(14, 12, { range: 56, arc: 1.6, knock: 120, stop: 0.08, shake: 3 })] }),
      doppio: mv(double, { name: "Doppio d'acciaio", desc: "Andata e ritorno della lama.", unlock: 1, end: 0.62, hits: [hit(9, 8, { knock: 50 }), hit(12, 11, { knock: 120, stop: 0.07 })] }),
      ruota: mv(spin, { name: "Ruota d'acciaio", desc: "Il peso della lama ti fa girare: tutto intorno.", unlock: 1, end: 0.7, hits: [hit(16, 15, { range: 58, arc: 7, knock: 150, stop: 0.08, shake: 4 })] }),
      calata: mv(cleave, { name: "Calata", desc: "Dall'alto fino al pavimento.", unlock: 1, start: -0.14, end: 1.1, cancel: 0.8, heavy: true, slam: 80, hits: [hit(30, 34, { range: 62, arc: 1.1, knock: 240, stop: 0.14, shake: 7, impact: true })] }),
      montante: mv(uppercut, { name: "Montante", desc: "Dal basso: solleva lo stordimento.", unlock: 3, end: 0.66, hits: [hit(12, 30, { range: 52, arc: 1.4, knock: 70, stop: 0.1, shake: 4 })] }),
      maglio: mv(smash, { name: "Lama piatta", desc: "Di piatto, come un maglio: onda d'urto.", unlock: 6, start: -0.26, end: 1.0, cancel: 0.7, heavy: true, slam: 88, hits: [hit(26, 44, { range: 58, arc: 1.2, knock: 210, stop: 0.14, shake: 7, impact: true })] }),
    },
    charged: {
      gigante: ch(cleave, { name: "Squarcio del gigante", desc: "Il colpo dall'alto, caricato: il pavimento si apre.", unlock: 1, end: 1.15, slam: 110, hits: [hit(40, 46, { range: 68, arc: 1.2, knock: 260, stop: 0.16, shake: 8, impact: true })] }),
      turbine: ch(spin, { name: "Turbine d'acciaio", desc: "Tre giri con tutto il peso della lama.", unlock: 4, end: 1.0, speed: 1.0, times: [0, 0.24, 0.48], hits: [0, 1, 2].map((i) => hit(16, 16, { range: 62, arc: 7, knock: i === 2 ? 220 : 50, stop: i === 2 ? 0.12 : 0.05, shake: i === 2 ? 6 : 2 })) }),
    },
    counter: {
      peso: co(cleave, { name: "Risposta pesante", desc: "La lama cala sul nemico che ti ha mancato.", unlock: 1, end: 1.0, hits: [hit(44, 40, { range: 64, arc: 1.2, knock: 240, stop: 0.16, shake: 7, impact: true })] }),
      giro: co(spin, { name: "Giro d'acciaio", desc: "Un giro completo e critico.", unlock: 5, end: 0.7, hits: [hit(34, 40, { range: 64, arc: 7, knock: 220, stop: 0.14, shake: 6, impact: true })] }),
    },
    dash: mv(thrust, { name: "Carica", start: -0.06, end: 0.55, cancel: 0.18, speed: 1.3, lunge: 220, hits: [hit(16, 18, { range: 66, arc: 0.8, knock: 180, stop: 0.08, shake: 4 })] }),
    start: { combo: ["largo", "doppio", "ruota", "calata"], charged: "gigante", counter: "peso" },
  },
  pugnali: {
    name: "Pugnali gemelli", rig: "dagger", poise: 8, pose: { offWeapon: "dagger" }, desc: "Velocissimi e leggeri: tanti colpi, tanti critici, poca portata.",
    dmg: 0.62, speed: 1.4, daze: 0.75, reach: -10, crit: 0.18, found: "Nel Pozzo",
    combo: {
      punta: mv(thrust, { name: "Punta", desc: "Dritto al cuore.", unlock: 1, end: 0.5, hits: [hit(10, 6, { range: 50, arc: 0.9, knock: 40 })] }),
      incrocio: mv(double, { name: "Incrocio", desc: "Le due lame si incrociano.", unlock: 1, end: 0.5, hits: [hit(7, 5, { knock: 20 }), hit(8, 6, { knock: 60 })] }),
      raffica: mv(flurry, { name: "Raffica", desc: "Sette colpi in un respiro.", unlock: 1, end: 0.72, cancel: 0.45, hits: Array.from({ length: 7 }, (_, i) => hit(4, 3, { range: 46, arc: 1.2, knock: i === 6 ? 100 : 10, stop: i === 6 ? 0.05 : 0.015, shake: 1 })) }),
      rovescio: mv(slash, { name: "Rovescio", desc: "Un taglio di ritorno.", unlock: 1, end: 0.5, hits: [hit(11, 7, { range: 48, arc: 1.4, knock: 80 })] }),
      giro: mv(spin, { name: "Giro di lame", desc: "Due lame, un giro.", unlock: 3, end: 0.6, hits: [hit(12, 8, { range: 48, arc: 7, knock: 100, shake: 2 })] }),
      frusta: mv(whip, { name: "Lama lanciata", desc: "Il pugnale vola e torna in mano.", unlock: 5, end: 0.6, hits: [hit(14, 8, { range: 96, arc: 0.5, knock: 60, stop: 0.06 })] }),
    },
    charged: {
      mille: ch(flurry, { name: "Mille tagli", desc: "Dieci colpi a bruciapelo, tutti più forti dei normali.", unlock: 1, end: 0.8, speed: 1.0, heavy: false, times: Array.from({ length: 10 }, (_, i) => 0.04 * i), hits: Array.from({ length: 10 }, (_, i) => hit(6, 4, { range: 50, arc: 1.4, knock: i === 9 ? 180 : 15, stop: i === 9 ? 0.1 : 0.02, shake: i === 9 ? 5 : 1 })) }),
      ombra: ch(thrust, { name: "Passo d'ombra", desc: "Attraversi i nemici in un lampo, colpendo tutti sulla linea.", unlock: 4, end: 0.55, lunge: 480, hits: [hit(26, 18, { range: 66, arc: 1, knock: 160, stop: 0.1, shake: 5, impact: true })] }),
    },
    counter: {
      contropunta: co(thrust, { name: "Contropunta", desc: "Una punta critica al punto debole.", unlock: 1, end: 0.5, lunge: 260, hits: [hit(40, 20, { range: 70, arc: 0.9, knock: 180, stop: 0.14, shake: 5, impact: true })] }),
      danza: co(flurry, { name: "Danza di lame", desc: "Sette critici rapidi.", unlock: 4, end: 0.72, cancel: 0.45, hits: Array.from({ length: 7 }, (_, i) => hit(7, 5, { range: 50, arc: 1.4, knock: i === 6 ? 150 : 15, stop: i === 6 ? 0.1 : 0.02, shake: 1, flux: 1.5 })) }),
    },
    dash: mv(thrust, { name: "Guizzo", start: -0.05, end: 0.42, cancel: 0.12, speed: 1.5, lunge: 260, hits: [hit(12, 8, { range: 60, arc: 0.9, knock: 100, stop: 0.05 })] }),
    start: { combo: ["punta", "incrocio", "rovescio", "raffica"], charged: "mille", counter: "contropunta" },
  },
  lancia: {
    name: "Lancia del vicolo", rig: "spear", poise: 22, pose: { two: true }, hold: { sa: -1.1 }, desc: "Portata lunghissima: tieni i nemici a distanza e colpisci per primo.",
    dmg: 0.95, speed: 0.95, daze: 1, reach: 24, found: "Da qualche parte in città",
    combo: {
      stoccata: mv(thrust, { name: "Stoccata", desc: "Dritta, lontanissima.", unlock: 1, end: 0.55, hits: [hit(12, 9, { range: 54, arc: 0.6, knock: 110 })] }),
      spazzata: mv(sweep, { name: "Spazzata", desc: "L'asta gira bassa intorno a te.", unlock: 1, start: -0.3, end: 0.9, cancel: 0.4, hits: [hit(12, 12, { range: 46, arc: 7, knock: 120, stop: 0.06, shake: 3 })] }),
      doppia: mv(double, { name: "Doppia punta", desc: "Due affondi rapidi.", unlock: 1, end: 0.6, hits: [hit(8, 6, { range: 50, arc: 0.7, knock: 40 }), hit(10, 8, { range: 50, arc: 0.7, knock: 110 })] }),
      lungo: mv(thrust, { name: "Affondo lungo", desc: "Un passo lungo e la punta avanti.", unlock: 1, end: 0.6, lunge: 220, hits: [hit(16, 12, { range: 56, arc: 0.6, knock: 160, stop: 0.07, shake: 3 })] }),
      mulinello: mv(spin, { name: "Mulinello", desc: "L'asta come una ruota.", unlock: 3, end: 0.7, hits: [hit(14, 12, { range: 50, arc: 7, knock: 140, stop: 0.07, shake: 3 })] }),
    },
    charged: {
      luce: ch(thrust, { name: "Lancio di luce", desc: "Uno scatto che trapassa tutta la fila.", unlock: 1, end: 0.65, lunge: 460, hits: [hit(30, 24, { range: 60, arc: 0.7, knock: 220, stop: 0.12, shake: 6, impact: true })] }),
      vortice: ch(sweep, { name: "Vortice d'asta", desc: "Tre giri dell'asta a tutto campo.", unlock: 4, start: -0.3, end: 1.2, speed: 1.1, times: [0.1, 0.3, 0.5], hits: [0, 1, 2].map((i) => hit(13, 13, { range: 52, arc: 7, knock: i === 2 ? 200 : 40, stop: 0.05, shake: 2 })) }),
    },
    counter: {
      ritorno: co(thrust, { name: "Punta di ritorno", desc: "La lancia arriva prima della seconda mossa del nemico.", unlock: 1, end: 0.55, lunge: 200, hits: [hit(38, 30, { range: 64, arc: 0.7, knock: 220, stop: 0.14, shake: 6, impact: true })] }),
      spazzata: co(sweep, { name: "Spazzata di ritorno", desc: "Spazza tutti quelli vicini, critico.", unlock: 4, start: -0.3, end: 0.9, hits: [hit(30, 36, { range: 54, arc: 7, knock: 200, stop: 0.14, shake: 6, impact: true })] }),
    },
    dash: mv(thrust, { name: "Carica con la lancia", start: -0.06, end: 0.5, cancel: 0.15, speed: 1.35, lunge: 260, hits: [hit(16, 14, { range: 60, arc: 0.6, knock: 180, stop: 0.07, shake: 3 })] }),
    start: { combo: ["stoccata", "doppia", "spazzata", "lungo"], charged: "luce", counter: "ritorno" },
  },
  falce: {
    name: "Falce del Lattice", rig: "scythe", poise: 26, pose: { two: true }, hold: { sa: -1.1 }, desc: "Archi larghissimi: falcia i gruppi. Ogni colpo restituisce un po' di Etere in più.",
    dmg: 1.1, speed: 0.9, daze: 0.9, reach: 12, aether: 1.5, found: "Nel Pozzo",
    combo: {
      mietuta: mv(reap, { name: "Mietuta", desc: "Un arco ampio, all'indietro.", unlock: 1, start: -0.22, end: 0.95, cancel: 0.55, hits: [hit(16, 12, { range: 56, arc: 3.2, knock: 120, stop: 0.07, shake: 3 })] }),
      rovescio: mv(slash, { name: "Rovescio di falce", desc: "La lama torna indietro.", unlock: 1, end: 0.6, hits: [hit(12, 8, { range: 50, arc: 2, knock: 80 })] }),
      giro: mv(spin, { name: "Giro della falce", desc: "Tutto intorno.", unlock: 1, end: 0.7, hits: [hit(14, 10, { range: 54, arc: 7, knock: 130, stop: 0.07, shake: 3 })] }),
      uncino: mv(uppercut, { name: "Uncino", desc: "La punta della falce tira verso di te.", unlock: 1, end: 0.66, hits: [hit(11, 18, { range: 56, arc: 1.4, knock: -120, stop: 0.08, shake: 3 })] }),
      grande: mv(reap, { name: "Grande mietuta", desc: "Il giro completo, pesante.", unlock: 4, start: -0.22, end: 1.0, cancel: 0.6, heavy: true, hits: [hit(22, 16, { range: 62, arc: 7, knock: 180, stop: 0.1, shake: 5 })] }),
    },
    charged: {
      raccolto: ch(reap, { name: "Raccolto", desc: "Un arco a tutto campo con la portata della frusta.", unlock: 1, end: 1.0, hits: [hit(30, 24, { range: 90, arc: 7, knock: 200, stop: 0.12, shake: 6 })] }),
      danza: ch(spin, { name: "Danza della falce", desc: "Tre giri, sempre più larghi.", unlock: 4, end: 1.0, speed: 1.0, times: [0, 0.22, 0.44], hits: [0, 1, 2].map((i) => hit(14, 12, { range: 50 + i * 12, arc: 7, knock: i === 2 ? 200 : 50, stop: 0.05, shake: 2 })) }),
    },
    counter: {
      ritorno: co(reap, { name: "Falce di ritorno", desc: "Un arco critico intorno a te.", unlock: 1, end: 0.95, hits: [hit(36, 30, { range: 66, arc: 7, knock: 220, stop: 0.14, shake: 6, impact: true })] }),
      uncino: co(uppercut, { name: "Uncino critico", desc: "Tira il nemico verso di te, stordito.", unlock: 5, end: 0.66, hits: [hit(24, 60, { range: 60, arc: 1.4, knock: -160, stop: 0.16, shake: 5, impact: true })] }),
    },
    dash: mv(reap, { name: "Falciata in corsa", start: -0.08, end: 0.8, cancel: 0.3, speed: 1.4, lunge: 160, hits: [hit(16, 12, { range: 58, arc: 3, knock: 140, stop: 0.06, shake: 3 })] }),
    start: { combo: ["mietuta", "rovescio", "giro", "uncino"], charged: "raccolto", counter: "ritorno" },
  },
  martello: {
    name: "Martello dell'incudine", rig: "hammer", poise: 55, pose: { two: true }, hold: { sa: -2.3 }, desc: "Il più lento e il più pesante: ogni colpo è un'onda d'urto. Lo stordimento sale in fretta.",
    dmg: 1.5, speed: 0.75, daze: 1.8, reach: 4, found: "Nell'Arena, a ondate avanzate",
    combo: {
      incudine: mv(smash, { name: "Colpo d'incudine", desc: "Dall'alto, a terra.", unlock: 1, start: -0.26, end: 1.0, cancel: 0.65, heavy: true, slam: 70, hits: [hit(20, 26, { range: 54, arc: 1.2, knock: 180, stop: 0.12, shake: 6, impact: true })] }),
      spazzata: mv(slash, { name: "Spazzata", desc: "Di lato, con tutto il peso.", unlock: 1, end: 0.62, hits: [hit(13, 14, { range: 50, arc: 1.8, knock: 160, stop: 0.07, shake: 3 })] }),
      rotazione: mv(spin, { name: "Rotazione", desc: "Il martello gira intorno.", unlock: 1, end: 0.72, hits: [hit(15, 18, { range: 52, arc: 7, knock: 180, stop: 0.08, shake: 4 })] }),
      montante: mv(uppercut, { name: "Montante", desc: "Dal basso: stordisce tantissimo.", unlock: 1, end: 0.7, hits: [hit(10, 30, { range: 48, arc: 1.4, knock: 60, stop: 0.1, shake: 4 })] }),
      maglio: mv(cleave, { name: "Maglio", desc: "Due mani, dall'alto, devastante.", unlock: 4, start: -0.14, end: 1.1, cancel: 0.8, heavy: true, slam: 90, hits: [hit(28, 40, { range: 58, arc: 1.1, knock: 240, stop: 0.15, shake: 8, impact: true })] }),
    },
    charged: {
      terremoto: ch(smash, { name: "Terremoto", desc: "L'onda d'urto più grande che ci sia.", unlock: 1, end: 1.1, slam: 136, hits: [hit(36, 80, { range: 74, arc: 7, knock: 250, stop: 0.18, shake: 10, impact: true })] }),
      uragano: ch(spin, { name: "Uragano", desc: "Tre giri con il martello: chi è vicino vola via.", unlock: 4, end: 1.0, speed: 1.0, times: [0, 0.24, 0.48], hits: [0, 1, 2].map((i) => hit(15, 22, { range: 56, arc: 7, knock: i === 2 ? 280 : 60, stop: 0.06, shake: 3 })) }),
    },
    counter: {
      rintocco: co(smash, { name: "Rintocco", desc: "Il martello suona sul nemico: stordimento quasi pieno.", unlock: 1, end: 1.0, slam: 90, hits: [hit(36, 70, { range: 60, arc: 1.4, knock: 220, stop: 0.16, shake: 8, impact: true })] }),
      giro: co(spin, { name: "Giro dell'incudine", desc: "Un giro critico che spazza via.", unlock: 5, end: 0.72, hits: [hit(30, 46, { range: 60, arc: 7, knock: 260, stop: 0.14, shake: 6, impact: true })] }),
    },
    dash: mv(smash, { name: "Ariete", start: -0.1, end: 0.9, cancel: 0.5, speed: 1.4, lunge: 180, slam: 60, hits: [hit(18, 26, { range: 52, arc: 1.2, knock: 200, stop: 0.1, shake: 5 })] }),
    start: { combo: ["spazzata", "rotazione", "montante", "incudine"], charged: "terremoto", counter: "rintocco" },
  },
  staffa: {
    name: "Staffa d'etere", rig: "staff", poise: 10, hold: { sa: -1.25 }, desc: "Da lontano: dardi d'etere verso il mirino. Fragile da vicino: l'ultimo colpo della combo respinge.",
    dmg: 1, speed: 1, daze: 0.8, reach: 0, ranged: true, found: "Nel Pozzo",
    combo: {
      dardo: mv(thrust, { name: "Dardo", desc: "Un dardo d'etere dritto.", unlock: 1, end: 0.45, cancel: 0.1, speed: 1.4, sfx: 1, hits: [shot(11, 6, { speed: 380, vfx: "laser" })] }),
      doppio: mv(double, { name: "Doppio disco", desc: "Due dischi di luce rotanti, uno per mano.", unlock: 1, end: 0.55, sfx: 1, hits: [shot(8, 5, { speed: 340, vfx: "disc" }), shot(8, 5, { speed: 340, vfx: "disc" })] }),
      ventaglio: mv(thrust, { name: "Ventaglio", desc: "Tre gocce di plasma aperte a ventaglio.", unlock: 1, end: 0.55, sfx: 1, hits: [shot(8, 5, { n: 3, spread: 0.28, vfx: "plasma" })] }),
      onda: mv(spin, { name: "Onda d'asta", desc: "Un giro dell'asta che respinge chi è troppo vicino.", unlock: 1, end: 0.65, hits: [hit(10, 14, { range: 46, arc: 7, knock: 220, stop: 0.07, shake: 3 })] }),
      sfera: mv(thrust, { name: "Sfera lenta", desc: "Una sfera grossa e lenta che attraversa tutto.", unlock: 3, end: 0.7, cancel: 0.4, hits: [shot(16, 14, { speed: 180, size: 3, pierce: true, kind: "orb", range: 260, vfx: "orb" })] }),
      salva: mv(double, { name: "Salva di ghiaccio", desc: "Cinque lance di ghiaccio in fila.", unlock: 6, end: 0.8, cancel: 0.5, times: [0, 0.07, 0.14, 0.21, 0.28], hits: Array.from({ length: 5 }, () => shot(6, 3, { speed: 420, spread: 0.1, vfx: "ice" })) }),
    },
    charged: {
      raggio: ch(thrust, { name: "Raggio arcano", desc: "Un raggio dalla mano che trapassa tutta la sala, due volte.", unlock: 1, end: 0.9, noSwingFx: true, times: [0.1, 0.5],
        castFx: [{ mod: arcaneBeam, o: { palette: AETHER } }], hits: [0, 1].map(() => shot(18, 14, { speed: 900, pierce: true, kind: "beam", range: 190, invisible: true }, { impact: true, shake: 4, stop: 0.08 })) }),
      nova: ch(smash, { name: "Nova d'etere", desc: "Pianti la staffa: un'esplosione di rune intorno a te.", unlock: 4, end: 0.95, noSwingFx: true,
        castFx: [{ mod: manaBurst, o: { palette: AETHER }, self: true }], hits: [hit(24, 40, { range: 74, arc: 7, knock: 240, stop: 0.14, shake: 7, impact: true })] }),
    },
    counter: {
      esplosione: co(smash, { name: "Esplosione runica", desc: "Il colpo mancato ti carica: un cerchio di rune ed esplodi intorno a te.", unlock: 1, end: 0.9, noSwingFx: true,
        castFx: [{ mod: runeCircle, o: { palette: AETHER }, self: true, under: true }, { mod: manaBurst, o: { palette: AETHER }, self: true }], hits: [hit(30, 40, { range: 74, arc: 7, knock: 240, stop: 0.14, shake: 7, impact: true })] }),
      sciame: co(double, { name: "Pioggia di stelle", desc: "Stelle cadenti tutto intorno a te: critiche, su chiunque sia vicino.", unlock: 4, end: 0.8, noSwingFx: true,
        castFx: [{ mod: starFall, o: { palette: AETHER }, self: true }, { mod: magicCircle, o: { palette: AETHER }, self: true, under: true }], times: [0.35, 0.6, 0.85], hits: [0, 1, 2].map(() => hit(12, 10, { range: 64, arc: 7, knock: 60, stop: 0.04, shake: 3 })) }),
    },
    dash: mv(thrust, { name: "Dardo in corsa", start: -0.05, end: 0.4, cancel: 0.12, speed: 1.5, hits: [shot(12, 8, { n: 2, spread: 0.12, vfx: "laser" })] }),
    start: { combo: ["dardo", "doppio", "ventaglio", "onda"], charged: "raggio", counter: "esplosione" },
  },
  arco: {
    name: "Arco di Velgrim", rig: "bow", poise: 8, hold: { sa: 1.45 }, desc: "La portata più lunga: frecce veloci, la freccia caricata trapassa tutto. Nessuna difesa da vicino.",
    dmg: 1, speed: 1, daze: 0.7, reach: 0, ranged: true, found: "Nell'Arena",
    combo: {
      freccia: mv(null, { name: "Freccia", desc: "Una freccia, rapida.", unlock: 1, ...bowTrack(1), cancel: 0.1, speed: 1.3, sfx: 1, hits: [shot(12, 5, { kind: "arrow", speed: 460, range: 280 })] }),
      doppia: mv(null, { name: "Doppia freccia", desc: "Due frecce in un istante.", unlock: 1, ...bowTrack(2, 0.14), cancel: 0.2, speed: 1.3, sfx: 1, hits: [shot(9, 4, { kind: "arrow", speed: 460, range: 280 }), shot(9, 4, { kind: "arrow", speed: 460, range: 280 })] }),
      ventaglio: mv(null, { name: "Ventaglio", desc: "Tre frecce aperte.", unlock: 1, ...bowTrack(1, 0.16, 0.22), cancel: 0.15, speed: 1.2, sfx: 1, hits: [shot(9, 4, { kind: "arrow", n: 3, spread: 0.26, speed: 440, range: 240 })] }),
      pesante: mv(null, { name: "Freccia pesante", desc: "Tesa a fondo: trapassa il primo nemico.", unlock: 1, ...bowTrack(1, 0.16, 0.36), cancel: 0.2, speed: 1.2, sfx: 1, heavy: true, hits: [shot(20, 14, { kind: "arrow", speed: 520, range: 300, pierce: true, size: 2 }, { knock: 140, stop: 0.07, shake: 3 })] }),
      raffica: mv(null, { name: "Raffica", desc: "Quattro frecce di fila.", unlock: 4, ...bowTrack(4, 0.11), cancel: 0.4, speed: 1.25, sfx: 1, hits: Array.from({ length: 4 }, () => shot(7, 3, { kind: "arrow", speed: 480, range: 260, spread: 0.08 })) }),
    },
    charged: {
      perforante: ch(null, { name: "Freccia perforante", desc: "Attraversa tutta la sala e tutti quelli che incontra.", unlock: 1, ...bowTrack(1, 0.16, 0.12), hits: [shot(36, 24, { kind: "arrow", speed: 640, range: 380, pierce: true, size: 2 }, { impact: true, shake: 5, stop: 0.1, knock: 200 })] }),
      pioggia: ch(null, { name: "Pioggia", desc: "Sette frecce a ventaglio largo.", unlock: 4, ...bowTrack(1, 0.16, 0.12), hits: [shot(12, 8, { kind: "arrow", n: 7, spread: 0.18, speed: 480, range: 260 }, { shake: 4 })] }),
    },
    counter: {
      rapido: co(null, { name: "Tiro rapido", desc: "Tre frecce critiche in un battito.", unlock: 1, ...bowTrack(3, 0.08, 0.08), hits: [0, 1, 2].map(() => shot(14, 8, { kind: "arrow", speed: 520, range: 280 })) }),
      esplosiva: co(null, { name: "Freccia esplosiva", desc: "Una freccia che esplode sul primo nemico.", unlock: 4, ...bowTrack(1, 0.16, 0.1), hits: [shot(30, 34, { kind: "arrow", speed: 520, range: 280, blast: 44 }, { impact: true, shake: 6 })] }),
    },
    dash: mv(null, { name: "Tiro in corsa", ...bowTrack(1, 0.16, 0.06), cancel: 0.1, speed: 1.4, hits: [shot(12, 6, { kind: "arrow", n: 2, spread: 0.1, speed: 460 })] }),
    start: { combo: ["freccia", "doppia", "ventaglio", "pesante"], charged: "perforante", counter: "rapido" },
  },
};

// ---------------------------------------------------------------- build: every move with the weapon in hand
function build(id, d) {
  const make = (m) => {
    if (m.weapon === id) return m;
    const track = m.track ?? (m.mod ? trackFor(m.mod, d.rig, d.pose ?? {}) : null);
    return {
      ...m, weapon: id, track,
      times: m.times ?? m.mod?.act.hits.map((h) => h.t) ?? [0],
      speed: (m.speed ?? 1.25) * d.speed,
      hits: m.hits.map((h) => ({ ...h, dmg: h.dmg * d.dmg, daze: h.daze * d.daze, range: h.shot ? h.range : h.range + d.reach })),
    };
  };
  const table = (t) => Object.fromEntries(Object.entries(t).map(([k, m]) => [k, make(m)]));
  // the sword's moves are already built for the sword: keep them as they are
  if (id === "spada") return { id, ...d, combo: d.combo, charged: d.charged, counter: d.counter, dash: d.dash };
  return { id, ...d, combo: table(d.combo), charged: table(d.charged), counter: table(d.counter), dash: make(d.dash) };
}
export const WEAPONS = Object.fromEntries(Object.entries(DEFS).map(([id, d]) => [id, build(id, d)]));
export const WEAPON_IDS = Object.keys(WEAPONS);

// ---------------------------------------------------------------- the save: owned weapons, their levels and loadouts
/** A fresh record for a weapon just found. */
export const newWeapon = (id, level = 1) => ({ xp: 0, level, ...structuredClone(WEAPONS[id].start) });
/** The equipped weapon: { id, def, st } (st is the save record, always present). */
export function equipped(save, which = "main") {
  const id = save.equip?.[which] && save.weapons?.[save.equip[which]] ? save.equip[which] : which === "main" ? "spada" : null;
  if (!id) return null;
  save.weapons ??= {};
  save.weapons[id] ??= newWeapon(id);
  return { id, def: WEAPONS[id], st: save.weapons[id] };
}
/** Bring an old save up to date: the sword with the moves and loadout it had, equipped. */
export function migrateWeapons(save) {
  if (!save.weapons) {
    const lo = save.loadout ?? {};
    save.weapons = { spada: { xp: 0, level: Math.min(WEAPON_MAX, save.level ?? 1), combo: lo.combo ?? WEAPONS.spada.start.combo, charged: lo.charged ?? "squarcio", counter: lo.counter ?? "vortice" } };
  }
  save.equip ??= { main: "spada", alt: null };
  for (const st of Object.values(save.weapons)) { st.xp ??= 0; st.level ??= 1; }
  return save;
}
/** Weapons not owned yet, for drops. */
export const unowned = (save) => WEAPON_IDS.filter((id) => !save.weapons?.[id]);
