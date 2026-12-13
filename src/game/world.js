// The world: a level, the player, enemies, effects and everything that sells a hit (hitstop, shake, slow-mo,
// impact frames, numbers). Scenes plug their own rules in through hooks.
import { createFx, posed } from "../../vendor/pixelfx/core/index.js";
import { T } from "../engine/level.js";
import { setViewYaw } from "./body.js";
const VIEW_YAW_SIGN = 1; // the rig turns the same way as the world angles
/** Third person: how far behind Wren the camera sits, and how high above her ground. */
const CAM_DIST = 200, CAM_UP = 44;
import { W, H, bayer } from "../engine/renderer.js";
import { C, R, RAMPS } from "../palette.js";
import { sfx } from "../engine/audio.js";
import { mixC, outfitPixel } from "./body.js";
import { explore, encodeSeen, decodeSeen } from "../minimap.js";

const SHADOW_STEPS = [0, 0.24, 0.4, 0.55];
const SHADOW_GRID = 112, SHADOW_BUF = new Float32Array(SHADOW_GRID * SHADOW_GRID);

export class World {
  constructor(game, scene) {
    this.game = game;
    this.scene = scene;
    this.level = scene.level;
    this.props = scene.props ?? [];
    this.interactables = scene.interactables ?? [];
    const remembered = scene.hub && game.save?.seen?.[scene.name];
    if (remembered) scene.level.seen = decodeSeen(remembered, scene.level.w * scene.level.h);
    this.enemies = [];
    this.fx = [];
    this.projectiles = [];
    this.pickups = [];
    this.numbers = [];
    this.decals = [];
    this.time = 0;
    this.stop = 0;
    this.slow = { k: 1, t: 0 };
    this.cam = { x: 0, y: 0, shake: 0, kx: 0, ky: 0 };
    this.tokens = 3; // how many Hexborn may be mid-attack at once (the boss doesn't count)
    this.flow = null;
    this.flowT = 0;
    this.combo = 0;
    this.comboT = 0;
    this.timers = [];
    this.timeStop = 0;
    this.player = null;
  }

  // ------------------------------------------------------------ feedback
  hitstop(t) { this.stop = Math.max(this.stop, t); }
  shake(a) { a *= this.game.settings?.shake ?? 1; this.cam.shake = Math.min(10, Math.max(this.cam.shake, a)); }
  kick(dx, dy) { const k = this.game.settings?.shake ?? 1; this.cam.kx += dx * k; this.cam.ky += dy * k; }
  slowmo(k, t) { this.slow = { k, t }; }
  impact(x, y, dur = 0.12, color = C.osso) {
    this.game.rd.impactFrame(x, y, dur, color);
    this.addLight(x, y + 20, 90, color, 0.9, 0.2); // the impact lights up the room for an instant
  }
  number(x, y, v, kind = "n", z = 0) {
    if (this.game.settings?.numbers === false) return;
    this.numbers.push({ x: x + (Math.random() - 0.5) * 10, y: y - z, v, kind, t: 0, vx: (Math.random() - 0.5) * 30 });
  }
  /** Ground height under a point: what stands there is drawn lifted by it. */
  zAt(x, y) { return Math.round(this.level.heightAt(x, y)); }
  spawnFx(mod, o = {}, sortY = o.y ?? 0, extra = {}) {
    const fx = createFx(mod, o);
    const rec = { fx, sortY, z: extra.z ?? this.zAt(o.x ?? 0, sortY), ...extra };
    this.fx.push(rec);
    return rec;
  }
  /** Place a side-view pixelfx effect so it swings along a direction in top-down space. */
  aimedFx(mod, x, y, ang, o = {}, height = 22) {
    const left = Math.cos(ang) < 0, a = left ? ang + Math.PI : ang;
    const sn = Math.sin(a), cs = Math.cos(a);
    const ox = x - height * sn, oy = y - height + height * cs;
    const front = Math.sin(ang) > -0.35;
    return this.spawnFx(mod, { ...o, x: ox, y: oy, flip: left, angle: a }, y + (front ? 6 : -6));
  }
  addCombo() {
    this.combo++;
    this.comboT = 2.6;
    this.game.ui.combo(this.combo);
  }
  callout(text, kind) { this.game.ui.callout(text, kind); }
  /** Run fn after t seconds of world time (paused by hitstop, slowed by slow-mo, like the effects). */
  later(t, fn) { this.timers.push({ t, fn }); }

