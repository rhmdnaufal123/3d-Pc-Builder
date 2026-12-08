// Web Audio system. All sounds are synthesised at runtime (no audio files):
// UI clicks, screws, fan/pump hums (positional), BIOS beeps, ambience and a
// small generative music track.

export type Sfx = 'click' | 'place' | 'remove' | 'screw' | 'snap' | 'error' | 'notify' | 'startup' | 'typing' | 'connect' | 'unlock' | 'cash' | 'shutter' | 'whoosh';

export interface Mix {
  master: number;
  music: number;
  sfx: number;
  ambient: number;
}

class AudioSystem {
  private ctx: AudioContext | null = null;
  private buses: Record<keyof Mix, GainNode> | null = null;
  private noise: AudioBuffer | null = null;
  private fan: { src: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode; panner: PannerNode } | null = null;
  private pump: { osc: OscillatorNode; gain: GainNode } | null = null;
  private ambience: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private musicTimer = 0;
  private musicStep = 0;
  private nextNote = 0;
  private mix: Mix = { master: 0.8, music: 0.35, sfx: 0.8, ambient: 0.4 };
  private beatEnv = 0;

  /** Must be called from a user gesture (browser autoplay policy). */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctx();
    } catch {
      return;
    }
    const c = this.ctx;
    const master = c.createGain();
    master.connect(c.destination);
    const mk = () => {
      const g = c.createGain();
      g.connect(master);
      return g;
    };
    this.buses = { master, music: mk(), sfx: mk(), ambient: mk() };
    this.analyser = c.createAnalyser();
    this.analyser.fftSize = 256;
    this.buses.music.connect(this.analyser);
    const len = c.sampleRate * 2;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02; // brown-ish
      d[i] = w * 0.5 + last * 3;
    }
    this.setMix(this.mix);
    this.startAmbience();
    this.startMusic();
  }

  get ready() {
    return !!this.ctx;
  }

  setMix(m: Mix) {
    this.mix = m;
    if (!this.buses || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.buses.master.gain.setTargetAtTime(m.master, t, 0.05);
    this.buses.music.gain.setTargetAtTime(m.music * 0.5, t, 0.05);
    this.buses.sfx.gain.setTargetAtTime(m.sfx, t, 0.05);
    this.buses.ambient.gain.setTargetAtTime(m.ambient, t, 0.05);
  }

  private env(g: GainNode, t: number, a: number, peak: number, d: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  private tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.2, when = 0, bus: 'sfx' | 'music' = 'sfx', slide = 0) {
    if (!this.ctx || !this.buses) return;
    const c = this.ctx;
    const t = c.currentTime + when;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    this.env(g, t, 0.005, vol, dur);
    o.connect(g).connect(this.buses[bus]);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private burst(dur: number, freq: number, q = 1, vol = 0.3, when = 0, bus: 'sfx' | 'music' = 'sfx', type: BiquadFilterType = 'bandpass') {
    if (!this.ctx || !this.buses || !this.noise) return;
    const c = this.ctx;
    const t = c.currentTime + when;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    this.env(g, t, 0.002, vol, dur);
    s.connect(f).connect(g).connect(this.buses[bus]);
    s.start(t, Math.random());
    s.stop(t + dur + 0.05);
  }

  play(s: Sfx) {
    if (!this.ctx) return;
    switch (s) {
      case 'click':
        this.burst(0.03, 3500, 2, 0.25);
        break;
      case 'place':
        this.burst(0.08, 600, 1.2, 0.5);
        this.tone(140, 0.12, 'sine', 0.25);
        break;
      case 'remove':
        this.burst(0.06, 900, 1, 0.35);
        this.tone(220, 0.1, 'sine', 0.15, 0, 'sfx', 0.6);
        break;
      case 'snap':
        this.burst(0.02, 4200, 4, 0.5);
        this.burst(0.03, 2200, 3, 0.4, 0.03);
        break;
      case 'screw':
        for (let i = 0; i < 6; i++) this.burst(0.015, 2800 + i * 120, 6, 0.25, i * 0.045);
        break;
      case 'error':
        this.tone(220, 0.15, 'square', 0.12);
        this.tone(165, 0.22, 'square', 0.12, 0.14);
        break;
      case 'notify':
        this.tone(880, 0.12, 'sine', 0.18);
        this.tone(1320, 0.18, 'sine', 0.15, 0.1);
        break;
      case 'startup':
        this.burst(0.4, 200, 0.5, 0.4, 0, 'sfx', 'lowpass');
        this.tone(55, 0.6, 'sine', 0.3, 0, 'sfx', 1.6);
        break;
      case 'typing':
        for (let i = 0; i < 5; i++) this.burst(0.02, 2500 + Math.random() * 1500, 3, 0.2, i * 0.07 + Math.random() * 0.03);
        break;
      case 'connect':
        this.burst(0.025, 1800, 3, 0.45);
        this.burst(0.02, 3200, 5, 0.35, 0.05);
        break;
      case 'unlock':
        [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.15, i * 0.08));
        break;
      case 'cash':
        this.tone(1568, 0.08, 'square', 0.08);
        this.tone(2093, 0.25, 'square', 0.08, 0.08);
        break;
      case 'shutter':
        this.burst(0.03, 5000, 1, 0.5);
        this.burst(0.05, 1500, 1, 0.4, 0.06);
        break;
      case 'whoosh':
        this.burst(0.35, 800, 0.6, 0.25, 0, 'sfx', 'lowpass');
        break;
    }
  }

  /** BIOS beep pattern, e.g. "l s s s". */
  beep(pattern: string) {
    if (!this.ctx || !pattern) return;
    let t = 0;
    for (const p of pattern.split(' ')) {
      const d = p === 'l' ? 0.55 : 0.14;
      this.tone(1000, d, 'square', 0.1, t);
      t += d + 0.15;
    }
  }

  /** Positional fan noise for the running PC. */
  setFans(on: boolean, intensity: number, pos?: { x: number; y: number; z: number }) {
    if (!this.ctx || !this.buses || !this.noise) return;
    const c = this.ctx;
    if (on && !this.fan) {
      const src = c.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const filter = c.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 500;
      const gain = c.createGain();
      gain.gain.value = 0;
      const panner = c.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 0.6;
      src.connect(filter).connect(gain).connect(panner).connect(this.buses.sfx);
      src.start();
      this.fan = { src, filter, gain, panner };
    }
    if (this.fan) {
      const t = c.currentTime;
      this.fan.gain.gain.setTargetAtTime(on ? 0.06 + intensity * 0.22 : 0, t, 0.4);
      this.fan.filter.frequency.setTargetAtTime(300 + intensity * 1600, t, 0.4);
      if (pos) {
        this.fan.panner.positionX.setTargetAtTime(pos.x, t, 0.1);
        this.fan.panner.positionY.setTargetAtTime(pos.y, t, 0.1);
        this.fan.panner.positionZ.setTargetAtTime(pos.z, t, 0.1);
      }
      if (!on) {
        const f = this.fan;
        this.fan = null;
        setTimeout(() => f.src.stop(), 1500);
      }
    }
  }

  setPump(on: boolean) {
    if (!this.ctx || !this.buses) return;
    const c = this.ctx;
    if (on && !this.pump) {
      const osc = c.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 48;
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 180;
      const gain = c.createGain();
      gain.gain.value = 0;
      osc.connect(lp).connect(gain).connect(this.buses.sfx);
      osc.start();
      gain.gain.setTargetAtTime(0.03, c.currentTime, 0.5);
      this.pump = { osc, gain };
    } else if (!on && this.pump) {
      const p = this.pump;
      this.pump = null;
      p.gain.gain.setTargetAtTime(0, c.currentTime, 0.3);
      setTimeout(() => p.osc.stop(), 1200);
    }
  }

  setListener(pos: { x: number; y: number; z: number }, fwd: { x: number; y: number; z: number }) {
    if (!this.ctx) return;
    const l = this.ctx.listener;
    const t = this.ctx.currentTime;
    if (l.positionX) {
      l.positionX.setTargetAtTime(pos.x, t, 0.05);
      l.positionY.setTargetAtTime(pos.y, t, 0.05);
      l.positionZ.setTargetAtTime(pos.z, t, 0.05);
      l.forwardX.setTargetAtTime(fwd.x, t, 0.05);
      l.forwardY.setTargetAtTime(fwd.y, t, 0.05);
      l.forwardZ.setTargetAtTime(fwd.z, t, 0.05);
    }
  }

  private startAmbience() {
    if (!this.ctx || !this.buses || !this.noise) return;
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 220;
    const g = c.createGain();
    g.gain.value = 0.08;
    src.connect(f).connect(g).connect(this.buses.ambient);
    src.start();
    this.ambience = g;
  }

  /** Small generative lo-fi loop (84 BPM) scheduled ahead of time. */
  private startMusic() {
    const chords = [
      [220, 261.6, 329.6, 392],
      [174.6, 220, 261.6, 329.6],
      [196, 246.9, 293.7, 349.2],
      [164.8, 207.7, 246.9, 329.6],
    ];
    const spb = 60 / 84;
    const sched = () => {
      if (!this.ctx) return;
      while (this.nextNote < this.ctx.currentTime + 0.3) {
        const when = Math.max(0, this.nextNote - this.ctx.currentTime);
        const step = this.musicStep % 32;
        const bar = Math.floor(this.musicStep / 8) % 4;
        if (step % 8 === 0) for (const f of chords[bar]) this.tone(f, spb * 3.6, 'triangle', 0.035, when, 'music');
        if (step % 4 === 0) {
          this.tone(110, 0.25, 'sine', 0.3, when, 'music', 0.35);
          setTimeout(() => (this.beatEnv = 1), when * 1000);
        }
        if (step % 4 === 2) this.burst(0.12, 1800, 0.8, 0.12, when, 'music');
        if (step % 2 === 1) this.burst(0.03, 8000, 1, 0.05, when, 'music', 'highpass');
        if (step % 8 === 6 && Math.random() > 0.4) this.tone(chords[bar][Math.floor(Math.random() * 4)] * 2, spb * 0.9, 'sine', 0.05, when, 'music');
        this.nextNote += spb / 2;
        this.musicStep++;
      }
    };
    this.nextNote = this.ctx!.currentTime + 0.2;
    this.musicTimer = window.setInterval(sched, 100);
  }

  /** 0..1 beat energy for music-reactive RGB (works even if music is muted). */
  beat(dt: number): number {
    if (this.analyser && this.mix.music > 0.02 && this.mix.master > 0.02) {
      const data = new Uint8Array(this.analyser.frequencyBinCount);
      this.analyser.getByteFrequencyData(data);
      let s = 0;
      for (let i = 0; i < 8; i++) s += data[i];
      const v = Math.min(1, s / (8 * 200));
      this.beatEnv = Math.max(v, this.beatEnv - dt * 3);
    } else {
      // simulated tempo when music is muted or audio is locked
      const t = performance.now() / 1000;
      const ph = (t * (84 / 60)) % 1;
      this.beatEnv = Math.max(Math.exp(-ph * 6), this.beatEnv - dt * 3);
    }
    return this.beatEnv;
  }

  dispose() {
    clearInterval(this.musicTimer);
    void this.ctx?.close();
    this.ctx = null;
  }
}

export const audio = new AudioSystem();
