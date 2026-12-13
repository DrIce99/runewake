// Characters are pixelfx's 3D skeleton, recoloured per skin. yaw turns the whole body toward where it is aiming:
// down the screen it faces you, up the screen it shows its back. That is the 2.5D: one rig, every direction.
import { posed, DUMMY_PAL, hex, setWeaponOblique } from "../../vendor/pixelfx/core/index.js";
// the camera looks down at the floor: weapons pointing at it slide down the screen instead of vanishing
setWeaponOblique(0.6);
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

// ------------------------------------------------------------ outfits: dress the rig part by part
// part ids from pixelfx's rig (see the Runewake patch in vendor/pixelfx/core/rig.js)
const REGION = { 1: "coat", 2: "belt", 3: "coat", 4: "skin", 5: "hair", 6: "skin", 7: "coat", 8: "coat", 9: "bracer", 10: "glove", 11: "coat", 12: "coat", 13: "bracer", 14: "glove", 15: "legs", 16: "legs", 17: "boots", 18: "boots", 19: "legs", 20: "legs", 21: "boots", 22: "boots" };
/**
 * An outfit: { ink, regions: { hair, skin, coat, belt, bracer, glove, legs, boots } as 4-tone ramps (lit .. dark),
 * mark, eyes, steel (weapon recolour), glow, glowSteel }
 */
export function makeOutfit(o) {
  const regions = Object.fromEntries(Object.entries(o.regions).map(([k, v]) => [k, v.map(N)]));
  const steel = makeSkin({ body: { k: o.ink, m: o.mark }, steel: o.steel, glow: o.glow, glowSteel: o.glowSteel, glowMark: 1 });
  return { outfit: true, regions, ink: N(o.ink), mark: N(o.mark), eyes: N(o.eyes), glow: N(o.glow), eyeGlow: o.eyeGlow ? N(o.eyeGlow) : null, glowRegions: o.glowRegions ?? ["bracer"], face: o.face ?? null, map: steel.map, light: steel.light };
}

export const WREN = makeOutfit({
  ink: "#0e0a18",
  regions: {
    hair: ["#e6f4f2", "#a9cfd0", "#6a93a0", "#3b5468"],   // silver with a cold aether cast
    skin: ["#f4d6c2", "#d9a88f", "#a8735f", "#6e4a45"],
    coat: ["#efe6d8", "#cfc2b2", "#9d8f86", "#5e5466"],   // a long bone-white runist coat
    belt: ["#f2b63d", "#d08e24", "#9a6018", "#5c3510"],   // seal-gold sash
    bracer: ["#9ffbee", "#3ff0d8", "#11857f", "#0b5258"], // aether bracers: the cyber half
    glove: ["#4a4566", "#38334f", "#2b2742", "#1c1730"],
    legs: ["#4a4566", "#38334f", "#2b2742", "#1c1730"],
    boots: ["#7a4f3c", "#5e3b31", "#452a26", "#2e1b1c"],
  },
  mark: "#9ffbee", eyes: "#3ff0d8", glow: "#3ff0d8",
  steel: { hi: "#ffffff", a: "#9ffbee", b: "#3ff0d8", d: "#11857f", gold: "#f2b63d", goldD: "#9a6018", grip: "#2b2742", gripD: "#140f22" },
  glowSteel: 0.22,
});

/** Where the eyes go on a posed face: two on the row under the brow when she faces us, one in profile. */
function eyesOf(r) {
  if (r._eyes) return r._eyes;
  let fy0 = 1e9, hy0 = 1e9;
  for (let i = 0; i < r.n; i++) {
    if (r.part[i] === 6 && !r.ink[i]) fy0 = Math.min(fy0, r.ys[i]);
    if (r.part[i] === 5 && !r.ink[i]) hy0 = Math.min(hy0, r.ys[i]);
  }
  const rows = new Map();
  for (let i = 0; i < r.n; i++) if (r.part[i] === 6 && !r.ink[i]) { const y = r.ys[i]; if (!rows.has(y)) rows.set(y, []); rows.get(y).push(r.xs[i]); }
  for (const v of rows.values()) v.sort((a, b) => a - b);
  const row = rows.get(fy0 + 2) ?? [];
  let eyes = [];
  if (row.length >= 5) eyes = [row[Math.floor(row.length * 0.25)], row[Math.ceil(row.length * 0.7)]];
  else if (row.length >= 3) eyes = [row[row.length - 2]];
  r._eyes = { y: fy0 + 2, xs: eyes, top: fy0, headTop: hy0, rows, row };
  return r._eyes;
}

