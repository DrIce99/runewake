// The screen: one pixelfx frame (color + light) in world space, composited to a 480x270 canvas.
import { createFrame, clearFrame, painterFor, composite } from "../../vendor/pixelfx/core/index.js";
import { C } from "../palette.js";
import { applyLight } from "./lighting.js";
import { View3D } from "./view3d.js";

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
    this.persp = null; // { t, u, D, os, vw, vh } when the perspective camera is on (see setPerspective)
    this.alloc();
    views.add(this);
    this.p = null;
    this.impact = null; // { t, x, y, angles }
    this.aberr = 0;
    this.wipe = 0; // 0 clear .. 1 covered
    this.tint = 0; // red hurt flash
  }
  /**
   * Third-person camera on (vw x vh output) or off. The frame the world draws into becomes a square around Wren
   * (actors only, tagged by item); View3D turns it and the level into the view. Returns the frame size.
   */
  setThird(on, vw, vh) {
    if (!on) { this.third = null; return null; }
    this.third ??= { view: new View3D() };
    Object.assign(this.third, { vw, vh });
    this.persp = null;
    return [704, 640];
  }
  alloc() {
    const P = this.persp, TP = this.third;
    this.frame = createFrame(W, H);
    // depth buffer: per pixel, how near the camera the surface is. In this 3/4 view nearness is
    // ground y + height above the ground, so a wall's top, a head and a terrace all compare on one scale.
    this.frame.depth = new Float32Array(W * H);
    this.frame.depthBase = 1e6; // float32 keeps integers exact up to 16M: no rounding between outline and glyph
    this.src32 = this.dst32 = null;
    if (TP) {
      this.canvas.width = TP.vw; this.canvas.height = TP.vh;
      this.img = new ImageData(W, H);
      this.outImg = this.ctx.createImageData(TP.vw, TP.vh);
      this.zOut = new Float32Array(TP.vw * TP.vh);
      this.frame.ids = new Uint16Array(W * H); this.frame.flat = new Uint8Array(W * H); this.frame.curId = 0;
      this.src32 = new Uint32Array(this.img.data.buffer); this.dst32 = new Uint32Array(this.outImg.data.buffer);
      return;
    }
    this.canvas.width = P ? P.vw * P.os : W;
    this.canvas.height = P ? P.vh * P.os : H;
    this.img = P ? new ImageData(W, H) : this.ctx.createImageData(W, H);
    if (P) { this.outImg = this.ctx.createImageData(this.canvas.width, this.canvas.height); this.zOut = new Float32Array(this.canvas.width * this.canvas.height); }
  }
  begin(camX, camY) {
    const f = this.frame;
    f.ox = Math.round(camX);
    f.oy = Math.round(camY);
    clearFrame(f);
    f.depth.fill(-1e9);
    f.depthBase = 1e6;
    f.depthFlat = false;
    if (f.ids) { f.ids.fill(0); f.curId = 0; this.items3d = [null]; }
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
    if (f.ids) { f.ids[i] = f.curId; f.flat[i] = f.depthFlat ? 1 : 0; }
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
    const i = sy * W + sx, f = this.frame;
    if (f.ids && !f.color[i] && !f.light[i]) { f.ids[i] = f.curId; f.flat[i] = f.depthFlat ? 1 : 0; }
    f.light[i] = addLight(f.light[i], c, k);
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

  /** Third person: tag what is drawn next as one item standing at (x, y) on ground height z. */
  item(it) { const f = this.frame; if (!f.ids) return; this.items3d.push(it); f.curId = this.items3d.length - 1; }
  present(dt) {
    const f = this.frame, out = this.img.data, grid = this.lightGrid;
    // real lighting first (it multiplies the drawn colours), then the emissive light adds on top
    if (this.lightGrid && this.lighting !== false) applyLight(f, this.lightGrid, W, H, bayer);
    this.lightGrid = null;
    if (this.third) {
      composite(f, out, 0, 1);
      const TP = this.third;
      this.lightGrid = this.lighting !== false ? grid : null;
      TP.view.render(this, TP.world, TP.cam, this.dst32, this.zOut, TP.vw, TP.vh);
      this.lightGrid = null;
      this.post3d(dt);
      this.ctx.putImageData(this.outImg, 0, 0);
      return;
    }
    composite(f, out, C.notte, 1);
    if (this.impact) this.postImpact(out, dt);
    if (this.aberr > 0.05) this.postAberr(out);
    if (this.tint > 0.01) this.postTint(out);
    if (this.wipe > 0) this.postWipe(out);
    if (this.persp) { this.warp(); this.ctx.putImageData(this.outImg, 0, 0); }
    else this.ctx.putImageData(this.img, 0, 0);
  }

  /** Screen effects on the third-person view (impact flash, red tint, wipe), simplified. */
  post3d(dt) {
    const TP = this.third, out = this.outImg.data, n = TP.vw * TP.vh;
    if (this.impact) {
      const im = this.impact; im.t += dt;
      if (im.t >= im.dur) this.impact = null;
      else {
        const invert = im.t / im.dur > 0.5, lr = im.color & 255, lg = (im.color >>> 8) & 255, lb = (im.color >>> 16) & 255, ink = C.notte;
        for (let i = 0; i < n; i++) {
          const j = i * 4, l = out[j] * 0.3 + out[j + 1] * 0.55 + out[j + 2] * 0.15;
          let bright = l > 70; if (invert) bright = !bright;
          if (bright) { out[j] = lr; out[j + 1] = lg; out[j + 2] = lb; } else { out[j] = ink & 255; out[j + 1] = (ink >>> 8) & 255; out[j + 2] = (ink >>> 16) & 255; }
        }
      }
    }
    if (this.tint > 0.01) for (let i = 0; i < n; i++) { const j = i * 4; out[j] = Math.min(255, out[j] + this.tint * 90); }
    if (this.wipe > 0) for (let i = 0; i < n; i++) { const j = i * 4, k = 1 - this.wipe; out[j] *= k; out[j + 1] *= k; out[j + 2] *= k; }
  }

  // ------------------------------------------------------------------ the perspective camera
  /**
   * Turn the perspective camera on (t > 0) or off. vw x vh is the view in game pixels; the frame we draw into is
   * larger (it has to cover the corners the tilt reveals), and the canvas is the view at os times its size so the
   * warped pixel art stays crisp. Call setView afterwards (the frame size comes from the margins this returns).
   */
  setPerspective(t, vw, vh, os = 2) {
    if (!t) { this.persp = null; return [vw, vh]; }
    const D = 420, u = t * 0.6;
    // how far the tilted view reaches beyond the flat one: the top edge sees farther (smaller), and wider
    const v = -vh / 2, dd = (-v * D) / (D + v * t), sTop = D / (D + dd * t);
    const mx = Math.ceil((vw / 2) * (1 / sTop - 1)) + 12, my = Math.ceil(dd - vh / 2) + 16;
    this.persp = { t, u, D, os, vw, vh };
    return [vw + 2 * mx, vh + 2 * my];
  }
  /** Where a ground point (z = 0) under a canvas pixel is, in frame pixels: the inverse of the warp (for the mouse). */
  unproject(X, Y) {
    const P = this.persp;
    if (!P) return [X, Y];
    const cw = this.canvas.width, ch = this.canvas.height;
    const v = (Y - ch / 2) / P.os, dd = (-v * P.D) / (P.D + v * P.t), s = P.D / (P.D + dd * P.t);
    return [W / 2 + (X - cw / 2) / P.os / s, H / 2 - dd];
  }
  /**
   * The warp: every pixel of the flat (oblique) frame goes where a tilted camera would see it. From the depth buffer
   * (depth = ground y + height) and the pixel's row we get where it stands on the ground and how high it is; farther
   * north means smaller and closer to the horizon, higher means nearer the camera (tall things lean out and slide
   * against the ground as the camera moves: the parallax). Each pixel is splatted as a small rectangle; the nearest
   * one wins (a second depth test in the canvas), so tall walls cover what is behind them.
   */
  warp() {
    const P = this.persp, f = this.frame, dep = f.depth, Z = this.zOut;
    const src = (this.src32 ??= new Uint32Array(this.img.data.buffer)).length === W * H ? this.src32 : (this.src32 = new Uint32Array(this.img.data.buffer));
    const dst = this.dst32?.length === Z.length ? this.dst32 : (this.dst32 = new Uint32Array(this.outImg.data.buffer));
    const cw = this.canvas.width, ch = this.canvas.height, os = P.os, t = P.t, u = P.u, D = P.D;
    const hw = W / 2, hh = H / 2, ocx = cw / 2, ocy = ch / 2, oy = f.oy;
    Z.fill(-Infinity);
    dst.fill(C.notte | 0xff000000);
    for (let sy = 0; sy < H; sy++) {
      // the ground of this row: one scale for every flat pixel on it
      const dd0 = hh - sy, s0 = Math.min(3, Math.max(0.35, D / (D + dd0 * t))), ps0 = s0 * os, Y0 = ocy - dd0 * ps0;
      for (let sx = 0; sx < W; sx++) {
        const i = sy * W + sx, d = dep[i];
        // height of this pixel above the ground it stands on (overlays and empty sky lie on the ground)
        const z = d > -1e8 && d < 5e5 ? (d - sy - oy) * 0.5 : 0;
        let ps, X, Y;
        if (z < 0.5) { ps = ps0; X = ocx + (sx - hw) * ps0; Y = Y0; }
        else {
          const dd = dd0 - z; // how far north of the view's centre it stands
          let s = D / (D + dd * t - z * u);
          if (!(s > 0.35)) s = 0.35; else if (s > 3) s = 3;
          ps = s * os; X = ocx + (sx - hw) * ps; Y = ocy + (-dd - z) * ps;
        }
        let x0 = X | 0, y0 = Y | 0, x1 = Math.ceil(X + ps), y1 = Math.ceil(Y + ps);
        if (x1 <= 0 || y1 <= 0 || x0 >= cw || y0 >= ch) continue;
        if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x1 > cw) x1 = cw; if (y1 > ch) y1 = ch;
        const key = d >= 5e5 ? 1e9 : d, c = src[i];
        for (let yy = y0; yy < y1; yy++) {
          for (let k = yy * cw + x0, e = yy * cw + x1; k < e; k++) {
            if (key >= Z[k]) { Z[k] = key; dst[k] = c; }
          }
        }
      }
    }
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
