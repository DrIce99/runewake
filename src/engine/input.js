// Keyboard + mouse, with edge detection ("pressed this frame") and a short buffer for combat inputs.
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.down = new Set();
    this.hit = new Set();
    this.mx = 240; this.my = 135; // canvas pixels
    this.mouse = [false, false, false];
    this.mouseHit = [false, false, false];
    this.enabled = true;
    addEventListener("keydown", (e) => {
      const k = e.key.toLowerCase();
      if ([" ", "tab"].includes(k) || e.code === "Space") e.preventDefault();
      if (!this.down.has(k)) this.hit.add(k);
      this.down.add(k);
    });
    addEventListener("keyup", (e) => this.down.delete(e.key.toLowerCase()));
    addEventListener("blur", () => { this.down.clear(); this.mouse = [false, false, false]; });
    addEventListener("mousemove", (e) => this.track(e));
    addEventListener("mousedown", (e) => {
      this.track(e);
      if (e.target.closest?.("button, .ui-panel")) return;
      this.mouse[e.button] = true;
      this.mouseHit[e.button] = true;
    });
    addEventListener("mouseup", (e) => (this.mouse[e.button] = false));
    addEventListener("contextmenu", (e) => e.preventDefault());
  }
  track(e) {
    const r = this.canvas.getBoundingClientRect();
    this.mx = ((e.clientX - r.left) / r.width) * this.canvas.width;
    this.my = ((e.clientY - r.top) / r.height) * this.canvas.height;
  }
  isDown(...ks) { return this.enabled && ks.some((k) => this.down.has(k)); }
  pressed(...ks) { return this.enabled && ks.some((k) => this.hit.has(k)); }
  click(b = 0) { return this.enabled && this.mouseHit[b]; }
  held(b = 0) { return this.enabled && this.mouse[b]; }
  axis() {
    let x = 0, y = 0;
    if (this.isDown("a", "arrowleft")) x -= 1;
    if (this.isDown("d", "arrowright")) x += 1;
    if (this.isDown("w", "arrowup")) y -= 1;
    if (this.isDown("s", "arrowdown")) y += 1;
    const l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  }
  endFrame() {
    this.hit.clear();
    this.mouseHit = [false, false, false];
  }
}
