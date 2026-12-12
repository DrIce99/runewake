// The spellbook. Spells are learned by reading scrolls (found in the house, the Well, the Arena), and memorized in
// a few slots of the grimoire (two, then one more every five levels, up to four): the memorized ones are cast with
// 1-4, for Etere, each with its own cooldown. Every spell is a pixelfx effect cast for real, with its damage on the
// effect's own beat.
import * as fireBreath from "../../vendor/pixelfx/fx/fire/fire-breath.js";
import * as blizzard from "../../vendor/pixelfx/fx/ice/blizzard-vortex.js";
import * as blackHole from "../../vendor/pixelfx/fx/shadow/black-hole.js";
import * as healFx from "../../vendor/pixelfx/fx/holy/heal.js";
import * as divineShield from "../../vendor/pixelfx/fx/holy/divine-shield.js";
import * as poisonCloud from "../../vendor/pixelfx/fx/nature/poison-cloud.js";
import * as tornadoFx from "../../vendor/pixelfx/fx/nature/tornado.js";
import * as icicleFall from "../../vendor/pixelfx/fx/ice/icicle-fall.js";
import * as tendrils from "../../vendor/pixelfx/fx/shadow/shadow-tendrils.js";
import * as rootSnare from "../../vendor/pixelfx/fx/nature/root-snare.js";
import * as sunburst from "../../vendor/pixelfx/fx/holy/sunburst.js";
import * as stormCloud from "../../vendor/pixelfx/fx/lightning/storm-cloud.js";
import * as zap from "../../vendor/pixelfx/fx/lightning/zap-hit.js";
import * as thrust from "../../vendor/pixelfx/fx/melee/thrust.js";
import { READY } from "../../vendor/pixelfx/core/index.js";
import * as P from "./poses.js";
import { actorFromPose } from "./world.js";
import { R } from "../palette.js";
import { sfx } from "../engine/audio.js";

export const SPELL_IDS = ["cura", "radici", "soffio", "gelo", "veleno", "tornado", "ghiaccioli", "scudo", "tentacoli", "tempesta", "buco", "sole"];
/** Grimoire slots by level: two, then one more at 5 and at 10. */
export const spellSlots = (level) => Math.min(4, 2 + Math.floor(level / 5));

// casting gestures (the attack system plays them; onFire runs when the gesture lands)
const RAISE = { ...READY, weapon: "sword", crouch: 2, fx: 4, fy: -44, sa: -1.57, bx: -4, by: -40, turn: 1 };
const PALM = { ...READY, weapon: "sword", crouch: 3, lean: 3, fx: 18, fy: -26, sa: 0.2, bx: 14, by: -26, turn: 1.1 };
const CAST_RAISE = { mod: null, track: [[-0.2, P.IDLE], [-0.04, RAISE, "out"], [0.3, RAISE], [0.55, P.IDLE]], times: [], start: -0.2, end: 0.55, cancel: 0.3, speed: 1, hits: [], skill: true };
const CAST_PALM = { mod: null, track: [[-0.18, P.IDLE], [-0.03, PALM, "out"], [0.35, PALM], [0.6, P.IDLE]], times: [], start: -0.18, end: 0.6, cancel: 0.3, speed: 1, hits: [], skill: true };
const CAST_THRUST = { mod: thrust, track: thrust.act.poses, times: [], start: -0.18, end: 0.5, cancel: 0.3, speed: 1.25, hits: [], skill: true };

const living = (w) => w.enemies.filter((e) => e.alive && !e.spawning);
function hurt(w, p, e, dmg, daze, knock, dir = Math.atan2(e.y - p.y, e.x - p.x)) {
  e.takeHit(w, { dmg: Math.max(1, Math.round(dmg * w.game.stats.dmg)), daze, knock, dir, heavy: false, crit: false, from: p });
  w.addCombo();
}
/** Where an aimed spell lands: on the nearest Hexborn in front (within range), else that far ahead. */
function target(p, w, aim, range = 140) {
  let best = null, bd = 1e9;
  for (const e of living(w)) {
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    let da = Math.atan2(e.y - p.y, e.x - p.x) - aim;
    while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2;
    if (d < range && Math.abs(da) < 0.9 && d < bd) { bd = d; best = e; }
  }
  if (best) return { x: best.x, y: best.y, e: best };
  const d = Math.min(range * 0.6, 90);
  return { x: p.x + Math.cos(aim) * d, y: p.y + Math.sin(aim) * d };
}
/** Repeat fn every `every` seconds for `dur` seconds (the ticks of an area spell). */
function ticks(w, dur, every, fn) { for (let t = every; t <= dur + 1e-6; t += every) w.later(t, fn); }
/** A looping effect, stopped after `life` seconds. */
function timed(w, rec, life) { w.later(life, () => rec.fx.stop?.()); return rec; }

