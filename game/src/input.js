// Keyboard and mouse, merged into one set of flight controls each frame.
// Mouse position banks and pitches (centre is neutral), the wheel works the
// throttle, and keys always win while they are held.
export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, seen: false };
    this.wheelThrottle = 0;
    this.pressed = new Set();
    addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (!e.repeat) this.pressed.add(k);
      this.keys.add(k);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    canvas.addEventListener('mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      this.mouse.y = ((e.clientY - r.top) / r.height) * 2 - 1;
      this.mouse.seen = true;
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.wheelThrottle += e.deltaY < 0 ? 0.14 : -0.14;
    }, { passive: false });
    canvas.addEventListener('mousedown', () => canvas.focus?.());
  }
  takePressed() { const p = [...this.pressed]; this.pressed.clear(); return p; }
  controls() {
    const k = this.keys;
    let bank = (k.has('arrowright') || k.has('d') ? 1 : 0) - (k.has('arrowleft') || k.has('a') ? 1 : 0);
    let pitch = (k.has('arrowup') || k.has('w') ? 1 : 0) - (k.has('arrowdown') || k.has('s') ? 1 : 0);
    if (bank === 0 && this.mouse.seen) bank = Math.max(-1, Math.min(1, this.mouse.x * 1.35));
    if (pitch === 0 && this.mouse.seen) pitch = Math.max(-1, Math.min(1, -this.mouse.y * 1.15));
    let throttleDelta = (k.has('shift') || k.has('+') || k.has('=') ? 1 : 0)
      - (k.has('control') || k.has('-') || k.has('_') ? 1 : 0);
    throttleDelta += this.wheelThrottle * 4;
    this.wheelThrottle = 0;
    return { bank, pitch, throttleDelta, brake: k.has(' ') || k.has('b') };
  }
}
