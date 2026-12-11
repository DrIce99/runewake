// Synthesised sound effects (WebAudio, no samples). Every hit, parry and dodge has its own voice so the ear
// learns the combat as fast as the eye does.
let ctx = null, master = null, verb = null, noiseBuf = null, volume = 1;
/** Master volume 0..1 (from the settings). */
export function setVolume(v) { volume = Math.max(0, Math.min(1, v)); if (master) master.gain.value = 0.55 * volume; }

function init() {
  if (ctx) return true;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  } catch { return false; }
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 4;
  master = ctx.createGain();
  master.gain.value = 0.55 * volume;
  master.connect(comp).connect(ctx.destination);
  // a small hall: decaying noise impulse
  verb = ctx.createConvolver();
  const len = ctx.sampleRate * 1.4, ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  }
  verb.buffer = ir;
  const vg = ctx.createGain();
  vg.gain.value = 0.35;
  verb.connect(vg).connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  return true;
}
export function unlockAudio() {
  if (init() && ctx.state === "suspended") ctx.resume();
}

function out(wet = 0) {
  const g = ctx.createGain();
  g.connect(master);
  if (wet > 0) { const s = ctx.createGain(); s.gain.value = wet; g.connect(s).connect(verb); }
  return g;
}
function env(g, t, a, peak, d) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}
function tone({ type = "sine", f0, f1 = f0, dur = 0.2, vol = 0.3, wet = 0, delay = 0, attack = 0.004 }) {
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  env(g, t, attack, vol, dur);
  o.connect(g).connect(out(wet));
  o.start(t); o.stop(t + attack + dur + 0.05);
}
function noise({ dur = 0.15, vol = 0.3, type = "bandpass", f0 = 2000, f1 = f0, q = 1, wet = 0, delay = 0, attack = 0.003 }) {
  const t = ctx.currentTime + delay, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf;
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  env(g, t, attack, vol, dur);
  s.connect(f).connect(g).connect(out(wet));
  s.start(t, Math.random() * 0.5); s.stop(t + attack + dur + 0.05);
}
function wub({ f = 55, dur = 0.35, vol = 0.25, rate = 9, delay = 0 }) {
  // a growl with an LFO on the filter: the Hexborn's voice
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), o2 = ctx.createOscillator(), flt = ctx.createBiquadFilter(), lfo = ctx.createOscillator(), lg = ctx.createGain(), g = ctx.createGain();
  o.type = "sawtooth"; o2.type = "square";
  o.frequency.value = f; o2.frequency.value = f * 1.005;
  flt.type = "lowpass"; flt.Q.value = 9; flt.frequency.value = 500;
  lfo.frequency.value = rate; lg.gain.value = 420;
  lfo.connect(lg).connect(flt.frequency);
  env(g, t, 0.01, vol, dur);
  o.connect(flt); o2.connect(flt); flt.connect(g).connect(out(0.15));
  for (const n of [o, o2, lfo]) { n.start(t); n.stop(t + dur + 0.1); }
}

