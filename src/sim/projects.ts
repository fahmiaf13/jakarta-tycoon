import { DX, DZ, N, NN, Rail, Road, ROADS, Terrain, idx, inside } from '../core/constants'
import { msg } from '../core/lang'
import { clamp } from '../core/rng'
import type { Simulation } from './simulation'

export type Work = 'busway' | 'rail' | 'drain' | 'river' | 'sea' | 'widen'
/** A public work a department has drawn up: where it goes, what it costs and what it is for. */
export interface Project {
  id: number; kind: Work; title: string; gain: string; place: string; cost: number; days: number
  /** cells in the order they are built, and the ones that get a shelter or station at the end */
  cells: number[]; stops: number[]; rail: number
  /** days of work done, −1 while it waits for a decision, and how many cells stand */
  day: number; built: number
}
export interface WorksSave { open: Project[]; active: Project[]; finished: Record<Work, number>; rest: [string, number][]; next: number }
export const MAX_WORKS = 3
const MAX_OPEN = 5, REST = 45, DEAR = 900, PRICE = { drain: 2.4, river: 7, sea: 9, busway: 3, shelter: 9, track: [0, 20, 13, 11], station: [0, 34, 24, 24] }
const KINDS: Work[] = ['busway', 'rail', 'drain', 'river', 'sea', 'widen']
const X = (i: number) => i % N, Z = (i: number) => (i / N) | 0, gap = (a: number, b: number) => Math.hypot(X(a) - X(b), Z(a) - Z(b))

/** Draws up public works from the state of the city, and builds the ones the governor signs. Campaign only. */
export class Works {
  open: Project[] = []; active: Project[] = []; finished = Object.fromEntries(KINDS.map((k) => [k, 0])) as Record<Work, number>
  private rest = new Map<string, number>(); private next = 0; private id = 1; private s: Simulation
  constructor(s: Simulation) { this.s = s }
  get transit() { return this.finished.busway + this.finished.rail }
  get flood() { return this.finished.drain + this.finished.river + this.finished.sea }
  /** Ground a signed project still needs. */
  reserved(i: number) { return this.active.some((p) => p.cells.includes(i)) }
  /** Streets with a lane closed for building. */
  *sites() { for (const p of this.active) if (p.kind !== 'river' && p.kind !== 'sea') yield* p.cells }

  daily() {
    const s = this.s
    for (const p of [...this.active]) {
      p.day++; const q = Math.min(4, Math.floor((p.day * 4) / p.days)), to = p.day >= p.days ? p.cells.length : Math.floor((p.cells.length * q) / 4)
      if (to > p.built) { this.lay(p, p.built, to); p.built = to }
      if (p.day >= p.days) { this.stops(p); this.active = this.active.filter((o) => o !== p); this.finished[p.kind]++; s.note('good', msg('Finished: {0}.', p.title), this.at(p)) }
    }
    // a mission should not hang on a line the city cannot pay for
    const need = s.missions[s.mission]?.needs ?? []; this.open = this.open.filter((p) => this.valid(p) && !(p.cost > DEAR && need.includes(p.kind))); if (s.day >= this.next) { this.next = s.day + 5; this.propose() }
  }
  at(p: Project): [number, number] { const c = p.cells[p.cells.length >> 1]; return [X(c), Z(c)] }
  /** First proposals of a new city. */
  begin() { for (let k = 0; k < 3; k++) this.propose() }
  /** What the current mission calls for comes first; otherwise whatever is not on the table yet. */
  private propose() {
    const s = this.s, on = (k: Work) => this.open.some((p) => p.kind === k) || this.active.some((p) => p.kind === k), need = s.missions[s.mission]?.needs ?? []
    const want = need.filter((k) => !on(k)), rest = KINDS.filter((k) => !on(k) && !want.includes(k)).map((k) => [Math.random(), k] as const).sort((a, b) => a[0] - b[0]).map((a) => a[1])
    if (this.open.length >= MAX_OPEN) { if (!want.length) return; const drop = this.open.find((p) => !need.includes(p.kind)); if (!drop) return; this.open = this.open.filter((p) => p !== drop) }
    for (const k of [...want, ...rest]) { const p = this.plan(k); if (p) { this.open.push(p); if (s.day > 0) s.note('info', msg('New proposal: {0}.', p.title), this.at(p)); return } }
  }
  /** Sign a proposal. Returns an error string or ''. */
  approve(id: number): string {
    const p = this.open.find((q) => q.id === id); if (!p || !this.valid(p)) { this.open = this.open.filter((q) => q !== p); return 'That proposal is no longer possible' }
    if (this.active.length >= MAX_WORKS) return msg('Only {0} projects can be built at once', MAX_WORKS); if (!this.s.spend(p.cost)) return 'Not enough money'
    this.open = this.open.filter((q) => q !== p); p.day = 0; this.active.push(p); this.open = this.open.filter((q) => this.valid(q)); return ''
  }
  reject(id: number) { const p = this.open.find((q) => q.id === id); if (!p) return; this.open = this.open.filter((q) => q !== p); const need = this.s.missions[this.s.mission]?.needs?.includes(p.kind); this.rest.set(p.kind + p.place, this.s.day + REST); if (need) this.next = Math.min(this.next, this.s.day + 1) }

