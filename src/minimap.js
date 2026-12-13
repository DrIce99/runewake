// Exploration and the map. The world remembers which tiles Wren has seen: every tenth of a second rays go out
// from her to her sight radius and stop at walls, so a room behind a wall stays dark until she looks into it.
// The minimap (top right) follows her; the map key (M) opens the whole level, fitted to the screen.
import { T, K } from "./engine/level.js";

export const SIGHT = 9; // tiles
const RAYS = 120;

const rgba = (hex, a = 255) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a]; };
const COL = {
  floor: rgba("#38334f"), floorHi: rgba("#4a4566"), floorHi2: rgba("#5a5478"), wall: rgba("#8c86ad"), stairs: rgba("#635e83"),
  hostile: rgba("#4a1f3d"), barrier: rgba("#ff3d7f"), now: rgba("#efe6d8", 40),
  player: rgba("#3ff0d8"), enemy: rgba("#ff3d7f"), mark: rgba("#f2b63d"), exit: rgba("#9ffbee"),
};

const MARKS = {}; // special rooms' own colours, by hex

// ---------------------------------------------------------------- exploration
/** Remember what can be seen from (x, y): marks level.seen (ever) and level.inView (this instant). */
export function explore(level, x, y) {
  const n = level.w * level.h;
  level.seen ??= new Uint8Array(n);
  level.inView = new Uint8Array(n);
  const ox = x / T, oy = y / T;
  let fresh = 0;
  const mark = (tx, ty) => {
    if (tx < 0 || ty < 0 || tx >= level.w || ty >= level.h) return;
    const i = ty * level.w + tx;
    level.inView[i] = 1;
    if (!level.seen[i]) { level.seen[i] = 1; fresh++; }
  };
  mark(Math.floor(ox), Math.floor(oy));
  for (let r = 0; r < RAYS; r++) {
    const a = (r / RAYS) * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a);
    for (let s = 0.5; s <= SIGHT; s += 0.5) {
      const tx = Math.floor(ox + dx * s), ty = Math.floor(oy + dy * s);
      mark(tx, ty);
      const k = level.kind(tx, ty);
      if (k === K.WALL || k === K.BLOCK || k === K.VOID) break; // you see the wall, not past it
    }
  }
  return fresh;
}
export const encodeSeen = (a) => { let s = ""; for (let i = 0; i < a.length; i += 8) { let b = 0; for (let j = 0; j < 8; j++) if (a[i + j]) b |= 1 << j; s += String.fromCharCode(b); } return btoa(s); };
export function decodeSeen(str, n) {
  const a = new Uint8Array(n);
  try { const s = atob(str); for (let i = 0; i < n; i++) a[i] = (s.charCodeAt(i >> 3) >> (i & 7)) & 1; } catch {}
  return a;
}

// ---------------------------------------------------------------- drawing
/** Colour of a seen tile. */
function tileColor(level, tx, ty, hostile) {
  const k = level.kind(tx, ty);
  if (level.dyn[ty * level.w + tx] === 1) return COL.barrier;
  if (k === K.WALL || k === K.BLOCK) return COL.wall;
  if (k === K.VOID) return null;
  if (k === K.STAIRS) return COL.stairs;
  const e = level.lvl(tx, ty);
  if (hostile?.[ty * level.w + tx]) return COL.hostile;
  return e >= 2 ? COL.floorHi2 : e === 1 || k === K.ALT ? COL.floorHi : COL.floor;
}
/** Dungeon rooms still holding Hexborn tint their floor: you can see at a glance where the fights are left. */
function hostileMask(world) {
  const rooms = world.scene.rooms, L = world.level;
  if (!rooms) return null;
  const m = new Uint8Array(L.w * L.h);
  for (const r of rooms) if (r.state !== "cleared") for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) m[y * L.w + x] = 1;
  return m;
}
/** Points of interest: exits, stairs, doors, people. Only shown once their tile has been seen. */
function marks(world) {
  const L = world.level, out = [];
  for (const pk of world.pickups) if (pk.weapon) out.push({ x: pk.x, y: pk.y, c: COL.mark });
  for (const it of world.interactables) {
    if (!it.label && !it.mark) continue;
    out.push({ x: it.x, y: it.y, c: it.mark ? (MARKS[it.mark] ??= rgba(it.mark)) : /Scendi|Risali|Torna|città/.test(it.label ?? "") ? COL.exit : COL.mark });
  }
  return out.filter((m) => { const tx = Math.floor(m.x / T), ty = Math.floor(m.y / T); return L.seen?.[ty * L.w + tx]; });
}

