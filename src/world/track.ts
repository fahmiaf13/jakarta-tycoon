import { CELL, DECK, DX, DZ, HALF, N, NN, idx, inside, wx } from '../core/constants'
import type { World } from './world'

/** Cars per train and the length of one, coupling included. */
export const CARS = [0, 6, 4, 6], CAR = 19.5
/** One continuous railway as built: evenly spaced points (x, rail level, z), distance along it and height above the ground. */
export interface Track {
  kind: number; pts: Float32Array; dist: Float32Array; lift: Float32Array; len: number; cells: number[]
  /** platform centres along the track, half the length of each, and the cells they were placed on */
  stops: number[]; reach: number[]; stopCells: number[]
  /** runs on past the edge of the map at both ends (or into its tunnel), so trains pass through rather than turn back */
  through: boolean; portal: boolean
  /** ends that run into another track of the same kind */
  joins: [boolean, boolean]
}
const STEP = 3, WIDE = 17, FINE = 4

/** Turns the painted rail cells into smooth tracks. What is drawn and where trains run both come from here. */
export function tracks(w: World): Track[] {
  const out: Track[] = [], left = Uint8Array.from(w.rail), near = (c: number, ok: (i: number) => boolean) => { const o: number[] = []; for (let d = 0; d < 4; d++) { const x = (c % N) + DX[d], z = ((c / N) | 0) + DZ[d]; if (inside(x, z) && w.rail[idx(x, z)] === w.rail[c] && ok(idx(x, z))) o.push(idx(x, z)) } return o }
  const walk = (s: number, ok: (i: number) => boolean) => { const from = new Map<number, number>([[s, -1]]), q = [s]; for (let h = 0; h < q.length; h++) for (const k of near(q[h], ok)) if (!from.has(k)) { from.set(k, q[h]); q.push(k) } return { q, back: (c: number) => { const o: number[] = []; for (let k = c; k !== -1; k = from.get(k)!) o.push(k); return o } } }
  const last = (q: number[], ok: (i: number) => boolean) => { for (let k = q.length - 1; k >= 0; k--) if (ok(q[k])) return q[k]; return q[0] }
  for (let i = 0; i < NN; i++) {
    if (!left[i]) continue
    // the main line joins the two stations furthest apart and carries on to the ends of the track; the rest are branches off it
    const all = walk(i, () => true).q, stop = (c: number) => w.station[c] === 2, first = out.length, sts = all.filter(stop), pick = sts.length > 1 ? stop : () => true, a = last(walk(sts[0] ?? i, () => true).q, pick), t = walk(a, () => true), main = t.back(last(t.q, pick))
    for (const c of main) left[c] = 0
    for (const end of [0, 1]) { const tip = end ? main[main.length - 1] : main[0], e = walk(tip, (c) => !!left[c]), tail = e.back(e.q[e.q.length - 1]); for (const c of tail) left[c] = 0; tail.pop(); if (end) main.push(...tail.reverse()); else main.unshift(...tail) }
    out.push(lay(w, main, null, null))
    for (const c of all) while (left[c]) {
      const ok = (k: number) => !!left[k], b = walk(c, ok).q, e = walk(b[b.length - 1], ok), path = e.back(e.q[e.q.length - 1]); for (const k of path) left[k] = 0
      const tie = (k: number) => { const n = near(k, (q) => !left[q] && !path.includes(q))[0]; if (n === undefined) return null; const X = wx(n % N), Z = wx((n / N) | 0); let r: [number, number, number] | null = null, bd = 1e9; for (const t of out.slice(first)) for (let q = 0; q < t.dist.length; q++) { const d = Math.hypot(t.pts[q * 3] - X, t.pts[q * 3 + 2] - Z); if (d < bd) { bd = d; r = [t.pts[q * 3], t.pts[q * 3 + 2], t.lift[q] / (DECK * w.scale)] } } return r }
      const s = tie(path[0]); let f = path.length > 1 ? tie(path[path.length - 1]) : null
      if (!s && !f) { const k = path.findIndex((q) => tie(q)); if (k > 0) { for (const q of path.splice(k + 1)) left[q] = w.rail[q]; f = tie(path[k]) } } if (path.length > 1 && path.length < 3 && s && f) f = null
      out.push(lay(w, path, s, f))
    }
  }
  return out
}

