import { CELL, HALF, N, NN } from '../core/constants'

/** One drawn carriageway: points are x, z, rise above ground, and the clear radius of a junction at that point (0 = none). */
export interface Ribbon { cls: number; lanes: number; one: boolean; link: boolean; bridge: boolean; w: number; p: Float32Array }
/** One building outline, counter-clockwise seen from above. `owner` is the 1-based index in `list`, or −1 for scenery. */
export interface Print { owner: number; h: number; style: number; p: Float32Array; cx: number; cz: number; cell: number }
export interface Box { x: number; z: number; hx: number; hz: number; h: number }
/** Jakarta Selatan as mapped: streets and buildings in their true shape, and the grid that rides on them. */
export interface Real {
  names: string[]; terrain: Uint8Array; road: Uint8Array; link: Uint8Array; district: Uint8Array; place: Uint8Array; tree: Uint8Array; corridor: Uint8Array; ramp: Uint8Array; rail: Uint8Array; station: Uint8Array
  /** road node of each cell in world units, its rise, half the distance between carriageways, and carriageway width */
  px: Float32Array; pz: Float32Array; ph: Float32Array; sep: Float32Array; cw: Float32Array
  /** mapped railways as x, z, height (0 on the ground, 1 at deck height); `ri` is the 1-based line of a cell and `rs` its point on it */
  rails: { kind: number; portal: boolean; p: Float32Array }[]; ri: Uint8Array; rs: Int16Array
  /** real names of buildings, by `owner`, and where the Senayan statue stands */
  titles: Map<number, string>; statue: [number, number]
  list: [string, number, number, number][]; extra: Map<number, number[]>; ribbons: Ribbon[]; prints: Print[]; boxes: Map<number, Box>
  areas: { kind: number; p: Float32Array }[]; rivers: { w: number; p: Float32Array }[]; medians: Float32Array[]; trees: Float32Array
  /** cells taken up by a wide carriageway, a pitch or water, where nothing can be built */
  busy: Uint8Array
  /** cells that are mostly mapped park or lawn */
  green: Uint8Array
}
/** Drawn at 2/3 of life size: 30 m of Jakarta to a 20-unit cell. Everything placed on it shrinks to match. */
export const REAL_SCALE = 2 / 3

