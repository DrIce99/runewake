// Online co-op with PeerJS (WebRTC data channels, browser to browser). Up to 4 players.
//
// How the work is split (host-authoritative, but every player keeps their own feel):
// - The host runs the Hexborn: AI, spawns, rooms, waves. It sends a snapshot ~15 times a second.
// - Each player simulates their own Wren locally (no input lag) and sends their state ~20 times a second; the host
//   relays everyone's state in its snapshot. Other players are drawn as "ghosts" from those states.
// - On a guest, the Hexborn are puppets: they follow the host's positions, and when the host starts an attack the
//   puppet plays the same attack locally, so the flare, the dodge and the hit are judged on the machine of the player
//   who is dodging. Blows a guest lands on a puppet are sent to the host, which owns the foes' health.
// - Loot is instanced: every player gets their own drops, shards and experience when a foe dies.
// - The host decides where the party is: when it changes scene, everyone follows.
//
// The signalling (how two browsers find each other) goes through the free PeerJS cloud server; set
// globalThis.RUNEWAKE_PEER = { host, port, path, secure } before the game loads to use your own.
import { Peer } from "../../vendor/peerjs/peer.mjs";
import { Enemy } from "../game/enemies.js";
import { makeElite } from "../game/rooms.js";
import { drawBody } from "../game/body.js";
import { outfitFromSkin, normalizeSkin } from "../game/skin.js";
import { registerBody } from "../../vendor/pixelfx/core/index.js";
import { C, R } from "../palette.js";
import { sfx } from "../engine/audio.js";

export const MAX_PLAYERS = 4;
const PREFIX = "runewake-v1-";
const ALPH = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const SNAP_HZ = 15, STATE_HZ = 20;
const ST = ["spawn", "chase", "windup", "strike", "hurt", "recoil", "stagger"];
const PCOL = [R.aether[5], R.seal[5], R.hex[5], 0xff9ff36b]; // party colours by slot (host, then guests)

const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
/** A pose with its numbers rounded (it travels 20 times a second). */
function packPose(q) {
  const o = {};
  for (const [k, v] of Object.entries(q)) o[k] = typeof v === "number" ? r2(v) : v;
  return o;
}

// ------------------------------------------------------------------ the other players
/** Another player, as seen here: drawn from the states they send, eased between updates. Never hit locally. */
export class Ghost {
  constructor(id, info) {
    Object.assign(this, { id, x: 0, y: 0, h: 0, face: 0, vx: 0, vy: 0, r: 6, state: "move", alive: true, hp: 1, maxHp: 1, q: null, ghost: true, seen: false });
    this.setInfo(info);
  }
  setInfo(info) {
    this.info = info;
    this.name = (info.name || "Wren").toUpperCase().slice(0, 12);
    this.slot = info.slot ?? 1;
    try {
      const spec = normalizeSkin(info.skin);
      this.bodyName = "net-" + this.id;
      registerBody(this.bodyName, spec.body ?? {});
      this.skin = outfitFromSkin(spec);
    } catch { this.skin = null; }
  }
  apply(s) {
    this.tx = s.x; this.ty = s.y; this.h = s.h ?? 0; this.face = s.f; this.vx = s.vx ?? 0; this.vy = s.vy ?? 0;
    this.state = s.st; this.alive = s.al !== 0; this.hp = s.hp; this.maxHp = s.mhp; this.lv = s.lv; this.q = s.q;
    this.dashAge = s.da ?? 9;
    if (!this.seen) { this.x = s.x; this.y = s.y; this.seen = true; }
  }
  update(dt) {
    if (this.tx == null) return;
    const k = Math.min(1, dt * 14);
    this.x += (this.tx - this.x) * k; this.y += (this.ty - this.y) * k;
    if (Math.hypot(this.tx - this.x, this.ty - this.y) > 120) { this.x = this.tx; this.y = this.ty; } // a teleport
  }
  /** Foes' blows on another player are judged on that player's machine. */
  receive() { return "miss"; }
  heal() {}
  draw(rd, w) {
    if (!this.q || !this.skin || !this.seen) return;
    const q = { ...this.q, body: this.bodyName };
    drawBody(rd, q, this.x, this.y, this.skin, { alpha: this.alive ? 1 : 0.45, outline: PCOL[this.slot % 4], outlineK: 0.35 });
  }
  /** The name above the head, in the party colour (drawn on top of everything). */
  drawTag(rd) {
    if (!this.seen) return;
    const p = rd.p, y = Math.round(this.y - (this.h ?? 0) - 44);
    p.reset(); p.place(0, 0);
    p.text(this.name, Math.round(this.x), y, PCOL[this.slot % 4], { font: "mini", align: "center", outline: C.notte });
    if (!this.alive) p.text("A TERRA", Math.round(this.x), y - 7, C.hexm, { font: "mini", align: "center", outline: C.notte });
  }
}

