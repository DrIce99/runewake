// Things that drop: hearts heal, shards are the currency of the forge (coming later).
import * as crystalShard from "../../vendor/pixelfx/fx/pickups/crystal-shard.js";
import { createFx } from "../../vendor/pixelfx/core/index.js";
import * as heart from "../../vendor/pixelfx/fx/pickups/heart-pickup.js";
import * as gem from "../../vendor/pixelfx/fx/pickups/gem-spin.js";
import * as burst from "../../vendor/pixelfx/fx/pickups/collect-burst.js";
import { RAMPS } from "../palette.js";
import { sfx } from "../engine/audio.js";

export class Pickup {
  constructor(kind, x, y) {
    this.kind = kind;
    this.x = x; this.y = y;
    const a = Math.random() * Math.PI * 2, s = 40 + Math.random() * 50;
    this.vx = Math.cos(a) * s; this.vy = Math.sin(a) * s;
    this.t = 0; this.dead = false; this.h = 0;
    this.fx = createFx(kind === "heart" ? heart : gem, { x, y, palette: kind === "heart" ? RAMPS.hex : RAMPS.aether, seed: (Math.random() * 99) | 0 });
  }
  update(dt, w) {
    this.t += dt;
    const p = w.player;
    const d = Math.hypot(p.x - this.x, p.y - this.y);
    if (this.t > 0.4 && d < 60 && p.alive) {
      const k = 260 / Math.max(10, d);
      this.vx += ((p.x - this.x) * k - this.vx) * Math.min(1, dt * 8);
      this.vy += ((p.y - this.y) * k - this.vy) * Math.min(1, dt * 8);
    } else { this.vx *= Math.pow(0.02, dt); this.vy *= Math.pow(0.02, dt); }
    const m = w.level.move(this.x, this.y, this.vx * dt, this.vy * dt, 2, 2);
    this.x = m.x; this.y = m.y;
    this.fx.options.x = this.x; this.fx.options.y = this.y;
    this.h = w.level.heightAt(this.x, this.y);
    this.fx.update(dt);
    if (this.t > 0.4 && d < 9 && p.alive) {
      this.dead = true;
      sfx("pickup");
      w.spawnFx(burst, { x: this.x, y: this.y - 8, palette: this.kind === "heart" ? RAMPS.hex : RAMPS.aether }, this.y + 1);
      if (this.kind === "heart") p.heal(16, w);
      else w.game.addShards(1);
    }
    if (this.t > 20) this.dead = true;
  }
  draw(rd) {
    rd.shadow(this.x, this.y, 4, 1, 0.3);
    this.fx.draw(rd.frame);
  }
}

/**
 * A weapon lying on the ground: a column of light and a turning gem, until Wren walks into it. It never fades.
 * onTake runs after the weapon has been given (to remember that a placed weapon was found).
 */
export class WeaponPickup {
  constructor(id, x, y, onTake = null) {
    Object.assign(this, { kind: "weapon", id, x, y, onTake, t: 0, dead: false, h: 0, weapon: true });
    this.fx = createFx(gem, { x, y, palette: RAMPS.seal, seed: 7 });
  }
  update(dt, w) {
    this.t += dt;
    this.h = w.level.heightAt(this.x, this.y);
    this.fx.options.x = this.x; this.fx.options.y = this.y - 4 + Math.sin(this.t * 3) * 2;
    this.fx.update(dt);
    const p = w.player;
    if (p.alive && this.t > 0.6 && Math.hypot(p.x - this.x, p.y - this.y) < 12) {
      this.dead = true;
      w.spawnFx(burst, { x: this.x, y: this.y - 8, palette: RAMPS.seal }, this.y + 1);
      w.game.giveWeapon(this.id);
      this.onTake?.(w);
    }
  }
  draw(rd) {
    rd.shadow(this.x, this.y, 5, 2, 0.35);
    // a column of gold light: you can see it from across the room
    for (let j = 0; j < 46; j++) {
      const k = 1 - j / 46, y = this.y - j;
      for (let i = -1; i <= 1; i++) { rd.light(this.x + i, y, 0xff3db6f2, 0.18 * k * (i ? 0.5 : 1)); if (!i && (j + Math.floor(this.t * 20)) % 6 === 0) rd.put(this.x, y, 0xff9ff3ff, k); }
    }
    this.fx.draw(rd.frame);
  }
}

