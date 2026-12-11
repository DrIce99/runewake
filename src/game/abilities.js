// Abilities (E) and ultimates (Q): pixelfx spells cast for real. Each cast plays a body animation through the
// player's attack system (onFire runs when the gesture lands) and schedules the damage on the spell's own beat.
import { READY } from "../../vendor/pixelfx/core/index.js";
import * as thrust from "../../vendor/pixelfx/fx/melee/thrust.js";
import * as nova from "../../vendor/pixelfx/fx/ice/frost-nova.js";
import * as zap from "../../vendor/pixelfx/fx/lightning/zap-hit.js";
import * as blinkOut from "../../vendor/pixelfx/fx/arcane/blink-out.js";
import * as blinkIn from "../../vendor/pixelfx/fx/arcane/blink-in.js";
import * as spike from "../../vendor/pixelfx/fx/nature/earth-spike.js";
import * as clap from "../../vendor/pixelfx/fx/lightning/thunderclap.js";
import * as strike from "../../vendor/pixelfx/fx/lightning/lightning-strike.js";
import * as meteor from "../../vendor/pixelfx/fx/fire/meteor.js";
import * as timeStop from "../../vendor/pixelfx/fx/arcane/time-stop.js";
import * as pillar from "../../vendor/pixelfx/fx/holy/holy-pillar.js";
import * as P from "./poses.js";
import { SKILLS, ULTS, COUNTERS, POSTURES } from "./moves.js";
import { ringDecal } from "./player.js";
const COUNTER = COUNTERS.vortice; // the Runic Step strikes with the spin, whatever counter is equipped
import { FXPAL, actorFromPose } from "./world.js";
import { C, R, RAMPS } from "../palette.js";
import { sfx } from "../engine/audio.js";

const AETHER8 = RAMPS.aether, SEAL8 = RAMPS.seal;
const RUNESTONE = ["#0b0815", "#1c1730", "#2b2742", "#38334f", "#4a4566", "#635e83", "#8c86ad", "#ddd8ea"];
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
const inCone = (p, e, aim, cone, max) => Math.hypot(e.x - p.x, e.y - p.y) < max && Math.abs(angDiff(Math.atan2(e.y - p.y, e.x - p.x), aim)) < cone;
const living = (w) => w.enemies.filter((e) => e.alive && !e.spawning);
const dmgMul = (w) => w.game.stats.dmg;
function hurt(w, p, e, dmg, daze, knock, o = {}) {
  e.takeHit(w, { dmg: Math.round(dmg * dmgMul(w)), daze, knock, dir: Math.atan2(e.y - p.y, e.x - p.x), heavy: true, crit: !!o.crit, from: p });
  w.addCombo();
}
// body gestures for casting
const CAST_THRUST = { mod: thrust, track: thrust.act.poses, times: [], start: -0.18, end: 0.5, cancel: 0.3, speed: 1.25, hits: [], skill: true };
const RAISE = { ...READY, weapon: "sword", crouch: 2, fx: 4, fy: -44, sa: -1.57, bx: -4, by: -40, turn: 1 };
const SLAM = { ...READY, weapon: "sword", crouch: 9, lean: 4, fx: 14, fy: -6, sa: 0.3, bx: 8, by: -10, ffx: 9, fbx: -9, turn: 1 };
const CAST_RAISE = { mod: null, track: [[-0.25, P.IDLE], [-0.05, RAISE, "out"], [0.3, RAISE], [0.6, P.IDLE]], times: [], start: -0.25, end: 0.6, cancel: 0.35, speed: 1, hits: [], skill: true };
const CAST_SLAM = { mod: null, track: [[-0.25, P.IDLE], [-0.08, RAISE, "out"], [0, SLAM, "snap"], [0.35, SLAM], [0.65, P.IDLE]], times: [], start: -0.25, end: 0.65, cancel: 0.4, speed: 1.1, hits: [], skill: true };

