// Wren: the player. Every state blends into the next over a few held drawings, so a combo reads as one
// continuous movement: wind-up, snap, follow-through, and a recovery you can always cancel with a dash.
import { poseAt, lerpPose, skeleton, registerBody } from "../../vendor/pixelfx/core/index.js";
import * as parryFx from "../../vendor/pixelfx/fx/impacts/parry.js";
import * as hitSpark from "../../vendor/pixelfx/fx/impacts/hit-spark.js";
import * as critHit from "../../vendor/pixelfx/fx/impacts/crit-hit.js";
import * as groundSlam from "../../vendor/pixelfx/fx/impacts/ground-slam.js";
import { MOVES, DASH_ATTACK, COUNTER } from "./moves.js";
import { castSkill, castUlt } from "./abilities.js";
import { loadSkin, outfitFromSkin, chainColors } from "./skin.js";
import * as P from "./poses.js";

// the sprint (dodge held): twice the old 168 px/s, so crossing the big dungeon floors stays a rush, not a walk
const SPRINT_SPEED = 336, SPRINT_STRIDE = 1.75;
import { drawBody, drawGhost, SKINS, WREN, Chain } from "./body.js";
import { FXPAL } from "./world.js";
import { C, R, RAMPS } from "../palette.js";
import { sfx } from "../engine/audio.js";
import { W, H } from "../engine/renderer.js";