const SFX = {
  swing(step = 0) {
    const f = [3200, 2800, 3600, 1600][step % 4];
    noise({ dur: 0.13, vol: 0.22, f0: f, f1: f * 0.35, q: 1.4 });
    if (step === 3) noise({ dur: 0.25, vol: 0.25, f0: 900, f1: 200, q: 0.9 });
  },
  hit(heavy = false) {
    tone({ f0: heavy ? 150 : 190, f1: 45, dur: heavy ? 0.22 : 0.12, vol: heavy ? 0.6 : 0.42 });
    noise({ dur: 0.07, vol: 0.35, type: "highpass", f0: 2500, q: 0.7 });
    tone({ type: "square", f0: 1200, f1: 600, dur: 0.03, vol: 0.08 });
    if (heavy) noise({ dur: 0.3, vol: 0.25, f0: 400, f1: 90, q: 0.8, wet: 0.4 });
  },
  parry() {
    tone({ type: "triangle", f0: 1760, dur: 0.6, vol: 0.28, wet: 0.7 });
    tone({ type: "triangle", f0: 2637, dur: 0.45, vol: 0.18, wet: 0.7 });
    tone({ type: "sine", f0: 3520, dur: 0.3, vol: 0.1, wet: 0.8 });
    noise({ dur: 0.05, vol: 0.4, type: "highpass", f0: 4000 });
    tone({ f0: 90, f1: 40, dur: 0.3, vol: 0.5 });
  },
  perfect() {
    noise({ dur: 0.25, vol: 0.18, f0: 600, f1: 5000, q: 2, attack: 0.18 });
    tone({ type: "sine", f0: 660, f1: 1980, dur: 0.35, vol: 0.16, wet: 0.8, delay: 0.05 });
    tone({ type: "triangle", f0: 1320, dur: 0.5, vol: 0.12, wet: 0.9, delay: 0.12 });
  },
  dash() { noise({ dur: 0.16, vol: 0.18, f0: 1200, f1: 3800, q: 1.1 }); },
  teleGold() {
    tone({ type: "triangle", f0: 1568, dur: 0.18, vol: 0.16, wet: 0.5 });
    tone({ type: "triangle", f0: 2093, dur: 0.22, vol: 0.12, wet: 0.5, delay: 0.06 });
  },
  teleHex() { wub({ f: 49, dur: 0.32, vol: 0.22, rate: 12 }); tone({ type: "square", f0: 220, f1: 110, dur: 0.18, vol: 0.06 }); },
  hurt() {
    tone({ type: "square", f0: 260, f1: 70, dur: 0.2, vol: 0.2 });
    noise({ dur: 0.18, vol: 0.3, f0: 800, f1: 200 });
  },
  guardBreak() { tone({ type: "sawtooth", f0: 300, f1: 60, dur: 0.35, vol: 0.2 }); noise({ dur: 0.2, vol: 0.3, f0: 1500, f1: 300 }); },
  stagger() {
    tone({ type: "triangle", f0: 880, f1: 220, dur: 0.5, vol: 0.2, wet: 0.6 });
    wub({ f: 41, dur: 0.5, vol: 0.2, rate: 6 });
  },
  die() { tone({ type: "sawtooth", f0: 400, f1: 50, dur: 0.4, vol: 0.14 }); noise({ dur: 0.4, vol: 0.22, f0: 3000, f1: 300, wet: 0.3 }); },
  shot() { tone({ type: "square", f0: 1400, f1: 300, dur: 0.09, vol: 0.09 }); noise({ dur: 0.05, vol: 0.12, type: "highpass", f0: 3000 }); },
  skill() {
    tone({ type: "sawtooth", f0: 220, f1: 880, dur: 0.18, vol: 0.12 });
    noise({ dur: 0.3, vol: 0.2, f0: 2000, f1: 6000, q: 3 });
    tone({ type: "sine", f0: 1320, dur: 0.4, vol: 0.12, wet: 0.7, delay: 0.08 });
  },
  ult() {
    tone({ f0: 80, f1: 30, dur: 1.2, vol: 0.7 });
    noise({ dur: 1, vol: 0.35, f0: 6000, f1: 200, wet: 0.6 });
    wub({ f: 36.7, dur: 1.1, vol: 0.3, rate: 4 });
    tone({ type: "triangle", f0: 1760, dur: 1.2, vol: 0.12, wet: 0.9, delay: 0.1 });
  },
  pickup() { [988, 1319, 1976].forEach((f, i) => tone({ type: "triangle", f0: f, dur: 0.12, vol: 0.12, wet: 0.4, delay: i * 0.05 })); },
  ui() { tone({ type: "triangle", f0: 990, dur: 0.05, vol: 0.08 }); },
  confirm() { tone({ type: "triangle", f0: 784, dur: 0.08, vol: 0.1 }); tone({ type: "triangle", f0: 1175, dur: 0.14, vol: 0.1, delay: 0.07, wet: 0.4 }); },
  wave() { [392, 523, 784].forEach((f, i) => tone({ type: "square", f0: f, dur: 0.22, vol: 0.06, wet: 0.5, delay: i * 0.1 })); wub({ f: 55, dur: 0.6, vol: 0.18, rate: 8, delay: 0.3 }); },
  door() { noise({ dur: 0.35, vol: 0.15, f0: 400, f1: 1800, q: 2 }); tone({ type: "sine", f0: 330, f1: 660, dur: 0.3, vol: 0.08, wet: 0.5 }); },
  type() { tone({ type: "square", f0: 1400 + Math.random() * 300, dur: 0.012, vol: 0.025 }); },
};

export function sfx(name, ...args) {
  if (!ctx || ctx.state !== "running") return;
  try { SFX[name]?.(...args); } catch {}
}
