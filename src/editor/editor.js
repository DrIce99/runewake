// Runewake skin editor. Wren is drawn by the game's own code (rig, outfit, chains), so what you see here is
// exactly what you get in the game. You pick colours; the shading is generated.
import { createFrame, clearFrame, composite, skeleton } from "../../vendor/pixelfx/core/index.js";
import { Player } from "../game/player.js";
import { drawBody } from "../game/body.js";
import * as P from "../game/poses.js";
import { MOVES } from "../game/moves.js";
import { REGIONS, BUILD, EYE_STYLES, DEFAULT_SKIN, autoRamp, rampOf, normalizeSkin, loadSkin, saveSkin, hexToHsl, hslToHex, outfitFromSkin, chainColors } from "../game/skin.js";
import { R } from "../palette.js";
import { bayer, addLight } from "../engine/renderer.js";

const $ = (s) => document.querySelector(s);
const el = (tag, attrs = {}, html = "") => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.innerHTML = html; return e; };

// ------------------------------------------------------------------ a tiny renderer on a pixelfx frame
class Mini {
  constructor(canvas) {
    this.canvas = canvas; this.W = canvas.width; this.H = canvas.height;
    this.ctx = canvas.getContext("2d");
    this.img = this.ctx.createImageData(this.W, this.H);
    this.frame = createFrame(this.W, this.H);
  }
  begin(ox, oy) { const f = this.frame; f.ox = Math.round(ox); f.oy = Math.round(oy); clearFrame(f); }
  idx(x, y) { const sx = Math.floor(x) - this.frame.ox, sy = Math.floor(y) - this.frame.oy; return sx < 0 || sy < 0 || sx >= this.W || sy >= this.H ? -1 : sy * this.W + sx; }
  put(x, y, c, a = 1) { if (!c || (a < 1 && a <= bayer(Math.floor(x), Math.floor(y)))) return; const i = this.idx(x, y); if (i >= 0) this.frame.color[i] = c; }
  light(x, y, c, k = 1) { const i = this.idx(x, y); if (i >= 0) this.frame.light[i] = addLight(this.frame.light[i], c, k); }
  shadow(x, y, rx, ry) {
    for (let j = -ry; j <= ry; j++) for (let i = -rx; i <= rx; i++) {
      if ((i * i) / (rx * rx) + (j * j) / (ry * ry) > 1) continue;
      const k = this.idx(x + i, y + j); if (k < 0) continue;
      const c = this.frame.color[k];
      this.frame.color[k] = (255 << 24) | ((((c >>> 16) & 255) * 0.55) << 16) | ((((c >>> 8) & 255) * 0.55) << 8) | ((c & 255) * 0.55);
    }
  }
  present(bg) { composite(this.frame, this.img.data, bg, 1); this.ctx.putImageData(this.img, 0, 0); }
}
const S = R.stone;
function floor(m, light = true) {
  const f = m.frame, W = m.W, H = m.H;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const wx = x + f.ox, wy = y + f.oy;
    const slab = (((wx % 24) + 24) % 24 === 0) || (((wy % 16) + 16) % 16 === 0);
    const tone = ((Math.floor(wx / 24) * 7 + Math.floor(wy / 16) * 3) & 3) === 0 ? S[3] : S[2];
    f.color[y * W + x] = slab ? S[1] : tone;
  }
  if (light) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = Math.hypot(x - W / 2, (y - H * 0.74) * 1.6) / (W * 0.5);
    if (d < 1) { const q = Math.floor((1 - d) * (1 - d) * 4 + bayer(x, y)) / 4; if (q > 0) f.light[y * W + x] = addLight(f.light[y * W + x], R.aether[2], 0.6 * q); }
  }
}

// ------------------------------------------------------------------ state
let skin = loadSkin();
let anim = "idle", autorot = true, yawDeg = 90, t = 0;
const ANIMS = [["idle", "Fermo"], ["run", "Corsa"], ["sprint", "Scatto"], ["combo", "Combo"], ["guard", "Parata"]];
const COMBO = ["fendente", "doppio", "rotazione", "pesante"].map((id) => MOVES[id]);

