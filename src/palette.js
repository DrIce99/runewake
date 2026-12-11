// Velgrim al crepuscolo: the seven colours everything else comes from. See DESIGN.md.
import { hex } from "../vendor/pixelfx/core/index.js";

export const PALETTE = {
  notte: "#140f22",   // background, void, shadow ink
  pietra: "#2b2742",  // floors, walls, panels
  cenere: "#8c86ad",  // the grey city blocks, secondary text
  osso: "#efe6d8",    // text, warm light
  etere: "#3ff0d8",   // the player, the blade, live circuitry
  sigillo: "#f2b63d", // parryable attacks, perfect parry, rewards
  hexm: "#ff3d7f",    // enemies, dodge-only attacks, danger
};

// dark -> bright
export const RAMPS = {
  stone: ["#0b0815", "#140f22", "#1c1730", "#242039", "#2b2742", "#38334f", "#4a4566", "#635e83", "#8c86ad", "#b6b1cd", "#ddd8ea"],
  aether: ["#03161a", "#073036", "#0b5258", "#11857f", "#1fbcaa", "#3ff0d8", "#9ffbee", "#ffffff"],
  seal: ["#2a1606", "#5c3510", "#9a6018", "#d08e24", "#f2b63d", "#ffd97a", "#fff3c9", "#ffffff"],
  hex: ["#1e0612", "#4a0c27", "#850f3e", "#c41a59", "#ff3d7f", "#ff86ad", "#ffd0df", "#ffffff"],
  bone: ["#2a2420", "#4d443c", "#7a6e62", "#a8998a", "#cfc2b2", "#efe6d8", "#fffaf2"],
  wood: ["#1a0f12", "#2e1b1c", "#452a26", "#5e3b31", "#7a4f3c", "#97684c"],
  moss: ["#0f1712", "#18261b", "#233826", "#335033", "#4b6e43"],
};

const N = (h) => hex(h) >>> 0;
export const C = Object.fromEntries(Object.entries(PALETTE).map(([k, v]) => [k, N(v)]));
export const R = Object.fromEntries(Object.entries(RAMPS).map(([k, v]) => [k, v.map(N)]));
export const css = PALETTE;
