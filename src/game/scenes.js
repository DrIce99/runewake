// The places: Wren's home, the city of Velgrim, the Arena (waves) and the Pozzo (procedural floors).
import { Level, K, T, E } from "../engine/level.js";
import { Box, drawBox, lamp, npcBlock, townsperson, portal, well, door, gate } from "./props.js";
import { Enemy } from "./enemies.js";
import { Pickup, WeaponPickup, ScrollPickup, MaterialPickup } from "./pickups.js";
import { rollMaterial, MATERIALS } from "./materials.js";
import { unowned } from "./weapons.js";
import { planFloor, shapeRoom, layTraps, furnish, padProps, makeElite, trapDrawables, trapTick, SPECIAL, spawnPortal, lootBeam } from "./rooms.js";

/** A spell scroll from a pool: one not known yet if possible (a known one refills Etere). */
function scrollDrop(game, pool) {
  const known = game.save.spells?.known ?? [], fresh = pool.filter((id) => !known.includes(id));
  return fresh.length ? fresh[Math.floor(Math.random() * fresh.length)] : pool[Math.floor(Math.random() * pool.length)];
}
/** Pick a weapon to drop from a pool: one not owned yet if possible, else one you have (it becomes experience). */
function weaponDrop(game, pool) {
  const fresh = unowned(game.save).filter((id) => pool.includes(id));
  return fresh.length ? fresh[Math.floor(Math.random() * fresh.length)] : pool[Math.floor(Math.random() * pool.length)];
}
import { NPCS } from "./story.js";
import { C, R, RAMPS } from "../palette.js";
import { sfx } from "../engine/audio.js";
import { rng } from "../../vendor/pixelfx/core/index.js";

const S = R.stone;
function grid(w, h, fill = K.VOID) {
  const kinds = new Uint8Array(w * h).fill(fill), heights = new Uint8Array(w * h), elev = new Uint8Array(w * h);
  const g = {
    w, h, kinds, heights, elev,
    raise(x0, y0, x1, y1, e) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (x >= 0 && y >= 0 && x < w && y < h) elev[y * w + x] = e; },
    /** A flight of stairs climbing north from street level e0 to e0 + n, columns x0..x1, top row yTop. */
    stairs(x0, x1, yTop, e0, n) { for (let k = 0; k < n; k++) for (let x = x0; x <= x1; x++) { g.set(x, yTop + k, K.STAIRS); elev[(yTop + k) * w + x] = e0 + n - 1 - k; } },
    set(x, y, k, hh = 0) { if (x < 0 || y < 0 || x >= w || y >= h) return; kinds[y * w + x] = k; heights[y * w + x] = hh; },
    get(x, y) { return x < 0 || y < 0 || x >= w || y >= h ? K.VOID : kinds[y * w + x]; },
    rect(x0, y0, x1, y1, k, hh = 0) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g.set(x, y, k, hh); },
  };
  return g;
}
const talk = (id) => (game) => game.ui.dialog(NPCS[id].lines);

// =================================================================== HOME
export function buildHome(game, from) {
  const g = grid(22, 15);
  g.rect(1, 2, 20, 13, K.FLOOR);
  g.rect(0, 0, 21, 1, K.WALL, 26);
  g.rect(0, 0, 0, 14, K.WALL, 26);
  g.rect(21, 0, 21, 14, K.WALL, 26);
  g.rect(0, 14, 21, 14, K.WALL, 10);
  g.rect(10, 14, 11, 14, K.EDGE);
  g.rect(7, 6, 14, 10, K.ALT);
  const level = new Level({
    w: 22, h: 15, theme: "home", kinds: g.kinds, heights: g.heights,
    lights: [
      { x: 176, y: 130, r: 70, c: R.aether[3], k: 0.35 },
      { x: 296, y: 40, r: 40, c: R.aether[4], k: 0.6 },
      { x: 300, y: 172, r: 46, c: R.seal[3], k: 0.7 },
      { x: 56, y: 56, r: 30, c: R.seal[2], k: 0.4 },
    ],
  });
  const bed = new Box({ x: 56, y: 70, w: 30, d: 22, h: 8, col: { front: R.wood[3], edge: R.wood[4], lip: R.wood[4], base: R.wood[1], top: R.aether[3], rim: R.aether[2] } });
  bed.extra = (rd) => { for (let j = 0; j < 6; j++) for (let i = 0; i < 22; i++) rd.put(45 + i, 40 + j, j === 0 ? C.osso : RAMPS.bone && R.bone[4]); };
  const shelf = new Box({ x: 200, y: 34, w: 40, d: 6, h: 34, col: { front: R.wood[2], edge: R.wood[3], lip: R.wood[4], base: R.wood[1], top: R.wood[3], rim: R.wood[4],
    frontFn: (i, j) => { if (j % 11 === 0) return R.wood[4]; const k = (i * 7 + Math.floor(j / 11) * 13) % 9; return k < 2 ? R.hex[2] : k < 4 ? R.aether[2] : k < 6 ? R.seal[2] : k < 7 ? S[6] : R.wood[1]; } } });
  const desk = new Box({ x: 296, y: 50, w: 36, d: 10, h: 12, col: { front: R.wood[2], edge: R.wood[3], lip: R.wood[4], base: R.wood[1], top: R.wood[4], rim: R.wood[5] } });
  desk.extra = (rd, w) => {
    // the terminal: a screen of scrolling aether text
    for (let j = 0; j < 14; j++) for (let i = 0; i < 20; i++) {
      const edge = i === 0 || i === 19 || j === 0 || j === 13;
      const line = !edge && j % 3 === 1 && i > 1 && i < 4 + ((Math.floor(w.time * 3) + j * 5 + i) % 15);
      const c = edge ? S[2] : line ? R.aether[5] : R.aether[1];
      rd.put(286 + i, 22 + j, c);
      if (line) rd.light(286 + i, 22 + j, R.aether[4], 0.5);
    }
  };
  const forge = new Box({ x: 300, y: 182, w: 24, d: 12, h: 16, col: { front: S[4], edge: S[6], lip: S[7], base: S[2], top: S[5], rim: S[7] } });
  forge.extra = (rd, w) => {
    const pulse = 0.6 + Math.sin(w.time * 2.5) * 0.3;
    for (let j = 0; j < 6; j++) for (let i = 0; i < 12; i++) { const c = j < 2 ? R.seal[5] : R.seal[3]; rd.put(294 + i, 156 + j, c); rd.light(294 + i, 156 + j, R.seal[4], 0.5 * pulse); }
    const em = (w.time * 1.3) % 1;
    rd.put(298 + Math.sin(w.time * 5) * 3, 152 - em * 20, R.seal[5], 1 - em);
  };
  const table = new Box({ x: 176, y: 140, w: 26, d: 14, h: 9, col: { front: R.wood[2], edge: R.wood[3], lip: R.wood[4], base: R.wood[1], top: R.wood[4], rim: R.wood[5] } });
  table.extra = (rd, w) => { rd.put(172, 116, R.aether[5]); rd.put(173, 116, R.aether[6]); const p = rd.p; p.reset(); p.place(0, 0); p.glow(172.5, 116, 10, R.aether[5], 0.4); };
  const props = [bed, shelf, desk, forge, table, door(176, 226)];
  const spawn = from === "city" ? { x: 176, y: 212, face: -Math.PI / 2 } : { x: 60, y: 96, face: Math.PI / 2 };
  // the first scroll waits on the bookshelf until it's read
  const firstScroll = !(game.save.spells?.known ?? []).includes("cura") && !game.save.found?.homeScroll;
  return {
    name: "home", title: "Casa di Wren", subtitle: "Via Ferrolume, 9", level, props, spawn, hub: true,
    onEnter: firstScroll ? (w) => w.pickups.push(new ScrollPickup("cura", 220, 56, () => { game.save.found.homeScroll = true; game.persist(); })) : null,
    interactables: [
      { x: 220, y: 44, r: 20, label: "Grimorio", action: (game) => game.ui.grimoire() },
      { x: 176, y: 220, r: 22, label: "Esci in città", action: (game) => game.goto("city", "home") },
      { x: 296, y: 64, r: 24, label: "Archivio dei frammenti", action: (game) => game.ui.archive() },
      { x: 300, y: 196, r: 24, label: "Forgia: combo, abilità e suprema", action: (game) => game.ui.forge(true) },
      { x: 56, y: 84, r: 24, label: "Riposa", action: (game) => { game.world.player.hp = game.world.player.maxHp; game.ui.dialog([["Wren", "Qualche ora di sonno. La lama ronza anche nei sogni."]]); } },
    ],
  };
}