// ------------------------------------------------------------------ the session
export class Coop {
  constructor(game) {
    this.game = game;
    this.role = null; // "host" | "guest"
    this.peer = null;
    this.conns = new Map(); // host: peer id -> DataConnection; guest: "host" -> connection
    this.infos = new Map(); // peer id -> { name, lv, skin, slot }
    this.ghosts = new Map(); // peer id -> Ghost
    this.status = "";
    this.sid = 0; // scene id: snapshots of an older scene are ignored
    this.sendT = 0;
    this.listeners = new Set();
  }
  get active() { return !!this.role; }
  get isHost() { return this.role === "host"; }
  get isClient() { return this.role === "guest"; }
  get count() { return this.infos.size; }
  get code() { return this.hostId?.slice(PREFIX.length) ?? ""; }
  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  changed(status) { if (status != null) this.status = status; for (const fn of [...this.listeners]) fn(); } // a copy: a listener may re-register itself

  myInfo() {
    const g = this.game;
    return { name: g.settings.nick || "Wren", lv: g.save.level, skin: g.world?.player?.skinSpec ?? null };
  }
  peerOpts() { return { debug: 0, ...(globalThis.RUNEWAKE_PEER ?? {}) }; }

  /** Open a room: a 5-letter code friends type in to join. */
  host() {
    if (this.active || this.peer) return;
    const code = Array.from({ length: 5 }, () => ALPH[(Math.random() * ALPH.length) | 0]).join("");
    this.changed("Apro la stanza...");
    const peer = (this.peer = new Peer(PREFIX + code, this.peerOpts()));
    peer.on("open", (id) => {
      this.role = "host"; this.hostId = id; this.myId = id;
      this.infos.set(id, { ...this.myInfo(), slot: 0 });
      this.sid++;
      this.changed(`Stanza aperta: codice ${code}`);
      sfx("confirm");
    });
    peer.on("connection", (conn) => this.accept(conn));
    peer.on("error", (e) => this.fail(e));
    peer.on("disconnected", () => { if (this.isHost) peer.reconnect(); });
  }
  accept(conn) {
    conn.on("open", () => {
      if (this.infos.size >= MAX_PLAYERS) { conn.send({ t: "full" }); setTimeout(() => conn.close(), 300); return; }
      this.conns.set(conn.peer, conn);
    });
    conn.on("data", (m) => this.fromGuest(conn, m));
    conn.on("close", () => this.dropGuest(conn.peer));
    conn.on("error", () => this.dropGuest(conn.peer));
  }
  /** Join a friend's room by its code. */
  join(code) {
    if (this.active || this.peer) return;
    code = String(code).trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (code.length < 4) return this.changed("Il codice è di 5 lettere");
    this.changed("Mi collego...");
    const peer = (this.peer = new Peer(undefined, this.peerOpts()));
    peer.on("open", (id) => {
      this.myId = id;
      const conn = peer.connect(PREFIX + code, { reliable: true, serialization: "json" });
      this.joinTimer = setTimeout(() => { if (!this.isClient) this.fail({ type: "timeout" }); }, 12000);
      conn.on("open", () => { this.conns.set("host", conn); this.hostId = PREFIX + code; conn.send({ t: "hello", ...this.myInfo() }); });
      conn.on("data", (m) => this.fromHost(m));
      conn.on("close", () => { if (this.active) this.leave("L'host ha chiuso la stanza"); });
      conn.on("error", (e) => this.fail(e));
    });
    peer.on("error", (e) => this.fail(e));
  }
  fail(e) {
    const why = { "unavailable-id": "Codice già in uso, riprova", "peer-unavailable": "Nessuna stanza con questo codice", network: "Rete non raggiungibile", "server-error": "Il server PeerJS non risponde", "browser-incompatible": "Il browser non supporta WebRTC", timeout: "Nessuna risposta dall'host" }[e?.type] ?? `Errore di rete (${e?.type ?? e})`;
    this.reset();
    this.changed(why);
  }
  /** Leave (or close) the room: the world goes back to single player. */
  leave(why = "Sei uscita dalla stanza") {
    if (this.isHost) for (const c of this.conns.values()) c.send({ t: "bye" });
    const wasGuest = this.isClient;
    this.reset();
    this.changed(why);
    this.game.ui.callout(why, "etere");
    // a guest's world is a mirror of the host's: go home to the city on your own
    if (wasGuest && this.game.world && this.game.state === "play") this.game.goto("city", "online");
  }
  reset() {
    clearTimeout(this.joinTimer);
    for (const c of this.conns.values()) try { c.close(); } catch {}
    try { this.peer?.destroy(); } catch {}
    this.peer = null; this.role = null; this.conns.clear(); this.infos.clear(); this.hostId = null;
    const w = this.game.world;
    if (w) { w.remotes = []; for (const e of w.enemies) e.puppet = false; }
    this.ghosts.clear();
    this.game.ui.party?.([]);
  }

