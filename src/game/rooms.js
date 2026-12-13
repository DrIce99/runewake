// The Pozzo's rooms beyond the fights, Soul Knight style: a shop, a forge, teleport pads, a treasure chest,
// a shrine with blessings for the run, and a challenge altar. Plus what makes the fights differ from each other:
// room shapes (round, cross, a raised dais, rubble), spike traps, and encounters (waves, an elite, a swarm).
import { createFx } from "../../vendor/pixelfx/core/index.js";
import * as chestOpen from "../../vendor/pixelfx/fx/pickups/chest-open.js";
import * as lootBeam from "../../vendor/pixelfx/fx/pickups/loot-beam.js";
import * as potionFx from "../../vendor/pixelfx/fx/pickups/potion.js";
import * as heartFx from "../../vendor/pixelfx/fx/pickups/heart-pickup.js";
import * as shardFx from "../../vendor/pixelfx/fx/pickups/crystal-shard.js";
import * as coinFx from "../../vendor/pixelfx/fx/ui/coin-collect.js";
import * as haloFx from "../../vendor/pixelfx/fx/holy/halo.js";
import * as blessFx from "../../vendor/pixelfx/fx/holy/blessing.js";
import * as spawnPortal from "../../vendor/pixelfx/fx/spawn/spawn-portal.js";
import * as respawnBeam from "../../vendor/pixelfx/fx/spawn/respawn-beam.js";
import * as rageFx from "../../vendor/pixelfx/fx/status/rage.js";
import * as hasteFx from "../../vendor/pixelfx/fx/status/haste.js";
import * as runeCircle from "../../vendor/pixelfx/fx/arcane/rune-circle.js";
import * as blinkOut from "../../vendor/pixelfx/fx/arcane/blink-out.js";
import { C, R, RAMPS } from "../palette.js";
import { bayer } from "../engine/renderer.js";
import { K, T } from "../engine/level.js";
import { drawBox } from "./props.js";
import { sfx } from "../engine/audio.js";
import { MaterialPickup, ScrollPickup, WeaponPickup, Pickup } from "./pickups.js";
import { rollMaterial, MATERIALS } from "./materials.js";
import { SPELL_IDS } from "./spells.js";
import { WEAPON_MAX, equipped } from "./weapons.js";
import { actorFromPose } from "./world.js";

const S = R.stone;

// ------------------------------------------------------------------ the run
/** Blessings and forge work last until Wren leaves the Pozzo: game.run.mods is merged into her stats. */
export function startRun(game) { game.run = { mods: {}, blessings: [] }; game.refreshStats?.(); }
export function runMod(game, mods) {
  game.run ??= { mods: {}, blessings: [] };
  for (const [k, v] of Object.entries(mods)) game.run.mods[k] = (game.run.mods[k] ?? 0) + v;
  game.refreshStats?.(); // also gives Wren the extra maximum life
}

export const BLESSINGS = {
  furia: { name: "Furia", desc: "+20% danno.", mods: { dmg: 0.2 } },
  vigore: { name: "Vigore", desc: "+40 vita massima e 0.6 vita al secondo.", mods: { hp: 40, regen: 0.6 } },
  vetro: { name: "Lama di vetro", desc: "+12% critico e +30% danno critico.", mods: { critRate: 0.12, critDmg: 0.3 } },
  tempesta: { name: "Occhio della tempesta", desc: "+50% Etere e Flusso dai colpi.", mods: { aether: 0.5, flux: 0.5 } },
  pietra: { name: "Pelle di pietra", desc: "+80% stance e finestra perfetta più ampia.", mods: { poise: 0.8, perfect: 0.3 } },
  sanguisuga: { name: "Sanguisuga", desc: "Ogni colpo ti ridà il 4% del danno.", mods: { leech: 0.04 } },
  brace: { name: "Brace viva", desc: "I colpi incendiano: 5 danni al secondo.", mods: { burn: 5 } },
  rintocco: { name: "Rintocco", desc: "Una schivata o una parata perfetta cura 8.", mods: { perfectHeal: 8 } },
  vento: { name: "Passo del vento", desc: "+15% corsa e daze +25%.", mods: { sprint: 0.15, daze: 0.25 } },
};