// =================================================================== CITY
// =================================================================== CITY
// Velgrim climbs a hill in five levels: the Lower Town by the south wall (0), the Middle Ring around the Well (1),
// the West and East quarters (2), the Alto Rintocco with the Arena (3) and the Belvedere tower (4). The edges of
// every level are irregular (wobbly ellipses), streets bend from square to square, and buildings are composite
// shapes (an L, a T, a block with a wing). Streets climb with flights of stairs (they rise to the north).
export function buildCity(game, from) {
  const W = 96, H = 76, g = grid(W, H, K.FLOOR), R0 = rng(4242);
  const E = g.elev;
  /** A level: a wobbly ellipse, everything inside raised to at least e. */
  const level = (cx, cy, rx, ry, e, seed) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const a = Math.atan2((y - cy) / ry, (x - cx) / rx), wob = 1 + 0.14 * Math.sin(a * 3 + seed) + 0.08 * Math.sin(a * 7 + seed * 2.3);
      if (((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 < wob * wob && E[y * W + x] < e) E[y * W + x] = e;
    }
  };
  level(48, 40, 40, 17, 1, 1.3); level(22, 30, 18, 14, 1, 2.1); level(76, 31, 18, 13, 1, 0.4); // Middle Ring
  level(19, 20, 15, 11, 2, 3.7); level(78, 19, 15, 10, 2, 5.1);                                 // West and East quarters
  level(48, 13, 21, 9, 3, 0.9); level(36, 9, 10, 6, 3, 2.6);                                    // Alto Rintocco
  level(66, 8, 6, 5, 4, 1.7);                                                                    // Belvedere
  for (let x = 0; x < W; x++) { E[x] = Math.max(E[x], 3); E[W + x] = Math.max(E[W + x], 3); }
  // smooth the edges: no one-tile notches or spurs (they read as invisible walls)
  for (let pass = 0; pass < 3; pass++) {
    const src = E.slice();
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const n = [src[y * W + x - 1], src[y * W + x + 1], src[(y - 1) * W + x], src[(y + 1) * W + x]], v = src[y * W + x];
      const hi = n.filter((q) => q > v).length, lo = n.filter((q) => q < v).length;
      if (hi >= 3) E[y * W + x] = Math.min(...n.filter((q) => q > v));
      else if (lo >= 3) E[y * W + x] = Math.max(...n.filter((q) => q < v));
    }
  }

  // keep-clear: streets, squares, the ground around stairs; nothing gets built there
  const clear = new Uint8Array(W * H);
  const clr = (x, y, r = 2) => { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const X = x + i, Y = y + j; if (X >= 0 && Y >= 0 && X < W && Y < H) clear[Y * W + X] = 1; } };
  const street = (pts, r = 2) => {
    for (let k = 0; k + 1 < pts.length; k++) {
      const [x0, y0] = pts[k], [x1, y1] = pts[k + 1], n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2);
      for (let s = 0; s <= n; s++) clr(Math.round(x0 + ((x1 - x0) * s) / n), Math.round(y0 + ((y1 - y0) * s) / n), r);
    }
  };
  const square = (cx, cy, rx, ry) => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 < 1) { clear[y * W + x] = 1; g.set(x, y, K.ALT); } };

  /**
   * A flight of stairs climbing north at columns x0..x1 from level lo (south) to hi (north), its top edge at row y:
   * the ground around is squared off so the steps meet straight edges.
   */
  const flight = (x0, x1, y, lo, hi) => {
    const n = hi - lo;
    for (let x = x0 - 1; x <= x1 + 1; x++) {
      for (let j = y - 3; j <= y; j++) if (j >= 0) E[j * W + x] = hi;
      for (let j = y + 1; j <= y + 3; j++) if (j < H) E[j * W + x] = lo;
    }
    g.stairs(x0, x1, y + 2 - n, lo, n);
    street([[x0 + (x1 - x0) / 2, y - 3], [x0 + (x1 - x0) / 2, y + 4]], Math.ceil((x1 - x0) / 2) + 1);
  };

  // the streets: Wren's door in the Lower Town, up to the Well square, then to both quarters and the Alto
  square(48, 41, 9, 5);                    // the Well square (Middle Ring)
  square(26, 63, 7, 4);                    // the Market (Lower Town)
  square(48, 12, 8, 4);                    // the Arena forecourt (Alto Rintocco)
  square(19, 21, 5, 3); square(78, 20, 5, 3);
  street([[70, 65], [60, 66], [52, 60], [48, 50]]);
  street([[26, 63], [36, 58], [44, 56], [48, 48]]);
  street([[48, 41], [36, 38], [26, 33], [20, 25]]);
  street([[48, 41], [60, 38], [72, 33], [78, 24]]);
  street([[48, 37], [48, 20], [48, 14]]);
  street([[20, 21], [30, 16], [38, 12], [44, 12]]);
  street([[78, 20], [68, 15], [58, 12], [52, 12]]);
  street([[52, 12], [62, 11], [66, 9]], 1);
  street([[12, 60], [26, 63]]); street([[84, 62], [70, 64]]); street([[86, 44], [72, 40]]); street([[8, 42], [22, 38]]);

  // flights where the streets climb (edges squared off around each)
  const edgeRow = (x, from) => { let y = from; while (y > 2 && E[(y - 1) * W + x] <= E[y * W + x]) y--; return y - 1; };
  const autoFlight = (x0, x1, yGuess) => {
    // find the edge just north of yGuess on the middle column, and the levels on both sides
    const xm = Math.round((x0 + x1) / 2), ye = edgeRow(xm, yGuess), hi = E[ye * W + xm], lo = E[(ye + 1) * W + xm];
    if (hi > lo) flight(x0, x1, ye, lo, hi);
  };
  autoFlight(46, 50, 56);   // Lower Town -> Middle Ring, the main stair
  autoFlight(10, 12, 58);   // west, from the Market
  autoFlight(82, 84, 58);   // east, from the docks
  autoFlight(46, 50, 30);   // Middle Ring -> Alto Rintocco, the grand stair
  autoFlight(19, 21, 34);   // Middle Ring -> West quarter
  autoFlight(77, 79, 34);   // Middle Ring -> East quarter
  autoFlight(36, 37, 20);   // West quarter -> Alto
  autoFlight(62, 63, 20);   // East quarter -> Alto
  autoFlight(65, 67, 16);   // Alto -> Belvedere

  // the outer walls (after the levels: they stand on whatever is there)
  g.rect(0, 0, W - 1, 1, K.WALL, 26);
  g.rect(0, 0, 0, H - 1, K.WALL, 26);
  g.rect(W - 1, 0, W - 1, H - 1, K.WALL, 26);
  g.rect(0, H - 1, W - 1, H - 1, K.WALL, 10);

  // buildings: composite shapes, on one level each, never on a street or across an edge
  const free = (x0, y0, x1, y1) => {
    if (x0 < 2 || y0 < 3 || x1 > W - 3 || y1 > H - 3) return false;
    const e = E[y0 * W + x0];
    for (let y = y0 - 1; y <= y1 + 1; y++) for (let x = x0 - 1; x <= x1 + 1; x++) {
      const k = g.get(x, y);
      if (clear[y * W + x] || E[y * W + x] !== e || (k !== K.FLOOR && k !== K.EDGE)) return false;
    }
    return true;
  };
  const blocks = [];
  const put = (rects, h) => {
    for (const [x0, y0, x1, y1] of rects) for (let y = y0 - 1; y <= y1 + 1; y++) for (let x = x0 - 1; x <= x1 + 1; x++) if (g.get(x, y) === K.FLOOR) g.set(x, y, K.EDGE);
    for (const [x0, y0, x1, y1] of rects) g.rect(x0, y0, x1, y1, K.BLOCK, h);
    blocks.push(rects);
  };
  put([[66, 59, 74, 63], [72, 57, 74, 58]], 48); // Wren's house: the door is on its south face
  for (let tries = 0; tries < 2600 && blocks.length < 46; tries++) {
    const x0 = R0.int(2, W - 12), y0 = R0.int(3, H - 10), w = R0.int(4, 9), d = R0.int(3, 6);
    const main = [x0, y0, x0 + w - 1, y0 + d - 1];
    if (!free(...main)) continue;
    const rects = [main], shape = R0.int(0, 3);
    // an L (a wing at one end), a T (a wing in the middle), or a stepped block
    if (shape === 1) { const wx = R0.int(0, 1) ? main[0] : main[2] - 2; const wing = [wx, main[3] + 1, wx + 2, main[3] + R0.int(2, 4)]; if (free(...wing)) rects.push(wing); }
    else if (shape === 2) { const mx = Math.floor((main[0] + main[2]) / 2) - 1; const wing = [mx, main[1] - R0.int(2, 3), mx + 2, main[1] - 1]; if (free(...wing)) rects.push(wing); }
    else if (shape === 3) { const st = [main[2] + 1, main[1] + 1, main[2] + R0.int(2, 3), main[3]]; if (free(...st)) rects.push(st); }
    put(rects, [40, 48, 56, 64, 72][R0.int(0, 4)]);
  }
  // Wren's house in the Lower Town (door on its south face) and the Arena, a great hall on the Alto Rintocco
  put([[39, 3, 57, 7], [42, 2, 54, 2]], 80);

  const lights = [], props = [];
  const lampAt = (x, y, c = R.aether[4]) => { props.push(lamp(x, y)); lights.push({ x: x + 0.5, y: y - 4, r: 44, c, k: 0.55 }); };
  // lamps along the streets, every few tiles, on free ground
  const lampSpots = [[44, 56], [52, 56], [62, 60], [36, 58], [30, 60], [40, 38], [56, 38], [30, 34], [66, 35], [45, 24], [51, 24], [26, 18], [72, 17],
    [42, 14], [55, 14], [20, 26], [77, 26], [14, 60], [80, 62], [63, 66], [60, 44], [36, 44], [64, 10], [84, 44], [12, 42]];
  for (const [x, y] of lampSpots) if (!g.get(x, y) || g.get(x, y) === K.FLOOR || g.get(x, y) === K.ALT) lampAt(x * T + 8, y * T + 8);
  lights.push({ x: 48 * T + 8, y: 41 * T, r: 80, c: R.hex[2], k: 0.5 });    // the Well's glow
  lights.push({ x: 48 * T + 8, y: 9 * T, r: 70, c: R.seal[3], k: 0.45 });   // the Arena gate
  lights.push({ x: 26 * T, y: 63 * T, r: 70, c: R.seal[2], k: 0.4 });       // the Market's braziers

  const lvl = new Level({
    w: W, h: H, theme: "city", kinds: g.kinds, heights: g.heights, elev: E, lights,
    conduits: [{ x0: 40 * T, y0: 48 * T, x1: 56 * T, y1: 48 * T + 4 }, { x0: 48 * T - 2, y0: 14 * T, x1: 48 * T + 2, y1: 36 * T }],
  });
  const homeX = 70 * T + 8, homeY = 65 * T;
  props.push(well(48 * T + 8, 41 * T + 8));
  props.push(door(homeX, homeY - 10));
  props.push(gate(48 * T + 8, 8 * T + 2));
  const npcs = [
    ["mira", 52 * T, 12 * T + 8, C.sigillo], ["ottone", 54 * T, 42 * T, C.hexm], ["lume", 24 * T, 21 * T, R.aether[5]], ["sera", 26 * T, 62 * T, R.seal[4]], ["bimbo", 60 * T, 61 * T, R.aether[5]],
  ];
  const inter = [
    { x: homeX, y: homeY, r: 22, label: "Entra in casa", action: (game) => game.goto("home", "city") },
    { x: 48 * T + 8, y: 9 * T + 12, r: 26, label: "Entra nell'Arena del Rintocco (ondate)", action: (game) => game.goto("arena") },
    { x: 48 * T + 8, y: 42 * T + 4, r: 32, label: "Scendi nel Pozzo di Velgrim (dungeon)", action: (game) => game.goto("dungeon", 1) },
  ];
  for (const [id, x, y] of npcs) {
    props.push(townsperson(x, y, id, NPCS[id].name, id === "mira" ? { pose: { weapon: "spear", fx: 7, fy: -22, sa: -1.45, bx: 3, by: -26, two: false } } : {}));
    inter.push({ x, y: y + 4, r: 24, label: `Parla con ${NPCS[id].name}`, action: talk(id) });
  }
  const spawn = from === "arena" ? { x: 48 * T + 8, y: 10 * T + 12, face: Math.PI / 2 } : from === "dungeon" ? { x: 48 * T + 8, y: 44 * T, face: Math.PI / 2 } : { x: homeX, y: homeY + 10, face: Math.PI / 2 };
  const scene = { name: "city", title: "Velgrim", subtitle: "Quartiere del Rintocco", level: lvl, props, interactables: inter, spawn, hub: true };
  if (!game.save.weapons?.lancia && !game.save.found?.cityLance) {
    // a spear forgotten in the farthest corner of the city: a reward for exploring (the map shows it once seen)
    const far = farthestTile(lvl, Math.floor(homeX / T), Math.floor((homeY + 10) / T));
    scene.onEnter = (w) => w.pickups.push(new WeaponPickup("lancia", far.x * T + 8, far.y * T + 10, () => { game.save.found.cityLance = true; game.persist(); }));
  }
  return scene;
}

