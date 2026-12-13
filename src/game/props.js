// Props: extruded pixel boxes and lamps, drawn each frame and depth-sorted with everything else.
// The city's people are grey blocks for now (a placeholder by design): a slab with a scanning visor.
import { createFx } from "../../vendor/pixelfx/core/index.js";
import * as portalFx from "../../vendor/pixelfx/fx/arcane/portal.js";
import { C, R, RAMPS } from "../palette.js";
import { bayer } from "../engine/renderer.js";
import { drawBody, TOWNSFOLK } from "./body.js";
import { poseAt } from "../../vendor/pixelfx/core/index.js";

const S = R.stone;

/** An extruded box: footprint w x d (d is drawn as the top face), height h, base centred on x, front at y. */
export function drawBox(rd, x, y, w, d, h, col) {
  const x0 = Math.round(x - w / 2), y0 = Math.round(y);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      let c = j === 0 ? col.lip : i === 0 ? col.edge : j > h - 2 ? col.base : col.front;
      if (col.frontFn) c = col.frontFn(i, j, w, h) ?? c;
      rd.put(x0 + i, y0 - h + j, c);
    }
  for (let j = 0; j < d; j++)
    for (let i = 0; i < w; i++) {
      let c = j === 0 || i === 0 || i === w - 1 ? col.rim : col.top;
      if (col.topFn) c = col.topFn(i, j, w, d) ?? c;
      rd.put(x0 + i, y0 - h - d + j, c);
    }
}
const GREY = { front: S[7], edge: S[8], lip: S[9], base: S[5], top: S[9], rim: S[10] };

export class Box {
  constructor(o) { Object.assign(this, { solid: true, r: Math.max(o.w, o.d) / 2, col: GREY }, o); }
  draw(rd, w) {
    drawBox(rd, this.x, this.y, this.w, this.d, this.h, this.col);
    this.extra?.(rd, w, this);
  }
}

export function lamp(x, y, color = R.aether[5]) {
  return {
    x, y, solid: true, r: 3,
    draw(rd, w) {
      const fl = 0.85 + Math.sin(w.time * 7 + x) * 0.08;
      for (let j = 0; j < 30; j++) { rd.put(x, y - j, S[7]); rd.put(x + 1, y - j, S[5]); }
      for (let i = -2; i <= 3; i++) { rd.put(x + i, y, S[5]); rd.put(x + i, y - 1, S[6]); }
      // lantern head: a cage with an aether core
      for (let j = -40; j <= -32; j++) for (let i = -2; i <= 3; i++) {
        const edge = i === -2 || i === 3 || j === -40 || j === -32;
        rd.put(x + i, y + j, edge ? S[6] : (j > -38 && j < -34 ? C.osso : color));
      }
      rd.put(x, y - 41, S[3]); rd.put(x + 1, y - 41, S[3]);
      const p = rd.p; p.reset(); p.place(0, 0);
      p.glow(x + 0.5, y - 36, 22, color, 0.32 * fl);
      p.glow(x + 0.5, y - 36, 6, C.osso, 0.4 * fl);
      rd.shadow(x, y + 1, 4, 1, 0.3);
    },
  };
}

/** A townsperson on the same rig as Wren: breathes, turns to look at you when you come close. */
export function townsperson(x, y, id, name, extra = {}) {
  const outfit = TOWNSFOLK[id];
  const base = { fx: -2, fy: -16, bx: 4, by: -16, ffx: -2, fbx: 3, ...extra.pose };
  const track = [[0, base], [0.9, { ...base, crouch: 1, fy: -15, by: -15 }], [1.8, base]];
  let face = Math.PI / 2;
  return {
    x, y, solid: true, r: 6, name, caster: true,
    update(dt, w) {
      const p = w.player;
      const want = p && Math.hypot(p.x - x, p.y - y) < 70 ? Math.atan2(p.y - y, p.x - x) : Math.PI / 2;
      let d = want - face; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
      face += Math.max(-dt * 4, Math.min(dt * 4, d));
    },
    draw(rd, w) {
      rd.shadow(x, y, 8, 2);
      const q = { ...poseAt(track, (w.time + x * 0.01) % 1.8), yaw: face };
      drawBody(rd, q, x, y, outfit);
      const near = w.player && Math.hypot(w.player.x - x, w.player.y - y) < 44;
      if (near) {
        rd.top();
        const p = rd.p; p.reset(); p.place(0, 0);
        p.text(name.toUpperCase(), x, y - 48, C.osso, { font: "mini", align: "center", outline: C.notte });
      }
    },
  };
}

/** A townsperson, for now a grey block with a visor that sweeps side to side. */
export function npcBlock(x, y, name, talk, tint = R.aether[5]) {
  return {
    x, y, solid: true, r: 6, name, talk,
    draw(rd, w) {
      const bob = Math.round(Math.sin(w.time * 2 + x) * 0.6);
      rd.shadow(x, y, 7, 2);
      drawBox(rd, x, y + bob, 12, 5, 22, GREY);
      const sweep = Math.round(Math.sin(w.time * 1.6 + y) * 3);
      for (let i = -3; i <= 3; i++) {
        const c = Math.abs(i - sweep) <= 1 ? tint : S[4];
        rd.put(x + i, y - 16 + bob, c);
        if (Math.abs(i - sweep) <= 1) rd.light(x + i, y - 16 + bob, tint, 0.8);
      }
      const near = w.player && Math.hypot(w.player.x - x, w.player.y - y) < 44;
      if (near) {
        const p = rd.p; p.reset(); p.place(0, 0);
        p.text(name.toUpperCase(), x, y - 38 + bob, C.osso, { font: "mini", align: "center", outline: C.notte });
      }
    },
  };
}

