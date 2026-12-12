// The screen: one pixelfx frame (color + light) in world space, composited to a 480x270 canvas.
import { createFrame, clearFrame, painterFor, composite } from "../../vendor/pixelfx/core/index.js";
import { C } from "../palette.js";
import { applyLight } from "./lighting.js";

// The view size is live: it follows the window (see Game.fit), around 480x270 at a whole pixel scale.
export let W = 480, H = 270;
const views = new Set();
/** Change the view size; every renderer reallocates its buffers. */
export function setView(w, h) {
  if (w === W && h === H) return false;
  W = w; H = h;
  for (const r of views) r.alloc();
  return true;
}
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
export const bayer = (x, y) => BAYER[((y & 3) << 2) | (x & 3)];

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.alloc();
    views.add(this);
    this.p = null;
    this.impact = null; // { t, x, y, angles }
    this.aberr = 0;
    this.wipe = 0; // 0 clear .. 1 covered
    this.tint = 0; // red hurt flash
  }
  alloc() {
    this.canvas.width = W;
    this.canvas.height = H;
    this.img = this.ctx.createImageData(W, H);
    this.frame = createFrame(W, H);
    // depth buffer: per pixel, how near the camera the surface is. In this 3/4 view nearness is
    // ground y + height above the ground, so a wall's top, a head and a terrace all compare on one scale.
    this.frame.depth = new Float32Array(W * H);
    this.frame.depthBase = 1e6; // float32 keeps integers exact up to 16M: no rounding between outline and glyph
  }
  begin(camX, camY) {
    const f = this.frame;
    f.ox = Math.round(camX);
    f.oy = Math.round(camY);
    clearFrame(f);
    f.depth.fill(-1e9);
    f.depthBase = 1e6;
    f.depthFlat = false;
    this.p = painterFor(f);
    this.p.place(0, 0);
    return this.p;
  }
  /** Depth for what is drawn next, anchored on the ground at y, standing z above it: depth = 2y + z - paintY. */
  anchor(y, z = 0) { this.frame.depthBase = 2 * y + z; this.frame.depthFlat = false; }
  /** Lying flat on the ground (decals, telegraphs): depth is just where the pixel is, plus the ground height. */
  flat(z = 0) { this.frame.depthFlat = true; this.frame.depthZ = z; }
  /** Always on top (HUD-like overlays in the world). */
  top() { this.frame.depthBase = 1e6; this.frame.depthFlat = false; }
  get ox() { return this.frame.ox; }
  get oy() { return this.frame.oy; }

  /** Copy a world-space buffer (bw x bh, origin 0,0) into the frame. which: "color" | "light". */
  blitWorld(buf, bw, bh, which = "color") {
    const f = this.frame, dst = f[which], ox = f.ox, oy = f.oy;
    const x0 = Math.max(0, ox), x1 = Math.min(bw, ox + W);
    if (x1 <= x0) return;
    for (let sy = 0; sy < H; sy++) {
      const wy = oy + sy;
      if (wy < 0 || wy >= bh) continue;
      const src = wy * bw;
      if (which === "light") {
        for (let wx = x0; wx < x1; wx++) {
          const l = buf[src + wx];
          if (l) dst[sy * W + wx - ox] = l;
        }
      } else {
        dst.set(buf.subarray(src + x0, src + x1), sy * W + x0 - ox);
        f.depth.fill(wy, sy * W + x0 - ox, sy * W + x1 - ox);
      }
    }
  }
  /** A transparent world sprite {x, y, w, h, data}: 0 is empty. */
  blitSprite(s, a = 1) {
    const f = this.frame, ox = f.ox, oy = f.oy, dst = f.color;
    const sx0 = Math.max(0, ox - s.x), sx1 = Math.min(s.w, ox + W - s.x);
    const sy0 = Math.max(0, oy - s.y), sy1 = Math.min(s.h, oy + H - s.y);
    const D = f.depth, SD = s.depth;
    for (let y = sy0; y < sy1; y++) {
      const row = y * s.w, dy = (s.y + y - oy) * W - ox + s.x;
      for (let x = sx0; x < sx1; x++) {
        const c = s.data[row + x];
        if (!c) continue;
        if (a < 1 && a <= bayer(s.x + x, s.y + y)) continue;
        if (SD) { const d = SD[row + x]; if (d < D[dy + x]) continue; D[dy + x] = d; }
        dst[dy + x] = c;
      }
    }
    if (s.light) {
      const L = f.light;
      for (let y = sy0; y < sy1; y++) {
        const row = y * s.w, dy = (s.y + y - oy) * W - ox + s.x;
        for (let x = sx0; x < sx1; x++) {
          const l = s.light[row + x];
          if (l) L[dy + x] = addLight(L[dy + x], l, 1);
        }
      }
    }
  }
  /** One opaque world pixel, depth-tested against what is there (bias nudges it nearer or further). */
  put(x, y, c, a = 1, bias = 0) {
    x = Math.floor(x); y = Math.floor(y);
    const f = this.frame, sx = x - f.ox, sy = y - f.oy;
    if (sx < 0 || sy < 0 || sx >= W || sy >= H || !c) return;
    if (a < 1 && a <= bayer(x, y)) return;
    const i = sy * W + sx, d = (f.depthFlat ? y + f.depthZ : f.depthBase - y) + bias;
    if (d < f.depth[i]) return;
    f.depth[i] = d;
    f.color[i] = c;
  }
  /** The depth already stored under a world pixel. */
  depthAt(x, y) {
    const f = this.frame, sx = Math.floor(x) - f.ox, sy = Math.floor(y) - f.oy;
    return sx < 0 || sy < 0 || sx >= W || sy >= H ? -1e9 : f.depth[sy * W + sx];
  }
  light(x, y, c, k = 1) {
    x = Math.floor(x); y = Math.floor(y);
    const sx = x - this.frame.ox, sy = y - this.frame.oy;
    if (sx < 0 || sy < 0 || sx >= W || sy >= H) return;
    const i = sy * W + sx;
    this.frame.light[i] = addLight(this.frame.light[i], c, k);
  }
  /** Darken what is already drawn (shadows): a dithered ink pass. With `light`, the lamplight there is blocked too. */
  shade(x, y, k, light = 0) {
    x = Math.floor(x); y = Math.floor(y);
    const sx = x - this.frame.ox, sy = y - this.frame.oy;
    if (sx < 0 || sy < 0 || sx >= W || sy >= H) return;
    const i = sy * W + sx, c = this.frame.color[i];
    if (!c) return;
    const f = 1 - k;
    this.frame.color[i] = (255 << 24) | ((((c >>> 16) & 255) * f) << 16) | ((((c >>> 8) & 255) * f) << 8) | ((c & 255) * f);
    if (light > 0) {
      const l = this.frame.light[i], g = Math.max(0, 1 - light);
      if (l) this.frame.light[i] = ((255 << 24) | ((((l >>> 16) & 255) * g) << 16) | ((((l >>> 8) & 255) * g) << 8) | ((l & 255) * g)) >>> 0;
    }
  }
  shadow(x, y, rx, ry, k = 0.45) {
    for (let j = -ry; j <= ry; j++)
      for (let i = -rx; i <= rx; i++) {
        const d = (i * i) / (rx * rx) + (j * j) / (ry * ry);
        if (d <= 1) this.shade(x + i, y + j, k * (d < 0.55 ? 1 : 0.6));
      }
  }

  /** Flash a two-beat anime impact frame centred on a world point. */
  impactFrame(x, y, dur = 0.12, color = C.osso) {
    const angles = [];
    for (let i = 0; i < 46; i++) angles.push([Math.random() * Math.PI * 2, 40 + Math.random() * 90, 0.6 + Math.random() * 1.6]);
    this.impact = { t: 0, dur, x, y, angles, color };
  }

  present(dt) {
    const f = this.frame, out = this.img.data;
    // real lighting first (it multiplies the drawn colours), then the emissive light adds on top
    if (this.lightGrid && this.lighting !== false) applyLight(f, this.lightGrid, W, H, bayer);
    this.lightGrid = null;
    composite(f, out, C.notte, 1);
    if (this.impact) this.postImpact(out, dt);
    if (this.aberr > 0.05) this.postAberr(out);
    if (this.tint > 0.01) this.postTint(out);
    if (this.wipe > 0) this.postWipe(out);
    this.ctx.putImageData(this.img, 0, 0);
  }

  postImpact(out, dt) {
    const im = this.impact;
    im.t += dt;
    if (im.t >= im.dur) { this.impact = null; return; }
    const phase = im.t / im.dur, invert = phase > 0.5;
    const cx = im.x - this.frame.ox, cy = im.y - this.frame.oy;
    const lr = im.color & 255, lg = (im.color >>> 8) & 255, lb = (im.color >>> 16) & 255;
    const ink = C.notte, ir = ink & 255, ig = (ink >>> 8) & 255, ib = (ink >>> 16) & 255;
    for (let i = 0, n = W * H; i < n; i++) {
      const j = i * 4, l = out[j] * 0.3 + out[j + 1] * 0.55 + out[j + 2] * 0.15;
      let bright = l > 70;
      if (invert) bright = !bright;
      if (bright) { out[j] = lr; out[j + 1] = lg; out[j + 2] = lb; }
      else { out[j] = ir; out[j + 1] = ig; out[j + 2] = ib; }
    }
    // speed lines rushing at the hit
    const lineCol = invert ? [lr, lg, lb] : [ir, ig, ib];
    for (const [a, r0, w] of im.angles) {
      const ca = Math.cos(a), sa = Math.sin(a), start = r0 * (1 - phase * 0.6);
      for (let r = start; r < 420; r += 1) {
        const width = Math.floor(w * (r - start) / 90);
        for (let k = -width; k <= width; k++) {
          const x = Math.round(cx + ca * r - sa * k), y = Math.round(cy + sa * r + ca * k);
          if (x < 0 || y < 0 || x >= W || y >= H) continue;
          const j = (y * W + x) * 4;
          out[j] = lineCol[0]; out[j + 1] = lineCol[1]; out[j + 2] = lineCol[2];
        }
      }
    }
  }
  postAberr(out) {
    const s = Math.round(this.aberr);
    for (let y = 0; y < H; y++)
      for (let x = W - 1; x >= s; x--) {
        const j = (y * W + x) * 4;
        out[j] = out[j - s * 4];
      }
  }
  postTint(out) {
    // a thin hex rim at the screen edge when Wren is hit: blended, not painted over
    const k = Math.min(1, this.tint), E = 26;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const e = Math.min(x, W - 1 - x, (y * W) / H, ((H - 1 - y) * W) / H);
        if (e >= E) { x = Math.max(x, Math.min(W - E - 1, W - 1)); continue; }
        const a = k * Math.pow(1 - e / E, 2) * 0.55;
        if (a < 0.02) continue;
        const j = (y * W + x) * 4;
        out[j] = out[j] + (255 - out[j]) * a;
        out[j + 1] = out[j + 1] * (1 - a) + 61 * a;
        out[j + 2] = out[j + 2] * (1 - a) + 127 * a;
      }
  }
  /** Diamond wipe for scene changes. */
  postWipe(out) {
    const k = this.wipe, ink = C.notte, r = ink & 255, g = (ink >>> 8) & 255, b = (ink >>> 16) & 255;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const cx = (x % 24) - 12, cy = (y % 24) - 12;
        const d = (Math.abs(cx) + Math.abs(cy)) / 24 + (x / W) * 0.35 + (y / H) * 0.15;
        if (d < k * 1.55 - 0.02) { const j = (y * W + x) * 4; out[j] = r; out[j + 1] = g; out[j + 2] = b; }
      }
  }
}

export function addLight(d, c, k) {
  const r = Math.min(255, (d & 255) + (c & 255) * k) | 0;
  const g = Math.min(255, ((d >>> 8) & 255) + ((c >>> 8) & 255) * k) | 0;
  const b = Math.min(255, ((d >>> 16) & 255) + ((c >>> 16) & 255) * k) | 0;
  return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
}