/** The walkable tile farthest (in steps) from a starting tile: where things get hidden. */
function farthestTile(level, sx, sy) {
  const dist = new Int32Array(level.w * level.h).fill(-1), q = [[sx, sy]];
  dist[sy * level.w + sx] = 0;
  let best = { x: sx, y: sy }, bd = 0;
  while (q.length) {
    const [x, y] = q.shift(), d = dist[y * level.w + x];
    if (d > bd) { bd = d; best = { x, y }; }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= level.w || ny >= level.h || dist[ny * level.w + nx] !== -1 || !level.canStep(x, y, nx, ny)) continue;
      dist[ny * level.w + nx] = d + 1; q.push([nx, ny]);
    }
  }
  return best;
}

// =================================================================== ARENA (waves)
function waveRoster(n) {
  if (n % 5 === 0) return ["warden", ...Array(Math.floor(n / 5)).fill("husk")];
  const out = [];
  let budget = 1.5 + n * 0.95;
  const pool = [["husk", 1, 1], ["gunner", 1.5, 2], ["mistico", 1.6, 3], ["lancer", 2, 3]].filter(([, , from]) => n >= from);
  while (budget > 0.9) {
    const [t, cost] = pool[Math.floor(Math.random() * pool.length)];
    out.push(t);
    budget -= cost;
  }
  return out;
}

