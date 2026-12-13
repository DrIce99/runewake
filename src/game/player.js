// Wren: the player. Every state blends into the next over a few held drawings, so a combo reads as one
// continuous movement: wind-up, snap, follow-through, and a recovery you can always cancel with a dash.
import { T } from "../engine/level.js";
import { poseAt, lerpPose, skeleton, registerBody } from "../../vendor/pixelfx/core/index.js";
import * as parryFx from "../../vendor/pixelfx/fx/impacts/parry.js";
import * as hitSpark from "../../vendor/pixelfx/fx/impacts/hit-spark.js";
import * as critHit from "../../vendor/pixelfx/fx/impacts/crit-hit.js";
import * as groundSlam from "../../vendor/pixelfx/fx/impacts/ground-slam.js";
import * as laserBolt from "../../vendor/pixelfx/fx/projectiles/laser-bolt.js";
import * as energyDisc from "../../vendor/pixelfx/fx/projectiles/energy-disc.js";
import * as plasmaShot from "../../vendor/pixelfx/fx/projectiles/plasma-shot.js";
import * as arrowFx from "../../vendor/pixelfx/fx/projectiles/arrow.js";
import * as arcaneOrb from "../../vendor/pixelfx/fx/arcane/arcane-orb.js";
import * as iceLanceFx from "../../vendor/pixelfx/fx/ice/ice-lance.js";
import * as spellCharge from "../../vendor/pixelfx/fx/arcane/spell-charge.js";
import * as smallExplosion from "../../vendor/pixelfx/fx/explosions/small-explosion.js";
import { createFx } from "../../vendor/pixelfx/core/index.js";
import { SKILLS, CHARGE_LEVELS, POSTURES } from "./moves.js";
import { WEAPONS, equipped } from "./weapons.js";
import { castSpell, readySpell } from "./spells.js";
import { withExtraHits } from "./materials.js";
import { sweepMove, wallSpark } from "./enemies.js";
import { castSkill, castUlt } from "./abilities.js";
import { loadSkin, outfitFromSkin, chainColors } from "./skin.js";
import * as P from "./poses.js";

// the sprint (dodge held): twice the old 168 px/s, so crossing the big dungeon floors stays a rush, not a walk
const SPRINT_SPEED = 336, SPRINT_STRIDE = 1.75;
import { drawBody, drawGhost, SKINS, WREN, Chain } from "./body.js";
import { FXPAL, actorFromPose } from "./world.js";
import * as healFx from "../../vendor/pixelfx/fx/holy/heal.js";
import { C, R, RAMPS } from "../palette.js";
import { sfx } from "../engine/audio.js";
import { W, H } from "../engine/renderer.js";

