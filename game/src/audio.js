// Synthesised WebAudio sound: whistle, kicks, post, crowd swell and goal roar.
// No audio files; everything is oscillators and filtered noise, created lazily
// on the first user gesture so browsers never block it.

export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.crowdGain = null;
    this.excitement = 0.25;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.ctx.destination);
    this.startCrowd();
  }

  noiseBuffer(seconds = 2) {
    const rate = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(1, rate * seconds, rate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28; // soften into a crowd-like wash
      data[i] = last * 1.6;
    }
    return buf;
  }

  startCrowd() {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer(3);
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 620;
    filter.Q.value = 0.55;
    this.crowdGain = this.ctx.createGain();
    this.crowdGain.gain.value = 0.035;
    src.connect(filter).connect(this.crowdGain).connect(this.master);
    src.start();
  }

  setExcitement(v) {
    this.excitement = v;
    if (!this.ctx || !this.crowdGain) return;
    const target = this.muted ? 0 : 0.025 + v * 0.085;
    this.crowdGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.35);
  }

  tone(freq, dur, type = 'sine', gain = 0.16, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  thump(power = 0.5) {
    // A boot meeting the ball: short low sine plus a noise click.
    this.tone(120 + power * 60, 0.13, 'sine', 0.22 + power * 0.25, 52);
    if (!this.ctx || this.muted) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer(0.12);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 900;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.12 + power * 0.14, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + 0.1);
    src.connect(f).connect(g).connect(this.master);
    src.start();
  }

  whistle(blasts = 1) {
    for (let i = 0; i < blasts; i++) {
      this.tone(2350, blasts > 1 && i === blasts - 1 ? 0.55 : 0.22, 'square', 0.045, 2280, i * 0.3);
    }
  }

  post() { this.tone(1180, 0.5, 'triangle', 0.2, 1090); this.tone(1760, 0.32, 'sine', 0.1, 1650); }
  tackle() { this.thump(0.25); this.tone(300, 0.09, 'triangle', 0.08, 180); }
  save() { this.thump(0.7); this.setExcitement(0.95); }
  click() { this.tone(660, 0.07, 'triangle', 0.1, 520); }
  bounce() { this.tone(190, 0.07, 'sine', 0.06, 130); }

  goal() {
    this.setExcitement(1);
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.34, 'triangle', 0.14, null, i * 0.11));
    if (!this.ctx || this.muted) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer(1.6);
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = 950; f.Q.value = 0.4;
    const g = this.ctx.createGain();
    const t = this.ctx.currentTime;
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.34, t + 0.14);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.55);
    src.connect(f).connect(g).connect(this.master);
    src.start();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }
}
