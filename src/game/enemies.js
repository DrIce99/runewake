// The Hexborn. Every attack is telegraphed by colour: gold you may parry, magenta you must dodge.
// Wind-ups are pixelfx acts stretched over the telegraph time; the strike itself plays at full speed.
import { poseAt } from "../../vendor/pixelfx/core/index.js";
import * as claw from "../../vendor/pixelfx/fx/melee/claw-swipe.js";
import * as thrust from "../../vendor/pixelfx/fx/melee/thrust.js";
import * as sweep from "../../vendor/pixelfx/fx/melee/spear-sweep.js";
import * as slash from "../../vendor/pixelfx/fx/melee/sword-slash.js";
import * as double from "../../vendor/pixelfx/fx/melee/double-slash.js";
import * as cleave from "../../vendor/pixelfx/fx/melee/heavy-cleave.js";
import * as spin from "../../vendor/pixelfx/fx/melee/spin-slash.js";
import * as groundSlam from "../../vendor/pixelfx/fx/impacts/ground-slam.js";
import * as shatter from "../../vendor/pixelfx/fx/spawn/shatter-death.js";
import * as stunned from "../../vendor/pixelfx/fx/status/stunned.js";
import * as muzzle from "../../vendor/pixelfx/fx/projectiles/muzzle-pistol.js";
import * as hitSpark from "../../vendor/pixelfx/fx/impacts/hit-spark.js";
import { sparkle } from "../../vendor/pixelfx/core/index.js";
import * as P from "./poses.js";
import { drawBody, OUTFITS as SKINS } from "./body.js";
import { FXPAL, actorFromPose } from "./world.js";
import { angDiff, turnToward, ringDecal } from "./player.js";
import { C, R, RAMPS } from "../palette.js";
import { sfx } from "../engine/audio.js";

const GOLD = R.seal[4], HEXC = C.hexm;
const withWeapon = (track, extra) => track.map(([t, q, h]) => [t, { ...q, ...extra }, h]);

export const TYPES = {
  husk: {
    name: "Mutaforma", xp: 10, skin: SKINS.husk, idle: P.CLAW_IDLE, hp: 55, speed: 56, r: 6, dazeMax: 45, interrupt: true, range: 30,
    attacks: [{ mod: claw, track: claw.act.poses, color: "gold", windup: 0.55, reach: 36, arc: 1.7, dmg: 13, lunge: 130, cd: [0.9, 1.7], fx: true }],
  },
  lancer: {
    name: "Lanciere", xp: 16, skin: SKINS.lancer, idle: P.SPEAR_IDLE, hp: 80, speed: 46, r: 6, dazeMax: 70, armor: true, range: 70,
    attacks: [
      { mod: thrust, track: withWeapon(thrust.act.poses, { weapon: "spear", two: true }), color: "hex", windup: 0.7, reach: 78, arc: 0.6, dmg: 22, lunge: 300, cd: [1.4, 2.2], fx: false, lungeLine: true },
      { mod: sweep, track: sweep.act.poses, color: "gold", windup: 0.55, reach: 50, arc: 7, dmg: 15, cd: [1.2, 2], fx: true, close: 40 },
    ],
  },
  gunner: {
    name: "Cecchino", xp: 12, skin: SKINS.gunner, idle: P.GUN_IDLE, hp: 38, speed: 60, r: 6, dazeMax: 35, interrupt: true, range: 190, keep: 120,
    attacks: [{ kind: "burst", color: "gold", windup: 0.6, shots: 3, gap: 0.15, dmg: 9, speed: 190, cd: [1.6, 2.6] }],
  },
  warden: {
    name: "Custode del Rintocco", xp: 120, skin: SKINS.warden, idle: P.GREAT_IDLE, hp: 520, speed: 46, r: 9, dazeMax: 220, armor: true, boss: true, range: 56,
    attacks: [
      { mod: slash, track: withWeapon(slash.act.poses, { weapon: "greatsword", two: true }), color: "gold", windup: 0.5, reach: 58, arc: 1.9, dmg: 16, lunge: 110, cd: [0.1, 0.2], fx: true, next: 1 },
      { mod: double, track: withWeapon(double.act.poses, { weapon: "greatsword", two: true }), color: "gold", windup: 0.32, reach: 58, arc: 1.9, dmg: 14, lunge: 90, cd: [0.9, 1.4], fx: true },
      { mod: cleave, track: withWeapon(cleave.act.poses, { weapon: "greatsword", two: true }), color: "hex", windup: 0.75, reach: 64, arc: 1.3, dmg: 28, lunge: 60, cd: [1.2, 1.8], fx: true, slam: 84 },
      { mod: spin, track: withWeapon(spin.act.poses, { weapon: "greatsword", two: true }), color: "hex", windup: 0.65, reach: 60, arc: 7, dmg: 20, cd: [1, 1.6], fx: true, close: 46 },
    ],
  },
};

