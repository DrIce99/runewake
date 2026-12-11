// Wren: the player. Every state blends into the next over a few held drawings, so a combo reads as one
// continuous movement: wind-up, snap, follow-through, and a recovery you can always cancel with a dash.
import { poseAt, lerpPose, skeleton } from "../../vendor/pixelfx/core/index.js";
import * as slash from "../../vendor/pixelfx/fx/melee/sword-slash.js";
import * as double from "../../vendor/pixelfx/fx/melee/double-slash.js";
import * as spin from "../../vendor/pixelfx/fx/melee/spin-slash.js";
import * as cleave from "../../vendor/pixelfx/fx/melee/heavy-cleave.js";
import * as thrust from "../../vendor/pixelfx/fx/melee/thrust.js";
import * as parryFx from "../../vendor/pixelfx/fx/impacts/parry.js";
import * as hitSpark from "../../vendor/pixelfx/fx/impacts/hit-spark.js";
import * as critHit from "../../vendor/pixelfx/fx/impacts/crit-hit.js";
import * as groundSlam from "../../vendor/pixelfx/fx/impacts/ground-slam.js";
import * as strike from "../../vendor/pixelfx/fx/lightning/lightning-strike.js";
import * as P from "./poses.js";
import { drawBody, drawGhost, SKINS } from "./body.js";
import { FXPAL } from "./world.js";
import { C, R, RAMPS } from "../palette.js";
import { sfx } from "../engine/audio.js";
import { W, H } from "../engine/renderer.js";

const SKIN = SKINS.wren;
const PARRY_WINDOW = 0.2, PERFECT_DODGE = 0.24, IFRAMES = 0.3;
const hitTimes = (mod) => mod.act.hits.map((h) => h.t);
const fxOpts = { palette: FXPAL.aether, sparks: FXPAL.aetherSparks, stone: RAMPS.stone[5] };

// the combo: four strokes taken from pixelfx's own acts, trimmed and sped up for play
const COMBO = [
  { mod: slash, start: -0.2, end: 0.5, cancel: 0.1, speed: 1.3, step: 0, hits: [{ dmg: 10, daze: 9, range: 50, arc: 1.3, knock: 90, stop: 0.06, shake: 2 }] },
  { mod: double, start: -0.16, end: 0.52, cancel: 0.2, speed: 1.25, step: 1, hits: [{ dmg: 7, daze: 6, range: 50, arc: 1.3, knock: 40, stop: 0.04, shake: 1.5 }, { dmg: 9, daze: 8, range: 52, arc: 1.3, knock: 90, stop: 0.06, shake: 2 }] },
  { mod: spin, start: -0.2, end: 0.6, cancel: 0.24, speed: 1.2, step: 2, hits: [{ dmg: 13, daze: 12, range: 54, arc: 7, knock: 120, stop: 0.07, shake: 3 }] },
  { mod: cleave, start: -0.14, end: 1.05, cancel: 9, speed: 1.3, step: 3, heavy: true, hits: [{ dmg: 26, daze: 30, range: 60, arc: 1.1, knock: 220, stop: 0.13, shake: 6, impact: true }] },
];
const DASH_ATTACK = { mod: thrust, start: -0.06, end: 0.5, cancel: 0.15, speed: 1.35, step: 1, hits: [{ dmg: 14, daze: 14, range: 66, arc: 0.7, knock: 160, stop: 0.07, shake: 3 }], lunge: 220 };
const COUNTER = { mod: spin, start: -0.08, end: 0.6, cancel: 0.25, speed: 1.4, step: 3, counter: true, hits: [{ dmg: 30, daze: 40, range: 62, arc: 7, knock: 200, stop: 0.14, shake: 6, impact: true, crit: true }] };
const SKILL = { mod: thrust, start: -0.18, end: 0.55, cancel: 0.3, speed: 1.2, step: 1, hits: [], skill: true };

const trackOf = (spec) => spec.mod.act.poses;