// ------------------------------------------------------------------ abilities
const CAST = {
  // ---- passive: no swing, no cost, they change how the next blows land
  posture(p, w) {
    if (p.postureCd > 0) return;
    p.postureCd = 0.25;
    p.posture = ((p.posture ?? 0) + 1) % POSTURES.length;
    const ps = POSTURES[p.posture], col = ps.color === "sigillo" ? SEAL8[5] : ps.color === "hex" ? RAMPS.hex[4] : AETHER8[5];
    w.callout(`Postura: ${ps.name}`, ps.color);
    w.decals.push(ringDecal(p.x, p.y, col, 0.35, 30));
    sfx("ui");
  },
  mantello(p, w) {
    if (!p.mantle && p.aether < 10) { w.callout("Etere insufficiente", "muted"); return; }
    p.mantle = !p.mantle;
    w.callout(p.mantle ? "Mantello d'etere" : "Mantello spento", p.mantle ? "etere" : "muted");
    w.decals.push(ringDecal(p.x, p.y, R.aether[p.mantle ? 6 : 3], 0.4, p.mantle ? 34 : 18));
    sfx(p.mantle ? "skill" : "ui");
  },

  lancia(p, w, aim) { p.beginAttack(w, aim, { ...CAST_THRUST, onFire: () => p.fireLance(w) }); },

  nova(p, w, aim) {
    p.beginAttack(w, aim, { ...CAST_SLAM, onFire: () => {
      w.spawnFx(nova, { x: p.x, y: p.y, palette: AETHER8, reach: 80, actor: actorFromPose(p.finalPose(), p.skin), seed: 4 }, p.y + 1);
      sfx("skill");
      w.later(0.12, () => {
        w.shake(4);
        for (const e of living(w)) if (Math.hypot(e.x - p.x, (e.y - p.y) * 1.3) < 84) { hurt(w, p, e, 18, 30, 90); e.slowT = 3; }
      });
    } });
  },

  catena(p, w, aim) {
    p.beginAttack(w, aim, { ...CAST_THRUST, onFire: () => {
      const chain = [];
      let from = p, first = living(w).filter((e) => inCone(p, e, aim, 0.9, 160)).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
      if (!first) { w.callout("Nessun bersaglio", "muted"); return; }
      chain.push(first);
      while (chain.length < 4) {
        const last = chain.at(-1), next = living(w).filter((e) => !chain.includes(e) && Math.hypot(e.x - last.x, e.y - last.y) < 100).sort((a, b) => Math.hypot(a.x - last.x, a.y - last.y) - Math.hypot(b.x - last.x, b.y - last.y))[0];
        if (!next) break;
        chain.push(next);
      }
      sfx("skill");
      w.projectiles.push(new Arc([p, ...chain], p.h));
      chain.forEach((e, i) => w.later(0.05 + i * 0.07, () => {
        if (!e.alive) return;
        hurt(w, p, e, 16, 24, 40);
        w.spawnFx(zap, { x: e.x, y: e.y, palette: AETHER8, seed: i + 2 }, e.y + 1);
        sfx("hit", false);
      }));
    } });
  },

  passo(p, w, aim) {
    const target = (p.lock?.alive && p.lock) || living(w).filter((e) => inCone(p, e, aim, 0.9, 150)).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
    const actor = actorFromPose(p.finalPose(), p.skin);
    w.spawnFx(blinkOut, { x: p.x, y: p.y, palette: AETHER8, actor, seed: 11 }, p.y);
    sfx("dash");
    let tx, ty;
    if (target) {
      const a = Math.atan2(target.y - p.y, target.x - p.x);
      const m = w.level.move(target.x, target.y, Math.cos(a) * 20, Math.sin(a) * 20, 5, 3);
      tx = m.x; ty = m.y;
    } else {
      const m = w.level.move(p.x, p.y, Math.cos(aim) * 80, Math.sin(aim) * 80, 5, 3);
      tx = m.x; ty = m.y;
    }
    p.x = tx; p.y = ty;
    for (const c of Object.values(p.chains)) c.reset();
    p.iframes = 0.45;
    w.spawnFx(blinkIn, { x: p.x, y: p.y, palette: AETHER8, actor, seed: 12 }, p.y);
    const face = target ? Math.atan2(target.y - p.y, target.x - p.x) : aim;
    p.beginAttack(w, face, { ...COUNTER, counter: false, skill: true, hits: COUNTER.hits.map((h) => ({ ...h, dmg: 24 })) });
  },

  pilastri(p, w, aim) {
    p.beginAttack(w, aim, { ...CAST_SLAM, onFire: () => {
      sfx("skill");
      for (let i = 0; i < 4; i++) {
        const d = 30 + i * 24, x = p.x + Math.cos(aim) * d, y = p.y + Math.sin(aim) * d;
        if (w.level.boxHits(x, y, 4, 3)) break;
        w.later(i * 0.09, () => {
          w.spawnFx(spike, { x, y, palette: RUNESTONE, glow: ["#073036", "#11857f", "#3ff0d8", "#9ffbee", "#ffffff"], height: 44, seed: 5 + i }, y + 2);
          w.later(0.34, () => {
            w.shake(3); sfx("hit", true);
            for (const e of living(w)) if (Math.hypot(e.x - x, (e.y - y) * 1.3) < 24) hurt(w, p, e, 20, 22, 120);
          });
        });
      }
    } });
  },

  rombo(p, w, aim) {
    p.beginAttack(w, aim, { ...CAST_RAISE, onFire: () => {
      w.spawnFx(clap, { x: p.x, y: p.y, palette: AETHER8, sparks: FXPAL.aetherSparks, reach: 90, actor: actorFromPose(p.finalPose(), p.skin), seed: 6 }, p.y + 1);
      sfx("ult");
      w.later(0.12, () => {
        w.shake(7); w.impact(p.x, p.y - 20, 0.08, R.aether[6]);
        for (const e of living(w)) if (Math.hypot(e.x - p.x, (e.y - p.y) * 1.3) < 94) hurt(w, p, e, 22, 40, 240);
      });
    } });
  },
};