/**
 * The face drawn over the face part, as a map "x,y" -> what goes there: fringe rows, eyes (dot, anime, narrow),
 * lashes, glint, blush, mouth. Cached per posed figure and face style.
 */
const FACE_DEFAULT = { eyes: "dot", fringe: 1, blush: false, mouth: false, shine: false }; // townsfolk and enemies: as before
function faceOf(r, f) {
  const key = f.eyes + f.fringe + (f.blush ? "b" : "") + (f.mouth ? "m" : "");
  r._face ??= new Map();
  let m = r._face.get(key);
  if (m) return m;
  m = new Map();
  const ey = eyesOf(r), has = (x, y) => ey.rows.get(y)?.includes(x);
  for (let k = 0; k < f.fringe; k++) for (const x of ey.rows.get(ey.top + k) ?? []) m.set(x + "," + (ey.top + k), "hair");
  const y = ey.y, xs = ey.xs, row = ey.row;
  // two eyes can be two pixels wide only if there's a gap of skin left between them
  const wide = f.eyes === "anime" && xs.length === 2 && xs[1] - xs[0] >= 4;
  xs.forEach((x, n) => {
    const out = xs.length === 2 ? (n === 0 ? -1 : 1) : 1; // which way is the outer corner
    if (f.eyes === "dot") { m.set(x + "," + y, "iris"); return; }
    if (f.eyes === "narrow") { m.set(x + "," + y, "iris"); if (has(x + out, y)) m.set(x + out + "," + y, "lash"); return; }
    // anime: a lash line on top, a tall iris that darkens at the bottom, a glint on the inner corner
    const px = wide ? [x, x - out] : [x];
    for (const X of px) {
      if (has(X, y - 1) || f.fringe >= 2) m.set(X + "," + (y - 1), "lash");
      m.set(X + "," + y, "iris");
      if (has(X, y + 1)) m.set(X + "," + (y + 1), "irisD");
    }
    if (has(x + out, y - 1)) m.set(x + out + "," + (y - 1), "lash"); // the flick at the outer corner
    if (wide) m.set(x - out + "," + y, "glint");
    else if (f.fringe < 2) m.set(x + "," + (y - 1), "lash");
  });
  if (f.blush && xs.length)
    for (const x of xs.length === 2 ? [xs[0] - 1, xs[1] + 1] : [xs[0] + 1]) {
      const by = has(x, y + 1) && !m.has(x + "," + (y + 1)) ? y + 1 : y + 2;
      if (has(x, by) && !m.has(x + "," + by)) m.set(x + "," + by, "blush");
    }
  if (f.mouth && row.length) {
    const mx = xs.length === 2 ? Math.round((xs[0] + xs[1]) / 2) : xs.length ? xs[0] - 1 : row[row.length >> 1];
    const my = y + (has(mx, y + 3) ? 3 : 2);
    if (has(mx, my)) m.set(mx + "," + my, "mouth");
  }
  r._face.set(key, m);
  return m;
}
const mixN = (a, b, k) => {
  const ch = (s) => [(s >> 16) & 255, (s >> 8) & 255, s & 255], A = ch(a), B = ch(b);
  return (Math.round(A[0] + (B[0] - A[0]) * k) << 16) | (Math.round(A[1] + (B[1] - A[1]) * k) << 8) | Math.round(A[2] + (B[2] - A[2]) * k);
};

/** The colour (and glow) of one posed pixel in an outfit. */
export function outfitPixel(r, i, o) {
  const ey = eyesOf(r), part = r.part[i], tone = r.tone[i];
  if (r.ink[i]) return [o.ink, null];
  if (tone === 9 || part >= 23) { const raw = r.color[i] >>> 0, c = o.map.get(raw) ?? raw; return [c, o.light.get(c) ?? null]; }
  if (tone === 7) return [o.mark, [o.glow, 0.9]];
  let reg = REGION[part] ?? "coat";
  const face = o.face ?? FACE_DEFAULT;
  const feat = part === 6 ? faceOf(r, face).get(r.xs[i] + "," + r.ys[i]) : null;
  if (feat === "hair") reg = "hair";
  const ramp = o.regions[reg];
  let c = tone === 8 ? ramp[3] : ramp[Math.min(3, tone)], l = null;
  if (o.glowRegions?.includes(reg) && tone < 2) l = [o.glow, 0.25];
  // anime shine: a band of light across the hair, two rows under the top of the head
  if (reg === "hair" && part === 5 && face.shine && tone <= 1 && r.ys[i] === ey.headTop + 2) c = mixN(ramp[0], WHITE, 0.45);
  if (feat === "iris") { c = o.eyes; l = [o.eyeGlow ?? o.glow, 0.7]; }
  else if (feat === "irisD") { c = mixN(o.eyes, o.ink, 0.5); l = [o.eyeGlow ?? o.glow, 0.3]; }
  else if (feat === "lash") c = o.ink;
  else if (feat === "glint") c = WHITE;
  else if (feat === "blush") c = mixN(c, 0xff6f8f, 0.45);
  else if (feat === "mouth") c = mixN(ramp[2], o.ink, 0.25);
  return [c, l];
}

