// A tile level in 2.5D: every tile has a kind and a height. Floors are baked once into a world-size buffer;
// raised tiles are baked into strips (one per run of raised tiles on a row) that are depth-sorted with actors,
// so walls and buildings stand up out of the floor and hide what is behind them.
import { hash } from "../../vendor/pixelfx/core/index.js";
import { R, C } from "../palette.js";
import { addLight, bayer } from "./renderer.js";

import { LightMap } from "./lighting.js";
export const T = 16;
export const K = { VOID: 0, FLOOR: 1, WALL: 2, ALT: 3, BLOCK: 4, EDGE: 5, BARRIER: 6, STAIRS: 7 };
/** One step of ground height, in pixels. A tile at elevation 2 stands 16 px above the street. */
export const E = 8;
const rnd = (...n) => hash(...n) / 4294967296;
const shadeC = (c, f) => {
  const r = Math.min(255, (c & 255) * f), g = Math.min(255, ((c >>> 8) & 255) * f), b = Math.min(255, ((c >>> 16) & 255) * f);
  return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
};
const pick = (ramp, t) => ramp[Math.max(0, Math.min(ramp.length - 1, Math.floor(t * ramp.length)))];

export class Level {
  /**
   * o: { w, h, theme, kinds: Uint8Array, heights: Uint8Array, lights: [{x,y,r,c,k}], decor(level) }
   */
  constructor(o) {
    Object.assign(this, o);
    this.pw = this.w * T;
    this.ph = this.h * T;
    this.dyn = new Uint8Array(this.w * this.h); // dynamic blockers (barriers)
    this.elev ??= new Uint8Array(this.w * this.h); // ground steps per tile; stairs rise one step to the north
    this.floor = new Uint32Array(this.pw * this.ph);
    this.lightBuf = new Uint32Array(this.pw * this.ph);
    this.strips = [];
    this.bake();
  }
  idx(tx, ty) { return ty * this.w + tx; }
  kind(tx, ty) { return tx < 0 || ty < 0 || tx >= this.w || ty >= this.h ? K.VOID : this.kinds[ty * this.w + tx]; }
  height(tx, ty) { return tx < 0 || ty < 0 || tx >= this.w || ty >= this.h ? 0 : this.heights[ty * this.w + tx]; }
  solid(tx, ty) {
    const k = this.kind(tx, ty);
    return k === K.VOID || k === K.WALL || k === K.BLOCK || this.dyn[ty * this.w + tx] === 1;
  }
  solidAt(x, y) { return this.solid(Math.floor(x / T), Math.floor(y / T)); }

  // ---------------------------------------------------------------- ground height
  lvl(tx, ty) { return tx < 0 || ty < 0 || tx >= this.w || ty >= this.h ? 0 : this.elev[ty * this.w + tx]; }
  stairs(tx, ty) { return this.kind(tx, ty) === K.STAIRS; }
  /** Ground height in px under a world point (stairs climb from their south edge to their north edge). */
  heightAt(x, y) {
    const tx = Math.floor(x / T), ty = Math.floor(y / T), e = this.lvl(tx, ty);
    if (!this.stairs(tx, ty)) return e * E;
    const fy = y / T - ty;
    return (e + 1 - fy) * E;
  }
  /** Height of a tile's edge on one side: "n", "s", "e", "w". */
  edgeHeight(tx, ty, side) {
    const e = this.lvl(tx, ty) * E;
    if (!this.stairs(tx, ty)) return [e, e];
    if (side === "n") return [e + E, e + E];
    if (side === "s") return [e, e];
    return [e, e + E];
  }
  /** Can you walk from one tile into its neighbour? Same height, or joined by stairs. */
  canStep(ax, ay, bx, by) {
    if (this.solid(bx, by)) return false;
    const side = bx > ax ? ["e", "w"] : bx < ax ? ["w", "e"] : by > ay ? ["s", "n"] : ["n", "s"];
    const [a0, a1] = this.edgeHeight(ax, ay, side[0]), [b0, b1] = this.edgeHeight(bx, by, side[1]);
    return a0 <= b1 + 5 && b0 <= a1 + 5;
  }