const hero = new Player(0, 0);
const minis = [...document.querySelectorAll(".mini")].map((c) => ({ m: new Mini(c), p: new Player(0, 0), yaw: (Number(c.dataset.yaw) * Math.PI) / 180 }));
const main = new Mini($("#main"));
const face = { m: new Mini($("#face")), p: new Player(0, 0) };
const everyone = () => [hero, face.p, ...minis.map((v) => v.p)];

/** Push the skin into the figures: colours swap in place, shape changes rebuild the chains. */
function refresh(shape = false) {
  skin = normalizeSkin(skin);
  for (const p of everyone()) {
    if (shape || !p.chains) p.applySkin(skin);
    else {
      p.skinSpec = skin;
      p.skin = outfitFromSkin(skin);
      const col = chainColors(skin);
      for (const [k, c] of Object.entries(p.chains)) c.colors = col[k];
    }
  }
  $("#title-name").textContent = skin.name || "Wren";
  updateRows();
}

// ------------------------------------------------------------------ drawing
function poseFor(p, kind, time) {
  let track, tt = time, loop = 0;
  if (kind === "run") { track = P.RUN_TRACK; loop = 0.44; }
  else if (kind === "sprint") { track = P.SPRINT_TRACK; loop = 0.34; }
  else if (kind === "guard") { track = [[0, P.IDLE], [0.15, P.GUARD, "out"], [0.9, P.GUARD], [1.2, P.IDLE]]; loop = 1.6; }
  else if (kind === "combo") {
    const segs = COMBO.map((m) => ({ m, len: (m.end - m.start) / m.speed })), total = segs.reduce((a, s) => a + s.len, 0) + 0.5;
    let u = time % total;
    for (const s of segs) {
      if (u < s.len) { track = s.m.track; tt = s.m.start + u * s.m.speed; break; }
      u -= s.len;
    }
    if (!track) { track = P.IDLE_TRACK; tt = 0; }
  } else { track = P.IDLE_TRACK; loop = 1.2; }
  p.anim = { track, t: tt, loop };
  p.blendT = 0;
  return p.finalPose();
}
function drawFigure(m, p, q, w) {
  p.stepChains(q, w);
  const behind = Math.sin(p.face) > -0.3;
  m.shadow(p.x, p.y, 9, 3);
  if (behind) p.drawChains(m, 0);
  drawBody(m, q, p.x, p.y, p.skin, {});
  if (!behind) p.drawChains(m, 0);
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now; t += dt;
  if (autorot) { yawDeg = ((yawDeg + dt * 40 + 180) % 360) - 180; $("#yaw").value = Math.round(yawDeg); }
  hero.face = (yawDeg * Math.PI) / 180;
  const speed = anim === "run" ? 96 : anim === "sprint" ? 168 : 0;
  hero.x += Math.cos(hero.face) * speed * dt;
  hero.y += Math.sin(hero.face) * speed * dt;
  const w = { time: t };
  main.begin(hero.x - main.W / 2, hero.y - main.H * 0.74);
  floor(main);
  drawFigure(main, hero, poseFor(hero, anim, t), w);
  main.present(R.stone[0]);
  for (const v of minis) {
    v.p.face = v.yaw;
    v.m.begin(v.p.x - v.m.W / 2, v.p.y - v.m.H + 6);
    floor(v.m, false);
    drawFigure(v.m, v.p, poseFor(v.p, "idle", t), w);
    v.m.present(R.stone[0]);
  }
  // the face, close up and three-quarter on, framed on the head whatever its size
  face.p.face = 70 * Math.PI / 180;
  const fq = poseFor(face.p, "idle", t), hd = skeleton(fq).joints.head;
  face.m.begin(face.p.x + hd[0] - face.m.W / 2, face.p.y + hd[1] - face.m.H * 0.42);
  floor(face.m, false);
  drawFigure(face.m, face.p, fq, w);
  face.m.present(R.stone[0]);
  requestAnimationFrame(frame);
}

// ------------------------------------------------------------------ panel: colours
const GROUPS = [["Corpo", ["hair", "skin", "eyes"]], ["Abiti", ["coat", "belt", "bracer", "glove", "legs", "boots"]], ["Tinta delle armi", ["blade", "guard", "grip", "glow"]], ["Accessori", ["scarf", "tails", "trim"]]];
const SINGLE = new Set(["eyes", "glow"]);
const NAMES = Object.fromEntries(REGIONS);
let tonePick = null;