  // ------------------------------------------------------------ messages
  send(m) { const c = this.conns.get("host"); if (c?.open) c.send(m); }
  broadcast(m, except) { for (const [id, c] of this.conns) if (id !== except && c.open) c.send(m); }

  fromGuest(conn, m) {
    const id = conn.peer;
    switch (m.t) {
      case "hello": {
        if (this.infos.size >= MAX_PLAYERS) return conn.send({ t: "full" });
        const used = new Set([...this.infos.values()].map((i) => i.slot));
        let slot = 1; while (used.has(slot)) slot++;
        const info = { name: String(m.name ?? "Wren").slice(0, 16), lv: m.lv | 0, skin: m.skin, slot };
        this.infos.set(id, info);
        conn.send({ t: "welcome", you: id, host: this.myId, players: [...this.infos].map(([pid, i]) => ({ id: pid, ...i })) });
        this.broadcast({ t: "join", id, info }, id);
        this.addGhost(id, info);
        // bring them where the party is
        const sc = this.game.world?.scene;
        if (sc) conn.send({ t: "go", where: sc.name, arg: sc.name === "dungeon" ? sc.floor : null, seed: this.game.save.runSeed, sid: this.sid });
        this.game.ui.callout(`${info.name} si è unito alla stanza`, "etere");
        sfx("confirm");
        this.changed();
        break;
      }
      case "st": this.ghosts.get(id)?.apply(m.s); this.lastState ??= {}; this.lastState[id] = m.s; break;
      case "hit": {
        const e = this.game.world?.enemies.find((x) => x.id === m.e && x.alive);
        if (e && m.sid === this.sid) e.takeHit(this.game.world, { ...m.h, remote: true });
        break;
      }
      case "call": if (m.sid === this.sid) this.game.world?.scene.netCall?.(this.game.world, m.fn, ...(m.a ?? [])); break;
      case "bye": this.dropGuest(id); break;
    }
  }
  dropGuest(id) {
    const info = this.infos.get(id);
    this.conns.delete(id);
    if (!info) return;
    this.infos.delete(id);
    this.removeGhost(id);
    this.broadcast({ t: "leave", id });
    this.game.ui.callout(`${info.name} ha lasciato la stanza`, "etere");
    this.changed();
  }