  private free(kind: Work, i: number): boolean {
    const w = this.s.w; if (this.reserved(i)) return false
    if (kind === 'busway') return w.road[i] === Road.Arterial && !w.busway[i]; if (kind === 'widen') return w.road[i] === Road.Collector; if (kind === 'drain') return w.terrain[i] === Terrain.Land && !w.drain[i]
    if (kind === 'river') return w.terrain[i] === Terrain.River && !w.wallC[i]; if (kind === 'sea') return !w.wallC[i] && this.s.coastal(X(i), Z(i)); return w.terrain[i] !== Terrain.Sea && !w.bld[i] && !w.rail[i]
  }
  private valid(p: Project) { return p.cells.every((c) => this.free(p.kind, c)) }

  private lay(p: Project, a: number, b: number) {
    const w = this.s.w
    for (const i of p.cells.slice(a, b)) {
      const x = X(i), z = Z(i)
      if (p.kind === 'busway') { if (w.road[i] === Road.Arterial) w.busway[i] = 1 } else if (p.kind === 'widen') { if (w.road[i]) w.setRoad(x, z, Road.Arterial) } else if (p.kind === 'drain') w.drain[i] = 1
      else if (p.kind === 'rail') { if (w.bld[i]) continue; if (w.station[i] === 1) w.station[i] = 0; w.rail[i] = p.rail } else w.wallC[i] = 1
      w.touch(x, z)
    }
    if (p.kind === 'busway') w.roadV++; else if (p.kind === 'rail') w.railV++; else if (p.kind !== 'widen') w.floodV++
  }
  private stops(p: Project) { const w = this.s.w; for (const i of p.stops) { if (p.kind === 'rail' ? !w.rail[i] : !w.busway[i] || w.lowRail(i)) continue; w.station[i] = p.kind === 'rail' ? 2 : 1; w.touch(X(i), Z(i)) } if (p.kind === 'rail') w.railV++; else if (p.kind === 'busway') w.roadV++ }