function buildColors() {
  const host = $("#colors");
  host.innerHTML = "";
  for (const [title, keys] of GROUPS) {
    const g = el("div", { class: "group" }, `<h2>${title}</h2>`);
    for (const k of keys) {
      const row = el("div", { class: "row", "data-region": k });
      row.append(el("span", { class: "label" }, NAMES[k]));
      const sw = el("input", { type: "color", class: "swatch", "aria-label": `Colore: ${NAMES[k]}` });
      sw.addEventListener("input", () => { skin.colors[k] = sw.value; delete skin.ramps[k]; refresh(); });
      row.append(sw);
      const tones = el("div", { class: "tones", "aria-label": `Toni: ${NAMES[k]}` });
      if (!SINGLE.has(k))
        for (let i = 0; i < 4; i++) {
          const b = el("button", { type: "button", title: ["Luce", "Base", "Ombra", "Ombra profonda"][i] + ": clic per ritoccare" });
          b.addEventListener("click", () => openTone(k, i));
          tones.append(b);
        }
      row.append(tones);
      const auto = el("button", { type: "button", class: "auto", title: "Torna ai toni automatici" }, "auto");
      auto.addEventListener("click", () => { delete skin.ramps[k]; refresh(); });
      row.append(auto);
      g.append(row);
    }
    host.append(g);
  }
}
function updateRows() {
  for (const row of document.querySelectorAll(".row")) {
    const k = row.dataset.region, sw = row.querySelector(".swatch"), tones = row.querySelector(".tones");
    if (document.activeElement !== sw) sw.value = skin.colors[k];
    if (SINGLE.has(k)) { tones.style.background = skin.colors[k]; continue; }
    const ramp = rampOf(skin, k);
    [...tones.children].forEach((b, i) => (b.style.background = ramp[i]));
    tones.classList.toggle("manual", !!skin.ramps[k]);
  }
  if (document.activeElement !== $("#name")) $("#name").value = skin.name;
  for (const k of ["scarf", "hair", "tails"]) { const r = $(`#part-${k}`); r.value = skin.parts[k]; r.nextElementSibling.value = skin.parts[k]; }
  for (const [k] of BUILD) { const r = $(`#build-${k}`); if (document.activeElement !== r) r.value = skin.body[k]; r.nextElementSibling.value = Math.round(skin.body[k] * 100) + "%"; }
  document.querySelectorAll("#eyestyle button").forEach((b) => b.setAttribute("aria-checked", b.dataset.e === skin.face.eyes));
  $("#fringe").value = skin.face.fringe; $("#fringe").nextElementSibling.value = skin.face.fringe;
  for (const k of ["shine", "blush", "mouth"]) $("#" + k).checked = skin.face[k];
}
/** Retouch a single tone of one region: the rest of its ramp is frozen as it is now. */
function openTone(k, i) {
  const pick = $("#tone-picker");
  tonePick = { k, i };
  pick.value = rampOf(skin, k)[i];
  pick.click();
}
$("#tone-picker").addEventListener("input", (e) => {
  if (!tonePick) return;
  const { k, i } = tonePick, ramp = [...rampOf(skin, k)];
  ramp[i] = e.target.value;
  skin.ramps[k] = ramp;
  if (i === 1) skin.colors[k] = e.target.value;
  refresh();
});