export const SPELLS = {
  cura: { name: "Luce che cura", el: "luce", cost: 35, cd: 14, desc: "Una luce calda ti avvolge: recuperi un terzo della vita in poco più di un secondo.", found: "In casa, sullo scaffale",
    cast(p, w) {
      p.beginAttack(w, p.face, { ...CAST_RAISE, onFire: () => {
        w.spawnFx(healFx, { x: p.x, y: p.y, actor: actorFromPose(p.finalPose(), p.skin) }, p.y + 2, { follow: () => [p.x, p.y], dy: 2 });
        sfx("skill");
        const total = Math.round(p.maxHp * 0.33);
        ticks(w, 1.2, 0.2, () => { if (p.alive) { const h = Math.round(total / 6); p.hp = Math.min(p.maxHp, p.hp + h); w.number(p.x, p.y - 42, h, "heal", p.h); } });
      } });
    } },
  radici: { name: "Radici", el: "natura", cost: 20, cd: 7, desc: "Le radici afferrano il nemico più vicino davanti a te: rallentato a lungo e mezzo stordito.", found: "Nel Pozzo",
    cast(p, w, aim) {
      p.beginAttack(w, aim, { ...CAST_PALM, onFire: () => {
        const t = target(p, w, aim, 160);
        w.spawnFx(rootSnare, { x: t.x, y: t.y }, t.y + 2);
        sfx("skill");
        w.later(0.35, () => { if (t.e?.alive) { hurt(w, p, t.e, 10, 45, 0); t.e.slowT = Math.max(t.e.slowT, 3.5); } });
      } });
    } },
  soffio: { name: "Soffio del drago", el: "fuoco", cost: 25, cd: 6, desc: "Un fiume di fuoco davanti a te per quasi un secondo: brucia tutto ciò che tocca.", found: "Nel Pozzo",
    cast(p, w, aim) {
      p.beginAttack(w, aim, { ...CAST_PALM, end: 1.1, onFire: () => {
        timed(w, w.aimedFx(fireBreath, p.x, p.y, aim, {}, 26), 0.9);
        sfx("ult");
        ticks(w, 0.9, 0.15, () => { for (const e of living(w)) if (inCone(p, e, aim, 0.45, 110)) hurt(w, p, e, 5, 4, 30, aim); });
      } });
    } },
  gelo: { name: "Vortice di gelo", el: "ghiaccio", cost: 30, cd: 8, desc: "Una tormenta che gira sul bersaglio per due secondi: ferisce e rallenta chi ci sta dentro.", found: "Nel Pozzo",
    cast(p, w, aim) {
      p.beginAttack(w, aim, { ...CAST_PALM, onFire: () => {
        const t = target(p, w, aim);
        timed(w, w.spawnFx(blizzard, { x: t.x, y: t.y, height: 60 }, t.y + 4), 2);
        sfx("skill");
        ticks(w, 2, 0.25, () => { for (const e of living(w)) if (Math.hypot(e.x - t.x, (e.y - t.y) * 1.3) < 40) { hurt(w, p, e, 4, 3, 0); e.slowT = Math.max(e.slowT, 0.6); } });
      } });
    } },
  veleno: { name: "Nube tossica", el: "veleno", cost: 25, cd: 10, desc: "Una nube che resta lì quattro secondi e logora chiunque ci entri.", found: "Nel Pozzo",
    cast(p, w, aim) {
      p.beginAttack(w, aim, { ...CAST_PALM, onFire: () => {
        const t = target(p, w, aim);
        timed(w, w.spawnFx(poisonCloud, { x: t.x, y: t.y, spread: 0.6 }, t.y + 4), 4);
        sfx("skill");
        ticks(w, 4, 0.4, () => { for (const e of living(w)) if (Math.hypot(e.x - t.x, (e.y - t.y) * 1.3) < 42) hurt(w, p, e, 3, 2, 0); });
      } });
    } },
  tornado: { name: "Tornado", el: "vento", cost: 30, cd: 9, desc: "Un tornado parte da te e avanza: colpisce e trascina chi incontra.", found: "Nell'Arena",
    cast(p, w, aim) {
      p.beginAttack(w, aim, { ...CAST_PALM, onFire: () => {
        const sx = p.x + Math.cos(aim) * 16, sy = p.y + Math.sin(aim) * 16, hit = new Set();
        const rec = timed(w, w.spawnFx(tornadoFx, { x: sx, y: sy, height: 70 }, sy + 4), 1.6);
        sfx("skill");
        let t = 0;
        ticks(w, 1.6, 0.05, () => {
          t += 0.05;
          const x = sx + Math.cos(aim) * 110 * t, y = sy + Math.sin(aim) * 110 * t;
          rec.fx.options.x = x; rec.fx.options.y = y; rec.sortY = y + 4;
          for (const e of living(w)) {
            const d = Math.hypot(e.x - x, (e.y - y) * 1.3);
            if (d < 26) { e.vx += (x - e.x) * 2 + Math.cos(aim) * 40; e.vy += (y - e.y) * 2 + Math.sin(aim) * 40; if (!hit.has(e)) { hit.add(e); hurt(w, p, e, 14, 18, 60, aim); } }
          }
        });
      } });
    } },
  ghiaccioli: { name: "Pioggia di ghiaccioli", el: "ghiaccio", cost: 30, cd: 9, desc: "Ghiaccioli cadono dal cielo sul bersaglio, uno dopo l'altro.", found: "Nel Pozzo",
    cast(p, w, aim) {
      p.beginAttack(w, aim, { ...CAST_RAISE, onFire: () => {
        const t = target(p, w, aim);
        w.spawnFx(icicleFall, { x: t.x, y: t.y }, t.y + 4);
        sfx("skill");
        for (const at of [0.7, 1.0, 1.3, 1.6, 1.9]) w.later(at, () => { w.shake(1); for (const e of living(w)) if (Math.hypot(e.x - t.x, (e.y - t.y) * 1.3) < 36) hurt(w, p, e, 8, 6, 20); });
      } });
    } },
  scudo: { name: "Scudo divino", el: "luce", cost: 30, cd: 15, desc: "Una cupola d'oro ti protegge per sei secondi: assorbe i prossimi tre colpi.", found: "Nell'Arena",
    cast(p, w) {
      p.beginAttack(w, p.face, { ...CAST_RAISE, onFire: () => {
        p.shieldHits = 3;
        p.shieldFx?.fx.stop?.();
        p.shieldFx = timed(w, w.spawnFx(divineShield, { x: p.x, y: p.y, radius: 22 }, p.y + 6, { follow: () => [p.x, p.y], dy: 6 }), 6);
        w.later(6, () => { p.shieldHits = 0; });
        sfx("parry");
      } });
    } },
  tentacoli: { name: "Tentacoli d'ombra", el: "ombra", cost: 35, cd: 12, desc: "L'ombra sotto di te afferra tutti quelli vicini: stordimento alto e passi pesanti.", found: "Nel Pozzo, piani profondi",
    cast(p, w) {
      p.beginAttack(w, p.face, { ...CAST_RAISE, onFire: () => {
        w.spawnFx(tendrils, { x: p.x, y: p.y }, p.y + 3);
        sfx("ult");
        w.later(0.5, () => { for (const e of living(w)) if (Math.hypot(e.x - p.x, (e.y - p.y) * 1.3) < 74) { hurt(w, p, e, 12, 60, 0); e.slowT = Math.max(e.slowT, 2.5); } });
      } });
    } },
  tempesta: { name: "Nube di tempesta", el: "fulmine", cost: 40, cd: 12, desc: "Una nube nera sul bersaglio: per tre secondi i fulmini cadono sui nemici lì sotto.", found: "Nell'Arena",
    cast(p, w, aim) {
      p.beginAttack(w, aim, { ...CAST_RAISE, onFire: () => {
        const t = target(p, w, aim);
        timed(w, w.spawnFx(stormCloud, { x: t.x, y: t.y + 40 }, t.y + 40), 3);
        sfx("skill");
        ticks(w, 3, 0.5, () => {
          const near = living(w).filter((e) => Math.hypot(e.x - t.x, (e.y - t.y) * 1.3) < 74);
          const e = near[Math.floor(Math.random() * near.length)];
          if (!e) return;
          w.spawnFx(zap, { x: e.x, y: e.y }, e.y + 2);
          w.impact(e.x, e.y - 30, 0.04, R.aether[6]); sfx("hit", true);
          hurt(w, p, e, 12, 14, 30);
        });
      } });
    } },
  buco: { name: "Buco nero", el: "vuoto", cost: 40, cd: 12, desc: "Uno squarcio nel mondo risucchia i nemici vicini per due secondi, poi si richiude con un colpo.", found: "Nel Pozzo, piani profondi",
    cast(p, w, aim) {
      p.beginAttack(w, aim, { ...CAST_PALM, onFire: () => {
        const t = target(p, w, aim);
        timed(w, w.spawnFx(blackHole, { x: t.x, y: t.y - 10 }, t.y + 4), 2.2);
        sfx("ult");
        ticks(w, 2, 0.1, () => { for (const e of living(w)) { const d = Math.hypot(e.x - t.x, e.y - t.y); if (d < 90 && d > 4) { e.vx += (t.x - e.x) / d * 34; e.vy += (t.y - e.y) / d * 34; } } });
        ticks(w, 2, 0.4, () => { for (const e of living(w)) if (Math.hypot(e.x - t.x, e.y - t.y) < 40) hurt(w, p, e, 3, 4, 0); });
        w.later(2.1, () => { w.shake(6); for (const e of living(w)) if (Math.hypot(e.x - t.x, e.y - t.y) < 50) hurt(w, p, e, 22, 30, 200); });
      } });
    } },
  sole: { name: "Sole nascente", el: "luce", cost: 45, cd: 16, desc: "Diventi un piccolo sole per un secondo e mezzo: bruci chi ti sta intorno e ti curi a ogni raggio.", found: "Nel Pozzo, piani profondi",
    cast(p, w) {
      p.beginAttack(w, p.face, { ...CAST_RAISE, onFire: () => {
        timed(w, w.spawnFx(sunburst, { x: p.x, y: p.y - 20 }, p.y + 2, { follow: () => [p.x, p.y - 20], dy: 22 }), 1.6);
        sfx("ult");
        ticks(w, 1.5, 0.25, () => {
          let n = 0;
          for (const e of living(w)) if (Math.hypot(e.x - p.x, (e.y - p.y) * 1.3) < 66) { hurt(w, p, e, 6, 5, 20); n++; }
          if (n) { p.hp = Math.min(p.maxHp, p.hp + n); }
        });
      } });
    } },
};
function inCone(p, e, aim, cone, max) {
  let da = Math.atan2(e.y - p.y, e.x - p.x) - aim;
  while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2;
  return Math.hypot(e.x - p.x, e.y - p.y) < max && Math.abs(da) < cone;
}

