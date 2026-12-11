// Things that drop: hearts heal, shards are the currency of the forge (coming later).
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