export class Player {
  constructor(x, y) {
    this.x = x; this.y = y; this.r = 6;
    this.vx = 0; this.vy = 0;
    this.face = Math.PI / 2;
    this.hp = 100; this.maxHp = 100;
    this.aether = 30; this.flux = 0;
    this.state = "move";
    this.anim = { track: P.IDLE_TRACK, t: 0, loop: 1.2 };
    this.blendFrom = null; this.blendT = 0; this.blendDur = 0.08;
    this.lastPose = P.IDLE;
    this.iframes = 0; this.hurtIframes = 0;
    this.dashCharges = 2; this.dashRecharge = 0; this.dashAge = 9; this.dashDir = [1, 0];
    this.comboIdx = 0; this.comboGap = 0;
    this.buffer = { attack: 0, dash: 0 };
    this.counterT = 0; this.afterDash = 0;
    this.guardT = 0; this.guardCd = 0;
    this.ghosts = []; this.ghostAcc = 0;
    this.scarf = null;
    this.alive = true;
    this.phasing = false;
    this.drawn = null;
    this.stepT = 0;
  }

  // ------------------------------------------------------------ animation
  play(track, loop = 0, t = null) {
    this.blendFrom = this.lastPose;
    this.blendT = this.blendDur;
    this.anim = { track, t: t ?? track[0][0], loop };
  }
  currentPose() {
    const a = this.anim;
    let t = a.t;
    if (a.loop) t = ((t % a.loop) + a.loop) % a.loop;
    let q = poseAt(a.track, t);
    if (this.blendT > 0 && this.blendFrom) {
      // the blend itself steps at 12 fps, like the rest of the drawing
      const u = 1 - this.blendT / this.blendDur, us = Math.floor(u * 3) / 3;
      q = lerpPose(this.blendFrom, q, us);
    }
    return q;
  }

  // ------------------------------------------------------------ update
  update(dt, w, rdt) {
    const inp = w.game.input;
    if (inp.tap("attack")) this.buffer.attack = 0.3;
    if (inp.tap("dodge")) this.buffer.dash = 0.15;
    if (inp.tap("parry")) this.buffer.parry = 0.12;
    this.buffer.attack -= rdt; this.buffer.dash -= rdt; this.buffer.parry = (this.buffer.parry ?? 0) - rdt;
    if (dt === 0) return; // hitstop: hold the drawing

    this.anim.t += dt * (this.anim.speed ?? 1);
    this.blendT = Math.max(0, this.blendT - dt);
    this.iframes = Math.max(0, this.iframes - dt);
    this.hurtIframes = Math.max(0, this.hurtIframes - dt);
    this.dashAge += dt;
    this.counterT = Math.max(0, this.counterT - dt);
    this.afterDash = Math.max(0, this.afterDash - dt);
    this.guardCd = Math.max(0, this.guardCd - dt);
    this.comboGap += dt;
    if (this.dashCharges < 2) { this.dashRecharge += dt; if (this.dashRecharge > 0.55) { this.dashCharges++; this.dashRecharge = 0; } }

    const mode = w.game.settings.aim;
    const [ax, ay] = inp.axis();
    this.updateLock(w, inp, mode);
    // where the blows go: the reticle, or (semi-automatic) the locked foe, the stick, the facing
    let aim;
    if (mode === "mouse") aim = Math.atan2(w.cam.y + inp.my - (this.y - 18), w.cam.x + inp.mx - this.x);
    else if (this.lock) aim = Math.atan2(this.lock.y - this.y, this.lock.x - this.x);
    else if (ax || ay) aim = Math.atan2(ay, ax);
    else aim = this.face;
    const canAct = !w.game.locked;

    if (this.state === "dead") { this.updateGhosts(dt); return; }

    // dash cancels anything but death
    if (canAct && this.buffer.dash > 0 && this.dashCharges > 0 && this.state !== "dash" && (this.state !== "hurt" || this.anim.t > 0.12)) {
      this.buffer.dash = 0;
      // like ZZZ: with no direction held, the dodge is a step back
      return ax || ay ? this.startDash([ax, ay], w) : this.startDash([-Math.cos(this.face), -Math.sin(this.face)], w, true);
    }

    switch (this.state) {
      case "move": {
        const sp = 96;
        const tvx = ax * sp, tvy = ay * sp, k = 1 - Math.pow(0.0001, dt);
        this.vx += (tvx - this.vx) * k;
        this.vy += (tvy - this.vy) * k;
        this.moveBy(this.vx * dt, this.vy * dt, w);
        if (mode === "mouse") this.face = turnToward(this.face, aim, dt * 18);
        else if (ax || ay) this.face = turnToward(this.face, Math.atan2(ay, ax), dt * 16);
        else if (this.lock) this.face = turnToward(this.face, aim, dt * 10);
        const moving = Math.hypot(this.vx, this.vy) > 14;
        const want = moving ? P.RUN_TRACK : P.IDLE_TRACK;
        if (this.anim.track !== want) this.play(want, moving ? 0.44 : 1.2, 0);
        if (moving) { this.stepT += dt; if (this.stepT > 0.22) { this.stepT = 0; this.dust(w, 2); } }
        if (canAct) {
          if (this.buffer.attack > 0) { this.buffer.attack = 0; this.beginAttack(w, aim); }
          else if (this.buffer.parry > 0 && this.guardCd <= 0) { this.buffer.parry = 0; this.startGuard(w, aim); }
          else if (inp.tap("skill")) this.tryskill(w, aim);
          else if (inp.tap("ult")) this.tryUlt(w);
        }
        break;
      }
      case "dash": this.updateDash(dt, w, aim); break;
      case "attack": this.updateAttack(dt, w, aim, ax, ay); break;
      case "guard": {
        this.guardT += dt;
        this.vx *= 0.8; this.vy *= 0.8;
        if (this.guardT > 0.45) { this.state = "move"; this.guardCd = 0.12; }
        break;
      }
      case "hurt": {
        this.vx *= Math.pow(0.02, dt); this.vy *= Math.pow(0.02, dt);
        this.moveBy(this.vx * dt, this.vy * dt, w);
        if (this.anim.t > 0.34) this.state = "move";
        break;
      }
    }
    this.updateGhosts(dt);
  }

