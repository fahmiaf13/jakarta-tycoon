import type { Kit } from './kit'

/** Cents above the root. Day pieces use an open slendro-like scale, night pieces the darker pelog. */
const SLENDRO = [0, 240, 480, 720, 960], PELOG = [0, 120, 270, 670, 785]
const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)]

/**
 * Generative, gamelan-flavoured score. A slow skeleton melody is decorated by a wooden
 * xylophone at double time, over soft pads, with a gong closing each cycle. Pieces last
 * about two minutes and leave silence between them.
 */
export class Music {
  private k: Kit; private dry: GainNode; private wet: AudioNode; private beat = 0; private at = 0; private rest = 0; private scale = SLENDRO; private root = 220; private phrase: number[] = []; private alt: number[] = []; private len = 128; private tempo = 0.8
  constructor(k: Kit, out: AudioNode) { this.k = k; this.dry = k.gain(1.5, out); this.wet = k.gain(0.95, k.reverb(3.2, out)) }
  private hz(d: number) { const o = Math.floor(d / 5); return this.root * 2 ** (o + this.scale[d - o * 5] / 1200) }
  /** An eight-note line that moves mostly by step and comes home at the end. */
  private line(start: number) { const p = [start]; for (let i = 1; i < 7; i++) p.push(Math.max(0, Math.min(8, p[i - 1] + pick([-2, -1, -1, 1, 1, 2])))); p.push(pick([0, 5, 3])); return p }
  private begin(t: number, night: boolean) {
    this.scale = night ? PELOG : SLENDRO; this.root = night ? 196 : pick([220, 233, 207]); this.tempo = night ? 0.98 : 0.82; this.phrase = this.line(pick([2, 3, 5])); this.alt = this.line(pick([4, 5, 7])); this.len = pick([128, 160]); this.beat = 0; this.at = t + 0.3
  }
  private out(vol: number, wet: number, pan: number) { const g = this.k.pan(pan, this.dry), s = this.k.gain(vol, g); s.connect(this.k.gain(wet, this.wet)); return s }
  private saron(t: number, f: number, v: number) { const o = this.out(1, 0.7, -0.2); this.k.tone(o, t, f, 2.4, v, 'sine'); this.k.tone(o, t, f * 2.003, 1.3, v * 0.28, 'sine'); this.k.tone(o, t, f * 2.76, 0.5, v * 0.16, 'sine') }
  private gambang(t: number, f: number, v: number) { const o = this.out(1, 0.35, 0.3); this.k.tone(o, t, f, 0.34, v, 'sine', f, 0.002); this.k.tone(o, t, f * 3.9, 0.07, v * 0.3, 'sine', f * 3.9, 0.001) }
  private gong(t: number, v: number) { const o = this.out(1, 0.6, 0), f = this.root / 4; this.k.tone(o, t, f, 5.5, v, 'sine', f * 0.985, 0.03); this.k.tone(o, t, f * 1.012, 5, v * 0.7, 'sine', f, 0.04); this.k.tone(o, t, f * 2.02, 2.4, v * 0.3, 'sine', f * 2, 0.02) }
  private pad(t: number, d: number, dur: number, v: number) {
    const c = this.k.c, g = c.createGain(), fl = this.k.filter('lowpass', 620, 0.4, g); g.connect(this.dry); g.connect(this.wet); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + dur * 0.4); g.gain.linearRampToValueAtTime(0, t + dur)
    for (const [n, det] of [[d, -5], [d, 6], [d + 3, 0], [d + 5, 3]]) { const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = this.hz(n) / 2; o.detune.value = det; o.connect(fl); o.start(t); o.stop(t + dur + 0.1) }
  }
  /** Schedule ahead; call a few times a second. */
  update(night: boolean) {
    const now = this.k.c.currentTime; if (!this.phrase.length) { if (now < this.rest) return; this.begin(now, night) }
    if (this.at < now) this.at = now + 0.05
    while (this.at < now + 0.6) {
      const b = this.beat, bar = b >> 3, i = b & 7, t = this.at + (Math.random() - 0.5) * 0.012, sect = bar % 4, line = sect === 2 ? this.alt : this.phrase, intro = bar < 2, outro = b >= this.len - 16
      if (i === 0) { this.pad(t, line[0] % 5, this.tempo * 9.5, 0.055); if (bar % 2 === 0) this.gong(t, 0.2) }
      const n = line[i]; if (!intro || i % 2 === 0) this.saron(t, this.hz(n), i % 4 === 0 ? 0.13 : 0.095)
      // the xylophone circles the coming note, thinning out as sections change
      if (!intro && !outro && sect !== 1) { const nx = line[(i + 1) & 7]; for (let q = 0; q < 2; q++) if (Math.random() < 0.82) this.gambang(t + (q * this.tempo) / 2, this.hz((q ? nx + pick([-1, 1]) : n) + 5), 0.05 + 0.02 * (1 - q)) }
      this.at += this.tempo * (outro ? 1 + (b - this.len + 16) * 0.02 : 1); if (++this.beat >= this.len) { this.gong(this.at, 0.24); this.phrase = []; this.rest = this.at + 22 + Math.random() * 25; return }
    }
  }
}
