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
import * as muzzleShotgun from "../../vendor/pixelfx/fx/projectiles/muzzle-shotgun.js";
import * as iceLance from "../../vendor/pixelfx/fx/ice/ice-lance.js";
import * as snowBurst from "../../vendor/pixelfx/fx/ice/snowflake-burst.js";
import * as fireball from "../../vendor/pixelfx/fx/fire/fireball.js";
import * as voidOrb from "../../vendor/pixelfx/fx/shadow/void-orb.js";
import * as smallExplosion from "../../vendor/pixelfx/fx/explosions/small-explosion.js";
import * as flamePillar from "../../vendor/pixelfx/fx/fire/flame-pillar.js";
import * as runeCircle from "../../vendor/pixelfx/fx/arcane/rune-circle.js";
import * as shieldBlock from "../../vendor/pixelfx/fx/impacts/shield-block.js";
import * as burningFx from "../../vendor/pixelfx/fx/status/burning.js";
import * as slowedFx from "../../vendor/pixelfx/fx/status/slowed.js";
import { sparkle, createFx } from "../../vendor/pixelfx/core/index.js";
import * as P from "./poses.js";
import { drawBody, OUTFITS as SKINS } from "./body.js";
import { FXPAL, actorFromPose } from "./world.js";
import { angDiff, turnToward, ringDecal } from "./player.js";
import { C, R, RAMPS } from "../palette.js";
import { sfx } from "../engine/audio.js";

const GOLD = R.seal[4], HEXC = C.hexm;
const withWeapon = (track, extra) => track.map(([t, q, h]) => [t, { ...q, ...extra }, h]);

