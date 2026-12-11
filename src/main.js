// Runewake: boot, the loop, scene changes and the save.
import { Renderer, W, H } from "./engine/renderer.js";
import { Input, DEFAULT_BINDINGS } from "./engine/input.js";
import { unlockAudio, sfx } from "./engine/audio.js";
import { World } from "./game/world.js";
import { Player } from "./game/player.js";
import { buildHome, buildCity, buildArena, buildDungeon } from "./game/scenes.js";
import { FRAGMENTS } from "./game/story.js";
import { DEFAULT_LOADOUT, MOVES, SKILLS, ULTS, MAX_LEVEL, xpFor, statsFor } from "./game/moves.js";
import { actorFromPose } from "./game/world.js";
import * as levelUpFx from "../vendor/pixelfx/fx/ui/level-up.js";
import { RAMPS } from "./palette.js";
import { UI } from "./ui.js";

const SAVE_KEY = "runewake-save-v1";
const SETTINGS_KEY = "runewake-settings-v1";
const fresh = () => ({ fragments: [], shards: 0, bestWave: 0, deepest: 0, started: false, runSeed: (Math.random() * 1e6) | 0,
  level: 1, xp: 0, loadout: structuredClone(DEFAULT_LOADOUT), owned: ["lancia", "rintocco"] });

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
    this.locked = false;
    this.world = null;
    this.trans = null;
    this.fit();
    addEventListener("resize", () => this.fit());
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
    try { return { ...fresh(), ...JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}") }; } catch { return fresh(); }
  }
  get stats() { return statsFor(this.save.level); }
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
  levelUp() {
    const w = this.world, p = w?.player, L = this.save.level, st = statsFor(L);
    const news = [...Object.entries(MOVES), ...Object.entries(SKILLS), ...Object.entries(ULTS)].filter(([, m]) => m.unlock === L).map(([, m]) => m.name);
    sfx("wave");
    this.ui.banner(`Livello ${L}`, news.length ? `Nuovo alla Forgia: ${news.join(", ")}` : `Vita ${st.maxHp}, danno +${Math.round((st.dmg - 1) * 100)}%`);
    if (!p) return;
    const gain = st.maxHp - p.maxHp;
    p.maxHp = st.maxHp;
    p.hp = Math.min(p.maxHp, p.hp + gain + Math.round(p.maxHp * 0.3));
    w.spawnFx(levelUpFx, { x: p.x, y: p.y, palette: RAMPS.aether, actor: actorFromPose(p.finalPose(), p.skin), seed: L }, p.y + 2, { follow: () => [p.x, p.y], dy: 2, real: true });
  }
  loadSettings() {
    const def = { aim: "mouse", bindings: structuredClone(DEFAULT_BINDINGS) };
    try {
      const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}");
      return { aim: s.aim === "move" ? "move" : "mouse", bindings: { ...def.bindings, ...(s.bindings ?? {}) } };
    } catch { return def; }
  }
  saveSettings() {
    this.input.bindings = this.settings.bindings;
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); } catch {}
  }
  persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.save)); } catch {} }
  addShards(n) { this.save.shards += n; this.persist(); }
  record(k, v) { if (k === "bestWave") this.save.bestWave = Math.max(this.save.bestWave, v); if (k === "deepest") this.save.deepest = Math.max(this.save.deepest, v); this.persist(); }

  fit() {
    const s = Math.max(1, Math.min(Math.floor(innerWidth / W), Math.floor(innerHeight / H)) || 1);
    const scale = innerWidth / W >= 2 && innerHeight / H >= 2 ? s : Math.min(innerWidth / W, innerHeight / H);
    const stage = document.getElementById("stage");
    stage.style.width = W * scale + "px";
    stage.style.height = H * scale + "px";
    stage.style.setProperty("--u", scale + "px");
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
    this.world = w;
    this.ui.boss(null);
    this.ui.combo(0);
    this.ui.status("", "");
  }

  goto(where, arg, after) {
    if (this.trans) return;
    sfx("door");
    this.trans = { t: 0, phase: "out", where, arg, after };
  }
  buildScene(where, arg) {
    if (where === "home") return buildHome(this, arg);
    if (where === "city") return buildCity(this, arg);
    if (where === "arena") return buildArena(this);
    if (where === "dungeon") {
      if (arg === 1) this.save.runSeed = (Math.random() * 1e6) | 0;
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
    const frozen = this.paused || this.locked || this.state === "title";
    if (this.state === "title") {
      // drift the camera over the room
      w.time += rdt;
      w.cam.x = (w.level.pw - W) / 2 + Math.sin(w.time * 0.2) * 20;
      w.cam.y = (w.level.ph - H) / 2 - 10 + Math.cos(w.time * 0.17) * 8;
      for (const pr of w.props) pr.update?.(rdt, w);
      w.player.anim.t += rdt;
    } else if (!frozen) {
      this.input.enabled = !this.locked && !this.trans;
      w.update(rdt);
      this.input.enabled = true;
      // interactions
      const p = w.player;
      let best = null, bd = 1e9;
      if (p.alive && !this.locked && !this.trans && w.enemies.every((e) => !e.alive) ) {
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