// Aggression: the Hexborn don't wait around. Pauses between attacks are less than half what they were, the
// telegraphs a fifth shorter (never under 0.28 s, so a reaction is always possible), and they close in faster.
export const AGGRO = { cd: 0.45, windup: 0.8, minWindup: 0.28, speed: 1.2, spawn: 0.45, recoil: 0.5, tokens: 3 };
for (const T of Object.values(TYPES)) {
  T.speed = Math.round(T.speed * AGGRO.speed);
  for (const a of T.attacks) {
    a.windup = Math.max(AGGRO.minWindup, +(a.windup * AGGRO.windup).toFixed(3));
    a.cd = a.cd.map((v) => +(v * AGGRO.cd).toFixed(3));
  }
}

let uid = 0;
export class Enemy {
  constructor(type, x, y, w) {
    const T = TYPES[type];
    this.type = type; this.T = T; this.id = ++uid;
    this.x = x; this.y = y; this.r = T.r; this.vx = 0; this.vy = 0;
    this.hpScale = w?.hpScale ?? 1;
    this.hp = T.hp * this.hpScale; this.maxHp = this.hp;
    this.slowT = 0;
    this.daze = 0;
    this.face = Math.PI / 2;
    this.alive = true; this.gone = false;
    this.state = "spawn"; this.t = 0; this.spawning = true;
    this.cd = 0.25 + Math.random() * 0.45; // ready to strike almost as soon as it lands
    this.flash = 0;
    this.strafe = Math.random() < 0.5 ? 1 : -1;
    this.token = false;
    this.anim = { track: [[0, T.idle]], t: 0 };
    this.shownBar = 0;
    this.stun = null;
    this.h = w?.level ? w.level.heightAt(x, y) : 0;
    this.dmgScale = w?.dmgScale ?? 1;
  }
  get pose() { return this.curPose ?? this.T.idle; }