// Attacks: `chain` ones are follow-ups only (they come after another through `next`), so a type opens with one
// attack and can carry on into a string of the same kind: three gold claws to parry in a row, two thrusts and a
// magenta lunge... Every blow of a string is telegraphed on its own.
// poise: the hidden stance. Damage chips it; while it holds, hits land without interrupting what they're doing.
export const TYPES = {
  husk: {
    name: "Mutaforma", xp: 10, skin: SKINS.husk, idle: P.CLAW_IDLE, hp: 55, speed: 56, r: 6, dazeMax: 45, poise: 8, range: 30,
    attacks: [
      // three claws, each a beat faster: parry, parry, parry
      { mod: claw, track: claw.act.poses, color: "gold", windup: 0.55, reach: 36, arc: 1.7, dmg: 11, lunge: 120, cd: [0.9, 1.7], fx: true, next: 1 },
      { mod: claw, track: claw.act.poses, color: "gold", windup: 0.36, reach: 36, arc: 1.7, dmg: 11, lunge: 110, cd: [0.9, 1.7], fx: true, next: 2, chain: true },
      { mod: claw, track: claw.act.poses, color: "gold", windup: 0.32, reach: 38, arc: 1.9, dmg: 15, lunge: 150, cd: [1.2, 2], fx: true, chain: true },
      // the pounce: a long leap, magenta (dodge it)
      { mod: claw, track: claw.act.poses, color: "hex", windup: 0.7, reach: 40, arc: 1.4, dmg: 18, lunge: 420, cd: [1.4, 2.2], fx: true, far: 120 },
      { mod: claw, track: claw.act.poses, color: "gold", windup: 0.5, reach: 36, arc: 1.7, dmg: 13, lunge: 130, cd: [0.9, 1.7], fx: true },
    ],
  },
  lancer: {
    name: "Lanciere", xp: 16, skin: SKINS.lancer, idle: P.SPEAR_IDLE, hp: 80, speed: 46, r: 6, dazeMax: 70, poise: 30, range: 70,
    attacks: [
      { mod: thrust, track: withWeapon(thrust.act.poses, { weapon: "spear", two: true }), color: "hex", windup: 0.7, reach: 78, arc: 0.6, dmg: 22, lunge: 300, cd: [1.4, 2.2], fx: false, lungeLine: true },
      { mod: sweep, track: sweep.act.poses, color: "gold", windup: 0.55, reach: 50, arc: 7, dmg: 15, cd: [1.2, 2], fx: true, close: 40 },
      // three thrusts: gold, gold, and a magenta lunge to finish
      { mod: thrust, track: withWeapon(thrust.act.poses, { weapon: "spear", two: true }), color: "gold", windup: 0.5, reach: 66, arc: 0.6, dmg: 12, lunge: 90, cd: [1, 1.6], fx: false, next: 3 },
      { mod: thrust, track: withWeapon(thrust.act.poses, { weapon: "spear", two: true }), color: "gold", windup: 0.34, reach: 66, arc: 0.6, dmg: 12, lunge: 90, cd: [1, 1.6], fx: false, next: 4, chain: true },
      { mod: thrust, track: withWeapon(thrust.act.poses, { weapon: "spear", two: true }), color: "hex", windup: 0.42, reach: 80, arc: 0.6, dmg: 20, lunge: 280, cd: [1.4, 2], fx: false, lungeLine: true, chain: true },
      // sweep and thrust
      { mod: sweep, track: sweep.act.poses, color: "gold", windup: 0.5, reach: 52, arc: 7, dmg: 13, cd: [1.2, 2], fx: true, close: 48, next: 6 },
      { mod: thrust, track: withWeapon(thrust.act.poses, { weapon: "spear", two: true }), color: "gold", windup: 0.34, reach: 70, arc: 0.6, dmg: 14, lunge: 160, cd: [1.2, 1.8], fx: false, chain: true },
    ],
  },
  gunner: {
    name: "Cecchino", xp: 12, skin: SKINS.gunner, idle: P.GUN_IDLE, hp: 38, speed: 60, r: 6, dazeMax: 35, poise: 6, range: 190, keep: 120,
    attacks: [
      { kind: "burst", color: "gold", windup: 0.6, shots: 3, gap: 0.15, dmg: 9, speed: 190, cd: [1.6, 2.6] },
      // a shotgun spread: five pellets at once, every one parryable
      { kind: "burst", color: "gold", windup: 0.65, shots: 1, fan: 5, spread: 0.55, gap: 0.2, dmg: 7, speed: 210, cd: [1.8, 2.6], muzzle: "shotgun", close: 110 },
      // a grenade lobbed where you stand: magenta, get out
      { kind: "lob", color: "hex", windup: 0.7, dmg: 20, flight: 0.7, blast: 40, cd: [2.4, 3.4] },
    ],
  },
  mistico: {
    name: "Veggente", xp: 14, skin: SKINS.mistico, idle: P.STAFF_IDLE, hp: 50, speed: 50, r: 6, dazeMax: 40, poise: 14, range: 200, keep: 140,
    attacks: [
      // three lances of ice: gold, parry them back
      { kind: "burst", color: "gold", windup: 0.62, shots: 3, gap: 0.13, dmg: 9, speed: 230, cd: [1.6, 2.4], spell: "ice" },
      // a fireball: magenta, too hot to parry
      { kind: "burst", color: "hex", windup: 0.75, shots: 1, gap: 0.2, dmg: 18, speed: 170, cd: [1.8, 2.6], spell: "fire", size: 2 },
      // a slow void orb that follows you
      { kind: "burst", color: "hex", windup: 0.8, shots: 1, gap: 0.2, dmg: 16, speed: 80, cd: [2.4, 3.2], spell: "void", homing: 1.6, life: 4.5, size: 3 },
    ],
  },
  warden: {
    name: "Custode del Rintocco", xp: 120, skin: SKINS.warden, idle: P.GREAT_IDLE, hp: 520, speed: 46, r: 9, dazeMax: 220, poise: 120, boss: true, range: 56,
    attacks: [
      { mod: slash, track: withWeapon(slash.act.poses, { weapon: "greatsword", two: true }), color: "gold", windup: 0.5, reach: 58, arc: 1.9, dmg: 16, lunge: 110, cd: [0.1, 0.2], fx: true, next: 1 },
      { mod: double, track: withWeapon(double.act.poses, { weapon: "greatsword", two: true }), color: "gold", windup: 0.32, reach: 58, arc: 1.9, dmg: 14, lunge: 90, cd: [0.9, 1.4], fx: true, chain: true },
      { mod: cleave, track: withWeapon(cleave.act.poses, { weapon: "greatsword", two: true }), color: "hex", windup: 0.75, reach: 64, arc: 1.3, dmg: 28, lunge: 60, cd: [1.2, 1.8], fx: true, slam: 84, next: 3 },
      { mod: spin, track: withWeapon(spin.act.poses, { weapon: "greatsword", two: true }), color: "hex", windup: 0.45, reach: 60, arc: 7, dmg: 20, cd: [1, 1.6], fx: true, close: 46, chain: true },
      { mod: spin, track: withWeapon(spin.act.poses, { weapon: "greatsword", two: true }), color: "hex", windup: 0.65, reach: 60, arc: 7, dmg: 20, cd: [1, 1.6], fx: true, close: 46 },
      // four gold strokes in a row: the duel
      { mod: slash, track: withWeapon(slash.act.poses, { weapon: "greatsword", two: true }), color: "gold", windup: 0.45, reach: 58, arc: 1.9, dmg: 13, lunge: 90, cd: [1, 1.5], fx: true, next: 6 },
      { mod: double, track: withWeapon(double.act.poses, { weapon: "greatsword", two: true }), color: "gold", windup: 0.32, reach: 58, arc: 1.9, dmg: 12, lunge: 80, cd: [1, 1.5], fx: true, next: 7, chain: true },
      { mod: slash, track: withWeapon(slash.act.poses, { weapon: "greatsword", two: true }), color: "gold", windup: 0.3, reach: 58, arc: 1.9, dmg: 13, lunge: 80, cd: [1, 1.5], fx: true, next: 8, chain: true },
      { mod: cleave, track: withWeapon(cleave.act.poses, { weapon: "greatsword", two: true }), color: "gold", windup: 0.4, reach: 62, arc: 1.3, dmg: 22, lunge: 60, cd: [1.2, 1.8], fx: true, slam: 70, chain: true },
      // pillars of fire under your feet
      { kind: "pillar", color: "hex", windup: 0.8, dmg: 22, count: 3, gap: 0.35, radius: 24, cd: [2, 3] },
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

const FLARE = 0.3; // how long before the blow the cross of light flashes (seconds)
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
  /**
   * Whom this foe is after. Alone: Wren. In a party (on the host): the nearest player standing, re-chosen now and
   * then so it doesn't flicker between two. On a guest (a puppet): whoever the host says.
   */
  foe(w) {
    if (this.puppet) {
      const id = this.net?.tgt, coop = w.game.coop;
      this._foe = !id || id === coop?.myId ? w.player : coop?.ghosts.get(id) ?? w.player;
      return this._foe;
    }
    if (!w.remotes?.length) return (this._foe = w.player);
    this.foeT = (this.foeT ?? 0) - (w.edt ?? 0.016);
    const ok = (p) => p && p.alive !== false && p.state !== "dead";
    if (!ok(this._foe) || this.foeT <= 0) {
      this.foeT = 0.8;
      let best = this._foe && ok(this._foe) ? this._foe : w.player, bd = Math.hypot(best.x - this.x, best.y - this.y) - 30; // keep the current one unless another is clearly nearer
      for (const p of [w.player, ...w.remotes]) if (ok(p)) { const d = Math.hypot(p.x - this.x, p.y - this.y); if (d < bd) { bd = d; best = p; } }
      this._foe = best;
    }
    return this._foe;
  }
  update(dt, w) {
    if (!this.alive) return;
    if (this.puppet) return this.puppetUpdate(dt, w);
    this.h = w.level.heightAt(this.x, this.y);
    if (dt === 0) return; // time stopped
    this.statusTick(dt, w);
    if (this.slowT > 0) { this.slowT -= dt; dt *= 0.4; }
    this.t += dt;
    this.flash = Math.max(0, this.flash - dt);
    this.shownBar = Math.max(0, this.shownBar - dt);
    // the stance comes back after a moment without being hit
    this.poiseT = (this.poiseT ?? 0) + dt;
    if (this.poiseT > 1.6) this.poise = this.T.poise;
    const p = this.foe(w), dx = p.x - this.x, dy = p.y - this.y, dist = Math.hypot(dx, dy), toP = Math.atan2(dy, dx);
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
    const T = this.T, p = this.foe(w);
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
      const options = T.attacks.filter((a) => !a.chain && (a.far ? dist < a.far && dist > 50 : a.close ? dist < a.close + 10 : dist < (a.kind === "burst" || a.kind === "lob" || a.kind === "pillar" ? T.range + (a.kind === "pillar" ? 160 : 0) : a.reach + 14)));
      if (options.length) {
        const a = options[Math.floor(Math.random() * options.length)];
        this.startAttack(a, w);
      }
    }
  }
  startAttack(a, w, chained = false) {
    if (!this.T.boss && !chained && !this.puppet) { w.tokens--; this.token = true; }
    this.aseq = (this.aseq ?? 0) + 1; this.ai = this.T.attacks.indexOf(a); // for the party: guests replay it
    this.atk = { a, tau: -a.windup, hit: false, shots: 0, glint: false, lastX: 0, att: { dmg: Math.round(a.dmg * this.dmgScale), color: a.color } };
    this.state = "windup";
    this.t = 0;
    // (the warning sound now comes with the flare, just before the blow)
  }
  releaseToken(w) { if (this.token) { w.tokens++; this.token = false; } }

  updateAttack(dt, w, dist, toP) {
    const A = this.atk, a = A.a;
    A.tau += dt;
    const tau = A.tau;
    // the flare: a cross of light, gold or magenta, FLARE seconds before the blow (ZZZ-style). That's the cue to act on
    if (!A.flared && tau >= -Math.min(FLARE, a.windup * 0.8)) {
      A.flared = true; A.flareAt = w.time;
      sfx(a.color === "gold" ? "teleGold" : "teleHex");
    }
    if (tau < -0.22) this.face = turnToward(this.face, toP, dt * 6); // lock in just before the strike
    if (!A.glint && tau > -0.24) { A.glint = true; }
    if (a.kind === "burst") return this.updateBurst(dt, w, A, toP);
    if (a.kind === "lob") return this.updateLob(dt, w, A);
    if (a.kind === "pillar") return this.updatePillar(dt, w, A);
    const track = a.track, t0 = track[0][0];
    // stretch the act's wind-up over the telegraph, then play the blow at full speed
    const s = tau < 0 ? t0 + ((tau + a.windup) / a.windup) * (0 - t0) : tau;
    const q = poseAt(track, s);
    this.curPose = q;
    const x = q.x ?? 0;
    if (tau >= 0) {
      this.state = "strike";
      const fwd = (x - A.lastX) * 0.8 + (a.lunge && tau < 0.1 ? a.lunge * dt : 0);
      if (fwd && dist > this.r + (this._foe?.r ?? 6) + 2) this.moveBy(Math.cos(this.face) * fwd, Math.sin(this.face) * fwd, w);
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
    if (this.puppet) { this.atk = null; this.state = "chase"; this.t = 0; return; } // the host decides what comes next
    if (a.next !== undefined && this.state !== "hurt" && this.foe(w).state !== "dead") {
      // the string goes on: same token, next blow, its own telegraph
      this.startAttack(this.T.attacks[a.next], w, true);
      this.atk.tau = -this.T.attacks[a.next].windup;
      return;
    }
    this.releaseToken(w);
    this.state = "chase";
    this.t = 0;
    this.cd = a.cd[0] + Math.random() * (a.cd[1] - a.cd[0]);
  }
  updateBurst(dt, w, A, toP) {
    const a = A.a, caster = this.T.idle.weapon === "staff";
    if (caster) {
      // the Seer raises the staff while the spell gathers, then thrusts it forward
      this.curPose = A.tau < 0 ? { ...this.T.idle, crouch: 4, fx: 10, fy: -30, sa: -1.5, lean: -3 } : { ...this.T.idle, fx: 18, fy: -24, sa: -0.2, lean: 3 };
      if (!A.charge) {
        A.charge = w.spawnFx(runeCircle, { x: this.x, y: this.y, palette: a.color === "gold" ? FXPAL.seal : FXPAL.hex }, this.y - 6, { follow: () => [this.x, this.y], dy: -6 });
      }
    } else this.curPose = A.tau < 0 ? { ...this.T.idle, crouch: 4, fx: 15, fy: -25, lean: -2 } : { ...this.T.idle, fx: 17, fy: -25 };
    if (A.tau >= 0) {
      this.state = "strike";
      if (A.charge) { A.charge.fx.stop?.(); A.charge = null; }
      const k = Math.floor(A.tau / a.gap);
      while (A.shots <= k && A.shots < a.shots) {
        A.shots++;
        let mx = this.x + Math.cos(this.face) * 16, my = this.y + Math.sin(this.face) * 6;
        // hugging a wall: fire from the body, not from a muzzle that's already inside (or past) the stone
        if (!w.level.sight(this.x, this.y, mx, my)) { mx = this.x; my = this.y; }
        const n = a.fan ?? 1;
        for (let i = 0; i < n; i++) {
          const off = n > 1 ? (i - (n - 1) / 2) * (a.spread / (n - 1)) : (Math.random() - 0.5) * 0.12;
          const bolt = new Bolt(mx, my, this.face + off, a.speed, Math.round(a.dmg * this.dmgScale), a.color, this, { spell: a.spell, homing: a.homing, life: a.life, size: a.size });
          bolt.z = this.h;
          w.projectiles.push(bolt);
        }
        if (!caster) w.spawnFx(a.muzzle === "shotgun" ? muzzleShotgun : muzzle, { x: mx, y: my, flip: Math.cos(this.face) < 0, angle: Math.cos(this.face) < 0 ? this.face + Math.PI : this.face, palette: FXPAL.seal, height: 0 }, my + 4);
        sfx(caster ? "skill" : "shot");
        this.vx -= Math.cos(this.face) * (a.fan ? 60 : 20); this.vy -= Math.sin(this.face) * (a.fan ? 60 : 20);
      }
      if (A.tau > a.gap * a.shots + 0.35) this.endAttack(w, a);
    }
  }
  /** A grenade: thrown at where you stand when it leaves the hand. */
  updateLob(dt, w, A) {
    const a = A.a, p = this.foe(w);
    this.curPose = A.tau < 0 ? { ...this.T.idle, crouch: 3, fx: -4, fy: -32, lean: -4 } : { ...this.T.idle, fx: 20, fy: -26, lean: 4 };
    if (A.tau >= 0 && !A.thrown) {
      A.thrown = true;
      this.state = "strike";
      w.projectiles.push(new Lob(this.x, this.y - 2, p.x, p.y, a.flight, Math.round(a.dmg * this.dmgScale), a.blast, this));
      sfx("swing", 1);
    }
    if (A.tau > 0.45) this.endAttack(w, a);
  }
  /** The Warden's fire: pillars erupt one after another where you stand. */
  updatePillar(dt, w, A) {
    const a = A.a, p = this.foe(w);
    this.curPose = A.tau < 0 ? { ...this.T.idle, crouch: 6, fy: -30, sa: -1.6, lean: -2 } : { ...this.T.idle, crouch: 8, fy: -8, sa: 1.4, lean: 6 };
    if (A.tau >= 0) {
      this.state = "strike";
      A.n ??= 0;
      while (A.n < a.count && A.tau >= A.n * a.gap) {
        A.n++;
        // each pillar aims at where you are now, a little ahead of where you're going
        const tx = p.x + p.vx * 0.25, ty = p.y + p.vy * 0.25, dmg = Math.round(a.dmg * this.dmgScale), att = { dmg, color: "hex" };
        w.spawnFx(flamePillar, { x: tx, y: ty, size: 0.55, light: 0.45 }, ty + 2);
        w.later(0.5, () => {
          w.shake(4); sfx("hit", true);
          const q = w.player, spots = [[q.x, q.y]];
          if (q.state === "dash" && q.dashAge <= 0.24 && q.dashFrom) spots.push(q.dashFrom);
          if (spots.some(([x, y]) => Math.hypot(x - tx, (y - ty) * 1.3) < a.radius)) q.receive(w, { ...att }, { x: tx, y: ty - 1 });
        });
      }
      if (A.tau > a.count * a.gap + 0.5) this.endAttack(w, a);
    }
  }

  /**
   * The flare: a four-pointed cross of light at the weapon, opening and closing in about a quarter of a second,
   * just before the blow. White core, gold or magenta arms, short diagonals: the "now!" of the fight.
   */
  drawFlare(rd, w) {
    const A = this.atk;
    if (!A?.flareAt || this.state === "hurt" || this.state === "stagger") return;
    const t = (w.time - A.flareAt) / 0.26;
    if (t < 0 || t > 1) return;
    const col = A.a.color === "gold" ? GOLD : HEXC, s = Math.sin(t * Math.PI), big = this.T.boss ? 1.4 : 1;
    const cx = this.x + Math.cos(this.face) * 9, cy = this.y - (this.T.boss ? 34 : 28) - this.h;
    const L = Math.round((14 + 28 * s) * big), D = Math.round(L * 0.4);
    const arm = (dx, dy, len, thick) => {
      for (let i = 1; i <= len; i++) {
        const k = 1 - i / (len + 1), x = cx + dx * i, y = cy + dy * i;
        rd.put(x, y, k > 0.55 ? C.osso : col, Math.min(1, k * 1.6));
        rd.light(x, y, col, 0.9 * k);
        if (thick && i < len * 0.5) { rd.put(x + dy, y + dx, col, k); rd.put(x - dy, y - dx, col, k); }
      }
    };
    arm(1, 0, L, true); arm(-1, 0, L, true); arm(0, 1, Math.round(L * 0.75), true); arm(0, -1, Math.round(L * 0.75), true);
    for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) arm(dx, dy, D, false);
    const p = rd.p; p.reset(); p.place(0, 0);
    p.glow(cx, cy, 6 + 10 * s * big, col, 0.9);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) rd.put(cx + i, cy + j, C.osso);
  }

  // ------------------------------------------------------------ taking hits
  /**
   * A puppet (a foe on a guest's screen): it follows the host's positions and states, and replays the host's attacks
   * here, so the flare, the dodge and the hit are judged where the dodging player is.
   */
  puppetUpdate(dt, w) {
    const n = this.net;
    this.h = w.level.heightAt(this.x, this.y);
    if (!n || dt === 0) return;
    this.t += dt;
    this.flash = Math.max(0, this.flash - dt);
    this.shownBar = Math.max(0, this.shownBar - dt);
    const busy = this.state === "windup" || this.state === "strike";
    const k = Math.min(1, dt * (busy ? 4 : 10)), ox = this.x, oy = this.y;
    this.x += (n.x - this.x) * k; this.y += (n.y - this.y) * k;
    if (Math.hypot(n.x - this.x, n.y - this.y) > 90) { this.x = n.x; this.y = n.y; }
    this.spawning = n.st === "spawn";
    if (n.aseq !== this.aseqSeen) {
      this.aseqSeen = n.aseq;
      const a = this.T.attacks[n.ai];
      if (a && !this.spawning) { this.dropAttackFx?.(); this.startAttack(a, w, true); this.atk.tau = Math.max(this.atk.tau, n.tau); }
    }
    const f = this.foe(w), dist = Math.hypot(f.x - this.x, f.y - this.y), toP = Math.atan2(f.y - this.y, f.x - this.x);
    if (this.state === "windup" || this.state === "strike") return this.updateAttack(dt, w, dist, toP);
    const st = n.st === "windup" || n.st === "strike" ? "chase" : n.st;
    if (st === "stagger" && this.state !== "stagger") this.stun ??= w.spawnFx(stunned, { x: this.x, y: this.y - 40, palette: RAMPS.seal.slice(0, 7), birds: ["#1a1422", "#ff3d7f", "#ffd0df", "#ffffff"], seed: this.id }, this.y + 1, { follow: () => [this.x, this.y - 40], dy: 41 });
    if (st !== "stagger" && this.stun) { this.stun.fx.stop(); this.stun = null; }
    this.state = st;
    let d = n.face - this.face; d = Math.atan2(Math.sin(d), Math.cos(d));
    this.face += d * Math.min(1, dt * 10);
    const moving = Math.hypot(this.x - ox, this.y - oy) > dt * 8;
    this.walkT = (this.walkT ?? 0) + (moving ? dt : 0);
    this.curPose = st === "stagger" || st === "hurt" ? P.STAGGER(this.T.idle) : st === "recoil" ? { ...P.STAGGER(this.T.idle), lean: -10, crouch: 5 } : moving ? poseAt(P.walkTrack(this.T.idle, 6, 0.5), this.walkT % 0.5) : this.T.idle;
  }
  takeHit(w, h) {
    if (!this.alive || this.spawning) return;
    if (this.puppet) {
      // a guest's blow: shown here at once, applied by the host (which owns the foe's health)
      const dmg = Math.round(h.dmg * (this.state === "stagger" ? 1.6 : 1));
      this.hp = Math.max(1, this.hp - dmg); this.predUntil = w.time + 0.5;
      this.flash = 0.08; this.shownBar = 2.5;
      w.number(this.x, this.y - 44, dmg, h.crit || this.state === "stagger" ? "crit" : "n", this.h);
      w.game.coop?.sendHit(this, h);
      return;
    }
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
    // the stance (poise, hidden): every blow chips it, heavy ones twice as much. While it holds, the hit lands
    // but doesn't stop what the Hexborn is doing; when it breaks, the blow interrupts and the stance comes back whole
    this.poiseT = 0;
    this.poise = (this.poise ?? this.T.poise) - dmg * (h.heavy ? 1.8 : 1);
    const holds = !staggered && this.poise > 0;
    const kn = (holds ? 0.12 : 1) * h.knock * (this.T.boss ? 0.3 : 1);
    this.vx += Math.cos(h.dir) * kn; this.vy += Math.sin(h.dir) * kn;
    if (holds) { w.spawnFx(hitSpark, { x: this.x, y: this.y, palette: FXPAL.hex, height: 26 }, this.y + 2); return; }
    if (!staggered) {
      this.poise = this.T.poise;
      if (this.state === "windup" || this.state === "strike") { this.releaseToken(w); this.dropAttackFx(); }
      this.state = "hurt"; this.t = 0;
    }
  }
  /** An attack cut short: whatever it had summoned (a rune circle) goes. */
  dropAttackFx() { if (this.atk?.charge) { this.atk.charge.fx.stop?.(); this.atk.charge = null; } }
  parried(w, att, by) {
    this.dropAttackFx();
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
    this.dropAttackFx();
    this.state = "stagger"; this.t = 0;
    this.daze = this.T.dazeMax;
    sfx("stagger");
    w.callout(this.T.boss ? "Custode stordito" : "Stordito", "sigillo");
    w.impact(this.x, this.y - 20, 0.1, C.sigillo);
    w.hitstop(0.12);
    this.stun = w.spawnFx(stunned, { x: this.x, y: this.y - 40, palette: RAMPS.seal.slice(0, 7), birds: ["#1a1422", "#ff3d7f", "#ffd0df", "#ffffff"], seed: this.id }, this.y + 1, { follow: () => [this.x, this.y - 40], dy: 41 });
  }
  // ------------------------------------------------------------ status effects (from Wren's materials)
  /** Set on fire: `dps` damage a second for `dur` seconds, flames on the body (pixelfx status/burning). */
  ignite(w, dps, dur) {
    this.burnT = Math.max(this.burnT ?? 0, dur); this.burnDps = Math.max(this.burnDps ?? 0, dps);
    this.burnFx ??= w.spawnFx(burningFx, { x: this.x, y: this.y }, this.y + 3, { follow: () => [this.x, this.y], dy: 3 });
  }
  /** Chilled: slowed, with frost swirling around (pixelfx status/slowed). */
  chill(w, dur) {
    this.slowT = Math.max(this.slowT, dur);
    this.chillT = Math.max(this.chillT ?? 0, dur);
    this.chillFx ??= w.spawnFx(slowedFx, { x: this.x, y: this.y }, this.y + 3, { follow: () => [this.x, this.y], dy: 3 });
  }
  statusTick(dt, w) {
    if (this.burnT > 0) {
      this.burnT -= dt;
      this.burnAcc = (this.burnAcc ?? 0) + this.burnDps * dt;
      if (this.burnAcc >= 1 && this.alive) {
        const n = Math.floor(this.burnAcc); this.burnAcc -= n;
        this.hp -= n; w.number(this.x, this.y - 30, n, "n", this.h);
        if (this.hp <= 0) this.die(w, { dir: 0 });
      }
      if (this.burnT <= 0) { this.burnFx?.fx.stop?.(); this.burnFx = null; this.burnDps = 0; }
    }
    if (this.chillT > 0) { this.chillT -= dt; if (this.chillT <= 0) { this.chillFx?.fx.stop?.(); this.chillFx = null; } }
  }
  die(w, h) {
    this.burnFx?.fx.stop?.(); this.chillFx?.fx.stop?.(); this.rageFx?.fx.stop?.(); this.burnFx = this.chillFx = this.rageFx = null;
    this.dropAttackFx();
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
      outlineK = this.atk.tau > -0.3 ? 1.6 : 0.9;
    }
    if (this.state === "stagger") outline = R.seal[3];
    if (!outline && this.elite) { outline = R.seal[4]; outlineK = 0.55; } // elites wear a gold rim
    const alpha = this.state === "spawn" ? Math.min(1, this.t / (AGGRO.spawn * 0.85)) : 1;
    const tint = w.timeStop > 0 ? [R.stone[7], 0.65] : this.slowT > 0 ? [R.aether[5], 0.3] : null;

    drawBody(rd, q, this.x, this.y, this.T.skin, { flash, outline, outlineK, alpha, tint });
    if (this.state === "windup" || (this.state === "strike" && this.atk.tau < 0.06)) {
      // the warning is a glow, not a zone: gold you may parry, magenta you must dodge. It swells as the blow nears
      const a = this.atk.a, col = a.color === "gold" ? GOLD : HEXC, u = Math.min(1, Math.max(0, (this.atk.tau + a.windup) / a.windup));
      const p = rd.p; p.reset(); p.place(0, 0);
      p.glow(this.x, this.y - 20, 12 + u * 8, col, 0.2 + u * 0.35);
    }
    this.drawFlare(rd, w);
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
/**
 * Move a projectile by (dx, dy) in 2 px steps, stopping at the last free point before a wall, a pillar, a closed
 * door or ground higher than it flies. Returns true if it hit something.
 */
export function sweepMove(o, dx, dy, level, z = 0) {
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 2)), sx = dx / n, sy = dy / n;
  const blocked = (x, y) => level.solidAt(x, y) || level.heightAt(x, y) > z + 6;
  for (let i = 0; i < n; i++) {
    const nx = o.x + sx, ny = o.y + sy;
    if (blocked(nx, ny) || (blocked(nx, o.y) && blocked(o.x, ny))) return true;
    o.x = nx; o.y = ny;
  }
  return false;
}
/** A shot dying on a wall: a spark where it struck, at the height it flies, so you see it stop. */
export function wallSpark(w, o, palette) {
  w.spawnFx(hitSpark, { x: o.x, y: o.y, palette, height: 22, flip: Math.cos(o.a) < 0 }, o.y + 1, { z: o.z ?? 0 });
}