  moveBy(dx, dy, w) {
    const m = w.level.move(this.x, this.y, dx, dy, 5, 3);
    this.x = m.x; this.y = m.y;
    return m;
  }

  // ------------------------------------------------------------ dash
  startDash(dir, w, back = false) {
    const l = Math.hypot(dir[0], dir[1]) || 1;
    this.dashDir = [dir[0] / l, dir[1] / l];
    this.state = "dash";
    this.dashCharges--;
    this.dashAge = 0;
    this.dashFrom = [this.x, this.y];
    this.iframes = IFRAMES;
    this.phasing = true;
    if (back) this.play([[0, P.BACKSTEP, "snap"], [0.18, P.BACKSTEP], [0.26, P.DASH_END]], 0, 0);
    else {
      this.face = Math.atan2(this.dashDir[1], this.dashDir[0]);
      this.play([[0, P.DASH, "snap"], [0.18, P.DASH], [0.26, P.DASH_END]], 0, 0);
    }
    this.blendT = 0;
    sfx("dash");
    this.dust(w, 6, -1);
  }
  updateDash(dt, w, aim) {
    const t = this.dashAge, sp = t < 0.16 ? 330 : t < 0.24 ? 140 : 0;
    this.moveBy(this.dashDir[0] * sp * dt, this.dashDir[1] * sp * dt, w);
    this.ghostAcc += dt;
    if (this.ghostAcc > 1 / 40 && t < 0.2) { this.ghostAcc = 0; this.ghosts.push({ q: this.finalPose(), x: this.x, y: this.y, age: 0, c: R.aether[5] }); }
    if (this.buffer.attack > 0 && t > 0.08) {
      this.buffer.attack = 0;
      this.phasing = false;
      return this.counterT > 0 ? this.beginAttack(w, aim, COUNTER) : this.beginAttack(w, aim, DASH_ATTACK);
    }
    if (t > 0.26) {
      this.state = "move";
      this.phasing = false;
      this.afterDash = 0.22;
      this.vx = this.dashDir[0] * 60; this.vy = this.dashDir[1] * 60;
    }
  }