  // ------------------------------------------------------------ AI
  update(dt, w) {
    if (!this.alive) return;
    this.h = w.level.heightAt(this.x, this.y);
    if (dt === 0) return; // time stopped
    if (this.slowT > 0) { this.slowT -= dt; dt *= 0.4; }
    this.t += dt;
    this.flash = Math.max(0, this.flash - dt);
    this.shownBar = Math.max(0, this.shownBar - dt);
    const p = w.player, dx = p.x - this.x, dy = p.y - this.y, dist = Math.hypot(dx, dy), toP = Math.atan2(dy, dx);
    // knockback
    if (this.vx || this.vy) {
      this.moveBy(this.vx * dt, this.vy * dt, w);
      const f = Math.pow(0.004, dt);
      this.vx *= f; this.vy *= f;
      if (Math.abs(this.vx) + Math.abs(this.vy) < 2) this.vx = this.vy = 0;
    }
    switch (this.state) {
      case "spawn":
        this.curPose = this.T.idle;
        this.face = toP;
        if (this.t > AGGRO.spawn) { this.state = "chase"; this.spawning = false; this.t = 0; }
        break;
      case "chase": this.chase(dt, w, dist, toP); break;
      case "windup":
      case "strike": this.updateAttack(dt, w, dist, toP); break;
      case "hurt":
        this.curPose = P.STAGGER(this.T.idle);
        if (this.t > 0.24) { this.state = "chase"; this.t = 0; }
        break;
      case "recoil":
        this.curPose = { ...P.STAGGER(this.T.idle), lean: -10, crouch: 5 };
        if (this.t > AGGRO.recoil) { this.state = "chase"; this.t = 0; }
        break;
      case "stagger":
        this.curPose = P.STAGGER(this.T.idle);
        if (this.t > 3) { this.state = "chase"; this.t = 0; this.daze = 0; this.stun?.fx.stop(); this.stun = null; }
        break;
    }
    if (p.state === "dead" && this.state === "chase") this.curPose = this.T.idle;
  }
  moveBy(dx, dy, w) { const m = w.level.move(this.x, this.y, dx, dy, 5, 3); this.x = m.x; this.y = m.y; return m; }

  chase(dt, w, dist, toP) {
    const T = this.T, p = w.player;
    this.cd -= dt;
    this.face = turnToward(this.face, toP, dt * 8);
    if (p.state === "dead") return;
    let mx = 0, my = 0, speed = T.speed;
    const want = T.keep ?? T.range * 0.8;
    const sight = w.level.sight(this.x, this.y - 4, p.x, p.y - 4);
    if (!sight) {
      const f = w.flowDir(this.x, this.y);
      if (f) { const l = Math.hypot(f[0], f[1]) || 1; mx = f[0] / l; my = f[1] / l; }
    } else if (dist > want + 8) { mx = Math.cos(toP); my = Math.sin(toP); }
    else if (T.keep && dist < want - 30) { mx = -Math.cos(toP); my = -Math.sin(toP); speed *= 0.8; }
    else {
      // circle while waiting for an opening
      mx = Math.cos(toP + this.strafe * Math.PI / 2) * 0.5; my = Math.sin(toP + this.strafe * Math.PI / 2) * 0.5;
      if (Math.random() < dt * 0.4) this.strafe *= -1;
    }
    const m = this.moveBy(mx * speed * dt, my * speed * dt, w);
    if (m.hitX || m.hitY) this.strafe *= -1;
    const moving = Math.abs(mx) + Math.abs(my) > 0.1;
    this.walkT = (this.walkT ?? 0) + (moving ? dt : 0);
    const tr = P.walkTrack(T.idle, 6, 0.5);
    this.curPose = moving ? poseAt(tr, this.walkT % 0.5) : T.idle;
    // pick an attack
    if (this.cd <= 0 && sight && (T.boss || w.tokens > 0)) {
      const options = T.attacks.filter((a) => (a.close ? dist < a.close + 10 : dist < (a.kind === "burst" ? T.range : a.reach + 14)));
      if (options.length) {
        const a = options[Math.floor(Math.random() * options.length)];
        this.startAttack(a, w);
      }
    }
  }
  startAttack(a, w) {
    if (!this.T.boss) { w.tokens--; this.token = true; }
    this.atk = { a, tau: -a.windup, hit: false, shots: 0, glint: false, lastX: 0, att: { dmg: Math.round(a.dmg * this.dmgScale), color: a.color } };
    this.state = "windup";
    this.t = 0;
    sfx(a.color === "gold" ? "teleGold" : "teleHex");
  }
  releaseToken(w) { if (this.token) { w.tokens++; this.token = false; } }

