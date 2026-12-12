// Real 2D lighting, in the spirit of Godot's Light2D + LightOccluder2D.
// The scene is drawn unlit; then every pixel is multiplied by (ambient + the light that reaches it). Light is
// computed on a grid of 4 px cells and blended smoothly between cells:
// - static lights (lamps, braziers, the room glows) are baked once per level, with shadows: each cell traces a
//   ray back to the lamp through the tile grid, and walls, pillars and higher ground block it;
// - dynamic lights (Wren's aether, shots and spells, telegraphs, impacts) are added every frame, with the same
//   shadow test, only in the cells on screen.
// Emissive things (the glow of a blade, a spell's core) still add light on top, as before.
import { T, K } from "./level.js";

export const CELL = 4;
const MAX_DYN = 40;

/** A light colour (pixelfx ABGR uint32) as linear-ish rgb 0..1. */
export const rgbOf = (c) => [(c & 255) / 255, ((c >>> 8) & 255) / 255, ((c >>> 16) & 255) / 255];

/** Per theme: the light everything gets even in the dark (rgb), and how strong lamps are. */
export const AMBIENT = {
  home: [0.6, 0.56, 0.62],
  city: [0.5, 0.48, 0.64],
  arena: [0.46, 0.42, 0.56],
  dungeon: [0.45, 0.42, 0.56],
};

export class LightMap {
  constructor(level) {
    this.level = level;
    this.cw = Math.ceil(level.pw / CELL) + 1;
    this.ch = Math.ceil(level.ph / CELL) + 1;
    this.stat = new Float32Array(this.cw * this.ch * 3);
    this.ambient = AMBIENT[level.theme] ?? [0.5, 0.5, 0.6];
    this.dyn = [];
  }
  /** Does the tile at (tx, ty) stop light from a source standing on ground step `from`? */
  blocks(tx, ty, from) {
    const L = this.level, k = L.kind(tx, ty);
    return k === K.WALL || k === K.BLOCK || L.lvl(tx, ty) >= from + 2;
  }
  /** Is the straight line from the light (x, y) to the cell centre (cx, cy) free? Steps of 3 px through the tiles. */
  visible(x, y, cx, cy, from) {
    const ltx = Math.floor(x / T), lty = Math.floor(y / T), ctx = Math.floor(cx / T), cty = Math.floor(cy / T);
    const dx = cx - x, dy = cy - y, n = Math.ceil(Math.hypot(dx, dy) / 3);
    for (let s = 1; s < n; s++) {
      const tx = Math.floor((x + (dx * s) / n) / T), ty = Math.floor((y + (dy * s) / n) / T);
      if ((tx === ltx && ty === lty) || (tx === ctx && ty === cty)) continue; // the lamp's own tile, and the lit tile's top
      if (this.blocks(tx, ty, from)) return false;
    }
    return true;
  }
  /** Add one light into a grid (static: the whole level; dynamic: a window), with shadows. */
  splat(buf, gw, gx0, gy0, gw2, gh2, l, shadows = true) {
    const { x, y, r } = l, k = (l.k ?? 0.6) * 1.9, [cr, cg, cb] = l.rgb ?? (l.rgb = rgbOf(l.c));
    const from = this.level.lvl(Math.floor(x / T), Math.floor(y / T));
    const i0 = Math.max(gx0, Math.floor((x - r) / CELL)), i1 = Math.min(gx0 + gw2 - 1, Math.ceil((x + r) / CELL));
    const j0 = Math.max(gy0, Math.floor((y - r / 1.35) / CELL)), j1 = Math.min(gy0 + gh2 - 1, Math.ceil((y + r / 1.35) / CELL));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const cx = i * CELL, cy = j * CELL, d = Math.hypot(cx - x, (cy - y) * 1.35) / r;
        if (d >= 1) continue;
        // smooth falloff: bright core, long soft tail
        const f = (1 - d) * (1 - d) * (1 + 0.6 * (1 - d));
        if (shadows && !this.visible(x, y, cx, cy, from)) continue;
        const o = ((j - gy0) * gw + (i - gx0)) * 3;
        buf[o] += cr * k * f; buf[o + 1] += cg * k * f; buf[o + 2] += cb * k * f;
      }
  }
  /** Bake the level's static lights. */
  bakeStatic() {
    this.stat.fill(0);
    // a real light reaches further than the old painted pools: radii grow by 40%
    for (const l of this.level.lights ?? []) this.splat(this.stat, this.cw, 0, 0, this.cw, this.ch, { ...l, r: l.r * 1.4 }, l.shadows !== false);
  }
  /** Queue a dynamic light for this frame. */
  add(x, y, r, c, k = 0.5) { if (this.dyn.length < MAX_DYN) this.dyn.push({ x, y, r, c, k }); }

  /**
   * The light for the screen this frame: a (W/4+2) x (H/4+2) grid starting at world cell (gx0, gy0):
   * static light copied in, dynamic lights added (with shadows), the ambient added last.
   */
  frame(ox, oy, W, H, out) {
    const gx0 = Math.floor(ox / CELL), gy0 = Math.floor(oy / CELL), gw = Math.ceil(W / CELL) + 2, gh = Math.ceil(H / CELL) + 2;
    if (!out.buf || out.buf.length !== gw * gh * 3) out.buf = new Float32Array(gw * gh * 3);
    const b = out.buf, S = this.stat, [ar, ag, ab] = this.ambient;
    for (let j = 0; j < gh; j++) {
      const sj = gy0 + j;
      for (let i = 0; i < gw; i++) {
        const si = gx0 + i, o = (j * gw + i) * 3;
        if (si < 0 || sj < 0 || si >= this.cw || sj >= this.ch) { b[o] = ar; b[o + 1] = ag; b[o + 2] = ab; continue; }
        const s = (sj * this.cw + si) * 3;
        b[o] = ar + S[s]; b[o + 1] = ag + S[s + 1]; b[o + 2] = ab + S[s + 2];
      }
    }
    for (const l of this.dyn) this.splat(b, gw, gx0, gy0, gw, gh, l, true);
    this.dyn.length = 0;
    Object.assign(out, { gx0, gy0, gw, gh });
    return out;
  }
}

