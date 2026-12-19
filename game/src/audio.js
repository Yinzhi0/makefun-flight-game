// Every sound is synthesised with WebAudio — no files, no network. A twin
// engine hum tracks the throttle, rings chime, and the stall horn complains.
export class SoundDeck {
  constructor() { this.ctx = null; this.enabled = true; this.engine = null; }
  ensure() {
    if (this.ctx || !this.enabled) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const osc = this.ctx.createOscillator(), osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain(); gain.gain.value = 0.0;
    osc.type = 'sawtooth'; osc2.type = 'triangle';
    const filter = this.ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 420;
    osc.connect(filter); osc2.connect(filter); filter.connect(gain); gain.connect(this.ctx.destination);
    osc.start(); osc2.start();
    this.engine = { osc, osc2, gain, filter };
  }
  setEngine(throttle, speed, flying) {
    if (!this.ctx || !this.engine) return;
    const t = this.ctx.currentTime;
    const base = 52 + throttle * 88 + speed * 0.12;
    this.engine.osc.frequency.setTargetAtTime(base, t, 0.08);
    this.engine.osc2.frequency.setTargetAtTime(base * 1.5 + 3, t, 0.08);
    this.engine.filter.frequency.setTargetAtTime(320 + throttle * 900, t, 0.1);
    this.engine.gain.gain.setTargetAtTime(flying && this.enabled ? 0.028 + throttle * 0.035 : 0, t, 0.12);
  }
  blip(freq, seconds = 0.16, type = 'sine', volume = 0.12) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator(), gain = this.ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    osc.connect(gain); gain.connect(this.ctx.destination);
    osc.start(t); osc.stop(t + seconds + 0.02);
  }
  ring() { this.blip(880, 0.22); setTimeout(() => this.blip(1318, 0.3), 90); }
  stall() { this.blip(196, 0.18, 'square', 0.05); }
  thud() { this.blip(64, 0.5, 'triangle', 0.22); }
  toggle() {
    this.enabled = !this.enabled;
    if (this.enabled) this.ensure();
    if (this.engine) this.engine.gain.gain.value = 0;
    return this.enabled;
  }
}