/**
 * Draw a window of the level into an ImageData: (cx, cy) is the centre in tiles, s pixels per tile.
 * Fog: what was never seen stays empty; what is in sight now is a shade brighter.
 */
export function drawMap(img, world, cx, cy, s, { full = false } = {}) {
  const L = world.level, d = img.data, W = img.width, H = img.height;
  d.fill(0);
  if (!L.seen) return;
  const hostile = hostileMask(world);
  const tx0 = Math.floor(cx - W / s / 2), ty0 = Math.floor(cy - H / s / 2);
  const offX = Math.round((cx - W / s / 2 - tx0) * s), offY = Math.round((cy - H / s / 2 - ty0) * s);
  const tw = Math.ceil(W / s) + 2, th = Math.ceil(H / s) + 2;
  const put = (x, y, c, a = c[3]) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 4;
    if (a >= 255) { d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; return; }
    const k = a / 255; d[i] = d[i] * (1 - k) + c[0] * k; d[i + 1] = d[i + 1] * (1 - k) + c[1] * k; d[i + 2] = d[i + 2] * (1 - k) + c[2] * k; d[i + 3] = Math.max(d[i + 3], a);
  };
  for (let j = 0; j < th; j++)
    for (let i = 0; i < tw; i++) {
      const tx = tx0 + i, ty = ty0 + j;
      if (tx < 0 || ty < 0 || tx >= L.w || ty >= L.h || !L.seen[ty * L.w + tx]) continue;
      const c = tileColor(L, tx, ty, hostile);
      if (!c) continue;
      const lit = L.inView?.[ty * L.w + tx];
      for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
        const px = i * s + x - offX, py = j * s + y - offY;
        put(px, py, c);
        if (lit) put(px, py, COL.now);
      }
    }
  const toPx = (wx, wy) => [Math.round((wx / T - tx0) * s - offX), Math.round((wy / T - ty0) * s - offY)];
  const dot = (wx, wy, c, r) => { const [x, y] = toPx(wx, wy); for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.abs(i) + Math.abs(j) <= r) put(x + i, y + j, c); };
  for (const m of marks(world)) dot(m.x, m.y, m.c, full ? 2 : 1);
  // the Hexborn: only the ones in sight right now
  for (const e of world.enemies) {
    if (!e.alive) continue;
    const tx = Math.floor(e.x / T), ty = Math.floor(e.y / T);
    if (L.inView?.[ty * L.w + tx]) dot(e.x, e.y, COL.enemy, e.T.boss ? (full ? 2 : 1) : full ? 1 : 0);
  }
  // Wren: a dot and a notch toward where she faces
  const p = world.player;
  if (p) {
    dot(p.x, p.y, COL.player, full ? 2 : 1);
    const [x, y] = toPx(p.x, p.y), r = full ? 4 : 3;
    put(Math.round(x + Math.cos(p.face) * r), Math.round(y + Math.sin(p.face) * r), COL.player);
  }
}
/** How much of the level's walkable ground has been seen, 0..1. */
export function explored(level) {
  if (!level.seen) return 0;
  let a = 0, b = 0;
  for (let i = 0; i < level.kinds.length; i++) {
    const k = level.kinds[i];
    if (k === K.VOID || k === K.WALL || k === K.BLOCK) continue;
    b++; if (level.seen[i]) a++;
  }
  return b ? a / b : 0;
}