  // ------------------------------------------------------------ attacks
  beginAttack(w, aim, forced = null) {
    let spec = forced;
    if (!spec) {
      if (this.counterT > 0) spec = COUNTER;
      else if (this.afterDash > 0) spec = DASH_ATTACK;
      else {
        if (this.comboGap > 0.55) this.comboIdx = 0;
        spec = COMBO[this.comboIdx % COMBO.length];
        this.comboIdx++;
      }
    }
    if (spec === COUNTER) this.counterT = 0;
    // aim assist: snap toward the nearest foe in a generous cone
    let face = aim;
    const semi = w.game.settings.aim === "move";
    const coneOK = (e, cone) => Math.abs(angDiff(Math.atan2(e.y - this.y, e.x - this.x), aim)) < cone;
    let e = this.lock?.alive ? this.lock : w.nearestEnemy(this.x, this.y, semi ? 110 : 90, (e) => !e.spawning && coneOK(e, semi ? 1.6 : 1.2));
    if (!e && semi) e = w.nearestEnemy(this.x, this.y, 60, (e) => !e.spawning);
    if (e) face = Math.atan2(e.y - this.y, e.x - this.x);
    this.face = face;
    this.state = "attack";
    this.atk = { spec, t: spec.start, hit: 0, fx: false, lastX: poseAt(trackOf(spec), spec.start).x ?? 0, queued: false, times: hitTimes(spec.mod) };
    this.play(trackOf(spec), 0, spec.start);
    this.anim.speed = spec.speed;
    this.blendDur = 0.06;
    this.vx = 0; this.vy = 0;
    if (spec.counter) {
      w.slowmo(0.35, 0.35);
      w.callout("Contrattacco", "etere");
    }
  }
  updateAttack(dt, w, aim, ax, ay) {
    const a = this.atk, spec = a.spec;
    a.t = this.anim.t;
    // root motion: the act's own stepping, carried along the facing
    const q = poseAt(trackOf(spec), a.t), x = q.x ?? 0, dx = x - a.lastX;
    a.lastX = x;
    let fwd = dx * 0.9;
    if (spec.lunge && a.t > -0.04 && a.t < 0.12) fwd += spec.lunge * dt;
    if (fwd) this.moveBy(Math.cos(this.face) * fwd, Math.sin(this.face) * fwd, w);
    if (!a.fx && a.t >= 0) {
      a.fx = true;
      if (!spec.skill) w.aimedFx(spec.mod, this.x, this.y, this.face, fxOpts);
      sfx("swing", spec.step);
      w.kick(Math.cos(this.face) * 2, Math.sin(this.face) * 2);
      if (spec.skill) this.fireLance(w);
    }
    while (a.hit < spec.hits.length && a.t >= (a.times[a.hit] ?? a.times.at(-1))) {
      this.doHit(w, spec, spec.hits[a.hit]);
      a.hit++;
    }
    if (this.buffer.attack > 0) a.queued = true;
    const lastHit = a.times[Math.min(spec.hits.length, a.times.length) - 1] ?? 0;
    const chainable = !spec.counter && !spec.skill && spec !== COMBO[3];
    if (a.queued && a.t >= Math.max(spec.cancel, lastHit + 0.04) && chainable) {
      this.buffer.attack = 0;
      return this.beginAttack(w, aim);
    }
    // moving cancels the recovery once the blow has landed
    if ((ax || ay) && a.t > lastHit + (spec.heavy ? 0.35 : 0.16)) { this.state = "move"; this.blendDur = 0.1; this.comboGap = 0; return; }
    if (this.buffer.parry > 0 && a.t > lastHit + 0.08) { this.buffer.parry = 0; this.state = "move"; this.startGuard(w, aim); return; }
    if (a.t >= spec.end) { this.state = "move"; this.blendDur = 0.12; this.comboGap = 0; if (spec === COMBO[3]) this.comboIdx = 0; }
  }
  doHit(w, spec, h) {
    const cx = this.x + Math.cos(this.face) * 8, cy = this.y + Math.sin(this.face) * 8;
    let landed = 0;
    for (const e of w.enemies) {
      if (!e.alive || e.spawning) continue;
      const dx = e.x - cx, dy = e.y - cy, d = Math.hypot(dx, dy);
      if (d > h.range + e.r) continue;
      if (h.arc < 6.2 && Math.abs(angDiff(Math.atan2(dy, dx), this.face)) > h.arc / 2 + 0.25 && d > 14) continue;
      let dmg = h.dmg * (0.9 + Math.random() * 0.2);
      const crit = h.crit || Math.random() < 0.12;
      if (crit) dmg *= 1.5;
      e.takeHit(w, { dmg: Math.round(dmg), daze: h.daze, knock: h.knock, dir: Math.atan2(e.y - this.y, e.x - this.x), heavy: spec.heavy || h.impact, crit, from: this });
      landed++;
      const sx = e.x, sy = e.y;
      w.spawnFx(crit ? critHit : hitSpark, { x: sx, y: sy, flip: Math.cos(this.face) < 0, palette: crit ? FXPAL.seal : FXPAL.aether, height: 20 }, sy + 2);
    }
    if (spec.heavy) {
      const fx = this.x + Math.cos(this.face) * 34, fy = this.y + Math.sin(this.face) * 34;
      w.spawnFx(groundSlam, { x: fx, y: fy, palette: FXPAL.aether, stone: RAMPS.stone[6], reach: 70 }, fy - 4);
      w.shake(5);
    }
    if (landed) {
      this.aether = Math.min(100, this.aether + 3 * landed);
      this.flux = Math.min(100, this.flux + 2.2 * landed);
      w.hitstop(h.stop);
      w.shake(h.shake);
      w.kick(Math.cos(this.face) * 3, Math.sin(this.face) * 3);
      sfx("hit", !!(spec.heavy || h.impact));
      if (h.impact) { w.impact(this.x + Math.cos(this.face) * 30, this.y - 20 + Math.sin(this.face) * 30, 0.1, C.osso); w.game.rd.aberr = 2; }
      for (let i = 0; i < landed; i++) w.addCombo();
    }
  }