  fromHost(m) {
    switch (m.t) {
      case "full": this.fail({ type: "full" }); this.changed("La stanza è piena (4 giocatori)"); break;
      case "welcome":
        clearTimeout(this.joinTimer);
        this.role = "guest";
        for (const p of m.players) { this.infos.set(p.id, p); if (p.id !== this.myId) this.addGhost(p.id, p); }
        this.changed(`Nella stanza ${this.code}`);
        this.game.ui.callout("Ti sei unita alla stanza", "etere");
        sfx("confirm");
        break;
      case "join": this.infos.set(m.id, m.info); if (m.id !== this.myId) this.addGhost(m.id, m.info); this.game.ui.callout(`${m.info.name} si è unito alla stanza`, "etere"); this.changed(); break;
      case "leave": { const i = this.infos.get(m.id); this.infos.delete(m.id); this.removeGhost(m.id); if (i) this.game.ui.callout(`${i.name} ha lasciato la stanza`, "etere"); this.changed(); break; }
      case "go":
        this.sid = m.sid;
        if (m.seed != null) this.game.save.runSeed = m.seed;
        this.game.goto(m.where, m.arg ?? "online", null, true);
        break;
      case "snap": if (m.sid === this.sid && !this.game.trans) this.applySnap(m); break;
      case "ev": if (m.sid === this.sid && this.game.world) this.game.world.scene.mirror?.[m.fn]?.call(this.game.world.scene, this.game.world, ...(m.a ?? [])); break;
      case "bye": this.leave("L'host ha chiuso la stanza"); break;
    }
  }

  // ------------------------------------------------------------ ghosts
  addGhost(id, info) {
    const g = this.ghosts.get(id) ?? new Ghost(id, info);
    g.setInfo(info);
    this.ghosts.set(id, g);
    this.syncGhosts();
  }
  removeGhost(id) { this.ghosts.delete(id); this.syncGhosts(); }
  /** Put the ghosts into the current world (and let more Hexborn attack at once: one more per extra player). */
  syncGhosts() {
    const w = this.game.world;
    if (!w) return;
    w.remotes = [...this.ghosts.values()];
    const n = this.isHost ? w.remotes.length : 0;
    w.tokens += n - (w.tokenBonus ?? 0); w.tokenBonus = n;
  }
  /** A new scene: the ghosts come along (they'll jump to their next reported position). */
  onScene(sc, where, arg) {
    for (const g of this.ghosts.values()) g.seen = false;
    this.syncGhosts();
    // everyone arrives at the same door: step aside by party slot so nobody stands inside anyone else
    const w = this.game.world, p = w?.player, slot = this.infos.get(this.myId)?.slot ?? 0;
    if (p && slot) { const [dx, dy] = [[0, 0], [26, 0], [-26, 0], [0, 22]][slot]; const m = w.level.move(p.x, p.y, dx, dy); p.x = m.x; p.y = m.y; w.snapCamera?.(); }
    if (!this.isHost) return;
    this.sid++;
    this.broadcast({ t: "go", where, arg: where === "dungeon" ? arg : null, seed: this.game.save.runSeed, sid: this.sid });
  }

  // ------------------------------------------------------------ every frame
  myState() {
    const p = this.game.world?.player;
    if (!p) return null;
    return { x: r1(p.x), y: r1(p.y), h: r1(p.h ?? 0), f: r2(p.face), vx: r1(p.vx ?? 0), vy: r1(p.vy ?? 0), st: p.state, al: p.state === "dead" ? 0 : 1,
      hp: Math.ceil(p.hp), mhp: p.maxHp, lv: this.game.save.level, q: packPose(p.lastFinal ?? p.finalPose()), da: r2(p.dashAge ?? 9) };
  }
  tick(rdt) {
    if (!this.active) return;
    const w = this.game.world;
    if (!w) return;
    for (const g of this.ghosts.values()) g.update(rdt);
    this.sendT -= rdt;
    if (this.sendT > 0 || this.game.trans) return;
    if (this.isHost) {
      this.sendT = 1 / SNAP_HZ;
      if (!this.conns.size) return;
      const me = this.myState(), pl = [];
      if (me) pl.push([this.myId, me]);
      for (const [id, s] of Object.entries(this.lastState ?? {})) if (this.infos.has(id)) pl.push([id, s]);
      const slotOf = (o) => (o === w.player ? this.myId : o?.id ?? null);
      const en = w.enemies.filter((e) => e.alive).map((e) => [e.id, e.type, r1(e.x), r1(e.y), r2(e.face), Math.ceil(e.hp), Math.ceil(e.maxHp), ST.indexOf(e.state), e.aseq ?? 0, e.ai ?? -1, r2(e.atk?.tau ?? 0), slotOf(e._foe), e.elite ? 1 : 0, Math.round(e.daze), r2(e.hpScale), r2(e.dmgScale)]);
      const sc = w.scene, sx = sc.name === "arena" ? { wave: sc.wave, st: sc.state, timer: r1(sc.timer) } : null;
      this.broadcast({ t: "snap", sid: this.sid, pl, en, sx });
      this.game.ui.party?.(this.partyList());
    } else {
      this.sendT = 1 / STATE_HZ;
      const s = this.myState();
      if (s) this.send({ t: "st", s });
    }
  }
  partyList() {
    return [...this.ghosts.values()].map((g) => ({ name: g.info.name, lv: g.lv ?? g.info.lv, hp: g.hp, maxHp: g.maxHp, alive: g.alive, slot: g.slot }));
  }

