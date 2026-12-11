// Characters are pixelfx's 3D skeleton, recoloured per skin. yaw turns the whole body toward where it is aiming:
// down the screen it faces you, up the screen it shows its back. That is the 2.5D: one rig, every direction.
import { posed, DUMMY_PAL, hex } from "../../vendor/pixelfx/core/index.js";
import { addLight } from "../engine/renderer.js";

const N = (h) => hex(h) >>> 0;
const STEEL = { hi: "#ffffff", a: "#e8edf6", b: "#a4afc6", d: "#68748f", gold: "#ffd84a", goldD: "#b8862a", grip: "#7a3a2a", gripD: "#4a2018", wood: "#8a5a32", woodD: "#5a3820", dark: "#3a3448", darkD: "#262033", olive: "#58663f", oliveA: "#7d8c58", oliveD: "#3a4529" };

/**
 * A skin: { body: {A..J,k,m}, steel: {hi,a,b,d,...}, glow: hex, glowSteel: k, glowMark: k }
 * returns { map: Map<rigColor, color>, light: Map<color, [lightColor, k]> }
 */
export function makeSkin(s) {
  const map = new Map(), light = new Map();
  for (const [k, v] of Object.entries(DUMMY_PAL)) if (s.body[k]) map.set(N(v), N(s.body[k]));
  for (const [k, v] of Object.entries(STEEL)) if (s.steel?.[k]) map.set(N(v), N(s.steel[k]));
  const g = N(s.glow);
  if (s.glowMark) light.set(N(s.body.m), [g, s.glowMark]);
  if (s.glowSteel) for (const k of ["hi", "a", "b"]) if (s.steel?.[k]) light.set(N(s.steel[k]), [g, s.glowSteel * (k === "b" ? 1 : 0.6)]);
  return { map, light, glow: g, ink: N(s.body.k) };
}

export const SKINS = {
  wren: makeSkin({
    body: { k: "#0e0a18", A: "#f3ece0", B: "#c9c0d6", C: "#8f88ad", D: "#5a5478", E: "#1fbcaa", F: "#11857f", G: "#0b5258", J: "#073036", m: "#9ffbee" },
    steel: { hi: "#ffffff", a: "#9ffbee", b: "#3ff0d8", d: "#11857f", gold: "#f2b63d", goldD: "#9a6018", grip: "#2b2742", gripD: "#140f22" },
    glow: "#3ff0d8", glowSteel: 0.22, glowMark: 0.9,
  }),
  husk: makeSkin({
    body: { k: "#0b0815", A: "#6a5f80", B: "#4f4566", C: "#3a3350", D: "#28223a", E: "#c41a59", F: "#850f3e", G: "#4a0c27", J: "#1e0612", m: "#ff86ad" },
    steel: { hi: "#ffd0df", a: "#ff86ad", b: "#ff3d7f", d: "#850f3e", dark: "#38334f", darkD: "#1c1730", gold: "#ff3d7f", goldD: "#850f3e" },
    glow: "#ff3d7f", glowSteel: 0.18, glowMark: 0.9,
  }),
  lancer: makeSkin({
    body: { k: "#0b0815", A: "#8c86ad", B: "#635e83", C: "#4a4566", D: "#2b2742", E: "#ff3d7f", F: "#c41a59", G: "#4a0c27", J: "#1e0612", m: "#ffd0df" },
    steel: { hi: "#ffffff", a: "#ffd0df", b: "#ff86ad", d: "#c41a59", wood: "#38334f", woodD: "#1c1730", goldD: "#ff3d7f" },
    glow: "#ff3d7f", glowSteel: 0.2, glowMark: 1,
  }),
  gunner: makeSkin({
    body: { k: "#0b0815", A: "#4a4566", B: "#38334f", C: "#2b2742", D: "#1c1730", E: "#d08e24", F: "#9a6018", G: "#5c3510", J: "#2a1606", m: "#ff3d7f" },
    steel: { hi: "#fff3c9", a: "#ddd8ea", b: "#8c86ad", d: "#4a4566", dark: "#2b2742", darkD: "#140f22", gold: "#f2b63d", goldD: "#9a6018" },
    glow: "#ff3d7f", glowSteel: 0, glowMark: 1,
  }),
  warden: makeSkin({
    body: { k: "#07050d", A: "#ddd8ea", B: "#8c86ad", C: "#4a4566", D: "#242039", E: "#f2b63d", F: "#9a6018", G: "#5c3510", J: "#2a1606", m: "#ff3d7f" },
    steel: { hi: "#ffffff", a: "#ffd0df", b: "#ff3d7f", d: "#850f3e", gold: "#f2b63d", goldD: "#9a6018", grip: "#140f22", gripD: "#0b0815" },
    glow: "#ff3d7f", glowSteel: 0.3, glowMark: 1.2,
  }),
};

const WHITE = N("#ffffff");
const grid = new Uint8Array(160 * 160);

/**
 * Draw a posed body with its feet at (x, y) in world space.
 * opts: { flash 0..1 (white), outline: color, outlineK (light strength), alpha, tint: [color, k], scale }
 */
export function drawBody(rd, pose, x, y, skin, opts = {}) {
  const r = posed(pose), n = r.n, X = Math.round(x), Y = Math.round(y);
  const flash = opts.flash ?? 0, alpha = opts.alpha ?? 1;
  const { map, light } = skin;
  for (let i = 0; i < n; i++) {
    const px = X + r.xs[i], py = Y + r.ys[i];
    let c = r.color[i] >>> 0;
    const l = light.get(map.get(c) ?? c);
    c = map.get(c) ?? c;
    if (flash > 0 && flash > ((px * 7 + py * 3) % 5) / 5) c = WHITE;
    else if (opts.tint) c = mixC(c, opts.tint[0], opts.tint[1]);
    rd.put(px, py, c, alpha);
    if (l && alpha > 0.5) rd.light(px, py, l[0], l[1]);
  }
  if (opts.outline) {
    // a 1 px rim of light around the silhouette: the telegraph
    const ox = X - 80, oy = Y - 110;
    grid.fill(0);
    for (let i = 0; i < n; i++) {
      const gx = r.xs[i] + 80, gy = r.ys[i] + 110;
      if (gx > 0 && gy > 0 && gx < 159 && gy < 159) grid[gy * 160 + gx] = 1;
    }
    const k = opts.outlineK ?? 1;
    for (let gy = 1; gy < 159; gy++)
      for (let gx = 1; gx < 159; gx++) {
        if (grid[gy * 160 + gx]) continue;
        if (grid[gy * 160 + gx - 1] || grid[gy * 160 + gx + 1] || grid[(gy - 1) * 160 + gx] || grid[(gy + 1) * 160 + gx]) {
          rd.put(ox + gx, oy + gy, opts.outline);
          rd.light(ox + gx, oy + gy, opts.outline, k);
        }
      }
  }
  return r;
}

/** After-images: light only, so they brighten what is behind and never muddy it. */
export function drawGhost(rd, pose, x, y, color, k) {
  const r = posed(pose), X = Math.round(x), Y = Math.round(y);
  for (let i = 0; i < r.n; i++) rd.light(X + r.xs[i], Y + r.ys[i], color, k);
}

export function mixC(a, b, t) {
  const r = (a & 255) + ((b & 255) - (a & 255)) * t, g = ((a >>> 8) & 255) + (((b >>> 8) & 255) - ((a >>> 8) & 255)) * t, bl = ((a >>> 16) & 255) + (((b >>> 16) & 255) - ((a >>> 16) & 255)) * t;
  return ((255 << 24) | ((bl & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;
}
export { addLight };
