import { clamp, lerp } from '../core/rng'
export type Sky = 'sunny' | 'cloudy' | 'light' | 'heavy' | 'storm'
export const SKY_NAMES: Record<Sky, string> = { sunny: 'Sunny', cloudy: 'Cloudy', light: 'Light rain', heavy: 'Heavy rain', storm: 'Thunderstorm' }
const TARGET: Record<Sky, [number, number, number, number]> = { sunny: [0.22, 0, 0, 0.3], cloudy: [0.72, 0.18, 0, 0.45], light: [0.85, 0.4, 0.3, 0.55], heavy: [1, 0.75, 0.85, 0.8], storm: [1, 1, 1, 1] }

/** Monsoon-aware weather: wet season runs November–March, like the real thing. */
export class Weather {
  kind: Sky = 'sunny'; cover = 0.25; storm = 0; rain = 0; wind = 0.35; wet = 0; flash = 0; left = 70; locked = false
  onThunder: (() => void) | null = null
  set(k: Sky, secs = 60) { this.kind = k; this.left = secs }
  step(dt: number, month: number) {
    this.left -= dt
    if (this.left <= 0 && !this.locked) {
      const wetS = month >= 10 || month <= 2 ? 1 : month === 3 || month === 9 ? 0.55 : 0.16, r = Math.random()
      if (this.kind === 'storm' || this.kind === 'heavy') this.set(r < 0.6 ? 'light' : 'cloudy', 25 + Math.random() * 25)
      else if (r < 0.42 * wetS) this.set(Math.random() < 0.45 ? 'storm' : 'heavy', 38 + Math.random() * 34)
      else if (r < 0.75 * wetS) this.set('light', 30 + Math.random() * 30)
      else this.set(Math.random() < 0.42 + 0.2 * wetS ? 'cloudy' : 'sunny', 50 + Math.random() * 60)
    }
    const t = TARGET[this.kind], k = 1 - Math.exp(-dt / 7)
    this.cover = lerp(this.cover, t[0], k); this.storm = lerp(this.storm, t[1], k); this.rain = lerp(this.rain, t[2], k); this.wind = lerp(this.wind, t[3], k)
    if (t[2] === 0 && this.rain < 0.01) this.rain = 0
    this.wet = clamp(this.wet + dt * (this.rain > 0.03 ? this.rain * 0.12 : -0.016), 0, 1)
    this.flash = Math.max(0, this.flash - dt * 4.5); if (this.kind === 'storm' && this.storm > 0.7 && Math.random() < dt * 0.16) { this.flash = 0.7 + Math.random() * 0.6; this.onThunder?.() }
  }
}
