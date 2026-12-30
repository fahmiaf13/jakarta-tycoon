/** Small synthesis toolbox. Everything the game plays is built from these parts; there are no audio files. */
export class Kit {
  readonly c: AudioContext; readonly white: AudioBuffer; readonly brown: AudioBuffer
  constructor(c: AudioContext) {
    this.c = c; this.white = c.createBuffer(1, c.sampleRate * 3, c.sampleRate); this.brown = c.createBuffer(1, c.sampleRate * 6, c.sampleRate)
    const w = this.white.getChannelData(0), b = this.brown.getChannelData(0); for (let i = 0; i < w.length; i++) w[i] = Math.random() * 2 - 1
    let v = 0; for (let i = 0; i < b.length; i++) { v = (v + (Math.random() * 2 - 1) * 0.02) / 1.02; b[i] = v * 3.5 }
    // blend the tail into the head so the loop has no click
    const n = c.sampleRate >> 2; for (let i = 0; i < n; i++) { const t = i / n, k = b.length - n + i; b[k] = b[k] * (1 - t) + b[i] * t } b.copyWithin(0, n); b.fill(0, b.length - n); this.loopEnd = (b.length - n) / c.sampleRate
  }
  private loopEnd: number
  gain(v: number, to?: AudioNode) { const g = this.c.createGain(); g.gain.value = v; if (to) g.connect(to); return g }
  filter(type: BiquadFilterType, f: number, q: number, to: AudioNode) { const n = this.c.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n }
  pan(v: number, to: AudioNode) { const p = this.c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, v)); p.connect(to); return p }
  /** Endless noise bed; returns its level control, initially silent. */
  bed(kind: 'white' | 'brown', type: BiquadFilterType, f: number, q: number, to: AudioNode) {
    const g = this.gain(0, to), fl = this.filter(type, f, q, g), s = this.c.createBufferSource(); s.buffer = this[kind]; s.loop = true; if (kind === 'brown') s.loopEnd = this.loopEnd; s.connect(fl); s.start(0, Math.random() * 2); return { level: g.gain, freq: fl.frequency }
  }
  /** Oscillator that modulates a parameter forever. */
  lfo(f: number, depth: number, to: AudioParam, type: OscillatorType = 'sine') { const o = this.c.createOscillator(), g = this.c.createGain(); o.type = type; o.frequency.value = f; g.gain.value = depth; o.connect(g).connect(to); o.start(); return o }
  /** One enveloped tone; `f1` glides the pitch. */
  tone(to: AudioNode, at: number, f: number, dur: number, vol: number, type: OscillatorType = 'sine', f1 = f, attack = 0.004) {
    const o = this.c.createOscillator(), g = this.c.createGain(); o.type = type; o.frequency.setValueAtTime(f, at); if (f1 !== f) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), at + dur)
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + attack); g.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(attack + 0.01, dur)); o.connect(g).connect(to); o.start(at); o.stop(at + dur + 0.05)
  }
  /** Tone held flat, for horns. */
  held(to: AudioNode, at: number, f: number, dur: number, vol: number, type: OscillatorType) { const o = this.c.createOscillator(), g = this.c.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.012); g.gain.setValueAtTime(vol, at + dur); g.gain.linearRampToValueAtTime(0, at + dur + 0.04); o.connect(g).connect(to); o.start(at); o.stop(at + dur + 0.08) }
  /** Filtered noise burst. */
  burst(to: AudioNode, at: number, dur: number, vol: number, type: BiquadFilterType, f: number, f1 = f, q = 0.8, attack = 0.003, kind: 'white' | 'brown' = 'white') {
    const s = this.c.createBufferSource(), g = this.c.createGain(), fl = this.filter(type, f, q, g); s.buffer = this[kind]; s.loop = true; fl.frequency.setValueAtTime(f, at); if (f1 !== f) fl.frequency.exponentialRampToValueAtTime(f1, at + dur)
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + attack); g.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(attack + 0.01, dur)); g.connect(to); s.connect(fl); s.start(at, Math.random() * 2); s.stop(at + dur + 0.05)
  }
  /** Soft room: decaying, darkening stereo noise as an impulse response. */
  reverb(secs: number, to: AudioNode) {
    const n = this.c.sampleRate * secs, b = this.c.createBuffer(2, n, this.c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let lp = 0; for (let i = 0; i < n; i++) { const t = i / n; lp += (Math.random() * 2 - 1 - lp) * (0.55 - 0.45 * t); d[i] = lp * (1 - t) ** 3 } }
    const v = this.c.createConvolver(); v.buffer = b; v.connect(to); return v
  }
}