const PARRY_WINDOW = 0.2, PERFECT_DODGE = 0.24, IFRAMES = 0.3;
const fxOpts = { palette: FXPAL.aether, sparks: FXPAL.aetherSparks, stone: RAMPS.stone[5] };
const trackOf = (spec) => spec.track ?? spec.mod.act.poses;
const timesOf = (spec) => spec.times ?? spec.mod?.act.hits.map((h) => h.t) ?? [];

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
    this.sprinting = false; this.trailT = 0;
    this.guardT = 0; this.guardCd = 0;
    this.ghosts = []; this.ghostAcc = 0;
    // the things that move after she does: scarf, ponytail, the two tails of her coat
    this.applySkin(loadSkin());
    this.alive = true;
    this.h = 0;
    this.phasing = false;
    this.drawn = null;
    this.stepT = 0;
  }

  /** Dress Wren from a skin (from the skin editor): outfit, build, face, and the length of scarf, ponytail and coat tails. */
  applySkin(spec) {
    this.skinSpec = spec;
    // her build lives in the rig under her own name; poses ask for it with body: "wren"
    registerBody("wren", spec.body ?? {});
    this.skin = outfitFromSkin(spec);
    const col = chainColors(spec), P = spec.parts, n = (v) => Math.max(0, Math.min(14, Math.round(v)));
    const chain = (len, seg, o) => (len >= 2 ? new Chain(len, seg, o) : null);
    this.chains = Object.fromEntries(Object.entries({
      scarf: chain(n(P.scarf), 2.6, { width: 1, colors: col.scarf, glow: col.scarfGlow, glowFrom: Math.max(1, n(P.scarf) - 3) }),
      hair: chain(n(P.hair), 2.2, { width: 2, gravity: 20, drag: 0.82, colors: col.hair, glow: col.glow, glowFrom: Math.max(1, n(P.hair) - 2) }),
      tailN: chain(n(P.tails), 2.1, { width: 2, gravity: 30, drag: 0.8, colors: col.tailN }),
      tailF: chain(n(P.tails), 2.1, { width: 2, gravity: 30, drag: 0.8, colors: col.tailF }),
    }).filter(([, c]) => c));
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
    this.h = w.level.heightAt(this.x, this.y);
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
    // time since the last swing ended: only while not attacking, or a chained combo would reset itself
    if (this.state !== "attack") this.comboGap += dt;
    if (this.dashCharges < 2) { this.dashRecharge += dt; if (this.dashRecharge > 0.55) { this.dashCharges++; this.dashRecharge = 0; } }

    const mode = w.game.settings.aim;
    const [ax, ay] = inp.axis();
    this.updateLock(w, inp, mode);
    // where the blows go: the reticle, or (semi-automatic) the locked foe, the stick, the facing
    let aim;
    if (mode === "mouse") aim = Math.atan2(w.cam.y + inp.my - (this.y - this.h - 18), w.cam.x + inp.mx - this.x);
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
        // the sprint ends when she stops moving (or with the next dodge, in startDash)
        if (this.sprinting && !(ax || ay)) this.sprinting = false;
        const sp = this.sprinting ? SPRINT_SPEED : 96;
        const tvx = ax * sp, tvy = ay * sp, k = 1 - Math.pow(0.0001, dt);
        this.vx += (tvx - this.vx) * k;
        this.vy += (tvy - this.vy) * k;
        this.moveBy(this.vx * dt, this.vy * dt, w);
        if (this.sprinting) this.face = turnToward(this.face, Math.atan2(ay, ax), dt * 12);
        else if (mode === "mouse") this.face = turnToward(this.face, aim, dt * 18);
        else if (ax || ay) this.face = turnToward(this.face, Math.atan2(ay, ax), dt * 16);
        else if (this.lock) this.face = turnToward(this.face, aim, dt * 10);
        const moving = Math.hypot(this.vx, this.vy) > 14;
        const want = !moving ? P.IDLE_TRACK : this.sprinting ? P.SPRINT_TRACK : P.RUN_TRACK;
        if (this.anim.track !== want) this.play(want, !moving ? 1.2 : this.sprinting ? 0.34 : 0.44, 0);
        // the stride keeps up with the ground at sprint speed: no ice-skating
        if (this.sprinting) this.anim.speed = SPRINT_STRIDE;
        if (moving) { this.stepT += dt; if (this.stepT > (this.sprinting ? 0.08 : 0.22)) { this.stepT = 0; this.dust(w, this.sprinting ? 4 : 2); } }
        if (this.sprinting) {
          // a thin wake of aether behind her
          this.trailT += dt;
          if (this.trailT > 0.045) { this.trailT = 0; this.ghosts.push({ q: this.finalPose(), x: this.x, y: this.y, age: 0.1, c: R.aether[4] }); }
        }
        if (canAct) {
          if (this.buffer.attack > 0) { this.buffer.attack = 0; if (this.sprinting) { this.sprinting = false; this.beginAttack(w, aim, DASH_ATTACK); } else this.beginAttack(w, aim); }
          else if (this.buffer.parry > 0 && this.guardCd <= 0) { this.buffer.parry = 0; this.sprinting = false; this.startGuard(w, aim); }
          else if (inp.tap("skill")) { this.sprinting = false; this.tryskill(w, aim); }
          else if (inp.tap("ult")) { this.sprinting = false; this.tryUlt(w); }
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
    this.sprinting = false;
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
      // dodge still held at the end of the dash: break into a sprint (ZZZ-style)
      const [ax, ay] = w.game.input.axis();
      if (w.game.input.act("dodge") && (ax || ay)) {
        this.sprinting = true;
        this.vx = this.dashDir[0] * SPRINT_SPEED; this.vy = this.dashDir[1] * SPRINT_SPEED;
        this.play(P.SPRINT_TRACK, 0.34, 0);
        this.anim.speed = SPRINT_STRIDE;
        sfx("dash");
      } else { this.vx = this.dashDir[0] * 60; this.vy = this.dashDir[1] * 60; }
    }
  }

  // ------------------------------------------------------------ attacks
  beginAttack(w, aim, forced = null) {
    let spec = forced;
    if (!spec) {
      if (this.counterT > 0) spec = COUNTER;
      else if (this.afterDash > 0) spec = DASH_ATTACK;
      else {
        const combo = this.combo(w);
        if (this.comboGap > 0.55 || this.comboIdx >= combo.length) this.comboIdx = 0;
        spec = combo[this.comboIdx];
        this.comboIdx++;
        spec = { ...spec, last: this.comboIdx >= combo.length };
        this.comboGap = 0;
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
    this.atk = { spec, t: spec.start, hit: 0, fx: false, lastX: poseAt(trackOf(spec), spec.start).x ?? 0, queued: false, times: timesOf(spec) };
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
      if (!spec.onFire) sfx("swing", spec.sfx ?? 0);
      w.kick(Math.cos(this.face) * 2, Math.sin(this.face) * 2);
      spec.onFire?.();
    }
    while (a.hit < spec.hits.length && a.t >= (a.times[a.hit] ?? a.times.at(-1))) {
      this.doHit(w, spec, spec.hits[a.hit]);
      a.hit++;
    }
    if (this.buffer.attack > 0) a.queued = true;
    const lastHit = a.times[Math.min(spec.hits.length, a.times.length) - 1] ?? 0;
    const chainable = !spec.counter && !spec.skill && !spec.last;
    if (a.queued && a.t >= Math.max(spec.cancel, lastHit + 0.04) && chainable) {
      this.buffer.attack = 0;
      return this.beginAttack(w, aim);
    }
    // moving cancels the recovery once the blow has landed
    if ((ax || ay) && a.t > lastHit + (spec.heavy ? 0.35 : 0.16)) { this.state = "move"; this.blendDur = 0.1; this.comboGap = 0; return; }
    if (this.buffer.parry > 0 && a.t > lastHit + 0.08) { this.buffer.parry = 0; this.state = "move"; this.startGuard(w, aim); return; }
    if (a.t >= spec.end) { this.state = "move"; this.blendDur = 0.12; this.comboGap = 0; if (spec.last) this.comboIdx = 0; }
  }
  doHit(w, spec, h) {
    const cx = this.x + Math.cos(this.face) * 8, cy = this.y + Math.sin(this.face) * 8;
    let landed = 0;
    for (const e of w.enemies) {
      if (!e.alive || e.spawning) continue;
      const dx = e.x - cx, dy = e.y - cy, d = Math.hypot(dx, dy);
      if (d > h.range + e.r) continue;
      if (h.arc < 6.2 && Math.abs(angDiff(Math.atan2(dy, dx), this.face)) > h.arc / 2 + 0.25 && d > 14) continue;
      let dmg = h.dmg * w.game.stats.dmg * (0.9 + Math.random() * 0.2);
      const crit = h.crit || Math.random() < 0.12;
      if (crit) dmg *= 1.5;
      e.takeHit(w, { dmg: Math.round(dmg), daze: h.daze, knock: h.knock, dir: Math.atan2(e.y - this.y, e.x - this.x), heavy: spec.heavy || h.impact, crit, from: this });
      landed++;
      const sx = e.x, sy = e.y;
      w.spawnFx(crit ? critHit : hitSpark, { x: sx, y: sy, flip: Math.cos(this.face) < 0, palette: crit ? FXPAL.seal : FXPAL.aether, height: 20 }, sy + 2);
    }
    if (spec.slam && h === spec.hits.at(-1)) {
      const fx = this.x + Math.cos(this.face) * 34, fy = this.y + Math.sin(this.face) * 34;
      w.spawnFx(groundSlam, { x: fx, y: fy, palette: FXPAL.aether, stone: RAMPS.stone[6], reach: spec.slam }, fy - 4);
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
  combo(w) {
    const ids = w.game.save.loadout.combo.filter((id) => MOVES[id]);
    return (ids.length ? ids : ["fendente"]).map((id) => MOVES[id]);
  }
  tryskill(w, aim) { castSkill(this, w, aim); }
  fireLance(w) {
    sfx("skill");
    w.projectiles.push(new Lance(this.x + Math.cos(this.face) * 12, this.y + Math.sin(this.face) * 6, this.face, this.h));
  }
  tryUlt(w) { castUlt(this, w); }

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
    this.sprinting = false;
    this.hp = Math.max(0, this.hp - dmg);
    w.number(this.x, this.y - 40, dmg, "hurt", this.h);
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
    w.number(this.x, this.y - 40, "+" + n, "n", this.h);
  }

  // ------------------------------------------------------------ drawing
  finalPose() {
    const q = this.currentPose();
    const { x, y, ...rest } = q;
    // the weapon comes from the moves (a sword for now: weapons as items with their own movesets come later, see DESIGN.md)
    return { ...rest, body: "wren", yaw: (rest.yaw ?? 0) + this.face };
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
    const behind = Math.sin(this.face) > -0.3;
    this.stepChains(q, w);
    if (behind) this.drawChains(rd, -4);
    const flashK = this.state === "guard" && this.guardT < PARRY_WINDOW ? 0.25 : 0;
    this.drawn = drawBody(rd, q, this.x, this.y, this.skin, { alpha: blink ? 0.45 : 1, outline: this.state === "guard" && this.guardT < PARRY_WINDOW ? C.sigillo : 0, outlineK: 0.6, flash: flashK });
    this.drawnAt = [Math.round(this.x), Math.round(this.y) - Math.round(this.h)];
    if (!behind) this.drawChains(rd, 6);
    if (this.counterT > 0) {
      // the counter is primed: a ring of aether at the feet
      const p = rd.p; p.reset(); p.place(0, 0);
      p.ellipse(this.x, this.y, 12, 4, 0, 0);
      for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2 + w.time * 6; rd.light(this.x + Math.cos(a) * 12, this.y + Math.sin(a) * 4, R.aether[5], 0.8); }
    }
  }
  /** Where anything nearer the camera hides Wren, show her as a dithered aether silhouette. */
  drawXray(rd, w) {
    const r = this.drawn;
    if (!r || this.state === "dead") return;
    const [X, Y] = this.drawnAt, base = 2 * this.y + Math.round(this.h);
    for (let i = 0; i < r.n; i++) {
      const px = X + r.xs[i], py = Y + r.ys[i];
      if ((px + py) & 1) continue;
      // the depth this pixel had when drawn (paint y = py + h), against what ended up on top of it
      const mine = base - (py + Math.round(this.h)) + Math.max(-2, Math.min(10, r.zs[i] * 0.35));
      if (rd.depthAt(px, py) > mine + 6) rd.put(px, py, R.aether[4]);
    }
  }
  stepChains(q, w) {
    let J;
    try { J = skeleton(q).joints; } catch { return; }
    const back = -Math.cos(this.face), X = this.x, Y = this.y, floor = this.y - 2;
    const wind = back * 6, t = w.time;
    const c = this.chains;
    c.scarf?.step(X + J.neck[0] + back, Y + J.neck[1] + 2, wind, floor, t, 4);
    c.hair?.step(X + J.crown[0] + back * 2, Y + J.crown[1] + 2, wind * 0.8, floor, t, 3.2);
    c.tailN?.step(X + J.hipN[0] + back * 2, Y + J.hipN[1] - 2, wind * 0.6, floor, t, 2.4);
    c.tailF?.step(X + J.hipF[0] + back * 2, Y + J.hipF[1] - 2, wind * 0.6, floor, t, 2.4);
  }
  drawChains(rd, bias) {
    const c = this.chains;
    c.tailF?.draw(rd, bias); c.tailN?.draw(rd, bias); c.hair?.draw(rd, bias); c.scarf?.draw(rd, bias);
  }
}

