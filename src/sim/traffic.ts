import { N, NN, DX, DZ, idx, inside, opp, ROADS, Road, CELL, wx, Zone } from '../core/constants'
import type { World } from '../world/world'
import { signalled, sigOffset } from '../world/junctions'
import { clamp } from '../core/rng'
import { REAL_SCALE } from '../world/real'
import { Lanes, along, loose } from '../world/lanes'

export const VT = ['mpv', 'suv', 'sedan', 'taxi', 'angkot', 'bajaj', 'motor', 'motor2', 'ojol', 'ojolbox', 'truck', 'openTruck', 'metromini', 'brt', 'ambulance', 'firetruck', 'police'] as const
const LEN = [4.5, 4.8, 4.7, 4.5, 4, 2.7, 2, 2, 2, 2, 8, 6.6, 7.6, 12.2, 5.3, 8.4, 4.7]
const WIDE = [1.8, 1.9, 1.8, 1.8, 1.7, 1.4, 0.8, 0.8, 0.8, 0.9, 2.5, 2.3, 2.3, 2.5, 2, 2.5, 1.8]
const MOTO = (t: number) => t >= 6 && t <= 9
export const isEmergency = (t: number) => t >= 14
const MAXV = 1100, K = 36
export const signalGreen = (T: number, off: number, axis: number) => (T + off + axis * 12) % 24 < 9.5

interface Field { target: number; next: Int8Array; cost: Float32Array; ok: boolean; bus: boolean }

/**
 * Microscopic traffic. Vehicles occupy (cell, heading, lane) queues, follow their
 * leader, obey signals and never enter a junction they cannot leave. Routes come
 * from congestion-weighted flow fields shared by everybody bound for the same place.
 */
export class Traffic {
  n = 0; cap = MAXV
  /** share of normal speed the road surface allows, by cell */ rough = new Float32Array(NN).fill(1)
  type = new Uint8Array(MAXV + 1); cell = new Int32Array(MAXV + 1); din = new Int8Array(MAXV + 1); dout = new Int8Array(MAXV + 1); lane = new Uint8Array(MAXV + 1); off = new Float32Array(MAXV + 1); was = new Float32Array(MAXV + 1); /** place across the road in world units */ lat = new Float32Array(MAXV + 1); s = new Float32Array(MAXV + 1); len = new Float32Array(MAXV + 1); v = new Float32Array(MAXV + 1); fld = new Int16Array(MAXV + 1); wait = new Float32Array(MAXV + 1); age = new Float32Array(MAXV + 1); seed = new Float32Array(MAXV + 1); dwell = new Float32Array(MAXV + 1); job = new Int32Array(MAXV + 1); dying = new Float32Array(MAXV + 1)
  /** render state: previous & current x,y,z,heading */
  a = new Float32Array(MAXV * 4); b = new Float32Array(MAXV * 4)
  private q = new Map<number, number[]>()
  fields: Field[] = []; private fi = 0; density = new Float32Array(NN); flow = 1; T = 0; private w: World; private roads: number[] = []; private rv = -1; depth: Float32Array
  sig = new Int8Array(NN); private lines: { a: number; b: number; stops: Set<number> }[] = []; private origins: number[] = []; private dests: number[] = []; private rim: number[] = []; onArrive: (job: number) => void = () => {}; onLost: (job: number) => void = () => {}; brtTrips = 0; demand = 1; target = 0; brtBuses = 0
  private L: number[]
  constructor(w: World, depth: Float32Array) { this.w = w; this.depth = depth; this.L = LEN.map((v) => v * w.scale) }