  // ------------------------------------------------------------ lock-on (semi-automatic aim)
  updateLock(w, inp, mode) {
    const wheel = inp.takeWheel();
    if (mode !== "move") { this.lock = null; return; }
    const pick = (exclude) => w.nearestEnemy(this.x, this.y, 240, (e) => !e.spawning && e !== exclude);
    if (this.lock && (!this.lock.alive || Math.hypot(this.lock.x - this.x, this.lock.y - this.y) > 320)) {
      // the target fell: hand the lock to the next one in reach
      this.lock = pick(this.lock);
    }
    if (inp.tap("lock")) {
      this.lock = this.lock ? null : pick();
      sfx("ui");
    }
    if (wheel && this.lock) {
      const near = w.enemies.filter((e) => e.alive && !e.spawning && Math.hypot(e.x - this.x, e.y - this.y) < 260)
        .sort((a, b) => Math.atan2(a.y - this.y, a.x - this.x) - Math.atan2(b.y - this.y, b.x - this.x));
      const i = near.indexOf(this.lock);
      if (near.length > 1) { this.lock = near[(i + (wheel > 0 ? 1 : -1) + near.length) % near.length]; sfx("ui"); }
    }
  }

  // ------------------------------------------------------------ guard and parry
  startGuard(w, aim) {
    this.state = "guard";
    this.guardT = 0;
    this.face = aim;
    this.play(P.GUARD_TRACK, 0, 0);
    this.blendT = 0;
  }

  // ------------------------------------------------------------ skill and ultimate
  tryskill(w, aim) {
    if (this.aether < 40) { w.callout("Etere insufficiente", "muted"); return; }
    this.aether -= 40;
    this.beginAttack(w, aim, SKILL);
  }
  fireLance(w) {
    sfx("skill");
    w.projectiles.push(new Lance(this.x + Math.cos(this.face) * 12, this.y + Math.sin(this.face) * 6, this.face));
  }
  tryUlt(w) {
    if (this.flux < 100) { w.callout("Flusso non pronto", "muted"); return; }
    const targets = w.enemies.filter((e) => e.alive && !e.spawning && Math.hypot(e.x - this.x, e.y - this.y) < 260).sort((a, b) => Math.hypot(a.x - this.x, a.y - this.y) - Math.hypot(b.x - this.x, b.y - this.y)).slice(0, 7);
    this.flux = 0;
    this.state = "attack";
    this.atk = { spec: { ...SKILL, end: 0.9, hits: [] }, t: -0.2, hit: 0, fx: true, lastX: 0, queued: false, times: [] };
    this.play([[-0.2, P.IDLE], [0, P.GUARD, "out"], [0.25, { ...P.GUARD, fy: -44, fx: 4, sa: -1.57, crouch: 2 }], [0.9, P.IDLE]], 0, -0.2);
    this.iframes = 1;
    sfx("ult");
    w.slowmo(0.2, 0.7);
    w.callout("Rintocco", "etere");
    w.impact(this.x, this.y - 20, 0.16, R.aether[6]);
    targets.forEach((e, i) => {
      setTimeout(() => {
        if (!e.alive) return;
        w.spawnFx(strike, { x: e.x, y: e.y, palette: RAMPS.aether, sparks: FXPAL.aetherSparks, seed: i + 3 }, e.y + 1);
        e.takeHit(w, { dmg: 48, daze: 80, knock: 60, dir: Math.atan2(e.y - this.y, e.x - this.x), heavy: true, crit: true, from: this });
        w.shake(5);
        sfx("hit", true);
      }, 120 + i * 90);
    });
  }