export function buildArena(game) {
  // a wide ring: room to dodge, circle and kite (it will matter even more once the camera goes 3D)
  const W = 58, H = 42, g = grid(W, H), cx = 29, cy = 21, RX = 26, RY = 18;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const d = ((x + 0.5 - cx) / RX) ** 2 + ((y + 0.5 - cy) / RY) ** 2;
      if (d < 1) g.set(x, y, K.FLOOR);
      else if (d < 1.45) g.set(x, y, K.WALL, y > cy + 3 ? 10 : 26);
    }
  const level = new Level({ w: W, h: H, theme: "arena", kinds: g.kinds, heights: g.heights, rings: [300, 225, 90],
    lights: [{ x: W * T / 2, y: H * T / 2, r: 200, c: R.hex[1], k: 0.22 }, ...[0, 1, 2, 3, 4, 5].map((i) => ({ x: W * T / 2 + Math.cos(i * Math.PI / 3) * 330, y: H * T / 2 + Math.sin(i * Math.PI / 3) * 230, r: 70, c: R.aether[3], k: 0.3 }))] });
  const center = { x: W * T / 2, y: H * T / 2 + 10 };
  const exit = portal(center.x, center.y - 4);
  const scene = {
    name: "arena", title: "Arena del Rintocco", subtitle: "Simulazione di nuclei Hexborn", level, props: [], interactables: [], spawn: { x: center.x, y: center.y + 60, face: -Math.PI / 2 }, combat: true,
    wave: 0, state: "intro", timer: 1.2, queue: [], alive: 0, exitOn: false,
    update(w, edt, rdt) {
      this.timer -= rdt;
      if (game.coop?.isClient) {
        // a guest's Arena follows the host's waves (netState and mirror below)
        const boss = w.enemies.find((e) => e.T.boss && e.alive);
        game.ui.boss(boss ? { name: boss.T.name, hp: boss.hp / boss.maxHp, daze: boss.daze / boss.T.dazeMax } : null);
        game.ui.status(this.state === "fight" ? `Ondata ${this.wave}` : this.state === "break" ? `Pausa: ${Math.max(0, Math.ceil(this.timer))}` : `Ondata ${this.wave + 1}`, this.state === "fight" ? `${w.enemies.filter((e) => e.alive).length} nemici` : "");
        return;
      }
      if (this.state === "intro" && this.timer <= 0) this.startWave(w);
      if (this.state === "fight") {
        this.spawnT -= edt;
        const living = w.enemies.filter((e) => e.alive).length;
        if (this.queue.length && this.spawnT <= 0 && living < 6) { this.spawnOne(w, this.queue.shift()); this.spawnT = 0.3; }
        if (!this.queue.length && living === 0) this.clearWave(w);
        const boss = w.enemies.find((e) => e.T.boss && e.alive);
        game.ui.boss(boss ? { name: boss.T.name, hp: boss.hp / boss.maxHp, daze: boss.daze / boss.T.dazeMax } : null);
      }
      if (this.state === "break" && this.timer <= 0) { this.setExit(w, false); this.state = "intro"; this.timer = 0.8; game.coop?.event("setExit", false); }
      game.ui.status(this.state === "fight" ? `Ondata ${this.wave}` : this.state === "break" ? `Pausa: ${Math.ceil(this.timer)}` : `Ondata ${this.wave + 1}`, this.state === "fight" ? `${w.enemies.filter((e) => e.alive).length + this.queue.length} nemici` : this.state === "break" ? "Il portale riporta in città" : "");
    },
    netState(w, sx) { if (sx.st !== "break" || this.state === "break") this.timer = sx.timer; },
    mirror: {
      startWave(w, n) { this.wave = n - 1; this.startWave(w); this.queue = []; },
      clearWave(w, n) { this.wave = n; this.clearWave(w); },
      setExit(w, on) { this.setExit(w, on); if (!on) this.state = "intro"; },
    },
    startWave(w) {
      this.wave++;
      game.coop?.event("startWave", this.wave);
      this.queue = waveRoster(this.wave);
      this.state = "fight";
      this.spawnT = 0;
      game.ui.banner(`Ondata ${this.wave}`, this.wave % 5 === 0 ? "Il Custode si risveglia" : "");
      sfx("wave");
    },
    spawnOne(w, type) {
      const p = w.player;
      let x, y, tries = 0;
      do {
        const a = Math.random() * Math.PI * 2, r = Math.random();
        x = center.x + Math.cos(a) * 340 * Math.sqrt(r);
        y = center.y - 10 + Math.sin(a) * 230 * Math.sqrt(r);
        tries++;
      } while ((level.boxHits(x, y, 8, 6) || Math.hypot(x - p.x, y - p.y) < 110 || Math.hypot(x - p.x, y - p.y) > 300) && tries < 80);
      const party = 1 + 0.45 * ((game.coop?.count || 1) - 1);
      w.enemies.push(new Enemy(type, x, y, { hpScale: (1 + (this.wave - 1) * 0.06) * party, dmgScale: 1 + (this.wave - 1) * 0.04 }));
    },
    clearWave(w) {
      game.coop?.event("clearWave", this.wave);
      this.state = "break";
      this.timer = 7;
      game.ui.boss(null);
      game.ui.banner(`Ondata ${this.wave} superata`, `+${3 + this.wave} frammenti`);
      game.addShards(3 + this.wave);
      game.record("bestWave", this.wave);
      sfx("confirm");
      w.player.hp = Math.min(w.player.maxHp, w.player.hp + 12);
      // the Arena's weapons: the bow after wave 3, the hammer after wave 6, then one every few waves
      const pool = this.wave >= 6 ? ["arco", "martello"] : ["arco"];
      if (this.wave === 3 || this.wave === 6 || (this.wave > 6 && this.wave % 4 === 0)) w.pickups.push(new WeaponPickup(this.wave === 6 ? "martello" : weaponDrop(game, pool), center.x + 40, center.y));
      // the Arena's scrolls: after waves 2, 5, 8...
      if (this.wave % 3 === 2) w.pickups.push(new ScrollPickup(scrollDrop(game, ["tornado", "scudo", "tempesta"]), center.x - 40, center.y));
      this.setExit(w, true);
      game.checkStory({ wave: this.wave });
    },
    setExit(w, on) {
      this.exitOn = on;
      w.props = w.props.filter((p) => p !== exit);
      w.interactables = w.interactables.filter((i) => i.tag !== "exit");
      if (on) {
        w.props.push(exit);
        w.interactables.push({ tag: "exit", x: exit.x, y: exit.y, r: 24, label: "Torna in città", action: (game) => game.goto("city", "arena") });
      }
    },
    onKill(w, e) { dropLoot(w, e); },
  };
  return scene;
}

