// Procedural Web Audio engine for Night Market Wok (zero external audio files).
export class SoundEngine {
  constructor() {
    this.ac = null;
    this.master = null;
    this.noiseBuf = null;
    this.rainGain = null;
    this.sizzleGain = null;
    this.sizzleFilter = null;
    this.muted = false;
  }

  init() {
    if (!window.AudioContext) return;
    try {
      if (!this.ac) {
        const ac = new AudioContext();
        this.ac = ac;
        this.master = ac.createGain();
        this.master.gain.value = this.muted ? 0 : 0.52;
        this.master.connect(ac.destination);

        // 2-second white noise buffer for rain, sizzle, and flame bursts
        const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < data.length; i++) {
          data[i] = Math.random() * 2 - 1;
        }
        this.noiseBuf = buf;

        // Ambient night-market rain loop
        const rainSrc = ac.createBufferSource();
        rainSrc.buffer = buf;
        rainSrc.loop = true;
        const rainFilter = ac.createBiquadFilter();
        rainFilter.type = 'lowpass';
        rainFilter.frequency.value = 520;
        this.rainGain = ac.createGain();
        this.rainGain.gain.value = 0;
        rainSrc.connect(rainFilter);
        rainFilter.connect(this.rainGain);
        this.rainGain.connect(this.master);
        rainSrc.start();

        // Dynamic wok sizzle loop
        const sizzleSrc = ac.createBufferSource();
        sizzleSrc.buffer = buf;
        sizzleSrc.loop = true;
        this.sizzleFilter = ac.createBiquadFilter();
        this.sizzleFilter.type = 'bandpass';
        this.sizzleFilter.frequency.value = 2600;
        this.sizzleFilter.Q.value = 0.7;
        this.sizzleGain = ac.createGain();
        this.sizzleGain.gain.value = 0;
        sizzleSrc.connect(this.sizzleFilter);
        this.sizzleFilter.connect(this.sizzleGain);
        this.sizzleGain.connect(this.master);
        sizzleSrc.start();
      }
      if (this.ac.state === 'suspended') {
        this.ac.resume().catch(() => {});
      }
    } catch {
      // Audio unavailable
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.ac && this.master) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.52, this.ac.currentTime, 0.03);
    }
  }

  updateAmbience(live, itemCount, heatLevel, isTossing) {
    if (!this.ac) return;
    const t = this.ac.currentTime;
    this.rainGain.gain.setTargetAtTime(live ? 0.055 : 0.02, t, 0.25);
    const active = live && itemCount > 0 && !isTossing;
    const targetSizzle = active ? Math.min(0.24, (0.04 + itemCount * 0.025) * (0.4 + heatLevel * 0.8)) : 0;
    this.sizzleGain.gain.setTargetAtTime(targetSizzle, t, 0.08);
    this.sizzleFilter.frequency.setTargetAtTime(1800 + heatLevel * 2200, t, 0.1);
  }

  tone(f1, f2, dur, gain = 0.16, delay = 0, type = 'sine') {
    if (!this.ac || this.muted) return;
    const t = this.ac.currentTime + delay;
    const o = this.ac.createOscillator();
    const g = this.ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f1, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  noise(freq, q, dur, gain = 0.2, delay = 0, type = 'bandpass') {
    if (!this.ac || this.muted || !this.noiseBuf) return;
    const t = this.ac.currentTime + delay;
    const src = this.ac.createBufferSource();
    src.buffer = this.noiseBuf;
    const filter = this.ac.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const g = this.ac.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(t, Math.random() * 0.4);
    src.stop(t + dur + 0.02);
  }

  cue(name) {
    this.init();
    if (!this.ac || this.muted) return;
    switch (name) {
      case 'click':
        this.tone(680, 420, 0.055, 0.08);
        break;
      case 'drop':
        this.tone(240, 110, 0.09, 0.14, 0, 'triangle');
        this.noise(3400, 0.8, 0.16, 0.22, 0.04);
        break;
      case 'toss':
        this.noise(420, 0.6, 0.32, 0.34, 0, 'lowpass');
        this.noise(2400, 0.9, 0.24, 0.24, 0.05);
        this.tone(180, 95, 0.12, 0.16, 0, 'triangle');
        break;
      case 'wokhei':
        // Bright harmonic sizzle when landing a great wok-hei toss
        this.noise(1600, 0.5, 0.28, 0.3, 0, 'lowpass');
        this.tone(587, 880, 0.18, 0.12, 0.02, 'triangle');
        break;
      case 'sauce':
        this.noise(4200, 1.1, 0.26, 0.28);
        this.tone(440, 290, 0.12, 0.08);
        break;
      case 'steam':
        this.noise(2800, 1.4, 0.35, 0.18, 0, 'highpass');
        this.tone(320, 480, 0.12, 0.08, 0.02);
        break;
      case 'plate':
        this.tone(1280, 960, 0.11, 0.12);
        this.noise(1900, 1.2, 0.12, 0.12, 0.02);
        break;
      case 'serve':
        // Service bell + cheerful triad
        this.tone(1568, 1568, 0.35, 0.16);
        this.tone(659, 659, 0.22, 0.12, 0.06, 'triangle');
        this.tone(784, 784, 0.26, 0.13, 0.14, 'triangle');
        this.tone(1046, 1046, 0.34, 0.14, 0.22, 'triangle');
        break;
      case 'wrong':
        this.tone(220, 155, 0.24, 0.18, 0, 'sawtooth');
        this.tone(165, 120, 0.26, 0.16, 0.12, 'sawtooth');
        break;
      case 'burn':
        this.noise(1200, 0.8, 0.38, 0.3);
        this.tone(170, 90, 0.3, 0.16, 0, 'sawtooth');
        break;
      case 'trash':
        this.tone(190, 75, 0.16, 0.16, 0, 'triangle');
        this.noise(900, 0.9, 0.14, 0.18);
        break;
      case 'shift':
        [440, 554, 659].forEach((f, i) => this.tone(f, f, 0.28, 0.12, i * 0.11, 'triangle'));
        break;
      case 'win':
        [523, 659, 784, 1046].forEach((f, i) => this.tone(f, f, 0.36, 0.14, i * 0.12, 'triangle'));
        break;
      case 'loss':
        [330, 277, 220].forEach((f, i) => this.tone(f, f, 0.34, 0.14, i * 0.14, 'triangle'));
        break;
    }
  }
}