/** The save's spellbook (created on demand): known spells and the memorized slots. */
export function book(save) {
  save.spells ??= { known: [], slots: [null, null, null, null] };
  return save.spells;
}
/** Learn a spell from a scroll. Returns false if it was already known. */
export function learn(save, id) {
  const b = book(save);
  if (b.known.includes(id)) return false;
  b.known.push(id);
  const n = spellSlots(save.level ?? 1), free = b.slots.slice(0, n).indexOf(null);
  if (free !== -1) b.slots[free] = id; // straight into a free slot: ready to use
  return true;
}
/** The spell in slot i if it can be cast now (slot open, memorized, off cooldown, Etere enough); else says why. */
export function readySpell(p, w, i) {
  const sv = w.game.save, b = book(sv), id = b.slots[i];
  if (i >= spellSlots(sv.level) || !id) { w.callout("Nessun incantesimo memorizzato", "muted"); return null; }
  const s = SPELLS[id];
  p.spellCd ??= {};
  if ((p.spellCd[id] ?? 0) > 0) { w.callout(`${s.name}: ${Math.ceil(p.spellCd[id])} s`, "muted"); return null; }
  if (p.aether < s.cost) { w.callout("Etere insufficiente", "muted"); return null; }
  return id;
}
/** Cast the spell memorized in slot i (0-3), if it's ready. */
export function castSpell(p, w, i, aim) {
  const id = readySpell(p, w, i);
  if (!id) return false;
  const s = SPELLS[id];
  p.aether -= s.cost;
  p.spellCd[id] = s.cd;
  s.cast(p, w, aim);
  return true;
}
