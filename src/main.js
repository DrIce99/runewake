// Runewake: boot, the loop, scene changes and the save.
import { Renderer, W, H, setView } from "./engine/renderer.js";
import { Input, DEFAULT_BINDINGS } from "./engine/input.js";
import { unlockAudio, sfx, setVolume } from "./engine/audio.js";
import { World } from "./game/world.js";
import { Player } from "./game/player.js";
import { buildHome, buildCity, buildArena, buildDungeon } from "./game/scenes.js";
import { FRAGMENTS } from "./game/story.js";
import { DEFAULT_LOADOUT, MOVES, SKILLS, ULTS, MAX_LEVEL, xpFor, statsFor } from "./game/moves.js";
import { actorFromPose } from "./game/world.js";
import * as levelUpFx from "../vendor/pixelfx/fx/ui/level-up.js";
import { RAMPS } from "./palette.js";
import { SKIN_KEY, loadSkin, saveSkin, normalizeSkin, DEFAULT_SKIN } from "./game/skin.js";
import { UI } from "./ui.js";
import { SPELLS, learn, book } from "./game/spells.js";
import { MATERIALS, MATERIAL_SLOTS, RARITY, bag, materialMods } from "./game/materials.js";
import { addPoints, spent, free } from "./game/points.js";
import { startRun } from "./game/rooms.js";
import { Coop } from "./net/coop.js";
import { WEAPONS, WEAPON_MAX, wxpFor, equipped, migrateWeapons, newWeapon } from "./game/weapons.js";

const SAVE_KEY = "runewake-save-v1";
const SETTINGS_KEY = "runewake-settings-v1";
const fresh = () => ({ fragments: [], shards: 0, bestWave: 0, deepest: 0, started: false, runSeed: (Math.random() * 1e6) | 0,
  level: 1, xp: 0, loadout: structuredClone(DEFAULT_LOADOUT), owned: ["lancia", "rintocco"],
  weapons: { spada: newWeapon("spada") }, equip: { main: "spada", alt: null }, found: {}, spells: { known: [], slots: [null, null, null, null] }, materials: { owned: [], equip: [null, null, null, null] } });

/** Tilt of the perspective camera by setting: off, light, medium, strong. */
const PERSP = [0, 0.3, 0.5, 0.75];

class Game {
  constructor() {
    this.canvas = document.getElementById("screen");
    this.rd = new Renderer(this.canvas);
    this.settings = this.loadSettings();
    this.input = new Input(this.canvas, this.settings.bindings);
    this.ui = new UI(this);
    this.save = this.load();
    this.state = "title";
    this.paused = false;
    this.coop = new Coop(this); // online party (PeerJS)
    this.locked = false;
    this.world = null;
    this.trans = null;
    this.rd.lighting = this.settings.lighting;
    this.fit();
    addEventListener("resize", () => this.fit());
    // the skin editor, open in another tab, saved a new look: wear it now
    addEventListener("storage", (e) => { if (e.key === SKIN_KEY) this.world?.player?.applySkin(loadSkin()); });
    // pause by itself when the window loses focus (alt-tab, another tab), if the setting allows it
    const away = () => { if (this.settings.autoPause && this.state === "play" && !this.ui.menuOpen && !this.ui.dialogQ && !this.trans) this.ui.pause(); };
    addEventListener("blur", away);
    document.addEventListener("visibilitychange", () => { if (document.hidden) away(); });
    const unlock = () => unlockAudio();
    addEventListener("pointerdown", unlock);
    addEventListener("keydown", unlock);
    // the title screen plays over a quiet view of Wren's home
    this.setScene(buildHome(this, "title"));
    this.world.player.face = Math.PI / 2;
    this.ui.title(this.save.started);
    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
  }

