// Skill points: one per level after the first, spent on Wren's stats from the Statistics screen (C).
// Each attribute adds to the same stat keys the materials use (see materials.js BASE), so the combat code reads
// one merged table. Points can be redistributed for free at home.

/** per: what one point adds. fmt: how a total reads on screen. */
export const ATTRS = {
  hp: { name: "Vita", desc: "Vita massima.", per: { hp: 10 }, fmt: (v) => `+${v.hp}` },
  regen: { name: "Rigenerazione", desc: "Vita recuperata al secondo, sempre.", per: { regen: 0.25 }, fmt: (v) => `+${v.regen.toFixed(2)}/s` },
  atk: { name: "Attacco", desc: "Danno di ogni colpo, incantesimo e abilità.", per: { dmg: 0.03 }, fmt: (v) => `+${Math.round(v.dmg * 100)}%` },
  crit: { name: "Critico", desc: "Probabilità di colpo critico.", per: { critRate: 0.015 }, fmt: (v) => `+${(v.critRate * 100).toFixed(1)}%` },
  critDmg: { name: "Danno critico", desc: "Moltiplicatore dei critici.", per: { critDmg: 0.06 }, fmt: (v) => `+${Math.round(v.critDmg * 100)}%` },
  daze: { name: "Stordimento", desc: "Daze inflitto ai nemici.", per: { daze: 0.05 }, fmt: (v) => `+${Math.round(v.daze * 100)}%` },
  aether: { name: "Etere", desc: "Etere guadagnato coi colpi.", per: { aether: 0.06 }, fmt: (v) => `+${Math.round(v.aether * 100)}%` },
  poise: { name: "Stance", desc: "Colpi incassati senza interrompere la mossa.", per: { poise: 0.06 }, fmt: (v) => `+${Math.round(v.poise * 100)}%` },
};
export const ATTR_IDS = Object.keys(ATTRS);

/** The save's spent points (created on demand). */
export function spent(save) {
  save.points ??= {};
  for (const id of ATTR_IDS) save.points[id] ??= 0;
  return save.points;
}
export const earned = (save) => Math.max(0, (save.level ?? 1) - 1);
export const free = (save) => earned(save) - ATTR_IDS.reduce((a, id) => a + spent(save)[id], 0);

/** What `n` points in one attribute add, as stat keys. */
export function attrMods(id, n) {
  const out = {};
  for (const [k, v] of Object.entries(ATTRS[id].per)) out[k] = v * n;
  return out;
}
/** Add every spent point into a stats table (materials' shape). */
export function addPoints(save, into) {
  const p = spent(save);
  for (const id of ATTR_IDS) for (const [k, v] of Object.entries(attrMods(id, p[id]))) into[k] = (into[k] ?? 0) + v;
  return into;
}