/** Lays one track through a run of cells: the mapped line where the cells still follow it, a curve through the cell centres elsewhere. */
function lay(w: World, cells: number[], start: [number, number, number] | null, end: [number, number, number] | null): Track {
  const g = w.real, S = w.scale, P: number[][] = [], at = new Map<number, number[]>(), mapped = (c: number) => !!g && g.ri[c] > 0 && g.rails[g.ri[c] - 1].kind === w.rail[c]
  const spot = (c: number): number[] => { if (g && mapped(c)) { const p = g.rails[g.ri[c] - 1].p, k = g.rs[c] * 3; return [p[k], p[k + 1], p[k + 2], FINE] } return [wx(c % N), wx((c / N) | 0), 1, WIDE] }
  if (start) P.push([...start, WIDE])
  cells.forEach((c, k) => { const b = cells[k - 1]; if (g && b !== undefined && mapped(b) && mapped(c) && g.ri[b] === g.ri[c] && Math.abs(g.rs[b] - g.rs[c]) < 60) { const p = g.rails[g.ri[c] - 1].p, d = Math.sign(g.rs[c] - g.rs[b]); for (let q = g.rs[b] + d; d && q !== g.rs[c]; q += d) P.push([p[q * 3], p[q * 3 + 1], p[q * 3 + 2], FINE]) } const v = spot(c); at.set(c, v); P.push(v) })
  if (end) P.push([...end, WIDE])
  if (P.length < 2) { const [x, z, f] = P[0]; P.splice(0, 1, [x, z - CELL / 2, f, FINE], [x, z + CELL / 2, f, FINE]) }
  else for (const e of [0, 1]) { if (e ? end : start) continue; const c = cells[e ? cells.length - 1 : 0], a = P[e ? P.length - 1 : 0], b = P[e ? P.length - 2 : 1], l = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; if (mapped(c)) continue; const v = [a[0] + ((a[0] - b[0]) / l) * (CELL / 2), a[1] + ((a[1] - b[1]) / l) * (CELL / 2), a[2], WIDE]; if (e) P.push(v); else P.unshift(v) }
  // even spacing, then a weighted average along the track; ends are mirrored so they stay where they are
  let L = 0; for (let k = 1; k < P.length; k++) L += Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]); const n = Math.max(2, Math.round(L / STEP) + 1), E: number[][] = []; { let k = 1, d = 0; for (let i = 0; i < n; i++) { const s = (L * i) / (n - 1); for (;;) { const l = Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]); if (k === P.length - 1 || d + l >= s) { const t = l ? Math.min(1, (s - d) / l) : 1; E.push(P[k].map((v, q) => P[k - 1][q] + (v - P[k - 1][q]) * t)); break } d += l; k++ } } }
  const step = L / (n - 1), mirror = (f: (i: number) => number, i: number) => { const j = i < 0 ? -i : i >= n ? 2 * (n - 1) - i : i, k = Math.max(0, Math.min(n - 1, j)); return i < 0 ? 2 * f(0) - f(k) : i >= n ? 2 * f(n - 1) - f(k) : f(i) }, smooth = (f: (i: number) => number, i: number, sig: number) => { const R = Math.ceil((sig * 2.6) / step); let a = 0, b = 0; for (let q = -R; q <= R; q++) { const u = Math.exp(-0.5 * ((q * step) / sig) ** 2); a += mirror(f, i + q) * u; b += u } return a / b }
  const wide = E.map((_, i) => { let s = 0, c = 0; for (let q = Math.max(0, i - 5); q <= Math.min(n - 1, i + 5); q++) { s += E[q][3]; c++ } return s / c }), pts = new Float32Array(n * 3), dist = new Float32Array(n), lift = new Float32Array(n)
  for (let i = 0; i < n; i++) { pts[i * 3] = smooth((q) => E[q][0], i, wide[i]); pts[i * 3 + 2] = smooth((q) => E[q][1], i, wide[i]); if (i) dist[i] = dist[i - 1] + Math.hypot(pts[i * 3] - pts[i * 3 - 3], pts[i * 3 + 2] - pts[i * 3 - 1]) }
  const land = Array.from({ length: n }, (_, i) => w.h(pts[i * 3], pts[i * 3 + 2])); for (let i = 0; i < n; i++) { const f = Math.max(0, Math.min(1, smooth((q) => E[q][2], i, 22))), low = f < 0.02; pts[i * 3 + 1] = low ? land[i] + 0.35 * S : Math.max(land[i] + 0.35 * S, smooth((q) => land[q], i, 36) + f * DECK * S); lift[i] = pts[i * 3 + 1] - land[i] }
  // a platform slides up to a cell and a half to the straightest stretch, and ends early where the track still bends
  const len = dist[n - 1], half = Math.min(len / 2, (CARS[w.rail[cells[0]]] * CAR * S) / 2 + 2), head = (i: number) => { const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3; return Math.atan2(pts[b] - pts[a], pts[b + 2] - pts[a + 2]) }, bend = (i: number, j: number) => { const d = Math.abs(head(i) - head(j)); return Math.min(d, Math.PI * 2 - d) }
  const platform = (s0: number): [number, number] => { let s = s0, best = 1e9; for (let o = -30; o <= 30; o += 3) { const q = Math.max(half, Math.min(len - half, s0 + o)), i = Math.round(q / step); let c = Math.abs(q - s0) * 0.004; for (let k = Math.max(1, Math.round((q - half) / step)); k <= Math.min(n - 1, (q + half) / step); k++) c += bend(k - 1, k) * (Math.abs(k - i) * step < half * 0.5 ? 2 : 1); if (c < best - 1e-6) { best = c; s = q } }
    const i = Math.max(0, Math.min(n - 1, Math.round(s / step))); let r = 0; while (r < half) { const a = i - Math.round((r + step) / step), b = i + Math.round((r + step) / step); if ((a < 0 || b >= n || bend(a, i) > 0.22 || bend(b, i) > 0.22) && r > 15 * S) break; r += step } return [s, Math.min(r, half)] }
  const reach: number[] = [], stops: number[] = [], stopCells: number[] = []
  for (const c of cells) { if (w.station[c] !== 2) continue; const [x, z] = at.get(c)!; let b = 0, bd = 1e9; for (let i = 0; i < n; i++) { const d = Math.hypot(pts[i * 3] - x, pts[i * 3 + 2] - z); if (d < bd) { bd = d; b = i } } const [s, r] = platform(dist[b]); stops.push(s); reach.push(r); stopCells.push(c) }
  const a = cells[0], b = cells[cells.length - 1], r = g && g.ri[a] ? g.rails[g.ri[a] - 1] : null, e = r ? r.p.length / 3 - 1 : 0, through = !!r && mapped(a) && mapped(b) && g!.ri[a] === g!.ri[b] && Math.min(g!.rs[a], g!.rs[b]) === 0 && Math.max(g!.rs[a], g!.rs[b]) === e
  if (through && g!.rs[a] !== 0) return lay(w, [...cells].reverse(), end, start)
  return { kind: w.rail[a], pts, dist, lift, len, cells, stops, reach, stopCells, through, portal: !!r?.portal && mapped(a) && g!.rs[a] === 0, joins: [!!start, !!end] }
}
/** Index of the last point at or before distance `s`. */
export function seek(t: Track, s: number): number { const d = t.dist; let lo = 0, hi = d.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (d[m] <= s) lo = m; else hi = m } return lo }
/** Centre distance of the two tracks either side of the line, before scaling. */
export const GAUGE = 2.2
/** Which side of the line a train keeps to (−1…1). Trains keep left, and swap over just outside a terminus. */
export function side(t: Track, s: number, dir: number, S: number): number {
  if (t.through || t.stops.length < 2) return dir; const half = (CARS[t.kind] * CAR * S) / 2 + 4, run = 46 * S, ease = (v: number) => { const k = Math.max(0, Math.min(1, v)); return k * k * (3 - 2 * k) }
  return dir > 0 ? -1 + 2 * ease((s - t.stops[0] - half) / run) : 1 - 2 * ease((t.stops[t.stops.length - 1] - half - s) / run)
}
/** Spatial index over the tracks, for keeping lamps, trees and piers out of their way. */
export class RailMap {
  private at = new Map<number, number[]>()
  constructor(T: Track[]) { for (const t of T) for (let i = 0; i < t.dist.length; i++) { const x = t.pts[i * 3], z = t.pts[i * 3 + 2], k = Math.floor((z + HALF) / CELL) * 1024 + Math.floor((x + HALF) / CELL), a = this.at.get(k); if (a) a.push(x, z); else this.at.set(k, [x, z]) } }
  near(x: number, z: number, r: number): boolean { const a = Math.floor((x + HALF) / CELL), b = Math.floor((z + HALF) / CELL); for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) { const p = this.at.get((b + k) * 1024 + a + j); if (p) for (let i = 0; i < p.length; i += 2) if ((p[i] - x) ** 2 + (p[i + 1] - z) ** 2 < r * r) return true } return false }
}