  // ------------------------------------------------------------ being hit
  /** An enemy attack reaches the player. Returns what happened. */
  receive(w, att, src) {
    if (this.state === "dead") return "none";
    if (this.iframes > 0) {
      if (this.state === "dash" && this.dashAge <= PERFECT_DODGE && !att.dodged) { att.dodged = true; this.perfectDodge(w, src); return "dodge"; }
      return "miss";
    }
    if (this.state === "guard" && this.guardT <= PARRY_WINDOW) {
      if (att.color === "gold") { this.perfectParry(w, att, src); return "parry"; }
      sfx("guardBreak");
      w.callout("Guardia infranta", "hex");
      this.hurt(w, Math.round(att.dmg * 0.75), src);
      return "break";
    }
    if (this.hurtIframes > 0) return "miss";
    this.hurt(w, att.dmg, src);
    return "hit";
  }
  perfectDodge(w, src) {
    sfx("perfect");
    w.slowmo(0.22, 0.55);
    this.iframes = Math.max(this.iframes, 0.45);
    this.counterT = 1.3;
    this.aether = Math.min(100, this.aether + 30);
    this.flux = Math.min(100, this.flux + 12);
    w.callout("Schivata perfetta", "etere");
    w.game.rd.aberr = 3;
    w.decals.push(ringDecal(this.x, this.y, R.aether[5], 0.45, 70));
    for (let i = 0; i < 4; i++) this.ghosts.push({ q: this.finalPose(), x: this.x + (Math.random() - 0.5) * 10, y: this.y, age: -i * 0.05, c: R.aether[6] });
  }
  perfectParry(w, att, src) {
    sfx("parry");
    w.hitstop(0.16);
    w.impact(src.x, src.y - 20, 0.13, C.sigillo);
    w.shake(6);
    const bx = this.x + Math.cos(this.face) * 12, by = this.y + Math.sin(this.face) * 4;
    w.spawnFx(parryFx, { x: bx, y: by, palette: FXPAL.seal, height: 26 }, by + 4);
    this.play([[0, P.PARRY_HIT, "snap"], [0.25, P.GUARD], [0.4, P.IDLE]], 0, 0);
    this.blendT = 0;
    this.state = "guard";
    this.guardT = 0.3;
    this.counterT = 1.2;
    this.aether = Math.min(100, this.aether + 20);
    this.flux = Math.min(100, this.flux + 15);
    w.callout("Parata perfetta", "sigillo");
    src.parried?.(w, att, this);
    w.addCombo();
  }
  hurt(w, dmg, src) {
    this.hp = Math.max(0, this.hp - dmg);
    w.number(this.x, this.y - 40, dmg, "hurt");
    sfx("hurt");
    w.hitstop(0.08);
    w.shake(5);
    w.game.rd.tint = 1;
    w.combo = 0; w.game.ui.combo(0);
    const a = Math.atan2(this.y - src.y, this.x - src.x);
    this.vx = Math.cos(a) * 160; this.vy = Math.sin(a) * 160;
    this.hurtIframes = 0.7;
    if (this.hp <= 0) return this.die(w);
    this.state = "hurt";
    this.play(P.HURT_TRACK, 0, 0);
    this.blendT = 0;
  }
  die(w) {
    this.state = "dead";
    this.alive = false;
    this.play([[0, P.HURT, "snap"], [0.3, P.DOWN]], 0, 0);
    w.slowmo(0.3, 1.2);
    w.impact(this.x, this.y - 20, 0.2, C.hexm);
    setTimeout(() => w.game.playerDied(), 1500);
  }
  heal(n, w) {
    this.hp = Math.min(this.maxHp, this.hp + n);
    w.number(this.x, this.y - 40, "+" + n, "n");
  }