// ------------------------------------------------------------------ planning
export const SPECIAL = {
  shop: { title: "Bottega di Ossidiana", sub: "Si paga in frammenti", light: R.seal[4], mark: "#f2b63d" },
  forge: { title: "Forgia sommersa", sub: "Tempra l'arma, affila la lama", light: R.seal[3], mark: "#ff9a3d" },
  tele: { title: "Cerchio di teletrasporto", sub: "Collega le stanze che hai visto", light: R.aether[4], mark: "#3ff0d8" },
  treasure: { title: "Stanza del tesoro", sub: "", light: R.seal[5], mark: "#ffd97a" },
  shrine: { title: "Santuario", sub: "Una benedizione fino alla risalita", light: R.aether[6], mark: "#9ffbee" },
  challenge: { title: "Altare della sfida", sub: "Un'élite in cambio di un premio", light: R.hex[4], mark: "#ff3d7f" },
};

/**
 * Give every room a role. start and stairs stay; the rest become special rooms (preferably dead ends: you go
 * there on purpose) or fights with a shape, maybe traps, and an encounter.
 */
export function planFloor(rooms, start, far, floor, R0, links, key) {
  const deg = new Map();
  for (const [a, b] of links) { deg.set(a, (deg.get(a) ?? 0) + 1); deg.set(b, (deg.get(b) ?? 0) + 1); }
  const cands = rooms.filter((r) => r !== start && r !== far).sort((a, b) => (deg.get(key(a.cell.gx, a.cell.gy)) ?? 0) - (deg.get(key(b.cell.gx, b.cell.gy)) ?? 0) || R0.next() - 0.5);
  const kinds = ["shop", "treasure"];
  if (R0.next() < 0.7) kinds.push("forge");
  if (rooms.length >= 13) kinds.push("tele");
  if (R0.next() < 0.6) kinds.push("shrine");
  if (floor >= 2 && R0.next() < 0.7) kinds.push("challenge");
  const maxSpecial = Math.max(2, Math.floor(rooms.length * 0.4));
  kinds.length = Math.min(kinds.length, maxSpecial);
  // the dead ends first; shuffle among equals so the same kind doesn't always sit in the same corner
  kinds.forEach((k, i) => { const r = cands[i]; if (r) r.kind = k; });
  for (const r of rooms) {
    r.kind ??= r === start ? "start" : "fight";
    if (r.kind !== "fight") continue;
    const w = r.x1 - r.x0 + 1, h = r.y1 - r.y0 + 1, roll = R0.next();
    r.shape = w >= 18 && h >= 14 && roll < 0.22 ? "dais" : roll < 0.42 ? "round" : roll < 0.6 && w >= 16 && h >= 12 ? "cross" : roll < 0.75 ? "rubble" : "rect";
    const e = R0.next();
    r.enc = r.stairs ? "normal" : floor >= 2 && e < 0.18 ? "elite" : floor >= 2 && e < 0.38 ? "waves" : e < 0.52 ? "swarm" : "normal";
    if (floor >= 2 && !r.stairs && (r.shape === "rect" || r.shape === "rubble") && R0.next() < 0.45) r.traps = true;
  }
}

/** Carve the room's shape into the grid (before the walls are raised). */
export function shapeRoom(g, r, R0) {
  const w = r.x1 - r.x0 + 1, h = r.y1 - r.y0 + 1, cx = (r.x0 + r.x1 + 1) / 2, cy = (r.y0 + r.y1 + 1) / 2;
  if (r.shape === "round") {
    // an oval hall: the bounding box's corners go back to rock
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++)
      if (((x + 0.5 - cx) / (w / 2)) ** 2 + ((y + 0.5 - cy) / (h / 2)) ** 2 > 1.02) g.set(x, y, K.VOID);
  } else if (r.shape === "cross") {
    const qx = Math.floor(w / 4), qy = Math.floor(h / 4);
    for (const [ax, ay] of [[r.x0, r.y0], [r.x1 - qx + 1, r.y0], [r.x0, r.y1 - qy + 1], [r.x1 - qx + 1, r.y1 - qy + 1]]) g.rect(ax, ay, ax + qx - 1, ay + qy - 1, K.VOID);
  } else if (r.shape === "dais") {
    // a raised platform in the middle, one step up, with a flight on its south face: high ground to fight for
    const dx0 = r.cx - 5, dx1 = r.cx + 5, dy0 = r.cy - 3, dy1 = r.cy + 2;
    g.raise(dx0, dy0, dx1, dy1, 1);
    g.stairs(r.cx - 1, r.cx + 1, dy1 + 1, 0, 1);
    r.dais = [dx0, dy0, dx1, dy1];
  } else if (r.shape === "rubble") {
    // fallen masonry: low blocks you fight around
    const n = 3 + R0.int(0, 3);
    for (let i = 0; i < n; i++) {
      const bw = R0.int(1, 3), bh = R0.int(1, 2), x = R0.int(r.x0 + 3, r.x1 - 3 - bw), y = R0.int(r.y0 + 3, r.y1 - 3 - bh);
      if (Math.abs(x - r.cx) < 3 && Math.abs(y - r.cy) < 3) continue;
      g.rect(x, y, x + bw - 1, y + bh - 1, K.BLOCK, R0.int(10, 18));
    }
  }
}