function dropLoot(w, e) {
  const n = e.T.boss ? 12 : 1 + (Math.random() < 0.4 ? 1 : 0);
  for (let i = 0; i < n; i++) w.pickups.push(new Pickup("shard", e.x, e.y));
  if (Math.random() < (e.T.boss ? 1 : 0.16)) w.pickups.push(new Pickup("heart", e.x, e.y));
  // materials: now and then from any Hexborn, always from the Warden (and a better one)
  if (e.elite) for (let i = 0; i < 4; i++) w.pickups.push(new Pickup("shard", e.x, e.y));
  if (Math.random() < (e.T.boss || e.elite ? 1 : 0.07)) { const id = rollMaterial(w.game.save, e.T.boss ? 0.25 : 0); w.pickups.push(new MaterialPickup(id, MATERIALS[id].rarity, e.x + 6, e.y)); }
}

// =================================================================== DUNGEON (procedural floors)
export function buildDungeon(game, floor = 1) {
  const R0 = rng(floor * 977 + (game.save.runSeed ?? 1));
  // twice the old floors: a 6x5 grid of cells (was 4x4) and twice the rooms, so there's ground to sprint across
  const GW = 6, GH = 5, CW = 30, CH = 23, W = GW * CW + 2, H = GH * CH + 3;
  const g = grid(W, H);
  // a random spanning walk over the cell grid
  const want = Math.min(GW * GH, 12 + Math.min(10, floor * 2));
  const cells = new Map(), key = (x, y) => x + "," + y, links = [];
  let cur = [R0.int(0, GW - 1), R0.int(0, GH - 1)];
  cells.set(key(...cur), { gx: cur[0], gy: cur[1] });
  const order = [cur];
  let guard = 0;
  while (cells.size < want && guard++ < 500) {
    const from = order[R0.int(0, order.length - 1)];
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => { const nx = from[0] + dx, ny = from[1] + dy; return nx >= 0 && ny >= 0 && nx < GW && ny < GH && !cells.has(key(nx, ny)); });
    if (!dirs.length) continue;
    const [dx, dy] = dirs[R0.int(0, dirs.length - 1)], nxt = [from[0] + dx, from[1] + dy];
    cells.set(key(...nxt), { gx: nxt[0], gy: nxt[1] });
    links.push([key(...from), key(...nxt)]);
    order.push(nxt);
  }
  const rooms = [];
  for (const c of cells.values()) {
    const rw = R0.int(16, CW - 6), rh = R0.int(12, CH - 6);
    const x0 = 1 + c.gx * CW + R0.int(2, CW - rw - 2), y0 = 2 + c.gy * CH + R0.int(2, CH - rh - 2);
    c.room = { x0, y0, x1: x0 + rw - 1, y1: y0 + rh - 1, cx: x0 + (rw >> 1), cy: y0 + (rh >> 1), cell: c, state: "idle", doors: [], enemies: [] };
    rooms.push(c.room);
    g.rect(x0, y0, c.room.x1, c.room.y1, K.FLOOR);
  }
  // start = first room, stairs = farthest from it; the rest get a role (special rooms, fight shapes, traps)
  const start = cells.get(key(...order[0])).room;
  let far = start, fd = -1;
  for (const r of rooms) { const d = Math.abs(r.cx - start.cx) + Math.abs(r.cy - start.cy); if (d > fd) { fd = d; far = r; } }
  far.stairs = true;
  planFloor(rooms, start, far, floor, R0, links, (x, y) => key(x, y));
  for (const r of rooms) if (r.kind === "fight") shapeRoom(g, r, R0);
  // pillars in the larger plain halls: cover to break line of fire, and something for the lamps to throw shadows from
  for (const r of rooms) {
    const rw = r.x1 - r.x0 + 1, rh = r.y1 - r.y0 + 1;
    if (r.kind !== "fight" || r.shape !== "rect" || rw < 18 || rh < 13 || R0.int(0, 3) === 0) continue;
    const dx = Math.floor(rw / 2) - R0.int(4, 5), dy = Math.floor(rh / 2) - 3, wide = R0.int(0, 1);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const px = r.cx + sx * dx, py = r.cy + sy * dy;
      g.rect(px, py, px + wide, py, K.BLOCK, 30);
      (r.pillars ??= []).push([px, py, px + wide, py]);
    }
  }
  const carve = (x, y) => { if (g.get(x, y) === K.VOID) g.set(x, y, K.ALT); };
  for (const [a, b] of links) {
    const A = cells.get(a).room, B = cells.get(b).room;
    let x = A.cx, y = A.cy;
    const horizFirst = A.cell.gy === B.cell.gy;
    // Z-shaped: leave A straight out of its centre, turn in the gap between the rooms, enter B the same way,
    // so a corridor never skims along a room's wall
    const toX = (tx) => { while (x !== tx) { for (let k = -2; k <= 2; k++) carve(x, y + k); x += Math.sign(tx - x); } };
    const toY = (ty) => { while (y !== ty) { for (let k = -2; k <= 2; k++) carve(x + k, y); y += Math.sign(ty - y); } };
    if (horizFirst) { const mid = Math.round(((A.cx < B.cx ? A.x1 : A.x0) + (A.cx < B.cx ? B.x0 : B.x1)) / 2); toX(mid); toY(B.cy); toX(B.cx); }
    else { const mid = Math.round(((A.cy < B.cy ? A.y1 : A.y0) + (A.cy < B.cy ? B.y0 : B.y1)) / 2); toY(mid); toX(B.cx); toY(B.cy); }
    for (let k = -2; k <= 2; k++) for (let j = -2; j <= 2; j++) carve(x + k, y + j);
    continue;
    // corridors five tiles wide: a fight can spill into them without getting cramped
    const stepX = () => { while (x !== B.cx) { for (let k = -2; k <= 2; k++) carve(x, y + k); x += Math.sign(B.cx - x); } };
    const stepY = () => { while (y !== B.cy) { for (let k = -2; k <= 2; k++) carve(x + k, y); y += Math.sign(B.cy - y); } };
    if (horizFirst) { stepX(); stepY(); } else { stepY(); stepX(); }
    for (let k = -2; k <= 2; k++) for (let j = -2; j <= 2; j++) carve(x + k, y + j);
  }
  // walls wrap the floor; south walls are low so the room stays readable
  const floorish = (x, y) => { const k = g.get(x, y); return k === K.FLOOR || k === K.ALT || k === K.STAIRS; };
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (floorish(x, y)) continue;
      let near = false;
      for (let j = -1; j <= 1 && !near; j++) for (let i = -1; i <= 1; i++) if (floorish(x + i, y + j)) { near = true; break; }
      if (near) g.set(x, y, K.WALL, floorish(x, y - 1) ? 12 : 26);
    }
  // doorways: corridor tiles on each room's outer ring
  for (const r of rooms)
    for (let y = r.y0 - 1; y <= r.y1 + 1; y++)
      for (let x = r.x0 - 1; x <= r.x1 + 1; x++) {
        const ring = x === r.x0 - 1 || x === r.x1 + 1 || y === r.y0 - 1 || y === r.y1 + 1;
        if (ring && g.get(x, y) === K.ALT) r.doors.push([x, y]);
      }
  for (const r of rooms) if (r.kind === "fight") layTraps(g, r, R0);
  start.state = "cleared";
  start.seen = true;
  for (const r of rooms) if (SPECIAL[r.kind]) r.state = "cleared"; // special rooms never seal (the challenge seals on demand)
  // furnishing: special rooms' props, teleport pads (start, stairs, and the teleport room if there is one)
  const ctx = { game, floor, R0, pads: [], extraLights: [], scene: null };
  const fprops = [], finter = [];
  for (const r of rooms) if (SPECIAL[r.kind]) { const f = furnish(r, ctx); fprops.push(...f.props); finter.push(...f.inter); }
  if (ctx.pads.length) {
    ctx.pads.unshift({ x: start.cx * T + 8 + 40, y: start.cy * T + 8, room: start, name: "Ingresso del piano" });
    ctx.pads.push({ x: far.cx * T + 8 - 44, y: far.cy * T + 8, room: far, name: "Sala delle scale" });
    const pp = padProps(ctx); fprops.push(...pp.props); finter.push(...pp.inter);
  }
  const lights = rooms.flatMap((r) => [
    ...(SPECIAL[r.kind] ? [] : [{ x: r.cx * T + 8, y: r.cy * T + 8, r: 120, c: r === start ? R.aether[3] : R.hex[2], k: 0.5 }]),
    { x: (r.x0 + 2) * T, y: (r.y0 + 2) * T, r: 50, c: R.aether[2], k: 0.25 }, { x: (r.x1 - 1) * T, y: (r.y0 + 2) * T, r: 50, c: R.aether[2], k: 0.25 },
  ]).concat(ctx.extraLights);
  const level = new Level({ w: W, h: H, theme: "dungeon", kinds: g.kinds, heights: g.heights, elev: g.elev, lights });
  const exit = portal(start.cx * T + 8, start.y0 * T + 40);
  const stairsPos = { x: far.cx * T + 8, y: far.cy * T + 8 };
  const boss = floor % 5 === 0;
  const hpScale = 1 + (floor - 1) * 0.1, dmgScale = 1 + (floor - 1) * 0.06;
  const scene = ctx.scene = {
    name: "dungeon", title: "Pozzo di Velgrim", subtitle: `Piano ${floor}`, floor, level, combat: true,
    props: [exit, ...fprops],
    interactables: [{ x: exit.x, y: exit.y, r: 22, label: "Risali in città", action: (game) => game.goto("city", "dungeon") }, ...finter],
    spawn: { x: start.cx * T + 8, y: start.cy * T + 20, face: Math.PI / 2 },
    rooms, current: null, stairsOpen: false,
    update(w, edt, rdt) {
      const p = w.player, tx = p.x / T, ty = p.y / T, guest = game.coop?.isClient;
      for (const r of rooms) {
        const inside = tx > r.x0 + 0.6 && tx < r.x1 + 0.4 && ty > r.y0 + 0.6 && ty < r.y1 + 0.6;
        if (inside && !r.seen) {
          r.seen = true;
          const sp = SPECIAL[r.kind];
          if (sp) game.ui.banner(sp.title, sp.sub);
          else if (r.enc === "elite") game.ui.callout("Un'élite ti aspetta", "sigillo");
          else if (r.traps) game.ui.callout("Attento alle trappole", "hex");
        }
        if (r.state === "idle" && inside && !guest) this.activate(w, r);
        trapTick(w, r, dmgScale);
      }
      if (this.current) {
        // a guest's foes are puppets of the host's: the host says when a room is clear
        const foes = guest ? w.enemies : this.current.enemies, left = foes.filter((e) => e.alive).length;
        const b = foes.find((e) => (e.T.boss || e.elite) && e.alive);
        game.ui.boss(b ? { name: b.T.name, hp: b.hp / b.maxHp, daze: b.daze / b.T.dazeMax } : null);
        if (left === 0 && !guest) this.clear(w, this.current);
      }
      const remaining = rooms.filter((r) => r.state !== "cleared").length;
      game.ui.status(`Piano ${floor}`, this.current ? `Sala sigillata: ${this.current.enemies.filter((e) => e.alive).length} nemici` : remaining ? `${remaining} sale da ripulire` : "Piano ripulito");
    },
    /** Seal a room and bring its foes: the room's encounter, or mode (the challenge altar). */
    activate(w, r, mode = r.enc) {
      r.state = "active";
      this.current = r;
      for (const [x, y] of r.doors) level.dyn[y * W + x] = 1;
      sfx("teleHex");
      r.mode = mode;
      r.wavesLeft = mode === "waves" ? 1 : mode === "challenge" ? 1 : 0;
      game.coop?.event("activate", rooms.indexOf(r), mode);
      this.spawnWave(w, r, mode, 0);
    },
    // ---- the party: what a guest's scene does when the host says so
    mirror: {
      activate(w, i, mode) {
        const r = rooms[i];
        if (!r || r.state === "active") return;
        r.state = "active"; r.mode = mode; this.current = r;
        if (mode === "challenge") r.chal = "on";
        for (const [x, y] of r.doors) level.dyn[y * W + x] = 1;
        sfx("teleHex");
      },
      clear(w, i) { const r = rooms[i]; if (r && r.state !== "cleared") this.clear(w, r, true); },
      wave() { game.ui.callout("Seconda ondata", "hex"); sfx("teleHex"); },
    },
    /** A guest asked the host for something (the challenge altar). */
    netCall(w, fn, i) {
      const r = rooms[i];
      if (fn === "challenge" && r && !r.chal) { r.chal = "on"; this.activate(w, r, "challenge"); }
    },
    /** One wave of foes for room r: fewer per hall, each a real duel (two or three, up to five deep down). */
    spawnWave(w, r, mode, wave) {
      const n = r.stairs && boss ? 0 : Math.min(5, 2 + Math.floor(floor * 0.45) + R0.int(0, 1));
      const pool = ["husk", "husk", ...(floor >= 2 ? ["gunner", "mistico"] : []), ...(floor >= 3 ? ["lancer", "lancer"] : [])];
      const pick = () => pool[R0.int(0, pool.length - 1)];
      let list; // [type, elite?, hpMul]
      if (r.stairs && boss) list = [["warden"], ["husk"], ["mistico"]];
      else if (mode === "swarm") list = Array.from({ length: n + 3 }, () => ["husk", false, 0.55]);
      else if (mode === "elite") list = [[floor >= 3 ? "lancer" : "husk", true], ...Array.from({ length: Math.max(1, n - 2) }, () => [pick()])];
      else if (mode === "challenge") list = [[wave ? pick() : floor >= 3 ? "lancer" : "husk", true], [pick()], [pick()], ...(floor >= 4 ? [[pick()]] : [])];
      else if (mode === "waves") list = Array.from({ length: Math.max(2, n - 1) }, () => [pick()]);
      else list = Array.from({ length: n }, () => [pick()]);
      list.forEach(([t, elite, hpMul = 1], i) => {
        let x, y, tries = 0;
        do { x = (R0.range(r.x0 + 1, r.x1)) * T; y = (R0.range(r.y0 + 1.5, r.y1 + 0.5)) * T; tries++; } while ((level.boxHits(x, y, 8, 6) || Math.hypot(x - w.player.x, y - w.player.y) < 70) && tries < 60);
        if (wave) w.spawnFx(spawnPortal, { x, y, palette: RAMPS.hex }, y + 1);
        setTimeout(() => {
          if (game.world !== w) return;
          const party = 1 + 0.45 * ((game.coop?.count || 1) - 1); // more players, tougher Hexborn
          const e = new Enemy(t, x, y, { hpScale: hpScale * hpMul * party, dmgScale, level });
          if (elite) makeElite(e, w);
          r.enemies.push(e); w.enemies.push(e);
        }, (wave ? 700 : 0) + i * 160);
      });
      r.pending = list.length;
      r.spawnedAt = w.time + (wave ? 0.7 : 0);
      if (!list.length) this.clear(w, r);
    },
    clear(w, r, mirrored = false) {
      if (!mirrored) {
        if (w.time - r.spawnedAt < 0.2 + r.pending * 0.17) return; // still arriving
        if (r.wavesLeft > 0) { r.wavesLeft--; game.ui.callout("Seconda ondata", "hex"); sfx("teleHex"); game.coop?.event("wave"); return this.spawnWave(w, r, r.mode, 1); }
        game.coop?.event("clear", rooms.indexOf(r));
      }
      r.state = "cleared";
      this.current = null;
      game.ui.boss(null);
      for (const [x, y] of r.doors) level.dyn[y * W + x] = 0;
      sfx("confirm");
      if (r.mode === "challenge") {
        // the prize: a rare (or better) material and a heap of shards, under a beam of gold
        r.chal = "done";
        const X = r.cx * T + 8, Y = r.cy * T + 30;
        w.spawnFx(lootBeam, { x: X, y: Y, palette: RAMPS.seal }, Y + 1, { life: 4 });
        let id = rollMaterial(game.save, 0.6), k = 0;
        while (MATERIALS[id].rarity < 2 && k++ < 20) id = rollMaterial(game.save, 0.6);
        w.pickups.push(new MaterialPickup(id, MATERIALS[id].rarity, X, Y));
        for (let i = 0; i < 8 + floor * 2; i++) w.pickups.push(new Pickup("shard", X, Y - 4));
        game.ui.banner("Sfida vinta", "Il premio è tuo");
      }
      if (r.stairs) this.openStairs(w);
      else if (Math.random() < 0.5) w.pickups.push(new Pickup("heart", r.cx * T + 8, r.cy * T + 8));
      // weapons of the Well: sometimes in a cleared hall, always in the stairs hall of every second floor
      const pool = ["pugnali", "falce", "staffa", ...(floor >= 3 ? ["spadone"] : [])];
      if ((r.stairs && floor % 2 === 0) || Math.random() < 0.12) w.pickups.push(new WeaponPickup(weaponDrop(game, pool), r.cx * T + 8 + (r.stairs ? 28 : 0), r.cy * T + 8));
      // scrolls: sometimes in a hall, always in the stairs hall of odd floors; the deep spells from floor 4
      const spells = ["radici", "soffio", "gelo", "veleno", "ghiaccioli", ...(floor >= 4 ? ["tentacoli", "buco", "sole"] : [])];
      if ((r.stairs && floor % 2 === 1) || Math.random() < 0.1) w.pickups.push(new ScrollPickup(scrollDrop(game, spells), r.cx * T + 8 - (r.stairs ? 28 : 0), r.cy * T + 20));
    },
    openStairs(w) {
      if (this.stairsOpen) return;
      this.stairsOpen = true;
      const st = portal(stairsPos.x, stairsPos.y, RAMPS.hex);
      w.props.push(st);
      w.interactables.push({ x: stairsPos.x, y: stairsPos.y, r: 24, label: `Scendi al piano ${floor + 1}`, action: (game) => game.goto("dungeon", floor + 1) });
      game.ui.banner("Le scale si aprono", `Piano ${floor + 1} sotto di te`);
    },
    onKill(w, e) { dropLoot(w, e); },
    drawables(rd, w, items) {
      for (const r of rooms) trapDrawables(rd, w, r, items);
      // barriers: walls of hex light across sealed doorways
      for (const r of rooms) {
        if (r.state !== "active") continue;
        for (const [x, y] of r.doors) {
          items.push({
            y: (y + 1) * T - 1, d: () => {
              for (let i = 0; i < T; i++)
                for (let j = 0; j < 22; j++) {
                  const px = x * T + i, py = (y + 1) * T - 2 - j;
                  const flick = Math.sin(w.time * 9 + i * 0.7 + j * 0.4) * 0.5 + 0.5;
                  if ((i + Math.floor(w.time * 20) + j) % 5 === 0 || j === 21) { rd.put(px, py, C.hexm, 0.4 + flick * 0.5); rd.light(px, py, C.hexm, 0.3); }
                }
            },
          });
        }
      }
    },
  };
  return scene;
}