  // ------------------------------------------------------------ drawing
  finalPose() {
    const q = this.currentPose();
    const { x, y, ...rest } = q;
    return { ...rest, yaw: (rest.yaw ?? 0) + this.face };
  }
  dust(w, n, dir = 1) {
    w.decals.push(dustDecal(this.x - Math.cos(this.face) * 4 * dir, this.y, n));
  }
  updateGhosts(dt) {
    for (const g of this.ghosts) g.age += dt;
    this.ghosts = this.ghosts.filter((g) => g.age < 0.28);
  }
  drawFloor(rd) {
    rd.shadow(this.x, this.y, 9, 3);
  }
  draw(rd, w) {
    for (const g of this.ghosts) if (g.age >= 0) drawGhost(rd, g.q, g.x, g.y, g.c, 0.55 * (1 - g.age / 0.28));
    const q = this.finalPose();
    this.lastPose = this.currentPose();
    const blink = this.hurtIframes > 0 && Math.floor(this.hurtIframes * 20) % 2 === 0;
    const scarfBehind = Math.sin(this.face) > -0.2;
    this.stepScarf(q, w);
    if (scarfBehind) this.drawScarf(rd);
    const flashK = this.state === "guard" && this.guardT < PARRY_WINDOW ? 0.25 : 0;
    this.drawn = drawBody(rd, q, this.x, this.y, SKIN, { alpha: blink ? 0.45 : 1, outline: this.state === "guard" && this.guardT < PARRY_WINDOW ? C.sigillo : 0, outlineK: 0.6, flash: flashK });
    this.drawnAt = [Math.round(this.x), Math.round(this.y)];
    if (!scarfBehind) this.drawScarf(rd);
    if (this.counterT > 0) {
      // the counter is primed: a ring of aether at the feet
      const p = rd.p; p.reset(); p.place(0, 0);
      p.ellipse(this.x, this.y, 12, 4, 0, 0);
      for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2 + w.time * 6; rd.light(this.x + Math.cos(a) * 12, this.y + Math.sin(a) * 4, R.aether[5], 0.8); }
    }
  }
  /** Where a wall or roof hides Wren, show her as a dithered aether silhouette. */
  drawXray(rd, w) {
    const r = this.drawn;
    if (!r || this.state === "dead") return;
    const [X, Y] = this.drawnAt;
    const strips = w.level.strips.filter((s) => s.sortY > this.y && s.x <= X + 30 && s.x + s.w >= X - 30 && s.y <= Y && s.y + s.h >= Y - 50);
    if (!strips.length) return;
    for (let i = 0; i < r.n; i++) {
      const px = X + r.xs[i], py = Y + r.ys[i];
      if ((px + py) & 1) continue;
      for (const s of strips) {
        const lx = px - s.x, ly = py - s.y;
        if (lx >= 0 && ly >= 0 && lx < s.w && ly < s.h && s.data[ly * s.w + lx]) { rd.put(px, py, R.aether[4]); break; }
      }
    }
  }
  stepScarf(q, w) {
    let neck;
    try { neck = skeleton(q).joints.neck; } catch { return; }
    const ax = this.x + neck[0] - Math.cos(this.face) * 1, ay = this.y + neck[1] + 2;
    if (!this.scarf) this.scarf = Array.from({ length: 8 }, (_, i) => ({ x: ax, y: ay + i * 2, px: ax, py: ay + i * 2 }));
    const s = this.scarf, dt = 1 / 60;
    s[0].x = ax; s[0].y = ay;
    const windX = -Math.cos(this.face) * 6 + Math.sin(w.time * 3) * 4;
    for (let i = 1; i < s.length; i++) {
      const n = s[i], vx = (n.x - n.px) * 0.86, vy = (n.y - n.py) * 0.86;
      n.px = n.x; n.py = n.y;
      n.x += vx + windX * dt * 2;
      n.y += vy + 26 * dt * dt * 60;
    }
    for (let it = 0; it < 3; it++)
      for (let i = 1; i < s.length; i++) {
        const a = s[i - 1], b = s[i], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, L = 2.6;
        const k = (d - L) / d;
        if (i > 1) { a.x += dx * k * 0.5; a.y += dy * k * 0.5; b.x -= dx * k * 0.5; b.y -= dy * k * 0.5; }
        else { b.x -= dx * k; b.y -= dy * k; }
      }
    // the scarf never falls below the ankles
    for (const n of s) n.y = Math.min(n.y, this.y - 2);
  }
  drawScarf(rd) {
    const s = this.scarf;
    if (!s) return;
    for (let i = 0; i < s.length - 1; i++) {
      const a = s[i], b = s[i + 1], n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)) + 1;
      const c = i < 2 ? R.aether[6] : i < 5 ? R.aether[5] : R.aether[4];
      for (let k = 0; k <= n; k++) {
        const x = a.x + ((b.x - a.x) * k) / n, y = a.y + ((b.y - a.y) * k) / n;
        rd.put(x, y, c); rd.put(x, y + 1, i < 5 ? R.aether[4] : R.aether[3]);
        if (i > 4) rd.light(x, y, R.aether[4], 0.35);
      }
    }
  }
}