function drawOutfit(rd, r, X, Y, o, opts) {
  const flash = opts.flash ?? 0, alpha = opts.alpha ?? 1;
  for (let i = 0; i < r.n; i++) {
    const px = X + r.xs[i], py = Y + r.ys[i];
    let [c, l] = outfitPixel(r, i, o);
    if (flash > 0 && flash > ((px * 7 + py * 3) % 5) / 5) c = WHITE;
    else if (opts.tint) c = mixC(c, opts.tint[0], opts.tint[1]);
    rd.put(px, py, c, alpha, depthBias(r.zs[i]));
    if (l && alpha > 0.5) rd.light(px, py, l[0], l[1]);
  }
}
/** How much nearer the camera a body pixel is than its feet: the rig's own depth, softened. */
const depthBias = (z) => Math.max(-2, Math.min(10, z * 0.35));

const WHITE = N("#ffffff");
const grid = new Uint8Array(160 * 160);

/**
 * Draw a posed body with its feet at (x, y) in world space.
 * opts: { flash 0..1 (white), outline: color, outlineK (light strength), alpha, tint: [color, k], scale }
 */
/**
 * Third person: how far the camera has turned from the 3/4 view (which looks north). Every figure is drawn turned
 * by the opposite, so it shows the side the camera sees: run away from the camera and you see her back.
 */
let viewYaw = 0;
export function setViewYaw(v) { viewYaw = v; }
export function drawBody(rd, pose, x, y, skin, opts = {}) {
  if (viewYaw) pose = { ...pose, yaw: (pose.yaw ?? 0) + viewYaw };
  const r = posed(pose), n = r.n, X = Math.round(x), Y = Math.round(y);
  const flash = opts.flash ?? 0, alpha = opts.alpha ?? 1;
  const { map, light } = skin;
  if (skin.outfit) drawOutfit(rd, r, X, Y, skin, opts);
  else for (let i = 0; i < n; i++) {
    const px = X + r.xs[i], py = Y + r.ys[i];
    let c = r.color[i] >>> 0;
    const l = light.get(map.get(c) ?? c);
    c = map.get(c) ?? c;
    if (flash > 0 && flash > ((px * 7 + py * 3) % 5) / 5) c = WHITE;
    else if (opts.tint) c = mixC(c, opts.tint[0], opts.tint[1]);
    rd.put(px, py, c, alpha, depthBias(r.zs[i]));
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
          rd.put(ox + gx, oy + gy, opts.outline, 1, 1);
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

/** A verlet chain hanging from an anchor: scarves, hair, coat tails. World coordinates, fixed 60 Hz step. */
export class Chain {
  constructor(n, seg, { gravity = 26, drag = 0.86, width = 1, colors, glow = null, glowFrom = 99 } = {}) {
    Object.assign(this, { n, seg, gravity, drag, width, colors, glow, glowFrom, pts: null });
    // its own wind: a random phase, and a sway that slows as the chain gets longer (like a pendulum, ~1/sqrt(length)),
    // with a slight random detune, so scarf, ponytail and coat tails never swing in step
    const L = Math.max(4, n * seg);
    this.freq = 3.4 * Math.sqrt(14 / L) * (0.88 + Math.random() * 0.24);
    this.phase = Math.random() * Math.PI * 2;
    this.phase2 = Math.random() * Math.PI * 2;
  }
  /** The gust on this chain at time t, -1..1: two detuned sines, so the pattern doesn't loop visibly. */
  gust(t, i = 0) {
    const a = this.freq * t + this.phase - i * 0.45;
    return Math.sin(a) * 0.75 + Math.sin(a * 1.73 + this.phase2) * 0.25;
  }
  /** Move the chain: anchored at (ax, ay), pushed by a steady wind plus, if t is given, its own gust of strength gustK. */
  step(ax, ay, windX, floorY, t = null, gustK = 0) {
    if (!this.pts) this.pts = Array.from({ length: this.n }, (_, i) => ({ x: ax, y: ay + i * this.seg, px: ax, py: ay + i * this.seg }));
    const s = this.pts, dt = 1 / 60;
    s[0].x = ax; s[0].y = ay;
    for (let i = 1; i < s.length; i++) {
      const p = s[i], vx = (p.x - p.px) * this.drag, vy = (p.y - p.py) * this.drag;
      p.px = p.x; p.py = p.y;
      // the gust travels down the chain: the tip answers a little after the root
      p.x += vx + (windX + (t === null ? 0 : gustK * this.gust(t, i))) * dt * 2;
      p.y += vy + this.gravity * dt * dt * 60;
    }
    for (let it = 0; it < 3; it++)
      for (let i = 1; i < s.length; i++) {
        const a = s[i - 1], b = s[i], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, k = (d - this.seg) / d;
        if (i > 1) { a.x += dx * k * 0.5; a.y += dy * k * 0.5; b.x -= dx * k * 0.5; b.y -= dy * k * 0.5; }
        else { b.x -= dx * k; b.y -= dy * k; }
      }
    for (const p of s) p.y = Math.min(p.y, floorY);
  }
  /** Snap the chain to a new anchor (after a teleport). */
  reset() { this.pts = null; }
  draw(rd, bias = 0) {
    const s = this.pts;
    if (!s) return;
    for (let i = 0; i < s.length - 1; i++) {
      const a = s[i], b = s[i + 1], n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)) + 1, [c, edge] = this.colors(i, s.length);
      for (let k = 0; k <= n; k++) {
        const x = a.x + ((b.x - a.x) * k) / n, y = a.y + ((b.y - a.y) * k) / n;
        for (let w = 0; w < this.width; w++) rd.put(x + w, y, c, 1, bias);
        rd.put(x, y + 1, edge, 1, bias); rd.put(x + this.width - 1, y + 1, edge, 1, bias);
        if (this.glow && i >= this.glowFrom) rd.light(x, y, this.glow, 0.35);
      }
    }
  }
}