/** Spike rows across a fight room: they bite every couple of seconds while the room is sealed. */
export function layTraps(g, r, R0) {
  if (!r.traps) return;
  r.spikes = [];
  const rows = R0.int(1, 2);
  for (let k = 0; k < rows; k++) {
    const y = k === 0 ? r.cy - 3 : r.cy + 3, len = R0.int(5, 9), x0 = r.cx - (len >> 1) + R0.int(-3, 3);
    for (let x = x0; x < x0 + len; x++) if (g.get(x, y) === K.FLOOR) r.spikes.push([x, y, k * 0.9 + (x - x0) * 0.04]);
  }
}

// ------------------------------------------------------------------ elites
/** Make a foe an elite: tougher, harder hitting, gold-rimmed, raging; it always drops a material. */
export function makeElite(e, w) {
  e.elite = true;
  e.T = { ...e.T, name: `${e.T.name} élite`, poise: e.T.poise * 2.2, dazeMax: e.T.dazeMax * 1.7, xp: e.T.xp * 3 };
  e.hp = e.maxHp = Math.round(e.maxHp * 2.4);
  e.dmgScale *= 1.3;
  e.rageFx = w.spawnFx(rageFx, { x: e.x, y: e.y, palette: RAMPS.seal }, e.y + 3, { follow: () => [e.x, e.y], dy: 3 });
  return e;
}

// ------------------------------------------------------------------ the special rooms
const price = (base, floor) => Math.round(base * (1 + (floor - 1) * 0.15));
const pay = (game, n) => { if (game.save.shards < n) { game.ui.callout(`Servono ${n} frammenti (ne hai ${game.save.shards})`, "hex"); sfx("guardBreak"); return false; } game.save.shards -= n; game.persist(); sfx("confirm"); return true; };
const coin = (w, x, y) => w.spawnFx(coinFx, { x, y: y - 14, palette: RAMPS.seal }, y + 1);

/** A stone pedestal with something hovering over it. */
function pedestal(x, y, item) {
  const top = { front: S[5], edge: S[6], lip: S[8], base: S[3], top: S[7], rim: S[9] };
  return {
    x, y, solid: true, r: 6, item, sold: false,
    update(dt) { if (this.item && !this.sold) { this.item.update?.(dt); } },
    draw(rd, w) {
      drawBox(rd, x, y, 12, 5, 10, top);
      if (this.sold || !this.item) return;
      this.item.draw(rd, w, x, y - 16 + Math.sin(w.time * 2.6 + x) * 1.5);
    },
  };
}
const fxItem = (mod, palette) => {
  const fx = createFx(mod, { x: 0, y: 0, palette, seed: 3 });
  return { update: (dt) => fx.update(dt), draw: (rd, w, x, y) => { fx.options.x = x; fx.options.y = y + 14; fx.draw(rd.frame); } };
};
const scrollItem = { draw(rd, w, x, y) { for (let i = -4; i <= 4; i++) for (let j = -1; j <= 1; j++) rd.put(x + i, y + j, Math.abs(i) === 4 ? 0xff38272b : j === -1 ? 0xffd8e6ef : j === 1 ? 0xff8ab6c9 : 0xffb8d4e3); rd.put(x, y, 0xff3db6f2); } };

/**
 * Props and interactables for a special room. ctx: { game, scene, floor, R0, pads } (pads collects the teleport
 * pads of the floor: the start room's, the stairs room's and the teleport room's).
 */