// ------------------------------------------------------------ the aether lance (skill projectile)
class Lance {
  constructor(x, y, a) {
    this.x = x; this.y = y; this.a = a; this.t = 0; this.hit = new Set(); this.dead = false; this.trail = [];
  }
  update(dt, w) {
    this.t += dt;
    const sp = 430;
    this.trail.push([this.x, this.y]);
    if (this.trail.length > 10) this.trail.shift();
    this.x += Math.cos(this.a) * sp * dt;
    this.y += Math.sin(this.a) * sp * dt;
    if (w.level.solidAt(this.x, this.y) || this.t > 0.55) { this.dead = true; w.decals.push(ringDecal(this.x, this.y, R.aether[5], 0.3, 26)); return; }
    for (const e of w.enemies) {
      if (!e.alive || e.spawning || this.hit.has(e)) continue;
      if (Math.hypot(e.x - this.x, e.y - this.y) < 16 + e.r) {
        this.hit.add(e);
        e.takeHit(w, { dmg: 22, daze: 28, knock: 140, dir: this.a, heavy: true, crit: false, from: this });
        w.spawnFx(hitSpark, { x: e.x, y: e.y, palette: FXPAL.aether, height: 20 }, e.y + 2);
        w.hitstop(0.05); w.shake(3); sfx("hit", true); w.addCombo();
      }
    }
  }
  draw(rd) {
    const h = 16;
    for (let i = 0; i < this.trail.length; i++) {
      const [x, y] = this.trail[i], k = i / this.trail.length;
      rd.light(x, y - h, R.aether[4], k * 0.8);
      rd.put(x, y - h, k > 0.6 ? R.aether[6] : R.aether[4], k);
    }
    const p = rd.p; p.reset(); p.place(0, 0);
    p.glow(this.x, this.y - h, 10, R.aether[5], 0.7);
    p.beam(this.x - Math.cos(this.a) * 10, this.y - h - Math.sin(this.a) * 10, this.x + Math.cos(this.a) * 4, this.y - h + Math.sin(this.a) * 4, 2, C.osso);
  }
}

// ------------------------------------------------------------ helpers
export function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
export function turnToward(a, b, k) { const d = angDiff(b, a); return a + Math.max(-k, Math.min(k, d)); }
export function ringDecal(x, y, c, life, R0) {
  return {
    t: 0, life,
    draw(rd) {
      const u = this.t / life, r = R0 * (0.2 + u * 0.8), a = 1 - u;
      for (let i = 0; i < 64; i++) {
        const ang = (i / 64) * Math.PI * 2, px = x + Math.cos(ang) * r, py = y + Math.sin(ang) * r * 0.4;
        rd.put(px, py, c, a); rd.light(px, py, c, a * 0.8);
      }
    },
  };
}
export function dustDecal(x, y, n) {
  const ps = Array.from({ length: n }, () => ({ x: x + (Math.random() - 0.5) * 8, y: y + (Math.random() - 0.5) * 3, vx: (Math.random() - 0.5) * 20, vy: -Math.random() * 6 }));
  return {
    t: 0, life: 0.4,
    draw(rd) {
      const u = this.t / this.life;
      for (const p of ps) rd.put(p.x + p.vx * this.t, p.y + p.vy * this.t, R.stone[7], 1 - u);
    },
  };
}
