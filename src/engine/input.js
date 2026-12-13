// Keyboard + mouse through rebindable actions. Every physical input is a "code": KeyboardEvent.code
// (layout-independent: KeyW is the same key on an Italian or a US keyboard) or Mouse0..Mouse4.
export const ACTIONS = [
  ["up", "Su"], ["down", "Giù"], ["left", "Sinistra"], ["right", "Destra"],
  ["attack", "Attacco"], ["dodge", "Schivata"], ["parry", "Parata"],
  ["skill", "Abilità: Lancia d'etere"], ["ult", "Suprema: Rintocco"],
  ["lock", "Aggancio bersaglio"], ["swap", "Cambia arma"], ["interact", "Interagisci"],
  ["spell1", "Incantesimo 1"], ["spell2", "Incantesimo 2"], ["spell3", "Incantesimo 3"], ["spell4", "Incantesimo 4"],
  // shortcuts: menus and quality of life (keyboard only, they work in menus too)
  ["map", "Mappa", "menu"], ["grimoire", "Grimorio", "menu"], ["stats", "Statistiche", "menu"], ["camera", "Camera (terza persona / dall'alto)", "menu"], ["gear", "Equipaggiamento", "menu"], ["settings", "Comandi e impostazioni", "menu"], ["archive", "Archivio dei frammenti", "menu"],
  ["pause", "Pausa", "menu"], ["hud", "Mostra o nascondi l'interfaccia", "menu"], ["fullscreen", "Schermo intero", "menu"],
  ["screenshot", "Foto della schermata", "menu"],
];

// Zenless Zone Zero as the base: right click or Shift to dodge. Space is the parry.
export const DEFAULT_BINDINGS = {
  up: ["KeyW", "ArrowUp"], down: ["KeyS", "ArrowDown"], left: ["KeyA", "ArrowLeft"], right: ["KeyD", "ArrowRight"],
  attack: ["Mouse0", null], dodge: ["Mouse2", "ShiftLeft"], parry: ["Space", null],
  skill: ["KeyE", null], ult: ["KeyQ", null], lock: ["Mouse1", null], swap: ["KeyR", null], interact: ["KeyF", null],
  spell1: ["Digit1", null], spell2: ["Digit2", null], spell3: ["Digit3", null], spell4: ["Digit4", null], grimoire: ["KeyB", null], stats: ["KeyC", null], camera: ["KeyV", null],
  map: ["KeyM", null], gear: ["Tab", "KeyI"], settings: ["KeyO", null], archive: ["KeyJ", null], pause: ["KeyP", null],
  hud: ["KeyH", null], fullscreen: ["F2", null], screenshot: ["F9", null],
};

const NAMES = {
  Space: "Spazio", ShiftLeft: "Shift sin.", ShiftRight: "Shift des.", ControlLeft: "Ctrl sin.", ControlRight: "Ctrl des.",
  AltLeft: "Alt", AltRight: "Alt Gr", Enter: "Invio", Tab: "Tab", CapsLock: "Bloc Maiusc", Backspace: "Backspace",
  ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→",
  Mouse0: "Clic sinistro", Mouse1: "Clic rotella", Mouse2: "Clic destro", Mouse3: "Mouse 4", Mouse4: "Mouse 5",
};
export function codeLabel(code) {
  if (!code) return "–";
  if (NAMES[code]) return NAMES[code];
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Numpad")) return "Num " + code.slice(6);
  return code;
}

export class Input {
  constructor(canvas, bindings) {
    this.canvas = canvas;
    this.bindings = bindings;
    this.down = new Set();
    this.hit = new Set();
    this.cx = 240; this.cy = 135; // canvas pixels
    this.project = null; // canvas pixel -> frame pixel (the perspective camera sets it)
    this.rot = null; // third person: the camera's yaw (movement is relative to it)
    this.lookDX = 0;
    this.wantLock = false; // third person: clicking the game captures the pointer to turn the camera
    this.wheel = 0;
    this.enabled = true;
    this.capturing = false; // the settings screen is listening for a new binding
    addEventListener("keydown", (e) => {
      if (this.capturing || e.target?.closest?.("input, textarea")) return;
      const c = e.code || e.key;
      if (c === "Space" || c === "Tab" || c.startsWith("Arrow") || /^F\d+$/.test(c) && c !== "F5" && c !== "F12") e.preventDefault();
      if (!this.down.has(c)) this.hit.add(c);
      this.down.add(c);
    });
    addEventListener("keyup", (e) => this.down.delete(e.code || e.key));
    addEventListener("blur", () => this.down.clear());
    addEventListener("mousemove", (e) => this.track(e));
    addEventListener("mousedown", (e) => {
      this.track(e);
      if (e.button === 1) e.preventDefault(); // no autoscroll on the middle button
      if (this.capturing || e.target.closest?.("button, .ui-panel, #minimap")) return;
      // third person: the first click on the game captures the pointer (Esc gives it back)
      if (this.wantLock && document.pointerLockElement !== this.canvas && this.enabled) { this.canvas.requestPointerLock?.()?.catch?.(() => {}); }
      const c = "Mouse" + e.button;
      if (!this.down.has(c)) this.hit.add(c);
      this.down.add(c);
    });
    addEventListener("mouseup", (e) => this.down.delete("Mouse" + e.button));
    addEventListener("wheel", (e) => { this.wheel += Math.sign(e.deltaY); }, { passive: true });
    addEventListener("contextmenu", (e) => e.preventDefault());
    addEventListener("auxclick", (e) => e.preventDefault());
  }
  track(e) {
    if (document.pointerLockElement === this.canvas) { this.lookDX += e.movementX || 0; return; }
    const r = this.canvas.getBoundingClientRect();
    this.cx = ((e.clientX - r.left) / r.width) * this.canvas.width;
    this.cy = ((e.clientY - r.top) / r.height) * this.canvas.height;
  }
  /** The mouse in frame pixels (with the perspective camera: the ground point under the cursor). */
  get mx() { return this.project ? this.project(this.cx, this.cy)[0] : this.cx; }
  get my() { return this.project ? this.project(this.cx, this.cy)[1] : this.cy; }
  codes(action) { return (this.bindings[action] ?? []).filter(Boolean); }
  /** Held this frame. */
  act(action) { return this.enabled && this.codes(action).some((c) => this.down.has(c)); }
  /** Pressed this frame. */
  tap(action) { return this.enabled && this.codes(action).some((c) => this.hit.has(c)); }
  axis() {
    let x = 0, y = 0;
    if (this.act("left")) x -= 1;
    if (this.act("right")) x += 1;
    if (this.act("up")) y -= 1;
    if (this.act("down")) y += 1;
    const l = Math.hypot(x, y) || 1;
    x /= l; y /= l;
    if (this.rot != null && (x || y)) {
      // third person: "up" is where the camera looks, "right" is its right
      const fx = Math.cos(this.rot), fy = Math.sin(this.rot);
      return [-fy * x + fx * -y, fx * x + fy * -y];
    }
    return [x, y];
  }
  /** Mouse movement since last asked (third-person camera turn; only while the pointer is captured). */
  takeLook() { const d = this.lookDX; this.lookDX = 0; return this.enabled ? d : 0; }
  get pointerLocked() { return document.pointerLockElement === this.canvas; }
  takeWheel() { const w = this.enabled ? this.wheel : 0; this.wheel = 0; return w; }
  endFrame() {
    this.hit.clear();
    this.wheel = 0;
  }
}