export function furnish(r, ctx) {
  const { game, floor, R0 } = ctx, X = r.cx * T + 8, Y = r.cy * T + 8, props = [], inter = [];
  const sp = SPECIAL[r.kind];
  if (r.kind === "shop") {
    const known = game.save.spells?.known ?? [], unknownSpell = SPELL_IDS.filter((id) => !known.includes(id));
    const wares = [
      { name: "Cuore di cristallo", price: price(10, floor), item: fxItem(heartFx, RAMPS.hex), buy: (w) => { const p = w.player; const n = Math.round(p.maxHp * 0.5); p.hp = Math.min(p.maxHp, p.hp + n); w.number(p.x, p.y - 42, n, "heal", p.h); } },
      { name: "Fiala d'etere", price: price(12, floor), item: fxItem(potionFx, RAMPS.aether), buy: (w) => { const p = w.player; p.aether = 100; p.flux = Math.max(p.flux ?? 0, 100); w.callout("Etere al massimo", "etere"); } },
      { name: "Materiale", price: price(28, floor), item: fxItem(shardFx, RAMPS.seal), buy: (w, x, y) => { const id = rollMaterial(game.save, 0.2); w.pickups.push(new MaterialPickup(id, MATERIALS[id].rarity, x, y + 16)); } },
      unknownSpell.length && { name: "Pergamena", price: price(22, floor), item: scrollItem, buy: (w, x, y) => w.pickups.push(new ScrollPickup(unknownSpell[R0.int(0, unknownSpell.length - 1)], x, y + 16)) },
    ].filter(Boolean);
    const pick = wares.length > 3 ? [wares[0], wares[R0.int(1, 2)], wares[3]] : wares.slice(0, 3);
    pick.forEach((ware, i) => {
      const x = X + (i - 1) * 40, y = Y - 6, ped = pedestal(x, y, ware.item);
      props.push(ped);
      const it = { x, y: y + 12, r: 18, mark: sp.mark, label: `Compra ${ware.name}: ${ware.price} frammenti`, action: (g) => {
        if (ped.sold || !pay(g, ware.price)) return;
        ped.sold = true; it.label = null; it.r = 0;
        coin(g.world, x, y); ware.buy(g.world, x, y);
      } };
      inter.push(it);
    });
    // the merchant: a hooded figure behind the counter (a townsperson-like slab, unnamed)
    props.push({ x: X, y: Y - 40, solid: true, r: 8, draw(rd, w) {
      const by = Y - 40;
      // a counter, and behind it a hooded merchant: a dark slab with a cowl and two gold eyes
      drawBox(rd, X, by, 14, 5, 30, { front: R.wood[2], edge: R.wood[3], lip: R.wood[4], base: R.wood[1], top: R.wood[3], rim: R.wood[4] });
      for (let j = 0; j < 9; j++) for (let i = -5 + (j >> 2); i <= 5 - (j >> 2); i++) rd.put(X + i, by - 34 - j, j < 2 ? S[6] : S[4]);
      const blink = (w.time % 4) > 3.85;
      if (!blink) { rd.put(X - 2, by - 26, C.sigillo); rd.put(X + 2, by - 26, C.sigillo); rd.light(X, by - 26, C.sigillo, 0.4); }
      drawBox(rd, X, by + 14, 46, 6, 12, { front: R.wood[3], edge: R.wood[4], lip: R.seal[3], base: R.wood[1], top: R.wood[4], rim: R.wood[5] });
    } });
  } else if (r.kind === "forge") {
    const used = new Set();
    const anvil = { x: X, y: Y, solid: true, r: 10, draw(rd, w) {
      drawBox(rd, X, Y, 22, 7, 12, { front: S[4], edge: S[5], lip: S[7], base: S[2], top: S[6], rim: S[8] });
      const glow = 0.5 + Math.sin(w.time * 3) * 0.2;
      for (let i = -8; i <= 8; i++) { rd.put(X + i, Y - 19, R.seal[4], glow); rd.light(X + i, Y - 19, R.seal[4], 0.3 * glow); }
    } };
    props.push(anvil);
    inter.push({ x: X, y: Y + 12, r: 26, mark: sp.mark, label: "Usa la forgia", action: (g) => {
      const e = equipped(g.save), st = e.st;
      g.ui.choice(sp.title, `Frammenti: ${g.save.shards}. Ogni lavoro si fa una volta sola.`, [
        { label: `Tempra ${e.def.name}`, meta: `${price(24, floor)} frammenti`, desc: st.level >= WEAPON_MAX ? "L'arma è già al massimo." : `Un livello all'arma in mano (ora ${st.level}).`, disabled: used.has("t") || st.level >= WEAPON_MAX,
          pick: () => { if (!pay(g, price(24, floor))) return; used.add("t"); st.xp = 0; st.level++; g.persist(); g.ui.banner(`${e.def.name}: livello ${st.level}`, "Temprata alla forgia sommersa"); } },
        { label: "Affila", meta: `${price(16, floor)} frammenti`, desc: "+12% danno fino alla risalita.", disabled: used.has("a"),
          pick: () => { if (!pay(g, price(16, floor))) return; used.add("a"); runMod(g, { dmg: 0.12 }); g.ui.callout("+12% danno", "sigillo"); } },
        { label: "Rinforza", meta: `${price(16, floor)} frammenti`, desc: "+30 vita massima fino alla risalita.", disabled: used.has("r"),
          pick: () => { if (!pay(g, price(16, floor))) return; used.add("r"); runMod(g, { hp: 30 }); g.ui.callout("+30 vita massima", "sigillo"); } },
      ]);
    } });
    ctx.extraLights.push({ x: X, y: Y - 18, r: 90, c: R.seal[3], k: 0.6 });
  } else if (r.kind === "treasure") {
    const chest = { x: X, y: Y, solid: true, r: 9, open: false, fx: null,
      update(dt) { this.fx?.update(dt); },
      draw(rd, w) {
        if (this.fx && !this.fx.done()) { this.fx.draw(rd.frame); return; }
        const gold = { front: R.wood[3], edge: R.wood[4], lip: R.seal[4], base: R.wood[1], top: this.open ? R.wood[1] : R.wood[4], rim: R.seal[3] };
        drawBox(rd, X, Y, 18, 7, 10, gold);
        if (!this.open) { rd.put(X, Y - 6, C.sigillo); rd.put(X, Y - 5, R.seal[2]); for (let j = 0; j < 30; j += 3) rd.light(X, Y - 12 - j, R.seal[5], 0.12); }
      } };
    props.push(chest);
    const it = { x: X, y: Y + 12, r: 24, mark: sp.mark, label: "Apri lo scrigno", action: (g) => {
      if (chest.open) return;
      chest.open = true; it.label = null; it.r = 0;
      const w = g.world;
      chest.fx = createFx(chestOpen, { x: X, y: Y + 2, palette: RAMPS.seal, seed: floor });
      sfx("wave");
      setTimeout(() => {
        if (g.world !== w) return;
        const id = rollMaterial(g.save, 0.35);
        w.pickups.push(new MaterialPickup(id, MATERIALS[id].rarity, X - 14, Y + 22));
        for (let i = 0; i < 6 + floor; i++) w.pickups.push(new Pickup("shard", X, Y + 14));
        if (R0.next() < 0.35) { const ids = SPELL_IDS.filter((s) => !(g.save.spells?.known ?? []).includes(s)); if (ids.length) w.pickups.push(new ScrollPickup(ids[R0.int(0, ids.length - 1)], X + 14, Y + 22)); }
      }, 1400);
    } };
    inter.push(it);
  } else if (r.kind === "shrine") {
    const halo = createFx(haloFx, { x: X, y: Y - 30, palette: RAMPS.aether, seed: 2, actor: null });
    let taken = false;
    props.push({ x: X, y: Y, solid: true, r: 9, update(dt) { halo.update(dt); }, draw(rd, w) {
      // a tall statue: plinth and a robed figure with a glowing face
      drawBox(rd, X, Y, 20, 6, 8, { front: S[5], edge: S[6], lip: S[8], base: S[3], top: S[7], rim: S[9] });
      drawBox(rd, X, Y - 14, 10, 4, 30, { front: S[7], edge: S[8], lip: S[9], base: S[6], top: S[9], rim: S[10] });
      if (!taken) { for (let j = 0; j < 40; j++) rd.light(X, Y - 50 - j, R.aether[5], 0.15 * (1 - j / 40)); }
      rd.put(X - 1, Y - 44, taken ? S[5] : R.aether[6]); rd.put(X + 1, Y - 44, taken ? S[5] : R.aether[6]);
      if (!taken) { halo.options.x = X; halo.options.y = Y - 40; halo.draw(rd.frame); }
    } });
    const offer = Object.keys(BLESSINGS).filter((id) => !game.run?.blessings?.includes(id));
    const three = []; while (three.length < 3 && offer.length) three.push(offer.splice(R0.int(0, offer.length - 1), 1)[0]);
    const it = { x: X, y: Y + 12, r: 26, mark: sp.mark, label: "Prega al santuario", action: (g) => {
      if (taken) return;
      g.ui.choice(sp.title, "Scegli una benedizione: resta con te finché non risali in città.", three.map((id) => ({
        label: BLESSINGS[id].name, desc: BLESSINGS[id].desc,
        pick: () => {
          taken = true; it.label = null; it.r = 0;
          g.run.blessings.push(id); runMod(g, BLESSINGS[id].mods);
          const p = g.world.player;
          g.world.spawnFx(blessFx, { x: p.x, y: p.y, palette: RAMPS.aether, actor: actorFromPose(p.finalPose(), p.skin) }, p.y + 2, { follow: () => [p.x, p.y], dy: 2, real: true, life: 3 });
          sfx("wave"); g.ui.banner(BLESSINGS[id].name, BLESSINGS[id].desc);
        },
      })));
    } };
    inter.push(it);
  } else if (r.kind === "challenge") {
    const circle = createFx(runeCircle, { x: X, y: Y, palette: RAMPS.hex, seed: 5 });
    props.push({ x: X, y: Y - 1, solid: false, r: 0, update(dt) { if (r.chal !== "done") circle.update(dt); }, draw(rd, w) {
      if (r.chal !== "done") { rd.flat(w.zAt(X, Y)); circle.draw(rd.frame); rd.anchor(Y - 1, w.zAt(X, Y)); }
      drawBox(rd, X, Y - 2, 10, 4, 14, { front: S[3], edge: S[4], lip: R.hex[3], base: S[2], top: S[4], rim: R.hex[4] });
      if (r.chal !== "done") { rd.put(X, Y - 18, C.hexm); rd.light(X, Y - 18, C.hexm, 0.5); }
    } });
    const it = { x: X, y: Y + 10, r: 26, mark: sp.mark, label: "Tocca l'altare della sfida", action: (g) => {
      if (r.chal) return;
      g.ui.choice(sp.title, "Le porte si sigillano: un'élite e la sua scorta, poi una seconda ondata. Il premio è un materiale raro o meglio.", [
        { label: "Accetta la sfida", desc: "Non si torna indietro finché non vinci.", pick: () => {
          it.label = null; it.r = 0;
          if (g.coop?.isClient) return g.coop.call("challenge", ctx.scene.rooms.indexOf(r)); // the host runs the fight
          r.chal = "on"; ctx.scene.activate(g.world, r, "challenge");
        } },
        { label: "Non ora", desc: "L'altare aspetta.", pick: () => {} },
      ]);
    } };
    inter.push(it);
  } else if (r.kind === "tele") {
    ctx.pads.push({ x: X, y: Y, room: r, name: "Cerchio" });
  }
  ctx.extraLights.push({ x: X, y: Y - 10, r: 110, c: sp.light, k: 0.55 });
  return { props, inter };
}