let cached: Real | null = null
export const realMap = () => cached
export async function loadReal(): Promise<Real> {
  if (cached) return cached
  const r = (await import('./maps/selatan-real.json')).default as unknown as Record<string, string> & { names: string[]; list: Real['list']; extra: number[]; titles: [number, string][]; statue: number[] }
  const u8 = (s: string) => { const b = atob(s), o = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) o[i] = b.charCodeAt(i); return o }, i16 = (s: string) => new Int16Array(u8(s).buffer), f = (s: string, k: number) => Float32Array.from(i16(s), (v) => v * k)
  const cell = (x: number, z: number) => { const a = Math.floor((x + HALF) / CELL), b = Math.floor((z + HALF) / CELL); return a >= 0 && b >= 0 && a < N && b < N ? b * N + a : -1 }
  const ribbons: Ribbon[] = []; { const a = i16(r.ribbons); for (let i = 0; i < a.length;) { const n = a[i + 4], p = new Float32Array(n * 4), q = a[i + 2]; for (let k = 0; k < n; k++) { p[k * 4] = a[i + 5 + k * 4] / 8; p[k * 4 + 1] = a[i + 6 + k * 4] / 8; p[k * 4 + 2] = a[i + 7 + k * 4] / 100; p[k * 4 + 3] = (a[i + 8 + k * 4] / 100) * REAL_SCALE } ribbons.push({ cls: a[i], lanes: a[i + 1], one: !!(q & 1), link: !!(q & 2), bridge: !!(q & 4), w: (a[i + 3] / 100) * REAL_SCALE, p }); i += 5 + n * 4 } }
  const prints: Print[] = [], boxes = new Map<number, Box>()
  { const a = i16(r.prints), ext = new Map<number, number[]>(); for (let i = 0; i < a.length;) { const n = a[i + 3], p = new Float32Array(n * 2); let x = 0, z = 0; for (let k = 0; k < n; k++) { p[k * 2] = a[i + 4 + k * 2] / 8; p[k * 2 + 1] = a[i + 5 + k * 2] / 8; x += p[k * 2] / n; z += p[k * 2 + 1] / n } const o = a[i], h = (a[i + 1] / 10) * REAL_SCALE; prints.push({ owner: o, h, style: a[i + 2], p, cx: x, cz: z, cell: cell(x, z) }); i += 4 + n * 2
      if (o > 0) { let e = ext.get(o); if (!e) ext.set(o, (e = [1e9, 1e9, -1e9, -1e9, 0])); for (let k = 0; k < n; k++) { e[0] = Math.min(e[0], p[k * 2]); e[1] = Math.min(e[1], p[k * 2 + 1]); e[2] = Math.max(e[2], p[k * 2]); e[3] = Math.max(e[3], p[k * 2 + 1]) } e[4] = Math.max(e[4], h) } }
    for (const [o, e] of ext) boxes.set(o, { x: (e[0] + e[2]) / 2, z: (e[1] + e[3]) / 2, hx: (e[2] - e[0]) / 2, hz: (e[3] - e[1]) / 2, h: e[4] }) }
  const poly = (s: string, k: number) => { const a = i16(s), o: { k: number; p: Float32Array }[] = []; for (let i = 0; i < a.length;) { const n = a[i + 1]; o.push({ k: a[i], p: Float32Array.from(a.subarray(i + 2, i + 2 + n * 2), (v) => v * k) }); i += 2 + n * 2 } return o }
  const medians: Float32Array[] = []; { const a = i16(r.medians); for (let i = 0; i < a.length;) { const n = a[i], p = new Float32Array(n * 4); for (let k = 0; k < n; k++) { p[k * 4] = a[i + 1 + k * 4] / 8; p[k * 4 + 1] = a[i + 2 + k * 4] / 8; p[k * 4 + 2] = a[i + 3 + k * 4] / 100; p[k * 4 + 3] = a[i + 4 + k * 4] / 100 } medians.push(p); i += 1 + n * 4 } }
  const rails: Real['rails'] = []; { const a = i16(r.rails); for (let i = 0; i < a.length;) { const n = a[i + 2], p = new Float32Array(n * 3); for (let k = 0; k < n; k++) { p[k * 3] = a[i + 3 + k * 3] / 8; p[k * 3 + 1] = a[i + 4 + k * 3] / 8; p[k * 3 + 2] = a[i + 5 + k * 3] / 1000 } rails.push({ kind: a[i], portal: !!a[i + 1], p }); i += 3 + n * 3 } }
  const extra = new Map<number, number[]>(); for (let i = 0; i < r.extra.length; i += 2) { const o = extra.get(r.extra[i]); if (o) o.push(r.extra[i + 1]); else extra.set(r.extra[i], [r.extra[i + 1]]) }
  const trees = f(r.trees, 1); for (let i = 0; i < trees.length; i += 4) { trees[i] /= 8; trees[i + 1] /= 8; trees[i + 3] /= 100 }
  const areas = poly(r.areas, 1 / 8).map((q) => ({ kind: q.k, p: q.p })), rivers = poly(r.rivers, 1 / 8).map((q) => ({ w: (q.k / 10) * REAL_SCALE, p: q.p }))
  const cover = new Float32Array(NN), core = new Float32Array(NN), busy = new Uint8Array(NN), run = (x0: number, z0: number, x1: number, z1: number, wd: number) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(L / 2), m = Math.max(1, Math.ceil(wd / 2)); if (L) for (let a = 0; a < n; a++) for (let b = 0; b < m; b++) { const t = (a + 0.5) / n, o = ((b + 0.5) / m - 0.5) * wd, X = x0 + (x1 - x0) * t + ((z1 - z0) / L) * o, Z = z0 + (z1 - z0) * t - ((x1 - x0) / L) * o, c = cell(X, Z); if (c >= 0) { const q = (L / n) * (wd / m); cover[c] += q; if (Math.max(Math.abs(X + HALF - ((c % N) + 0.5) * CELL), Math.abs(Z + HALF - (((c / N) | 0) + 0.5) * CELL)) < 7.5) core[c] += q } } }
  for (const q of ribbons) if (q.cls >= 2 && q.cls <= 8) for (let i = 0; i + 7 < q.p.length; i += 4) run(q.p[i], q.p[i + 1], q.p[i + 4], q.p[i + 5], q.w); for (const q of rivers) for (let i = 0; i + 3 < q.p.length; i += 2) run(q.p[i], q.p[i + 1], q.p[i + 2], q.p[i + 3], q.w)
  const within = (p: Float32Array, x: number, z: number) => { let s = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < p[i] + ((z - p[i + 1]) / (p[j + 1] - p[i + 1])) * (p[j] - p[i])) s = !s; return s }
  for (const a of areas) if (a.kind <= 3) { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < a.p.length; i += 2) { x0 = Math.min(x0, a.p[i]); x1 = Math.max(x1, a.p[i]); z0 = Math.min(z0, a.p[i + 1]); z1 = Math.max(z1, a.p[i + 1]) } for (let z = z0 + 2; z < z1; z += 4) for (let x = x0 + 2; x < x1; x += 4) if (within(a.p, x, z)) { const c = cell(x, z); if (c >= 0) cover[c] += 16 } }
  for (let i = 0; i < NN; i++) busy[i] = cover[i] > CELL * CELL * 0.28 || core[i] > 5 ? 1 : 0
  const green = new Uint8Array(NN); for (const a of areas) if (a.kind === 5) { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < a.p.length; i += 2) { x0 = Math.min(x0, a.p[i]); x1 = Math.max(x1, a.p[i]); z0 = Math.min(z0, a.p[i + 1]); z1 = Math.max(z1, a.p[i + 1]) } for (let z = Math.floor(z0 / CELL) * CELL + CELL / 2; z < z1; z += CELL) for (let x = Math.floor(x0 / CELL) * CELL + CELL / 2; x < x1; x += CELL) if (within(a.p, x, z)) { const c = cell(x, z); if (c >= 0) green[c] = 1 } }
  cached = { titles: new Map(r.titles), statue: [r.statue[0] / 8, r.statue[1] / 8], busy, green, names: r.names, terrain: u8(r.terrain), road: u8(r.road), link: u8(r.link), district: u8(r.district), place: u8(r.place), tree: u8(r.tree), corridor: u8(r.corridor), ramp: u8(r.ramp), rail: u8(r.rail), station: u8(r.station), px: f(r.px, 1 / 8), pz: f(r.pz, 1 / 8), ph: f(r.ph, 0.01), sep: f(r.sep, 0.01), cw: f(r.cw, 0.01), rails, ri: u8(r.ri), rs: i16(r.rs), list: r.list, extra, ribbons, prints, boxes, areas, rivers, medians, trees }
  if (cached.road.length !== NN) throw new Error('selatan-real.json does not match the grid'); return cached
}