  updateAttack(dt, w, dist, toP) {
    const A = this.atk, a = A.a;
    A.tau += dt;
    const tau = A.tau;
    if (tau < -0.22) this.face = turnToward(this.face, toP, dt * 6); // lock in just before the strike
    if (!A.glint && tau > -0.24) { A.glint = true; }
    if (a.kind === "burst") return this.updateBurst(dt, w, A, toP);
    const track = a.track, t0 = track[0][0];
    // stretch the act's wind-up over the telegraph, then play the blow at full speed
    const s = tau < 0 ? t0 + ((tau + a.windup) / a.windup) * (0 - t0) : tau;
    const q = poseAt(track, s);
    this.curPose = q;
    const x = q.x ?? 0;
    if (tau >= 0) {
      this.state = "strike";
      const fwd = (x - A.lastX) * 0.8 + (a.lunge && tau < 0.1 ? a.lunge * dt : 0);
      if (fwd && dist > this.r + w.player.r + 2) this.moveBy(Math.cos(this.face) * fwd, Math.sin(this.face) * fwd, w);
      if (!A.fxDone) {
        A.fxDone = true;
        if (a.fx) w.aimedFx(a.mod, this.x, this.y, this.face, { palette: a.color === "gold" ? FXPAL.seal : FXPAL.hex, sparks: a.color === "gold" ? FXPAL.sealSparks : FXPAL.hexSparks, stone: RAMPS.stone[5] });
        sfx("swing", a.slam ? 3 : 1);
      }
      const ht = a.mod.act.hits[0].t;
      if (!A.hit && tau >= ht) {
        A.hit = true;
        this.strikePlayer(w, a);
      }
    }
    A.lastX = x;
    const end = Math.min(track.at(-1)[0], (a.mod.act.hits.at(-1).t ?? 0) + 0.55);
    if (tau > end) this.endAttack(w, a);
  }
  strikePlayer(w, a) {
    const p = w.player;
    // a dash that starts inside the blow still counts as dodging it: that is the perfect dodge
    const spots = [[p.x, p.y]];
    if (p.state === "dash" && p.dashAge <= 0.24 && p.dashFrom) spots.push(p.dashFrom);
    if (a.slam) {
      const sx = this.x + Math.cos(this.face) * 30, sy = this.y + Math.sin(this.face) * 30;
      w.spawnFx(groundSlam, { x: sx, y: sy, palette: FXPAL.hex, stone: RAMPS.stone[5], reach: a.slam }, sy - 4);
      w.shake(6);
      sfx("hit", true);
      if (spots.some(([x, y]) => Math.hypot(x - sx, y - sy) < a.slam)) p.receive(w, this.atk.att, this);
      return;
    }
    const inside = ([x, y]) => {
      const dx = x - this.x, dy = y - this.y, d = Math.hypot(dx, dy);
      const inArc = a.arc >= 6.2 || Math.abs(angDiff(Math.atan2(dy, dx), this.face)) < a.arc / 2 + 0.2;
      return d < a.reach + p.r && inArc;
    };
    if (spots.some(inside)) p.receive(w, this.atk.att, this);
  }
  endAttack(w, a) {
    this.releaseToken(w);
    if (a.next !== undefined && this.state !== "hurt") {
      this.startAttack(this.T.attacks[a.next], w);
      this.atk.tau = -this.T.attacks[a.next].windup;
      return;
    }
    this.state = "chase";
    this.t = 0;
    this.cd = a.cd[0] + Math.random() * (a.cd[1] - a.cd[0]);
  }
  updateBurst(dt, w, A, toP) {
    const a = A.a;
    this.curPose = A.tau < 0 ? { ...this.T.idle, crouch: 4, fx: 15, fy: -25, lean: -2 } : { ...this.T.idle, fx: 17, fy: -25 };
    if (A.tau >= 0) {
      this.state = "strike";
      const k = Math.floor(A.tau / a.gap);
      while (A.shots <= k && A.shots < a.shots) {
        A.shots++;
        const mx = this.x + Math.cos(this.face) * 16, my = this.y + Math.sin(this.face) * 6;
        const bolt = new Bolt(mx, my, this.face + (Math.random() - 0.5) * 0.12, a.speed, Math.round(a.dmg * this.dmgScale), a.color, this);
        bolt.z = this.h;
        w.projectiles.push(bolt);
        w.spawnFx(muzzle, { x: mx, y: my, flip: Math.cos(this.face) < 0, angle: Math.cos(this.face) < 0 ? this.face + Math.PI : this.face, palette: FXPAL.seal, height: 0 }, my + 4);
        sfx("shot");
        this.vx -= Math.cos(this.face) * 20; this.vy -= Math.sin(this.face) * 20;
      }
      if (A.tau > a.gap * a.shots + 0.35) this.endAttack(w, a);
    }
  }