/**
 * Multiply the frame's colours by the light grid (bilinear between cells, a touch of ordered dither so the
 * gradients don't band). Light above 1 brightens (up to 1.7x), below 1 darkens.
 */
export function applyLight(frame, lm, W, H, bayer) {
  const C = frame.color, D = frame.depth, { buf: b, gx0, gy0, gw } = lm, ox = frame.ox, oy = frame.oy;
  // per screen column: the cell and the blend, the same for every row
  if (applyLight.ci?.length !== W) { applyLight.ci = new Int32Array(W); applyLight.cf = new Float32Array(W); }
  const ci = applyLight.ci, cf = applyLight.cf;
  for (let x = 0; x < W; x++) { const fx = (ox + x) / CELL - gx0; ci[x] = Math.floor(fx); cf[x] = fx - ci[x]; }
  for (let y = 0; y < H; y++) {
    const fy = (oy + y) / CELL - gy0, j = Math.floor(fy), v = fy - j, r0 = j * gw, r1 = r0 + gw;
    for (let x = 0; x < W; x++) {
      const p = y * W + x, c = C[p];
      if (!c || D[p] >= 5e5) continue; // overlays (numbers, names, x-ray) stay unlit
      const i = ci[x], u = cf[x], a = (r0 + i) * 3, bb = a + 3, cc = (r1 + i) * 3, d = cc + 3;
      const w00 = (1 - u) * (1 - v), w10 = u * (1 - v), w01 = (1 - u) * v, w11 = u * v;
      const dz = (bayer(x + ox, y + oy) - 0.5) * 0.06;
      let lr = b[a] * w00 + b[bb] * w10 + b[cc] * w01 + b[d] * w11 + dz;
      let lg = b[a + 1] * w00 + b[bb + 1] * w10 + b[cc + 1] * w01 + b[d + 1] * w11 + dz;
      let lb = b[a + 2] * w00 + b[bb + 2] * w10 + b[cc + 2] * w01 + b[d + 2] * w11 + dz;
      lr = lr > 1.7 ? 1.7 : lr; lg = lg > 1.7 ? 1.7 : lg; lb = lb > 1.7 ? 1.7 : lb;
      let r = (c & 255) * lr, g = ((c >>> 8) & 255) * lg, bl = ((c >>> 16) & 255) * lb;
      r = r > 255 ? 255 : r; g = g > 255 ? 255 : g; bl = bl > 255 ? 255 : bl;
      C[p] = (c & 0xff000000) | (bl << 16) | (g << 8) | r;
    }
  }
}
