// Synthesized WebAudio for Aurora Fjord Kart GP: engine hum, countdown beeps,
// item jingles, boost whoosh, banana splat and a finish fanfare. No audio files.
export class KartAudio {
  constructor() {
    this.ctx = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.muted = false;
  }

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    // Two detuned saws through a lowpass make a puttering kart engine.
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;
    const sub = this.ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.value = 28;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(filter);
    sub.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    sub.start();
    this.engineSub = sub;
    this.engineFilter = filter;
  }

  setEngine(speedRatio, racing) {
    if (!this.ctx || !this.engineOsc) return;
    const t = this.ctx.currentTime;
    const freq = 52 + Math.abs(speedRatio) * 165;
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
    this.engineSub.frequency.setTargetAtTime(freq / 2, t, 0.06);
    this.engineFilter.frequency.setTargetAtTime(360 + Math.abs(speedRatio) * 900, t, 0.08);
    this.engineGain.gain.setTargetAtTime(racing && !this.muted ? 0.055 : 0, t, 0.09);
  }

  tone(freq, dur, type = 'sine', vol = 0.18, delay = 0, slideTo = null) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain); gain.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  noise(dur, vol = 0.2, freq = 900, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter); filter.connect(gain); gain.connect(this.master);
    src.start(t0);
  }

  countBeep(final) { this.tone(final ? 880 : 440, final ? 0.5 : 0.18, 'square', 0.14); }
  pickup() { [660, 880, 1320].forEach((f, i) => this.tone(f, 0.16, 'triangle', 0.16, i * 0.07)); }
  coin() { this.tone(1560, 0.12, 'sine', 0.12); this.tone(2090, 0.2, 'sine', 0.1, 0.06); }
  boost() { this.noise(0.55, 0.22, 1400); this.tone(220, 0.5, 'sawtooth', 0.07, 0, 660); }
  shield() { this.tone(520, 0.35, 'sine', 0.14, 0, 1040); }
  splat() { this.noise(0.25, 0.25, 300); this.tone(300, 0.3, 'triangle', 0.16, 0, 90); }
  bump() { this.noise(0.12, 0.18, 220); this.tone(120, 0.14, 'sine', 0.2, 0, 60); }
  driftBoost() { this.noise(0.35, 0.16, 2000); this.tone(500, 0.3, 'triangle', 0.1, 0, 980); }
  frost() { [1800, 1500, 1200].forEach((f, i) => this.tone(f, 0.25, 'sine', 0.1, i * 0.08)); }
  lap() { [784, 988, 1175].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.15, i * 0.1)); }
  fanfare() {
    [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone(f, 0.42, 'triangle', 0.18, i * 0.16));
    this.noise(0.8, 0.06, 3000, 0.2);
  }
}