  rebuild() {
    const w = this.w; this.rv = w.roadV; this.fit?.clear(); this.roads = []; this.sig.fill(-1); for (let i = 0; i < NN; i++) if (w.road[i]) { this.roads.push(i); if (signalled(w, i % N, (i / N) | 0)) this.sig[i] = sigOffset(i % N, (i / N) | 0) }
    for (let i = this.n - 1; i >= 0; i--) if (!w.road[this.cell[i]] || !this.valid(this.cell[i], this.dout[i])) this.kill(i)
    for (const f of this.fields) f.ok = false; this.buildLines(); this.pickEnds(); for (let k = 0; k < Math.min(K, 8); k++) this.refreshField()
  }
  private valid(c: number, d: number) { const x = (c % N) + DX[d], z = ((c / N) | 0) + DZ[d]; return this.w.isRoad(x, z) && this.w.connects(c, idx(x, z)) }
  pickEnds() {
    const w = this.w, o: number[] = [], t: number[] = []
    for (const i of this.roads) { const x = i % N, z = (i / N) | 0; if (w.road[i] === Road.Highway) continue; let r = 0, j = 0; for (let d = 0; d < 4; d++) { const a = x + DX[d], b = z + DZ[d]; if (!inside(a, b)) continue; const k = w.zone[idx(a, b)], bl = w.bld[idx(a, b)]; if (!bl) continue; if (k === Zone.Residential) r++; else j++ } if (r) o.push(i); if (j) t.push(i) }
    this.origins = o.length ? o : this.roads; this.dests = t.length ? t : this.roads
    // the mapped district is a piece of a larger city: main roads carry people who only pass through
    this.rim = w.real ? this.roads.filter((i) => w.road[i] === Road.Arterial && (i % N < 2 || i % N > N - 3 || i < 2 * N || i >= NN - 2 * N)) : []; if (this.rim.length) { const k = Math.ceil((this.dests.length * 0.4) / this.rim.length); this.dests = this.dests.slice(); for (let q = 0; q < k; q++) this.dests.push(...this.rim) }
  }
  /** Dijkstra from the target outwards along reversed edges; next[c] = heading to take from c. */
  private compute(f: Field) {
    const w = this.w, cost = f.cost, next = f.next; cost.fill(1e9); next.fill(-1); if (!w.road[f.target]) { f.ok = false; return }
    const hp: number[] = [], hk: number[] = []; const push = (c: number, k: number) => { let i = hp.length; hp.push(c); hk.push(k); while (i) { const p = (i - 1) >> 1; if (hk[p] <= k) break; hp[i] = hp[p]; hk[i] = hk[p]; i = p } hp[i] = c; hk[i] = k }
    const pop = () => { const c = hp[0], lc = hp.pop()!, lk = hk.pop()!; if (hp.length) { let i = 0; const L = hp.length; for (;;) { let m = 2 * i + 1; if (m >= L) break; if (m + 1 < L && hk[m + 1] < hk[m]) m++; if (hk[m] >= lk) break; hp[i] = hp[m]; hk[i] = hk[m]; i = m } hp[i] = lc; hk[i] = lk } return c }
    cost[f.target] = 0; push(f.target, 0)
    while (hp.length) { const k0 = hk[0], c = pop(); if (k0 > cost[c]) continue; const x = c % N, z = (c / N) | 0
      for (let d = 0; d < 4; d++) { const a = x + DX[d], b = z + DZ[d]; if (!inside(a, b)) continue; const p = idx(a, b), r = w.road[p]; if (!r || !w.connects(p, c)) continue; const h = opp(d) // travel p → c
        if (f.bus && !w.busway[p]) continue; if (w.roadDir[p] && w.roadDir[p] - 1 === opp(h)) continue; if (w.roadDir[c] && w.roadDir[c] - 1 === opp(h)) continue; if (this.depth[c] > 0.75) continue
        const e = Math.fround(k0 + (CELL / ROADS[w.road[c]].speed) * (1 + (f.bus ? 0 : this.density[c] * 2.2) + this.depth[c] * 6) + (this.sig[c] >= 0 ? 2.5 : 0) + (w.real && next[c] >= 0 && loose(c, h, next[c]) ? 16 : 0)); if (e < cost[p]) { cost[p] = e; next[p] = h; push(p, e) } } }
    f.ok = true
  }
  private mkField(target: number, bus = false): number { const f: Field = { target, next: new Int8Array(NN), cost: new Float32Array(NN), ok: false, bus }; this.compute(f); this.fields.push(f); return this.fields.length - 1 }
  refreshField() {
    if (!this.dests.length) return; if (this.fields.length < K) { while (this.fields.length < K && this.fields.length < 8) this.mkField(this.dests[(Math.random() * this.dests.length) | 0]); if (this.fields.length < K) this.mkField(this.dests[(Math.random() * this.dests.length) | 0]); return }
    this.fi = (this.fi + 1) % K; const f = this.fields[this.fi]; if (!f.ok || !this.w.road[f.target] || Math.random() < 0.12) { let used = false; for (let i = 0; i < this.n; i++) if (this.fld[i] === this.fi) { used = true; break } if (!used || !this.w.road[f.target]) f.target = this.dests[(Math.random() * this.dests.length) | 0] } this.compute(f)
  }
  /** BRT services: one per connected busway with at least two shelters. */
  private buildLines() {
    const w = this.w, seen = new Uint8Array(NN); this.lines = []; this.fields.length = Math.min(this.fields.length, K); while (this.fields.length < K) { this.fields.push({ target: this.roads[0] ?? 0, next: new Int8Array(NN).fill(-1), cost: new Float32Array(NN), ok: false, bus: false }) }
    for (let i = this.n - 1; i >= 0; i--) if (this.type[i] === 13 || this.fld[i] >= K) this.kill(i)
    for (const c0 of this.roads) { if (!w.busway[c0] || seen[c0]) continue; const q = [c0], stops: number[] = []; seen[c0] = 1; while (q.length) { const c = q.pop()!; if (w.station[c] === 1) stops.push(c); for (let d = 0; d < 4; d++) { const a = (c % N) + DX[d], b = ((c / N) | 0) + DZ[d]; if (!inside(a, b)) continue; const k = idx(a, b); if (w.busway[k] && !seen[k]) { seen[k] = 1; q.push(k) } } } if (stops.length < 2) continue
      const f0 = this.mkField(stops[0], true); let far = stops[0], m = -1; for (const s of stops) if (this.fields[f0].cost[s] < 1e8 && this.fields[f0].cost[s] > m) { m = this.fields[f0].cost[s]; far = s } const f = this.fields[f0]; f.target = far; this.compute(f); let far2 = far; m = -1; for (const s of stops) if (f.cost[s] < 1e8 && f.cost[s] > m) { m = f.cost[s]; far2 = s } if (far2 === far) { continue } this.lines.push({ a: f0, b: this.mkField(far2, true), stops: new Set(stops) }) }
  }
  get brtLines() { return this.lines }
  private seg(c: number, d: number) { const k = c * 4 + d; let q = this.q.get(k); if (!q) { q = []; this.q.set(k, q) } return q }
  private unq(i: number) { const q = this.q.get(this.cell[i] * 4 + this.din[i]); if (q) { const p = q.indexOf(i); if (p >= 0) q.splice(p, 1) } }
  kill(i: number) {
    if (this.job[i] >= 0) this.onLost(this.job[i]); this.unq(i); const l = --this.n; if (i !== l) { const q = this.q.get(this.cell[l] * 4 + this.din[l]); if (q) { const p = q.indexOf(l); if (p >= 0) q[p] = i } for (const t of [this.type, this.cell, this.din, this.dout, this.lane, this.off, this.was, this.lat, this.s, this.len, this.v, this.fld, this.wait, this.age, this.seed, this.dwell, this.job, this.dying]) t[i] = t[l]; this.a.copyWithin(i * 4, l * 4, l * 4 + 4); this.b.copyWithin(i * 4, l * 4, l * 4 + 4) }
  }
  /** Whether two vehicles are too close across the road to pass each other. */
  private abreast(i: number, lat: number, o: number) { return Math.abs(this.lat[o] - lat) < (WIDE[this.type[i]] + WIDE[this.type[o]]) * 0.4 * this.w.scale }
  /** Where a lane lies across the road in a cell, in world units. */
  private spot(i: number, c: number, a: number, b: number, off: number) { if (!this.w.real) return off; const p = this.course(i, c, a, b).p; return (off / ROADS[this.w.road[c]].half) * Math.hypot(p[2] - p[0], p[3] - p[1]) }
  private laneFor(t: number, c: number, dout: number, din: number, cur = -1): [number, number] {
    const R = ROADS[this.w.road[c]], L = R.lanes, bw = this.w.busway[c]
    if (t === 13) return [0, L[0]]; if (this.w.road[c] === Road.OneWay) { const l = cur >= 0 ? cur % 2 : Math.random() < 0.5 ? 0 : 1; return [l, MOTO(t) ? 0 : L[l]] }
    if (this.w.real && t !== 13) { // keep to the lanes painted on the mapped street; two wheels run between the outer two, or by the kerb
      const n = (this.fit ??= new Lanes(this.w)).course(c, din, dout, false).lanes; if (n) { if (MOTO(t)) return [7, R.half * (n > 1 ? (n - 1) / n : 0.84) + (Math.random() - 0.5) * 0.7]; const turn = (dout - din + 4) & 3, l = turn === 3 ? n - 1 : turn === 1 ? 0 : cur >= 0 && cur < 7 ? Math.min(cur, n - 1) : (Math.random() * n) | 0; return [l, (R.half * (l + 0.5)) / n] }
    }
    if (MOTO(t)) return [7, R.moto + (Math.random() - 0.5) * 0.7]
    let l = cur >= 0 && cur < 7 ? Math.min(cur, L.length - 1) : (Math.random() * L.length) | 0; const turn = (dout - din + 4) & 3; if (turn === 3) l = L.length - 1; else if (turn === 1) l = bw ? 1 : 0; if (bw && l === 0 && !isEmergency(t)) l = 1; return [Math.min(l, L.length - 1), L[Math.min(l, L.length - 1)]]
  }
  spawn(t: number, c: number, fld: number, job = -1): number {
    if (this.n >= this.cap || !this.w.road[c]) return -1; const f = this.fields[fld]; if (!f || !f.ok) return -1; const d = f.next[c]; if (d < 0) return -1; const i = this.n
    for (const o of this.q.get(c * 4 + d) ?? []) if (Math.abs(this.s[o] - 8) < (this.L[this.type[o]] + this.L[t]) / 2 + 1.5) return -1
    this.n++; this.type[i] = t; this.cell[i] = c; this.din[i] = d; this.dout[i] = d; const [l, o] = this.laneFor(t, c, d, d); this.lane[i] = l; this.off[i] = this.was[i] = o; this.len[i] = this.w.real ? this.span(i, c, d, d) : CELL; this.lat[i] = this.spot(i, c, d, d, o); this.s[i] = Math.min(8, this.len[i] / 2); this.v[i] = 2; this.fld[i] = fld; this.wait[i] = 0; this.age[i] = 0; this.seed[i] = Math.random(); this.dwell[i] = 0; this.job[i] = job; this.dying[i] = 0; const q = this.seg(c, d); let p = q.length; while (p > 0 && this.s[q[p - 1]] < 8) p--; q.splice(p, 0, i); this.pose(i, this.b, i * 4); this.a.set(this.b.subarray(i * 4, i * 4 + 4), i * 4); return i
  }
  /** Dispatch an emergency vehicle; resolves through onArrive(job). */
  dispatch(t: number, from: number, to: number, job: number): boolean { 
    const used = new Set<number>(); for (const l of this.lines) { used.add(l.a); used.add(l.b) } for (let i = 0; i < this.n; i++) used.add(this.fld[i])
    let f = -1; for (let k = K; k < this.fields.length; k++) if (!used.has(k)) { f = k; break }
    if (f < 0) f = this.mkField(to); else { this.fields[f].target = to; this.fields[f].bus = false; this.compute(this.fields[f]) }
    return this.spawn(t, from, f, job) >= 0
  }
  private fit: Lanes | null = null
  /** Way through a cell of a true-shape map, on the street as drawn. */
  private course(i: number, c: number, a: number, b: number) { return (this.fit ??= new Lanes(this.w)).course(c, a, b, this.type[i] === 13 && !!this.w.busway[c]) }
  /** Distance driven through a cell on a true-shape street. */
  private span(i: number, c: number, a: number, b: number) { return Math.max(4, this.course(i, c, a, b).len) }
  /** Place across the road: slides from the last lane to the new one while crossing the cell. */
  private across(i: number, t: number) { return this.was[i] + (this.off[i] - this.was[i]) * t * t * (3 - 2 * t) }
  /** How far a vehicle turns its nose while it changes lanes. */
  private steer(i: number, t: number, k: number) { return clamp(((this.off[i] - this.was[i]) * k * 6 * t * (1 - t)) / this.len[i], -0.3, 0.3) }
  private trace(i: number, o: Float32Array, k: number) {
    const c = this.cell[i], q = this.course(i, c, this.din[i], this.dout[i]), t = clamp(this.s[i] / this.len[i], 0, 1); along(q, t * q.len, this.across(i, t) / ROADS[this.w.road[c]].half, o, k); o[k + 1] += this.w.h(o[k], o[k + 2]) + 0.1; o[k + 3] += this.steer(i, t, REAL_SCALE)
  }
  private pose(i: number, o: Float32Array, k: number) {
    if (this.w.real) { this.trace(i, o, k); return }
    const c = this.cell[i], x = wx(c % N), z = wx((c / N) | 0), a = this.din[i], b = this.dout[i], t = clamp(this.s[i] / this.len[i], 0, 1), of = this.across(i, t); const ax = DX[a], az = DZ[a], lx = az, lz = -ax, bx = DX[b], bz = DZ[b], mx = bz, mz = -bx; const p0x = x - ax * 10 + lx * of, p0z = z - az * 10 + lz * of, p1x = x + bx * 10 + mx * of, p1z = z + bz * 10 + mz * of; let X: number, Z: number, H: number
    if (a === b) { X = p0x + (p1x - p0x) * t; Z = p0z + (p1z - p0z) * t; H = Math.atan2(ax, az) }
    else if (b === opp(a)) { const an = t * Math.PI, e = 6 + Math.sin(an) * 3; X = x + ax * (-10 + e * Math.sin(an) * 1.6) + lx * of * Math.cos(an); Z = z + az * (-10 + e * Math.sin(an) * 1.6) + lz * of * Math.cos(an); H = Math.atan2(ax, az) - an }
    else { const cX = x + lx * of + mx * of, cZ = z + lz * of + mz * of, w = 0.7071, u = 1 - t, q = u * u + 2 * u * t * w + t * t; X = (u * u * p0x + 2 * u * t * w * cX + t * t * p1x) / q; Z = (u * u * p0z + 2 * u * t * w * cZ + t * t * p1z) / q; const h0 = Math.atan2(ax, az); let dh = Math.atan2(bx, bz) - h0; if (dh > Math.PI) dh -= 6.28319; if (dh < -Math.PI) dh += 6.28319; H = h0 + dh * t }
    o[k] = X; o[k + 1] = this.w.h(X, Z) + 0.03; o[k + 2] = Z; o[k + 3] = H + this.steer(i, t, 1)
  }
  /** Where a vehicle that is not part of the traffic would be: `t` of the way through cell `c`, heading `a` in and `b` out, `across` world units from the middle at full street width. */
  ghost(c: number, a: number, b: number, t: number, across: number, o: Float32Array, k = 0) {
    const i = MAXV; this.type[i] = 0; this.cell[i] = c; this.din[i] = a; this.dout[i] = b; this.off[i] = this.was[i] = across; this.len[i] = this.w.real ? this.span(i, c, a, b) : CELL; this.s[i] = t * this.len[i]; this.pose(i, o, k)
  }
  /** What a road user from a residential street tends to drive in Jakarta: two wheels first. */
  private pickType() { const r = Math.random(); return r < 0.2 ? 6 : r < 0.29 ? 7 : r < 0.41 ? 8 : r < 0.46 ? 9 : r < 0.66 ? 0 : r < 0.74 ? 1 : r < 0.81 ? 2 : r < 0.86 ? 3 : r < 0.92 ? 4 : r < 0.95 ? 5 : r < 0.975 ? 10 : r < 0.99 ? 11 : 12 }
  populate(dt: number) {
    const want = Math.min(this.cap - 40, this.target); let bus = 0; for (let i = 0; i < this.n; i++) if (this.type[i] === 13) bus++; this.brtBuses = bus
    let k = clamp(((want - (this.n - bus)) * dt) / 2.5, 0, 14); k = Math.floor(k) + (Math.random() < k % 1 ? 1 : 0)
    while (k-- > 0) { const c = this.origins[(Math.random() * this.origins.length) | 0], f = (Math.random() * K) | 0; if (c !== undefined) this.spawn(this.pickType(), this.rim.length && Math.random() < 0.35 ? this.rim[(Math.random() * this.rim.length) | 0] : Math.random() < 0.5 ? c : (this.dests[(Math.random() * this.dests.length) | 0] ?? c), f) }
    for (const l of this.lines) { let m = 0; for (let i = 0; i < this.n; i++) if (this.type[i] === 13 && (this.fld[i] === l.a || this.fld[i] === l.b)) m++; const F = this.fields[l.a], Lc = F.cost[this.fields[l.b].target]; const need = clamp(Math.round(Lc / 16), 2, 14); if (m < need && Math.random() < dt * 0.8) { const o = Math.random() < 0.5; this.spawn(13, this.fields[o ? l.b : l.a].target, o ? l.a : l.b) } }
  }
  step(dt: number) {
    if (this.rv !== this.w.roadV) this.rebuild(); this.T += dt; const w = this.w; this.a.set(this.b.subarray(0, this.n * 4)); let sp = 0, sn = 0
    for (let i = 0; i < this.n; i++) {
      const c = this.cell[i], t = this.type[i], em = isEmergency(t), R = ROADS[w.road[c]] ?? ROADS[1], mo = MOTO(t); this.age[i] += dt
      if (this.dying[i] > 0) { this.dying[i] -= dt; if (this.dying[i] <= 0) { this.kill(i); i-- } continue }
      let vmax = R.speed * (0.82 + this.seed[i] * 0.3) * (em ? 1.5 : 1); if (this.dout[i] !== this.din[i]) vmax *= 0.55; const dp = this.depth[c]; if (dp > 0.12) vmax *= clamp(1 - dp * 1.6, 0.06, 1); const free = vmax; vmax *= this.rough[c]
      if (this.dwell[i] > 0) { this.dwell[i] -= dt; this.v[i] = 0; continue }
      const L = this.L[t], q = this.q.get(c * 4 + this.din[i])!; let gap = 1e3, lv = vmax; const p = q.indexOf(i); for (let k = p - 1; k >= 0; k--) { const o = q[k]; if (this.abreast(i, this.lat[i], o)) { gap = this.s[o] - this.s[i] - (this.L[this.type[o]] + L) / 2; lv = this.v[o]; break } }
      const rem = this.len[i] - this.s[i], nx = (c % N) + DX[this.dout[i]], nz = ((c / N) | 0) + DZ[this.dout[i]], nc = inside(nx, nz) ? idx(nx, nz) : -1, nh = this.dout[i]
      if (nc < 0 || !w.road[nc]) { this.dying[i] = 0.4; continue }
      if (gap > rem) { const nq = this.q.get(nc * 4 + nh); if (nq) for (let k = nq.length - 1; k >= 0; k--) { const o = nq[k]; if ((this.lane[o] === this.lane[i] && !mo) || this.abreast(i, this.lat[i], o)) { const g = rem + this.s[o] - (this.L[this.type[o]] + L) / 2; if (g < gap) { gap = g; lv = this.v[o] } break } } }
      // junction entry
      const sg = this.sig[nc]; let stop = false
      if (sg >= 0 && !em) { if (!signalGreen(this.T, sg, nh & 1)) stop = true; else if (t !== 13) { const f = this.fields[this.fld[i]], d2 = f && f.ok ? f.next[nc] : nh; if (d2 >= 0) { const ex = (nc % N) + DX[d2], ez = ((nc / N) | 0) + DZ[d2]; if (inside(ex, ez)) { const eq = this.q.get(idx(ex, ez) * 4 + d2); if (eq && eq.length > 1 && this.wait[i] < 14) { const o = eq[eq.length - 1]; if (this.s[o] < L * 0.8 + 3 && this.v[o] < 1) stop = true } } } } }
      else if (sg < 0 && !em && rem < 9) { let arms = 0; for (let d = 0; d < 4; d++) if (w.isRoad(nx + DX[d], nz + DZ[d])) arms++; if (arms >= 3 && this.wait[i] < 3 && ROADS[w.road[nc]].cap >= R.cap) { for (const d of [(nh + 1) & 3, (nh + 3) & 3]) { const cq = this.q.get(nc * 4 + d); if (cq) for (const o of cq) if (this.s[o] < 15 && this.v[o] > 1.2) { stop = true; break } } } }
      if (stop) { const line = 4.4, g = rem - line - L / 2 + (sg >= 0 ? 0 : 3); if (g > -2.5 && g < gap) { gap = Math.max(0, g - 0.2); lv = 0 } }
      const s0 = mo ? 0.7 : 1.5, vv = this.v[i], acc = mo ? 3.4 : 2.2, ds = s0 + Math.max(0, vv * 0.9 + (vv * (vv - lv)) / (2 * Math.sqrt(acc * 3))); let a = acc * (1 - (vv / vmax) ** 4 - (ds / Math.max(gap, 0.25)) ** 2); a = clamp(a, -9, acc); let nv = Math.max(0, vv + a * dt); if (gap < 0.15) nv = 0; this.v[i] = nv; this.s[i] += Math.min(nv * dt, Math.max(0, gap - 0.05)); if (nv < 0.5) this.wait[i] += dt; else this.wait[i] = 0
      if (!em && t !== 13) { sp += Math.min(1, nv / (free * 0.8)); sn++ }
      if (this.wait[i] > (t === 13 ? 45 : 32)) { this.dying[i] = 0.5; continue }
      // BRT dwell at shelters
      if (t === 13 && w.station[c] === 1 && this.s[i] > 9 && this.seed[i] < 1) { this.dwell[i] = 3.2; this.seed[i] = 1.0 + this.seed[i]; this.brtTrips++; }
      if (this.s[i] >= this.len[i]) this.advance(i, nc, nh)
      else if (this.fields[this.fld[i]] && c === this.fields[this.fld[i]].target && this.s[i] > this.len[i] * 0.55) { if (this.job[i] >= 0) { const j = this.job[i]; this.job[i] = -1; this.onArrive(j) } this.dying[i] = 0.4 }
    }
    for (let i = 0; i < this.n; i++) this.pose(i, this.b, i * 4)
    if (sn > 20) this.flow += (sp / sn - this.flow) * dt * 0.12; else this.flow += (1 - this.flow) * dt * 0.05
  }
  private advance(i: number, nc: number, h: number) {
    const w = this.w, t = this.type[i], over = this.s[i] - this.len[i], c0 = this.cell[i], f = this.fields[this.fld[i]]; let d = f && f.ok ? f.next[nc] : -1; if (f && nc === f.target) d = h
    if (d < 0 || !this.valid(nc, d)) { d = -1; for (const k of [h, (h + 1) & 3, (h + 3) & 3, opp(h)]) if (this.valid(nc, k) && !(w.roadDir[nc] && w.roadDir[nc] - 1 === opp(k))) { d = k; break } if (d < 0) d = h } if (d === opp(h) && w.mask(nc % N, (nc / N) | 0) !== 1 << opp(h)) { for (const k of [h, (h + 3) & 3, (h + 1) & 3]) if (this.valid(nc, k)) { d = k; break } }
    const was = w.real ? (this.off[i] / (ROADS[w.road[c0]]?.half || 1)) * ROADS[w.road[nc]].half : this.off[i]; let [l, o] = this.laneFor(t, nc, d, h, this.lane[i]); if (MOTO(t) && Math.abs(was - o) < 1.2) o = was
    // someone from the next lane got there first: wait for them to pull ahead
    const lat = this.spot(i, nc, h, d, o), q = this.seg(nc, h); for (const k of q) if (this.s[k] - over < ((this.L[this.type[k]] + this.L[t]) / 2) * 0.95 && this.abreast(i, lat, k)) { this.s[i] = this.len[i]; this.v[i] = Math.min(this.v[i], this.v[k] * 0.8); return }
    this.unq(i); this.cell[i] = nc; this.din[i] = h; this.dout[i] = d; if (t === 13 && this.seed[i] >= 1) this.seed[i] -= 1; this.was[i] = was; this.lane[i] = l; this.off[i] = o; this.lat[i] = lat
    const tr = (d - h + 4) & 3; this.len[i] = w.real ? this.span(i, nc, h, d) : tr === 0 ? CELL : tr === 2 ? 20 : Math.max(9, ((10 + ((tr === 3 ? -1 : 1) * (was + o)) / 2) * Math.PI) / 2); this.s[i] = Math.max(0, over); let p = q.length; while (p > 0 && this.s[q[p - 1]] < this.s[i]) p--; q.splice(p, 0, i)
  }
  /** Smoothed occupancy per cell: congestion cost for routing and the traffic overlay. */
  measure() { const d = this.density; for (let i = 0; i < NN; i++) d[i] *= 0.9; for (let i = 0; i < this.n; i++) { const c = this.cell[i], cap = ROADS[this.w.road[c]]?.cap || 1; const slow = 1 - clamp(this.v[i] / 5, 0, 1); d[c] = Math.min(1.5, d[c] + ((MOTO(this.type[i]) ? 0.03 : 0.075) * (0.35 + slow)) / cap * 1.4) } }
  clear() { this.n = 0; this.q.clear(); this.fields = []; this.rv = -1 }
}
