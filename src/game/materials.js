// Materials: things found on the Hexborn and in the Well, set in the equipment slots (three, a fourth at level 8).
// Each gives a passive: a plain boost (attack, critical, daze, life, regeneration...) or a unique rule (life leech,
// an extra hit on every multi-hit move, flurries that don't end, burning blows, frost...).
// Their effects add up into game.stats; the player reads them on every blow.
export const MATERIAL_SLOTS = (level) => (level >= 8 ? 4 : 3);

/** rarity: 1 common, 2 rare, 3 unique. `mod`: what it adds to the stats (see BASE). */
export const MATERIALS = {
  lama: { name: "Lama affilata", rarity: 1, desc: "Attacco +12%.", mod: { dmg: 0.12 } },
  falco: { name: "Occhio del falco", rarity: 1, desc: "Probabilità di critico +10%.", mod: { critRate: 0.1 } },
  urto: { name: "Pietra d'urto", rarity: 1, desc: "Stordimento inflitto +25%.", mod: { daze: 0.25 } },
  cuore: { name: "Cuore di ferro", rarity: 1, desc: "Vita massima +25.", mod: { hp: 25 } },
  calamita: { name: "Calamita d'etere", rarity: 1, desc: "Etere dai colpi +40%.", mod: { aether: 0.4 } },
  flusso: { name: "Cristallo del flusso", rarity: 1, desc: "Flusso dai colpi +40%.", mod: { flux: 0.4 } },
  carica: { name: "Sigillo del caricato", rarity: 1, desc: "Attacchi caricati +30% di danno.", mod: { charged: 0.3 } },
  zanna: { name: "Zanna crudele", rarity: 2, desc: "Danno critico +40%.", mod: { critDmg: 0.4 } },
  muschio: { name: "Muschio vivo", rarity: 2, desc: "Rigeneri 1,2 vita al secondo.", mod: { regen: 1.2 } },
  granito: { name: "Granito", rarity: 2, desc: "Stance +50%: incassi di più senza fermarti.", mod: { poise: 0.5 } },
  passo: { name: "Passo leggero", rarity: 2, desc: "Schivata perfetta più facile (finestra +40%) e corsa +10%.", mod: { perfect: 0.4, sprint: 0.1 } },
  rintocco: { name: "Campana del rintocco", rarity: 2, desc: "Ogni schivata perfetta o parata ti cura di 6.", mod: { perfectHeal: 6 } },
  ultimo: { name: "Ultimo respiro", rarity: 2, desc: "Sotto il 30% di vita, danno +30%.", mod: { lowHp: 0.3 } },
  brace: { name: "Brace eterna", rarity: 2, desc: "I colpi incendiano: 4 danni al secondo per 2 secondi.", mod: { burn: 4 } },
  brina: { name: "Cuore di brina", rarity: 2, desc: "15% dei colpi rallenta il nemico per 1,5 secondi.", mod: { frost: 0.15 } },
  ambra: { name: "Ambra vampira", rarity: 3, desc: "Unico. Ti curi del 5% del danno che infliggi.", mod: { leech: 0.05 } },
  eco: { name: "Eco della lama", rarity: 3, desc: "Unico. Ogni mossa con più colpi ne ha uno in più.", mod: { extraHit: 1 } },
  tempesta: { name: "Tempesta infinita", rarity: 3, desc: "Unico. Le raffiche (mosse da cinque colpi o più) ne hanno tre in più.", mod: { flurryHits: 3 } },
};
export const MATERIAL_IDS = Object.keys(MATERIALS);
export const RARITY = ["", "comune", "raro", "unico"];

/** What no material gives: the neutral stats. */
export const BASE = { dmg: 0, critRate: 0, critDmg: 0, daze: 0, hp: 0, aether: 0, flux: 0, charged: 0, regen: 0, poise: 0, perfect: 0, sprint: 0, perfectHeal: 0, lowHp: 0, burn: 0, frost: 0, leech: 0, extraHit: 0, flurryHits: 0 };

/** The save's materials (created on demand). */
export function bag(save) {
  save.materials ??= { owned: [], equip: [null, null, null, null] };
  return save.materials;
}
/** All equipped materials' effects summed. */
export function materialMods(save) {
  const b = bag(save), n = MATERIAL_SLOTS(save.level ?? 1), out = { ...BASE };
  for (const id of b.equip.slice(0, n)) if (id && MATERIALS[id]) for (const [k, v] of Object.entries(MATERIALS[id].mod)) out[k] += v;
  return out;
}
/** A random material for a drop: rarer ones less often, unique ones only once. */
export function rollMaterial(save, luck = 0) {
  const b = bag(save), r = Math.random() - luck;
  const rarity = r < 0.06 ? 3 : r < 0.33 ? 2 : 1;
  const pool = MATERIAL_IDS.filter((id) => MATERIALS[id].rarity === rarity && !(rarity === 3 && b.owned.includes(id)));
  const any = pool.length ? pool : MATERIAL_IDS.filter((id) => MATERIALS[id].rarity === 1);
  return any[Math.floor(Math.random() * any.length)];
}
/**
 * The moves themselves change with some materials: an extra hit for every multi-hit move, three more for flurries.
 * The extra blows repeat the last one, on the same rhythm.
 */
export function withExtraHits(spec, mods) {
  const n = spec.hits.length, add = (n > 1 ? mods.extraHit : 0) + (n >= 5 ? mods.flurryHits : 0);
  if (!add || spec.skill) return spec;
  const times = spec.times?.length ? [...spec.times] : [0], gap = times.length > 1 ? Math.max(0.03, times.at(-1) - times.at(-2)) : 0.08;
  const hits = [...spec.hits];
  for (let i = 0; i < add; i++) { times.push(times.at(-1) + gap); hits.push({ ...spec.hits.at(-1) }); }
  return { ...spec, times, hits, end: spec.end + gap * add };
}