  // ---- drawing up ----
  /** Residents and jobs within reach of any of the stops. */
  private reach(stops: number[], R: number): [number, number] { let p = 0, j = 0; for (const b of this.s.w.buildings.values()) { const i = idx(b.x, b.z); if (stops.some((c) => gap(c, i) <= R)) { p += b.pop; j += b.jobs } } return [Math.round(p), Math.round(j)] }
  /** People and jobs around every cell, summed over squares of side 5 so that searches stay quick. */
  private crowd() { const a = new Float32Array(NN); for (const b of this.s.w.buildings.values()) for (let k = -2; k <= 2; k++) for (let j = -2; j <= 2; j++) if (inside(b.x + j, b.z + k)) a[idx(b.x + j, b.z + k)] += (b.pop + b.jobs) / 25; return a }
  /** How much a mission wants work near this cell. */
  private pull(kind: Work, i: number) { const m = this.s.missions[this.s.mission]; return m?.focus && m.needs?.includes(kind) ? 1 + 2 / (1 + gap(i, idx(m.focus[0], m.focus[1])) / 10) : 1 }
  private ok(kind: Work, place: string) { return (this.rest.get(kind + place) ?? 0) <= this.s.day }
  private make(kind: Work, title: string, gain: string, place: string, cost: number, days: number, cells: number[], stops: number[] = [], rail = 0): Project { return { id: this.id++, kind, title, gain, place, cost: Math.round(cost), days: Math.round(days), cells, stops, rail, day: -1, built: 0 } }
  private named(one: string, two: string, cells: number[]): [string, string] { const w = this.s.w, a = w.placeName(cells[0]), b = w.placeName(cells[cells.length - 1]); return [a === b ? msg(one, a) : msg(two, a, b), b] }
  private plan(kind: Work): Project | null { return kind === 'busway' ? this.busway() : kind === 'rail' ? this.rail() : kind === 'widen' ? this.widen() : kind === 'drain' ? this.drain() : this.wall(kind) }

