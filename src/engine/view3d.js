// Third-person view (like ZZZ), simulated in software on the same pixel-art world.
//
// Terrain: the level is a height map (ground steps, walls, blocks). Each screen column casts a ray from a camera
// behind Wren and marches through the map near to far (voxel-space style); every sample draws the part of its
// column not yet covered. Textures come from the level's own art: a top surface uses the baked floor seen from
// above, a wall face uses the tile's front face as drawn in the 3/4 view (bricks, windows, neon), so the 3D city
// is the same city.
//
// Everything else (Wren, foes, props, spells, numbers) is drawn exactly as in the 3/4 view into a frame around
// Wren, with each pixel tagged by the item that drew it. Then each item stands up as a billboard: its pixels are
// placed at its position in the world, facing the camera, and projected with a depth test against the terrain.
// Pixels drawn flat on the floor (telegraphs, decals, pads) lie on the ground instead.
import { C } from "../palette.js";
import { T, K, E } from "./level.js";
import { CELL, AMBIENT } from "./lighting.js";

const MY = 160; // rows above the level in the baked 3/4 texture (tall fronts reach above the top row)
const FOV = 1.15; // horizontal field of view, radians
const FAR = 560;

/** The level's art as one 3/4 image (floor plus every raised strip), plus emissive light: the texture source. */
function bakeTexture(L) {
  if (L.tex3d) return L.tex3d;
  const pw = L.pw, ph = L.ph + MY, col = new Uint32Array(pw * ph), lit = new Uint32Array(pw * ph);
  col.set(L.floor, MY * pw); lit.set(L.lightBuf, MY * pw);
  const strips = [...L.strips].sort((a, b) => a.sortY - b.sortY);
  for (const s of strips) {
    for (let y = 0; y < s.h; y++) {
      const ty = s.y + y + MY;
      if (ty < 0 || ty >= ph) continue;
      for (let x = 0; x < s.w; x++) {
        const c = s.data[y * s.w + x], tx = s.x + x;
        if (!c || tx < 0 || tx >= pw) continue;
        col[ty * pw + tx] = c;
        if (s.light) { const l = s.light[y * s.w + x]; if (l) lit[ty * pw + tx] = l; }
      }
    }
  }
  // per tile: the height of the top (ground, or ground plus wall/block) and whether it is a wall
  const top = new Float32Array(L.w * L.h), wall = new Uint8Array(L.w * L.h);
  for (let ty = 0; ty < L.h; ty++)
    for (let tx = 0; tx < L.w; tx++) {
      const i = ty * L.w + tx, k = L.kinds[i], g = L.elev[i] * E;
      if (k === K.WALL || k === K.BLOCK) { top[i] = g + Math.max(10, L.heights[i]); wall[i] = 1; }
      else if (k === K.VOID) { top[i] = L.theme === "dungeon" ? 96 : 0; wall[i] = L.theme === "dungeon" ? 2 : 0; }
      else top[i] = g;
    }
  return (L.tex3d = { col, lit, top, wall, pw, ph });
}

const mul = (c, r, g, b) => {
  let R = (c & 255) * r, G = ((c >>> 8) & 255) * g, B = ((c >>> 16) & 255) * b;
  if (R > 255) R = 255; if (G > 255) G = 255; if (B > 255) B = 255;
  return 0xff000000 | (B << 16) | (G << 8) | R;
};
const addc = (c, l) => {
  if (!l) return c;
  const R = Math.min(255, (c & 255) + (l & 255)), G = Math.min(255, ((c >>> 8) & 255) + ((l >>> 8) & 255)), B = Math.min(255, ((c >>> 16) & 255) + ((l >>> 16) & 255));
  return 0xff000000 | (B << 16) | (G << 8) | R;
};
const mix = (c, f, k) => {
  const R = (c & 255) + ((f & 255) - (c & 255)) * k, G = ((c >>> 8) & 255) + (((f >>> 8) & 255) - ((c >>> 8) & 255)) * k, B = ((c >>> 16) & 255) + (((f >>> 16) & 255) - ((c >>> 16) & 255)) * k;
  return 0xff000000 | (B << 16) | (G << 8) | R;
};

const SKY = { city: [0xff2a1621, 0xff4a2436], dungeon: [0xff0d0a10, 0xff0d0a10], arena: [0xff241320, 0xff3a1c2e], home: [0xff120e14, 0xff120e14] };

