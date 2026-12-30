import { N, NN, DX, DZ, Terrain, idx, inside } from '../core/constants'
import type { World } from '../world/world'
import { DEFS } from '../world/catalog'
import { clamp } from '../core/rng'

/** Freeboard between normal river level and the bank, metres. */
const FREE = 2.5
/** Shallow-water cellular model. Fixed step, four times per second. */
export class Flood {
  d = new Float32Array(NN); private f = new Float32Array(NN); rs = new Float32Array(NN); risk = new Float32Array(NN)
  /** river stage above normal, sea level, tide clock and storm surge, metres */
  stage = 0; upstream = 0; sea = 0.15; surge = 0; t = 0
  /** how much more rain the ground takes in than usual */ soak = 1; /** strength of the flood wave from upstream */ force = 1; /** the same, cell by cell: how well the crews keep up */ care = new Float32Array(NN).fill(1); drained = 0; flooded = 0; maxDepth = 0; pumpPower = 1; pondFill = new Map<number, number>()
  private w: World; private drainK = new Float32Array(NN); private sinks: { cells: number[]; id: number; pump: boolean }[] = []; private v = -1
  constructor(w: World) { this.w = w; for (let i = 0; i < NN; i++) { const z = (i / N) | 0; this.rs[i] = 1.1 + clamp((z - 12) / (N - 12), 0, 1) * 6.4 - FREE } }
  private refresh(waste: Float32Array) {
    const w = this.w; this.v = w.bldV * 7 + w.floodV * 3 + w.roadV
    const parks = new Set<number>(); for (const b of w.buildings.values()) if (b.def === 'park') parks.add(b.id)
    for (let i = 0; i < NN; i++) { const x = i % N, z = (i / N) | 0; let k = w.road[i] ? 0.0015 : w.bld[i] ? 0.0008 : 0.0013; let c = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (inside(x + a, z + b) && w.drain[idx(x + a, z + b)]) c = Math.max(c, a || b ? 0.55 : 1); k += c * 0.0046; if (parks.has(w.bld[i]) || (w.real?.green[i] && !w.mod[i])) k += 0.0022; else if (w.tree[i]) k += 0.0005; this.drainK[i] = k * (0.55 + 0.45 * waste[i]) }
    this.sinks = []; for (const b of w.buildings.values()) if ((b.def === 'pump' || b.def === 'pond') && b.prog >= 1) { const R = b.def === 'pump' ? 7 : 6, cells: number[] = []; for (let a = -R; a <= R; a++) for (let c = -R; c <= R; c++) if (a * a + c * c <= R * R && inside(b.x + c, b.z + a) && w.terrain[idx(b.x + c, b.z + a)] === Terrain.Land) cells.push(idx(b.x + c, b.z + a)); this.sinks.push({ cells, id: b.id, pump: b.def === 'pump' }) }
  }
  step(rain: number, waste: Float32Array) {
    const w = this.w; if (this.v !== w.bldV * 7 + w.floodV * 3 + w.roadV) this.refresh(waste)
    this.t += 0.25; this.surge = Math.max(0, this.surge - 0.0025); this.sea = 0.1 + 0.32 * Math.sin(this.t * 0.02) + this.surge + rain * 0.1
    // Bogor's rain reaches Jakarta with a lag: the "kiriman" flood wave
    this.upstream += (rain - this.upstream) * 0.006; const norm = this.normalised; this.stage += ((this.upstream * 3.5 * this.force * (1 - norm * 0.35)) - this.stage) * 0.02
    const d = this.d, f = this.f, e = w.elev, add = rain * 0.00125; let n = 0, mx = 0; f.fill(0)
    for (let i = 0; i < NN; i++) {
      if (w.terrain[i] !== Terrain.Land) continue; const h = e[i] + d[i], x = i % N, z = (i / N) | 0; let out = 0; f[i] += add - this.drainK[i] * this.soak * this.care[i]
      for (let k = 0; k < 4; k++) {
        const a = x + DX[k], b = z + DZ[k]; if (!inside(a, b)) { if (d[i] > 0) f[i] -= d[i] * 0.05; continue } const j = idx(a, b), t = w.terrain[j]
        if (t === Terrain.Land) { if (d[i] > 0.004) { const dh = h - e[j] - d[j]; if (dh > 0) { const q = Math.min(dh * 0.16, d[i] * 0.22); f[j] += q; out += q } } }
        else { const s = t === Terrain.River ? this.rs[j] + this.stage : this.sea, wall = t === Terrain.River ? (w.wallC[j] ? 1.7 : 0) : w.wallC[i] ? 2.4 : 0; if (s > e[i] + wall && s > h) f[i] += Math.min(0.05, (s - h) * 0.09); else if (h > s && d[i] > 0) out += Math.min(d[i] * 0.2, (h - s) * 0.1) }
      }
      f[i] -= Math.min(out, d[i])
    }
    this.drained = 0
    for (const s of this.sinks) { let cap = s.pump ? 0.9 * this.pumpPower : 0.6; const fill = this.pondFill.get(s.id) ?? 0; if (!s.pump && fill > 40) cap = 0; for (const c of s.cells) { if (cap <= 0) break; const q = Math.min(d[c] * 0.12, cap, 0.05); d[c] -= q; cap -= q; this.drained += q; if (!s.pump) this.pondFill.set(s.id, (this.pondFill.get(s.id) ?? 0) + q) } if (!s.pump) this.pondFill.set(s.id, Math.max(0, (this.pondFill.get(s.id) ?? 0) - 0.03)) }
    for (let i = 0; i < NN; i++) { let v = d[i] + f[i]; if (v < 0) v = 0; else if (v > 3) v = 3; d[i] = v; if (v > 0.12) { n++; if (v > mx) mx = v; this.risk[i] = Math.min(1, this.risk[i] + 0.0026 * Math.min(1, v * 2)) } else this.risk[i] *= 0.9989 }
    this.flooded = n; this.maxDepth = mx
  }
  get normalised() { let a = 0, b = 0; for (let i = 0; i < NN; i += 3) if (this.w.terrain[i] === Terrain.River) { b++; if (this.w.wallC[i]) a++ } return b ? a / b : 0 }
  /** Surface texture for rendering: height, depth, kind (0 flood, 1 river, 2 sea). */
  write(o: Float32Array) { const w = this.w; for (let i = 0; i < NN; i++) { const t = w.terrain[i], k = i * 4; if (t === Terrain.Sea) { o[k] = this.sea; o[k + 1] = 6; o[k + 2] = 2 } else if (t === Terrain.River) { const s = Math.max(this.rs[i] + this.stage, this.sea); o[k] = s; o[k + 1] = 3; o[k + 2] = 1 } else { const v = this.d[i]; o[k] = w.elev[i] - 0.3 + (v > 0.05 ? v + 0.22 : v * 3); o[k + 1] = v > 0.05 ? v : 0; o[k + 2] = 0 } } }
}
void DEFS