/** A pixelfx portal recoloured in aether: the way out of the Arena and the Pozzo. */
export function portal(x, y, palette = RAMPS.aether) {
  const fx = createFx(portalFx, { x, y, palette, width: 15, height: 26 });
  return {
    x, y: y + 1, solid: false, r: 0, fx,
    update(dt) { fx.update(dt); },
    draw(rd) { fx.draw(rd.frame); },
  };
}

/** The Pozzo di Velgrim: a round well with the hex glow breathing inside. */
export function well(x, y) {
  return {
    x, y, solid: true, r: 20,
    draw(rd, w) {
      const rx = 22, ry = 10, pulse = 0.5 + Math.sin(w.time * 2.2) * 0.25, fr = rd.frame, db = fr.depthBase;
      if (rd.third) rd.flat(16); // third person: the mouth of the well lies on the ground (8 px up), it doesn't stand
      // rim back half, inner glow, rim front half
      for (let j = -ry - 4; j <= ry; j++)
        for (let i = -rx; i <= rx; i++) {
          const d = (i * i) / (rx * rx) + (j * j) / (ry * ry);
          const inner = (i * i) / ((rx - 4) ** 2) + (j * j) / ((ry - 3) ** 2);
          const px = x + i, py = y - 8 + j;
          if (inner < 1) {
            const depth = 1 - inner;
            const c = depth > 0.55 ? R.hex[1] : depth > 0.25 ? R.hex[0] : C.notte;
            rd.put(px, py, c);
            if (depth > 0.35 && depth * pulse > bayer(px, py) * 0.6) rd.light(px, py, C.hexm, 0.25 * pulse);
          } else if (d < 1) rd.put(px, py, j < 0 ? S[6] : S[8]);
        }
      for (let i = -rx; i <= rx; i++) for (let j = 0; j < 8; j++) {
        const yy = Math.round(Math.sqrt(Math.max(0, 1 - (i * i) / (rx * rx))) * ry);
        rd.put(x + i, y - 8 + yy + j, j === 0 ? S[9] : j > 5 ? S[4] : (i + 40) % 8 === 0 ? S[5] : S[7]);
      }
      if (rd.third) { fr.depthFlat = false; fr.depthBase = db; }
      // motes rising out of it
      for (let k = 0; k < 6; k++) {
        const ph = (w.time * 0.6 + k / 6) % 1, mx = x + Math.sin(k * 7.1 + w.time) * 10, my = y - 10 - ph * 50;
        rd.put(mx, my, C.hexm, 1 - ph); rd.light(mx, my, C.hexm, (1 - ph) * 0.6);
      }
      const p = rd.p; p.reset(); p.place(0, 0);
      p.glow(x, y - 10, 34, C.hexm, 0.18 * pulse);
    },
  };
}

/** A door painted on a facade, with a rune that lights when you are near. */
export function door(x, y, color = R.aether[5]) {
  return {
    x, y, solid: false, r: 0,
    draw(rd, w) {
      const near = w.player && Math.hypot(w.player.x - x, w.player.y - y) < 30;
      for (let j = 0; j < 20; j++) for (let i = -6; i <= 6; i++) {
        const edge = Math.abs(i) === 6 || j === 0;
        rd.put(x + i, y - 20 + j, edge ? S[3] : (i === 0 ? RAMPS.wood && R.wood[1] : j % 5 === 0 ? R.wood[2] : R.wood[3]));
      }
      const k = near ? 1 : 0.4;
      rd.put(x + 3, y - 10, color); rd.light(x + 3, y - 10, color, k);
      rd.put(x + 3, y - 11, color); rd.light(x + 3, y - 11, color, k);
    },
  };
}

/** A gate arch for the Arena: two pillars and a lintel with a sigil in gold and hex. */
export function gate(x, y) {
  return {
    x, y, solid: false, r: 0,
    draw(rd, w) {
      for (const sx of [-16, 12]) drawBox(rd, x + sx + 2, y, 6, 3, 34, { ...GREY, front: S[6], top: S[8] });
      for (let j = 0; j < 6; j++) for (let i = -16; i <= 17; i++) rd.put(x + i, y - 40 + j, j === 0 ? S[9] : S[6]);
      const pulse = 0.6 + Math.sin(w.time * 3) * 0.3;
      for (let i = -3; i <= 3; i++) { rd.put(x + i, y - 37, C.sigillo); rd.light(x + i, y - 37, C.sigillo, pulse); }
      rd.put(x, y - 38, C.hexm); rd.put(x, y - 36, C.hexm); rd.light(x, y - 38, C.hexm, 1);
      for (let j = 0; j < 30; j++) for (let i = -9; i <= 9; i++) if (0.35 > bayer(x + i, y - 30 + j)) rd.light(x + i, y - 30 + j, C.hexm, 0.08 * pulse);
    },
  };
}