// ------------------------------------------------------------------ ultimates
function ultStart(p, w, name) {
  p.flux = 0;
  p.iframes = 1.2;
  sfx("ult");
  w.slowmo(0.25, 0.5);
  w.callout(name, "etere");
}
const ULT = {
  rintocco(p, w) {
    const targets = living(w).filter((e) => Math.hypot(e.x - p.x, e.y - p.y) < 260).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y)).slice(0, 7);
    ultStart(p, w, "Rintocco");
    p.beginAttack(w, p.face, CAST_RAISE);
    w.impact(p.x, p.y - 20, 0.16, R.aether[6]);
    targets.forEach((e, i) => w.later(0.12 + i * 0.09, () => {
      if (!e.alive) return;
      w.spawnFx(strike, { x: e.x, y: e.y, palette: AETHER8, sparks: FXPAL.aetherSparks, seed: i + 3 }, e.y + 1);
      hurt(w, p, e, 48, 80, 60, { crit: true });
      w.shake(5); sfx("hit", true);
    }));
  },
  meteora(p, w) {
    let spots = living(w).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y)).slice(0, 3).map((e) => [e.x, e.y]);
    if (!spots.length) spots = [[p.x + Math.cos(p.face) * 60, p.y + Math.sin(p.face) * 60]];
    ultStart(p, w, "Pioggia di meteore");
    p.beginAttack(w, p.face, CAST_RAISE);
    spots.forEach(([x, y], i) => w.later(i * 0.18, () => {
      w.spawnFx(meteor, { x, y, palette: SEAL8, stone: RAMPS.stone[5], rock: RAMPS.stone.slice(1, 5), seed: 9 + i }, y + 1);
      w.later(0.62, () => {
        w.shake(8); w.impact(x, y - 10, 0.1, C.sigillo); sfx("hit", true);
        for (const e of living(w)) if (Math.hypot(e.x - x, (e.y - y) * 1.3) < 44) hurt(w, p, e, 55, 60, 200, { crit: true });
      });
    }));
  },
  tempo(p, w) {
    ultStart(p, w, "Tempo fermo");
    p.beginAttack(w, p.face, CAST_RAISE);
    w.spawnFx(timeStop, { x: p.x, y: p.y - 18, palette: AETHER8, seed: 14 }, p.y + 2, { follow: () => [p.x, p.y - 18], dy: 20, real: true });
    w.later(0.3, () => { w.timeStop = 4; w.impact(p.x, p.y - 40, 0.1, R.aether[6]); });
  },
  colonna(p, w) {
    ultStart(p, w, "Colonna d'alba");
    p.beginAttack(w, p.face, CAST_RAISE);
    w.spawnFx(pillar, { x: p.x, y: p.y, seed: 3 }, p.y + 2);
    w.later(0.66, () => {
      w.shake(8); w.impact(p.x, p.y - 30, 0.14, C.sigillo); sfx("parry");
      p.heal(30, w);
      for (const e of living(w)) if (Math.hypot(e.x - p.x, (e.y - p.y) * 1.3) < 80) hurt(w, p, e, 70, 90, 260, { crit: true });
    });
  },
};