  load() {
    try {
      const s = { ...fresh(), ...JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}") };
      s.loadout = { ...structuredClone(DEFAULT_LOADOUT), ...s.loadout }; // older saves: no counter chosen yet
      s.found ??= {};
      return migrateWeapons(s); // older saves: the sword becomes an item, with the level and moves it had
    } catch { return fresh(); }
  }
  /** Wear a skin (null: back to Wren as designed) and remember it. */
  setSkin(spec) {
    const skin = normalizeSkin(spec ?? structuredClone(DEFAULT_SKIN));
    saveSkin(skin);
    this.world?.player?.applySkin(skin);
  }
  /** Level, plus whatever the equipped materials add (cached until either changes). */
  get stats() {
    const key = this.save.level + "|" + (this.save.materials?.equip ?? []).join(",") + "|" + JSON.stringify(spent(this.save)) + "|" + JSON.stringify(this.run?.mods ?? null);
    if (this._statsKey !== key) {
      this._statsKey = key;
      const m = addPoints(this.save, materialMods(this.save)), base = statsFor(this.save.level);
      for (const [k, v] of Object.entries(this.run?.mods ?? {})) m[k] = (m[k] ?? 0) + v;
      this._stats = { ...m, maxHp: base.maxHp + m.hp, dmg: base.dmg * (1 + m.dmg) };
    }
    return this._stats;
  }
  /** After equipping materials: max life may have changed. */
  refreshStats() {
    this._statsKey = null;
    const p = this.world?.player;
    if (p) { const mx = this.stats.maxHp; p.hp = Math.min(mx, p.hp + Math.max(0, mx - p.maxHp)); p.maxHp = mx; }
  }
  /** A material picked up. */
  giveMaterial(id) {
    const b = bag(this.save), m = MATERIALS[id];
    if (!m) return;
    b.owned.push(id);
    const free = b.equip.slice(0, MATERIAL_SLOTS(this.save.level)).indexOf(null);
    if (free !== -1) { b.equip[free] = id; this.refreshStats(); }
    this.ui.banner(`${m.name} (${RARITY[m.rarity]})`, free !== -1 ? `Equipaggiato: ${m.desc}` : `${m.desc} Equipaggialo dall'equipaggiamento.`);
    sfx("wave");
    this.persist();
  }
  /** Experience from a kill; levels up as many times as it covers. */
  gainXP(n, from) {
    const s = this.save;
    if (s.level >= MAX_LEVEL) return;
    s.xp += n;
    const p = this.world?.player;
    if (p && from) this.world.number(from.x, from.y - 56, `+${n} XP`, "xp", from.h ?? 0);
    while (s.level < MAX_LEVEL && s.xp >= xpFor(s.level)) {
      s.xp -= xpFor(s.level);
      s.level++;
      this.levelUp();
    }
    this.persist();
  }
  /** Experience for the weapon in hand: every blow that lands. New moves of its moveset unlock with its level. */
  gainWeaponXP(n) {
    const e = equipped(this.save), st = e.st;
    if (st.level >= WEAPON_MAX) return;
    st.xp += n;
    let up = false;
    while (st.level < WEAPON_MAX && st.xp >= wxpFor(st.level)) {
      st.xp -= wxpFor(st.level);
      st.level++;
      up = true;
      const d = e.def, news = [...Object.values(d.combo), ...Object.values(d.charged), ...Object.values(d.counter)].filter((m) => m.unlock === st.level).map((m) => m.name);
      sfx("wave");
      this.ui.banner(`${d.name}: livello ${st.level}`, news.length ? `Nuova mossa: ${news.join(", ")}` : "L'arma ti obbedisce meglio");
    }
    if (up) this.persist();
  }
  /** A scroll read: the spell is learned (and memorized, if a slot is free). One already known gives Etere back. */
  learnSpell(id) {
    const s = SPELLS[id];
    if (!s) return;
    if (learn(this.save, id)) {
      const b = book(this.save), slot = b.slots.indexOf(id);
      this.ui.banner(`Hai imparato: ${s.name}`, slot !== -1 ? `Memorizzato: tasto ${this.ui.key("spell" + (slot + 1))}` : `Memorizzalo dal grimorio (${this.ui.key("grimoire")})`);
    } else {
      if (this.world?.player) this.world.player.aether = 100;
      this.ui.banner(s.name, "Lo conosci già: l'Etere torna pieno");
    }
    sfx("wave");
    this.persist();
  }
  /** A weapon picked up. A new one goes in the second slot if it's free; one you already have becomes experience. */
  giveWeapon(id) {
    const sv = this.save, d = WEAPONS[id];
    if (!d) return;
    if (sv.weapons[id]) {
      const st = sv.weapons[id], bonus = Math.round(wxpFor(st.level) * 0.6);
      const was = sv.equip.main;
      sv.equip.main = id; this.gainWeaponXP(bonus); sv.equip.main = was;
      this.ui.banner(d.name, `Già tua: +${bonus} esperienza dell'arma`);
    } else {
      sv.weapons[id] = newWeapon(id);
      if (!sv.equip.alt) sv.equip.alt = id;
      const key = this.ui.key("swap");
      this.ui.banner(`Nuova arma: ${d.name}`, sv.equip.alt === id ? `Seconda arma: ${key} per impugnarla` : "Equipaggiala dall'equipaggiamento");
    }
    sfx("wave");
    this.persist();
  }
  levelUp() {
    const w = this.world, p = w?.player, L = this.save.level, st = this.stats;
    const news = [...Object.entries(MOVES), ...Object.entries(SKILLS), ...Object.entries(ULTS)].filter(([, m]) => m.unlock === L).map(([, m]) => m.name);
    sfx("wave");
    const pts = `${free(this.save)} punti abilità da spendere (${this.ui.key("stats")})`;
    this.ui.banner(`Livello ${L}`, news.length ? `Nuovo alla Forgia: ${news.join(", ")}. ${pts}` : `+1 punto abilità: ${pts}`);
    if (!p) return;
    const gain = st.maxHp - p.maxHp;
    p.maxHp = st.maxHp;
    p.hp = Math.min(p.maxHp, p.hp + gain + Math.round(p.maxHp * 0.3));
    w.spawnFx(levelUpFx, { x: p.x, y: p.y, palette: RAMPS.aether, actor: actorFromPose(p.finalPose(), p.skin), seed: L }, p.y + 2, { follow: () => [p.x, p.y], dy: 2, real: true });
  }
  loadSettings() {
    const def = { aim: "mouse", bindings: structuredClone(DEFAULT_BINDINGS), volume: 0.8, shake: 1, numbers: true, autoPause: true, shadows: true, lighting: true, fitView: true, sens: 1 };
    const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Math.max(lo, Math.min(hi, Number(v))) : d);
    let st = def;
    try {
      const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}");
      const bindings = { ...def.bindings, ...(s.bindings ?? {}) };
      // a shortcut added in an update keeps its default key only if nothing else already uses it
      for (const [a, codes] of Object.entries(def.bindings))
        if (!s.bindings?.[a]) bindings[a] = codes.map((c) => (c && Object.entries(s.bindings ?? {}).some(([b, cs]) => b !== a && cs?.includes(c)) ? null : c));
      st = {
        aim: s.aim === "move" ? "move" : "mouse", bindings,
        volume: num(s.volume, def.volume, 0, 1), shake: num(s.shake, def.shake, 0, 1.5), sens: num(s.sens, def.sens, 0.2, 3),
        numbers: s.numbers !== false, autoPause: s.autoPause !== false, shadows: s.shadows !== false, lighting: s.lighting !== false, fitView: s.fitView !== false,
        nick: typeof s.nick === "string" ? s.nick.slice(0, 12) : "",
        persp: Number.isInteger(s.persp) ? Math.max(0, Math.min(3, s.persp)) : 2,
        camera: s.camera === "top" ? "top" : "third",
      };
    } catch {}
    setVolume(st.volume);
    return st;
  }
  saveSettings() {
    this.input.bindings = this.settings.bindings;
    this.rd.lighting = this.settings.lighting;
    this.fit();
    setVolume(this.settings.volume);
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); } catch {}
  }
  /** Toggle the browser's full screen on the whole stage (the scaling follows the resize). */
  toggleFullscreen() {
    const d = document;
    if (d.fullscreenElement) d.exitFullscreen?.();
    else d.documentElement.requestFullscreen?.().catch(() => this.ui.callout("Schermo intero non disponibile", "hex"));
  }
  /** Save the game view as a PNG, scaled up 4x with hard pixels (the interface is DOM, so it isn't in the picture). */
  screenshot() {
    const k = 4, c = document.createElement("canvas");
    c.width = this.canvas.width * k; c.height = this.canvas.height * k;
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = false;
    g.drawImage(this.canvas, 0, 0, c.width, c.height);
    const d = new Date(), p2 = (n) => String(n).padStart(2, "0");
    const name = `runewake-${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}.png`;
    c.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    sfx("ui");
    this.ui.callout("Foto salvata", "etere");
  }
  persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.save)); } catch {} }
  addShards(n) { this.save.shards += n; this.persist(); }
  record(k, v) { if (k === "bestWave") this.save.bestWave = Math.max(this.save.bestWave, v); if (k === "deepest") this.save.deepest = Math.max(this.save.deepest, v); this.persist(); }

  /**
   * Fill the window: a whole pixel scale near the 480x270 design (round, not floor, so no thick borders),
   * then the view grows or shrinks to cover the window at that scale (more or less world on the sides).
   * Very wide or tall windows are clamped and letterboxed. Settings > Video can force the fixed 16:9 view.
   */
  /** V: off, light, medium, strong perspective. */
  /** V: third person, then the view from above (flat, light, medium, strong perspective), then third person again. */
  cyclePersp() {
    const st = this.settings;
    if (st.camera === "third") { st.camera = "top"; st.persp = 0; }
    else if (st.persp < PERSP.length - 1) st.persp++;
    else st.camera = "third";
    this.saveSettings();
    this.ui.callout(st.camera === "third" ? "Terza persona" : `Dall'alto, prospettiva ${["spenta", "leggera", "media", "forte"][st.persp]}`, "etere");
  }
  fit() {
    const iw = innerWidth, ih = innerHeight, fixed = this.settings?.fitView === false;
    const s = Math.max(1, Math.round(Math.min(iw / 480, ih / 270)));
    let vw = fixed ? 480 : Math.floor(iw / s), vh = fixed ? 270 : Math.floor(ih / s);
    vw = Math.max(400, Math.min(640, vw)) & ~1; vh = Math.max(226, Math.min(360, vh)) & ~1;
    // the perspective camera draws a larger frame (the tilt shows more at the top) and warps it into the view
    const third = (this.settings?.camera ?? "third") === "third";
    const t = third ? 0 : PERSP[this.settings?.persp ?? 2] ?? 0;
    let [fw, fh] = this.rd.setPerspective(t, vw, vh, 2);
    const tf = this.rd.setThird(third, vw, vh);
    if (tf) [fw, fh] = tf;
    setView(fw & ~1, fh & ~1);
    this.rd.alloc();
    this.input.project = t ? (x, y) => this.rd.unproject(x, y) : null;
    this.input.wantLock = third;
    if (!third) { this.input.rot = null; if (document.pointerLockElement) document.exitPointerLock(); }
    // whole pixels whenever the window allows it; a fractional scale only on tiny windows
    const px = Math.min(s, iw / vw, ih / vh);
    const stage = document.getElementById("stage");
    stage.style.width = vw * px + "px";
    stage.style.height = vh * px + "px";
    stage.style.setProperty("--u", px + "px");
    if (this.world) this.world.snapCamera?.();
  }

  newGame() {
    this.save = fresh();
    this.save.started = true;
    this.persist();
    this.state = "play";
    this.goto("home", "new", () => this.checkStory({ start: true }));
  }
  continueGame() {
    this.state = "play";
    this.goto("home", "continue");
  }

  checkStory(trigger) {
    const f = FRAGMENTS.find((f) => !this.save.fragments.includes(f.id) && Object.entries(trigger).every(([k, v]) => f.trigger[k] === v));
    if (!f) return;
    this.save.fragments.push(f.id);
    this.persist();
    setTimeout(() => {
      this.ui.banner("Frammento recuperato", f.title);
      this.ui.dialog(f.lines);
    }, 600);
  }

  setScene(scene) {
    const w = new World(this, scene);
    const sp = scene.spawn;
    const prev = this.world?.player;
    const p = new Player(sp.x, sp.y);
    p.face = sp.face ?? Math.PI / 2;
    p.maxHp = this.stats.maxHp; p.hp = p.maxHp;
    if (prev && prev.alive && this.state === "play") { p.hp = prev.hp; p.aether = prev.aether; p.flux = prev.flux; }
    w.player = p;
    w.snapCamera();
    scene.onEnter?.(w);
    this.world = w;
    this.ui.boss(null);
    this.ui.combo(0);
    this.ui.status("", "");
  }

  goto(where, arg, after, fromNet = false) {
    // in a party the host leads: a guest's world follows the host's scene changes
    if (this.coop.isClient && !fromNet) { this.ui.callout("Nella stanza decide l'host dove andare", "etere"); return; }
    if (this.trans && !fromNet) return;
    sfx("door");
    this.trans = { t: 0, phase: "out", where, arg, after };
  }
  buildScene(where, arg) {
    // blessings and forge work belong to one descent: gone when Wren leaves the Pozzo
    if (where !== "dungeon" && this.run) { this.run = null; this.refreshStats(); }
    if (where === "dungeon" && arg === 1) startRun(this);
    if (where === "home") return buildHome(this, arg);
    if (where === "city") return buildCity(this, arg);
    if (where === "arena") return buildArena(this);
    if (where === "dungeon") {
      if (arg === 1 && !this.coop.isClient) this.save.runSeed = (Math.random() * 1e6) | 0;
      this.record("deepest", arg);
      return buildDungeon(this, arg);
    }
  }
  playerDied() {
    const sc = this.world.scene;
    const info = sc.name === "arena" ? `Sei arrivata all'ondata ${sc.wave}. Record: ${this.save.bestWave}.` : sc.name === "dungeon" ? `Sei caduta al piano ${sc.floor} del Pozzo. Record: ${this.save.deepest}.` : "";
    this.ui.results(info + ` Frammenti di Lattice: ${this.save.shards}.`);
  }

  /** The cursor is a pixel reticle in the game's own grid. */
  drawReticle(w) {
    const rd = this.rd, x = Math.round(rd.ox + this.input.mx), y = Math.round(rd.oy + this.input.my);
    const c = w.scene.combat ? 0xffd8f03f : 0xffd8e6ef;
    for (let i = 2; i <= 4; i++) for (const [dx, dy] of [[i, 0], [-i, 0], [0, i], [0, -i]]) { rd.put(x + dx, y + dy, c); rd.light(x + dx, y + dy, c, 0.3); }
    rd.put(x, y, c);
  }

  /** Semi-automatic aim: brackets on the locked foe, a small notch on the one the next blow will seek. */
  drawLock(w) {
    const rd = this.rd, p = w.player, t = p.lock;
    if (!t || !t.alive) return;
    const x = Math.round(t.x), y = Math.round(t.y - (t.h ?? 0) - 20), r = 13 + Math.round(Math.sin(w.time * 8));
    const c = t.state === "stagger" ? 0xff3db6f2 : 0xffd8f03f;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]])
      for (let i = 0; i < 4; i++) {
        rd.put(x + sx * r - sx * i, y + sy * r, c); rd.put(x + sx * r, y + sy * r - sy * i, c);
        rd.light(x + sx * r - sx * i, y + sy * r, c, 0.4);
      }
    rd.put(x, y - r - 3, c); rd.put(x - 1, y - r - 4, c); rd.put(x + 1, y - r - 4, c);
  }

  // ------------------------------------------------------------ loop
  frame(now) {
    const rdt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.tick(rdt);
    requestAnimationFrame((t) => this.frame(t));
  }
  tick(rdt) {
    const w = this.world;
    // scene transition: wipe out, rebuild, wipe in
    if (this.trans) {
      const tr = this.trans;
      tr.t += rdt;
      if (tr.phase === "out") {
        this.rd.wipe = Math.min(1, tr.t / 0.35);
        if (tr.t >= 0.4) {
          const sc = this.buildScene(tr.where, tr.arg);
          if (tr.arg === "death" || tr.arg === "new") { this.world = null; }
          this.setScene(sc);
          this.coop.onScene(sc, tr.where, tr.arg);
          if (tr.arg === "death") this.world.player.hp = this.world.player.maxHp;
          this.ui.place(sc.title, sc.subtitle);
          tr.phase = "in"; tr.t = 0;
          if (sc.name === "dungeon") this.checkStory({ floor: sc.floor });
        }
      } else {
        this.rd.wipe = Math.max(0, 1 - tr.t / 0.35);
        if (tr.t >= 0.35) { this.rd.wipe = 0; const after = tr.after; this.trans = null; after?.(); }
      }
    }
    if (!w) return;
    // in a party the world never stops for one player's menu or dialogue: their input does
    const frozen = this.coop.active ? this.state === "title" : this.paused || this.locked || this.state === "title";
    if (this.state === "title") {
      // drift the camera over the room
      w.time += rdt;
      w.cam.x = (w.level.pw - W) / 2 + Math.sin(w.time * 0.2) * 20;
      w.cam.y = (w.level.ph - H) / 2 - 10 + Math.cos(w.time * 0.17) * 8;
      for (const pr of w.props) pr.update?.(rdt, w);
      w.player.anim.t += rdt;
    } else if (!frozen) {
      this.input.enabled = !this.locked && !this.trans && !this.paused;
      w.update(rdt);
      this.input.enabled = true;
      this.coop.tick(rdt);
      // interactions
      const p = w.player;
      let best = null, bd = 1e9;
      if (p.alive && !this.locked && !this.paused && !this.trans && w.enemies.every((e) => !e.alive) ) {
        for (const it of w.interactables) { const d = Math.hypot(it.x - p.x, it.y - p.y); if (d < it.r && d < bd) { bd = d; best = it; } }
      }
      this.ui.prompt(best?.label);
      if (best && this.input.tap("interact") && !this.locked) { sfx("confirm"); best.action(this); }
      this.ui.hud(p, w.scene);
    }
    if (frozen) this.ui.prompt(null);
    this.rd.aberr = Math.max(0, this.rd.aberr - rdt * 12);
    this.rd.tint = Math.max(0, this.rd.tint - rdt * 3.5);
    w.draw(this.rd);
    const aiming = this.state === "play" && !frozen && !this.trans;
    document.getElementById("stage").classList.toggle("playing", aiming);
    if (aiming) this.settings.aim === "mouse" ? this.drawReticle(w) : this.drawLock(w);
    this.rd.present(frozen ? 0 : rdt);
    this.input.endFrame();
  }
}

document.fonts?.ready.finally(() => { window.game = new Game(); });