// ------------------------------------------------------------ the aether lance (skill projectile)
class Lance {
  constructor(x, y, a, z = 0) {
    this.x = x; this.y = y; this.a = a; this.z = z; this.t = 0; this.hit = new Set(); this.dead = false; this.trail = [];
  }
  update(dt, w) {
    this.t += dt;
    const sp = 430;
    this.trail.push([this.x, this.y]);
    if (this.trail.length > 10) this.trail.shift();
    this.x += Math.cos(this.a) * sp * dt;
    this.y += Math.sin(this.a) * sp * dt;
    if (w.level.solidAt(this.x, this.y) || w.level.heightAt(this.x, this.y) > this.z + 6 || this.t > 0.55) { this.dead = true; w.decals.push(ringDecal(this.x, this.y, R.aether[5], 0.3, 26)); return; }
    for (const e of w.enemies) {
      if (!e.alive || e.spawning || this.hit.has(e)) continue;
      if (Math.hypot(e.x - this.x, e.y - this.y) < 16 + e.r) {
        this.hit.add(e);
        e.takeHit(w, { dmg: Math.round(22 * w.game.stats.dmg), daze: 28, knock: 140, dir: this.a, heavy: true, crit: false, from: this });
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
    t: 0, life, x, y,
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
    t: 0, life: 0.4, x, y,
    draw(rd) {
      const u = this.t / this.life;
      for (const p of ps) rd.put(p.x + p.vx * this.t, p.y + p.vy * this.t, R.stone[7], 1 - u);
    },
  };
}
