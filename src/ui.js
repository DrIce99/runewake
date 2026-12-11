// The DOM layer over the canvas: HUD, callouts, dialogue and menus. Sized in game pixels through --u.
import { FRAGMENTS } from "./game/story.js";
import { sfx } from "./engine/audio.js";
import { ACTIONS, DEFAULT_BINDINGS, codeLabel } from "./engine/input.js";
import { MOVES, SKILLS, ULTS, MAX_LEVEL, xpFor } from "./game/moves.js";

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
      if (game.input.capturing) return;
      const advanceKey = k === " " || k === "enter" || game.input.codes("interact").includes(e.code) || game.input.codes("parry").includes(e.code);
      if (this.dialogQ && advanceKey) { e.preventDefault(); this.advance(); }
      else if (k === "escape") {
        if (!this.menuOpen) { if (game.world && !this.dialogQ) this.pause(); }
        else if (this.menuBack) { const b = this.menuBack; b(); }
        else if (this.menuKind !== "title" && this.menuKind !== "results") this.closeMenu();
      }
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
    this.keyLabels();
    const sv = this.game.save;
    $("#lvl").textContent = sv.level;
    $("#xp i").style.width = (sv.level >= MAX_LEVEL ? 100 : (sv.xp / xpFor(sv.level)) * 100) + "%";
    this.root.classList.toggle("in-combat", !!scene.combat);
  }
  keyLabels() {
    const b = this.game.settings.bindings, sig = JSON.stringify(b);
    if (sig === this.lastSig) return;
    this.lastSig = sig;
    const first = (a) => codeLabel(b[a].find(Boolean));
    $("#skill kbd").textContent = first("skill");
    $("#flux kbd").textContent = first("ult");
    $("#prompt kbd").textContent = first("interact");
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
  openMenu(kind, html, wire, back = null) {
    this.menuBack = back;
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
    this.menuBack = null;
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
        <button data-a="settings">Comandi e impostazioni</button>
      </nav>
      <p class="foot">Effetti e scheletro dei personaggi: pixelfx di Patch (MIT)</p>`, (m) => {
      m.querySelector("[data-a=new]").onclick = () => { sfx("confirm"); this.closeMenu(); this.game.newGame(); };
      m.querySelector("[data-a=continue]")?.addEventListener("click", () => { sfx("confirm"); this.closeMenu(); this.game.continueGame(); });
      m.querySelector("[data-a=settings]").onclick = () => { sfx("ui"); this.settings(() => this.title(hasSave)); };
    });
  }
  settings(back) {
    const st = this.game.settings, B = st.bindings;
    const rows = ACTIONS.map(([id, label]) => `
      <div class="bind"><span>${label}</span>
        <button class="slot" data-b="${id}" data-i="0">${codeLabel(B[id][0])}</button>
        <button class="slot" data-b="${id}" data-i="1">${codeLabel(B[id][1])}</button>
      </div>`).join("");
    this.openMenu(this.menuKind === "title" ? "title-settings" : "settings", `
      <h3>Comandi e impostazioni</h3>
      <section class="aim">
        <h4>Mira</h4>
        <div class="seg" role="radiogroup">
          <button class="opt" role="radio" data-aim="mouse" aria-checked="${st.aim === "mouse"}">Mirino</button>
          <button class="opt" role="radio" data-aim="move" aria-checked="${st.aim === "move"}">Movimento e aggancio</button>
        </div>
        <p class="hint">${st.aim === "mouse"
          ? "Wren colpisce verso il mirino del mouse. Una leggera correzione aiuta a centrare il nemico più vicino."
          : `Wren colpisce nella direzione in cui si muove, cercando da sola il nemico più vicino davanti a lei. ${codeLabel(B.lock[0] ?? B.lock[1])} aggancia o sgancia un bersaglio, la rotella cambia bersaglio.`}</p>
      </section>
      <section>
        <h4>Tasti</h4>
        <p class="hint">Clicca uno spazio e premi un tasto o un pulsante del mouse. Canc lo svuota, Esc annulla.</p>
        <div class="binds">${rows}</div>
      </section>
      <p class="rule"><b class="gold">Oro</b> puoi parare. <b class="hex">Magenta</b> devi schivare. Schiva all'ultimo per rallentare il tempo, poi attacca subito per il contrattacco. Senza direzione, la schivata è un passo indietro. Tieni premuta la schivata per correre: la corsa finisce quando ti fermi o con la schivata successiva.</p>
      <nav class="row"><button data-a="back">Indietro</button><button data-a="reset">Ripristina i predefiniti</button></nav>`, (m) => {
      const again = () => { this.menuKind = this.menuKind === "title-settings" ? "title" : "pause"; this.settings(back); };
      m.querySelectorAll("[data-aim]").forEach((b) => (b.onclick = () => { st.aim = b.dataset.aim; this.game.saveSettings(); sfx("confirm"); again(); }));
      m.querySelectorAll(".slot").forEach((b) => (b.onclick = () => this.capture(b, again)));
      m.querySelector("[data-a=reset]").onclick = () => { st.bindings = structuredClone(DEFAULT_BINDINGS); this.game.saveSettings(); sfx("confirm"); again(); };
      m.querySelector("[data-a=back]").onclick = () => { sfx("ui"); back(); };
    }, () => { sfx("ui"); back(); });
  }
  /** Listen for the next key or mouse button and bind it to one slot; a code bound elsewhere moves here. */
  capture(btn, done) {
    const inp = this.game.input, B = this.game.settings.bindings, id = btn.dataset.b, i = Number(btn.dataset.i);
    btn.textContent = "Premi un tasto";
    btn.classList.add("listening");
    inp.capturing = true;
    const finish = (code) => {
      removeEventListener("keydown", onKey, true);
      removeEventListener("mousedown", onMouse, true);
      setTimeout(() => { inp.capturing = false; inp.down.clear(); }, 0);
      if (code !== undefined) {
        for (const k of Object.keys(B)) B[k] = B[k].map((c) => (c === code ? null : c));
        B[id][i] = code;
        this.game.saveSettings();
        sfx("confirm");
      }
      done();
    };
    const onKey = (e) => {
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.code === "Escape") return finish();
      if (e.code === "Delete" || e.code === "Backspace") return finish(null);
      finish(e.code);
    };
    const onMouse = (e) => {
      e.preventDefault(); e.stopImmediatePropagation();
      // swallow the click that belongs to this press, and only that one
      const eat = (c) => { c.stopImmediatePropagation(); c.preventDefault(); };
      addEventListener("click", eat, { capture: true, once: true });
      addEventListener("auxclick", eat, { capture: true, once: true });
      setTimeout(() => { removeEventListener("click", eat, true); removeEventListener("auxclick", eat, true); }, 350);
      finish("Mouse" + e.button);
    };
    setTimeout(() => { addEventListener("keydown", onKey, true); addEventListener("mousedown", onMouse, true); }, 0);
  }
  pause() {
    if (this.game.state !== "play") return;
    sfx("ui");
    const inRun = this.game.world?.scene.combat;
    this.openMenu("pause", `
      <h3>Pausa</h3>
      <nav>
        <button data-a="resume">Riprendi</button>
        <button data-a="forge">Equipaggiamento</button>
        <button data-a="settings">Comandi e impostazioni</button>
        <button data-a="archive">Archivio dei frammenti</button>
        ${inRun ? `<button data-a="leave">Abbandona e torna in città</button>` : ""}
      </nav>`, (m) => {
      m.querySelector("[data-a=resume]").onclick = () => { sfx("ui"); this.closeMenu(); };
      m.querySelector("[data-a=settings]").onclick = () => { sfx("ui"); this.settings(() => this.pause2()); };
      m.querySelector("[data-a=archive]").onclick = () => this.archive(() => this.pause2());
      m.querySelector("[data-a=forge]").onclick = () => { sfx("ui"); this.forge(false, () => this.pause2()); };
      m.querySelector("[data-a=leave]")?.addEventListener("click", () => { this.closeMenu(); this.game.goto("city", this.game.world.scene.name); });
    });
  }
  pause2() { this.menuOpen = false; this.menuKind = "pause"; this.pause(); }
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
  /** The Forge: combo slots, ability and ultimate. Forging new ones (spending shards) only at home. */
  forge(atForge, back) {
    const g = this.game, sv = g.save, L = sv.level, lo = sv.loadout;
    this.forgeTab ??= "combo";
    this.forgeSlot ??= 0;
    const tab = this.forgeTab, again = () => this.forge(atForge, back);
    const need = L >= MAX_LEVEL ? "livello massimo" : `${sv.xp} su ${xpFor(L)} esperienza`;
    let body = "";
    if (tab === "combo") {
      const slots = [0, 1, 2, 3].map((i) => {
        const m = MOVES[lo.combo[i]];
        return `<button class="slot-pick ${m ? "" : "empty"}" data-slot="${i}" aria-pressed="${i === this.forgeSlot}"><b>${i + 1}</b><span>${m ? m.name : "vuoto"}</span></button>`;
      }).join("");
      const entries = Object.entries(MOVES).map(([id, m]) => {
        const locked = L < m.unlock, here = lo.combo[this.forgeSlot] === id;
        const hits = m.hits.length > 1 ? `${m.hits.length} colpi` : m.heavy ? "pesante" : "1 colpo";
        const btn = locked ? `<button class="act" disabled>Dal livello ${m.unlock}</button>` : here ? `<button class="act" disabled>Nello slot ${this.forgeSlot + 1}</button>` : `<button class="act equip" data-move="${id}">Metti nello slot ${this.forgeSlot + 1}</button>`;
        return `<div class="entry ${locked ? "locked" : ""} ${here ? "on" : ""}"><h5>${m.name} <span class="meta">${hits}</span></h5>${btn}<p>${m.desc}</p></div>`;
      }).join("");
      body = `<p class="hint">Scegli uno slot, poi la mossa. La combo si ferma al primo slot vuoto; l'ultimo colpo chiude la sequenza.</p>
        <div class="slots">${slots}</div>
        ${this.forgeSlot > 0 && lo.combo[this.forgeSlot] ? `<p><button class="act" data-clear="1">Svuota lo slot ${this.forgeSlot + 1}</button></p>` : ""}
        <div class="catalog">${entries}</div>`;
    } else {
      const isSkill = tab === "skill", table = isSkill ? SKILLS : ULTS, cur = isSkill ? lo.skill : lo.ult;
      const entries = Object.entries(table).map(([id, m]) => {
        const owned = sv.owned.includes(id), locked = L < m.unlock;
        let btn;
        if (cur === id) btn = `<button class="act" disabled>Equipaggiata</button>`;
        else if (owned) btn = `<button class="act equip" data-equip="${id}">Equipaggia</button>`;
        else if (locked) btn = `<button class="act" disabled>Dal livello ${m.unlock}</button>`;
        else if (!atForge) btn = `<button class="act" disabled>Forgiala a casa</button>`;
        else btn = `<button class="act buy" data-buy="${id}" ${sv.shards < m.price ? "disabled" : ""}>Forgia: ${m.price} frammenti</button>`;
        const meta = isSkill ? `${m.cost} Etere` : "Flusso pieno";
        return `<div class="entry ${locked && !owned ? "locked" : ""} ${cur === id ? "on" : ""}"><h5>${m.name} <span class="meta">${meta}</span></h5>${btn}<p>${m.desc}</p></div>`;
      }).join("");
      body = `<p class="hint">${isSkill ? `Si lancia con ${codeLabel(g.settings.bindings.skill[0])}. L'Etere si ricarica colpendo, schivando e parando.` : `Si scatena con ${codeLabel(g.settings.bindings.ult[0])} quando il Flusso è pieno.`}</p><div class="catalog">${entries}</div>`;
    }
    this.openMenu("forge", `
      <h3>${atForge ? "Forgia" : "Equipaggiamento"}</h3>
      <p class="sub">Livello ${L}, ${need}. Frammenti: ${sv.shards}.</p>
      <div class="tabs" role="tablist">
        <button class="tab" role="tab" data-tab="combo" aria-selected="${tab === "combo"}">Combo</button>
        <button class="tab" role="tab" data-tab="skill" aria-selected="${tab === "skill"}">Abilità</button>
        <button class="tab" role="tab" data-tab="ult" aria-selected="${tab === "ult"}">Suprema</button>
      </div>
      ${body}
      <nav class="row"><button data-a="back">Chiudi</button></nav>`, (m) => {
      const save = () => { g.persist(); sfx("confirm"); again(); };
      m.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => { this.forgeTab = b.dataset.tab; sfx("ui"); again(); }));
      m.querySelectorAll("[data-slot]").forEach((b) => (b.onclick = () => {
        const i = Number(b.dataset.slot);
        // a slot after an empty one would never be reached: pick the first empty instead
        const firstEmpty = lo.combo.findIndex((id) => !MOVES[id]);
        this.forgeSlot = firstEmpty !== -1 && i > firstEmpty ? firstEmpty : i;
        sfx("ui"); again();
      }));
      m.querySelectorAll("[data-move]").forEach((b) => (b.onclick = () => { lo.combo[this.forgeSlot] = b.dataset.move; save(); }));
      m.querySelector("[data-clear]")?.addEventListener("click", () => { lo.combo = lo.combo.slice(0, this.forgeSlot); save(); });
      m.querySelectorAll("[data-equip]").forEach((b) => (b.onclick = () => { lo[tab === "skill" ? "skill" : "ult"] = b.dataset.equip; save(); }));
      m.querySelectorAll("[data-buy]").forEach((b) => (b.onclick = () => {
        const id = b.dataset.buy, item = (tab === "skill" ? SKILLS : ULTS)[id];
        if (sv.shards < item.price) return;
        sv.shards -= item.price;
        sv.owned.push(id);
        lo[tab === "skill" ? "skill" : "ult"] = id;
        g.ui.banner("Forgiata", item.name);
        save();
      }));
      m.querySelector("[data-a=back]").onclick = () => { sfx("ui"); back ? back() : this.closeMenu(); };
    }, () => { sfx("ui"); back ? back() : this.closeMenu(); });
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