const PARRY_WINDOW = 0.2, PERFECT_DODGE = 0.24, IFRAMES = 0.3;
const fxOpts = { palette: FXPAL.aether, sparks: FXPAL.aetherSparks, stone: RAMPS.stone[5] };
const HOLD = 0.3; // seconds the attack button must be held to start charging
const NEUTRAL = { dmg: 1, daze: 1, res: 1 };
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
    this.wpn = equipped(w.game.save);
    if (this.chargeFx && this.state !== "charge") this.endChargeFx(); // the charge was cut short
    this.h = w.level.heightAt(this.x, this.y);
    if (inp.tap("attack")) this.buffer.attack = 0.3;
    if (inp.tap("dodge")) this.buffer.dash = 0.15;
    if (inp.tap("parry")) this.buffer.parry = 0.12;
    this.buffer.attack -= rdt; this.buffer.dash -= rdt; this.buffer.parry = (this.buffer.parry ?? 0) - rdt;
    // how long the attack button has been held: past HOLD it becomes a charged attack
    this.holdT = inp.act("attack") && !w.game.locked ? (this.holdT ?? 0) + rdt : 0;
    this.postureCd = Math.max(0, (this.postureCd ?? 0) - rdt);
    if (this.spellCd) for (const k in this.spellCd) this.spellCd[k] = Math.max(0, this.spellCd[k] - rdt);
    const st = w.game.stats;
    this.poiseBonus = st.poise; this.perfectBonus = st.perfect; this.sprintBonus = st.sprint;
    if (st.regen && this.alive && this.hp < this.maxHp) { this.regenAcc = (this.regenAcc ?? 0) + st.regen * rdt; if (this.regenAcc >= 1) { const n = Math.floor(this.regenAcc); this.regenAcc -= n; this.hp = Math.min(this.maxHp, this.hp + n); } }
    this.poiseT = (this.poiseT ?? 0) + rdt;
    if (this.poiseT > 2) this.poise = this.poiseMax();
    if (this.mantle) {
      // the Aether Mantle burns Etere while it's up, and drops when it runs out (or the ability is swapped)
      this.aether -= 6 * rdt;
      if (this.aether <= 0 || w.game.save.loadout.skill !== "mantello") { this.aether = Math.max(0, this.aether); this.mantle = false; w.callout("Mantello spento", "muted"); }
    }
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

    const mode = w.game.rd.third ? "move" : w.game.settings.aim; // third person: no reticle, aim with movement and lock-on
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

    if (canAct && inp.tap("swap") && (this.state === "move" || this.state === "attack")) this.swapWeapon(w, aim);
    // spells from the grimoire (1-4): like an ability, they cut a plain swing short
    if (canAct && (this.state === "move" || (this.state === "attack" && !this.atk?.spec.skill)))
      for (let i = 0; i < 4; i++) if (inp.tap("spell" + (i + 1))) {
        if (readySpell(this, w, i)) {
          if (this.state === "attack") { this.state = "move"; this.atk = null; this.comboGap = 0; }
          castSpell(this, w, i, aim);
        }
        break;
      }

    switch (this.state) {
      case "move": {
        // the sprint ends when she stops moving (or with the next dodge, in startDash)
        if (this.sprinting && !(ax || ay)) this.sprinting = false;
        const sp = this.sprinting ? SPRINT_SPEED * (1 + (this.sprintBonus ?? 0)) : 96;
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
        if (canAct && this.holdT > HOLD) { this.startCharge(w, aim); break; }
        if (canAct) {
          if (this.buffer.attack > 0) { this.buffer.attack = 0; if (this.sprinting) { this.sprinting = false; this.beginAttack(w, aim, this.wpn.def.dash); } else this.beginAttack(w, aim); }
          else if (this.buffer.parry > 0 && this.guardCd <= 0) { this.buffer.parry = 0; this.sprinting = false; this.startGuard(w, aim); }
          else if (inp.tap("skill")) { this.sprinting = false; this.tryskill(w, aim); }
          else if (inp.tap("ult")) { this.sprinting = false; this.tryUlt(w); }
        }
        break;
      }
      case "dash": this.updateDash(dt, w, aim); break;
      case "attack": this.updateAttack(dt, w, aim, ax, ay); break;
      case "charge": this.updateCharge(dt, w, aim, ax, ay); break;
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
      return this.counterT > 0 ? this.beginAttack(w, aim, this.counterMove(w)) : this.beginAttack(w, aim, this.wpn.def.dash);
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

  // ------------------------------------------------------------ charged attack
  /** The charged attack chosen in the Forge. */
  chargedMove(w) { const { def, st } = equipped(w.game.save); return def.charged[st.charged] ?? Object.values(def.charged)[0]; }
  startCharge(w, aim) {
    const spec = this.chargedMove(w), wind = poseAt(trackOf(spec), spec.start);
    this.state = "charge"; this.atk = null; this.sprinting = false;
    this.chargeT = 0; this.chargeLvl = 0;
    this.vx = 0; this.vy = 0;
    this.face = aim;
    const { x, y, ...hold } = wind;
    this.play([[0, P.IDLE], [0.16, { ...hold, crouch: (hold.crouch ?? 0) + 3 }, "out"], [0.6, { ...hold, crouch: (hold.crouch ?? 0) + 4 }]], 0, 0);
    sfx("teleGold");
    // with the staff, the charge is a spell gathering in the hand
    if (this.wpn?.def.rig === "staff") this.chargeFx = w.spawnFx(spellCharge, { x: this.x, y: this.y, palette: AETHER, flip: Math.cos(this.face) < 0 }, this.y + 3, { follow: () => [this.x, this.y], dy: 3 });
  }
  endChargeFx() { this.chargeFx?.fx.stop?.(); this.chargeFx = null; }
  updateCharge(dt, w, aim, ax, ay) {
    if (this.chargeFx) this.chargeFx.fx.options.flip = Math.cos(this.face) < 0;
    const inp = w.game.input;
    this.chargeT += dt;
    this.face = turnToward(this.face, aim, dt * 10);
    if (ax || ay) this.moveBy(ax * 28 * dt, ay * 28 * dt, w); // a slow shuffle while she gathers the blow
    for (let i = this.chargeLvl + 1; i < CHARGE_LEVELS.length; i++)
      if (this.chargeT >= CHARGE_LEVELS[i].t) {
        this.chargeLvl = i;
        sfx(i === CHARGE_LEVELS.length - 1 ? "parry" : "skill");
        w.decals.push(ringDecal(this.x, this.y, i === CHARGE_LEVELS.length - 1 ? R.seal[5] : R.aether[5], 0.3, 20 + i * 8));
        if (i === CHARGE_LEVELS.length - 1) w.callout("Carica piena", "sigillo");
      }
    // the other buttons still answer: parry and the big moves cut the charge short
    if (this.buffer.parry > 0 && this.guardCd <= 0) { this.buffer.parry = 0; this.state = "move"; this.endChargeFx(); return this.startGuard(w, aim); }
    if (inp.tap("skill")) { const s = SKILLS[w.game.save.loadout.skill]; if (s?.passive || (s && this.aether < s.cost)) this.tryskill(w, aim); else { this.state = "move"; return this.tryskill(w, aim); } }
    if (inp.tap("ult") && this.flux >= 100) { this.state = "move"; return this.tryUlt(w); }
    // let go (or hold too long): the blow, scaled by the charge reached
    if (!inp.act("attack") || this.chargeT > 2.5) {
      const base = this.chargedMove(w), L = CHARGE_LEVELS[this.chargeLvl], full = this.chargeLvl === CHARGE_LEVELS.length - 1;
      const spec = { ...base, hits: base.hits.map((h) => ({ ...h, dmg: h.dmg * L.k, daze: h.daze * L.k, crit: h.crit || full, impact: h.impact || full })) };
      if (full) { w.slowmo(0.5, 0.12); w.game.rd.aberr = 2; }
      this.endChargeFx();
      this.beginAttack(w, aim, spec);
    }
  }

  // ------------------------------------------------------------ attacks
  /** The counter chosen in the Forge. */
  counterMove(w) { const { def, st } = equipped(w.game.save); return def.counter[st.counter] ?? Object.values(def.counter)[0]; }
  beginAttack(w, aim, forced = null) {
    let spec = forced;
    if (!spec) {
      if (this.counterT > 0) spec = this.counterMove(w);
      else if (this.afterDash > 0) spec = this.wpn.def.dash;
      else {
        const combo = this.combo(w);
        if (this.comboGap > 0.55 || this.comboIdx >= combo.length) this.comboIdx = 0;
        spec = combo[this.comboIdx];
        this.comboIdx++;
        spec = { ...spec, last: this.comboIdx >= combo.length };
        this.comboGap = 0;
      }
    }
    spec = withExtraHits(spec, w.game.stats); // materials can add blows to a move
    if (spec.counter) this.counterT = 0;
    // aim assist: snap toward the nearest foe in a generous cone
    let face = aim;
    const semi = w.game.settings.aim === "move" || !!w.game.rd.third;
    const coneOK = (e, cone) => Math.abs(angDiff(Math.atan2(e.y - this.y, e.x - this.x), aim)) < cone;
    const ranged = !!(this.wpn?.def ?? WEAPONS.spada).ranged;
    let e = this.lock?.alive ? this.lock : null;
    if (!e && ranged) {
      // bow and staff: the aim snaps to a foe at any distance, preferring one in sight and in front of the aim
      const seen = (f) => !f.spawning && this.inSight(w, f);
      e = w.nearestEnemy(this.x, this.y, 1e9, (f) => seen(f) && coneOK(f, 0.9))
        ?? w.nearestEnemy(this.x, this.y, 1e9, seen)
        ?? w.nearestEnemy(this.x, this.y, 1e9, (f) => !f.spawning);
    }
    if (!e) e = w.nearestEnemy(this.x, this.y, semi ? 110 : 90, (e) => !e.spawning && coneOK(e, semi ? 1.6 : 1.2));
    if (!e && semi) e = w.nearestEnemy(this.x, this.y, 60, (e) => !e.spawning);
    this.aimTarget = ranged ? e : null;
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
    // parry, ability and ultimate cut any swing short, at any moment (ZZZ-style): the defence and the big
    // moves always answer at once. An ability you can't afford doesn't cancel anything, it just says so.
    if (!w.game.locked && !spec.skill) { // (a cast in progress is not cut: its spell would be lost)
      const inp = w.game.input, cut = () => { this.state = "move"; this.blendDur = 0.05; this.comboGap = 0; this.atk = null; };
      if (this.buffer.parry > 0 && this.guardCd <= 0) { this.buffer.parry = 0; cut(); this.startGuard(w, aim); return; }
      if (inp.tap("skill")) {
        const s = SKILLS[w.game.save.loadout.skill];
        if (s?.passive) this.tryskill(w, aim); // a posture or the mantle doesn't stop the swing
        else if (s && this.aether >= s.cost) { cut(); this.tryskill(w, aim); return; }
        else this.tryskill(w, aim);
      }
      if (inp.tap("ult")) {
        if (this.flux >= 100) { cut(); this.tryUlt(w); return; }
        this.tryUlt(w);
      }
    }
    // root motion: the act's own stepping, carried along the facing
    const q = poseAt(trackOf(spec), a.t), x = q.x ?? 0, dx = x - a.lastX;
    a.lastX = x;
    let fwd = dx * 0.9;
    if (spec.lunge && a.t > -0.04 && a.t < 0.12) fwd += spec.lunge * dt;
    if (fwd) this.moveBy(Math.cos(this.face) * fwd, Math.sin(this.face) * fwd, w);
    if (!a.fx && a.t >= 0) {
      a.fx = true;
      if (!spec.skill && spec.mod && !spec.hits.every((h) => h.shot) && !spec.noSwingFx) w.aimedFx(spec.mod, this.x, this.y, this.face, fxOpts);
      // spells cast with a weapon: a beam from the hand, a burst around her, a circle under her feet
      for (const c of spec.castFx ?? []) {
        const rec = c.self ? w.spawnFx(c.mod, { x: this.x, y: this.y, ...c.o }, this.y + (c.under ? -8 : 2), { z: this.h })
          : w.aimedFx(c.mod, this.x, this.y, this.face, { ...c.o }, c.height ?? 24);
        // looping spells (a beam, a circle) last as long as the move, then fade
        if (rec.fx.meta?.loop) w.later(c.life ?? (spec.end - Math.max(0, spec.start)) / (spec.speed ?? 1), () => rec.fx.stop?.());
      }
      if (!spec.onFire) sfx("swing", spec.sfx ?? 0);
      w.kick(Math.cos(this.face) * 2, Math.sin(this.face) * 2);
      spec.onFire?.();
    }
    while (a.hit < spec.hits.length && a.t >= (a.times[a.hit] ?? a.times.at(-1))) {
      this.doHit(w, spec, spec.hits[a.hit]);
      a.hit++;
    }
    // still holding after a plain blow has landed: wind up the charged attack instead of the next swing
    if (this.holdT > HOLD && !spec.counter && !spec.skill && !spec.charged && a.hit >= spec.hits.length && !w.game.locked) { this.startCharge(w, aim); return; }
    if (this.buffer.attack > 0) a.queued = true;
    const lastHit = a.times[Math.min(spec.hits.length, a.times.length) - 1] ?? 0;
    const chainable = !spec.counter && !spec.skill && !spec.charged && !spec.last;
    if (a.queued && a.t >= Math.max(spec.cancel, lastHit + 0.04) && chainable) {
      this.buffer.attack = 0;
      return this.beginAttack(w, aim);
    }
    // moving cancels the recovery once the blow has landed
    if ((ax || ay) && a.t > lastHit + (spec.heavy ? 0.35 : 0.16)) { this.state = "move"; this.blendDur = 0.1; this.comboGap = 0; return; }
    if (a.t >= spec.end) { this.state = "move"; this.blendDur = 0.12; this.comboGap = 0; if (spec.last) this.comboIdx = 0; }
  }
  /** What the equipped posture does to a blow (neutral without the Runic Postures). */
  postureMods(w) { return w.game.save.loadout.skill === "posture" ? POSTURES[this.posture ?? 0] : NEUTRAL; }
  doHit(w, spec, h) {
    if (h.shot) return this.fireShots(w, spec, h);
    const mods = this.postureMods(w), wd = this.wpn?.def ?? WEAPONS.spada;
    const cx = this.x + Math.cos(this.face) * 8, cy = this.y + Math.sin(this.face) * 8;
    let landed = 0;
    for (const e of w.enemies) {
      if (!e.alive || e.spawning) continue;
      const dx = e.x - cx, dy = e.y - cy, d = Math.hypot(dx, dy);
      if (d > h.range + e.r) continue;
      if (h.arc < 6.2 && Math.abs(angDiff(Math.atan2(dy, dx), this.face)) > h.arc / 2 + 0.25 && d > 14) continue;
      const { dmg, crit, daze } = this.blow(w, h.dmg, h.daze, h.crit, spec, mods, wd);
      e.takeHit(w, { dmg, daze, knock: h.knock, dir: Math.atan2(e.y - this.y, e.x - this.x), heavy: spec.heavy || h.impact, crit, from: this });
      this.afterBlow(w, e, dmg);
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
      this.landed(w, landed, h, mods, wd);
      w.hitstop(h.stop);
      w.shake(h.shake);
      w.kick(Math.cos(this.face) * 3, Math.sin(this.face) * 3);
      sfx("hit", !!(spec.heavy || h.impact));
      if (h.impact) { w.impact(this.x + Math.cos(this.face) * 30, this.y - 20 + Math.sin(this.face) * 30, 0.1, C.osso); w.game.rd.aberr = 2; }
      for (let i = 0; i < landed; i++) w.addCombo();
    }
  }

  /**
   * The numbers of one blow: base damage and daze, scaled by level, posture, weapon, and the equipped materials
   * (attack, critical rate and damage, daze, charged and low-life bonuses).
   */
  blow(w, base, daze, forceCrit, spec, mods = this.postureMods(w), wd = this.wpn?.def ?? WEAPONS.spada) {
    const st = w.game.stats;
    let dmg = base * st.dmg * mods.dmg * (0.9 + Math.random() * 0.2);
    if (spec?.charged) dmg *= 1 + st.charged;
    if (this.hp < this.maxHp * 0.3) dmg *= 1 + st.lowHp;
    const crit = forceCrit || Math.random() < 0.12 + (wd.crit ?? 0) + st.critRate;
    if (crit) dmg *= 1.5 + st.critDmg;
    return { dmg: Math.round(dmg), crit, daze: daze * mods.daze * (1 + st.daze) };
  }
  /** What a material does after a blow lands: life leech, burning, frost. */
  afterBlow(w, e, dmg) {
    const st = w.game.stats;
    if (st.leech && dmg > 0) { const heal = dmg * st.leech; this.leechAcc = (this.leechAcc ?? 0) + heal; if (this.leechAcc >= 1) { const n = Math.floor(this.leechAcc); this.leechAcc -= n; this.hp = Math.min(this.maxHp, this.hp + n); } }
    if (st.burn) e.ignite?.(w, st.burn, 2);
    if (st.frost && Math.random() < st.frost) e.chill?.(w, 1.5);
  }
  /** What every blow that lands gives back: Etere, Flusso, and experience for the weapon in hand. */
  landed(w, n, h, mods = this.postureMods(w), wd = this.wpn?.def ?? WEAPONS.spada) {
    const st = w.game.stats;
    this.aether = Math.min(100, this.aether + 3 * n * mods.res * (wd.aether ?? 1) * (1 + st.aether));
    this.flux = Math.min(100, this.flux + (2.2 + (h.flux ?? 0)) * n * mods.res * (1 + st.flux));
    w.game.gainWeaponXP?.(n);
  }
  /** A ranged blow: n shots fanned around the aim, from the weapon's tip. */
  fireShots(w, spec, h) {
    const s0 = h.shot, n = s0.n ?? 1, wd = this.wpn?.def ?? WEAPONS.spada;
    // a shot always reaches the foe it was aimed at, however far
    const tgt = this.aimTarget?.alive ? this.aimTarget : null;
    const s = tgt ? { ...s0, range: Math.max(s0.range ?? 230, Math.hypot(tgt.x - this.x, tgt.y - this.y) + 40) } : s0;
    if (tgt) this.face = Math.atan2(tgt.y - this.y, tgt.x - this.x); // keep tracking it through the move
    for (let i = 0; i < n; i++) {
      const off = n > 1 ? (i - (n - 1) / 2) * s.spread : (Math.random() - 0.5) * (s.spread * 0.3);
      const a = this.face + off;
      w.projectiles.push(new Shot(this.x + Math.cos(a) * 12, this.y + Math.sin(a) * 6, a, this.h, {
        ...s, dmg: h.dmg * w.game.stats.dmg, daze: h.daze, knock: h.knock, crit: h.crit, critChance: 0.12 + (wd.crit ?? 0),
        heavy: spec.heavy || h.impact, stop: h.stop, shake: h.shake, impact: h.impact, owner: this, mods: this.postureMods(w), hit: h, spec,
      }));
    }
    sfx(s.kind === "arrow" ? "shot" : "skill");
    w.kick(-Math.cos(this.face) * 2, -Math.sin(this.face) * 2);
  }

  /** Straight line from Wren to a foe free of walls, blocks and ground two steps higher? */
  inSight(w, e) {
    const lm = w.level.lightmap;
    if (!lm) return true;
    return lm.visible(this.x, this.y - 2, e.x, e.y - 2, w.level.lvl(Math.floor(this.x / T), Math.floor(this.y / T)));
  }

  // ------------------------------------------------------------ lock-on (semi-automatic aim)
  updateLock(w, inp, mode) {
    const wheel = inp.takeWheel();
    if (mode !== "move") { this.lock = null; return; }
    const ranged = !!(this.wpn?.def ?? WEAPONS.spada).ranged, far = ranged ? 1e9 : 240;
    const pick = (exclude) => w.nearestEnemy(this.x, this.y, far, (e) => !e.spawning && e !== exclude);
    if (this.lock && (!this.lock.alive || (!ranged && Math.hypot(this.lock.x - this.x, this.lock.y - this.y) > 320))) {
      // the target fell: hand the lock to the next one in reach
      this.lock = pick(this.lock);
    }
    if (inp.tap("lock")) {
      this.lock = this.lock ? null : pick();
      sfx("ui");
    }
    if (wheel && this.lock) {
      const near = w.enemies.filter((e) => e.alive && !e.spawning && (ranged || Math.hypot(e.x - this.x, e.y - this.y) < 260))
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
  /** The combo of the weapon in hand, as slotted in the Forge. */
  combo(w) {
    const { def, st } = equipped(w.game.save), ids = (st.combo ?? []).filter((id) => def.combo[id]);
    return (ids.length ? ids : [Object.keys(def.combo)[0]]).map((id) => def.combo[id]);
  }
  /** Swap to the second weapon. Mid-swing, the new weapon carries the combo on at once (the switch attack). */
  swapWeapon(w, aim) {
    const sv = w.game.save, e = sv.equip;
    if (!e?.alt || !sv.weapons[e.alt]) { w.callout("Nessuna seconda arma", "muted"); return; }
    [e.main, e.alt] = [e.alt, e.main];
    this.wpn = equipped(sv);
    this.comboIdx = 0;
    w.callout(this.wpn.def.name, "sigillo");
    w.decals.push(ringDecal(this.x, this.y, R.seal[5], 0.25, 22));
    sfx("swing", 0);
    w.game.persist();
    if (this.state === "attack" && !this.atk?.spec.skill) { this.state = "move"; this.beginAttack(w, aim); }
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
      if (this.state === "dash" && this.dashAge <= PERFECT_DODGE * (1 + (this.perfectBonus ?? 0)) && !att.dodged) { att.dodged = true; this.perfectDodge(w, src); return "dodge"; }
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
  /** The Bell of the Toll: a perfect dodge or parry heals. */
  perfectHeal(w) { const n = w.game.stats.perfectHeal; if (n) { this.hp = Math.min(this.maxHp, this.hp + n); w.number(this.x, this.y - 42, n, "heal", this.h); } }
  perfectDodge(w, src) {
    this.perfectHeal(w);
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
    this.perfectHeal(w);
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
  /** Wren's stance (hidden): it depends on the weapon in hand, and grows while she charges a blow. */
  poiseMax() { return (this.wpn?.def.poise ?? 18) * (this.state === "charge" ? 1.5 : 1) * (1 + (this.poiseBonus ?? 0)); }
  hurt(w, dmg, src) {
    if (this.shieldHits > 0) {
      // the Divine Shield takes the blow whole
      this.shieldHits--;
      sfx("parry"); w.shake(2); this.hurtIframes = 0.3;
      w.spawnFx(hitSpark, { x: this.x, y: this.y, palette: FXPAL.seal, height: 24 }, this.y + 2);
      if (!this.shieldHits) this.shieldFx?.fx.stop?.();
      return;
    }
    if (this.mantle) dmg = Math.max(1, Math.round(dmg * 0.6)); // the Aether Mantle takes the edge off
    // stance: in the middle of a blow (or a cast, or a charge) she takes the hit and carries on, while it holds
    const busy = this.state === "attack" || this.state === "charge";
    this.poiseT = 0;
    this.poise = (this.poise ?? this.poiseMax()) - dmg;
    if (busy && this.poise > 0 && this.hp - dmg > 0) {
      this.hp -= dmg;
      w.number(this.x, this.y - 40, dmg, "hurt", this.h);
      sfx("hurt"); w.shake(2); w.hitstop(0.03);
      w.game.rd.tint = 0.5;
      this.hurtIframes = 0.25;
      w.spawnFx(hitSpark, { x: this.x, y: this.y, palette: FXPAL.hex, height: 24 }, this.y + 2);
      return;
    }
    this.poise = this.poiseMax();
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
    setTimeout(() => { if (w.game.world === w && !w.game.coop?.downed()) w.game.playerDied(); }, 1500);
  }
  /** Back on her feet (co-op: a friend was still standing). */
  revive(w, x, y) {
    const m = w.level.move(x, y, 0, 0);
    this.x = m.x; this.y = m.y;
    this.state = "move"; this.alive = true;
    this.hp = Math.round(this.maxHp * 0.5);
    this.hurtIframes = 2;
    this.play([[0, P.IDLE]], 0, 0);
    w.snapCamera?.();
    w.spawnFx(healFx, { x: this.x, y: this.y, actor: actorFromPose(this.finalPose(), this.skin) }, this.y + 2, { follow: () => [this.x, this.y], dy: 2 });
  }
  heal(n, w) {
    this.hp = Math.min(this.maxHp, this.hp + n);
    w.number(this.x, this.y - 40, "+" + n, "n", this.h);
  }

  // ------------------------------------------------------------ drawing
  finalPose() {
    const q = this.currentPose();
    const { x, y, ...rest } = q;
    // the generic poses (idle, run, dash, casts) are keyed with a sword: put the weapon in hand instead, carried
    // the way that weapon is carried (a staff upright, a hammer on the shoulder, a bow low)
    const d = this.wpn?.def;
    if (d && rest.weapon === "sword" && d.rig !== "sword") {
      rest.weapon = d.rig;
      if (d.pose?.offWeapon) rest.offWeapon = d.pose.offWeapon;
      if (d.hold && this.state !== "attack" && this.state !== "charge") Object.assign(rest, d.hold);
    }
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
    this.lastFinal = q; // what the party sees of her
    this.lastPose = this.currentPose();
    const blink = this.hurtIframes > 0 && Math.floor(this.hurtIframes * 20) % 2 === 0;
    const behind = Math.sin(this.face) > -0.3;
    this.stepChains(q, w);
    if (behind) this.drawChains(rd, -4);
    const flashK = this.state === "guard" && this.guardT < PARRY_WINDOW ? 0.25 : 0;
    this.drawn = drawBody(rd, q, this.x, this.y, this.skin, { alpha: blink ? 0.45 : 1, outline: this.state === "guard" && this.guardT < PARRY_WINDOW ? C.sigillo : 0, outlineK: 0.6, flash: flashK });
    this.drawnAt = [Math.round(this.x), Math.round(this.y) - Math.round(this.h)];
    if (!behind) this.drawChains(rd, 6);
    if (this.state === "charge") {
      // the charge gathers at her feet: aether, then gold when it's full
      const lvl = this.chargeLvl, full = lvl === CHARGE_LEVELS.length - 1, col = full ? R.seal[5] : R.aether[5];
      const r = 8 + lvl * 4 + Math.sin(w.time * 20) * (full ? 1.5 : 0.5), n = 10 + lvl * 6;
      for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 - w.time * (4 + lvl * 3); rd.put(this.x + Math.cos(a) * r, this.y + Math.sin(a) * r * 0.35, col, 0.9); rd.light(this.x + Math.cos(a) * r, this.y + Math.sin(a) * r * 0.35, col, 0.6 + lvl * 0.2); }
    }
    if (this.mantle) {
      // the mantle: a slow shimmer of aether over her outline
      for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + w.time * 2, yy = this.y - 18 + Math.sin(w.time * 3 + i) * 14; rd.light(this.x + Math.cos(a) * 9, yy, R.aether[4], 0.45); }
    }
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
// what each kind of shot looks like in flight: pixelfx's projectile loops, in the aether palette for the staff
const AETHER = ["#03161a", "#073036", "#0b5258", "#11857f", "#1fbcaa", "#3ff0d8", "#9ffbee", "#ffffff"];
const SHOT_FX = {
  laser: { mod: laserBolt, o: { palette: AETHER, length: 22 } },
  disc: { mod: energyDisc, o: { palette: AETHER.slice(1), size: 6 } },
  plasma: { mod: plasmaShot, o: { palette: AETHER, size: 5 } },
  orb: { mod: arcaneOrb, o: { palette: AETHER }, lift: 52 },
  ice: { mod: iceLanceFx, o: { length: 26 } },
  arrow: { mod: arrowFx, o: {} },
};
/** Wren's shots: aether darts, discs, orbs and lances from the staff, arrows from the bow. */
class Shot {
  constructor(x, y, a, z, o) {
    Object.assign(this, { x, y, a, z, o, t: 0, dead: false, trail: [], hitSet: new Set(), life: (o.range ?? 230) / (o.speed ?? 360) });
    const v = SHOT_FX[o.vfx ?? (o.kind === "arrow" ? "arrow" : null)];
    if (v) { this.v = v; this.vfx = createFx(v.mod, { ...v.o, seed: (Math.random() * 99) | 0 }); }
  }
  update(dt, w) {
    const o = this.o;
    this.t += dt;
    this.vfx?.update(dt);
    this.trail.push([this.x, this.y]);
    if (this.trail.length > (o.kind === "beam" ? 14 : o.kind === "arrow" ? 3 : 7)) this.trail.shift();
    const blocked = sweepMove(this, Math.cos(this.a) * o.speed * dt, Math.sin(this.a) * o.speed * dt, w.level, this.z);
    if (blocked) { this.dead = true; wallSpark(w, this, o.kind === "arrow" ? FXPAL.seal : FXPAL.aether); return; }
    if (this.t > this.life) { this.dead = true; return; }
    const reach = 7 + (o.size ?? 1) * 4;
    for (const e of w.enemies) {
      if (!e.alive || e.spawning || this.hitSet.has(e)) continue;
      if (Math.hypot(e.x - this.x, e.y - this.y) > reach + e.r) continue;
      this.hitSet.add(e);
      this.strike(w, e, 1);
      if (o.blast) {
        // an exploding arrow: everyone near the first one it hits
        w.spawnFx(smallExplosion, { x: this.x, y: this.y, size: 0.4 }, this.y + 2);
        for (const f of w.enemies) if (f !== e && f.alive && !f.spawning && Math.hypot(f.x - this.x, f.y - this.y) < o.blast) this.strike(w, f, 0.6);
      }
      if (!o.pierce) { this.dead = true; return; }
    }
  }
  strike(w, e, k) {
    const o = this.o, m = o.mods ?? { dmg: 1, daze: 1, res: 1 };
    // the shot's damage was taken with the level already in; blow() adds posture, weapon and materials
    const b = o.owner ? o.owner.blow(w, o.dmg * k / w.game.stats.dmg, o.daze * k, o.crit, o.spec, m) : { dmg: Math.round(o.dmg * k), crit: !!o.crit, daze: o.daze * k };
    const { dmg, crit } = b;
    e.takeHit(w, { dmg, daze: b.daze, knock: o.knock ?? 70, dir: this.a, heavy: !!o.heavy, crit, from: o.owner });
    o.owner?.afterBlow(w, e, dmg);
    w.spawnFx(crit ? critHit : hitSpark, { x: e.x, y: e.y, flip: Math.cos(this.a) < 0, palette: o.kind === "arrow" ? FXPAL.seal : FXPAL.aether, height: 20 }, e.y + 2);
    o.owner?.landed(w, 1, o.hit ?? {}, m);
    w.addCombo();
    if (this.hitSet.size === 1) { w.hitstop(o.stop ?? 0.03); w.shake(o.shake ?? 1); sfx("hit", !!o.impact); }
    if (o.impact && this.hitSet.size === 1) { w.impact(e.x, e.y - 20, 0.08, C.osso); w.game.rd.aberr = 1.5; }
  }
  draw(rd) {
    const o = this.o, h = 18, c = Math.cos(this.a), sn = Math.sin(this.a);
    if (o.invisible) return;
    if (this.vfx) {
      const left = c < 0, fo = this.vfx.options;
      fo.x = this.x; fo.y = this.y - h + (this.v.lift ?? 0); fo.flip = left; fo.angle = left ? this.a + Math.PI : this.a;
      this.vfx.draw(rd.frame);
      rd.light(this.x, this.y - h, o.kind === "arrow" ? R.seal[4] : R.aether[5], 0.4);
      rd.shadow(this.x, this.y, 2, 1, 0.25);
      return;
    }
    if (o.kind === "arrow") {
      // shaft, fletching, a white head; a faint gold trail
      for (let i = -7; i <= 0; i++) rd.put(this.x + c * i, this.y - h + sn * i, i > -2 ? 0xffffffff : i < -5 ? R.seal[5] : 0xff3a5a8a);
      for (const [x, y] of this.trail) rd.light(x, y - h, R.seal[4], 0.25);
      rd.light(this.x, this.y - h, R.seal[5], 0.4);
      if ((o.size ?? 1) > 1) { const p = rd.p; p.reset(); p.place(0, 0); p.glow(this.x, this.y - h, 6, R.seal[5], 0.6); }
    } else {
      const big = (o.size ?? 1) + (o.kind === "orb" ? 1 : 0), col = R.aether[5], hot = R.aether[7];
      for (let i = 0; i < this.trail.length; i++) {
        const [x, y] = this.trail[i], k = (i + 1) / this.trail.length;
        rd.put(x, y - h, col, k * 0.9); rd.light(x, y - h, col, k * 0.45);
      }
      for (let j = -big; j <= big; j++) for (let i = -big; i <= big; i++) if (i * i + j * j <= big * big + 1) rd.put(this.x + i, this.y - h + j, i * i + j * j < big ? hot : col);
      const p = rd.p; p.reset(); p.place(0, 0);
      p.glow(this.x, this.y - h, 6 + big * 3, col, 0.7);
      if (o.kind === "beam") p.beam(this.x - c * 14, this.y - h - sn * 14, this.x, this.y - h, 2, C.osso);
    }
    rd.shadow(this.x, this.y, 2, 1, 0.25);
  }
}

class Lance {
  constructor(x, y, a, z = 0) {
    this.x = x; this.y = y; this.a = a; this.z = z; this.t = 0; this.hit = new Set(); this.dead = false; this.trail = [];
  }
  update(dt, w) {
    this.t += dt;
    const sp = 430;
    this.trail.push([this.x, this.y]);
    if (this.trail.length > 10) this.trail.shift();
    const blocked = sweepMove(this, Math.cos(this.a) * sp * dt, Math.sin(this.a) * sp * dt, w.level, this.z);
    if (blocked || this.t > 0.55) { this.dead = true; w.decals.push(ringDecal(this.x, this.y, R.aether[5], 0.3, 26)); if (blocked) wallSpark(w, this, FXPAL.aether); return; }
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