  /** A guest applies the host's snapshot: other players, then the Hexborn puppets. */
  applySnap(m) {
    const w = this.game.world;
    for (const [id, s] of m.pl) if (id !== this.myId) this.ghosts.get(id)?.apply(s);
    const seen = new Set();
    for (const a of m.en) {
      const [id, type, x, y, face, hp, mhp, st, aseq, ai, tau, tgt, elite, daze, hpScale, dmgScale] = a;
      seen.add(id);
      let e = w.enemies.find((q) => q.netId === id);
      if (!e) {
        e = new Enemy(type, x, y, { hpScale, dmgScale, level: w.level });
        e.puppet = true; e.netId = id; e.aseqSeen = aseq;
        if (elite) makeElite(e, w);
        w.enemies.push(e);
      }
      e.net = { x, y, face, st: ST[st] ?? "chase", aseq, ai, tau, tgt };
      // the host's health wins, except for a moment after a local hit (so the bar doesn't jump back up)
      e.hp = w.time < (e.predUntil ?? 0) ? Math.min(e.hp, hp) : hp;
      e.maxHp = mhp; e.daze = daze;
    }
    // foes the host no longer has: they died there, so they die here (loot and experience are local)
    for (const e of w.enemies) if (e.puppet && e.alive && !seen.has(e.netId) && !e.spawning) e.die(w, { dir: Math.PI / 2 });
    for (const e of w.enemies) if (e.puppet && e.alive && !seen.has(e.netId) && e.spawning) { e.alive = false; e.gone = true; }
    if (m.sx && w.scene.name === "arena") w.scene.netState?.(w, m.sx);
    this.game.ui.party?.(this.partyList());
  }
  /** A guest's blow on a puppet: the host applies it to the real foe. */
  sendHit(e, h) {
    this.send({ t: "hit", sid: this.sid, e: e.netId, h: { dmg: h.dmg, daze: h.daze ?? 0, dir: r2(h.dir ?? 0), heavy: !!h.heavy, crit: !!h.crit, knock: h.knock ?? 0 } });
  }
  /** Host: tell the guests that something happened in the scene (a room sealed, a wave started...). */
  event(fn, ...a) { if (this.isHost && this.conns.size) this.broadcast({ t: "ev", sid: this.sid, fn, a }); }
  /** Guest: ask the host to do something in the scene (accept the challenge altar). */
  call(fn, ...a) { this.send({ t: "call", sid: this.sid, fn, a }); }

  /** Who stands nearest to (x, y) among the living players (local and remote). */
  nearestAlive(x, y, exceptLocal = false) {
    const w = this.game.world, all = [...(exceptLocal ? [] : [w.player]), ...(w.remotes ?? [])].filter((p) => p && p.alive !== false && p.state !== "dead");
    let best = null, bd = 1e9;
    for (const p of all) { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = p; } }
    return best;
  }

  /**
   * Wren fell. In a party she gets back up next to a friend after a few seconds, as long as someone is standing.
   * Returns true if co-op took care of it.
   */
  downed() {
    if (!this.active) return false;
    const w = this.game.world, ally = this.nearestAlive(w.player.x, w.player.y, true);
    if (!ally && this.isHost) return false; // everyone is down: the host's run ends, the guests follow
    this.game.ui.callout(ally ? "A terra: ti rialzi tra 6 secondi" : "Tutti a terra...", "hex");
    const at = w;
    setTimeout(() => {
      if (this.game.world !== at || !this.active) return;
      const a = this.nearestAlive(w.player.x, w.player.y, true);
      if (!a) { if (this.isHost) this.game.playerDied(true); else this.downed(); return; }
      w.player.revive(w, a.x, a.y + 10);
      this.game.ui.callout("Di nuovo in piedi", "etere");
    }, 6000);
    return true;
  }
}