// ------------------------------------------------------------------ panel: presets, random, hue
const PRESETS = [
  ["Wren", DEFAULT_SKIN],
  ["Corvo", { colors: { hair: "#2b2742", skin: "#c9957c", eyes: "#b6b1cd", coat: "#38334f", belt: "#8c86ad", bracer: "#8c86ad", glove: "#1c1730", legs: "#1c1730", boots: "#2b2742", blade: "#ddd8ea", guard: "#8c86ad", grip: "#140f22", glow: "#b6b1cd", scarf: "#635e83", tails: "#2b2742", trim: "#8c86ad" } }],
  ["Sigillo", { body: { head: 1, hair: 1.05, neck: 1, shoulders: 1.1, chest: 1.05, bust: 0.2, waist: 1, hips: 1, arms: 1.1, legs: 1.05 }, face: { eyes: "narrow", fringe: 0, shine: true }, colors: { hair: "#ffd97a", skin: "#f0c8a8", eyes: "#f2b63d", coat: "#efe6d8", belt: "#f2b63d", bracer: "#f2b63d", glove: "#9d8f86", legs: "#cfc2b2", boots: "#9a6018", blade: "#fff3c9", guard: "#d08e24", grip: "#5c3510", glow: "#f2b63d", scarf: "#f2b63d", tails: "#efe6d8", trim: "#d08e24" } }],
  ["Brace", { body: { head: 1.25, hair: 1.3, neck: 0.85, shoulders: 0.9, chest: 0.9, bust: 0.55, waist: 0.8, hips: 1.15, arms: 0.85, legs: 0.95 }, face: { eyes: "anime", fringe: 2, blush: true, shine: true }, colors: { hair: "#d0473a", skin: "#d9a88f", eyes: "#ffb347", coat: "#452a26", belt: "#f2b63d", bracer: "#ff8a3d", glove: "#2e1b1c", legs: "#2e1b1c", boots: "#452a26", blade: "#ffb347", guard: "#9a6018", grip: "#1a0f12", glow: "#ff8a3d", scarf: "#d0473a", tails: "#452a26", trim: "#f2b63d" } }],
  ["Muschio", { body: { head: 1, hair: 1, neck: 1.15, shoulders: 1.2, chest: 1.2, bust: 0, waist: 1.15, hips: 0.95, arms: 1.25, legs: 1.2 }, face: { eyes: "dot", fringe: 1, mouth: true, shine: false }, colors: { hair: "#7a4f3c", skin: "#e0b49a", eyes: "#8fe388", coat: "#335033", belt: "#a8998a", bracer: "#8fe388", glove: "#233826", legs: "#233826", boots: "#5e3b31", blade: "#c8f0b8", guard: "#a8998a", grip: "#452a26", glow: "#8fe388", scarf: "#4b6e43", tails: "#335033", trim: "#a8998a" } }],
];
function buildPresets() {
  const host = $("#presets");
  for (const [name, p] of PRESETS) {
    const full = normalizeSkin({ ...DEFAULT_SKIN, ...p, name, ramps: p === DEFAULT_SKIN ? DEFAULT_SKIN.ramps : {}, colors: { ...DEFAULT_SKIN.colors, ...p.colors } });
    const b = el("button", { type: "button", class: "preset" }, `<i>${["coat", "hair", "belt", "bracer"].map((k) => `<b style="background:${full.colors[k]}"></b>`).join("")}</i>${name}`);
    b.addEventListener("click", () => { skin = structuredClone(full); refresh(true); status(`Preset ${name}.`); });
    host.append(b);
  }
}
const NATURAL_HAIR = ["#2b2742", "#4a3428", "#7a4f3c", "#a8735f", "#c4655a", "#d9b27a", "#efe6d8", "#a9cfd0", "#38334f"];
/** A random palette that still holds together: one hue for the clothes, its complement for everything that glows. */
function randomSkin() {
  const pick = (a) => a[Math.floor(Math.random() * a.length)], rnd = (a, b) => a + Math.random() * (b - a);
  const h = rnd(0, 360), acc = h + 180 + rnd(-25, 25), metal = h + rnd(25, 50);
  const c = (hh, s, l) => hslToHex(hh, s, l);
  const light = Math.random() < 0.45, coatL = light ? rnd(64, 80) : rnd(24, 36), coatS = rnd(12, 38);
  const accent = c(acc, rnd(65, 90), rnd(55, 66));
  skin.colors = {
    hair: Math.random() < 0.65 ? pick(NATURAL_HAIR) : c(acc, rnd(30, 60), rnd(45, 70)),
    skin: c(rnd(18, 32), rnd(35, 55), rnd(45, 78)), eyes: accent,
    coat: c(h, coatS, coatL), belt: c(metal, rnd(55, 75), rnd(45, 58)), bracer: accent,
    glove: c(h, 18, 20), legs: c(h + 8, 16, light ? 30 : 18), boots: c(rnd(15, 35), 30, rnd(22, 32)),
    blade: c(acc, rnd(40, 70), rnd(68, 78)), guard: c(metal, 70, 55), grip: c(h, 20, 16), glow: accent,
    scarf: Math.random() < 0.5 ? accent : c(metal, 65, 52), tails: c(h, coatS, coatL), trim: c(metal, rnd(55, 75), rnd(45, 58)),
  };
  skin.ramps = {};
  refresh();
  status("Palette casuale. Premi di nuovo per un'altra.");
}
let hueBase = null;
const hueSlider = $("#hue");
hueSlider.addEventListener("pointerdown", () => (hueBase = structuredClone(skin)));
hueSlider.addEventListener("keydown", () => (hueBase ??= structuredClone(skin)));
hueSlider.addEventListener("input", () => {
  hueBase ??= structuredClone(skin);
  const d = Number(hueSlider.value), rot = (hex) => { const [h, s, l] = hexToHsl(hex); return hslToHex(h + d, s, l); };
  skin = structuredClone(hueBase);
  for (const k of Object.keys(skin.colors)) if (k !== "skin") skin.colors[k] = rot(skin.colors[k]);
  for (const [k, ramp] of Object.entries(skin.ramps)) if (k !== "skin") skin.ramps[k] = ramp.map(rot);
  refresh();
});
hueSlider.addEventListener("change", () => { hueBase = null; hueSlider.value = 0; });

