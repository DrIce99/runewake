// Wren's look as data: one base colour per region, shaded automatically into a 4-tone pixel-art ramp
// (light warms toward gold, shadow cools toward violet). The skin editor writes this; the game reads it.
import { makeOutfit } from "./body.js";
import { hex } from "../../vendor/pixelfx/core/index.js";

const N = (h) => hex(h) >>> 0;

export const SKIN_KEY = "runewake-skin-v1";

export const REGIONS = [
  ["hair", "Capelli"], ["skin", "Pelle"], ["eyes", "Occhi"],
  ["coat", "Cappotto"], ["belt", "Fascia"], ["bracer", "Bracciali"], ["glove", "Guanti"], ["legs", "Pantaloni"], ["boots", "Stivali"],
  ["blade", "Lama"], ["guard", "Elsa"], ["grip", "Impugnatura"], ["glow", "Bagliore"],
  ["scarf", "Sciarpa"], ["tails", "Falde del cappotto"], ["trim", "Orlo delle falde"],
];
// Body build: multipliers of the stock figure (limb thickness, not length: the moves still land where they should).
// [key, label, min, max, step]
export const BUILD = [
  ["head", "Testa", 0.8, 1.3, 0.05], ["hair", "Volume capelli", 0.9, 1.35, 0.05], ["neck", "Collo", 0.7, 1.3, 0.05],
  ["shoulders", "Spalle", 0.8, 1.25, 0.05], ["chest", "Torace", 0.8, 1.25, 0.05], ["bust", "Seno", 0, 1, 0.05],
  ["waist", "Vita", 0.75, 1.25, 0.05], ["hips", "Fianchi", 0.8, 1.3, 0.05], ["arms", "Braccia", 0.75, 1.35, 0.05], ["legs", "Gambe", 0.75, 1.35, 0.05],
];
// The face: eye style, how many rows of fringe cover the brow, small extras.
export const EYE_STYLES = [["anime", "Anime"], ["dot", "Punto"], ["narrow", "Sottili"]];

// ---------------------------------------------------------------- colour
export function hexToHsl(hex) {
  const n = parseInt(hex.slice(1), 16), r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l * 100];
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s * 100, l * 100];
}
export function hslToHex(h, s, l) {
  h = ((h % 360) + 360) % 360; s = Math.max(0, Math.min(100, s)) / 100; l = Math.max(0, Math.min(100, l)) / 100;
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return "#" + [f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, "0")).join("");
}
const towards = (h, target, amount) => { let d = target - h; while (d > 180) d -= 360; while (d < -180) d += 360; return h + Math.sign(d) * Math.min(Math.abs(d), amount); };
/** One colour in, four tones out: lit, base, shadow, deep shadow. */
export function autoRamp(base) {
  const [h, s, l] = hexToHsl(base);
  return [
    hslToHex(towards(h, 50, 10), s * 0.95, l + 13),
    base,
    // dark colours keep some of their hue in the shadows instead of collapsing into black
    hslToHex(towards(h, 255, 12), Math.min(100, s * 1.05), Math.max(l - 14, l * 0.62)),
    hslToHex(towards(h, 260, 22), Math.min(100, s * 1.1), Math.max(l - 27, l * 0.36)),
  ];
}

// ---------------------------------------------------------------- the default: Wren as designed
export const DEFAULT_SKIN = {
  version: 2, name: "Wren",
  colors: {
    hair: "#a9cfd0", skin: "#d9a88f", eyes: "#3ff0d8", coat: "#cfc2b2", belt: "#d08e24", bracer: "#3ff0d8", glove: "#38334f",
    legs: "#38334f", boots: "#5e3b31", blade: "#3ff0d8", guard: "#f2b63d", grip: "#2b2742", glow: "#3ff0d8",
    scarf: "#3ff0d8", tails: "#cfc2b2", trim: "#f2b63d",
  },
  // hand-tuned tones that differ from the automatic ramp (region -> 4 colours)
  ramps: {
    hair: ["#e6f4f2", "#a9cfd0", "#6a93a0", "#3b5468"], skin: ["#f4d6c2", "#d9a88f", "#a8735f", "#6e4a45"],
    coat: ["#efe6d8", "#cfc2b2", "#9d8f86", "#5e5466"], belt: ["#f2b63d", "#d08e24", "#9a6018", "#5c3510"],
    bracer: ["#9ffbee", "#3ff0d8", "#11857f", "#0b5258"], glove: ["#4a4566", "#38334f", "#2b2742", "#1c1730"],
    legs: ["#4a4566", "#38334f", "#2b2742", "#1c1730"], boots: ["#7a4f3c", "#5e3b31", "#452a26", "#2e1b1c"],
    blade: ["#9ffbee", "#3ff0d8", "#11857f", "#0b5258"],
  },
  parts: { scarf: 8, hair: 6, tails: 6 },
  body: { head: 1.2, hair: 1.1, neck: 0.9, shoulders: 0.95, chest: 0.95, bust: 0.35, waist: 0.9, hips: 1.05, arms: 0.95, legs: 1 },
  face: { eyes: "anime", fringe: 1, blush: false, mouth: false, shine: true },
};

