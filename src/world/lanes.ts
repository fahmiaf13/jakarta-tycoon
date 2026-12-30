import { DX, DZ, HALF, N, idx, inside, opp } from '../core/constants'
import { streets, type Line } from './streets'
import FITTED from './maps/selatan-lanes.json'
import type { World } from './world'

const MOVED: number[] = FITTED.moved, LOOSE = new Set<number>(FITTED.loose)

/** Where traffic crosses from one cell to the next: a place on a drawn street, or a bare point on one the player built. */
interface Gate { x: number; z: number; y: number; h: number; b: number; k: number; line: number; s: number; dir: number }
/** A stretch of one street, driven from `a` to `b`. */
interface Piece { line: number; dir: number; a: number; b: number }
/** Course through a cell. `p` holds, per point: inner edge x, z, outer edge x, z, rise, heading, distance. */
export interface Course { n: number; len: number; /** marked lanes for this direction where the cell is left; 0 on a street the player built */ lanes: number; p: Float32Array }
const W = 7, BUCKET = 40, wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI))
/** Street class of a cell for each class of mapped street. */
const RANK = [0, 1, 1, 2, 2, 3, 3, 9, 9]

/** Fits every move through a cell onto the streets as drawn, so vehicles stay on the asphalt, in lane, and join up from cell to cell. */
export class Lanes {
  private w: World; private L: Line[]; private base: number[] = []; private owner: Int32Array; private grid = new Map<number, number[]>(); private meet = new Map<number, number[]>(); private gates = new Map<number, Gate>(); private fitted = new Map<number, Gate>(); private courses = new Map<number, Course>()
  constructor(w: World) {
    this.w = w; this.L = streets(w.real!).filter((l) => l.own[0].cls >= 1 && l.own[0].cls <= 8 && l.own[0].cls !== 7); let n = 0; for (const l of this.L) { this.base.push(n); n += l.x.length } this.owner = new Int32Array(n); const at = new Map<string, number[]>()
    this.L.forEach((l, q) => {
      const B = this.base[q]; for (let k = 0; k < l.x.length; k++) this.owner[B + k] = q
      for (let k = 0; k + 1 < l.x.length; k++) { const c = this.bucket((l.x[k] + l.x[k + 1]) / 2, (l.z[k] + l.z[k + 1]) / 2), a = this.grid.get(c); if (a) a.push(B + k); else this.grid.set(c, [B + k]) }
      let v = 0; for (let k = 0; k * 2 < l.raw.length; k++) { while (v + 1 < l.at.length && Math.abs(l.at[v + 1] - k) <= Math.abs(l.at[v] - k)) v++; const key = `${Math.round(l.raw[k * 2] * 8)},${Math.round(l.raw[k * 2 + 1] * 8)}`, a = at.get(key); if (a) a.push(B + v); else at.set(key, [B + v]) }
    })
    for (const a of at.values()) if (a.length > 1) for (const v of a) { const m = this.meet.get(v) ?? []; for (const o of a) if (o !== v && !m.includes(o)) m.push(o); this.meet.set(v, m) }
    for (let i = 0; i + 3 < MOVED.length; i += 4) { const l = this.L[MOVED[i + 1]], c = MOVED[i] >> 2, d = MOVED[i] & 3, x = (c % N) + DX[d], z = ((c / N) | 0) + DZ[d]; if (l && inside(x, z)) this.fitted.set(c * 8 + d * 2, this.at(MOVED[i + 1], MOVED[i + 2] / 10, MOVED[i + 3])) }
  }
  private bucket(x: number, z: number) { return Math.floor((z + HALF) / BUCKET) * 4096 + Math.floor((x + HALF) / BUCKET) }
  /** Forget everything fitted so far; the player changed a street. */
  clear() { this.courses.clear(); for (const k of this.gates.keys()) { const c = k >> 3, d = (k >> 1) & 3, x = (c % N) + DX[d], z = ((c / N) | 0) + DZ[d]; if (this.gates.get(k)!.line < 0 || this.w.mod[c] || (inside(x, z) && this.w.mod[idx(x, z)])) this.gates.delete(k) } }