export class View3D {
  constructor() { this.cam = null; }

  /**
   * Draw the frame. rd: the renderer (its frame holds the actors drawn in 3/4 with item tags, already lit and
   * composited into src32); cam: { x, y, z, yaw } in world pixels; out: Uint32Array vw*vh; zb: Float32Array.
   */
  render(rd, world, cam, out, zb, vw, vh) {
    const L = world.level, tex = bakeTexture(L), f = rd.frame;
    const F = vw / 2 / Math.tan(FOV / 2), hor = Math.round(vh * 0.42);
    const fx = Math.cos(cam.yaw), fy = Math.sin(cam.yaw), rx = -fy, ry = fx;
    const sky = SKY[L.theme] ?? SKY.city, fog = sky[1];
    const amb = AMBIENT[L.theme] ?? [0.5, 0.5, 0.6], lg = rd.lightGrid;
    const pw = tex.pw, col = tex.col, lit = tex.lit, top = tex.top, wall = tex.wall, Lw = L.w, Lh = L.h, elev = L.elev, kinds = L.kinds;
    // sky: a gradient to the horizon
    for (let y = 0; y < vh; y++) {
      const c = y < hor ? mix(sky[0], sky[1], Math.min(1, y / hor)) : fog;
      out.fill(c, y * vw, (y + 1) * vw);
    }
    zb.fill(1e9);
    const light = (wx, wy) => {
      if (!lg) return amb;
      const cx = Math.floor(wx / CELL) - lg.gx0, cy = Math.floor(wy / CELL) - lg.gy0;
      if (cx < 0 || cy < 0 || cx >= lg.gw || cy >= lg.gh) return amb;
      const a = (cy * lg.gw + cx) * 3, b = lg.buf;
      return [Math.min(1.7, b[a]), Math.min(1.7, b[a + 1]), Math.min(1.7, b[a + 2])];
    };
    const ybuf = this.ybuf?.length === vw ? this.ybuf : (this.ybuf = new Int32Array(vw));
    ybuf.fill(vh);

    // ---- terrain: one ray per column, near to far
    for (let sx = 0; sx < vw; sx++) {
      const k = (sx - vw / 2) / F, dx = fx + rx * k, dy = fy + ry * k; // not normalized: the step along it is depth
      let t = 4, ptx = -1, pty = -1, prevTop = -1e9, yb = vh;
      while (t < FAR && yb > 0) {
        const wx = cam.x + dx * t, wy = cam.y + dy * t, tx = Math.floor(wx / T), ty = Math.floor(wy / T);
        let h, isWall = 0, ti = -1;
        if (tx < 0 || ty < 0 || tx >= Lw || ty >= Lh) { h = L.theme === "city" ? 120 : L.theme === "dungeon" ? 96 : 60; isWall = 2; }
        else {
          ti = ty * Lw + tx; h = top[ti]; isWall = wall[ti];
          if (kinds[ti] === K.STAIRS) h = (elev[ti] + 1 - (wy / T - ty)) * E;
        }
        const ys = Math.floor(hor + ((cam.z - h) * F) / t);
        if (ys < yb) {
          const y0 = ys < 0 ? 0 : ys, fogK = Math.min(1, Math.max(0, (t - FAR * 0.45) / (FAR * 0.55)));
          const lv = light(wx, wy);
          const face = isWall && (tx !== ptx || ty !== pty) && h > prevTop + 1; // we just met the side of something tall
          const ewFace = tx !== ptx, shadeF = ewFace ? 0.82 : dy < 0 ? 1 : 0.62;
          for (let y = y0; y < yb; y++) {
            const v = cam.z - ((y - hor) * t) / F; // height seen at this row
            let c, l = 0;
            if (face && v < h - 1.5 && isWall !== 2) {
              // the tile's front face, as drawn in 3/4: u runs along the face, v up it
              const u = ewFace ? tx * T + ((wy - ty * T) | 0) : wx | 0, base = (ty + 1) * T;
              const rowi = Math.max(0, Math.min(tex.ph - 1, base - Math.round(v) + MY));
              c = col[rowi * pw + Math.max(0, Math.min(pw - 1, u))]; l = lit[rowi * pw + Math.max(0, Math.min(pw - 1, u))];
              if (!c) c = 0xff2a2230;
              c = mul(c, lv[0] * shadeF, lv[1] * shadeF, lv[2] * shadeF);
            } else if (isWall === 2) {
              c = mul(0xff1a1418, lv[0], lv[1], lv[2]);
            } else {
              const rowi = Math.max(0, Math.min(tex.ph - 1, (wy | 0) - Math.round(h) + MY)), ci = rowi * pw + Math.max(0, Math.min(pw - 1, wx | 0));
              c = col[ci] || 0xff201a24; l = lit[ci];
              c = mul(c, lv[0], lv[1], lv[2]);
            }
            c = addc(c, l);
            if (fogK > 0) c = mix(c, fog, fogK);
            out[y * vw + sx] = c;
            zb[y * vw + sx] = t;
          }
          yb = y0;
        }
        ptx = tx; pty = ty; prevTop = h;
        t += 0.6 + t * 0.008;
      }
      ybuf[sx] = yb;
    }

    // ---- actors, props, spells: billboards from the tagged 3/4 frame
    const W = f.w, H = f.h, ox = f.ox, oy = f.oy, ids = f.ids, flat = f.flat, dep = f.depth, src = rd.src32, fc = f.color, fl = f.light;
    const items = rd.items3d, n = items.length;
    const minX = this.minX?.length >= n ? this.minX : (this.minX = new Float32Array(Math.max(64, n * 2)));
    const maxX = this.maxX?.length >= n ? this.maxX : (this.maxX = new Float32Array(Math.max(64, n * 2)));
    minX.fill(1e9, 0, n); maxX.fill(-1e9, 0, n);
    for (let i = 0, N = W * H; i < N; i++) {
      if (!fc[i] && !fl[i]) continue;
      const id = ids[i];
      if (!id || flat[i]) continue;
      const x = i % W;
      if (x < minX[id]) minX[id] = x;
      if (x > maxX[id]) maxX[id] = x;
    }
    const project = (px, py, h) => {
      const qx = px - cam.x, qy = py - cam.y, d = qx * fx + qy * fy;
      if (d < 10) return null;
      return [vw / 2 + ((qx * rx + qy * ry) * F) / d, hor + ((cam.z - h) * F) / d, d];
    };
    for (let sy = 0; sy < H; sy++) {
      for (let sx = 0; sx < W; sx++) {
        const i = sy * W + sx;
        if (!fc[i] && !fl[i]) continue;
        const id = ids[i], d = dep[i], wy = oy + sy;
        let p, over = false;
        if (!id || flat[i]) {
          // lying on the ground: where it was drawn, at the height it was drawn at
          const z = d > -1e8 && d < 5e5 ? Math.max(0, (d - wy) * 0.5) : 0;
          p = project(ox + sx + 0.5, wy + z, z);
        } else {
          const it = items[id];
          if (!it) continue;
          over = d >= 5e5 || it.over;
          const pivot = it.x ?? ox + (minX[id] + maxX[id] + 1) / 2, h = it.y - wy;
          const off = ox + sx + 0.5 - pivot;
          p = project(pivot, it.y, 0);
          if (!p) continue;
          // stand the sprite up: offset sideways along the camera's right, up by the pixel's height
          const sc = F / p[2];
          p = [p[0] + off * sc, hor + ((cam.z - h) * F) / p[2], p[2]];
        }
        if (!p) continue;
        const sc = F / p[2], x0 = Math.floor(p[0]), y0 = Math.floor(p[1]), x1 = Math.ceil(p[0] + sc), y1 = Math.ceil(p[1] + sc);
        if (x1 <= 0 || y1 <= 0 || x0 >= vw || y0 >= vh) continue;
        const dz = over ? -1 : p[2] - 1, c = src[i] | 0xff000000, glow = !fc[i];
        for (let yy = Math.max(0, y0); yy < Math.min(vh, y1); yy++)
          for (let xx = Math.max(0, x0), k = yy * vw + xx; xx < Math.min(vw, x1); xx++, k++)
            if (dz <= zb[k]) {
              if (glow) out[k] = addc(out[k], c & 0xffffff); // light alone (halos, glows) adds to what is behind
              else { zb[k] = dz; out[k] = c; }
            }
      }
    }
  }
}
