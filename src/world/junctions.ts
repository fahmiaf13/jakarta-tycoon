import { DX, DZ, Road, idx } from '../core/constants'
import { hash2 } from '../core/rng'
import type { World } from './world'

/** Intersections that carry traffic lights: three or more collector-class arms. */
export function signalled(w: World, x: number, z: number): boolean {
  if (!w.isRoad(x, z)) return false; if (w.real && (w.real.ramp[idx(x, z)] || w.real.ph[idx(x, z)] > 0.5)) return false; const m = w.mask(x, z); let n = 0, k = 0
  for (let d = 0; d < 4; d++) if (m & (1 << d)) { k++; const t = w.road[idx(x + DX[d], z + DZ[d])]; if (t >= Road.Collector && t <= Road.Highway) n++ }
  return k >= 3 && n >= 3
}
export const sigOffset = (x: number, z: number) => Math.floor(hash2(x, z, 5) * 4) * 6
