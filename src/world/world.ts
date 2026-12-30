import { RailMap, tracks, type Track } from './track'
import { ROADS, N, NN, CELL, HALF, idx, inside, Terrain, Road, DX, DZ, District, DISTRICT_NAMES } from '../core/constants'
import type { AreaId } from './areas'
import { cityMap } from './maps'
import { REAL_SCALE, type Real } from './real'
import { DEFS, type BDef } from './catalog'
import { clamp } from '../core/rng'

export interface Building {
  id: number; def: string; x: number; z: number; rot: number; v: number; seed: number; tint: number
  /** 0..1 construction progress */
  prog: number; pop: number; jobs: number; happy: number; fire: number; flood: number; abandon: number; age: number
  /** starting-city buildings that the player cannot lose money on */
  legacy?: boolean
  /** index into the mapped building list: drawn from its real outline instead of a model */
  src?: number
}
export type Dirty = { roads: Set<number>; ground: boolean; lights: boolean }

/** Pure world state: typed arrays per cell plus a building table. No rendering, no React. */
export class World {
  terrain = new Uint8Array(NN); elev = new Float32Array(NN); vh = new Float32Array((N + 1) * (N + 1))
  road = new Uint8Array(NN); roadDir = new Uint8Array(NN); busway = new Uint8Array(NN); rail = new Uint8Array(NN); station = new Uint8Array(NN)
  zone = new Uint8Array(NN); bld = new Int32Array(NN); drain = new Uint8Array(NN); wallC = new Uint8Array(NN); district = new Uint8Array(NN)
  tree = new Uint8Array(NN)
  area: AreaId = 'classic'
  /** True street and building shapes; null on the square-grid maps. */
  real: Real | null = null
  /** On a real map: which neighbours a street cell joins, and which cells the player has changed since. */
  link = new Uint8Array(NN); mod = new Uint8Array(NN); live = new Map<number, Building>()
  /** Kelurahan on the mapped areas, the district's own name on the invented map. */
  /** Share of a street spot that buildings hide from a camera at this heading and tilt. */
  hidden(X: number, Z: number, yaw: number, pitch: number) {
    const sx = Math.sin(yaw), cz = Math.cos(yaw), up = Math.tan(pitch); let n = 0
    for (const o of [-14, 0, 14]) { const x0 = X + cz * o, z0 = Z - sx * o, y0 = this.h(x0, z0) + 1; for (let d = 6; d < 340; d += 7) { const x = Math.floor((x0 + sx * d + HALF) / CELL), z = Math.floor((z0 + cz * d + HALF) / CELL); if (!inside(x, z)) break; const b = this.buildings.get(this.bld[idx(x, z)]); if (b && this.h(x0 + sx * d, z0 + cz * d) + this.box(b).h > y0 + d * up) { n++; break } } }
    return n / 3
  }
  placeName(i: number) { const m = this.real ?? cityMap(this.area); return m?.names[m.place[i]] || DISTRICT_NAMES[this.district[i]] }
  buildings = new Map<number, Building>(); nextId = 1
  /** bumped whenever roads/rail/zones change so dependants can rebuild */
  roadV = 1; railV = 1; bldV = 1; zoneV = 1; floodV = 1
  chunks = new Set<number>()
  onAdd: ((b: Building) => void)[] = []; onRemove: ((b: Building) => void)[] = []; onCell: ((i: number) => void)[] = []