/** Teleport pads: each one a disc of runes; standing on one lists every pad in a room you've already seen. */
export function padProps(ctx) {
  const { game } = ctx, props = [], inter = [];
  for (const pad of ctx.pads) {
    props.push({ x: pad.x, y: pad.y - 2, solid: false, r: 0, draw(rd, w) {
      const live = pad.room.seen, t = w.time;
      rd.flat(w.zAt(pad.x, pad.y)); // lying on the floor: Wren stands on it
      for (let j = -6; j <= 6; j++) for (let i = -14; i <= 14; i++) {
        const d = (i * i) / 196 + (j * j) / 36;
        if (d > 1) continue;
        const ring = d > 0.75 || (d > 0.3 && d < 0.4), rune = ((Math.atan2(j * 2.3, i) + t * (live ? 0.8 : 0)) * 6 / Math.PI | 0) % 2 && d > 0.45 && d < 0.7;
        if (ring || rune) rd.put(pad.x + i, pad.y + j, live ? R.aether[ring ? 5 : 4] : S[6], live ? 0.9 : 0.7);
        if (live && (ring || rune) && 0.4 > bayer(pad.x + i, pad.y + j)) rd.light(pad.x + i, pad.y + j, R.aether[5], 0.25);
      }
    } });
    inter.push({ x: pad.x, y: pad.y, r: 16, mark: "#3ff0d8", label: "Cerchio di teletrasporto", action: (g) => {
      const w = g.world, here = pad, dests = ctx.pads.filter((q) => q !== here && q.room.seen);
      if (!dests.length) return g.ui.callout("Nessun altro cerchio visto su questo piano", "etere");
      g.ui.choice("Teletrasporto", "Vai a un cerchio che hai già visto.", dests.map((q) => ({
        label: q.name, desc: q.room.kind === "start" ? "Dove sei arrivato." : q.room.stairs ? "Accanto alle scale." : "Il cerchio del piano.",
        pick: () => {
          const p = w.player;
          w.spawnFx(blinkOut, { x: p.x, y: p.y, palette: RAMPS.aether }, p.y + 1);
          p.x = q.x; p.y = q.y + 14; p.vx = p.vy = 0;
          w.snapCamera?.();
          w.spawnFx(respawnBeam, { x: p.x, y: p.y, palette: RAMPS.aether }, p.y + 1);
          sfx("dash");
        },
      })));
    } });
  }
  return { props, inter };
}