  /** Move a box (feet at x,y, half-size rx, ry) by dx, dy against the tiles. Returns {x, y, hitX, hitY}. */
  move(x, y, dx, dy, rx = 5, ry = 3) {
    let hitX = false, hitY = false;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 4));
    for (let s = 0; s < steps; s++) {
      const z = this.heightAt(x, y);
      const nx = x + dx / steps;
      if (!this.boxHits(nx, y, rx, ry, z)) x = nx; else hitX = true;
      const ny = y + dy / steps;
      if (!this.boxHits(x, ny, rx, ry, z)) y = ny; else hitY = true;
    }
    return { x, y, hitX, hitY };
  }
  /**
   * Does a feet box hit a wall, or step onto ground you cannot reach from height z? Walls are tested on the whole
   * box; ground height only under the feet, so walking along the side of a flight of stairs never snags on the
   * street or the terrace beside it. (null z: walls only)
   */
  boxHits(x, y, rx, ry, z = null) {
    const x0 = Math.floor((x - rx) / T), x1 = Math.floor((x + rx) / T), y0 = Math.floor((y - ry) / T), y1 = Math.floor((y + ry) / T);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (this.solid(tx, ty)) return true;
    if (z === null) return false;
    const tx = Math.floor(x / T), ty = Math.floor(y / T), e = this.lvl(tx, ty) * E, top = this.stairs(tx, ty) ? e + E : e;
    return z < e - 5 || z > top + 5;
  }
  /** Is the straight line between two points free of walls? */
  sight(x0, y0, x1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 6);
    for (let i = 1; i < n; i++) if (this.solidAt(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n)) return false;
    return true;
  }

  // ---------------------------------------------------------------- baking
  bake() {
    const th = THEMES[this.theme];
    const { floor, pw, ph } = this;
    for (let y = 0; y < ph; y++)
      for (let x = 0; x < pw; x++) {
        const tx = (x / T) | 0, ty = (y / T) | 0, k = this.kinds[ty * this.w + tx];
        if (k === K.VOID || k === K.WALL || k === K.BLOCK) { floor[y * pw + x] = this.underWall(th, x, y, tx, ty); continue; }
        floor[y * pw + x] = th.floor(k, x, y, tx, ty, this);
      }
    // contact shadows at the foot of raised tiles
    for (let ty = 0; ty < this.h; ty++)
      for (let tx = 0; tx < this.w; tx++) {
        if (this.height(tx, ty) === 0 || this.height(tx, ty + 1) > 0) continue;
        const k2 = this.kind(tx, ty + 1);
        if (k2 === K.VOID) continue;
        for (let j = 0; j < 5; j++)
          for (let i = 0; i < T; i++) {
            const x = tx * T + i, y = (ty + 1) * T + j;
            if (y >= ph) continue;
            if (0.75 - j * 0.16 > bayer(x, y)) floor[y * pw + x] = shadeC(floor[y * pw + x], 0.55);
          }
      }
    // shade the foot of every cliff
    for (let ty = 1; ty < this.h; ty++)
      for (let tx = 0; tx < this.w; tx++) {
        const drop = this.lvl(tx, ty - 1) - this.lvl(tx, ty);
        if (drop <= 0 || this.stairs(tx, ty - 1) || this.solid(tx, ty)) continue;
        for (let j = 0; j < 4 + drop * 2; j++)
          for (let i = 0; i < T; i++) {
            const x = tx * T + i, y = ty * T + j;
            if (0.8 - j * 0.12 > bayer(x, y)) floor[y * pw + x] = shadeC(floor[y * pw + x], 0.6);
          }
      }
    // and the sides: higher ground to the east or west casts a short dithered shadow onto the lower tile
    for (let ty = 0; ty < this.h; ty++)
      for (let tx = 0; tx < this.w; tx++) {
        if (this.solid(tx, ty) || this.stairs(tx, ty)) continue;
        const e = this.lvl(tx, ty);
        for (const side of [-1, 1]) {
          const n = this.lvl(tx + side, ty) - e;
          if (n <= 0 || this.stairs(tx + side, ty) || this.solid(tx + side, ty)) continue;
          const w = 5 + n * 3;
          for (let j = 0; j < T; j++)
            for (let k = 0; k < w; k++) {
              const x = tx * T + (side < 0 ? k : T - 1 - k), y = ty * T + j;
              if (0.8 - k * 0.14 > bayer(x, y)) floor[y * pw + x] = shadeC(floor[y * pw + x], 0.58);
            }
        }
      }
    if (th.decor) th.decor(this);
    if (this.decor) this.decor(this);
    // the lamps are real lights now: baked into a light map (with shadows) that multiplies the scene each frame
    this.lightmap = new LightMap(this);
    this.lightmap.bakeStatic();
    this.bakeTerrain(th);
    this.bakeStrips(th);
  }
  underWall(th, x, y, tx, ty) {
    // what shows on the floor plane under/behind a raised tile (mostly hidden by its top face)
    return th.void ?? C.notte;
  }
  /** Does this tile stop light from a lamp standing at ground step `from`? Walls, pillars, and ground two steps higher. */
  occludes(tx, ty, from) {
    const k = this.kind(tx, ty);
    return k === K.WALL || k === K.BLOCK || this.lvl(tx, ty) >= from + 2;
  }
  /**
   * A pool of light with shadows: visibility from the lamp is traced on a 4 px grid (a ray through the tiles
   * to each cell) and blended between cells, so pillars and walls throw soft-edged, dithered shadows.
   */
  bakeLight({ x, y, r, c, k = 0.6, shadows = true }) {
    const { lightBuf, pw, ph } = this, G = 4;
    const ltx = Math.floor(x / T), lty = Math.floor(y / T), from = this.lvl(ltx, lty);
    const n = Math.ceil((2 * r) / G) + 2, gx0 = x - r - G, gy0 = y - r - G;
    let vis = null;
    if (shadows) {
      vis = new Float32Array(n * n);
      for (let gj = 0; gj < n; gj++)
        for (let gi = 0; gi < n; gi++) {
          const cx = gx0 + gi * G, cy = gy0 + gj * G, dx = cx - x, dy = cy - y, d = Math.hypot(dx, dy);
          const ctx = Math.floor(cx / T), cty = Math.floor(cy / T);
          let v = 1;
          const steps = Math.ceil(d / 3);
          for (let s = 1; s < steps; s++) {
            const sx = x + (dx * s) / steps, sy = y + (dy * s) / steps, tx = Math.floor(sx / T), ty = Math.floor(sy / T);
            if ((tx === ltx && ty === lty) || (tx === ctx && ty === cty)) continue; // the lamp's own tile, and the lit tile's own top
            if (this.occludes(tx, ty, from)) { v = 0; break; }
          }
          vis[gj * n + gi] = v;
        }
    }
    for (let j = -r; j <= r; j++)
      for (let i = -r; i <= r; i++) {
        const px = Math.floor(x + i), py = Math.floor(y + j);
        if (px < 0 || py < 0 || px >= pw || py >= ph) continue;
        const d = Math.hypot(i, j * 1.35) / r;
        if (d >= 1) continue;
        let v = 1;
        if (vis) {
          // bilinear between the four nearest cells: the penumbra
          const fx = (px - gx0) / G, fy = (py - gy0) / G, ix = Math.max(0, Math.min(n - 2, Math.floor(fx))), iy = Math.max(0, Math.min(n - 2, Math.floor(fy)));
          const ax = Math.min(1, Math.max(0, fx - ix)), ay = Math.min(1, Math.max(0, fy - iy));
          const a = vis[iy * n + ix], b = vis[iy * n + ix + 1], cc = vis[(iy + 1) * n + ix], dd = vis[(iy + 1) * n + ix + 1];
          v = (a * (1 - ax) + b * ax) * (1 - ay) + (cc * (1 - ax) + dd * ax) * ay;
          if (v <= 0) continue;
        }
        // stepped falloff with dither between the steps: pixel-art light pools
        const f = (1 - d) * (1 - d) * v, q = Math.floor(f * 4 + bayer(px, py)) / 4;
        if (q <= 0) continue;
        lightBuf[py * pw + px] = addLight(lightBuf[py * pw + px], c, k * q);
      }
  }
  /**
   * Raised ground: every row of tiles above street level (and every flight of stairs) becomes a strip whose
   * surface is lifted by its height, with a cliff face where the ground drops to the south. Sorted at the
   * row's top edge, so what stands on it is drawn after it and what stands behind it is hidden by its rim.
   */
  bakeTerrain(th) {
    const { floor, lightBuf, pw } = this;
    for (let ty = 0; ty < this.h; ty++) {
      let tx = 0;
      while (tx < this.w) {
        const raised = (x) => this.kind(x, ty) !== K.VOID && (this.lvl(x, ty) > 0 || this.stairs(x, ty));
        if (!raised(tx)) { tx++; continue; }
        let end = tx, top = 0;
        while (end < this.w && raised(end)) { top = Math.max(top, (this.lvl(end, ty) + (this.stairs(end, ty) ? 1 : 0)) * E); end++; }
        const sw = (end - tx) * T, sh = T + top, data = new Uint32Array(sw * sh), light = new Uint32Array(sw * sh), depth = new Int16Array(sw * sh);
        const sx = tx * T, sy = ty * T - top;
        const set = (wx, wy, c, l, d) => {
          const lx = wx - sx, ly = wy - sy;
          if (lx < 0 || ly < 0 || lx >= sw || ly >= sh || !c) return;
          data[ly * sw + lx] = c;
          depth[ly * sw + lx] = d;
          if (l) light[ly * sw + lx] = l;
        };
        for (let cx = tx; cx < end; cx++) {
          const e = this.lvl(cx, ty) * E, st = this.stairs(cx, ty);
          if (st) {
            // a flight of steps: T + E screen rows squeezed from the tile, treads lit, risers dark
            const rows = T + E;
            for (let s = 0; s < rows; s++)
              for (let i = 0; i < T; i++) {
                const wx = cx * T + i, j = Math.floor((s * T) / rows), src = (ty * T + j) * pw + wx;
                const band = s % 4, sideL = i === 0 && !this.stairs(cx - 1, ty), sideR = i === T - 1 && !this.stairs(cx + 1, ty);
                let c = band === 0 ? S[8] : band === 3 ? S[2] : shadeC(floor[src], 1.08);
                if (sideL || sideR) c = S[1];
                set(wx, ty * T - e - E + s, c, lightBuf[src], ty * T + j + (e + E - (j * E) / T));
              }
          } else {
            // raised ground reads as raised: a touch lighter per step, with a bright lip and a dark seam on
            // every edge where the ground beside it is lower (stairs and walls excepted)
            const steps = this.lvl(cx, ty), lift = 1 + 0.08 * steps;
            const lower = (x, y) => !this.stairs(x, y) && !this.solid(x, y) && this.kind(x, y) !== K.VOID && this.lvl(x, y) < steps;
            const L = lower(cx - 1, ty), Rr = lower(cx + 1, ty), U = lower(cx, ty - 1), D = lower(cx, ty + 1);
            for (let j = 0; j < T; j++)
              for (let i = 0; i < T; i++) {
                const wx = cx * T + i, src = (ty * T + j) * pw + wx;
                let c = shadeC(floor[src], lift), l = lightBuf[src];
                if ((L && i === 0) || (Rr && i === T - 1)) c = S[0];
                else if ((L && i <= 2) || (Rr && i >= T - 3) || (U && j <= 1) || (D && j >= T - 2)) { c = S[9]; l = addLight(l || 0, S[4], 0.6); } // a faint glow so the lip reads in the dark too
                else if ((L && i === 3) || (Rr && i === T - 4) || (U && j === 2)) c = shadeC(c, 1.25);
                set(wx, ty * T + j - e, c, l, ty * T + j + e);
              }
          }
          // the cliff where the ground drops away to the south
          const [southTop] = this.edgeHeight(cx, ty + 1, "n");
          const fh = e - (this.kind(cx, ty + 1) === K.VOID ? 0 : southTop);
          for (let k = 0; k < fh; k++)
            for (let i = 0; i < T; i++) {
              const wx = cx * T + i, wy = (ty + 1) * T - e + k;
              const [c, l] = (th.cliff ?? defaultCliff)(i, k, fh, wx, wy);
              set(wx, wy, c, l, 2 * (ty + 1) * T - wy);
            }
          // the light that fell on this ground now travels with it
          for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) lightBuf[(ty * T + j) * pw + cx * T + i] = 0;
        }
        this.strips.push({ x: sx, y: sy, w: sw, h: sh, data, light, depth, sortY: ty * T + 0.01, row: ty, terrain: true });
        tx = end;
      }
    }
  }
  bakeStrips(th) {
    for (let ty = 0; ty < this.h; ty++) {
      let tx = 0;
      while (tx < this.w) {
        if (this.height(tx, ty) === 0) { tx++; continue; }
        let end = tx, maxH = 0;
        while (end < this.w && this.height(end, ty) > 0) { maxH = Math.max(maxH, this.height(end, ty) + this.lvl(end, ty) * E); end++; }
        const sw = (end - tx) * T, sh = T + maxH, data = new Uint32Array(sw * sh), light = new Uint32Array(sw * sh), depth = new Int16Array(sw * sh);
        const sx = tx * T, sy = ty * T - maxH;
        let lit = false;
        const set = (wx, wy, c, l, d) => {
          const lx = wx - sx, ly = wy - sy;
          if (lx < 0 || ly < 0 || lx >= sw || ly >= sh) return;
          data[ly * sw + lx] = c;
          depth[ly * sw + lx] = d;
          if (l) { light[ly * sw + lx] = l; lit = true; }
        };
        for (let cx = tx; cx < end; cx++) {
          const h = this.height(cx, ty), e = this.lvl(cx, ty) * E, k = this.kind(cx, ty);
          const total = h + e, tot = (x, y) => this.height(x, y) + this.lvl(x, y) * E;
          const ctx = { level: this, tx: cx, ty, h, k, up: tot(cx, ty - 1) >= total, down: tot(cx, ty + 1) >= total, left: tot(cx - 1, ty) >= total, right: tot(cx + 1, ty) >= total };
          // top face, lifted by the ground it stands on
          for (let j = 0; j < T; j++)
            for (let i = 0; i < T; i++) {
              const wx = cx * T + i, wy = ty * T - total + j;
              const [c, l] = th.top(ctx, i, j, wx, wy);
              set(wx, wy, c, l, ty * T + j + total);
            }
          // front face down to its own base; the cliff under it belongs to the terrain
          const fh = total - Math.max(tot(cx, ty + 1), e);
          if (fh > 0)
            for (let j = 0; j < fh; j++)
              for (let i = 0; i < T; i++) {
                const wx = cx * T + i, wy = (ty + 1) * T - total + j;
                const [c, l] = th.front(ctx, i, j, fh, wx, wy);
                set(wx, wy, c, l, 2 * (ty + 1) * T - wy);
              }
        }
        this.strips.push({ x: sx, y: sy, w: sw, h: sh, data, light: lit ? light : null, depth, sortY: (ty + 1) * T, row: ty });
        tx = end;
      }
    }
  }
}