/** A scroll: read it by walking into it and the spell goes into the grimoire. An aether column marks it. */
export class ScrollPickup {
  constructor(id, x, y, onTake = null) {
    Object.assign(this, { kind: "scroll", id, x, y, onTake, t: 0, dead: false, h: 0, weapon: true });
  }
  update(dt, w) {
    this.t += dt;
    this.h = w.level.heightAt(this.x, this.y);
    const p = w.player;
    if (p.alive && this.t > 0.6 && Math.hypot(p.x - this.x, p.y - this.y) < 12) {
      this.dead = true;
      w.spawnFx(burst, { x: this.x, y: this.y - 8, palette: RAMPS.aether }, this.y + 1);
      w.game.learnSpell(this.id);
      this.onTake?.(w);
    }
  }
  draw(rd) {
    rd.shadow(this.x, this.y, 5, 2, 0.35);
    for (let j = 0; j < 40; j++) {
      const k = 1 - j / 40, y = this.y - j;
      rd.light(this.x, y, 0xffd8f03f, 0.16 * k);
      if ((j + Math.floor(this.t * 16)) % 7 === 0) rd.put(this.x + Math.round(Math.sin(j + this.t * 3) * 2), y, 0xffeefb9f, k);
    }
    // the scroll: a little roll of parchment with dark caps, bobbing
    const y0 = Math.round(this.y - 8 + Math.sin(this.t * 3) * 1.5);
    for (let i = -4; i <= 4; i++) for (let j = -1; j <= 1; j++) rd.put(this.x + i, y0 + j, Math.abs(i) === 4 ? 0xff38272b : j === -1 ? 0xffd8e6ef : j === 1 ? 0xff8ab6c9 : 0xffb8d4e3);
    rd.put(this.x - 1, y0, 0xff3db6f2); rd.put(this.x + 1, y0, 0xff3db6f2);
  }
}

/** A material: a glowing crystal (pixelfx pickups/crystal-shard) in its rarity's colour, until Wren takes it. */
const RARITY_PAL = {
  1: ["#0b0815", "#1c1730", "#38334f", "#635e83", "#8c86ad", "#bdb7d8", "#efe6d8", "#ffffff"],
  2: ["#03161a", "#073036", "#0b5258", "#11857f", "#1fbcaa", "#3ff0d8", "#9ffbee", "#ffffff"],
  3: ["#1a0a04", "#3e1606", "#702a08", "#a8480c", "#e07818", "#f2b63d", "#ffd890", "#ffffff"],
};
export class MaterialPickup {
  constructor(id, rarity, x, y) {
    Object.assign(this, { kind: "material", id, x, y, t: 0, dead: false, h: 0, weapon: true });
    this.fx = createFx(crystalShard, { x, y, palette: RARITY_PAL[rarity] ?? RARITY_PAL[1], seed: (Math.random() * 99) | 0 });
  }
  update(dt, w) {
    this.t += dt;
    this.h = w.level.heightAt(this.x, this.y);
    this.fx.options.x = this.x; this.fx.options.y = this.y + Math.sin(this.t * 3) * 1.5;
    this.fx.update(dt);
    const p = w.player;
    if (p.alive && this.t > 0.6 && Math.hypot(p.x - this.x, p.y - this.y) < 12) {
      this.dead = true;
      w.spawnFx(burst, { x: this.x, y: this.y - 8, palette: RAMPS.seal }, this.y + 1);
      w.game.giveMaterial(this.id);
    }
  }
  draw(rd) {
    rd.shadow(this.x, this.y, 4, 2, 0.35);
    this.fx.draw(rd.frame);
  }
}
