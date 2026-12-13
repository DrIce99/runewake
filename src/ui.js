// The DOM layer over the canvas: HUD, callouts, dialogue and menus. Sized in game pixels through --u.
import { FRAGMENTS } from "./game/story.js";
import { sfx } from "./engine/audio.js";
import { ACTIONS, DEFAULT_BINDINGS, codeLabel } from "./engine/input.js";
import { MOVES, COUNTERS, DEFAULT_COUNTER, CHARGED, DEFAULT_CHARGED, CHARGE_LEVELS, POSTURES, SKILLS, ULTS, MAX_LEVEL, xpFor } from "./game/moves.js";
import { drawMap, explored } from "./minimap.js";
import { WEAPONS, WEAPON_MAX, wxpFor, equipped } from "./game/weapons.js";
import { SPELLS, SPELL_IDS, spellSlots, book } from "./game/spells.js";
import { MATERIALS, MATERIAL_SLOTS, RARITY, bag } from "./game/materials.js";
import { ATTRS, ATTR_IDS, spent, free, earned, attrMods } from "./game/points.js";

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
      if (e.target?.closest?.("input, textarea") && k !== "escape") return; // typing a name or a room code
      const advanceKey = k === " " || k === "enter" || game.input.codes("interact").includes(e.code) || game.input.codes("parry").includes(e.code);
      if (this.dialogQ && advanceKey) { e.preventDefault(); this.advance(); }
      else if (this.dialogQ && k === "escape") { e.preventDefault(); this.skipDialog(); }
      else if (k !== "escape") { if (!e.repeat) this.shortcut(e); }
      else if (k === "escape") {
        if (!this.menuOpen) { if (game.world && !this.dialogQ) this.pause(); }
        else if (this.menuBack) { const b = this.menuBack; b(); }
        else if (this.menuKind !== "title" && this.menuKind !== "results") this.closeMenu();
      }
    });
    $("#dialog").addEventListener("click", () => this.advance());
    this.mini = $("#minimap");
    this.miniCtx = this.mini.getContext("2d");
    this.miniImg = this.miniCtx.createImageData(this.mini.width, this.mini.height);
    this.mini.hidden = true;
    this.mini.addEventListener("click", () => { if (game.state === "play" && !this.menuOpen && !this.dialogQ) { sfx("ui"); this.map(); } });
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
    // the ability box shows what's equipped; a posture shows which one is active, the mantle whether it's up
    const sk = SKILLS[this.game.save.loadout.skill], label = !sk ? "" : sk.id === "posture" || this.game.save.loadout.skill === "posture" ? POSTURES[p.posture ?? 0].name
      : this.game.save.loadout.skill === "mantello" ? (p.mantle ? "Mantello on" : "Mantello") : (sk.short ?? sk.name.split(" ")[0]);
    if (this.skillLabel !== label) { this.skillLabel = label; $("#skill span").textContent = label; }
    $("#skill").classList.toggle("ready", sk ? (sk.passive ? true : p.aether >= sk.cost) : false);
    this.spellBar(p);
    // the weapon in hand, its level, and the swap key (dim when there's no second weapon)
    const eq = equipped(this.game.save), alt = this.game.save.equip?.alt;
    const wl = `${eq.def.name.split(" ")[0]} ${eq.st.level}`;
    if (this.weaponLabel !== wl) { this.weaponLabel = wl; $("#weapon span").textContent = wl; }
    $("#weapon").classList.toggle("ready", !!alt);
    $("#skill").dataset.tone = this.game.save.loadout.skill === "posture" ? POSTURES[p.posture ?? 0].color : p.mantle ? "etere" : "";
    $("#flux").style.setProperty("--f", (p.flux / 100).toFixed(3));
    $("#flux").classList.toggle("ready", p.flux >= 100);
    document.querySelectorAll("#charges b").forEach((b, i) => b.classList.toggle("on", i < p.dashCharges));
    this.root.classList.toggle("low", hp < 0.3 && p.alive);
    this.keyLabels();
    const sv = this.game.save;
    $("#lvl").textContent = sv.level;
    $("#xp i").style.width = (sv.level >= MAX_LEVEL ? 100 : (sv.xp / xpFor(sv.level)) * 100) + "%";
    this.root.classList.toggle("in-combat", !!scene.combat);
    this.minimap();
  }
  /** The minimap: 2 px per tile around Wren, refreshed ten times a second. */
  minimap() {
    const w = this.game.world, now = performance.now();
    this.mini.hidden = !w || this.game.state !== "play";
    if (this.mini.hidden || now - (this.miniAt ?? 0) < 100) return;
    this.miniAt = now;
    const p = w.player;
    drawMap(this.miniImg, w, p.x / 16, p.y / 16, 2);
    this.miniCtx.putImageData(this.miniImg, 0, 0);
  }
  /** The whole level, fitted to the screen, with what's still unexplored left dark. */
  map() {
    const w = this.game.world, L = w.level, CW = 440, CH = 216;
    // frame what has been explored (with a margin), as large as it fits: the map zooms out as you explore
    let bx0 = L.w, by0 = L.h, bx1 = 0, by1 = 0;
    for (let ty = 0; ty < L.h; ty++) for (let tx = 0; tx < L.w; tx++) if (L.seen?.[ty * L.w + tx]) { bx0 = Math.min(bx0, tx); by0 = Math.min(by0, ty); bx1 = Math.max(bx1, tx); by1 = Math.max(by1, ty); }
    if (bx1 < bx0) { bx0 = 0; by0 = 0; bx1 = L.w - 1; by1 = L.h - 1; }
    const bw = bx1 - bx0 + 9, bh = by1 - by0 + 9;
    const s = Math.max(1, Math.min(8, Math.floor(Math.min(CW / bw, CH / bh))));
    const mcx = (bx0 + bx1 + 1) / 2, mcy = (by0 + by1 + 1) / 2;
    const pct = Math.round(explored(L) * 100), sc = w.scene;
    const rooms = sc.rooms ? `Sale liberate: ${sc.rooms.filter((r) => r.state === "cleared").length} di ${sc.rooms.length}.` : "";
    this.openMenu("map", `
      <h3>${sc.title}${sc.subtitle ? ` <small>${sc.subtitle}</small>` : ""}</h3>
      <p class="sub">Esplorato: ${pct}%. ${rooms}</p>
      <canvas class="bigmap" width="${CW}" height="${CH}"></canvas>
      <div class="legend">
        <span><i style="background:#3ff0d8"></i>Wren</span><span><i style="background:#ff3d7f"></i>Hexborn in vista</span>
        <span><i style="background:#9ffbee"></i>Uscite e scale</span><span><i style="background:#f2b63d"></i>Persone e luoghi</span>
        ${sc.rooms ? `<span><i style="background:#4a1f3d"></i>Sale ancora da liberare</span>` : ""}<span><i style="background:#8c86ad"></i>Muri</span>
      </div>
      <nav class="row"><button data-a="back">Chiudi ${this.kbd("map")}</button></nav>`, (m) => {
      const cv = m.querySelector(".bigmap"), ctx = cv.getContext("2d"), img = ctx.createImageData(CW, CH);
      drawMap(img, w, mcx, mcy, s, { full: true });
      ctx.putImageData(img, 0, 0);
      m.querySelector("[data-a=back]").onclick = () => { sfx("ui"); this.closeMenu(); };
    });
  }
  /**
   * The grimoire: the pages you've learned, and the slots where you memorize them (cast with 1-4). Click a slot to
   * pick it, then "Memorizza" on a page puts that spell there.
   */
  grimoire(back = null) {
    const g = this.game, sv = g.save, b = book(sv), n = spellSlots(sv.level);
    this.grimSlot = Math.min(this.grimSlot ?? 0, n - 1);
    const slots = [0, 1, 2, 3].map((i) => {
      if (i >= n) return `<button class="slot locked" disabled><kbd>${this.key("spell" + (i + 1))}</kbd> Dal livello ${i === 2 ? 5 : 10}</button>`;
      const id = b.slots[i], s = SPELLS[id];
      return `<button class="slot ${this.grimSlot === i ? "sel" : ""}" data-gs="${i}"><kbd>${this.key("spell" + (i + 1))}</kbd> ${s ? s.name : "vuoto"}</button>`;
    }).join("");
    const pages = SPELL_IDS.map((id) => {
      const s = SPELLS[id], known = b.known.includes(id);
      if (!known) return `<div class="entry locked"><h5>Pagina vuota</h5><button class="act" disabled>Da trovare</button><p>${s.found}.</p></div>`;
      const at = b.slots.indexOf(id), mem = at !== -1 && at < n;
      const btn = mem ? `<span class="acts"><button class="act" disabled>Tasto ${this.key("spell" + (at + 1))}</button><button class="act" data-forget="${id}">Togli</button></span>` : `<button class="act equip" data-mem="${id}">Memorizza</button>`;
      return `<div class="entry ${mem ? "on" : ""}"><h5>${s.name} <span class="meta">${s.el}, ${s.cost} Etere, ${s.cd} s</span></h5>${btn}<p>${s.desc}</p></div>`;
    }).join("");
    this.openMenu("grimoire", `
      <h3>Grimorio</h3>
      <p class="sub">Pagine imparate: ${b.known.length} di ${SPELL_IDS.length}. Le pergamene si trovano in casa, nel Pozzo e nell'Arena.</p>
      <div class="slots">${slots}</div>
      <p class="hint">Scegli uno slot, poi memorizza un incantesimo. Gli incantesimi memorizzati si lanciano coi tasti ${this.key("spell1")}-${this.key("spell4")}: costano Etere e hanno un tempo di ricarica.</p>
      <div class="catalog">${pages}</div>
      <nav class="row"><button data-a="back">Chiudi ${this.kbd("grimoire")}</button></nav>`, (m) => {
      const again = () => { g.persist(); this.grimoire(back); };
      m.querySelectorAll("[data-gs]").forEach((el) => (el.onclick = () => { this.grimSlot = Number(el.dataset.gs); sfx("ui"); again(); }));
      m.querySelectorAll("[data-mem]").forEach((el) => (el.onclick = () => {
        const id = el.dataset.mem, old = b.slots.indexOf(id);
        if (old !== -1) b.slots[old] = null;
        b.slots[this.grimSlot] = id; sfx("confirm"); again();
      }));
      m.querySelectorAll("[data-forget]").forEach((el) => (el.onclick = () => { b.slots[b.slots.indexOf(el.dataset.forget)] = null; sfx("ui"); again(); }));
      m.querySelector("[data-a=back]").onclick = () => { sfx("ui"); back ? back() : this.closeMenu(); };
    });
  }
  /**
   * Online play (PeerJS): open a room and share its 5-letter code, or type a friend's code to join. Up to 4 players;
   * the host leads (scene changes, foes), everyone keeps their own loot.
   */
  online(back = null) {
    const g = this.game, co = g.coop, me = g.settings;
    const players = [...co.infos.entries()].sort((a, b) => a[1].slot - b[1].slot).map(([id, i]) =>
      `<li><b class="s${i.slot}">${(i.name || "Wren").replace(/[<>&]/g, "")}</b> <span class="meta">liv. ${i.lv}${i.slot === 0 ? ", host" : ""}${id === co.myId ? ", tu" : ""}</span></li>`).join("");
    const body = !co.active ? `
        <div class="lobby">
          <section><h4>Crea una stanza</h4><p class="hint">Diventi l'host: gli altri entrano col codice e ti seguono in città, nell'Arena e nel Pozzo.</p>
            <nav class="row"><button data-a="host" ${co.peer ? "disabled" : ""}>Crea una stanza</button></nav></section>
          <section><h4>Entra in una stanza</h4><p class="hint">Scrivi il codice che ti ha dato l'host.</p>
            <div class="joinrow"><input id="room-code" maxlength="5" placeholder="CODICE" autocomplete="off" spellcheck="false"><button data-a="join" ${co.peer ? "disabled" : ""}>Entra</button></div></section>
        </div>` : `
        ${co.isHost ? `<div class="roomcode"><span class="meta">Codice della stanza</span><b>${co.code}</b><button data-a="copy">Copia il codice</button></div>` : `<p class="sub">Sei nella stanza ${co.code}. Decide l'host dove andare.</p>`}
        <h4>Giocatori ${co.count} di 4</h4><ul class="players">${players}</ul>`;
    this.openMenu("online", `
      <h3>Gioca con gli amici</h3>
      <label class="field"><span>Il tuo nome</span><input id="nick" maxlength="12" value="${(me.nick || "Wren").replace(/"/g, "")}" autocomplete="off" spellcheck="false" ${co.active ? "disabled" : ""}></label>
      ${body}
      <p class="netstatus">${co.status || ""}</p>
      <nav class="row">${co.active ? `<button data-a="leave">${co.isHost ? "Chiudi la stanza" : "Esci dalla stanza"}</button>` : ""}<button data-a="back">Indietro</button></nav>`, (m) => {
      const again = () => { if (this.menuKind === "online" && this.menuOpen) this.online(back); };
      this.offCoop?.(); this.offCoop = co.onChange(again);
      const nick = m.querySelector("#nick");
      nick.onchange = () => { me.nick = nick.value.trim().slice(0, 12) || "Wren"; g.saveSettings(); };
      m.querySelector("[data-a=host]")?.addEventListener("click", () => { nick.onchange(); sfx("ui"); co.host(); again(); });
      const code = m.querySelector("#room-code");
      const join = () => { nick.onchange(); sfx("ui"); co.join(code.value); again(); };
      m.querySelector("[data-a=join]")?.addEventListener("click", join);
      code?.addEventListener("keydown", (e) => { if (e.key === "Enter") join(); });
      m.querySelector("[data-a=copy]")?.addEventListener("click", () => { navigator.clipboard?.writeText(co.code); this.callout("Codice copiato", "etere"); });
      m.querySelector("[data-a=leave]")?.addEventListener("click", () => { sfx("ui"); co.leave(co.isHost ? "Stanza chiusa" : "Sei uscita dalla stanza"); again(); });
      m.querySelector("[data-a=back]").onclick = () => { sfx("ui"); this.offCoop?.(); back ? back() : this.closeMenu(); };
    });
  }
  /** The party, above Wren's own life bar: name, level and life of everyone else. */
  party(list) {
    const el = (this.partyEl ??= document.getElementById("party"));
    const sig = list.map((p) => `${p.name}|${p.lv}|${p.alive}|${Math.round((p.hp / Math.max(1, p.maxHp)) * 40)}`).join(",");
    if (sig === this.partySig) return;
    this.partySig = sig;
    el.innerHTML = list.map((p) => `<div class="pm s${p.slot}${p.alive ? "" : " down"}"><span class="pn">${String(p.name).replace(/[<>&]/g, "")}</span><span class="pl">liv. ${p.lv}</span><i style="--f:${Math.max(0, Math.min(1, p.hp / Math.max(1, p.maxHp)))}"></i></div>`).join("");
  }
  /**
   * A choice: a short list of options (blessings, forge work, teleport destinations). Picking one closes the menu
   * and runs it; a disabled option shows why.
   */
  choice(title, sub, opts) {
    sfx("ui");
    this.openMenu("choice", `
      <h3>${title}</h3>
      ${sub ? `<p class="sub">${sub}</p>` : ""}
      <div class="choices">${opts.map((o, i) => `<button class="choice" data-c="${i}" ${o.disabled ? "disabled" : ""}><b>${o.label}</b>${o.meta ? `<span class="meta">${o.meta}</span>` : ""}<span class="cd">${o.desc ?? ""}</span></button>`).join("")}</div>
      <nav class="row"><button data-a="back">Chiudi <kbd>Esc</kbd></button></nav>`, (m) => {
      m.querySelectorAll("[data-c]").forEach((b) => (b.onclick = () => { const o = opts[Number(b.dataset.c)]; this.closeMenu(); o.pick(); }));
      m.querySelector("[data-a=back]").onclick = () => { sfx("ui"); this.closeMenu(); };
    });
  }
  /**
   * Statistics (C): Wren's numbers with the skill points to spend, and every owned weapon with its moves and the
   * base damage of each blow (and what it does now, with level, points and materials).
   */
  stats(back = null) {
    const g = this.game, sv = g.save, st = g.stats, p = g.world?.player, pts = spent(sv), left = free(sv);
    const atHome = g.world?.scene?.name === "home";
    const tab = this.statTab ??= "char";
    const e = equipped(sv), wd = e.def;
    const pct = (v, d = 0) => `${(v * 100).toFixed(d)}%`;
    let body = "";
    if (tab === "char") {
      const rows = [
        ["Livello", `${sv.level}${sv.level < MAX_LEVEL ? ` (${sv.xp} / ${xpFor(sv.level)} XP)` : " (massimo)"}`],
        ["Vita", `${Math.ceil(p?.hp ?? st.maxHp)} / ${st.maxHp}`],
        ["Rigenerazione", st.regen ? `${st.regen.toFixed(2)} al secondo` : "nessuna"],
        ["Attacco", `x${st.dmg.toFixed(2)}`],
        ["Critico", `${pct(0.12 + (wd.crit ?? 0) + st.critRate, 1)} (danno ${pct(1.5 + st.critDmg)})`],
        ["Stordimento", `+${pct(st.daze)}`],
        ["Etere dai colpi", `+${pct(st.aether)}`],
        ["Stance", `${Math.round((wd.poise ?? 18) * (1 + st.poise))} (${wd.name})`],
      ];
      const extra = [
        st.leech && ["Furto vita", pct(st.leech)], st.burn && ["Bruciatura", `${st.burn} danni/s`], st.frost && ["Gelo", pct(st.frost)],
        st.extraHit && ["Colpi extra", `+${st.extraHit} per mossa`], st.flurryHits && ["Raffiche", `+${st.flurryHits} colpi`],
        st.charged && ["Attacco caricato", `+${pct(st.charged)}`], st.lowHp && ["A vita bassa", `+${pct(st.lowHp)} danno`],
        st.perfectHeal && ["Cura sulla perfetta", `${st.perfectHeal} vita`], st.perfect && ["Finestra perfetta", `+${pct(st.perfect)}`],
        st.sprint && ["Corsa", `+${pct(st.sprint)}`], st.flux && ["Flusso", `+${pct(st.flux)}`],
      ].filter(Boolean);
      const attrs = ATTR_IDS.map((id) => {
        const a = ATTRS[id], n = pts[id];
        return `<div class="attr"><span class="an">${a.name}</span><span class="ap">${n}</span><span class="av">${n ? a.fmt(attrMods(id, n)) : ""}</span>
          <span class="ab">${atHome && n ? `<button class="act" data-minus="${id}">-</button>` : ""}<button class="act" data-plus="${id}" ${left ? "" : "disabled"}>+</button></span>
          <p>${a.desc} Un punto: ${a.fmt(attrMods(id, 1))}.</p></div>`;
      }).join("");
      body = `
        <div class="stat-cols">
          <section><h4>Wren</h4><dl class="sheet">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>
            ${extra.length ? `<h4>Dai materiali</h4><dl class="sheet">${extra.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>` : ""}</section>
          <section><h4>Punti abilità <span class="meta">${left} da spendere, ${earned(sv)} guadagnati</span></h4>
            <p class="hint">Un punto a ogni livello. ${atHome ? "A casa puoi anche toglierli e ridistribuirli." : "Per ridistribuirli torna a casa."}</p>
            <div class="attrs">${attrs}</div>
            ${atHome ? `<nav class="row"><button data-a="respec">Ridistribuisci tutto</button></nav>` : ""}</section>
        </div>`;
    } else {
      const owned = Object.keys(sv.weapons ?? {}).filter((id) => WEAPONS[id]);
      const sel = this.statWeapon && owned.includes(this.statWeapon) ? this.statWeapon : e.id;
      const W = WEAPONS[sel], ws = sv.weapons[sel];
      const now = (h) => Math.round(h.dmg * st.dmg);
      const hitsOf = (m) => m.hits.map((h) => {
        const n = h.shot?.n ?? 1, b = Math.round(h.dmg);
        return `${n > 1 ? `${n}x` : ""}${b}<small>${now(h) !== b ? `→${now(h)}` : ""}</small>`;
      }).join(" + ");
      const total = (m) => Math.round(m.hits.reduce((a, h) => a + h.dmg * (h.shot?.n ?? 1), 0));
      const group = (title, table, inUse) => Object.entries(table ?? {}).map(([id, m]) => {
        const locked = (m.unlock ?? 1) > ws.level, on = inUse(id);
        return `<tr class="${locked ? "locked" : on ? "on" : ""}"><td>${title}</td><td>${m.name}${locked ? ` <span class="meta">liv. ${m.unlock}</span>` : on ? ` <span class="meta">in uso</span>` : ""}</td><td>${hitsOf(m)}</td><td>${total(m)}</td></tr>`;
      }).join("");
      const rows = group("Combo", W.combo, (id) => ws.combo?.includes(id)) + group("Caricato", W.charged, (id) => ws.charged === id)
        + group("Contrattacco", W.counter, (id) => ws.counter === id) + (W.dash ? group("Scatto", { dash: W.dash }, () => true) : "");
      body = `
        <div class="wtabs">${owned.map((id) => `<button class="opt" data-w="${id}" aria-pressed="${id === sel}">${WEAPONS[id].name}</button>`).join("")}</div>
        <dl class="sheet inline"><dt>Livello</dt><dd>${ws.level}${ws.level < WEAPON_MAX ? ` (${ws.xp} / ${wxpFor(ws.level)})` : " (massimo)"}</dd>
          <dt>Danno</dt><dd>x${(W.dmg ?? 1).toFixed(2)}</dd><dt>Velocità</dt><dd>x${(W.speed ?? 1).toFixed(2)}</dd>
          <dt>Stordimento</dt><dd>x${(W.daze ?? 1).toFixed(2)}</dd><dt>Critico</dt><dd>+${pct(W.crit ?? 0)}</dd><dt>Stance</dt><dd>${W.poise}</dd></dl>
        <p class="hint">Danno base di ogni colpo; dopo la freccia, quanto fa adesso con livello, punti e materiali (prima dei critici). L'ultima colonna è il totale base della mossa.</p>
        <table class="moves"><thead><tr><th>Tipo</th><th>Mossa</th><th>Colpi</th><th>Totale</th></tr></thead><tbody>${rows}</tbody></table>`;
    }
    this.openMenu("stats", `
      <h3>Statistiche</h3>
      <div class="wtabs top"><button class="opt" data-tab="char" aria-pressed="${tab === "char"}">Personaggio${left ? ` <span class="badge">${left}</span>` : ""}</button><button class="opt" data-tab="wpn" aria-pressed="${tab === "wpn"}">Armi</button></div>
      ${body}
      <nav class="row close"><button data-a="back">Chiudi ${this.kbd("stats")}</button></nav>`, (m) => {
      const again = () => { g.refreshStats(); g.persist(); this.stats(back); };
      m.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => { this.statTab = b.dataset.tab; sfx("ui"); this.stats(back); }));
      m.querySelectorAll("[data-w]").forEach((b) => (b.onclick = () => { this.statWeapon = b.dataset.w; sfx("ui"); this.stats(back); }));
      m.querySelectorAll("[data-plus]").forEach((b) => (b.onclick = () => { if (free(sv) > 0) { pts[b.dataset.plus]++; sfx("confirm"); again(); } }));
      m.querySelectorAll("[data-minus]").forEach((b) => (b.onclick = () => { if (pts[b.dataset.minus] > 0) { pts[b.dataset.minus]--; sfx("ui"); again(); } }));
      m.querySelector("[data-a=respec]")?.addEventListener("click", () => { for (const id of ATTR_IDS) pts[id] = 0; sfx("confirm"); again(); });
      m.querySelector("[data-a=back]").onclick = () => { sfx("ui"); back ? back() : this.closeMenu(); };
    });
  }
  /** The memorized spells under the abilities: key, name, and a cooldown that drains. */
  spellBar(p) {
    const sv = this.game.save, b = book(sv), n = spellSlots(sv.level), el = this.spellsEl ??= document.getElementById("spells");
    const sig = b.slots.slice(0, n).join(",");
    if (this.spellSig !== sig) {
      this.spellSig = sig;
      el.innerHTML = b.slots.slice(0, n).map((id, i) => id ? `<div class="sp" data-id="${id}"><kbd>${this.key("spell" + (i + 1))}</kbd><span>${SPELLS[id].name.split(" ").at(-1)}</span><i></i></div>` : "").join("");
    }
    for (const d of el.children) {
      const id = d.dataset.id, s = SPELLS[id], cd = p.spellCd?.[id] ?? 0;
      d.querySelector("i").style.height = `${(cd / s.cd) * 100}%`;
      d.classList.toggle("ready", cd <= 0 && p.aether >= s.cost);
    }
  }
  keyLabels() {
    const b = this.game.settings.bindings, sig = JSON.stringify(b);
    if (sig === this.lastSig) return;
    this.lastSig = sig;
    const first = (a) => codeLabel(b[a].find(Boolean));
    $("#skill kbd").textContent = first("skill");
    $("#flux kbd").textContent = first("ult");
    $("#prompt kbd").textContent = first("interact");
    $("#weapon kbd").textContent = first("swap");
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
  /** Esc in a dialogue: jump to its end (the story it unlocked stays in the Archive). */
  skipDialog() {
    if (!this.dialogQ) return;
    this.typing = null; clearInterval(this.typeTimer);
    this.dialogQ.lines = this.dialogQ.lines.slice(-1);
    this.advance();
  }

  // ------------------------------------------------------------ shortcuts
  /** The label of an action's first key, for hints. */
  key(a) { return codeLabel(this.game.settings.bindings[a]?.find(Boolean)); }
  kbd(a) { const c = this.game.settings.bindings[a]?.find(Boolean); return c ? `<kbd>${codeLabel(c)}</kbd>` : ""; }
  /** Menu and quality-of-life keys. Each menu key opens its menu from anywhere in play, and closes it if it's open. */
  shortcut(e) {
    const g = this.game, is = (a) => g.input.codes(a).includes(e.code), kind = this.menuKind, open = this.menuOpen;
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (is("fullscreen")) { stop(); return g.toggleFullscreen(); }
    if (is("screenshot")) { stop(); return g.screenshot(); }
    if (this.dialogQ || g.trans) return;
    // keys inside the equipment screen: Q/E (or arrows) change tab, 1-4 pick a combo slot
    if (open && kind === "forge" && this.forgeArgs) {
      const tabs = ["weapons", "materials", "combo", "charged", "counter", "skill", "ult"], i = tabs.indexOf(this.forgeTab);
      const step = e.code === "KeyQ" || e.code === "ArrowLeft" ? -1 : e.code === "KeyE" || e.code === "ArrowRight" ? 1 : 0;
      if (step) { stop(); this.forgeTab = tabs[(i + step + tabs.length) % tabs.length]; sfx("ui"); return this.forge(...this.forgeArgs); }
      const n = /^Digit([1-4])$/.exec(e.code)?.[1];
      if (n && this.forgeTab === "combo") {
        stop();
        const { def, st } = equipped(g.save), want = Number(n) - 1, firstEmpty = st.combo.findIndex((id) => !def.combo[id]);
        this.forgeSlot = firstEmpty !== -1 && want > firstEmpty ? firstEmpty : want;
        sfx("ui"); return this.forge(...this.forgeArgs);
      }
    }
    if (kind === "results") return;
    // the title screen only has settings
    if (g.state !== "play") {
      if (is("settings")) {
        stop();
        if (kind === "title") { sfx("ui"); this.settings(() => this.title(g.save.started)); }
        else if (kind === "title-settings") { sfx("ui"); this.title(g.save.started); }
      }
      return;
    }
    if (is("hud")) { stop(); const off = this.root.classList.toggle("hud-off"); return this.callout(off ? `Interfaccia nascosta: ${this.key("hud")} per riaverla` : "Interfaccia visibile", "etere"); }
    const toggle = (want, openIt) => {
      stop();
      if (open && kind === want) { sfx("ui"); return this.closeMenu(); }
      if (open) this.menuOpen = false; // switch straight from one menu to another
      sfx("ui"); openIt();
    };
    if (is("pause")) return toggle("pause", () => this.pause());
    if (is("map")) return toggle("map", () => this.map());
    if (is("grimoire")) return toggle("grimoire", () => this.grimoire());
    if (is("stats")) return toggle("stats", () => this.stats());
    if (is("camera")) { if (!this.menuOpen) this.game.cyclePersp(); return; }
    if (is("gear")) return toggle("forge", () => { this.menuKind = "play"; this.forge(false, null); });
    if (is("settings")) return toggle("settings", () => { this.menuKind = "play"; this.settings(() => this.closeMenu()); });
    if (is("archive")) return toggle("archive", () => this.archive(null));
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
        <button data-a="online">Gioca con gli amici</button>
        <button data-a="settings">Comandi e impostazioni</button>
      </nav>
      <p class="foot">Effetti e scheletro dei personaggi: pixelfx di Patch (MIT)</p>`, (m) => {
      m.querySelector("[data-a=new]").onclick = () => { sfx("confirm"); this.closeMenu(); this.game.newGame(); };
      m.querySelector("[data-a=continue]")?.addEventListener("click", () => { sfx("confirm"); this.closeMenu(); this.game.continueGame(); });
      m.querySelector("[data-a=settings]").onclick = () => { sfx("ui"); this.settings(() => this.title(hasSave)); };
      // into the game first (your save, or a new one), then the lobby
      m.querySelector("[data-a=online]").onclick = () => { sfx("confirm"); this.closeMenu(); hasSave ? this.game.continueGame() : this.game.newGame(); setTimeout(() => this.online(), 900); };
    });
  }
  settings(back) {
    const st = this.game.settings, B = st.bindings;
    const row = ([id, label]) => `
      <div class="bind"><span>${label}</span>
        <button class="slot" data-b="${id}" data-i="0">${codeLabel(B[id][0])}</button>
        <button class="slot" data-b="${id}" data-i="1">${codeLabel(B[id][1])}</button>
      </div>`;
    const rows = ACTIONS.filter((a) => !a[2]).map(row).join(""), menuRows = ACTIONS.filter((a) => a[2] === "menu").map(row).join("");
    const pct = (v) => Math.round(v * 100) + "%";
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
        <h4>Scorciatoie</h4>
        <p class="hint">Aprono e chiudono i menu da qualsiasi punto. Esc mette sempre in pausa e torna indietro; in un dialogo lo salta.</p>
        <div class="binds">${menuRows}</div>
      </section>
      <section class="game-opts">
        <h4>Gioco</h4>
        <label class="range">Volume<input type="range" data-set="volume" min="0" max="1" step="0.05" value="${st.volume}"><output>${pct(st.volume)}</output></label>
        <label class="range">Scossoni dello schermo<input type="range" data-set="shake" min="0" max="1.5" step="0.1" value="${st.shake}"><output>${pct(st.shake)}</output></label>
        <label class="range">Sensibilità della camera<input type="range" data-set="sens" min="0.2" max="3" step="0.1" value="${st.sens}"><output>${pct(st.sens)}</output></label>
        <div class="seg">
          <button class="opt" data-flag="numbers" aria-pressed="${st.numbers}">Numeri del danno</button>
          <button class="opt" data-flag="autoPause" aria-pressed="${st.autoPause}">Pausa se cambi finestra</button>
          <button class="opt" data-flag="shadows" aria-pressed="${st.shadows}">Ombre dinamiche</button>
          <button class="opt" data-flag="lighting" aria-pressed="${st.lighting}">Luci realistiche</button>
          <button class="opt" data-flag="fitView" aria-pressed="${st.fitView}">Adatta la vista allo schermo</button>
          <button class="opt" data-a="persp" aria-pressed="${st.camera === "third" || st.persp > 0}">Camera: ${st.camera === "third" ? "terza persona" : `dall'alto, prospettiva ${["spenta", "leggera", "media", "forte"][st.persp]}`} ${this.kbd("camera")}</button>
        </div>
      </section>
      <section>
        <h4>Aspetto</h4>
        <p class="hint">Personalizza colori, corporatura, volto e accessori di Wren nell'editor della skin. Se l'editor è aperto in un'altra scheda dello stesso indirizzo, Applica aggiorna il gioco subito; altrimenti esporta il file e importalo qui.</p>
        <nav class="row"><button data-a="editor">Apri l'editor della skin</button><button data-a="skin-import">Importa skin (.json)</button><button data-a="skin-reset">Ripristina Wren</button></nav>
      </section>
      <p class="rule"><b class="gold">Oro</b> puoi parare. <b class="hex">Magenta</b> devi schivare. Schiva all'ultimo per rallentare il tempo, poi attacca subito per il contrattacco. Senza direzione, la schivata è un passo indietro. Tieni premuta la schivata per correre: la corsa finisce quando ti fermi o con la schivata successiva.</p>
      <nav class="row"><button data-a="back">Indietro</button><button data-a="reset">Ripristina i predefiniti</button></nav>`, (m) => {
      const again = () => { this.menuKind = this.menuKind === "title-settings" ? "title" : "play"; this.settings(back); };
      m.querySelectorAll("[data-aim]").forEach((b) => (b.onclick = () => { st.aim = b.dataset.aim; this.game.saveSettings(); sfx("confirm"); again(); }));
      m.querySelectorAll(".slot").forEach((b) => (b.onclick = () => this.capture(b, again)));
      m.querySelectorAll("[data-set]").forEach((r) => {
        r.oninput = () => { st[r.dataset.set] = Number(r.value); r.nextElementSibling.value = pct(st[r.dataset.set]); if (r.dataset.set === "volume") this.game.saveSettings(); };
        r.onchange = () => { this.game.saveSettings(); sfx("confirm"); if (r.dataset.set === "shake") this.game.world?.shake(4); };
      });
      m.querySelectorAll("[data-flag]").forEach((b) => (b.onclick = () => { st[b.dataset.flag] = !st[b.dataset.flag]; b.setAttribute("aria-pressed", st[b.dataset.flag]); this.game.saveSettings(); sfx("confirm"); }));
      m.querySelector("[data-a=persp]")?.addEventListener("click", () => { this.game.cyclePersp(); sfx("confirm"); again(); });
      m.querySelector("[data-a=reset]").onclick = () => { st.bindings = structuredClone(DEFAULT_BINDINGS); this.game.saveSettings(); sfx("confirm"); again(); };
      m.querySelector("[data-a=back]").onclick = () => { sfx("ui"); back(); };
      m.querySelector("[data-a=editor]").onclick = () => { sfx("ui"); window.open("skin-editor.html", "_blank"); };
      m.querySelector("[data-a=skin-reset]").onclick = () => { this.game.setSkin(null); sfx("confirm"); this.callout("Aspetto ripristinato", "etere"); };
      m.querySelector("[data-a=skin-import]").onclick = () => {
        const inp = document.createElement("input");
        inp.type = "file"; inp.accept = ".json,application/json";
        inp.onchange = async () => {
          try { this.game.setSkin(JSON.parse(await inp.files[0].text())); sfx("confirm"); this.callout("Skin importata", "etere"); }
          catch { this.callout("File non valido", "hex"); }
        };
        inp.click();
      };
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
        <button data-a="resume">Riprendi <kbd>Esc</kbd></button>
        <button data-a="forge">Equipaggiamento ${this.kbd("gear")}</button>
        <button data-a="settings">Comandi e impostazioni ${this.kbd("settings")}</button>
        <button data-a="archive">Archivio dei frammenti ${this.kbd("archive")}</button>
        <button data-a="grimoire">Grimorio ${this.kbd("grimoire")}</button>
        <button data-a="online">Gioca con gli amici${this.game.coop.active ? ` <span class="badge">${this.game.coop.count}</span>` : ""}</button>
        <button data-a="stats">Statistiche ${this.kbd("stats")}${free(this.game.save) ? ` <span class="badge">${free(this.game.save)}</span>` : ""}</button>
        ${inRun ? `<button data-a="leave">Abbandona e torna in città</button>` : ""}
      </nav>
      <p class="keys"><span>${this.kbd("map")} mappa</span><span>${this.kbd("hud")} interfaccia</span><span>${this.kbd("fullscreen")} schermo intero</span><span>${this.kbd("screenshot")} foto</span></p>`, (m) => {
      m.querySelector("[data-a=resume]").onclick = () => { sfx("ui"); this.closeMenu(); };
      m.querySelector("[data-a=settings]").onclick = () => { sfx("ui"); this.settings(() => this.pause2()); };
      m.querySelector("[data-a=archive]").onclick = () => this.archive(() => this.pause2());
      m.querySelector("[data-a=grimoire]").onclick = () => { sfx("ui"); this.grimoire(() => this.pause2()); };
      m.querySelector("[data-a=stats]").onclick = () => { sfx("ui"); this.stats(() => this.pause2()); };
      m.querySelector("[data-a=online]").onclick = () => { sfx("ui"); this.online(() => this.pause2()); };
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
    // combo, charged attack and counter belong to the weapon in hand, and unlock with its level
    const E = equipped(sv), WD = E.def, WS = E.st, WL = WS.level;
    this.forgeTab ??= "combo";
    this.forgeSlot ??= 0;
    this.forgeArgs = [atForge, back];
    const tab = this.forgeTab, again = () => this.forge(atForge, back);
    const need = L >= MAX_LEVEL ? "livello massimo" : `${sv.xp} su ${xpFor(L)} esperienza`;
    let body = "";
    if (tab === "materials") {
      const mb = bag(sv), n = MATERIAL_SLOTS(L);
      this.matSlot = Math.min(this.matSlot ?? 0, n - 1);
      const slots = [0, 1, 2, 3].map((i) => i >= n ? `<button class="slot locked" disabled>Dal livello 8</button>`
        : `<button class="slot ${this.matSlot === i ? "sel" : ""}" data-ms="${i}">${MATERIALS[mb.equip[i]]?.name ?? "vuoto"}</button>`).join("");
      // owned, one entry per kind (with how many), the equipped ones marked
      const counts = {};
      for (const id of mb.owned) counts[id] = (counts[id] ?? 0) + 1;
      const ids = Object.keys(counts).sort((a, b) => MATERIALS[b].rarity - MATERIALS[a].rarity);
      const entries = ids.map((id) => {
        const m = MATERIALS[id], on = mb.equip.slice(0, n).filter((x) => x === id).length, free = counts[id] - on;
        const btn = `<span class="acts">${free > 0 ? `<button class="act equip" data-meq="${id}">Equipaggia</button>` : ""}${on ? `<button class="act" data-mun="${id}">Togli</button>` : ""}</span>`;
        return `<div class="entry ${on ? "on" : ""} rar${m.rarity}"><h5>${m.name} <span class="meta">${RARITY[m.rarity]}${counts[id] > 1 ? `, x${counts[id]}` : ""}${on ? ", equipaggiato" : ""}</span></h5>${btn}<p>${m.desc}</p></div>`;
      }).join("");
      body = `<div class="slots">${slots}</div><p class="hint">I materiali cadono dagli Hexborn (il Custode ne lascia sempre uno buono). Scegli uno slot, poi equipaggia. Gli effetti si sommano.</p>
        <div class="catalog">${entries || `<p class="hint">Ancora nessun materiale.</p>`}</div>`;
    } else if (tab === "weapons") {
      const ids = Object.keys(WEAPONS), eq = sv.equip;
      const entries = ids.map((id) => {
        const d = WEAPONS[id], st = sv.weapons[id];
        if (!st) return `<div class="entry locked"><h5>Arma sconosciuta <span class="meta">${d.ranged ? "a distanza" : "corpo a corpo"}</span></h5><button class="act" disabled>Da trovare</button><p>${d.found}.</p></div>`;
        const main = eq.main === id, alt = eq.alt === id;
        const xp = st.level >= WEAPON_MAX ? "livello massimo" : `${st.xp} su ${wxpFor(st.level)} esperienza`;
        const btns = main ? `<button class="act" disabled>In mano</button>`
          : `<span class="acts"><button class="act equip" data-main="${id}">Impugna</button>${alt ? `<button class="act" data-unalt="1">Togli dalla seconda</button>` : `<button class="act" data-alt="${id}">Come seconda</button>`}</span>`;
        return `<div class="entry ${main || alt ? "on" : ""}"><h5>${d.name} <span class="meta">liv. ${st.level}${alt ? ", seconda" : ""}</span></h5>${btns}<p>${d.desc} <span class="meta">${xp}.</span></p></div>`;
      }).join("");
      body = `<p class="hint">Le armi si trovano nel Pozzo, nell'Arena e in giro per la città. Ognuna ha il suo moveset e sale di livello con i colpi che porti a segno: le mosse si sbloccano col livello dell'arma. ${codeLabel(g.settings.bindings.swap[0])} passa alla seconda arma, anche a metà combo.</p><div class="catalog">${entries}</div>`;
    } else if (tab === "combo") {
      const slots = [0, 1, 2, 3].map((i) => {
        const m = WD.combo[WS.combo[i]];
        return `<button class="slot-pick ${m ? "" : "empty"}" data-slot="${i}" aria-pressed="${i === this.forgeSlot}"><b>${i + 1}</b><span>${m ? m.name : "vuoto"}</span></button>`;
      }).join("");
      const entries = Object.entries(WD.combo).map(([id, m]) => {
        const locked = WL < m.unlock, here = WS.combo[this.forgeSlot] === id;
        const hits = m.hits.length > 1 ? `${m.hits.length} colpi` : m.heavy ? "pesante" : "1 colpo";
        const btn = locked ? `<button class="act" disabled>Arma al livello ${m.unlock}</button>` : here ? `<button class="act" disabled>Nello slot ${this.forgeSlot + 1}</button>` : `<button class="act equip" data-move="${id}">Metti nello slot ${this.forgeSlot + 1}</button>`;
        return `<div class="entry ${locked ? "locked" : ""} ${here ? "on" : ""}"><h5>${m.name} <span class="meta">${hits}</span></h5>${btn}<p>${m.desc}</p></div>`;
      }).join("");
      body = `<p class="hint">Scegli uno slot (anche coi tasti 1-4), poi la mossa. La combo si ferma al primo slot vuoto; l'ultimo colpo chiude la sequenza.</p>
        <div class="slots">${slots}</div>
        ${this.forgeSlot > 0 && WS.combo[this.forgeSlot] ? `<p><button class="act" data-clear="1">Svuota lo slot ${this.forgeSlot + 1}</button></p>` : ""}
        <div class="catalog">${entries}</div>`;
    } else if (tab === "charged") {
      const cur = WD.charged[WS.charged] ? WS.charged : Object.keys(WD.charged)[0];
      const entries = Object.entries(WD.charged).map(([id, m]) => {
        const locked = WL < m.unlock, on = cur === id;
        const meta = m.hits.length > 1 ? `${m.hits.length} colpi` : m.slam ? "onda d'urto" : m.lunge ? "scatto" : m.hits[0].arc > 6 ? "tutto intorno" : "un bersaglio";
        const btn = locked ? `<button class="act" disabled>Arma al livello ${m.unlock}</button>` : on ? `<button class="act" disabled>Equipaggiato</button>` : `<button class="act equip" data-charged="${id}">Equipaggia</button>`;
        return `<div class="entry ${locked ? "locked" : ""} ${on ? "on" : ""}"><h5>${m.name} <span class="meta">${meta}</span></h5>${btn}<p>${m.desc}</p></div>`;
      }).join("");
      const lv = CHARGE_LEVELS;
      body = `<p class="hint">Tieni premuto ${codeLabel(g.settings.bindings.attack[0])}: dopo un colpo normale Wren carica. Rilascia per colpire: ${Math.round(lv[0].k * 100)}% subito, ${Math.round(lv[1].k * 100)}% dopo ${lv[1].t} s, ${Math.round(lv[2].k * 100)}% e critico a carica piena (${lv[2].t} s). Sempre pesante: rompe la guardia.</p><div class="catalog">${entries}</div>`;
    } else if (tab === "counter") {
      const cur = WD.counter[WS.counter] ? WS.counter : Object.keys(WD.counter)[0];
      const entries = Object.entries(WD.counter).map(([id, m]) => {
        const locked = WL < m.unlock, on = cur === id;
        const hits = m.hits.length > 1 ? `${m.hits.length} colpi` : m.slam ? "onda d'urto" : m.hits[0].arc > 6 ? "tutto intorno" : m.hits[0].range > 90 ? "lunga portata" : "un bersaglio";
        const btn = locked ? `<button class="act" disabled>Arma al livello ${m.unlock}</button>` : on ? `<button class="act" disabled>Equipaggiato</button>` : `<button class="act equip" data-counter="${id}">Equipaggia</button>`;
        return `<div class="entry ${locked ? "locked" : ""} ${on ? "on" : ""}"><h5>${m.name} <span class="meta">${hits}</span></h5>${btn}<p>${m.desc}</p></div>`;
      }).join("");
      body = `<p class="hint">Dopo una schivata perfetta o una parata, il prossimo attacco è il contrattacco: sempre critico, col tempo rallentato.</p><div class="catalog">${entries}</div>`;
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
        const meta = isSkill ? (m.passive ? "passiva" : `${m.cost} Etere`) : "Flusso pieno";
        return `<div class="entry ${locked && !owned ? "locked" : ""} ${cur === id ? "on" : ""}"><h5>${m.name} <span class="meta">${meta}</span></h5>${btn}<p>${m.desc}</p></div>`;
      }).join("");
      body = `<p class="hint">${isSkill ? `Si lancia con ${codeLabel(g.settings.bindings.skill[0])}. L'Etere si ricarica colpendo, schivando e parando.` : `Si scatena con ${codeLabel(g.settings.bindings.ult[0])} quando il Flusso è pieno.`}</p><div class="catalog">${entries}</div>`;
    }
    this.openMenu("forge", `
      <h3>${atForge ? "Forgia" : "Equipaggiamento"}</h3>
      <p class="sub">Livello ${L}, ${need}. Frammenti: ${sv.shards}. In mano: ${WD.name}, livello ${WL}.</p>
      <div class="tabs" role="tablist"><kbd class="tabkey">Q</kbd>
        <button class="tab" role="tab" data-tab="weapons" aria-selected="${tab === "weapons"}">Armi</button>
        <button class="tab" role="tab" data-tab="materials" aria-selected="${tab === "materials"}">Materiali</button>
        <button class="tab" role="tab" data-tab="combo" aria-selected="${tab === "combo"}">Combo</button>
        <button class="tab" role="tab" data-tab="charged" aria-selected="${tab === "charged"}">Caricato</button>
        <button class="tab" role="tab" data-tab="counter" aria-selected="${tab === "counter"}">Contrattacco</button>
        <button class="tab" role="tab" data-tab="skill" aria-selected="${tab === "skill"}">Abilità</button>
        <button class="tab" role="tab" data-tab="ult" aria-selected="${tab === "ult"}">Suprema</button><kbd class="tabkey">E</kbd>
      </div>
      ${body}
      <nav class="row"><button data-a="back">Chiudi</button></nav>`, (m) => {
      const save = () => { g.persist(); sfx("confirm"); again(); };
      m.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => { this.forgeTab = b.dataset.tab; sfx("ui"); again(); }));
      m.querySelectorAll("[data-slot]").forEach((b) => (b.onclick = () => {
        const i = Number(b.dataset.slot);
        // a slot after an empty one would never be reached: pick the first empty instead
        const firstEmpty = WS.combo.findIndex((id) => !WD.combo[id]);
        this.forgeSlot = firstEmpty !== -1 && i > firstEmpty ? firstEmpty : i;
        sfx("ui"); again();
      }));
      m.querySelectorAll("[data-move]").forEach((b) => (b.onclick = () => { WS.combo[this.forgeSlot] = b.dataset.move; save(); }));
      m.querySelector("[data-clear]")?.addEventListener("click", () => { WS.combo = WS.combo.slice(0, this.forgeSlot); save(); });
      m.querySelectorAll("[data-ms]").forEach((b) => (b.onclick = () => { this.matSlot = Number(b.dataset.ms); sfx("ui"); again(); }));
      m.querySelectorAll("[data-meq]").forEach((b) => (b.onclick = () => { bag(sv).equip[this.matSlot] = b.dataset.meq; g.refreshStats(); save(); }));
      m.querySelectorAll("[data-mun]").forEach((b) => (b.onclick = () => { const e = bag(sv).equip, i = e.indexOf(b.dataset.mun); if (i !== -1) e[i] = null; g.refreshStats(); save(); }));
      m.querySelectorAll("[data-main]").forEach((b) => (b.onclick = () => { const id = b.dataset.main; if (sv.equip.alt === id) sv.equip.alt = sv.equip.main; sv.equip.main = id; this.forgeSlot = 0; save(); }));
      m.querySelectorAll("[data-alt]").forEach((b) => (b.onclick = () => { sv.equip.alt = b.dataset.alt; save(); }));
      m.querySelector("[data-unalt]")?.addEventListener("click", () => { sv.equip.alt = null; save(); });
      m.querySelectorAll("[data-charged]").forEach((b) => (b.onclick = () => { WS.charged = b.dataset.charged; save(); }));
      m.querySelectorAll("[data-counter]").forEach((b) => (b.onclick = () => { WS.counter = b.dataset.counter; save(); }));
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