// ------------------------------------------------------------------ panel: build, face, accessories, animation
for (const k of ["scarf", "hair", "tails"]) {
  const r = $(`#part-${k}`);
  r.addEventListener("input", () => { skin.parts[k] = Number(r.value); r.nextElementSibling.value = r.value; refresh(true); });
}
// build: one slider per measure; the rig redraws her with the new proportions
for (const [k, name, lo, hi, step] of BUILD) {
  const lab = el("label", { class: "slider" }, name);
  const r = el("input", { type: "range", id: `build-${k}`, min: lo, max: hi, step });
  r.addEventListener("input", () => { skin.body[k] = Number(r.value); refresh(true); });
  lab.append(r, el("output"));
  $("#build").append(lab);
}
for (const [id, name] of EYE_STYLES) {
  const b = el("button", { type: "button", role: "radio", "data-e": id }, name);
  b.addEventListener("click", () => { skin.face.eyes = id; refresh(true); });
  $("#eyestyle").append(b);
}
$("#fringe").addEventListener("input", (e) => { skin.face.fringe = Number(e.target.value); refresh(true); });
for (const k of ["shine", "blush", "mouth"]) $("#" + k).addEventListener("change", (e) => { skin.face[k] = e.target.checked; refresh(true); });
for (const [id, name] of ANIMS) {
  const b = el("button", { type: "button", role: "radio", "aria-checked": id === anim }, name);
  b.addEventListener("click", () => { anim = id; t = 0; document.querySelectorAll("#anims button").forEach((x) => x.setAttribute("aria-checked", x === b)); });
  $("#anims").append(b);
}
$("#autorot").addEventListener("change", (e) => (autorot = e.target.checked));
$("#yaw").addEventListener("input", (e) => { yawDeg = Number(e.target.value); autorot = false; $("#autorot").checked = false; });
$("#name").addEventListener("input", (e) => { skin.name = e.target.value; $("#title-name").textContent = skin.name || "Wren"; });
$("#random").addEventListener("click", randomSkin);

// ------------------------------------------------------------------ apply, export, import
function status(msg) { $("#status").textContent = msg; }
$("#apply").addEventListener("click", () => {
  skin = normalizeSkin(skin);
  status(saveSkin(skin)
    ? "Applicata. Il gioco aperto in un'altra scheda si aggiorna da solo; altrimenti alla prossima scena."
    : "Il browser non permette di salvare qui: esporta il .json e importalo dalle impostazioni del gioco.");
});
$("#export").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(normalizeSkin(skin), null, 2)], { type: "application/json" });
  const a = el("a", { href: URL.createObjectURL(blob), download: `${(skin.name || "wren").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.runewake-skin.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  status("Esportata. Importala dalle impostazioni del gioco, sezione Aspetto.");
});
$("#import").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try { skin = normalizeSkin(JSON.parse(await file.text())); refresh(true); status(`Importata: ${skin.name}.`); }
  catch { status("Questo file non è una skin di Runewake."); }
  e.target.value = "";
});

buildPresets();
buildColors();
refresh(true);
requestAnimationFrame(frame);