  // ------------------------------------------------------------ queries
  nearestEnemy(x, y, maxD = 1e9, filter = () => true) {
    let best = null, bd = maxD;
    for (const e of this.enemies) {
      if (!e.alive || !filter(e)) continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }
  /** Breadth-first distances from the player's tile: enemies walk downhill when they can't see him. */
  updateFlow() {
    const L = this.level, n = L.w * L.h;
    if (!this.flow || this.flow.length !== n) this.flow = new Int16Array(n);
    const f = this.flow;
    f.fill(-1);
    const px = Math.floor(this.player.x / T), py = Math.floor(this.player.y / T);
    if (px < 0 || py < 0 || px >= L.w || py >= L.h) return;
    const q = new Int32Array(n);
    let h = 0, t = 0;
    q[t++] = py * L.w + px;
    f[py * L.w + px] = 0;
    while (h < t) {
      const i = q[h++], x = i % L.w, y = (i / L.w) | 0, d = f[i];
      if (d > 60) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= L.w || ny >= L.h) continue;
        const j = ny * L.w + nx;
        if (f[j] !== -1 || !L.canStep(x, y, nx, ny)) continue;
        f[j] = d + 1;
        q[t++] = j;
      }
    }
  }
  flowDir(x, y) {
    const L = this.level, tx = Math.floor(x / T), ty = Math.floor(y / T), f = this.flow;
    if (!f) return null;
    const here = f[ty * L.w + tx];
    let best = null, bd = here < 0 ? 1e9 : here;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const nx = tx + dx, ny = ty + dy;
      if (nx < 0 || ny < 0 || nx >= L.w || ny >= L.h) continue;
      if (dx && dy && (!L.canStep(tx, ty, tx + dx, ty) || !L.canStep(tx, ty, tx, ty + dy))) continue;
      if (!dx || !dy) { if (!L.canStep(tx, ty, nx, ny)) continue; }
      const d = f[ny * L.w + nx];
      if (d >= 0 && d < bd) { bd = d; best = [(nx + 0.5) * T - x, (ny + 0.5) * T - y]; }
    }
    return best;
  }

  // ------------------------------------------------------------ update
  update(rdt) {
    this.time += rdt;
    if (this.flashes) { for (const f of this.flashes) f.t += rdt; this.flashes = this.flashes.filter((f) => f.t < f.life); }
    // exploration: what Wren can see is remembered for the map
    this.exploreT = (this.exploreT ?? 0) - rdt;
    if (this.player && this.exploreT <= 0) {
      this.exploreT = 0.1;
      if (explore(this.level, this.player.x, this.player.y) && this.scene.hub) {
        // the city and the house remember what you've seen between visits
        this.game.save.seen ??= {};
        this.game.save.seen[this.scene.name] = encodeSeen(this.level.seen);
        this.seenDirty = true;
      }
    }
    if (this.seenDirty && (this.savedSeenAt ?? 0) + 2 < this.time) { this.seenDirty = false; this.savedSeenAt = this.time; this.game.persist(); }
    let dt = rdt;
    if (this.stop > 0) { this.stop -= rdt; dt = 0; }
    let k = 1;
    if (this.slow.t > 0) { this.slow.t -= rdt; k = this.slow.k; }
    const edt = dt * k;
    const pdt = dt * (k < 1 ? Math.max(k, 0.75) : 1);
    this.edt = edt;

    this.flowT -= rdt;
    if (this.flowT <= 0 && this.player) { this.updateFlow(); this.flowT = 0.25; }

    this.player?.update(pdt, this, rdt);
    // Tempo fermo: the Hexborn and their shots stand still, Wren does not
    if (this.timeStop > 0) this.timeStop -= rdt;
    const frozen = this.timeStop > 0;
    for (const e of this.enemies) e.update(frozen ? 0 : edt, this);
    for (const tm of this.timers) tm.t -= edt;
    const due = this.timers.filter((tm) => tm.t <= 0);
    this.timers = this.timers.filter((tm) => tm.t > 0);
    for (const tm of due) tm.fn();
    this.enemies = this.enemies.filter((e) => !e.gone);
    // soft separation between bodies
    const bodies = [this.player, ...this.enemies.filter((e) => e.alive)].filter(Boolean);
    for (let i = 0; i < bodies.length; i++)
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i], b = bodies[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = a.r + b.r;
        if (d > 0 && d < min) {
          const push = (min - d) / 2, nx = dx / d, ny = dy / d;
          if (!a.phasing) { const m = this.level.move(a.x, a.y, -nx * push, -ny * push); a.x = m.x; a.y = m.y; }
          if (!b.phasing) { const m = this.level.move(b.x, b.y, nx * push, ny * push); b.x = m.x; b.y = m.y; }
        }
      }
    for (const p of this.projectiles) p.update(frozen && p.owner && !p.mine ? 0 : edt, this);
    this.projectiles = this.projectiles.filter((p) => !p.dead);
    for (const p of this.pickups) p.update(edt, this);
    this.pickups = this.pickups.filter((p) => !p.dead);
    for (const f of this.fx) {
      if (f.follow) { const [x, y] = f.follow(); f.fx.options.x = x; f.fx.options.y = y; f.sortY = y + (f.dy ?? 0); }
      f.fx.update(f.real ? rdt : edt);
      if (f.life != null && (f.age = (f.age ?? 0) + rdt) > f.life && !f.stopped) { f.stopped = true; f.fx.stop?.(); }
    }
    this.fx = this.fx.filter((f) => !f.fx.done());
    for (const d of this.decals) d.t += edt;
    this.decals = this.decals.filter((d) => d.t < d.life);
    for (const n of this.numbers) { n.t += rdt; n.y -= (n.t < 0.15 ? 60 : 12) * rdt; n.x += n.vx * rdt; n.vx *= 0.9; }
    this.numbers = this.numbers.filter((n) => n.t < 0.9);
    if (this.comboT > 0) { this.comboT -= rdt; if (this.comboT <= 0) { this.combo = 0; this.game.ui.combo(0); } }
    for (const pr of this.props) pr.update?.(rdt, this);
    this.scene.update?.(this, edt, rdt);
    this.updateCamera(rdt);
  }

  /**
   * Third person: the camera sits behind Wren, a little above, looking where she goes. The mouse turns it (with the
   * pointer captured); when she runs it swings round behind her on its own, and with a lock-on it frames the foe.
   * A wall between her and the camera pulls it in, so she is never hidden.
   */
  updateCamera3(dt) {
    const p = this.player, L = this.level, inp = this.game.input, c3 = (this.cam3 ??= { yaw: -Math.PI / 2, x: p.x, y: p.y + 100, z: 60 });
    const look = inp.takeLook?.() ?? 0;
    c3.yaw += look * 0.0035 * (this.game.settings.sens ?? 1);
    const [ax, ay] = inp.axis();
    const turn = (target, k) => { let d = target - c3.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); c3.yaw += d * Math.min(1, k * dt); };
    if (p.lock?.alive) turn(Math.atan2(p.lock.y - p.y, p.lock.x - p.x), 3.2);
    else if ((ax || ay) && !look) {
      // swing behind her, gently, unless she is walking towards the camera
      const mv = Math.atan2(ay, ax); let d = mv - c3.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      if (Math.abs(d) < 2.2) turn(mv, inp.pointerLocked ? 0.6 : 1.4);
    }
    const fx = Math.cos(c3.yaw), fy = Math.sin(c3.yaw), g = this.zAt(p.x, p.y);
    // pull in when something tall stands between her and the camera
    let want = CAM_DIST;
    // (a strip a little wider than the line of sight, so a corner can't fill half the screen)
    const blocked = (x, y) => {
      const tx = Math.floor(x / T), ty = Math.floor(y / T);
      const top = L.solid(tx, ty) ? L.lvl(tx, ty) * 8 + Math.max(10, L.height(tx, ty)) : this.zAt(x, y);
      return L.kind(tx, ty) === 0 || top > g + CAM_UP - 8;
    };
    for (let d = 8; d <= CAM_DIST; d += 4) {
      const x = p.x - fx * d, y = p.y - fy * d, side = Math.min(14, d * 0.12);
      if (blocked(x, y) || blocked(x - fy * side, y + fx * side) || blocked(x + fy * side, y - fx * side)) { want = Math.max(24, d - 10); break; }
    }
    // the camera sits exactly behind her on the yaw (she stays centred while it turns); only the distance (a wall
    // pulling it in) and the height ease
    const s = 1 - Math.pow(0.0004, dt);
    c3.dist = want < (c3.dist ?? CAM_DIST) ? want : (c3.dist ?? CAM_DIST) + (want - (c3.dist ?? CAM_DIST)) * s;
    c3.h = (c3.h ?? g) + (g - (c3.h ?? g)) * s;
    c3.x = p.x - fx * c3.dist; c3.y = p.y - fy * c3.dist;
    c3.z = c3.h + CAM_UP * (0.6 + 0.4 * c3.dist / CAM_DIST);
    // the 3/4 frame (actors only) is centred ahead of her, where the camera looks
    this.cam.x = p.x + fx * 120 - W / 2; this.cam.y = p.y + fy * 120 - H / 2;
    this.cam.shake = Math.max(0, this.cam.shake - dt * 30); this.cam.kx = this.cam.ky = 0;
    inp.rot = c3.yaw;
  }
  updateCamera(dt) {
    const p = this.player, cam = this.cam, L = this.level, inp = this.game.input;
    if (!p) return;
    if (this.game.rd.third) return this.updateCamera3(dt);
    inp.rot = null;
    let lookX, lookY;
    if (this.game.settings.aim === "mouse") { lookX = (inp.mx - W / 2) * 0.12; lookY = (inp.my - H / 2) * 0.12; }
    else if (p.lock) { lookX = (p.lock.x - p.x) * 0.3; lookY = (p.lock.y - p.y) * 0.3; }
    else { lookX = Math.cos(p.face) * 14; lookY = Math.sin(p.face) * 10; }
    // at sprint speed the camera runs ahead of her, so what's coming is on screen before she reaches it
    if (p.sprinting) { lookX += p.vx * 0.2; lookY += p.vy * 0.16; }
    const tx = p.x - W / 2 + lookX, ty = p.y - (p.h ?? 0) - 20 - H / 2 + lookY;
    const s = 1 - Math.pow(0.0008, dt);
    cam.x += (tx - cam.x) * s;
    cam.y += (ty - cam.y) * s;
    cam.x = L.pw <= W ? (L.pw - W) / 2 : Math.max(0, Math.min(L.pw - W, cam.x));
    cam.y = L.ph <= H ? (L.ph - H) / 2 - 10 : Math.max(-40, Math.min(L.ph - H, cam.y));
    cam.kx *= Math.pow(0.0005, dt);
    cam.ky *= Math.pow(0.0005, dt);
    cam.shake = Math.max(0, cam.shake - dt * 30);
  }
  snapCamera() {
    const p = this.player, L = this.level;
    if (this.cam3 && p) { const fx = Math.cos(this.cam3.yaw), fy = Math.sin(this.cam3.yaw), g = this.zAt(p.x, p.y); Object.assign(this.cam3, { x: p.x - fx * CAM_DIST, y: p.y - fy * CAM_DIST, z: g + CAM_UP, h: g, dist: CAM_DIST }); }
    this.cam.x = Math.max(0, Math.min(L.pw - W, p.x - W / 2));
    this.cam.y = Math.max(-40, Math.min(L.ph - H, p.y - this.zAt(p.x, p.y) - 20 - H / 2));
    if (L.pw <= W) this.cam.x = (L.pw - W) / 2;
    if (L.ph <= H) this.cam.y = (L.ph - H) / 2 - 10;
  }

  // ------------------------------------------------------------ dynamic shadows
  // (SHADOW_STEPS: how dark each of the three steps is)
  /**
   * The shadows a figure throws from the lamps around it: a dithered wedge on the floor pointing away from each
   * light, longer the farther the figure stands from it, darker the brighter the light. The two strongest lamps
   * count; each flickers a little, so the shadows breathe. Drawn on the floor, before anyone stands on it.
   */
  castShadows(rd, x, y, width = 6, scale = 1) {
    const lights = this.level.lights;
    if (!lights?.length || this.game.settings?.shadows === false) return;
    const found = [];
    for (let i = 0; i < lights.length; i++) {
      // a lamp throws shadows a bit beyond its visible pool
      const l = lights[i], dx = x - l.x, dy = (y - l.y) * 1.35, d = Math.hypot(dx, dy), reach = l.r * 1.5;
      if (d >= reach || d < 3) continue;
      const fall = 1 - d / reach, s = (l.k ?? 0.5) * fall * fall * (1 + 0.1 * Math.sin(this.time * 9 + i * 2.3));
      if (s > 0.02) found.push({ l, d, s, ux: dx / d, uy: (dy / 1.35) / d });
    }
    if (!found.length) return;
    found.sort((a, b) => b.s - a.s);
    // a small scratch grid around the figure: each pixel keeps the darkest alpha, so overlapping wedges don't stack
    const G = SHADOW_GRID, half = G >> 1, buf = SHADOW_BUF, X0 = Math.round(x) - half, Y0 = Math.round(y) - half;
    buf.fill(0);
    let minx = G, miny = G, maxx = -1, maxy = -1;
    for (const { d, s, ux, uy } of found.slice(0, 2)) {
      const len = Math.min(34, 7 + d * 0.28) * scale, alpha = Math.min(0.9, Math.sqrt(s) * 2);
      for (let t = 1; t <= len; t++) {
        const u = t / len, cx = x + ux * t, cy = y + uy * t * 0.75, w = width * (1 - u * 0.35), a = alpha * (1 - u * 0.85);
        const ry = Math.max(1, w * 0.45), iw2 = 1 / (w * w), iry2 = 1 / (ry * ry);
        for (let j = -Math.ceil(ry); j <= ry; j++)
          for (let i = -Math.ceil(w); i <= w; i++) {
            // the ellipse across the wedge, perpendicular to its direction
            const along = i * ux + j * uy, across = -i * uy + j * ux;
            if (across * across * iw2 + along * along * iry2 > 1) continue;
            const gx = Math.round(cx + i) - X0, gy = Math.round(cy + j) - Y0;
            if (gx < 0 || gy < 0 || gx >= G || gy >= G) continue;
            const k = gy * G + gx;
            if (a > buf[k]) buf[k] = a;
            if (gx < minx) minx = gx; if (gx > maxx) maxx = gx; if (gy < miny) miny = gy; if (gy > maxy) maxy = gy;
          }
      }
    }
    // three dithered steps of darkness, like the light pools; the shadow blocks the lamp's light as well as
    // darkening the ground, or the pool would wash it out
    for (let gy = miny; gy <= maxy; gy++)
      for (let gx = minx; gx <= maxx; gx++) {
        const a = buf[gy * G + gx];
        if (!a) continue;
        const sx = X0 + gx, sy = Y0 + gy, q = Math.min(3, Math.floor(a * 3 + bayer(sx, sy)));
        if (q > 0) rd.shade(sx, sy, SHADOW_STEPS[q], 0.35 + q * 0.2);
      }
  }

  // ------------------------------------------------------------ draw
  draw(rd) {
    const cam = this.cam, sh = cam.shake;
    const cx = cam.x + cam.kx + (sh ? (Math.random() - 0.5) * sh : 0), cy = cam.y + cam.ky + (sh ? (Math.random() - 0.5) * sh : 0);
    rd.begin(cx, cy);
    const L = this.level, third = !!rd.third;
    // third person: only what stands in the world is drawn here (tagged per item); the level is View3D's job
    if (third) {
      const p0 = this.player ?? { x: this.level.pw / 2, y: this.level.ph / 2 };
      this.cam3 ??= { yaw: -Math.PI / 2, x: p0.x, y: p0.y + CAM_DIST, z: this.zAt(p0.x, p0.y) + CAM_UP };
      rd.third.world = this; rd.third.cam = this.cam3;
    }
    else {
      rd.blitWorld(L.floor, L.pw, L.ph, "color");
      rd.blitWorld(L.lightBuf, L.pw, L.ph, "light");
    }
    const tag = (it) => { if (third) rd.item(it); };
    setViewYaw(third ? -(this.cam3.yaw + Math.PI / 2) * VIEW_YAW_SIGN : 0);
    // everything that stands on the ground is drawn lifted by the ground's height, and depth-tested:
    // depth = ground y + height, so walls, terraces, bodies and spells hide each other pixel by pixel
    const f = rd.frame;
    const lift = (z, fn) => { z = Math.round(z || 0); f.oy += z; fn(); f.oy -= z; };
    for (const d of this.decals) { const z = this.zAt(d.x ?? 0, d.y ?? 0); rd.flat(z); lift(z, () => d.draw(rd, this)); }
    this.scene.drawFloor?.(rd, this);
    for (const e of this.enemies) { rd.flat(Math.round(e.h)); lift(e.h, () => e.drawFloor?.(rd, this)); }
    if (this.player) { rd.flat(Math.round(this.player.h)); lift(this.player.h, () => this.player.drawFloor?.(rd, this)); }

    const items = [];
    const x0 = rd.ox - 40, x1 = rd.ox + W + 40, y0 = rd.oy - 20, y1 = rd.oy + H + 120;
    if (!third) for (const s of L.strips) if (s.sortY > y0 && s.y < rd.oy + H && s.x < x1 && s.x + s.w > x0) items.push({ y: s.sortY, strip: true, d: () => rd.blitSprite(s) });
    for (const p of this.props) if (p.y > y0 && p.y < y1) items.push({ x: p.x, y: p.y, z: p.z ?? this.zAt(p.x, p.y - 1), d: () => p.draw(rd, this) });
    for (const p of this.pickups) items.push({ x: p.x, y: p.y, z: p.h, d: () => p.draw(rd, this) });
    for (const e of this.enemies) items.push({ x: e.x, y: e.y, z: e.h, d: () => e.draw(rd, this) });
    for (const p of this.projectiles) items.push({ x: p.x, y: p.y, z: p.z, d: () => p.draw(rd, this) });
    if (this.player) items.push({ x: this.player.x, y: this.player.y, z: this.player.h, d: () => this.player.draw(rd, this) });
    for (const g of this.remotes ?? []) if (g.seen) { items.push({ x: g.x, y: g.y, z: g.h, d: () => g.draw(rd, this) }); if (!third) items.push({ y: g.y - 0.5, z: g.h, d: () => rd.shadow(g.x, g.y, 6, 2, 0.35) }); }
    // dynamic shadows: everyone near a lamp throws a long shadow away from it. Sorted just before its owner, so it
    // lands on whatever ground (or terrace) is under them and anything further south still covers it
    const shadowOf = (o, z, wd, sc) => { if (!third) items.push({ y: o.y - 0.5, z, d: () => this.castShadows(rd, o.x, o.y, wd, sc) }); };
    for (const e of this.enemies) if (e.alive && !e.spawning) shadowOf(e, e.h, e.T.boss ? 9 : 6, e.T.boss ? 1.5 : 1);
    for (const pr of this.props) if (pr.caster && pr.y > y0 && pr.y < y1) shadowOf(pr, pr.z ?? this.zAt(pr.x, pr.y - 1), 6, 1);
    if (this.player?.alive) shadowOf(this.player, this.player.h, 6, 1);
    for (const fx of this.fx) items.push({ y: fx.sortY, z: fx.z, d: () => { fx.fx.draw(rd.frame); } });
    this.scene.drawables?.(rd, this, items);
    items.sort((a, b) => a.y - b.y);
    for (const it of items) {
      if (it.strip) { it.d(); continue; }
      const z = Math.round(it.z || 0);
      tag({ x: it.x, y: it.y, z });
      rd.anchor(it.y, z);
      z ? lift(z, it.d) : it.d();
    }
    rd.top();
    if (!third) this.player?.drawXray?.(rd, this);

    const p = rd.p;
    p.reset(); p.place(0, 0);
    rd.top();
    for (const e of this.enemies) { tag({ x: e.x, y: e.y, over: true }); lift(e.h, () => { p.reset(); p.place(0, 0); e.drawOverhead?.(rd, this); }); }
    for (const g of this.remotes ?? []) { tag({ x: g.x, y: g.y, over: true }); g.drawTag(rd); }
    p.reset(); p.place(0, 0);
    for (const n of this.numbers) {
      tag({ x: n.x, y: n.y + 40, over: true });
      const crit = n.kind === "crit", a = n.t > 0.6 ? 1 - (n.t - 0.6) / 0.3 : 1;
      const col = n.kind === "hurt" ? C.hexm : crit ? C.sigillo : n.kind === "xp" || n.kind === "heal" ? R.aether[5] : n.kind === "daze" ? R.seal[5] : C.osso;
      const scale = crit && n.t < 0.12 ? 2 : 1;
      p.text(String(n.v), Math.round(n.x), Math.round(n.y), col, { font: n.kind === "xp" ? "mini" : "big", align: "center", outline: C.notte, scale, a });
    }
    tag({ over: true, y: (this.player?.y ?? 0) });
    setViewYaw(0);
    this.scene.drawOverlay?.(rd, this);
    rd.lightGrid = this.lightFrame(rd);
  }

  // ------------------------------------------------------------ lights
  /** A light that lasts a while and fades (impacts, explosions, spells). */
  addLight(x, y, r, c, k = 0.6, life = 0.25, follow = null) { (this.flashes ??= []).push({ x, y, r, c, k, life, t: 0, follow }); }
  /** Collect this frame's dynamic lights and build the light grid for the screen. */
  lightFrame(rd) {
    const lm = this.level.lightmap;
    if (!lm || this.game.settings?.lighting === false) return null;
    const p = this.player;
    // Wren carries a little aether light; brighter when the mantle is up
    if (p?.alive) lm.add(p.x, p.y - 8, p.mantle ? 70 : 54, R.aether[4], p.mantle ? 0.45 : 0.26);
    for (const g of this.remotes ?? []) if (g.seen && g.alive) lm.add(g.x, g.y - 8, 50, R.aether[4], 0.22);
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (e.state === "windup" && e.atk) {
        const a = e.atk.a, u = Math.min(1, Math.max(0, (e.atk.tau + a.windup) / a.windup));
        lm.add(e.x, e.y - 10, 40, a.color === "gold" ? R.seal[5] : R.hex[4], 0.15 + 0.3 * u);
      }
      const ft = e.atk?.flareAt != null ? (this.time - e.atk.flareAt) / 0.26 : 2;
      if (ft >= 0 && ft <= 1) lm.add(e.x, e.y - 20, 80, e.atk.a.color === "gold" ? R.seal[6] : R.hex[5], 0.9 * Math.sin(ft * Math.PI));
      if (e.burnT > 0) lm.add(e.x, e.y - 8, 40, R.seal[4], 0.4);
    }
    for (const q of this.projectiles) {
      const c = q.mine || q.o ? (q.o?.kind === "arrow" ? R.seal[4] : R.aether[5]) : q.color === "gold" ? R.seal[5] : R.hex[4];
      lm.add(q.x, q.y, q.vfx ? 44 : 30, c, q.vfx ? 0.55 : 0.4);
    }
    for (const k of this.pickups) if (k.weapon) lm.add(k.x, k.y - 6, 36, k.kind === "scroll" ? R.aether[4] : R.seal[4], 0.45);
    for (const f of this.flashes ?? []) {
      if (f.follow) [f.x, f.y] = f.follow();
      lm.add(f.x, f.y, f.r, f.c, f.k * (1 - f.t / f.life));
    }
    this.lightGrid = lm.frame(rd.ox, rd.oy, W, H, this.lightGrid ?? {});
    return this.lightGrid;
  }
}