/** Spikes: drawn flush with the floor; they rise for half a second every 2.4 s, after a glowing warning. */
export function trapDrawables(rd, w, r, items) {
  if (!r.spikes) return;
  const live = r.state === "active";
  for (const [x, y, ph] of r.spikes) {
    const c = live ? ((w.time + ph) % 2.4) / 2.4 : 0, warn = live && c > 0.62 && c < 0.8, up = live && c >= 0.8;
    items.push({ y: y * T + 1, d: () => {
      rd.flat(w.zAt(x * T + 8, y * T + 8));
      for (let i = 1; i < T - 1; i++) for (let j = 1; j < T - 1; j++) {
        const px = x * T + i, py = y * T + j, dot = (i % 5 === 2) && (j % 5 === 2), edge = i === 1 || j === 1 || i === T - 2 || j === T - 2;
        // an iron plate with holes: visible even when the room is quiet, so you learn where they are
        if (edge) rd.put(px, py, S[3]);
        if (dot) { rd.put(px, py, up ? S[9] : S[1]); rd.put(px, py + 1, S[6]); }
        if (warn && (i === 1 || j === 1 || i === T - 2 || j === T - 2)) { rd.put(px, py, C.hexm, 0.6); rd.light(px, py, C.hexm, 0.3); }
      }
      if (up) for (let i = 2; i < T; i += 5) for (let j = 2; j < T; j += 5) for (let k = 0; k < 8; k++) {
        const px = x * T + i, py = y * T + j - k;
        rd.put(px, py, k > 5 ? S[10] : S[8]);
        if (k < 5) { rd.put(px - 1, py, S[5]); rd.put(px + 1, py, S[6]); }
        if (k === 7) rd.light(px, py, C.osso, 0.3);
      }
    } });
  }
}
/** Spike damage: the player (dodgeable: it's a hex blow) and the Hexborn alike. */
export function trapTick(w, r, dmgScale) {
  if (!r.spikes || r.state !== "active") return;
  const p = w.player;
  for (const [x, y, ph] of r.spikes) {
    const c = ((w.time + ph) % 2.4) / 2.4;
    if (c < 0.8) continue;
    const tick = Math.floor((w.time + ph) / 2.4);
    const inside = (o) => o.x > x * T - 3 && o.x < (x + 1) * T + 3 && o.y > y * T && o.y < (y + 1) * T + 4;
    if (p.alive && inside(p) && p.spikeTick !== tick + ":" + x + ":" + y && (p.h ?? 0) < 4) {
      p.spikeTick = tick + ":" + x + ":" + y;
      p.receive(w, { dmg: Math.round(9 * dmgScale), color: "hex" }, { x: x * T + 8, y: y * T + 8 });
    }
    for (const e of w.enemies) if (e.alive && !e.spawning && inside(e) && e.spikeTick !== tick) { e.spikeTick = tick; e.takeHit(w, { dmg: 14, daze: 4, dir: -Math.PI / 2 }); }
  }
}
export { hasteFx, spawnPortal, lootBeam };