/** A grenade in a high arc; it bursts where it lands. Magenta: it can only be dodged. */
export class Lob {
  constructor(x, y, tx, ty, flight, dmg, blast, owner) { Object.assign(this, { x0: x, y0: y, x, y, tx, ty, flight, dmg, blast, owner, t: 0, dead: false, z: 0 }); }
  update(dt, w) {
    if (!dt) return;
    this.t += dt;
    const u = Math.min(1, this.t / this.flight);
    this.x = this.x0 + (this.tx - this.x0) * u; this.y = this.y0 + (this.ty - this.y0) * u;
    this.lift = Math.sin(u * Math.PI) * 46 + 14 * (1 - u);
    if (u < 1) return;
    this.dead = true;
    w.spawnFx(smallExplosion, { x: this.x, y: this.y, size: 0.45 }, this.y + 2);
    w.shake(5); sfx("hit", true);
    const p = w.player, spots = [[p.x, p.y]];
    if (p.state === "dash" && p.dashAge <= 0.24 && p.dashFrom) spots.push(p.dashFrom);
    if (spots.some(([x, y]) => Math.hypot(x - this.x, (y - this.y) * 1.3) < this.blast)) p.receive(w, { dmg: this.dmg, color: "hex" }, { x: this.x, y: this.y - 1 });
  }
  draw(rd) {
    const y = this.y - this.lift, blink = Math.floor(this.t * 16) % 2;
    rd.shadow(this.x, this.y, 3, 1, 0.4);
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (i * i + j * j <= 5) rd.put(this.x + i, y + j, i + j < -1 ? R.stone[7] : R.stone[4]);
    rd.put(this.x + 1, y - 3, blink ? C.osso : HEXC); rd.light(this.x + 1, y - 3, HEXC, 0.6);
  }
}