// ------------------------------------------------------------ the Hexborn and the people of Velgrim
const R4 = (a, b, c, d) => [a, b, c, d];
const DARK = R4("#38334f", "#2b2742", "#1c1730", "#140f22");
const HEX = R4("#ff86ad", "#ff3d7f", "#c41a59", "#850f3e");
const HEXDARK = R4("#c41a59", "#850f3e", "#4a0c27", "#1e0612");
const MASK = R4("#2b2742", "#1c1730", "#140f22", "#0b0815");
const SKIN = R4("#f4d6c2", "#d9a88f", "#a8735f", "#6e4a45");
const hexSteel = { hi: "#ffd0df", a: "#ff86ad", b: "#ff3d7f", d: "#850f3e", dark: "#38334f", darkD: "#1c1730", gold: "#ff3d7f", goldD: "#850f3e", wood: "#38334f", woodD: "#1c1730", grip: "#140f22", gripD: "#0b0815" };
const hexOutfit = (o) => makeOutfit({ ink: "#0b0815", mark: "#ff86ad", eyes: "#ff3d7f", glow: "#ff3d7f", glowRegions: ["bracer"], steel: hexSteel, glowSteel: 0.18, ...o });

export const OUTFITS = {
  // a cowled construct: mask for a face, hex veins in the arms
  husk: hexOutfit({ regions: { hair: R4("#6b4670", "#4e3254", "#36223b", "#22152a"), skin: MASK, coat: R4("#5a3a5e", "#432a48", "#2e1c33", "#1e1224"), belt: HEXDARK, bracer: HEX, glove: DARK, legs: DARK, boots: MASK } }),
  // a helmed spear-bearer in grey plate
  lancer: hexOutfit({ regions: { hair: R4("#b6b1cd", "#8c86ad", "#635e83", "#38334f"), skin: MASK, coat: R4("#8c86ad", "#635e83", "#4a4566", "#2b2742"), belt: HEX, bracer: HEXDARK, glove: DARK, legs: DARK, boots: R4("#635e83", "#4a4566", "#2b2742", "#1c1730") } }),
  // a hooded marksman in old leather
  gunner: hexOutfit({ steel: { hi: "#fff3c9", a: "#ddd8ea", b: "#8c86ad", d: "#4a4566", dark: "#2b2742", darkD: "#140f22", gold: "#f2b63d", goldD: "#9a6018" }, glowSteel: 0,
    regions: { hair: R4("#9a6018", "#5c3510", "#3a2410", "#2a1606"), skin: MASK, coat: R4("#7a4f3c", "#5e3b31", "#452a26", "#2e1b1c"), belt: R4("#f2b63d", "#d08e24", "#9a6018", "#5c3510"), bracer: HEX, glove: DARK, legs: DARK, boots: MASK } }),
  // the Seer: a long hooded robe, hex runes stitched down the front, a staff of dark crystal
  mistico: hexOutfit({ steel: { ...hexSteel, dark: "#2b2742", darkD: "#140f22" }, glowSteel: 0.35, glowRegions: ["bracer", "belt"],
    regions: { hair: R4("#4a4566", "#38334f", "#2b2742", "#1c1730"), skin: MASK, coat: R4("#38334f", "#2b2742", "#1c1730", "#140f22"), belt: HEX, bracer: HEX, glove: DARK, legs: R4("#2b2742", "#1c1730", "#140f22", "#0b0815"), boots: DARK } }),
  // the Warden: gold-crowned bone armour, older than the city
  warden: hexOutfit({ steel: { ...hexSteel, gold: "#f2b63d", goldD: "#9a6018" }, glowSteel: 0.3, glowRegions: ["bracer", "belt"],
    regions: { hair: R4("#ffd97a", "#f2b63d", "#9a6018", "#5c3510"), skin: MASK, coat: R4("#efe6d8", "#cfc2b2", "#9d8f86", "#5e5466"), belt: HEX, bracer: R4("#ffd97a", "#f2b63d", "#9a6018", "#5c3510"), glove: DARK, legs: R4("#4a4566", "#38334f", "#2b2742", "#1c1730"), boots: R4("#d08e24", "#9a6018", "#5c3510", "#2a1606") } }),
};

