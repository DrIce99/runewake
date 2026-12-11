// The DOM layer over the canvas: HUD, callouts, dialogue and menus. Sized in game pixels through --u.
import { FRAGMENTS } from "./game/story.js";
import { sfx } from "./engine/audio.js";

const $ = (s) => document.querySelector(s);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };

export class UI {
  constructor(game) {
    this.game = game;
    this.root = $("#ui");
    this.hpCells = [...document.querySelectorAll("#hp .cell")];
    this.dialogQ = null;
    this.calloutTimer = 0;
    this.bannerTimer = 0;
    addEventListener("keydown", (e) => {
      const k = e.key.toLowerCase();
      if (this.dialogQ && (k === " " || k === "enter" || k === "f" || k === "e")) { e.preventDefault(); this.advance(); }
      else if (k === "escape") { if (this.menuOpen) { if (this.menuKind !== "title" && this.menuKind !== "results") this.closeMenu(); } else if (game.world && !this.dialogQ) this.pause(); }
    });
    $("#dialog").addEventListener("click", () => this.advance());
  }

  // ------------------------------------------------------------ HUD
  hud(p, scene) {
    const hp = Math.max(0, p.hp / p.maxHp);
    this.hpCells.forEach((c, i) => {
      const f = Math.max(0, Math.min(1, hp * 10 - i));
      c.style.setProperty("--f", f.toFixed(2));
    });
    $("#hp-num").textContent = Math.ceil(p.hp);
    $("#aether i").style.width = p.aether + "%";
    $("#skill").classList.toggle("ready", p.aether >= 40);
    $("#flux").style.setProperty("--f", (p.flux / 100).toFixed(3));
    $("#flux").classList.toggle("ready", p.flux >= 100);
    document.querySelectorAll("#charges b").forEach((b, i) => b.classList.toggle("on", i < p.dashCharges));
    this.root.classList.toggle("low", hp < 0.3 && p.alive);
    this.root.classList.toggle("in-combat", !!scene.combat);
  }
  place(title, sub) {
    $("#place .t").textContent = title;
    $("#place .s").textContent = sub;
    const pl = $("#place");
    pl.classList.remove("show"); void pl.offsetWidth; pl.classList.add("show");
  }
  status(main, sub) {
    $("#status .m").textContent = main ?? "";
    $("#status .s").textContent = sub ?? "";
  }
  combo(n) {
    const c = $("#combo");
    if (n < 2) { c.classList.remove("on"); return; }
    c.classList.add("on");
    c.classList.toggle("hot", n >= 20);
    $("#combo .n").textContent = n;
    c.classList.remove("pop"); void c.offsetWidth; c.classList.add("pop");
  }
  callout(text, kind = "etere") {
    const c = $("#callout");
    c.textContent = text;
    c.className = "kind-" + kind;
    void c.offsetWidth;
    c.classList.add("show");
    clearTimeout(this.calloutTimer);
    this.calloutTimer = setTimeout(() => c.classList.remove("show"), 900);
  }
  banner(title, sub = "") {
    const b = $("#banner");
    b.querySelector("h2").textContent = title;
    b.querySelector("p").textContent = sub;
    b.classList.remove("show"); void b.offsetWidth; b.classList.add("show");
    clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => b.classList.remove("show"), 2200);
  }
  boss(info) {
    const b = $("#bossbar");
    b.classList.toggle("on", !!info);
    if (!info) return;
    b.querySelector(".name").textContent = info.name;
    b.querySelector(".hp").style.width = info.hp * 100 + "%";
    b.querySelector(".daze").style.width = info.daze * 100 + "%";
  }
  prompt(label) {
    const p = $("#prompt");
    p.classList.toggle("on", !!label);
    if (label) p.querySelector("span").textContent = label;
  }

  // ------------------------------------------------------------ dialogue
  dialog(lines, done) {
    this.dialogQ = { lines: [...lines], done };
    this.game.locked = true;
    $("#dialog").classList.add("on");
    this.showLine();
  }
  showLine() {
    const [who, text] = this.dialogQ.lines[0];
    $("#dialog .speaker").textContent = who;
    const t = $("#dialog .text");
    t.textContent = "";
    this.typing = { text, i: 0 };
    clearInterval(this.typeTimer);
    this.typeTimer = setInterval(() => {
      if (!this.typing) return;
      this.typing.i += 2;
      t.textContent = this.typing.text.slice(0, this.typing.i);
      if (this.typing.i % 6 === 0) sfx("type");
      if (this.typing.i >= this.typing.text.length) { clearInterval(this.typeTimer); this.typing = null; }
    }, 22);
  }
  advance() {
    if (!this.dialogQ) return;
    if (this.typing) { $("#dialog .text").textContent = this.typing.text; this.typing = null; clearInterval(this.typeTimer); return; }
    sfx("ui");
    this.dialogQ.lines.shift();
    if (this.dialogQ.lines.length) return this.showLine();
    const done = this.dialogQ.done;
    this.dialogQ = null;
    $("#dialog").classList.remove("on");
    this.game.locked = false;
    this.game.input.endFrame();
    done?.();
  }

  // ------------------------------------------------------------ menus
  openMenu(kind, html, wire) {
    const m = $("#menu");
    m.className = "ui-panel on menu-" + kind;
    m.innerHTML = html;
    this.menuOpen = true;
    this.menuKind = kind;
    this.game.paused = kind !== "title";
    wire?.(m);
    m.querySelectorAll("button").forEach((b) => b.addEventListener("mouseenter", () => sfx("ui")));
    m.querySelector("button")?.focus();
  }
  closeMenu() {
    $("#menu").className = "ui-panel";
    this.menuOpen = false;
    this.game.paused = false;
    this.game.input.endFrame();
  }
  title(hasSave) {
    this.openMenu("title", `
      <div class="title-block">
        <h1>Runewake</h1>
        <p class="tag">Velgrim, nove anni dopo la Frattura del Lattice.</p>
      </div>
      <nav>
        ${hasSave ? `<button data-a="continue">Continua</button>` : ""}
        <button data-a="new">${hasSave ? "Ricomincia da capo" : "Nuova partita"}</button>
        <button data-a="controls">Comandi</button>
      </nav>
      <p class="foot">Effetti e scheletro dei personaggi: pixelfx di Patch (MIT)</p>`, (m) => {
      m.querySelector("[data-a=new]").onclick = () => { sfx("confirm"); this.closeMenu(); this.game.newGame(); };
      m.querySelector("[data-a=continue]")?.addEventListener("click", () => { sfx("confirm"); this.closeMenu(); this.game.continueGame(); });
      m.querySelector("[data-a=controls]").onclick = () => this.controls(() => this.title(hasSave));
    });
  }
  controls(back) {
    this.openMenu(this.menuKind === "title" ? "title" : "pause", `
      <h3>Comandi</h3>
      <dl class="keys">
        <dt>WASD</dt><dd>Muoviti</dd>
        <dt>Mouse</dt><dd>Mira</dd>
        <dt>Clic sinistro</dt><dd>Combo in quattro colpi. Tieni il ritmo per concatenarli</dd>
        <dt>Spazio / Shift</dt><dd>Scatto, annulla il recupero di ogni colpo</dd>
        <dt>Clic destro</dt><dd>Parata: all'ultimo istante contro i colpi d'oro</dd>
        <dt>E</dt><dd>Lancia d'etere, 40 Etere</dd>
        <dt>Q</dt><dd>Rintocco, con il Flusso pieno</dd>
        <dt>F</dt><dd>Interagisci</dd>
        <dt>Esc</dt><dd>Pausa</dd>
      </dl>
      <p class="rule"><b class="gold">Oro</b> puoi parare. <b class="hex">Magenta</b> devi schivare. Schiva all'ultimo per rallentare il tempo, poi attacca subito per il contrattacco.</p>
      <nav><button data-a="back">Indietro</button></nav>`, (m) => {
      m.querySelector("[data-a=back]").onclick = () => { sfx("ui"); back(); };
    });
  }
  pause() {
    if (this.game.state !== "play") return;
    sfx("ui");
    const inRun = this.game.world?.scene.combat;
    this.openMenu("pause", `
      <h3>Pausa</h3>
      <nav>
        <button data-a="resume">Riprendi</button>
        <button data-a="controls">Comandi</button>
        <button data-a="archive">Archivio dei frammenti</button>
        ${inRun ? `<button data-a="leave">Abbandona e torna in città</button>` : ""}
      </nav>`, (m) => {
      m.querySelector("[data-a=resume]").onclick = () => { sfx("ui"); this.closeMenu(); };
      m.querySelector("[data-a=controls]").onclick = () => this.controls(() => this.pause2());
      m.querySelector("[data-a=archive]").onclick = () => this.archive(() => this.pause2());
      m.querySelector("[data-a=leave]")?.addEventListener("click", () => { this.closeMenu(); this.game.goto("city", this.game.world.scene.name); });
    });
  }
  pause2() { this.menuOpen = false; this.pause(); }
  archive(back) {
    const save = this.game.save;
    const items = FRAGMENTS.map((f) => {
      const got = save.fragments.includes(f.id);
      const hint = f.trigger.wave ? `Ondata ${f.trigger.wave}` : f.trigger.floor ? `Piano ${f.trigger.floor} del Pozzo` : "";
      return `<li class="${got ? "got" : "locked"}">${got ? `<button data-f="${f.id}">${f.title}</button>` : `<span>Frammento sigillato</span><small>${hint}</small>`}</li>`;
    }).join("");
    this.openMenu("archive", `
      <h3>Archivio dei frammenti</h3>
      <p class="sub">${save.fragments.length} di ${FRAGMENTS.length} recuperati. Ondata migliore: ${save.bestWave}. Piano più profondo: ${save.deepest}.</p>
      <ol class="frags">${items}</ol>
      <nav><button data-a="back">Chiudi</button></nav>`, (m) => {
      m.querySelectorAll("[data-f]").forEach((b) => (b.onclick = () => {
        const f = FRAGMENTS.find((x) => x.id === b.dataset.f);
        this.closeMenu();
        this.dialog(f.lines, () => (back ? back() : this.archive()));
      }));
      m.querySelector("[data-a=back]").onclick = () => { sfx("ui"); back ? back() : this.closeMenu(); };
    });
  }
  results(info) {
    this.openMenu("results", `
      <h3>Wren è caduta</h3>
      <p class="sub">${info}</p>
      <nav><button data-a="home">Risvegliati a casa</button></nav>`, (m) => {
      m.querySelector("[data-a=home]").onclick = () => { sfx("confirm"); this.closeMenu(); this.game.goto("home", "death"); };
    });
  }
}