export const rampOf = (skin, region) => skin.ramps?.[region] ?? autoRamp(skin.colors[region] ?? DEFAULT_SKIN.colors[region]);

/** Fill in anything missing (old files, hand-edited JSON) from the default. */
export function normalizeSkin(s) {
  const d = DEFAULT_SKIN;
  return {
    version: 2, name: String(s?.name ?? d.name).slice(0, 24),
    colors: { ...d.colors, ...(s?.colors ?? {}) },
    ramps: s?.ramps ? { ...s.ramps } : {},
    parts: { ...d.parts, ...(s?.parts ?? {}) },
    // the weapon is no longer part of the look (old files may still carry one: it's dropped)
    body: Object.fromEntries(BUILD.map(([k, , lo, hi]) => { const v = Number(s?.body?.[k] ?? d.body[k]); return [k, Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d.body[k]]; })),
    face: {
      eyes: EYE_STYLES.some(([e]) => e === s?.face?.eyes) ? s.face.eyes : d.face.eyes,
      fringe: Math.max(0, Math.min(2, Math.round(Number(s?.face?.fringe ?? d.face.fringe)) || 0)),
      blush: !!(s?.face?.blush ?? d.face.blush), mouth: !!(s?.face?.mouth ?? d.face.mouth), shine: !!(s?.face?.shine ?? d.face.shine),
    },
  };
}
export function loadSkin() {
  try { const raw = localStorage.getItem(SKIN_KEY); return raw ? normalizeSkin(JSON.parse(raw)) : structuredClone(DEFAULT_SKIN); } catch { return structuredClone(DEFAULT_SKIN); }
}
export function saveSkin(skin) { try { localStorage.setItem(SKIN_KEY, JSON.stringify(skin)); return true; } catch { return false; } }

/** The outfit the renderer draws, built from a skin. */
export function outfitFromSkin(skin) {
  const r = (k) => rampOf(skin, k), blade = r("blade"), guard = r("guard"), grip = r("grip");
  return makeOutfit({
    ink: "#0e0a18",
    regions: { hair: r("hair"), skin: r("skin"), coat: r("coat"), belt: r("belt"), bracer: r("bracer"), glove: r("glove"), legs: r("legs"), boots: r("boots") },
    mark: blade[0], eyes: skin.colors.eyes, glow: skin.colors.glow,
    steel: { hi: "#ffffff", a: blade[0], b: blade[1], d: blade[2], gold: guard[1], goldD: guard[2], grip: grip[1], gripD: grip[3], wood: grip[1], woodD: grip[3], dark: blade[2], darkD: blade[3] },
    glowSteel: 0.22, face: skin.face,
  });
}

/** Colour functions for the chains (scarf, ponytail, coat tails). */
export function chainColors(skin) {
  const num = (a) => a.map(N);
  const sc = num(rampOf(skin, "scarf")), hair = num(rampOf(skin, "hair")), tails = num(rampOf(skin, "tails")), trim = num(rampOf(skin, "trim")), glow = num(autoRamp(skin.colors.glow));
  return {
    scarf: (i) => [i < 2 ? sc[0] : i < 5 ? sc[1] : sc[2], i < 5 ? sc[2] : sc[3]],
    hair: (i, n) => (i < n - 2 ? [hair[1], hair[2]] : [glow[1], glow[2]]),
    tailN: (i, n) => (i === n - 2 ? [trim[1], trim[2]] : [tails[0], tails[2]]),
    tailF: (i, n) => (i === n - 2 ? [trim[2], trim[3]] : [tails[1], tails[3]]),
    glow: glow[2], scarfGlow: sc[2],
  };
}