// ---------------------------------------------------------------- themes
const S = R.stone;
function defaultCliff(i, k, fh, wx) {
  if (k === 0) return [S[8], 0];
  if (k === fh - 1) return [S[1], 0];
  const brick = k % 5 === 4 || (wx + (Math.floor(k / 5) % 2) * 6) % 12 === 0;
  return [brick ? S[2] : k < 3 ? S[5] : S[4], 0];
}
function cobble(x, y, seed) {
  // jittered cells: rounded stones with mortar between them
  const cs = 7, gx = Math.floor(x / cs), gy = Math.floor(y / cs);
  let best = 1e9, second = 1e9, id = 0;
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const cx = (gx + i) * cs + rnd(gx + i, gy + j, seed) * cs, cy = (gy + j) * cs + rnd(gx + i, gy + j, seed + 1) * cs;
      const d = (x - cx) ** 2 + (y - cy) ** 2;
      if (d < best) { second = best; best = d; id = hash(gx + i, gy + j, seed); }
      else if (d < second) second = d;
    }
  return { edge: Math.sqrt(second) - Math.sqrt(best), id };
}

export const THEMES = {
  home: {
    void: S[0],
    floor(k, x, y, tx, ty) {
      if (k === K.ALT) {
        // rug: woven aether diamonds on dusk stone, gold border
        const lx = x % 64, ly = y % 48;
        const bx = Math.min(x - 0, 1e9);
        const d = Math.abs(((x % 16) - 8)) + Math.abs(((y % 16) - 8));
        if (d === 6) return R.aether[2];
        if (d < 3) return R.aether[1];
        return (x + y) % 4 === 0 ? S[3] : S[4];
      }
      if (k === K.EDGE) return (x + y) % 2 ? R.seal[1] : R.seal[0];
      // planks: rows 6 px, staggered seams, one tone per board and a sparse grain
      const row = Math.floor(y / 6), off = (hash(row, 3) % 40) | 0, seg = Math.floor((x + off) / 40);
      if (y % 6 === 5 || (x + off) % 40 === 0) return R.wood[1];
      const tone = [R.wood[2], R.wood[3], R.wood[3], R.wood[4]][hash(seg, row, 9) % 4];
      if (rnd(x >> 2, y, 13) > 0.94) return R.wood[2];
      if (y % 6 === 0) return tone === R.wood[2] ? R.wood[3] : R.wood[4];
      return tone;
    },
    top(c, i, j) {
      const edge = (!c.up && j === 0) || (!c.left && i === 0) || (!c.right && i === T - 1);
      if (edge) return [S[6], 0];
      if (!c.down && j === T - 1) return [R.aether[3], R.aether[3]];
      return [(i + j * 3) % 7 === 0 ? S[2] : S[3], 0];
    },
    front(c, i, j, fh, wx) {
      if (j === 0) return [S[6], 0];
      if (j === fh - 1) return [S[1], 0];
      // panelled wall with a runic conduit at waist height
      if (j === fh - 9) return [R.aether[4], R.aether[3]];
      if ((wx % 24) === 0) return [S[3], 0];
      return [j < 4 ? S[5] : S[4], 0];
    },
  },
  city: {
    void: S[0],
    floor(k, x, y, tx, ty) {
      if (k === K.EDGE) {
        // pavement slabs
        if (x % 16 === 0 || y % 12 === 0) return S[3];
        return rnd(x >> 4, Math.floor(y / 12), 5) > 0.5 ? S[5] : S[6];
      }
      if (k === K.ALT) {
        // plaza: concentric slabs
        if (x % 8 === 0 || y % 8 === 0) return S[4];
        return (bayer(x, y) > 0.6 ? S[6] : S[5]);
      }
      const { edge, id } = cobble(x, y, 11);
      if (edge < 1.1) return S[2];
      const v = (id % 100) / 100;
      return v > 0.7 ? S[5] : v > 0.25 ? S[4] : S[3];
    },
    decor(level) {
      // aether conduits along the middle of the streets: the Lattice under Velgrim
      for (const cd of level.conduits ?? []) {
        const { x0, y0, x1, y1 } = cd;
        for (let x = x0; x <= x1; x++)
          for (let y = y0; y <= y1; y++) {
            if (x < 0 || y < 0 || x >= level.pw || y >= level.ph) continue;
            const i = y * level.pw + x, onEdge = x === x0 || x === x1 || y === y0 || y === y1;
            level.floor[i] = onEdge ? S[1] : R.aether[3];
            if (!onEdge) level.lightBuf[i] = addLight(level.lightBuf[i], R.aether[3], 0.55);
          }
      }
    },
    cliff(i, k, fh, wx, wy) {
      // retaining walls of dressed stone, with the Lattice glowing through a seam every few metres
      if (k === 0) return [S[9], 0];
      if (k === 1) return [S[6], 0];
      if (k >= fh - 1) return [S[1], 0];
      if (k === Math.floor(fh / 2) && wx % 48 < 20) return [R.aether[4], R.aether[3]];
      const brick = k % 5 === 1 || (wx + (Math.floor((k - 1) / 5) % 2) * 8) % 16 === 0;
      return [brick ? S[3] : S[5], 0];
    },
    top(c, i, j, wx, wy) {
      const edgeL = !c.left && i === 0, edgeR = !c.right && i === T - 1, edgeU = !c.up && j === 0, edgeD = !c.down && j === T - 1;
      if (c.k === K.WALL) return [edgeU || edgeD ? S[6] : S[4], 0];
      if (edgeL || edgeU) return [S[9], 0];
      if (edgeR || edgeD) return [S[5], 0];
      // flat roofs of grey slabs with the odd vent
      if ((wx % 12 === 0) || (wy % 10 === 0)) return [S[5], 0];
      return [S[7 - ((hash(wx >> 2, wy >> 2) % 9) === 0 ? 1 : 0)], 0];
    },
    front(c, i, j, fh, wx, wy) {
      if (c.k === K.WALL) {
        if (j === 0) return [S[6], 0];
        return [(wx % 8 === 0 || j % 5 === 0) ? S[2] : S[3], 0];
      }
      if (j === 0) return [S[9], 0];
      if (j >= fh - 2) return [S[4], 0];
      // grey block facade with window bands: some windows lit in aether, a few in warm gold
      const wcol = wx % 12, wrow = (j - 6) % 16;
      if (j > 4 && j < fh - 8 && wcol >= 3 && wcol <= 8 && wrow >= 0 && wrow < 7) {
        const r = rnd(Math.floor(wx / 12), Math.floor((j - 6) / 16), c.ty * 7);
        if (r > 0.72) return [R.aether[5], R.aether[3]];
        if (r > 0.6) return [R.seal[4], R.seal[2]];
        return [S[2], 0];
      }
      return [(i === 0 && !c.left) ? S[8] : S[7], 0];
    },
  },
  arena: {
    void: S[0],
    floor(k, x, y, tx, ty, level) {
      const cx = level.pw / 2, cy = level.ph / 2, d = Math.hypot(x - cx, (y - cy) * 1.4), [R1, R2, R3] = level.rings ?? [120, 92, 40];
      // great slabs with cracks
      const slab = (x % 32 === 0 || y % 24 === 0);
      let c = slab ? S[1] : rnd(x >> 5, Math.floor(y / 24), 2) > 0.5 ? S[3] : S[2];
      if (!slab && rnd(x, y, 7) > 0.985) c = S[1];
      // the hex sigil the Hexborn are pulled through
      const ring = Math.abs(d - R1) < 1.4 || Math.abs(d - R2) < 0.9 || Math.abs(d - R3) < 0.9;
      const ang = Math.atan2(y - cy, x - cx), spoke = d < R1 && d > R3 && Math.abs(((ang / (Math.PI / 3)) % 1 + 1) % 1 - 0.5) > 0.496;
      if (ring || spoke) c = R.hex[2];
      return c;
    },
    decor(level) {
      const cx = level.pw / 2, cy = level.ph / 2;
      for (let y = 0; y < level.ph; y++)
        for (let x = 0; x < level.pw; x++) {
          const d = Math.hypot(x - cx, (y - cy) * 1.4);
          if (Math.abs(d - (level.rings?.[0] ?? 120)) < 1.4) level.lightBuf[y * level.pw + x] = addLight(level.lightBuf[y * level.pw + x], R.hex[2], 0.5);
        }
    },
    top(c, i, j) {
      if ((!c.down && j === T - 1)) return [R.hex[3], R.hex[2]];
      if ((!c.up && j === 0) || (!c.left && i === 0) || (!c.right && i === T - 1)) return [S[6], 0];
      return [(i * 3 + j) % 9 === 0 ? S[2] : S[3], 0];
    },
    front(c, i, j, fh, wx) {
      if (j === 0) return [S[7], 0];
      if (j === fh - 1) return [S[1], 0];
      const brick = j % 6 === 5 || (wx + (Math.floor(j / 6) % 2) * 8) % 16 === 0;
      if (j === 8 && wx % 48 < 3) return [R.hex[4], R.hex[3]];
      return [brick ? S[2] : j < 6 ? S[5] : S[4], 0];
    },
  },
  dungeon: {
    void: S[0],
    floor(k, x, y, tx, ty) {
      if (k === K.ALT) {
        // broken circuit tiles
        if (x % 8 === 0 || y % 8 === 0) return rnd(x >> 3, y >> 3, 4) > 0.7 ? R.aether[2] : S[1];
        return S[3];
      }
      if (x % 8 === 0 || y % 8 === 0) return S[1];
      const m = rnd(x >> 1, y >> 1, 3);
      if (m > 0.93) return R.moss[2];
      if (m > 0.86) return R.moss[1];
      return rnd(x >> 3, y >> 3, 1) > 0.5 ? S[3] : S[2];
    },
    top(c, i, j, wx, wy) {
      if (!c.down && j === T - 1) return [S[5], 0];
      if ((!c.up && j === 0) || (!c.left && i === 0) || (!c.right && i === T - 1)) return [S[4], 0];
      return [rnd(wx >> 1, wy >> 1, 5) > 0.8 ? S[1] : S[2], 0];
    },
    front(c, i, j, fh, wx, wy) {
      if (j === 0) return [S[6], 0];
      if (j >= fh - 2) return [S[1], 0];
      const brick = j % 7 === 6 || (wx + (Math.floor(j / 7) % 2) * 6) % 12 === 0;
      // a glyph glowing hex here and there, where the Lattice bled through
      if (j > 6 && j < 13 && wx % 64 > 30 && wx % 64 < 33 && rnd(Math.floor(wx / 64), c.ty, 3) > 0.6) return [R.hex[4], R.hex[3]];
      const m = rnd(wx, wy, 8);
      return [brick ? S[1] : m > 0.9 ? R.moss[2] : j < 7 ? S[4] : S[3], 0];
    },
  },
};