  // ------------------------------------------------------------ taking hits
  takeHit(w, h) {
    if (!this.alive || this.spawning) return;
    const staggered = this.state === "stagger";
    let dmg = Math.round(h.dmg * (staggered ? 1.6 : 1));
    this.hp -= dmg;
    this.flash = 0.08;
    this.shownBar = 2.5;
    w.number(this.x, this.y - 44, dmg, h.crit || staggered ? "crit" : "n", this.h);
    if (this.hp <= 0) return this.die(w, h);
    if (!staggered) {
      this.daze += h.daze;
      if (this.daze >= this.T.dazeMax) return this.staggerStart(w);
    }
    const armored = this.T.armor && (this.state === "windup" || this.state === "strike") && !h.heavy;
    const kn = (armored ? 0.15 : 1) * h.knock * (this.T.boss ? 0.3 : 1);
    this.vx += Math.cos(h.dir) * kn; this.vy += Math.sin(h.dir) * kn;
    if (!armored && !staggered && (this.T.interrupt || h.heavy || this.state === "chase")) {
      if (this.state === "windup" || this.state === "strike") this.releaseToken(w);
      this.state = "hurt"; this.t = 0;
    }
  }
  parried(w, att, by) {
    this.daze += this.T.boss ? 60 : 40;
    this.flash = 0.12;
    this.shownBar = 2.5;
    this.releaseToken(w);
    if (this.daze >= this.T.dazeMax) return this.staggerStart(w);
    this.state = "recoil"; this.t = 0;
    const a = Math.atan2(this.y - by.y, this.x - by.x);
    this.vx = Math.cos(a) * 150; this.vy = Math.sin(a) * 150;
  }
  staggerStart(w) {
    this.releaseToken(w);
    this.state = "stagger"; this.t = 0;
    this.daze = this.T.dazeMax;
    sfx("stagger");
    w.callout(this.T.boss ? "Custode stordito" : "Stordito", "sigillo");
    w.impact(this.x, this.y - 20, 0.1, C.sigillo);
    w.hitstop(0.12);
    this.stun = w.spawnFx(stunned, { x: this.x, y: this.y - 40, palette: RAMPS.seal.slice(0, 7), birds: ["#1a1422", "#ff3d7f", "#ffd0df", "#ffffff"], seed: this.id }, this.y + 1, { follow: () => [this.x, this.y - 40], dy: 41 });
  }
  die(w, h) {
    this.alive = false;
    this.gone = true;
    this.releaseToken(w);
    this.stun?.fx.stop();
    const pose = { ...this.pose, yaw: this.face };
    w.spawnFx(shatter, { x: this.x, y: this.y, palette: FXPAL.hex, actor: actorFromPose(pose, this.T.skin), seed: this.id, flip: Math.cos(h.dir) < 0 }, this.y);
    sfx("die");
    w.hitstop(this.T.boss ? 0.25 : 0.08);
    if (this.T.boss) { w.impact(this.x, this.y - 20, 0.2, C.hexm); w.slowmo(0.25, 1); }
    w.decals.push(ringDecal(this.x, this.y, C.hexm, 0.5, 40));
    w.game.gainXP(Math.round(this.T.xp * this.hpScale), this);
    w.onKill?.(this);
    w.scene.onKill?.(w, this);
  }