// spells as projectiles: the in-flight pixelfx loops, and how high above the floor their middle sits
const SPELLS = {
  ice: { mod: iceLance, o: { length: 24 }, lift: 0, hitFx: snowBurst, hitO: { count: 5 } },
  fire: { mod: fireball, o: {}, lift: 0, hitFx: smallExplosion, hitO: { size: 0.35 } },
  void: { mod: voidOrb, o: {}, lift: 62, hitFx: null },
};
export class Bolt {
  constructor(x, y, a, speed, dmg, color, owner, o = {}) {
    Object.assign(this, { x, y, a, speed, dmg, color, owner, t: 0, dead: false, mine: false, trail: [], homing: o.homing ?? 0, life: o.life ?? 2.5, size: o.size ?? 1 });
    if (o.spell) { this.spell = SPELLS[o.spell]; this.vfx = createFx(this.spell.mod, { ...this.spell.o, seed: (Math.random() * 99) | 0 }); }
  }
  update(dt, w) {
    this.t += dt;
    this.vfx?.update(dt);
    // a homing orb leans toward Wren (not once it's been parried back)
    if (this.homing && !this.mine && w.player.alive) {
      const want = Math.atan2(w.player.y - this.y, w.player.x - this.x);
      this.a = turnToward(this.a, want, this.homing * dt);
    }
    this.trail.push([this.x, this.y]);
    if (this.trail.length > 6) this.trail.shift();
    // swept in 2 px steps, corners included: a shot never slips between two wall tiles that touch diagonally
    const hit = sweepMove(this, Math.cos(this.a) * this.speed * dt, Math.sin(this.a) * this.speed * dt, w.level, this.z ?? 0);
    if (hit) { this.dead = true; this.burst(w); wallSpark(w, this, this.mine ? FXPAL.aether : this.color === "gold" ? FXPAL.seal : FXPAL.hex); return; }
    if (this.t > this.life) { this.dead = true; this.burst(w); return; }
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
    if (Math.hypot(p.x - this.x, p.y - this.y) < p.r + 5 + this.size * 2) {
      const res = p.receive(w, { dmg: this.dmg, color: this.color, bolt: this }, this);
      if (res !== "dodge" && res !== "miss" && res !== "parry") { this.dead = true; this.burst(w); }
    }
  }
  /** Where a spell ends: its own little explosion. */
  burst(w) {
    const S = this.spell;
    if (S?.hitFx) w.spawnFx(S.hitFx, { x: this.x, y: this.y, flip: Math.cos(this.a) < 0, ...(S.hitO ?? {}) }, this.y + 1, { z: this.z ?? 0 });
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
    if (this.vfx) {
      // the spell itself, turned along its flight
      const left = Math.cos(this.a) < 0, o = this.vfx.options;
      o.x = this.x; o.y = this.y - 22 + this.spell.lift; o.flip = left; o.angle = left ? this.a + Math.PI : this.a;
      this.vfx.draw(rd.frame);
      rd.shadow(this.x, this.y, 2 + this.size, 1, 0.3);
      if (this.mine) { const p = rd.p; p.reset(); p.place(0, 0); p.glow(this.x, this.y - 22, 8, R.aether[5], 0.7); }
      return;
    }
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
