import * as THREE from 'three'
import { N, NN, Terrain } from '../core/constants'
import { clamp } from '../core/rng'
import type { Simulation } from '../sim/simulation'
import { U } from './uber'

export type OverlayId = 'none' | 'zones' | 'land' | 'traffic' | 'flood' | 'drain' | 'pollution' | 'happy' | 'transit' | 'health' | 'education' | 'police' | 'fire' | 'park' | 'waste'
type RGB = [number, number, number]
/** Zone colours, shared with the toolbar swatches. */
export const ZONE_RGB: RGB[] = [[0, 0, 0], [64, 178, 92], [58, 136, 224], [222, 168, 44], [44, 190, 196], [176, 104, 214]]
/** Low → high ramps. Good/bad scales run red → amber → green; magnitudes run one hue dark → light. */
export const RAMPS: Record<string, RGB[]> = { good: [[198, 52, 40], [226, 164, 46], [56, 176, 96]], bad: [[52, 158, 98], [230, 172, 48], [204, 44, 38]], blue: [[24, 52, 92], [44, 118, 200], [150, 214, 255]], gold: [[70, 46, 20], [206, 126, 34], [255, 224, 138]] }
const ramp = (r: RGB[], v: number): RGB => { const t = clamp(v, 0, 1) * (r.length - 1), i = Math.min(r.length - 2, Math.floor(t)), f = t - i; return [0, 1, 2].map((k) => r[i][k] + (r[i + 1][k] - r[i][k]) * f) as RGB }

/** Paints simulation fields onto the city as a translucent data layer. */
export class Overlay {
  id: OverlayId = 'none'; private px = new Uint8Array(NN * 4); private tex: THREE.DataTexture; private next = 0
  constructor() { this.tex = new THREE.DataTexture(this.px, N, N); this.tex.magFilter = THREE.LinearFilter; this.tex.minFilter = THREE.LinearFilter; this.tex.needsUpdate = true; U.uOver.value = this.tex }
  set(id: OverlayId) { this.id = id; this.next = 0 }
  update(sim: Simulation, now: number, dt: number) {
    const on = this.id === 'none' ? 0 : 1; U.uOverOn.value += (on - U.uOverOn.value) * (1 - Math.exp(-dt * 9)); if (U.uOverOn.value < 0.004) U.uOverOn.value = 0
    if (!on || now < this.next) return; this.next = now + 0.35
    const w = sim.w, p = this.px, id = this.id; this.tex.magFilter = id === 'zones' ? THREE.NearestFilter : THREE.LinearFilter
    for (let i = 0; i < NN; i++) {
      let c: RGB | null = null, a = 0.85; const land = w.terrain[i] === Terrain.Land
      if (id === 'zones') { if (w.zone[i]) c = ZONE_RGB[w.zone[i]] } else if (!land && id !== 'traffic') c = null
      else if (id === 'land') c = ramp(RAMPS.gold, sim.land[i] * 1.35)
      else if (id === 'traffic') { if (w.road[i]) c = ramp(RAMPS.bad, sim.traffic.density[i] * 2.4) }
      else if (id === 'flood') { const v = Math.max(sim.flood.risk[i] * 0.8, sim.flood.d[i]); if (v > 0.02) c = ramp(RAMPS.blue, v * 1.2) }
      else if (id === 'drain') { if (w.drain[i]) c = [70, 200, 255]; else if (sim.flood.d[i] > 0.08) { c = ramp(RAMPS.bad, 0.5 + sim.flood.d[i]); a = 0.6 } }
      else if (id === 'pollution') { if (sim.poll[i] > 0.02) c = ramp(RAMPS.bad, sim.poll[i] * 1.8) }
      else if (id === 'happy') { const b = w.buildings.get(w.bld[i]); if (b && b.pop > 0) c = ramp(RAMPS.good, (b.happy - 0.2) * 1.6) }
      else if (id === 'transit') { const v = sim.transit.coverage[i]; if (v > 0.02) c = ramp(RAMPS.blue, v * 2) }
      else { const v = sim.cover[id as 'health'][i]; if (v > 0.02) c = ramp(RAMPS.good, v); else if (w.bld[i]) { c = ramp(RAMPS.good, 0); a = 0.5 } }
      // the shader mixes in linear light, so store linear values
      const o = i * 4; if (c) { for (let k = 0; k < 3; k++) p[o + k] = ((c[k] / 255) ** 2.2) * 255; p[o + 3] = a * 255 } else p[o] = p[o + 1] = p[o + 2] = p[o + 3] = 0
    }
    this.tex.needsUpdate = true
  }
}