  private roadsFrom(c: number, ok: (i: number) => boolean) { const w = this.s.w, m = w.mask(X(c), Z(c)), o: number[] = []; for (let d = 0; d < 4; d++) if (m & (1 << d)) { const j = c + DX[d] + DZ[d] * N; if (ok(j)) o.push(j) } return o }
  /** Carries the busway on from where it ends, along the arterials that reach the most people. */
  private busway(): Project | null {
    const w = this.s.w, ok = (i: number) => this.free('busway', i), crowd = this.crowd(), from = new Int32Array(NN).fill(-1), far = new Int16Array(NN), sum = new Float32Array(NN), q: number[] = []
    const spread = (seeds: number[], root: boolean) => { for (const c of seeds) { if (root) { from[c] = c; far[c] = 1; sum[c] = crowd[c]; q.push(c) } else for (const j of this.roadsFrom(c, ok)) if (from[j] < 0) { from[j] = j; far[j] = 1; sum[j] = crowd[j]; q.push(j) } } for (let h = 0; h < q.length; h++) { const c = q[h]; if (far[c] >= 26) continue; for (const j of this.roadsFrom(c, ok)) if (from[j] < 0) { from[j] = c; far[j] = far[c] + 1; sum[j] = sum[c] + crowd[j]; q.push(j) } } }
    const lane: number[] = []; for (let i = 0; i < NN; i++) if (w.busway[i]) lane.push(i); spread(lane, false)
    const best = () => { let b = -1, v = 0; for (const c of q) if (far[c] >= 7 && this.ok('busway', w.placeName(c))) { const u = (sum[c] / (far[c] + 6)) * Math.sqrt(far[c]) * this.pull('busway', c); if (u > v) { v = u; b = c } } return b }
    let end = best()
    if (end < 0) { const L: number[] = []; for (let i = 0; i < NN; i++) if (ok(i) && from[i] < 0) L.push(i); for (let k = 0; k < 12 && end < 0 && L.length; k++) { q.length = 0; from.fill(-1); spread([L[(Math.random() * L.length) | 0]], true); end = best() } } if (end < 0) return null
    const cells = [end]; while (from[cells[cells.length - 1]] !== cells[cells.length - 1]) cells.push(from[cells[cells.length - 1]]); cells.reverse()
    const stops: number[] = []; let since = 3; cells.forEach((c, k) => { since++; if (since < 4 && k < cells.length - 1) return; const m = w.mask(X(c), Z(c)); if (w.through(m) && !w.lowRail(c) && !w.station[c]) { stops.push(c); since = 0 } }); if (stops.length < 2) return null
    const [p, j] = this.reach(stops, 5), [title, place] = this.named('Busway in {0}', 'Busway from {0} to {1}', cells)
    return this.make('busway', title, msg('{0} shelters within reach of {1} residents and {2} jobs', stops.length, '#' + p, '#' + j), place, cells.length * PRICE.busway + stops.length * PRICE.shelter, 8 + cells.length * 0.6, cells, stops)
  }
  /** An elevated line between two busy places, over streets and open land. */
  private rail(): Project | null {
    const w = this.s.w, crowd = this.crowd(), hubs: number[] = [], L: [number, number][] = []; for (let z = 3; z < N - 3; z += 3) for (let x = 3; x < N - 3; x += 3) { let v = 0; for (let a = -4; a <= 4; a += 4) for (let b = -4; b <= 4; b += 4) if (inside(x + a, z + b)) v += crowd[idx(x + a, z + b)]; L.push([idx(x, z), v * this.pull('rail', idx(x, z))]) }
    L.sort((a, b) => b[1] - a[1]); for (const [c] of L) { if (hubs.length >= 16) break; if (hubs.every((h) => gap(h, c) > 9)) hubs.push(c) }
    // a new line keeps a cell away from every other, or the two would grow together
    const need = !!this.s.missions[this.s.mission]?.needs?.includes('rail'), kind = !need && Math.random() < 0.35 ? Rail.MRT : Rail.LRT, ok = new Uint8Array(NN); for (let i = 0; i < NN; i++) { if (!this.free('rail', i)) continue; let v = 1; for (let d = 0; d < 4 && v; d++) { const x = X(i) + DX[d], z = Z(i) + DZ[d]; if (inside(x, z) && (w.rail[idx(x, z)] || this.active.some((p) => p.kind === 'rail' && p.cells.includes(idx(x, z))))) v = 0 } ok[i] = v }
    const near = (c: number) => { let b = -1, bd = 7; for (let k = -6; k <= 6; k++) for (let j = -6; j <= 6; j++) { const x = X(c) + j, z = Z(c) + k; if (!inside(x, z) || !ok[idx(x, z)]) continue; const d = Math.hypot(j, k) + (w.road[idx(x, z)] ? 0 : 2); if (d < bd) { bd = d; b = idx(x, z) } } return b }
    const T: [number, number, number][] = []; for (let a = 0; a < hubs.length; a++) for (let b = a + 1; b < hubs.length; b++) { const d = gap(hubs[a], hubs[b]); if (d > 14 && d < (need ? 34 : 48)) T.push([hubs[a], hubs[b], (32 - a - b) * (1 + Math.random() * 0.4)]) } T.sort((a, b) => b[2] - a[2])
    let top: { cells: number[]; stops: number[]; v: number; r: [number, number] } | null = null
    for (const [a, b] of T.slice(0, 7)) {
      const s = near(a), e = near(b); if (s < 0 || e < 0 || s === e) continue; const cells = this.route(s, e, ok); if (cells.length < 14 || cells.length > (need ? 46 : 70)) continue
      const straight = (k: number) => k === 0 || k === cells.length - 1 || cells[k] - cells[k - 1] === cells[k + 1] - cells[k], stops = [cells[0]]; let since = 0; for (let k = 1; k < cells.length - 5; k++) if (++since >= 7 && straight(k)) { stops.push(cells[k]); since = 0 } stops.push(cells[cells.length - 1])
      const r = this.reach(stops, 7), v = ((r[0] + r[1]) / (cells.length + 25)) * (this.ok('rail', w.placeName(e)) ? 1 : 0); if (v > (top?.v ?? 0)) top = { cells, stops, v, r }
    }
    if (!top) return null; const [title, place] = this.named(kind === Rail.MRT ? 'MRT line in {0}' : 'LRT line in {0}', kind === Rail.MRT ? 'MRT line from {0} to {1}' : 'LRT line from {0} to {1}', top.cells)
    return this.make('rail', title, msg('{0} stations within reach of {1} residents and {2} jobs', top.stops.length, '#' + top.r[0], '#' + top.r[1]), place, top.cells.length * PRICE.track[kind] + top.stops.length * PRICE.station[kind], 20 + top.cells.length * 0.7, top.cells, top.stops, kind)
  }
  /** Cheapest way for track, which likes wide streets and dislikes corners. States are cell × heading. */
  private route(a: number, b: number, ok: Uint8Array): number[] {
    const w = this.s.w, cost = new Float32Array(NN * 4).fill(1e9), from = new Int32Array(NN * 4).fill(-1), B: number[][] = [], put = (s: number, c: number) => { const k = Math.floor(c * 2); (B[k] ??= []).push(s) }, step = (i: number) => { const r = w.road[i]; return r === Road.Arterial || r === Road.Collector ? 1 : r ? 1.5 : w.terrain[i] === Terrain.River ? 3 : w.real?.busy[i] ? 4 : 2 }
    for (let d = 0; d < 4; d++) { cost[a * 4 + d] = 0; put(a * 4 + d, 0) }
    for (let k = 0; k < B.length; k++) for (let h = 0; B[k] && h < B[k].length; h++) {
      const s = B[k][h], c = s >> 2, d = s & 3; if (Math.floor(cost[s] * 2) !== k) continue
      if (c === b) { const o: number[] = []; for (let q = s; q >= 0; q = from[q]) if (o[o.length - 1] !== q >> 2) o.push(q >> 2); o.reverse(); for (let i = 0; i < o.length; i++) for (let j = i + 2; j < o.length; j++) if (gap(o[i], o[j]) < 1.1) return []; return o }
      for (let e = 0; e < 4; e++) { if (((e + 2) & 3) === d && c !== a) continue; const x = X(c) + DX[e], z = Z(c) + DZ[e]; if (!inside(x, z) || !ok[idx(x, z)]) continue; const j = idx(x, z), v = cost[s] + step(j) + (e === d || c === a ? 0 : 2.5); if (v < cost[j * 4 + e]) { cost[j * 4 + e] = v; from[j * 4 + e] = s; put(j * 4 + e, v) } }
    }
    return []
  }
  /** Where water comes first: ground that lies low over the river, and ground that has been under. */
  private danger() { const w = this.s.w, f = this.s.flood, a = new Float32Array(NN); for (let i = 0; i < NN; i++) if (w.terrain[i] === Terrain.Land) a[i] = f.risk[i] * 3 + clamp(1 - (w.elev[i] - f.rs[i] - 1.2) / 2.2, 0, 1); return a }
  private seed(kind: Work, a: Float32Array, R: number, ok: (i: number) => boolean) { let best = -1, v = 0.5; for (let z = 2; z < N; z += 3) for (let x = 2; x < N; x += 3) { let s = 0; for (let k = -R; k <= R; k++) for (let j = -R; j <= R; j++) if (inside(x + j, z + k) && ok(idx(x + j, z + k))) s += a[idx(x + j, z + k)]; s *= this.pull(kind, idx(x, z)); if (s > v && this.ok(kind, this.s.w.placeName(idx(x, z)))) { v = s; best = idx(x, z) } } return best }
  private drain(): Project | null {
    const w = this.s.w, a = this.danger(), ok = (i: number) => w.road[i] > 0 && this.free('drain', i), c = this.seed('drain', a, 4, ok); if (c < 0) return null
    const L: [number, number][] = []; for (let k = -7; k <= 7; k++) for (let j = -7; j <= 7; j++) { const x = X(c) + j, z = Z(c) + k; if (inside(x, z) && ok(idx(x, z))) L.push([idx(x, z), a[idx(x, z)] - Math.hypot(j, k) * 0.12]) } const cells = L.sort((p, q) => q[1] - p[1]).slice(0, 26).map((p) => p[0]); if (cells.length < 8) return null
    const place = w.placeName(c), [p] = this.reach(cells, 1.5); return this.make('drain', msg('Drains for {0}', place), msg('{0} m of street drained, {1} residents next to it', '#' + cells.length * 30, '#' + p), place, cells.length * PRICE.drain, 14, cells)
  }
  private wall(kind: 'river' | 'sea'): Project | null {
    const w = this.s.w, a = this.danger(), b = new Float32Array(NN), ok = (i: number) => this.free(kind, i); for (let i = 0; i < NN; i++) if (ok(i)) { let v = 0.05; for (let k = -2; k <= 2; k++) for (let j = -2; j <= 2; j++) if (inside(X(i) + j, Z(i) + k)) v = Math.max(v, a[idx(X(i) + j, Z(i) + k)]); b[i] = v }
    const s = this.seed(kind, b, 3, ok); if (s < 0) return null; let c = -1, bd = 1e9; for (let i = 0; i < NN; i++) if (ok(i) && gap(i, s) < bd) { bd = gap(i, s); c = i } if (c < 0) return null
    const seen = new Set([c]), q = [c]; for (let h = 0; h < q.length && q.length < 24; h++) for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) { const x = X(q[h]) + j, z = Z(q[h]) + k; if (inside(x, z) && !seen.has(idx(x, z)) && ok(idx(x, z)) && q.length < 24) { seen.add(idx(x, z)); q.push(idx(x, z)) } } if (q.length < 6) return null
    let near = c; bd = 1e9; for (let i = 0; i < NN; i++) if (w.terrain[i] === Terrain.Land && gap(i, c) < bd) { bd = gap(i, c); near = i } const place = w.placeName(near)
    return this.make(kind, msg(kind === 'river' ? 'Raise the river banks at {0}' : 'Sea wall at {0}', place), msg(kind === 'river' ? 'Banks 1.7 m higher along {0} m' : 'Holds back 2.4 m of tide along {0} m', '#' + q.length * 30), place, q.length * PRICE[kind], 22, q)
  }
  /** Turns the most jammed stretch of collector road into an arterial. */
  private widen(): Project | null {
    const w = this.s.w, D = this.s.traffic.density, ok = (i: number) => this.free('widen', i); let c = -1, v = 0; for (let i = 0; i < NN; i++) if (ok(i) && D[i] + 0.02 > v && this.ok('widen', w.placeName(i))) { let u = D[i]; for (const j of this.roadsFrom(i, ok)) u += D[j] * 0.5; if (u > v) { v = u; c = i } } if (c < 0) return null
    const cells = [c]; for (const side of [0, 1]) for (;;) { if (cells.length >= (side ? 14 : 8)) break; const tip = side ? cells[0] : cells[cells.length - 1], n = this.roadsFrom(tip, (i) => ok(i) && !cells.includes(i)).sort((a, b) => D[b] - D[a])[0]; if (n === undefined) break; if (side) cells.unshift(n); else cells.push(n) } if (cells.length < 5) return null
    let d = 0; for (const i of cells) d += D[i]; const place = w.placeName(c), cost = cells.length * (ROADS[Road.Arterial].cost - ROADS[Road.Collector].cost * 0.5)
    return this.make('widen', msg('Widen the main road in {0}', place), msg('Six lanes instead of four along {0} m, now {1}% congested', '#' + cells.length * 30, Math.round(clamp(d / cells.length, 0, 1) * 100)), place, cost, 12 + cells.length, cells)
  }
  save(): WorksSave { const c = (p: Project) => ({ ...p, cells: [...p.cells], stops: [...p.stops] }); return { open: this.open.map(c), active: this.active.map(c), finished: { ...this.finished }, rest: [...this.rest].filter(([, d]) => d > this.s.day), next: this.next } }
  load(d: WorksSave) { this.open = d.open; this.active = d.active; this.finished = { ...this.finished, ...d.finished }; this.rest = new Map(d.rest); this.next = d.next; this.id = 1 + Math.max(0, ...[...d.open, ...d.active].map((p) => p.id)) }
}