/** A pixelfx actor ({ mask, pixels, ... }) built from a posed body, so death effects shatter the real silhouette. */
export function actorFromPose(pose, skin) {
  const r = posed(pose);
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let i = 0; i < r.n; i++) { x0 = Math.min(x0, r.xs[i]); y0 = Math.min(y0, r.ys[i]); x1 = Math.max(x1, r.xs[i]); y1 = Math.max(y1, r.ys[i]); }
  const w = x1 - x0 + 1, h = y1 - y0 + 1, data = new Uint8Array(w * h), pixels = new Uint32Array(w * h);
  for (let i = 0; i < r.n; i++) {
    const j = (r.ys[i] - y0) * w + (r.xs[i] - x0), c = r.color[i] >>> 0;
    data[j] = 1;
    pixels[j] = skin.outfit ? outfitPixel(r, i, skin)[0] : skin.map.get(c) ?? c;
  }
  return { mask: { w, h, data }, pixels, x: x0, y: y0, w, h, k: 2, head: [0, y0], chest: [0, -26] };
}

export const FXPAL = {
  aether: RAMPS.aether.slice(1),
  aetherSparks: ["#ffffff", "#9ffbee", "#3ff0d8", "#11857f"],
  seal: RAMPS.seal.slice(0, 7),
  sealSparks: ["#ffffff", "#fff3c9", "#f2b63d", "#9a6018"],
  hex: RAMPS.hex.slice(0, 7),
  hexSparks: ["#ffffff", "#ffd0df", "#ff3d7f", "#850f3e"],
};
export { mixC };
