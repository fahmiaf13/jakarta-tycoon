import type { PerspectiveCamera, Vector3 } from 'three'
import { Terrain, cellOf, idx, inside } from '../core/constants'
import type { Note, Simulation } from '../sim/simulation'
import { isEmergency } from '../sim/traffic'
import { Kit } from './kit'
import { Music } from './music'
import type { Volumes } from './volumes'

export type Cue = 'click' | 'build' | 'road' | 'zone' | 'demolish' | 'error' | 'saved' | 'good' | 'warn' | 'bad' | 'event' | 'mission'

/** Hours at which the mosque drum sounds, roughly Jakarta's five prayer times. */
const BEDUG = [4.6, 11.9, 15.2, 17.9, 19.1]
/** Engine character per vehicle type: idle Hz, Hz per m/s, flutter depth, loudness. */
const MOTOR = (t: number): [number, number, number, number] => (t === 5 ? [36, 3.4, 0.9, 1.25] : t >= 6 && t <= 9 ? [62, 7, 0.45, 0.8] : t === 10 || t === 11 || t === 12 || t === 13 || t === 15 ? [27, 2.6, 0.35, 1.3] : [40, 4, 0.12, 0.6])

interface Voice { i: number; type: number; osc: OscillatorNode; lfo: OscillatorNode; flut: GainNode; g: GainNode; pan: StereoPannerNode }
type Bed = ReturnType<Kit['bed']>

/** Listens to the simulation and turns it into sound. The ear sits at the camera focus and rises as you zoom out. */
export class Sound {
  ctx: AudioContext | null = null; out: GainNode | null = null
  private k!: Kit; private bus!: { music: GainNode; city: GainNode; fx: GainNode }; private music!: Music; private vol: Volumes; private abort = new AbortController(); private beds!: Record<'hum' | 'road' | 'rain' | 'patter' | 'wind' | 'sea' | 'crowd' | 'train' | 'fire' | 'cricket', Bed>
  private voices: Voice[] = []; private siren!: { osc: OscillatorNode; g: GainNode; pan: StereoPannerNode }; private at = 0; private hour = -1; private hornAt = 0; private birdAt = 0; private vendorAt = 0; private hammerAt = 0; private env = { sea: 0, green: 0, crowd: 0 }; private envAt = 0
  private ear = { x: 0, z: 0, h: 100, rx: 1, rz: 0 }