  /** Point `s` along a street, facing `dir`: x, z, rise, heading, near edge of the driving side, its width. */
  private on(q: number, s: number, dir: number): [number, number, number, number, number, number, number, number] {
    const l = this.L[q]; let a = 0, b = l.s.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (l.s[m] <= s) a = m; else b = m } const t = Math.max(0, Math.min(1, (s - l.s[a]) / (l.s[b] - l.s[a] || 1))), f = (v: Float32Array) => v[a] + (v[b] - v[a]) * t, w = f(l.w), r = l.own[a], nx = f(l.nx) * dir, nz = f(l.nz) * dir
    return [f(l.x), f(l.z), f(l.y), Math.atan2(-nz, nx), r.cls === 8 && r.one ? 0 : r.one ? -w / 2 : 0, r.cls === 8 && r.one ? 0 : r.one ? w : w / 2, nx, nz]
  }
  private gate(c: number, d: number, bus: boolean): Gate {
    const key = c * 8 + d * 2 + (bus ? 1 : 0), old = this.gates.get(key); if (old) return old; const x = (c % N) + DX[d], z = ((c / N) | 0) + DZ[d], kept = !this.w.mod[c] && inside(x, z) && !this.w.mod[idx(x, z)] && this.fitted.get(key), g = kept || this.options(c, d, bus)[0][1]; this.gates.set(key, g); return g
  }
  /** Places where traffic could cross from cell `c` in direction `d`, best first, each with how far it strays from the mapped line. */
  private options(c: number, d: number, bus: boolean): [number, Gate][] {
    const w = this.w, x = (c % N) + DX[d], z = ((c / N) | 0) + DZ[d], [X, Z] = w.node(c), [s, q, h] = w.section(c), j = inside(x, z) && w.road[idx(x, z)] ? idx(x, z) : -1, [a, b] = j >= 0 ? w.node(j) : [X + DX[d] * 18, Z + DZ[d] * 18], [s2, q2, h2] = j >= 0 ? w.section(j) : [s, q, h]
    const x0 = (X + a) / 2, z0 = (Z + b) / 2, sep = (s + s2) / 2, cw = (q + q2) / 2, y0 = (h + h2) / 2, far = Math.hypot(a - X, b - Z), H = far > 3 ? Math.atan2(a - X, b - Z) : Math.atan2(a - X + DX[d] * 4, b - Z + DZ[d] * 4), best = new Map<number, [number, Gate]>()
    if (!w.mod[c] && !(j >= 0 && w.mod[j])) {
      const tx = Math.sin(H), tz = Math.cos(H), ox = x0 + tz * sep, oz = z0 - tx * sep, need = Math.min(w.road[c], j >= 0 ? w.road[j] : 9)
      for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const e of this.grid.get(this.bucket(ox + u * BUCKET, oz + v * BUCKET)) ?? []) {
        const n = this.owner[e], l = this.L[n], k = e - this.base[n], r = l.own[k]; if (r.cls === 8 && !bus) continue; const dx = l.x[k + 1] - l.x[k], dz = l.z[k + 1] - l.z[k], m = Math.hypot(dx, dz) || 1, co = (dx * tx + dz * tz) / m, dir = co >= 0 ? 1 : -1; if (Math.abs(co) < 0.2) continue
        const px = r.one ? ox : x0, pz = r.one ? oz : z0, t = Math.max(0, Math.min(1, ((px - l.x[k]) * dx + (pz - l.z[k]) * dz) / (m * m))), D = Math.hypot(l.x[k] + dx * t - px, l.z[k] + dz * t - pz), rise = l.y[k] + (l.y[k + 1] - l.y[k]) * t
        const cost = D + (1 - Math.abs(co)) * 14 + (r.one && dir < 0 ? 13 : 0) + (r.cls === 8 ? -8 : Math.abs(RANK[r.cls] - Math.min(3, need)) * 3) + Math.abs(rise - y0) * 2, id = n * 2 + (dir > 0 ? 1 : 0); if (cost >= (best.get(id)?.[0] ?? 34)) continue
        const S = l.s[k] + (l.s[k + 1] - l.s[k]) * t; best.set(id, [cost, this.at(n, S, dir)])
      }
    }
    return best.size ? [...best.values()].sort((p, q) => p[0] - q[0]) : [[0, { x: x0, z: z0, y: y0, h: H, b: sep - cw / 2, k: cw, line: -1, s: 0, dir: 1 }]]
  }
  private at(line: number, s: number, dir: number): Gate { const o = this.on(line, s, dir); return { x: o[0], z: o[1], y: o[2], h: o[3], b: o[4], k: o[5], line, s, dir } }
  /** Moves crossings onto streets that really lead into one another, where the nearest one does not. Slow, so tools/bake-lanes.mjs runs it once and stores the moved ones: cell and direction, street, place along it, facing. */
  settle(): { moved: number[]; loose: number[] } {
    const w = this.w, open = (c: number, d: number) => { const x = (c % N) + DX[d], z = ((c / N) | 0) + DZ[d]; return w.isRoad(x, z) && w.connects(c, idx(x, z)) }, step = (c: number, d: number) => c + DX[d] + DZ[d] * N
    const strain = (A: Gate, B: Gate, straight: boolean) => { if (A.line < 0 || B.line < 0) return 0; const D = Math.hypot(A.x - B.x, A.z - B.z), R = this.route(A, B, false, false); if (!R) return straight ? 40 : 22; let L = 0; for (const p of R) L += Math.abs(p.b - p.a); return Math.min(20, Math.max(0, L - D * 1.4 - 4) * 0.5) + (L < 1.5 ? 6 : 0) }
    const load = (c: number, d: number, g: Gate) => { let t = 0; for (let a = 0; a < 4; a++) if (a !== opp(d) && open(c, opp(a))) t += strain(this.gate(step(c, opp(a)), a, false), g, a === d); const j = step(c, d); for (let b = 0; b < 4; b++) if (b !== opp(d) && open(j, b)) t += strain(g, this.gate(j, b, false), b === d); return t }
    const moved = new Set<number>(); let todo: number[] = []; for (let c = 0; c < w.road.length; c++) if (w.road[c]) for (let d = 0; d < 4; d++) if (open(c, d)) todo.push(c * 4 + d)
    for (let pass = 0; pass < 6; pass++) { const next = new Set<number>(); for (const e of todo) { const c = e >> 2, d = e & 3, now = this.gate(c, d, false); if (now.line < 0) continue; const l0 = load(c, d, now); if (l0 < 12) continue
        let bg = now, bv = l0 + (pass ? 0 : 0.01); const O = this.options(c, d, false), first = O[0][0]; for (const [k, g] of O.slice(0, 5)) for (const m of [0, -10, 10]) { const S = g.s + m, l = this.L[g.line]; if (m && (S < 0 || S > l.s[l.s.length - 1])) continue; const q = m ? this.at(g.line, S, g.dir) : g, v = load(c, d, q) + (k - first) * 0.8 + Math.abs(m) * 0.3; if (v < bv - 0.5) { bv = v; bg = q } }
        if (bg !== now) { this.gates.set(c * 8 + d * 2, bg); moved.add(c * 8 + d * 2) } next.add(e) } todo = [...next] }
    const loose: number[] = []; for (let c = 0; c < w.road.length; c++) if (w.road[c]) for (let a = 0; a < 4; a++) if (open(c, opp(a))) for (let b = 0; b < 4; b++) if (b !== opp(a) && open(c, b)) { const A = this.gate(step(c, opp(a)), a, false), B = this.gate(c, b, false); if (A.line < 0 || B.line < 0 || !this.route(A, B, false, false)) loose.push(c * 16 + a * 4 + b) }
    return { moved: [...this.gates].flatMap(([k, g]) => (moved.has(k) ? [k >> 1, g.line, Math.round(g.s * 10), g.dir] : [])), loose }
  }
  /** Shortest way along the drawn streets from one gate to the next. */
  private route(A: Gate, B: Gate, turn: boolean, bus: boolean, sharp = turn): Piece[] | null {
    if (A.line === B.line && A.dir === B.dir && (B.s - A.s) * A.dir >= 0 && (B.s - A.s) * A.dir < 90) return [{ line: A.line, dir: A.dir, a: A.s, b: B.s }]
    const end = (g: Gate, ahead: boolean) => { const l = this.L[g.line]; let k = 0; while (k + 2 < l.s.length && l.s[k + 1] <= g.s) k++; return this.base[g.line] + ((g.dir > 0) === ahead ? k + 1 : k) }, v0 = end(A, true), v1 = end(B, false), cap = Math.hypot(A.x - B.x, A.z - B.z) * 2.2 + (sharp ? 60 : 34)
    const sOf = (v: number) => this.L[this.owner[v]].s[v - this.base[this.owner[v]]], id = (v: number, d: number) => v * 2 + (d > 0 ? 1 : 0), cost = new Map<number, number>(), from = new Map<number, number>(), open: [number, number][] = [], done = new Set<number>(), goal = id(v1, B.dir), push = (k: number, c: number, p: number) => { if (c < cap && c < (cost.get(k) ?? 1e9)) { cost.set(k, c); if (p >= 0) from.set(k, p); open.push([c, k]) } }
    push(id(v0, A.dir), Math.abs(sOf(v0) - A.s), -1)
    while (open.length) {
      let m = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[m][0]) m = i; const [c, k] = open[m]; open[m] = open[open.length - 1]; open.pop(); if (done.has(k)) continue; done.add(k); if (k === goal) break
      const v = k >> 1, d = k & 1 ? 1 : -1, q = this.owner[v], l = this.L[q], i = v - this.base[q], n = i + d; if (n >= 0 && n < l.x.length) { const r = l.own[Math.min(i, n)]; push(id(v + d, d), c + Math.abs(l.s[n] - l.s[i]) * (r.one && d < 0 ? 3 : 1) * (r.cls === 1 ? 1.4 : 1), k) }
      const h = this.on(q, l.s[i], d)[3]; for (const o of this.meet.get(v) ?? []) { const p = this.owner[o], r = this.L[p]; if (r.own[0].cls === 8 && !bus) continue; for (const e of [1, -1]) { const t = Math.abs(wrap(this.on(p, r.s[o - this.base[p]], e)[3] - h)); if (t < 2.5 || sharp) push(id(o, e), c + 0.5 + t * 2, k) } } if (turn) push(id(v, -d), c + 12, k)
    }
    if (!done.has(goal)) return null; const S: number[] = []; for (let k: number | undefined = goal; k !== undefined; k = from.get(k)) S.push(k); S.reverse()
    const o: Piece[] = [{ line: A.line, dir: A.dir, a: A.s, b: A.s }]; for (const k of S) { const v = k >> 1, d = k & 1 ? 1 : -1, q = this.owner[v], p = o[o.length - 1]; if (p.line === q && p.dir === d) p.b = sOf(v); else o.push({ line: q, dir: d, a: sOf(v), b: sOf(v) }) }
    const p = o[o.length - 1]; if (p.line === B.line && p.dir === B.dir) p.b = B.s; else o.push({ line: B.line, dir: B.dir, a: B.s, b: B.s }); let L = 0; for (const q of o) { if ((q.b - q.a) * q.dir < -0.5) return null; L += Math.abs(q.b - q.a) } return L < cap * 1.2 ? o : null
  }
  course(c: number, din: number, dout: number, bus: boolean): Course {
    const key = c * 32 + din * 8 + dout * 2 + (bus ? 1 : 0), old = this.courses.get(key); if (old) return old
    // the way in is the way out of the cell behind, so both cells agree on where they meet
    const bx = (c % N) - DX[din], bz = ((c / N) | 0) - DZ[din], back = inside(bx, bz) && this.w.road[idx(bx, bz)] ? idx(bx, bz) : -1, A = back >= 0 ? this.gate(back, din, bus) : this.enter(c, din, bus), B = this.gate(c, dout, bus), turn = dout === opp(din)
    const P: number[] = [], add = (x: number, z: number, y: number, h: number, b: number, k: number, nx = Math.cos(h), nz = -Math.sin(h)) => P.push(x + nx * b, z + nz * b, x + nx * (b + k), z + nz * (b + k), y, h, 0), put = (g: Gate) => add(g.x, g.z, g.y, g.h, g.b, g.k)
    const bend = (a: number[], b: number[]) => { // a curve from one point to another that leaves and arrives along the street
      const D = wrap(b[5] - a[5]), n = Math.max(3, Math.min(14, Math.ceil((Math.hypot(b[0] + b[2] - a[0] - a[2], b[1] + b[3] - a[1] - a[3]) / 2 + Math.abs(D) * 4) / 1.6))), s0 = Math.sin(a[5]), c0 = Math.cos(a[5]), s1 = Math.sin(b[5]), c1 = Math.cos(b[5])
      const ctl = [0, 2].map((e) => { const dx = b[e] - a[e], dz = b[e + 1] - a[e + 1], l = Math.hypot(dx, dz), X = s0 * c1 - c0 * s1; let u = l / 3, v = l / 3; if (Math.abs(D) > 2.2) u = v = Math.max(3, l * 0.6); else if (Math.abs(X) > 0.1) { const g = (dx * c1 - dz * s1) / X, m = -(dx * c0 - dz * s0) / X; if (g > 0 && m > 0 && g < 40 && m < 40) { u = (g * 2) / 3; v = (m * 2) / 3 } } return [a[e] + s0 * u, a[e + 1] + c0 * u, b[e] - s1 * v, b[e + 1] - c1 * v] })
      for (let i = 1; i < n; i++) { const t = i / n, g = 1 - t, k0 = g * g * g, k1 = 3 * g * g * t, k2 = 3 * g * t * t, k3 = t * t * t; for (const e of [0, 2]) { const q = ctl[e / 2]; P.push(k0 * a[e] + k1 * q[0] + k2 * q[2] + k3 * b[e], k0 * a[e + 1] + k1 * q[1] + k2 * q[3] + k3 * b[e + 1]) } P.push(a[4] + (b[4] - a[4]) * t, a[5] + D * t, 0) }
    }, last = () => P.slice(P.length - W)
    const R = A.line >= 0 && B.line >= 0 ? (this.route(A, B, turn, bus) ?? this.route(A, B, turn, bus, true)) : null
    if (!R) { put(A); const a = last(); put(B); const b = last(); P.length -= W; bend(a, b); P.push(...b) } else {
      const cut0 = R.map(() => 0), cut1 = R.map(() => 0)
      for (let i = 0; i + 1 < R.length; i++) { const p = R[i], q = R[i + 1], e = this.on(p.line, p.b, p.dir), f = this.on(q.line, q.a, q.dir), th = Math.abs(wrap(f[3] - e[3])), want = Math.min(16, 3 + Math.max(Math.abs(e[4]), e[4] + e[5], Math.abs(f[4]), f[4] + f[5]) * Math.tan(Math.min(2.2, th) / 2)); cut1[i] = Math.min(want, Math.abs(p.b - p.a) * (i ? 0.48 : 1)); cut0[i + 1] = Math.min(want, Math.abs(q.b - q.a) * (i + 2 < R.length ? 0.48 : 1)) }
      R.forEach((p, i) => { const a = p.a + p.dir * cut0[i], b = p.b - p.dir * cut1[i], n = Math.max(1, Math.ceil(Math.abs(b - a) / 2)); for (let k = Math.abs(b - a) < 0.01 ? n : 0; k <= n; k++) { const o = this.on(p.line, a + ((b - a) * k) / n, p.dir), was = i && !P.length ? null : last(); if (i && was && (k === 0 || n === 1 && Math.abs(b - a) < 0.01)) { add(o[0], o[1], o[2], o[3], o[4], o[5], o[6], o[7]); const now = last(); P.length -= W; bend(was, now); P.push(...now) } else add(o[0], o[1], o[2], o[3], o[4], o[5], o[6], o[7]) } })
    }
    const n = P.length / W, mid = (i: number, e: number) => (P[i * W + e] + P[i * W + e + 2]) / 2; let len = 0
    for (let i = 1; i < n - 1; i++) { const dx = mid(i + 1, 0) - mid(i - 1, 0), dz = mid(i + 1, 1) - mid(i - 1, 1); if (Math.hypot(dx, dz) > 0.3) P[i * W + 5] = Math.atan2(dx, dz) }
    // distance counts for more where the way turns tightly, so vehicles slow down instead of spinning
    for (let i = 1; i < n; i++) P[i * W + 6] = len += Math.max(0.05, Math.hypot(mid(i, 0) - mid(i - 1, 0), mid(i, 1) - mid(i - 1, 1)), Math.abs(wrap(P[i * W + 5] - P[(i - 1) * W + 5])) * 5)
    let lanes = 0; if (B.line >= 0) { const l = this.L[B.line]; let k = 0; while (k + 2 < l.s.length && l.s[k + 1] <= B.s) k++; lanes = Math.max(1, Math.round(l.own[k].lanes / (l.own[k].one ? 1 : 2))) }
    const o: Course = { n, len, lanes, p: Float32Array.from(P) }; this.courses.set(key, o); return o
  }
  /** Gate for traffic that starts at the edge of the map or the end of a street. */
  private enter(c: number, din: number, bus: boolean): Gate {
    const g = this.gate(c, opp(din), bus); if (g.line < 0) return { ...g, h: wrap(g.h + Math.PI) }; const o = this.on(g.line, g.s, -g.dir); return { ...g, h: o[3], b: o[4], k: o[5], dir: -g.dir }
  }
}
/** Moves the drawn streets have no way for, such as a turn across a median. Drivers avoid them where they can. */
export const loose = (c: number, din: number, dout: number) => LOOSE.has(c * 16 + din * 4 + dout)
/** Position on a course at distance `s`; `f` runs from the inner edge (0) to the kerb (1). */
export function along(q: Course, s: number, f: number, o: Float32Array, k: number) {
  const p = q.p; let i = 0; while (i < q.n - 2 && p[(i + 1) * W + 6] < s) i++; const a = i * W, b = a + W, t = Math.max(0, Math.min(1, (s - p[a + 6]) / (p[b + 6] - p[a + 6] || 1))), g = 1 - t, m = (e: number) => (p[a + e] * g + p[b + e] * t) * (1 - f) + (p[a + e + 2] * g + p[b + e + 2] * t) * f
  o[k] = m(0); o[k + 1] = p[a + 4] * g + p[b + 4] * t; o[k + 2] = m(1); o[k + 3] = p[a + 5] + wrap(p[b + 5] - p[a + 5]) * t
}