const townOutfit = (regions, extra = {}) => makeOutfit({ ink: "#0e0a18", mark: "#cfc2b2", eyes: "#140f22", glow: "#3ff0d8", glowRegions: [], steel: { wood: "#7a4f3c", woodD: "#452a26", hi: "#ffffff", a: "#ddd8ea", b: "#8c86ad", d: "#4a4566" }, glowSteel: 0, regions: { skin: SKIN, glove: DARK, legs: DARK, boots: R4("#7a4f3c", "#5e3b31", "#452a26", "#2e1b1c"), ...regions }, ...extra });
export const TOWNSFOLK = {
  mira: townOutfit({ hair: R4("#d0705e", "#a24a40", "#6e3034", "#3e1c24"), coat: R4("#4a4566", "#38334f", "#2b2742", "#1c1730"), belt: R4("#f2b63d", "#d08e24", "#9a6018", "#5c3510"), bracer: R4("#f2b63d", "#d08e24", "#9a6018", "#5c3510") }, { glowRegions: [] }),
  ottone: townOutfit({ hair: R4("#efe6d8", "#cfc2b2", "#a8998a", "#7a6e62"), skin: R4("#d9b49e", "#b88a74", "#8a5e50", "#5e3e3a"), coat: R4("#97684c", "#7a4f3c", "#5e3b31", "#2e1b1c"), belt: DARK, bracer: R4("#7a4f3c", "#5e3b31", "#452a26", "#2e1b1c") }),
  lume: townOutfit({ hair: R4("#38334f", "#2b2742", "#1c1730", "#140f22"), coat: R4("#1fbcaa", "#11857f", "#0b5258", "#073036"), belt: R4("#efe6d8", "#cfc2b2", "#9d8f86", "#5e5466"), bracer: R4("#9ffbee", "#3ff0d8", "#11857f", "#0b5258") }, { glowRegions: ["bracer"] }),
  sera: townOutfit({ hair: R4("#ffd97a", "#f2b63d", "#d08e24", "#9a6018"), coat: R4("#4b6e43", "#335033", "#233826", "#18261b"), belt: R4("#efe6d8", "#cfc2b2", "#9d8f86", "#5e5466"), bracer: R4("#4b6e43", "#335033", "#233826", "#18261b") }),
  bimbo: townOutfit({ hair: R4("#97684c", "#7a4f3c", "#5e3b31", "#2e1b1c"), coat: R4("#efe6d8", "#cfc2b2", "#9d8f86", "#5e5466"), belt: R4("#ff86ad", "#ff3d7f", "#c41a59", "#850f3e"), bracer: R4("#efe6d8", "#cfc2b2", "#9d8f86", "#5e5466") }),
};