  // ------------------------------------------------------------ drawing
  drawFloor(rd, w) {
    if (this.state === "spawn") {
      const u = Math.min(1, this.t / AGGRO.spawn);
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2 + this.t * 4, r = 16 * (1 - u * 0.4);
        rd.put(this.x + Math.cos(a) * r, this.y + Math.sin(a) * r * 0.4, C.hexm, 0.9);
        rd.light(this.x + Math.cos(a) * r, this.y + Math.sin(a) * r * 0.4, C.hexm, 0.6);
      }
      return;
    }
    rd.shadow(this.x, this.y, this.T.boss ? 12 : 9, 3);
    // the telegraph on the floor: a fan in the attack's colour that fills as the strike nears
    if ((this.state === "windup" || this.state === "strike") && this.atk?.a.kind !== "burst") {
      const a = this.atk.a, u = Math.min(1, (this.atk.tau + a.windup) / a.windup), col = a.color === "gold" ? GOLD : HEXC;
      if (this.atk.tau > 0.12) return;
      const reach = a.slam ?? a.reach, cx = a.slam ? this.x + Math.cos(this.face) * 30 : this.x, cy = a.slam ? this.y + Math.sin(this.face) * 30 : this.y;
      const half = a.slam ? Math.PI : Math.min(Math.PI, a.arc / 2);
      for (let r = 4; r <= reach; r += 1)
        for (let k = -half; k <= half; k += 1.2 / Math.max(6, r)) {
          const ang = (a.slam ? 0 : this.face) + k, px = cx + Math.cos(ang) * r, py = cy + Math.sin(ang) * r * 0.55;
          const edge = r > reach - 1.5 || Math.abs(Math.abs(k) - half) < 0.06;
          if (edge) { rd.put(px, py, col, 0.5 + u * 0.5); rd.light(px, py, col, 0.25 + u * 0.4); }
          else if (r < reach * u) rd.put(px, py, col, 0.12 + u * 0.18);
        }
    }
  }
  draw(rd, w) {
    if (!this.alive) return;
    const q = { ...this.pose, yaw: ((this.pose.yaw ?? 0) + this.face) };
    delete q.x; delete q.y;
    let outline = 0, outlineK = 0.6, flash = this.flash > 0 ? 1 : 0;
    if (this.state === "windup" || (this.state === "strike" && this.atk.tau < 0.08)) {
      const a = this.atk.a;
      outline = a.color === "gold" ? GOLD : HEXC;
      // the glint: one bright beat just before the blow lands
      if (this.atk.tau > -0.26 && this.atk.tau < -0.18) flash = 0.6;
      outlineK = this.atk.tau > -0.3 ? 1.2 : 0.5;
    }
    if (this.state === "stagger") outline = R.seal[3];
    const alpha = this.state === "spawn" ? Math.min(1, this.t / (AGGRO.spawn * 0.85)) : 1;
    const tint = w.timeStop > 0 ? [R.stone[7], 0.65] : this.slowT > 0 ? [R.aether[5], 0.3] : null;
    drawBody(rd, q, this.x, this.y, this.T.skin, { flash, outline, outlineK, alpha, tint });
    if ((this.state === "windup") && this.atk.tau > -0.26 && this.atk.tau < -0.1) {
      const p = rd.p; p.reset(); p.place(0, 0);
      const col = this.atk.a.color === "gold" ? GOLD : HEXC;
      const gx = this.x + Math.cos(this.face) * 10, gy = this.y - 30;
      sparkle(p, gx, gy, 7 * (1 - (this.atk.tau + 0.26) / 0.16), C.osso, col, 0.9);
    }
    if (this.state === "spawn") {
      const p = rd.p; p.reset(); p.place(0, 0);
      const u = Math.min(1, this.t / AGGRO.spawn);
      p.glowLine(this.x, this.y - 70 * (1 - u), this.x, this.y, 3, C.hexm, 0.6 * (1 - u));
    }
  }
  drawOverhead(rd, w) {
    if (!this.alive || this.T.boss || this.spawning) return;
    if (this.shownBar <= 0 && this.daze <= 0) return;
    const bw = 20, x = Math.round(this.x - bw / 2), y = Math.round(this.y - 46);
    const hpW = Math.round((this.hp / this.maxHp) * bw), dz = Math.round((this.daze / this.T.dazeMax) * bw);
    for (let i = -1; i <= bw; i++) { rd.put(x + i, y - 1, C.notte); rd.put(x + i, y + 2, C.notte); rd.put(x + i, y + 3, C.notte); }
    for (let i = 0; i < bw; i++) {
      rd.put(x + i, y, i < hpW ? C.hexm : R.stone[3]);
      rd.put(x + i, y + 1, i < hpW ? R.hex[3] : R.stone[2]);
      rd.put(x + i, y + 2, i < dz ? (this.state === "stagger" ? C.osso : C.sigillo) : R.stone[2]);
    }
    rd.put(x - 1, y, C.notte); rd.put(x - 1, y + 1, C.notte); rd.put(x + bw, y, C.notte); rd.put(x + bw, y + 1, C.notte);
  }
}

