import { N, NN, idx, inside } from '../core/constants'
import { CARS, CAR, GAUGE, seek, side, type Track } from '../world/track'
import type { World } from '../world/world'
import type { Traffic } from './traffic'

export interface TrainLine extends Track { trains: number; riders: number; legs: number[]; per: number }
const SPEED = [0, 17, 14, 15], DWELL = 5, GAP = 9
/** Rail services: puts trains on every track that has two stations or crosses the map, and estimates ridership. */
export class Transit {
  /** lines passengers can use here, and trains that only pass through */
  lines: TrainLine[] = []; passing: TrainLine[] = []; t = 0; private rv = -1; private w: World; riders = 0; brtRiders = 0; coverage = new Float32Array(NN); capacity = 0
  constructor(w: World) { this.w = w }
  sync() { if (this.rv !== this.w.railV) this.rebuild() }
  rebuild() {
    this.rv = this.w.railV; this.lines = []; this.passing = []
    for (const t of this.w.tracks().tracks) {
      const served = t.stops.length > 1; if (!served && !t.through) continue
      // times between stops; a through line also runs in from one edge and out at the other
      const run = CARS[t.kind] * CAR * this.w.scale, at = t.through ? [-run, ...t.stops, t.len + run] : t.stops, legs: number[] = []; for (let i = 1; i < at.length; i++) legs.push((at[i] - at[i - 1]) / SPEED[t.kind] + 3)
      const l = { ...t, stops: t.stops, legs, per: 2 * legs.reduce((s, v) => s + v + DWELL, 0) + (t.through ? GAP * 2 : 0), trains: t.through && !served ? 1 : Math.max(1, Math.round(t.len / 420)), riders: 0 }; (served ? this.lines : this.passing).push(l)
    }
  }
  /** Position along the line for train k at time t: a there-and-back timetable with dwells. */
  along(l: TrainLine, k: number, t: number): { s: number; dir: number } {
    const run = CARS[l.kind] * CAR * this.w.scale, st = l.through ? [-run, ...l.stops, l.len + run] : l.stops, one = l.per / 2, ph = (t + (k * l.per) / l.trains) % l.per, fwd = ph < one, legs = fwd ? l.legs : [...l.legs].reverse(); let u = fwd ? ph : ph - one, i = 0
    while (i < legs.length - 1 && u > legs[i] + DWELL) { u -= legs[i] + DWELL; i++ } u = Math.max(0, u - DWELL); const q = Math.min(1, u / legs[i]), e = q * q * (3 - 2 * q) * 0.5 + q * 0.5, A = fwd ? st[i] : st[st.length - 1 - i], B = fwd ? st[i + 1] : st[st.length - 2 - i]
    return { s: A + (B - A) * e, dir: fwd ? 1 : -1 }
  }
  /** Point on the line; with `dir`, on the track that a train heading that way uses. */
  sample(l: TrainLine, s: number, o: { x: number; y: number; z: number; h: number }, dir = 0) {
    const k = seek(l, s), t = (s - l.dist[k]) / (l.dist[k + 1] - l.dist[k] || 1), p = l.pts, a = k * 3, n = l.dist.length, tan = (i: number): [number, number] => { const b = Math.max(0, i - 1) * 3, c = Math.min(n - 1, i + 1) * 3, x = p[c] - p[b], z = p[c + 2] - p[b + 2], L = Math.hypot(x, z) || 1; return [x / L, z / L] }, u = tan(k), v = tan(k + 1), f = Math.max(0, Math.min(1, t)), dx = u[0] + (v[0] - u[0]) * f, dz = u[1] + (v[1] - u[1]) * f, S = this.w.scale
    const q = dir ? side(l, s, dir, S) * GAUGE * S : 0; o.x = p[a] + (p[a + 3] - p[a]) * t + dz * q; o.y = p[a + 1] + (p[a + 4] - p[a + 1]) * f + 0.28 * S; o.z = p[a + 2] + (p[a + 5] - p[a + 2]) * t - dx * q; o.h = Math.atan2(dx, dz) + (dir ? (side(l, s + 2, dir, S) - side(l, s - 2, dir, S)) * GAUGE * S * 0.25 : 0)
  }
  /** Gravity-style ridership from residents and jobs around the stops, counted there and back. */
  estimate(tr: Traffic, jobsTotal: number, fx = { riders: 1, bus: 1 }) {
    const w = this.w; this.coverage.fill(0); this.riders = 0; this.brtRiders = 0; const calc = (stops: number[], share: number, cap: number, R: number) => { let P = 0, J = 0; const seen = new Set<number>(); for (const c of stops) { const x = c % N, z = (c / N) | 0; for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) { if (!inside(x + b, z + a) || a * a + b * b > R * R) continue; const i = idx(x + b, z + a); this.coverage[i] = Math.max(this.coverage[i], share * (1.15 - Math.hypot(a, b) / R)); const id = w.bld[i]; if (id && !seen.has(id)) { seen.add(id); const u = w.buildings.get(id)!; P += u.pop; J += u.jobs } } } const acc = Math.min(1, (J / Math.max(1, jobsTotal)) * 2.4); return Math.min(cap, 2 * (P * share * (0.25 + 0.75 * acc) + J * share * 0.35)) }
    for (const l of tr.brtLines) { const r = calc([...l.stops], 0.34, l.stops.size * 2600, 5); this.brtRiders += r * fx.bus * fx.riders } for (const l of this.lines) { l.riders = calc(l.stopCells, [0, 0.5, 0.42, 0.45][l.kind], [0, 9000, 6000, 11000][l.kind] * l.trains, 7) * fx.riders; this.riders += l.riders } this.riders += this.brtRiders
  }
}
