// Hand-keyed poses and tracks for the in-between animation: idle breath, run, dash, guard, hurt, recovery.
// Attack tracks come from pixelfx's own acts (sword-slash, double-slash...), so every swing has its wind-up,
// its snap and its follow-through. A track is [[t, pose, how], ...] in pixelfx's format.
import { READY } from "../../vendor/pixelfx/core/index.js";

const SW = { weapon: "sword" };
export const IDLE = { ...READY, ...SW, fx: 11, fy: -15, sa: 0.38 };
export const IDLE_TRACK = [
  [0, IDLE],
  [0.6, { ...IDLE, crouch: 4, fy: -14, by: -20 }],
  [1.2, IDLE],
];

// a run with the blade trailing low behind, Wizard-of-Legend style
const RUN_BASE = { ...SW, crouch: 3, lean: 7, fx: -3, fy: -16, sa: 2.55, bx: 9, by: -21 };
export const RUN_TRACK = [
  [0, { ...RUN_BASE, ffx: 9, ffy: -1, fbx: -9, fby: -6, toeB: true, bx: 3, by: -19, fx: 0 }],
  [0.11, { ...RUN_BASE, crouch: 1, ffx: 2, ffy: -6, fbx: -1, fby: 0, bx: 7, by: -21 }],
  [0.22, { ...RUN_BASE, ffx: -8, ffy: -6, fbx: 9, fby: -1, toeF: true, bx: 11, by: -23, fx: -6 }],
  [0.33, { ...RUN_BASE, crouch: 1, ffx: 0, ffy: 0, fbx: 2, fby: -6, bx: 7, by: -21 }],
  [0.44, { ...RUN_BASE, ffx: 9, ffy: -1, fbx: -9, fby: -6, toeB: true, bx: 3, by: -19, fx: 0 }],
];

// the sprint: deeper lean, longer stride, blade dragged far back, the far arm pumping
const SPRINT_BASE = { ...SW, crouch: 5, lean: 13, fx: -7, fy: -14, sa: 2.9, bx: 10, by: -21 };
export const SPRINT_TRACK = [
  [0, { ...SPRINT_BASE, ffx: 12, ffy: -1, fbx: -12, fby: -7, toeB: true, bx: 4, by: -18 }],
  [0.085, { ...SPRINT_BASE, crouch: 2, ffx: 3, ffy: -8, fbx: -2, fby: 0, bx: 9, by: -22 }],
  [0.17, { ...SPRINT_BASE, ffx: -11, ffy: -7, fbx: 12, fby: -1, toeF: true, bx: 14, by: -25, fx: -9 }],
  [0.255, { ...SPRINT_BASE, crouch: 2, ffx: 0, ffy: 0, fbx: 3, fby: -8, bx: 9, by: -22 }],
  [0.34, { ...SPRINT_BASE, ffx: 12, ffy: -1, fbx: -12, fby: -7, toeB: true, bx: 4, by: -18 }],
];
export const DASH = { ...SW, crouch: 8, lean: 11, fx: -7, fy: -13, sa: 2.85, bx: 11, by: -17, ffx: 11, ffy: -2, fbx: -11, fby: -4, toeB: true, ghost: 1 };
export const BACKSTEP = { ...SW, crouch: 6, lean: -7, fx: 8, fy: -20, sa: -0.6, bx: 9, by: -22, ffx: 4, fbx: -12, fby: -3, toeF: true, ghost: 1 };
export const DASH_END = { ...SW, crouch: 6, lean: 4, fx: 6, fy: -15, sa: 1.2, bx: 10, by: -19, ffx: 8, fbx: -9 };

// guard: blade raised flat across the body
export const GUARD = { ...SW, crouch: 5, lean: -2, fx: 13, fy: -25, sa: -1.35, bx: 8, by: -27, ffx: 9, fbx: -9, turn: 0.4 };
export const GUARD_TRACK = [[0, { ...IDLE, crouch: 4 }], [0.05, GUARD, "out"], [0.3, GUARD], [0.5, IDLE]];
export const PARRY_HIT = { ...GUARD, crouch: 7, lean: -5, fx: 10, fy: -27, sa: -1.7, x: -3, ghost: 1 };

export const HURT = { ...SW, crouch: 3, lean: -8, hx: -2, fx: 2, fy: -17, sa: 2.1, bx: -3, by: -24, ffx: 6, fbx: -7 };
export const HURT_TRACK = [[0, HURT, "snap"], [0.12, { ...HURT, crouch: 6, lean: -4 }], [0.32, IDLE]];

export const DOWN = { ...SW, crouch: 12, lean: 14, fx: 14, fy: -4, sa: 0.2, bx: 8, by: -6, ffx: 9, fbx: -10, fby: -2 };

// enemies
export const CLAW_IDLE = { ...READY, weapon: "claw", offWeapon: "claw", sa: -0.4, sb: -0.9, crouch: 5, lean: 3, fx: 14, fy: -21, bx: 8, by: -25, ffx: 9, fbx: -8 };
export const SPEAR_IDLE = { ...READY, weapon: "spear", two: true, fx: 9, fy: -22, sa: -0.15, crouch: 4, lean: 2, ffx: 9, fbx: -8 };
export const GUN_IDLE = { ...READY, weapon: "pistol", fx: 13, fy: -24, sa: 0, crouch: 2, bx: 6, by: -20, ffx: 7, fbx: -7 };
export const STAFF_IDLE = { ...READY, weapon: "staff", fx: 10, fy: -20, sa: -1.3, crouch: 2, lean: -1, bx: 5, by: -17, ffx: 7, fbx: -7 };
export const GREAT_IDLE = { ...READY, weapon: "greatsword", two: true, fx: 12, fy: -17, sa: 0.5, crouch: 4, lean: 3, ffx: 9, fbx: -9 };

export function walkTrack(base, stride = 7, speed = 0.5) {
  const q = speed / 4;
  return [
    [0, { ...base, ffx: stride, fbx: -stride, fby: -4 }],
    [q, { ...base, ffx: 1, ffy: -5, fbx: 0, crouch: (base.crouch ?? 0) - 1 }],
    [2 * q, { ...base, ffx: -stride, ffy: -4, fbx: stride }],
    [3 * q, { ...base, ffx: 0, fbx: 1, fby: -5, crouch: (base.crouch ?? 0) - 1 }],
    [4 * q, { ...base, ffx: stride, fbx: -stride, fby: -4 }],
  ];
}
export const STAGGER = (base) => ({ ...base, crouch: 9, lean: -6, hx: -3, hy: 2, fy: (base.fy ?? -15) + 8, by: -12, ffx: 7, fbx: -9 });