export function castSkill(p, w, aim) {
  const id = w.game.save.loadout.skill, s = SKILLS[id];
  if (!s) return;
  if (p.aether < s.cost) { w.callout("Etere insufficiente", "muted"); return; }
  p.aether -= s.cost;
  // an ability is a way out too: half a second where nothing can touch her (the passives don't count)
  if (!s.passive) p.iframes = Math.max(p.iframes, 0.5);
  CAST[id](p, w, aim);
}
export function castUlt(p, w) {
  if (p.flux < 100) { w.callout("Flusso non pronto", "muted"); return; }
  p.iframes = Math.max(p.iframes, 1.1); // the ultimate: a full second untouchable
  ULT[w.game.save.loadout.ult](p, w);
}

// ------------------------------------------------------------------ the chain lightning's arcs
class Arc {
  constructor(points, z) { this.points = points; this.z = z; this.t = 0; this.dead = false; this.x = points[0].x; this.y = points[0].y; this.seed = 0; }
  update(dt) { this.t += dt; if (this.t > 0.4) this.dead = true; if (Math.floor(this.t * 30) !== this.seed) this.seed = Math.floor(this.t * 30); }
  draw(rd) {
    const k = 1 - this.t / 0.4;
    for (let i = 0; i < this.points.length - 1; i++) {
      const a = this.points[i], b = this.points[i + 1];
      if (this.t < i * 0.07) break;
      const ax = a.x, ay = a.y - (i === 0 ? 24 : 20), bx = b.x, by = b.y - 20, n = 8;
      let px = ax, py = ay;
      for (let s = 1; s <= n; s++) {
        const u = s / n, j = s === n ? 0 : (Math.sin((this.seed + s * 13 + i * 7) * 12.9898) * 43758.5453 % 1) * 10;
        const nx = ax + (bx - ax) * u - (by - ay) / 60 * j, ny = ay + (by - ay) * u + (bx - ax) / 60 * j;
        const len = Math.ceil(Math.hypot(nx - px, ny - py));
        for (let q = 0; q <= len; q++) {
          const x = px + ((nx - px) * q) / len, y = py + ((ny - py) * q) / len;
          rd.put(x, y, k > 0.5 ? C.osso : R.aether[5], k);
          rd.light(x, y, R.aether[5], 0.7 * k);
        }
        px = nx; py = ny;
      }
    }
  }
}
