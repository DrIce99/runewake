// The places: Wren's home, the city of Velgrim, the Arena (waves) and the Pozzo (procedural floors).
import { Level, K, T, E } from "../engine/level.js";
import { Box, drawBox, lamp, npcBlock, townsperson, portal, well, door, gate } from "./props.js";
import { Enemy } from "./enemies.js";
import { Pickup, WeaponPickup } from "./pickups.js";
import { unowned } from "./weapons.js";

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
  return {
    name: "home", title: "Casa di Wren", subtitle: "Via Ferrolume, 9", level, props, spawn, hub: true,
    interactables: [
      { x: 176, y: 220, r: 22, label: "Esci in città", action: (game) => game.goto("city", "home") },
      { x: 296, y: 64, r: 24, label: "Archivio dei frammenti", action: (game) => game.ui.archive() },
      { x: 300, y: 196, r: 24, label: "Forgia: combo, abilità e suprema", action: (game) => game.ui.forge(true) },
      { x: 56, y: 84, r: 24, label: "Riposa", action: (game) => { game.world.player.hp = game.world.player.maxHp; game.ui.dialog([["Wren", "Qualche ora di sonno. La lama ronza anche nei sogni."]]); } },
    ],
  };
}

// =================================================================== CITY
export function buildCity(game, from) {
  const W = 64, H = 46, g = grid(W, H, K.FLOOR);
  // Velgrim is built in steps: the Alto Rintocco up north (2 steps), two garden terraces (1 step), the streets below
  g.raise(0, 0, W - 1, 13, 2);
  g.raise(0, 16, 14, 27, 1);
  g.raise(50, 17, W - 1, 29, 1);
  g.rect(0, 0, W - 1, 1, K.WALL, 26);
  g.rect(0, 0, 0, H - 1, K.WALL, 26);
  g.rect(W - 1, 0, W - 1, H - 1, K.WALL, 26);
  g.rect(0, H - 1, W - 1, H - 1, K.WALL, 10);
  // the plaza around the well
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (((x + 0.5 - 32) / 10) ** 2 + ((y + 0.5 - 24) / 7) ** 2 < 1) g.set(x, y, K.ALT);
  const blocks = [
    [5, 4, 14, 10, 48], [44, 3, 58, 11, 72], [19, 4, 26, 9, 56], [30, 3, 38, 8, 64], [5, 17, 12, 25, 40],
    [17, 32, 25, 38, 56], [39, 32, 47, 38, 48], [52, 19, 59, 27, 64], [5, 32, 12, 39, 48], [52, 33, 59, 40, 40],
  ];
  for (const [x0, y0, x1, y1] of blocks) g.rect(x0 - 1, y0 - 1, x1 + 1, y1 + 1, K.EDGE);
  for (const [x0, y0, x1, y1, h] of blocks) g.rect(x0, y0, x1, y1, K.BLOCK, h);
  // stairs: three flights down from the Alto Rintocco, one up to each garden
  g.stairs(9, 11, 13, 0, 2);
  g.stairs(29, 33, 13, 0, 2);
  g.stairs(50, 52, 13, 0, 2);
  g.stairs(7, 9, 28, 0, 1);
  g.stairs(54, 56, 30, 0, 1);
  const lights = [];
  const props = [];
  const lampAt = (x, y) => { props.push(lamp(x, y)); lights.push({ x: x + 0.5, y: y - 4, r: 40, c: R.aether[4], k: 0.5 }); };
  for (const x of [104, 216, 328, 440, 600, 664, 776, 888]) lampAt(x, 13 * T + 4);
  for (const [x, y] of [[22 * T, 20 * T], [42 * T, 20 * T], [22 * T, 29 * T], [42 * T, 29 * T], [30 * T, 42 * T], [48 * T, 42 * T], [3 * T, 21 * T], [61 * T, 23 * T]]) lampAt(x, y);
  lights.push({ x: 512, y: 380, r: 70, c: R.hex[2], k: 0.45 });
  lights.push({ x: 824, y: 200, r: 60, c: R.seal[3], k: 0.35 });
  const level = new Level({
    w: W, h: H, theme: "city", kinds: g.kinds, heights: g.heights, elev: g.elev, lights,
    conduits: [{ x0: 32, y0: 252, x1: W * T - 32, y1: 256 }, { x0: 510, y0: 44, x1: 514, y1: 252 }, { x0: 510, y0: 500, x1: 514, y1: 712 }],
  });
  props.push(well(512, 392));
  props.push(door(160, 176));
  props.push(gate(824, 194));
  const npcs = [
    ["mira", 760, 202, C.sigillo], ["ottone", 560, 404, C.hexm], ["lume", 330, 270, R.aether[5]], ["sera", 720, 548, R.seal[4]], ["bimbo", 420, 450, R.aether[5]],
  ];
  const inter = [
    { x: 160, y: 186, r: 22, label: "Entra in casa", action: (game) => game.goto("home", "city") },
    { x: 824, y: 204, r: 26, label: "Entra nell'Arena del Rintocco (ondate)", action: (game) => game.goto("arena") },
    { x: 512, y: 404, r: 32, label: "Scendi nel Pozzo di Velgrim (dungeon)", action: (game) => game.goto("dungeon", 1) },
  ];
  for (const [id, x, y, tint] of npcs) {
    props.push(townsperson(x, y, id, NPCS[id].name, id === "mira" ? { pose: { weapon: "spear", fx: 7, fy: -22, sa: -1.45, bx: 3, by: -26, two: false } } : {}));
    inter.push({ x, y: y + 4, r: 24, label: `Parla con ${NPCS[id].name}`, action: talk(id) });
  }
  const spawn = from === "home" ? { x: 160, y: 196, face: Math.PI / 2 } : from === "arena" ? { x: 824, y: 212, face: Math.PI / 2 } : from === "dungeon" ? { x: 512, y: 424, face: Math.PI / 2 } : { x: 160, y: 196, face: Math.PI / 2 };
  const scene = { name: "city", title: "Velgrim", subtitle: "Quartiere del Rintocco", level, props, interactables: inter, spawn, hub: true };
  if (!game.save.weapons?.lancia && !game.save.found?.cityLance) {
    // a spear forgotten in the farthest corner of the quarter: a reward for exploring (the map shows it once seen)
    const far = farthestTile(level, 10, 12);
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
      if (this.state === "intro" && this.timer <= 0) this.startWave(w);
      if (this.state === "fight") {
        this.spawnT -= edt;
        const living = w.enemies.filter((e) => e.alive).length;
        if (this.queue.length && this.spawnT <= 0 && living < 6) { this.spawnOne(w, this.queue.shift()); this.spawnT = 0.3; }
        if (!this.queue.length && living === 0) this.clearWave(w);
        const boss = w.enemies.find((e) => e.T.boss && e.alive);
        game.ui.boss(boss ? { name: boss.T.name, hp: boss.hp / boss.maxHp, daze: boss.daze / boss.T.dazeMax } : null);
      }
      if (this.state === "break" && this.timer <= 0) { this.setExit(w, false); this.state = "intro"; this.timer = 0.8; }
      game.ui.status(this.state === "fight" ? `Ondata ${this.wave}` : this.state === "break" ? `Pausa: ${Math.ceil(this.timer)}` : `Ondata ${this.wave + 1}`, this.state === "fight" ? `${w.enemies.filter((e) => e.alive).length + this.queue.length} nemici` : this.state === "break" ? "Il portale riporta in città" : "");
    },
    startWave(w) {
      this.wave++;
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
      w.enemies.push(new Enemy(type, x, y, { hpScale: 1 + (this.wave - 1) * 0.06, dmgScale: 1 + (this.wave - 1) * 0.04 }));
    },
    clearWave(w) {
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
  // pillars in the larger halls: cover to break line of fire, and something for the lamps to throw shadows from
  for (const r of rooms) {
    const rw = r.x1 - r.x0 + 1, rh = r.y1 - r.y0 + 1;
    if (rw < 18 || rh < 13 || R0.int(0, 3) === 0) continue;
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
  const floorish = (x, y) => { const k = g.get(x, y); return k === K.FLOOR || k === K.ALT; };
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
  // start = first room, stairs = farthest by walk order
  const start = cells.get(key(...order[0])).room;
  let far = start, fd = -1;
  for (const r of rooms) { const d = Math.abs(r.cx - start.cx) + Math.abs(r.cy - start.cy); if (d > fd) { fd = d; far = r; } }
  start.state = "cleared";
  far.stairs = true;
  const lights = rooms.flatMap((r) => [
    { x: r.cx * T + 8, y: r.cy * T + 8, r: 110, c: r === start ? R.aether[2] : R.hex[1], k: 0.36 },
    { x: (r.x0 + 2) * T, y: (r.y0 + 2) * T, r: 50, c: R.aether[2], k: 0.25 }, { x: (r.x1 - 1) * T, y: (r.y0 + 2) * T, r: 50, c: R.aether[2], k: 0.25 },
  ]);
  const level = new Level({ w: W, h: H, theme: "dungeon", kinds: g.kinds, heights: g.heights, lights });
  const exit = portal(start.cx * T + 8, start.y0 * T + 40);
  const stairsPos = { x: far.cx * T + 8, y: far.cy * T + 8 };
  const boss = floor % 5 === 0;
  const hpScale = 1 + (floor - 1) * 0.1, dmgScale = 1 + (floor - 1) * 0.06;
  const scene = {
    name: "dungeon", title: "Pozzo di Velgrim", subtitle: `Piano ${floor}`, floor, level, combat: true,
    props: [exit],
    interactables: [{ x: exit.x, y: exit.y, r: 22, label: "Risali in città", action: (game) => game.goto("city", "dungeon") }],
    spawn: { x: start.cx * T + 8, y: start.cy * T + 20, face: Math.PI / 2 },
    rooms, current: null, stairsOpen: false,
    update(w, edt, rdt) {
      const p = w.player, tx = p.x / T, ty = p.y / T;
      for (const r of rooms) {
        if (r.state !== "idle") continue;
        if (tx > r.x0 + 0.6 && tx < r.x1 + 0.4 && ty > r.y0 + 0.6 && ty < r.y1 + 0.6) this.activate(w, r);
      }
      if (this.current) {
        const left = this.current.enemies.filter((e) => e.alive).length;
        const b = this.current.enemies.find((e) => e.T.boss && e.alive);
        game.ui.boss(b ? { name: b.T.name, hp: b.hp / b.maxHp, daze: b.daze / b.T.dazeMax } : null);
        if (left === 0) this.clear(w, this.current);
      }
      const remaining = rooms.filter((r) => r.state !== "cleared").length;
      game.ui.status(`Piano ${floor}`, this.current ? `Sala sigillata: ${this.current.enemies.filter((e) => e.alive).length} nemici` : remaining ? `${remaining} sale da ripulire` : "Piano ripulito");
    },
    activate(w, r) {
      r.state = "active";
      this.current = r;
      for (const [x, y] of r.doors) level.dyn[y * W + x] = 1;
      // push the player off a doorway they might be standing on
      sfx("teleHex");
      // fewer foes per hall, each one a real duel: two or three, up to five deep down
      const n = r.stairs && boss ? 0 : Math.min(5, 2 + Math.floor(floor * 0.45) + R0.int(0, 1));
      const pool = ["husk", "husk", ...(floor >= 2 ? ["gunner", "mistico"] : []), ...(floor >= 3 ? ["lancer", "lancer"] : [])];
      const types = r.stairs && boss ? ["warden", "husk", "mistico"] : Array.from({ length: n }, () => pool[R0.int(0, pool.length - 1)]);
      types.forEach((t, i) => {
        let x, y, tries = 0;
        do { x = (R0.range(r.x0 + 1, r.x1)) * T; y = (R0.range(r.y0 + 1.5, r.y1 + 0.5)) * T; tries++; } while ((level.boxHits(x, y, 8, 6) || Math.hypot(x - w.player.x, y - w.player.y) < 70) && tries < 50);
        setTimeout(() => { if (game.world === w) { const e = new Enemy(t, x, y, { hpScale, dmgScale }); r.enemies.push(e); w.enemies.push(e); } }, i * 160);
      });
      r.pending = types.length;
      r.spawnedAt = w.time;
      if (!types.length) this.clear(w, r);
    },
    clear(w, r) {
      if (w.time - r.spawnedAt < 0.2 + r.pending * 0.17) return; // still arriving
      r.state = "cleared";
      this.current = null;
      game.ui.boss(null);
      for (const [x, y] of r.doors) level.dyn[y * W + x] = 0;
      sfx("confirm");
      if (r.stairs) this.openStairs(w);
      else if (Math.random() < 0.5) w.pickups.push(new Pickup("heart", r.cx * T + 8, r.cy * T + 8));
      // weapons of the Well: sometimes in a cleared hall, always in the stairs hall of every second floor
      const pool = ["pugnali", "falce", "staffa", ...(floor >= 3 ? ["spadone"] : [])];
      if ((r.stairs && floor % 2 === 0) || Math.random() < 0.12) w.pickups.push(new WeaponPickup(weaponDrop(game, pool), r.cx * T + 8 + (r.stairs ? 28 : 0), r.cy * T + 8));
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