// ------------------------------------------------------------ bolts (gold: parry sends them back)
export class Bolt {
  constructor(x, y, a, speed, dmg, color, owner) {
    Object.assign(this, { x, y, a, speed, dmg, color, owner, t: 0, dead: false, mine: false, trail: [] });
  }
  update(dt, w) {
    this.t += dt;
    this.trail.push([this.x, this.y]);
    if (this.trail.length > 6) this.trail.shift();
    this.x += Math.cos(this.a) * this.speed * dt;
    this.y += Math.sin(this.a) * this.speed * dt;
    if (w.level.solidAt(this.x, this.y) || w.level.heightAt(this.x, this.y) > (this.z ?? 0) + 6 || this.t > 2.5) { this.dead = true; return; }
    if (this.mine) {
      for (const e of w.enemies)
        if (e.alive && !e.spawning && Math.hypot(e.x - this.x, e.y - this.y) < e.r + 8) {
          e.takeHit(w, { dmg: this.dmg * 3, daze: 30, knock: 120, dir: this.a, heavy: true, crit: true, from: this });
          w.spawnFx(hitSpark, { x: e.x, y: e.y, palette: FXPAL.seal, height: 20 }, e.y + 2);
          sfx("hit", true); w.hitstop(0.06); w.addCombo();
          this.dead = true; return;
        }
      return;
    }
    const p = w.player;
    if (Math.hypot(p.x - this.x, p.y - this.y) < p.r + 5) {
      const res = p.receive(w, { dmg: this.dmg, color: this.color, bolt: this }, this);
      if (res !== "dodge" && res !== "miss" && res !== "parry") this.dead = true;
    }
  }
  parried(w, att, by) {
    // back where it came from, faster and on our side
    const o = this.owner;
    this.a = o?.alive ? Math.atan2(o.y - this.y, o.x - this.x) : this.a + Math.PI;
    this.speed *= 1.8;
    this.mine = true;
    this.color = "aether";
  }
  draw(rd) {
    const h = 22, col = this.mine ? R.aether[5] : this.color === "gold" ? GOLD : HEXC, hot = this.mine ? R.aether[7] : this.color === "gold" ? R.seal[6] : R.hex[6];
    for (let i = 0; i < this.trail.length; i++) {
      const [x, y] = this.trail[i], k = (i + 1) / this.trail.length;
      rd.put(x, y - h, col, k * 0.9); rd.light(x, y - h, col, k * 0.4);
    }
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) rd.put(this.x + i, this.y - h + j, Math.abs(i) + Math.abs(j) === 2 ? 0 : hot);
    const p = rd.p; p.reset(); p.place(0, 0);
    p.glow(this.x, this.y - h, 7, col, 0.7);
    rd.shadow(this.x, this.y, 2, 1, 0.3);
  }
}