  /** Smooth ground height (ignores river carving: that is the deck level for bridges). */
  h(wx: number, wz: number): number { const fx = clamp((wx + HALF) / CELL, 0, N - 0.0001), fz = clamp((wz + HALF) / CELL, 0, N - 0.0001), x = Math.floor(fx), z = Math.floor(fz), u = fx - x, v = fz - z, w = N + 1, a = this.vh; const p = a[z * w + x], q = a[z * w + x + 1], r = a[(z + 1) * w + x], s = a[(z + 1) * w + x + 1]; return p + (q - p) * u + (r - p) * v + (p - q - r + s) * u * v }
  isRoad(x: number, z: number) { return inside(x, z) && this.road[idx(x, z)] > 0 }
  /** Bitmask of connected road neighbours (N1 E2 S4 W8). */
  mask(x: number, z: number) { let m = 0; for (let d = 0; d < 4; d++) if (this.isRoad(x + DX[d], z + DZ[d]) && this.connects(idx(x, z), idx(x + DX[d], z + DZ[d]))) m |= 1 << d; return m }
  /** Highways only meet arterials, collectors and other highways: no driveways on the toll road. */
  connects(a: number, b: number) { if (this.real) { const e = b - a, d = e === 1 ? 1 : e === -1 ? 3 : e > 0 ? 2 : 0; if (!(this.link[a] & (1 << d)) || !(this.link[b] & (1 << ((d + 2) & 3)))) return false } const p = this.road[a], q = this.road[b]; if (p === Road.Highway && (q === Road.Local || q === Road.OneWay)) return false; if (q === Road.Highway && (p === Road.Local || p === Road.OneWay)) return false; return true }
  touch(x: number, z: number) { for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) if (inside(x + j, z + k)) this.chunks.add((((z + k) >> 4) << 8) | ((x + j) >> 4)) }

  /** Middle of the street in a cell: on the real centreline where there is one. */
  node(i: number): [number, number] { return this.real ? [this.real.px[i], this.real.pz[i]] : [((i % N) + 0.5) * CELL - HALF, (((i / N) | 0) + 0.5) * CELL - HALF] }
  /** Cross-section of the street in a cell: distance from its middle to a carriageway's middle, carriageway width, rise. */
  section(i: number): [number, number, number] { const g = this.real!; if (this.mod[i] || !g.cw[i]) { const h = (ROADS[this.road[i]]?.half ?? 5) * REAL_SCALE; return [h / 2, h, 0] } return [g.sep[i], g.cw[i], g.ph[i]] }
  /** A shelter needs a lane that runs through; on real streets that includes the steps of a diagonal. */
  through(m: number) { return m === 5 || m === 10 || (this.real !== null && (m === 3 || m === 6 || m === 9 || m === 12)) }
  /** On a real map streets often run side by side, so a new one joins only along its own path and at its two ends. */
  joinPath(path: [number, number][], fresh: Set<number>) {
    if (!this.real) return; const tie = (i: number, d: number) => { const j = i + DX[d] + DZ[d] * N; this.link[i] |= 1 << d; this.link[j] |= 1 << ((d + 2) & 3); this.touch(j % N, (j / N) | 0) }, p = path.filter(([x, z]) => this.isRoad(x, z)).map(([x, z]) => idx(x, z)), dir = (a: number, b: number) => [0, 1, 2, 3].find((d) => a + DX[d] + DZ[d] * N === b)
    for (let k = 1; k < p.length; k++) { const d = dir(p[k - 1], p[k]); if (d !== undefined) tie(p[k - 1], d) }
    const end = (i: number, ahead: number | undefined) => { if (!fresh.has(i)) return; const [X, Z] = this.node(i); let b = -1, bd = 1e9; for (let d = 0; d < 4; d++) { const x = (i % N) + DX[d], z = ((i / N) | 0) + DZ[d]; if (!this.isRoad(x, z) || p.includes(idx(x, z))) continue; const [a, c] = this.node(idx(x, z)), q = Math.hypot(a - X, c - Z) - (d === ahead ? CELL : 0); if (q < bd) { bd = q; b = d } } if (b >= 0) tie(i, b) }
    if (p.length === 1) { for (let d = 0; d < 4; d++) if (fresh.has(p[0]) && this.isRoad((p[0] % N) + DX[d], ((p[0] / N) | 0) + DZ[d])) tie(p[0], d) } else if (p.length) { end(p[0], dir(p[1], p[0])); end(p[p.length - 1], dir(p[p.length - 2], p[p.length - 1])) }
  }
  /** Shortest way along existing streets between two cells, ends included; empty when there is none. */
  follow(a: number, b: number, ok: (i: number) => boolean): number[] {
    if (!ok(a) || !ok(b)) return []; const from = new Int32Array(NN).fill(-1), q = [a]; from[a] = a
    for (let h = 0; h < q.length && from[b] < 0; h++) { const c = q[h], m = this.mask(c % N, (c / N) | 0); for (let d = 0; d < 4; d++) if (m & (1 << d)) { const j = c + DX[d] + DZ[d] * N; if (from[j] < 0 && ok(j)) { from[j] = c; q.push(j) } } }
    if (from[b] < 0) return []; const o = [b]; while (o[o.length - 1] !== a) o.push(from[o[o.length - 1]]); return o.reverse()
  }
  /** The street cell a click means: the one under it, or the nearest whose real street runs past. */
  snap(x: number, z: number, ok: (i: number) => boolean): [number, number] {
    if (!this.real || !inside(x, z) || ok(idx(x, z))) return [x, z]; const X = (x + 0.5) * CELL - HALF, Z = (z + 0.5) * CELL - HALF; let b: [number, number] = [x, z], bd = CELL * 1.4
    for (let k = -2; k <= 2; k++) for (let j = -2; j <= 2; j++) if (inside(x + j, z + k) && ok(idx(x + j, z + k))) { const [p, q] = this.node(idx(x + j, z + k)), d = Math.hypot(p - X, q - Z); if (d < bd) { bd = d; b = [x + j, z + k] } } return b
  }
  private change(i: number) { if (!this.real) return; this.mod[i] = 1; this.touch(i % N, (i / N) | 0) }
  setRoad(x: number, z: number, t: number, dir = 0) { const i = idx(x, z); if (this.real) { if (!t || !this.road[i]) { this.link[i] = 0; for (let d = 0; d < 4; d++) if (inside(x + DX[d], z + DZ[d])) this.link[idx(x + DX[d], z + DZ[d])] &= ~(1 << ((d + 2) & 3)) } if (t !== this.road[i]) this.change(i) } this.road[i] = t; this.roadDir[i] = dir; if (t) this.zone[i] = 0; if (t !== Road.Arterial) { this.busway[i] = 0; if (this.station[i] === 1) this.station[i] = 0 } this.tree[i] = 0; this.touch(x, z); this.roadV++; for (const f of this.onCell) f(i) }
  size(d: BDef, rot: number): [number, number] { return rot & 1 ? [d.h, d.w] : [d.w, d.h] }
  canPlace(d: BDef, x: number, z: number, rot: number): boolean { const [w, h] = this.size(d, rot); for (let k = 0; k < h; k++) for (let j = 0; j < w; j++) { if (!inside(x + j, z + k)) return false; const i = idx(x + j, z + k); if (this.terrain[i] !== Terrain.Land || this.road[i] || this.bld[i] || this.rail[i] || this.real?.busy[i]) return false } return true }
  roadNear(x: number, z: number, w: number, h: number): number { // rotation facing the best adjacent road, −1 if none
    let best = -1, bs = -1
    const tryS = (r: number, cells: [number, number][]) => { let s = 0; for (const [a, b] of cells) if (this.isRoad(a, b)) { const t = this.road[idx(a, b)]; if (t !== Road.Highway) s += t === Road.Arterial ? 3 : t === Road.Collector ? 2 : 1 } if (s > bs && s > 0) { bs = s; best = r } }
    const R = (n: number) => Array.from({ length: n }, (_, i) => i)
    tryS(0, R(w).map((j) => [x + j, z + h])); tryS(1, R(h).map((k) => [x + w, z + k])); tryS(2, R(w).map((j) => [x + j, z - 1])); tryS(3, R(h).map((k) => [x - 1, z + k])); return best
  }
  add(def: string, x: number, z: number, rot: number, o: Partial<Building> = {}): Building {
    const d = DEFS[def], id = o.id ?? this.nextId++; if (id >= this.nextId) this.nextId = id + 1
    const s = Math.sin(id * 12.9898) * 43758.5453, seed = s - Math.floor(s)
    const b: Building = { id, def, x, z, rot, v: Math.floor(seed * 997) % d.variants, seed, tint: 0xffffff, prog: 0, pop: 0, jobs: 0, happy: 0.6, fire: 0, flood: 0, abandon: 0, age: 0, ...o }
    const [w, h] = this.size(d, rot); for (let k = 0; k < h; k++) for (let j = 0; j < w; j++) { const i = idx(x + j, z + k); this.bld[i] = id; this.tree[i] = 0; for (const f of this.onCell) f(i) }
    if (this.real) { if (b.src) { this.live.set(b.src, b); for (const i of this.real.extra.get(b.src) ?? []) if (!this.bld[i]) this.bld[i] = id } else for (let k = 0; k < h; k++) for (let j = 0; j < w; j++) this.change(idx(x + j, z + k)) }
    this.buildings.set(id, b); this.bldV++; for (const f of this.onAdd) f(b); return b
  }
  remove(id: number) { const b = this.buildings.get(id); if (!b) return; const [w, h] = this.size(DEFS[b.def], b.rot); for (let k = 0; k < h; k++) for (let j = 0; j < w; j++) this.bld[idx(b.x + j, b.z + k)] = 0; if (this.real && b.src) { this.live.delete(b.src); for (const i of this.real.extra.get(b.src) ?? []) if (this.bld[i] === id) this.bld[i] = 0; const o = this.real.boxes.get(b.src); this.touch(b.x, b.z); if (o) this.touchBox(o.x - o.hx, o.z - o.hz, o.x + o.hx, o.z + o.hz) } this.buildings.delete(id); this.bldV++; for (const f of this.onRemove) f(b) }
  private touchBox(x0: number, z0: number, x1: number, z1: number) { const c = (v: number) => clamp(Math.floor((v + HALF) / CELL), 0, N - 1); for (let z = c(z0) >> 4; z <= c(z1) >> 4; z++) for (let x = c(x0) >> 4; x <= c(x1) >> 4; x++) this.chunks.add((z << 8) | x) }
  private rails: { v: number; tracks: Track[]; map: RailMap } | null = null
  /** The railways as built, worked out again whenever track or stations change. */
  tracks() { if (this.rails?.v !== this.railV) { const t = tracks(this); this.rails = { v: this.railV, tracks: t, map: new RailMap(t) } } return this.rails! }
  /** Whether a railway too low to stand under runs through this street cell. */
  lowRail(i: number) { const [x, z] = this.node(i); return this.tracks().tracks.some((t) => t.dist.some((_, k) => t.lift[k] < 6 * this.scale && Math.hypot(t.pts[k * 3] - x, t.pts[k * 3 + 2] - z) < 9)) }
  /** Heading of a building: square to the grid, or square to the real street it faces. */
  yaw(b: { x: number; z: number; rot: number; def: string; src?: number }): number {
    const a = (b.rot * Math.PI) / 2; if (!this.real || b.src) return a; const [w, h] = this.size(DEFS[b.def], b.rot), d = [2, 1, 0, 3][b.rot]
    const x = b.x + (d === 1 ? w : d === 3 ? -1 : w >> 1), z = b.z + (d === 2 ? h : d === 0 ? -1 : h >> 1); if (!this.isRoad(x, z)) return a; const m = this.mask(x, z), p: [number, number][] = []; for (let k = 0; k < 4; k++) if (m & (1 << k)) p.push(this.node(idx(x + DX[k], z + DZ[k]))); if (!p.length) return a; const c = this.node(idx(x, z)), q = p[1] ?? c
    let t = Math.atan2(p[0][0] - q[0], p[0][1] - q[1]) + Math.PI / 2; while (t - a > Math.PI / 2) t -= Math.PI; while (t - a < -Math.PI / 2) t += Math.PI; return Math.abs(t - a) < 0.9 ? t : a
  }
  /** Size of placed models relative to the grid. */
  get scale() { return this.real ? REAL_SCALE : 1 }
  /** Bounding box used for picking, selection and camera clearance. */
  box(b: Building): { x: number; z: number; hx: number; hz: number; h: number } { const o = b.src ? this.real?.boxes.get(b.src) : undefined; if (o) return o; const [w, h] = this.size(DEFS[b.def], b.rot), [x, z] = this.centre(b), s = this.scale; return { x, z, hx: w * 9 * s, hz: h * 9 * s, h: DEFS[b.def].height * s * Math.max(0.05, b.prog) } }
  centre(b: Building): [number, number] { const o = b.src ? this.real?.boxes.get(b.src) : undefined; if (o) return [o.x, o.z]; const [w, h] = this.size(DEFS[b.def], b.rot); return [(b.x + w / 2) * CELL - HALF, (b.z + h / 2) * CELL - HALF] }
  computeVH() { for (let z = 0; z <= N; z++) for (let x = 0; x <= N; x++) { let s = 0, n = 0; for (const [a, b] of [[x - 1, z - 1], [x, z - 1], [x - 1, z], [x, z]]) if (inside(a, b)) { s += this.elev[idx(a, b)]; n++ } this.vh[z * (N + 1) + x] = s / n } }
}
export const districtOf = (w: World, i: number) => w.district[i] ?? District.Suburb