  constructor(vol: Volumes) {
    this.vol = vol; const o = { signal: this.abort.signal, capture: true }
    // browsers only allow audio after the player has touched the page
    for (const e of ['pointerdown', 'keydown'] as const) addEventListener(e, this.wake, o)
    document.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest?.('button'); if (b && !b.disabled) this.cue('click') }, o)
    document.addEventListener('visibilitychange', this.power, o)
  }
  private wake = () => { if (this.vol.muted) return; if (!this.ctx) { try { this.build() } catch (e) { console.warn('Audio is unavailable', e); this.abort.abort(); return } } if (this.ctx!.state !== 'running') this.power() }
  /** Muted or hidden means no audio work at all. */
  private power = () => { const c = this.ctx; if (!c || c.state === 'closed') return; void (document.hidden || this.vol.muted ? c.suspend() : c.resume()).catch(() => {}) }
  setVolumes(v: Volumes) {
    const was = this.vol.muted; this.vol = v; if (this.ctx) { const t = this.ctx.currentTime, s = (p: AudioParam, x: number) => p.setTargetAtTime(x * x, t, 0.05); s(this.out!.gain, v.master); s(this.bus.music.gain, v.music); s(this.bus.city.gain, v.city); s(this.bus.fx.gain, v.effects) }
    if (was !== v.muted) { if (v.muted) this.power(); else this.wake() }
  }
  private build() {
    const c = this.ctx = new AudioContext({ latencyHint: 'interactive' }), k = this.k = new Kit(c), lim = c.createDynamicsCompressor(); lim.threshold.value = -10; lim.ratio.value = 12; lim.attack.value = 0.004; lim.release.value = 0.2; lim.connect(c.destination)
    this.out = k.gain(0, lim); this.bus = { music: k.gain(0, this.out), city: k.gain(0, this.out), fx: k.gain(0, this.out) }; this.music = new Music(k, this.bus.music)
    const b = this.bus.city; this.beds = { hum: k.bed('brown', 'lowpass', 190, 0.5, b), road: k.bed('white', 'bandpass', 720, 0.5, b), rain: k.bed('white', 'highpass', 1400, 0.4, b), patter: k.bed('white', 'bandpass', 420, 0.7, b), wind: k.bed('brown', 'bandpass', 340, 1.4, b), sea: k.bed('white', 'lowpass', 620, 0.3, k.gain(1, b)), crowd: k.bed('brown', 'bandpass', 520, 1.6, b), train: k.bed('white', 'bandpass', 300, 1.1, b), fire: k.bed('brown', 'lowpass', 460, 0.5, b), cricket: this.crickets(b) }
    k.lfo(0.13, 130, this.beds.wind.freq); k.lfo(0.11, 260, this.beds.sea.freq); k.lfo(0.37, 120, this.beds.crowd.freq)
    for (let i = 0; i < 5; i++) { const pan = k.pan(0, b), g = k.gain(0, pan), lp = k.filter('lowpass', 420, 0.6, g), flut = k.gain(1, lp), osc = c.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 40; osc.connect(flut); const lfo = k.lfo(20, 0.2, flut.gain); osc.start(); this.voices.push({ i: -1, type: -1, osc, lfo, flut, g, pan }) }
    { const pan = k.pan(0, b), g = k.gain(0, pan), lp = k.filter('lowpass', 1700, 0.7, g), osc = c.createOscillator(); osc.type = 'square'; osc.frequency.value = 850; k.lfo(0.45, 260, osc.frequency, 'triangle'); osc.connect(lp); osc.start(); this.siren = { osc, g, pan } }
    this.setVolumes(this.vol)
  }
  /** Two insects a little out of step, gated into chirps. */
  private crickets(to: AudioNode): Bed { const k = this.k, level = k.gain(0, to); for (const [f, r, p] of [[4250, 17, -0.6], [4720, 21, 0.6]]) { const pan = k.pan(p, level), gate = k.gain(0.5, pan), trill = k.gain(0.5, gate), o = this.ctx!.createOscillator(); o.frequency.value = f; o.connect(trill); k.lfo(r, 0.5, trill.gain); k.lfo(r / 23, 0.5, gate.gain, 'square'); o.start() } return { level: level.gain, freq: this.ctx!.createConstantSource().offset } }

  /** Loudness and stereo position of a point in the world; `ref` is how many metres it carries. */
  private place(x: number, z: number, ref: number): [number, number] { const e = this.ear, dx = x - e.x, dz = z - e.z, d = Math.hypot(dx, dz, e.h); return [(ref / (ref + d)) ** 2, Math.max(-0.9, Math.min(0.9, (dx * e.rx + dz * e.rz) / (d + 12)))] }
  private get ready() { return !!this.ctx && this.ctx.state === 'running' }

  update(sim: Simulation, cam: PerspectiveCamera, focus: Vector3, span: number, o: { live: boolean; paused: boolean; night: number }) {
    if (!this.ready) return; const now = this.ctx!.currentTime; if (now < this.at) return; this.at = now + 0.12
    const m = cam.matrixWorld.elements, l = Math.hypot(m[0], m[2]) || 1; this.ear = { x: focus.x, z: focus.z, h: Math.max(3, span * 0.32), rx: m[0] / l, rz: m[2] / l }
    this.music.update(o.night > 0.5); const set = (p: AudioParam, v: number, tau = 0.35) => p.setTargetAtTime(v, now, tau)
    const W = sim.weather, still = o.paused || sim.speed === 0 || !!sim.event, hush = o.paused ? 0.2 : o.live ? 1 : 0.55, near = 1 / (1 + (span / 150) ** 2), T = sim.traffic, B = this.beds
    this.scan(sim, focus, now)
    // vehicles around the ear
    let cars = 0, stuck = 0, si = -1, sg = 0; const best: { i: number; g: number }[] = [], P = T.b
    for (let i = 0; i < T.n; i++) { const x = P[i * 4], z = P[i * 4 + 2]; if (Math.abs(x - focus.x) > 420 || Math.abs(z - focus.z) > 420) continue; const [g] = this.place(x, z, 60); cars += g; if (T.v[i] < 0.5) stuck += g; if (isEmergency(T.type[i]) && T.type[i] !== 16) { const [q] = this.place(x, z, 190); if (q > sg) { sg = q; si = i } } if (g > 0.05) best.push({ i, g }) }
    best.sort((a, b) => b.g - a.g); this.engines(sim, best, still ? 0.35 * hush : hush, now)
    if (si >= 0) set(this.siren.pan.pan, this.place(P[si * 4], P[si * 4 + 2], 190)[1], 0.15); set(this.siren.g.gain, still ? 0 : sg * 0.13 * hush, 0.2)
    const busy = Math.min(1, T.n / 380); set(B.hum.level, (0.03 + 0.08 * busy) * (1 - 0.55 * near) * (still ? 0.35 : 1) * hush, 0.6); set(B.road.level, Math.min(0.09, cars * 0.011) * (still ? 0.3 : 1) * hush)
    set(B.rain.level, W.rain * (0.05 + 0.10 * near) * hush, 0.8); set(B.patter.level, W.rain * W.rain * (0.05 + 0.10 * near) * hush, 0.8)
    set(B.wind.level, (0.015 + 0.45 * Math.max(0, W.wind - 0.35) + 0.07 * (1 - near)) * (still ? 0.6 : 1) * hush, 1); set(B.sea.level, this.env.sea * (0.05 + 0.10 * near) * hush, 0.8)
    const day = sim.hour > 5.5 && sim.hour < 18 ? 1 : 0, dry = 1 - Math.min(1, W.rain * 1.6); set(B.crowd.level, this.env.crowd * near * dry * (sim.hour < 5 || sim.hour > 22.5 ? 0.15 : 1) * (still ? 0.2 : 1) * 0.32 * hush); set(B.cricket.level, (1 - day) * dry * near * (0.25 + this.env.green) * 0.02 * hush, 1.2)
    this.trains(sim, still, hush, set); this.burning(sim, still, hush, set)
    if (!o.live || still) { this.hour = sim.hour; return }
    if (now > this.hornAt && Math.random() < Math.min(0.09, 0.012 + stuck * 0.03) && best.length) { const near = best.slice(0, 14), v = near[Math.floor(Math.random() * near.length)].i, [g, pan] = this.place(P[v * 4], P[v * 4 + 2], 90); this.horn(T.type[v], g, pan, now); this.hornAt = now + 0.7 + Math.random() * 2.5 }
    if (now > this.birdAt) { this.birdAt = now + 0.8 + Math.random() * 5; if (day && dry > 0.6 && near * this.env.green > 0.08) this.bird(now, near * this.env.green) }
    if (now > this.vendorAt) { this.vendorAt = now + 14 + Math.random() * 26; if (dry > 0.6 && near > 0.3 && this.env.crowd > 0.1 && sim.hour > 6 && sim.hour < 23) this.vendor(now, near, sim.hour > 16.5) }
    if (now > this.hammerAt) { this.hammerAt = now + 1.2 + Math.random() * 3; this.hammer(sim, now) }
    this.bedug(sim, now)
  }
  /** What surrounds the ear: shoreline, greenery, people. Cheap, but still only twice a second. */
  private scan(sim: Simulation, f: Vector3, now: number) {
    if (now < this.envAt) return; this.envAt = now + 0.5; const w = sim.w, cx = cellOf(f.x), cz = cellOf(f.z); let sea = 0, green = 0, crowd = 0, n = 0
    for (let dz = -8; dz <= 8; dz += 2) for (let dx = -8; dx <= 8; dx += 2) { const x = cx + dx, z = cz + dz; if (!inside(x, z)) { continue } const i = idx(x, z), t = w.terrain[i]; n++; if (t === Terrain.Sea) sea++; else if (t === Terrain.Land && !w.road[i] && !w.bld[i]) green++; const b = Math.abs(dx) < 5 && Math.abs(dz) < 5 && w.bld[i] ? w.buildings.get(w.bld[i]) : undefined; if (b) crowd += b.pop + b.jobs }
    n = Math.max(1, n); this.env = { sea: Math.min(1, (sea / n) * 2.2), green: Math.min(1, (green / n) * 1.8), crowd: Math.min(1, crowd / 2200) }
  }
  private engines(sim: Simulation, best: { i: number; g: number }[], k: number, now: number) {
    const T = sim.traffic, want = best.slice(0, this.voices.length).map((b) => b.i)
    for (const v of this.voices) {
      if (v.i >= 0 && (!want.includes(v.i) || T.type[v.i] !== v.type)) { v.i = -1; v.g.gain.setTargetAtTime(0, now, 0.08); continue }
      if (v.i < 0) { const n = want.find((i) => !this.voices.some((q) => q.i === i)); if (n === undefined) { v.g.gain.setTargetAtTime(0, now, 0.1); continue } v.i = n; v.type = T.type[n]; const [f, s] = MOTOR(v.type); v.osc.frequency.setValueAtTime(f + T.v[n] * s, now) }
      const [f, s, fl, loud] = MOTOR(v.type), sp = T.v[v.i], hz = (f + sp * s) * (0.94 + (T.seed[v.i] % 1) * 0.12), [g, pan] = this.place(T.b[v.i * 4], T.b[v.i * 4 + 2], 34)
      v.osc.frequency.setTargetAtTime(hz, now, 0.18); v.lfo.frequency.setTargetAtTime(hz / 2.02, now, 0.18); v.flut.gain.setTargetAtTime(1 - fl * 0.4, now, 0.1); v.g.gain.setTargetAtTime(g * loud * (0.10 + 0.08 * Math.min(1, sp / 9)) * k, now, 0.2); v.pan.pan.setTargetAtTime(pan, now, 0.15)
    }
  }
  private trains(sim: Simulation, still: boolean, hush: number, set: (p: AudioParam, v: number, t?: number) => void) {
    let g = 0; if (!still) { const p = { x: 0, y: 0, z: 0, h: 0 }; for (const l of [...sim.transit.lines, ...sim.transit.passing]) for (let k = 0; k < l.trains; k++) { sim.transit.sample(l, sim.transit.along(l, k, sim.transit.t).s, p); g = Math.max(g, this.place(p.x, p.z, 75)[0]) } } set(this.beds.train.level, g * 0.34 * hush, 0.25)
  }
  private burning(sim: Simulation, still: boolean, hush: number, set: (p: AudioParam, v: number, t?: number) => void) {
    let g = 0, pan = 0; for (const id of sim.burning) { const b = sim.w.buildings.get(id); if (!b) continue; const [q, p] = this.place(...sim.w.centre(b), 80); if (q > g) { g = q; pan = p } } set(this.beds.fire.level, g * 0.5 * hush)
    if (g > 0.04 && !still) { const t = this.ctx!.currentTime, to = this.k.pan(pan, this.bus.city); for (let i = 0; i < 3; i++) if (Math.random() < 0.6) this.k.burst(to, t + Math.random() * 0.12, 0.03, g * 0.35, 'highpass', 1500 + Math.random() * 2500) }
  }
  private horn(type: number, g: number, pan: number, t: number) {
    const to = this.k.filter('lowpass', 2300, 0.5, this.k.pan(pan, this.bus.city)), moto = type >= 5 && type <= 9, big = type >= 10 && type <= 13, f = (moto ? 560 : big ? 250 : 400) * (0.94 + Math.random() * 0.12), n = Math.random() < 0.6 ? 2 : 1, v = g * 0.11
    for (let i = 0; i < n; i++) { const d = n === 2 ? 0.09 : 0.2 + Math.random() * 0.25, s = t + i * 0.17; this.k.held(to, s, f, d, v, 'square'); if (!moto) this.k.held(to, s, f * 1.24, d, v * 0.8, 'square') }
  }
  private bird(t: number, g: number) { const to = this.k.pan(Math.random() * 1.6 - 0.8, this.bus.city), f = 2300 + Math.random() * 2200, n = 2 + Math.floor(Math.random() * 4), up = Math.random() < 0.5; for (let i = 0; i < n; i++) this.k.tone(to, t + i * (0.1 + Math.random() * 0.03), f * (1 + i * 0.03), 0.08, Math.min(0.05, g * 0.07), 'sine', f * (up ? 1.3 : 0.75), 0.012) }
  /** Street sellers announce themselves by rhythm: a bowl by day, a wooden block after dusk. */
  private vendor(t: number, near: number, evening: boolean) { const to = this.k.pan(Math.random() * 1.4 - 0.7, this.bus.city), v = near * 0.14; for (let r = 0; r < 2; r++) (evening ? [0, 0.17, 0.34, 0.62] : [0, 0.14, 0.42, 0.56, 0.7]).forEach((o) => { const s = t + r * 1.3 + o; if (evening) { this.k.tone(to, s, 920, 0.07, v, 'triangle', 780, 0.001); this.k.burst(to, s, 0.02, v * 0.5, 'bandpass', 1900) } else { this.k.tone(to, s, 2480, 0.5, v * 0.45, 'sine', 2480, 0.001); this.k.tone(to, s, 5900, 0.16, v * 0.18, 'sine', 5900, 0.001) } }) }
  private hammer(sim: Simulation, t: number) {
    let g = 0, pan = 0; for (const id of sim.building) { const b = sim.w.buildings.get(id); if (!b) continue; const [q, p] = this.place(...sim.w.centre(b), 60); if (q > g) { g = q; pan = p } } if (g < 0.03) return
    const to = this.k.pan(pan, this.bus.city), n = 2 + Math.floor(Math.random() * 4), f = 1300 + Math.random() * 900; for (let i = 0; i < n; i++) { this.k.tone(to, t + i * 0.27, f, 0.12, g * 0.16, 'triangle', f * 0.97, 0.001); this.k.burst(to, t + i * 0.27, 0.03, g * 0.2, 'bandpass', 2600) }
  }
  /** The mosque drum: slow strokes that gather speed, from the direction of the nearest mosque. */
  private bedug(sim: Simulation, t: number) {
    const a = this.hour, h = sim.hour; this.hour = h; if (a < 0 || h - a <= 0 || h - a > 0.4 || !BEDUG.some((q) => a < q && h >= q)) return
    let g = 0, pan = 0; for (const b of sim.w.buildings.values()) { if ((b.def !== 'musholla' && b.def !== 'istiqlal') || b.prog < 1) continue; const [q, p] = this.place(...sim.w.centre(b), b.def === 'istiqlal' ? 420 : 260); if (q > g) { g = q; pan = p } } if (g < 0.02) return
    const to = this.k.pan(pan, this.bus.city); let s = t + 0.1; for (let i = 0; i < 13; i++) { const v = Math.min(0.5, g * 0.9) * (i > 9 ? 1 : 0.75); this.k.tone(to, s, 104, 0.75, v, 'sine', 58, 0.004); this.k.burst(to, s, 0.05, v * 0.35, 'lowpass', 900); s += Math.max(0.2, 0.95 * 0.84 ** i) }
  }

  /** Lightning: the crack arrives after the flash, later when it falls farther away. */
  thunder() {
    if (!this.ready) return; const t = this.ctx!.currentTime + 0.35 + Math.random() * 2, close = Math.random(), to = this.k.pan(Math.random() - 0.5, this.bus.city), v = 0.35 + close * 0.35; if (close > 0.45) this.k.burst(to, t, 0.5, v * 0.5, 'bandpass', 2400, 300, 0.5, 0.004)
    this.k.burst(to, t + 0.03, 3.6, v, 'lowpass', 420, 60, 0.4, 0.05, 'brown'); for (let i = 0; i < 4; i++) this.k.burst(to, t + 0.5 + Math.random() * 2.4, 1.3, v * (0.3 + Math.random() * 0.4), 'lowpass', 190, 60, 0.5, 0.2, 'brown')
  }
  note(n: Note) { if (!n.text.startsWith('Mission complete')) { if (n.kind === 'info') return; this.cue(n.kind) } }
  /** Interface and construction feedback. */
  cue(c: Cue) {
    if (!this.ready) return; const k = this.k, t = this.ctx!.currentTime + 0.005, o = this.bus.fx, bell = (f: number, d: number, v: number, l = 0.5) => { k.tone(o, t + d, f, l, v); k.tone(o, t + d, f * 2.01, l * 0.5, v * 0.25) }
    switch (c) {
      case 'click': k.tone(o, t, 1500, 0.035, 0.06, 'sine', 1050, 0.001); break
      case 'zone': bell(660, 0, 0.12, 0.18); bell(880, 0.06, 0.1, 0.22); break
      case 'road': k.burst(o, t, 0.34, 0.3, 'lowpass', 900, 220, 0.7, 0.03); k.tone(o, t + 0.05, 92, 0.22, 0.32, 'sine', 60); break
      case 'build': k.tone(o, t, 130, 0.26, 0.5, 'sine', 52); k.burst(o, t, 0.13, 0.3, 'bandpass', 1100, 400); bell(523, 0.09, 0.09, 0.4); bell(784, 0.16, 0.08, 0.5); break
      case 'demolish': k.burst(o, t, 0.75, 0.55, 'lowpass', 1500, 110, 0.6, 0.006); for (let i = 0; i < 7; i++) k.burst(o, t + 0.05 + Math.random() * 0.45, 0.06, 0.16, 'bandpass', 500 + Math.random() * 1600, undefined, 2); break
      case 'error': k.tone(o, t, 196, 0.13, 0.16, 'triangle'); k.tone(o, t + 0.12, 155, 0.2, 0.16, 'triangle'); break
      case 'saved': bell(784, 0, 0.1); bell(1175, 0.1, 0.09, 0.7); break
      case 'good': bell(587, 0, 0.12); bell(880, 0.12, 0.12, 0.7); break
      case 'warn': bell(494, 0, 0.13, 0.35); bell(494, 0.2, 0.11, 0.5); break
      case 'bad': bell(440, 0, 0.15, 0.4); bell(330, 0.17, 0.15, 0.7); break
      case 'event': bell(523, 0, 0.12); bell(698, 0.14, 0.12); bell(784, 0.28, 0.12, 0.9); break
      case 'mission': [392, 523, 659, 784, 1047].forEach((f, i) => bell(f, i * 0.12, 0.15, i === 4 ? 2 : 0.6)); k.tone(o, t + 0.48, 65, 3, 0.3, 'sine', 64, 0.02); break
    }
  }
  dispose() { this.abort.abort(); if (this.ctx && this.ctx.state !== 'closed') void this.ctx.close() }
}
