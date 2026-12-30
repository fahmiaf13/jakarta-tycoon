import { N, NN, idx, inside, Terrain, Road, Rail, Zone, District as D, DX, DZ } from '../core/constants'
import { rng, noise2, pick, clamp, type Rng } from '../core/rng'
import { World } from './world'
import { DEFS } from './catalog'
import { BASINS, type AreaId } from './areas'
import { cityMap, type CityMap } from './maps'
import { realMap, type Real } from './real'

const TINTS = [0xf3e6cf, 0xe9efe9, 0xf6efe0, 0xdfe8ec, 0xf2dcc6, 0xe6d3b0, 0xcfe0d6, 0xf4e3a8, 0xc9dbe6, 0xe8c4b4, 0xffffff, 0xd9d6cc, 0xb9d8d2, 0xf0cfc0]
export const tintFor = (r: Rng) => pick(r, TINTS)

/** Shoreline: Teluk Jakarta along the north edge. */
const coast = (x: number) => 12 + Math.round(2.6 * Math.sin(x * 0.09 + 0.6) + 1.6 * noise2(x * 0.16, 3, 5) - (x > 86 && x < 122 ? 1 : 0))
/** Ciliwung centreline as a function of row. */
const ciliwung = (z: number) => 78 + 5.5 * Math.sin(z * 0.085 + 1.2) + 3.5 * Math.sin(z * 0.19) - clamp((36 - z) / 24, 0, 1) * 17
const canalZ = (x: number) => 74 + 2.2 * Math.sin(x * 0.12)

export function generate(area: AreaId = 'pusat'): World { const q = area === 'selatan' ? realMap() : null; if (q) return real(q); const m = cityMap(area); return m ? mapped(area, m) : classic() }

/** Where Corridor 1 already runs when the player takes over. */
const BUSWAY: Partial<Record<AreaId, (x: number, z: number) => boolean>> = { pusat: (_, z) => z < 58, selatan: (x, z) => z > 68 && x < 20 }

/** The stretch of busway that already runs, with its shelters. */
function lane(w: World, corridor: Uint8Array, area: AreaId) {
  const straight = (c: number) => !w.real || w.through(w.mask(c % N, (c / N) | 0))
  const line: number[] = []; for (let i = 0; i < NN; i++) if (corridor[i] && w.road[i] === Road.Arterial && BUSWAY[area]!(i % N, (i / N) | 0)) { w.busway[i] = 1; line.push(i) }
  // shelters every few hundred metres, measured along the lane
  const hop = new Int16Array(NN).fill(-1); for (const s of line) { if (hop[s] >= 0) continue; const q = [s]; hop[s] = 2; for (let h = 0; h < q.length; h++) { const c = q[h]; if ((w.real || hop[c] % 9 === 0) && straight(c) && !w.lowRail(c) && !line.some((o) => w.station[o] && Math.abs((o % N) - (c % N)) + Math.abs(((o / N) | 0) - ((c / N) | 0)) < (w.real ? 9 : 6))) w.station[c] = 1; for (let d = 0; d < 4; d++) { const a = (c % N) + DX[d], b = ((c / N) | 0) + DZ[d]; if (inside(a, b) && w.busway[idx(a, b)] && w.connects(c, idx(a, b)) && hop[idx(a, b)] < 0) { hop[idx(a, b)] = hop[c] + 1; q.push(idx(a, b)) } } } }
}

/** Jakarta Selatan in its true shape. Every building, street and tree site comes from the map; nothing is filled in at random. */
function real(m: Real): World {
  const w = new World(), r = rng(1527); w.area = 'selatan'; w.real = m
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { const i = idx(x, z); let basin = 0; for (const [bx, bz, rx, rz, h] of BASINS.selatan ?? []) basin += h * Math.exp(-(((x - bx) / rx) ** 2 + ((z - bz) / rz) ** 2)); w.elev[i] = 1.1 + clamp((z - 12) / (N - 12), 0, 1) * 6.4 + (noise2(x * 0.05, z * 0.05, 9) - 0.5) * 1.3 - basin }
  w.terrain.set(m.terrain); w.district.set(m.district); w.road.set(m.road); w.link.set(m.link); w.tree.set(m.tree); w.computeVH(); w.rail.set(m.rail); lane(w, m.corridor, 'selatan')
  for (let i = 0; i < NN; i++) if (m.station[i]) w.station[i] = 2
  w.railV++
  m.list.forEach(([id, x, z, rot], k) => { const d = DEFS[id], near = w.roadNear(x, z, d.w, d.h); w.add(id, x, z, d.cat === 'landmark' ? rot : d.w === d.h ? Math.max(0, near) : 0, { prog: 1, tint: tintFor(r), legacy: true, pop: 0, jobs: 0, age: 200, src: k + 1 }) })
  for (let i = 0; i < NN; i++) { const d = w.district[i], b = w.buildings.get(w.bld[i]); if (w.road[i] || w.terrain[i] || w.rail[i] || m.busy[i] || d === D.Merdeka) continue; if (w.roadNear(i % N, (i / N) | 0, 1, 1) < 0 && !b) continue; w.zone[i] = b && DEFS[b.def].cat === 'grown' ? (['ruko', 'minimart', 'foodcourt', 'mall', 'hotel'].includes(b.def) ? Zone.Commercial : ['office', 'officeL', 'tower'].includes(b.def) ? Zone.Office : Zone.Residential) : b ? 0 : ZONE_OF[d] }
  w.mod.fill(0); for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) w.touch(x, z)
  return w
}

/** A real part of the city: streets, rivers, rail and landmarks from OpenStreetMap, buildings grown to suit each block. */
function mapped(area: AreaId, m: CityMap): World {
  const w = new World(), r = rng(1527); w.area = area
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const i = idx(x, z); let basin = 0; for (const [bx, bz, rx, rz, h] of BASINS[area] ?? []) basin += h * Math.exp(-(((x - bx) / rx) ** 2 + ((z - bz) / rz) ** 2))
    w.elev[i] = 1.1 + clamp((z - 12) / (N - 12), 0, 1) * 6.4 + (noise2(x * 0.05, z * 0.05, 9) - 0.5) * 1.3 - basin
  }
  w.terrain.set(m.terrain); w.district.set(m.district); w.road.set(m.road); w.roadDir.set(m.dir); w.computeVH(); prune(w, r)
  lane(w, m.corridor, area)
  for (let i = 0; i < NN; i++) if (m.rail[i]) { w.rail[i] = m.rail[i]; if (m.station[i]) w.station[i] = 2 }
  w.railV++

  const put = (id: string, x: number, z: number, rot: number) => w.add(id, x, z, rot, { prog: 1, tint: tintFor(r), legacy: true, pop: 0, jobs: 0, age: 200 })
  for (const [id, x, z, rot] of m.lots) if (w.canPlace(DEFS[id], x, z, rot)) put(id, x, z, rot); else console.warn('lot blocked', id)
  // schools, hospitals, malls, hotels and towers stand where the real ones do, on the nearest plot that has a street
  for (const [id, px, pz] of m.pois) {
    const d = DEFS[id]; let best: [number, number, number] | null = null, bd = 99
    for (let z = pz - 4; z <= pz + 3; z++) for (let x = px - 4; x <= px + 3; x++) { const q = Math.hypot(x + d.w / 2 - px - 0.5, z + d.h / 2 - pz - 0.5); if (q >= bd || q > 4 || !inside(x, z)) continue; const rot = w.roadNear(x, z, d.w, d.h); if (rot >= 0 && w.canPlace(d, x, z, rot)) { bd = q; best = [x, z, rot] } }
    if (best) put(id, ...best)
  }
  const spine = (x: number, z: number) => { let b = 9; for (let c = -8; c <= 8; c++) for (let a = -8; a <= 8; a++) if (inside(x + a, z + c) && m.corridor[idx(x + a, z + c)]) b = Math.min(b, Math.hypot(a, c)); return 1 - b / 9 }
  fill(w, r, put, spine); plant(w, r, false)
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) w.touch(x, z)
  return w
}

function classic(seed = 1527): World {
  const w = new World(), r = rng(seed)
  // ---- terrain -------------------------------------------------------------
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const i = idx(x, z), c = coast(x), river = Math.abs(x + 0.5 - ciliwung(z)) < 1.25 && z >= c - 1
    const canal = z >= c - 1 && ((x <= ciliwung(canalZ(x)) && x >= 16 && Math.abs(z + 0.5 - canalZ(x)) < 1.05) || (Math.abs(x + 0.5 - 16.6 - 1.4 * Math.sin(z * 0.1)) < 1.05 && z <= canalZ(17)))
    w.terrain[i] = z < c ? Terrain.Sea : river || canal ? Terrain.River : Terrain.Land
    const inland = clamp((z - c) / (N - c), 0, 1), basin = Math.exp(-(((x - 66) / 9) ** 2 + ((z - 84) / 8) ** 2)) * 1.7 + Math.exp(-(((x - 28) / 11) ** 2 + ((z - 30) / 8) ** 2)) * 1.1
    w.elev[i] = z < c ? 0.9 : 1.1 + inland * 6.4 + (noise2(x * 0.05, z * 0.05, 9) - 0.5) * 1.3 - basin
  }
  w.computeVH()
  // ---- districts -----------------------------------------------------------
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const i = idx(x, z), c = coast(x); let d: number = D.Suburb; const nz = (noise2(x * 0.09, z * 0.09, 2) - 0.5) * 7, X = x + nz, Z = z + nz
    if (X < 13 || X > 113 || Z > 119) d = D.Rural
    else if (x > 86 && z < 24) d = D.Port; else if (x > 14 && x < 40 && z < c + 5) d = D.Coast
    else if (x > 43 && x < 62 && z < 30) d = D.OldTown; else if (X > 40 && X < 68 && z >= 30 && z < 39) d = D.Commercial
    else if (x >= 50 && x < 68 && z >= 38 && z < 56) d = D.Merdeka; else if (X > 41 && X < 60 && z >= 54 && z < 101) d = D.CBD
    else if (X > 58 && X < 74 && z >= 56 && z < 74) d = D.Menteng; else if (x > 32 && x < 50 && z >= 101) d = D.Senayan
    else if (X > 98 && z > 32 && z < 82) d = D.Industrial; else if (X > 60 && X < 74 && z >= 76 && z < 98) d = D.Kampung; else if (X > 18 && X < 41 && z < 56) d = D.Kampung; else if (X > 80 && X < 98 && z >= 28 && z < 52) d = D.Kampung
    w.district[i] = d
  }
  // ---- roads ---------------------------------------------------------------
  const land = (x: number, z: number) => inside(x, z) && w.terrain[idx(x, z)] !== Terrain.Sea
  const put = (x: number, z: number, t: number, dir = 0) => { if (!land(x, z)) return; const i = idx(x, z); if (w.road[i] === Road.Highway && t !== Road.Highway) { if (t >= Road.Collector) return; return } if (t > w.road[i] || w.road[i] === Road.OneWay || !w.road[i]) { w.road[i] = t; w.roadDir[i] = dir } }
  const V = (x: number, z0: number, z1: number, t: number) => { for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) put(x, z, t) }
  const H = (z: number, x0: number, x1: number, t: number) => { for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) put(x, z, t) }
  // toll roads: the inner-city ring's southern and eastern legs
  H(97, 0, 127, Road.Highway); V(96, 26, 127, Road.Highway); H(26, 62, 127, Road.Highway)
  // Sudirman – Thamrin – Medan Merdeka – Gajah Mada spine
  V(50, 22, 60, Road.Arterial); V(50, 66, 126, Road.Arterial)
  H(38, 14, 118, Road.Arterial); V(67, 38, 56, Road.Arterial); H(56, 18, 118, Road.Arterial)
  H(80, 6, 122, Road.Arterial); V(30, 18, 122, Road.Arterial); V(86, 26, 122, Road.Arterial); H(112, 10, 120, Road.Arterial); V(108, 24, 112, Road.Arterial)
  // Bundaran HI: one-way ring around a 3×3 island (clockwise: left-hand traffic)
  for (let x = 48; x <= 52; x++) { w.road[idx(x, 61)] = Road.OneWay; w.roadDir[idx(x, 61)] = 2; w.road[idx(x, 65)] = Road.OneWay; w.roadDir[idx(x, 65)] = 4 }
  for (let z = 62; z <= 64; z++) { w.road[idx(52, z)] = Road.OneWay; w.roadDir[idx(52, z)] = 3; w.road[idx(48, z)] = Road.OneWay; w.roadDir[idx(48, z)] = 1 }
  w.roadDir[idx(52, 61)] = 3; w.roadDir[idx(52, 65)] = 4; w.roadDir[idx(48, 65)] = 1; w.roadDir[idx(48, 61)] = 2
  const ring = (x: number, z: number) => x >= 48 && x <= 52 && z >= 61 && z <= 65
  const free = (x: number, z: number) => !ring(x, z) && !(x > 50 && x < 67 && z > 38 && z < 56) // Merdeka Square
  const VV = (x: number, a: number, b: number, t: number) => { for (let z = a; z <= b; z++) if (free(x, z)) put(x, z, t) }, HH = (z: number, a: number, b: number, t: number) => { for (let x = a; x <= b; x++) if (free(x, z)) put(x, z, t) }
  // collectors
  for (const [x, a, b] of [[22, 16, 120], [38, 18, 126], [44, 26, 118], [57, 58, 126], [63, 57, 124], [74, 22, 122], [92, 30, 120], [102, 28, 124], [116, 28, 116], [58, 20, 37], [8, 40, 112]]) VV(x, a, b, Road.Collector)
  for (const [z, a, b] of [[22, 20, 60], [30, 18, 122], [46, 16, 49], [46, 68, 120], [63, 18, 47], [63, 53, 122], [70, 8, 124], [88, 6, 122], [104, 14, 120], [120, 14, 116]]) HH(z, a, b, Road.Collector)
  // locals: subdivide by district grain
  const grain = (d: number): [number, number] => d === D.Kampung ? [3, 4] : d === D.CBD ? [6, 7] : d === D.Industrial || d === D.Port ? [6, 7] : d === D.Rural ? [9, 11] : d === D.OldTown || d === D.Commercial ? [4, 5] : d === D.Senayan || d === D.Coast ? [7, 6] : [4, 5]
  for (let z = 14; z < 124; z++) for (let x = 5; x < 123; x++) { const i = idx(x, z); if (w.road[i] || !free(x, z) || w.terrain[i] !== Terrain.Land) continue; const [gx, gz] = grain(w.district[i]); if (w.district[i] === D.Merdeka) continue; if (z % gz === 1 || x % gx === 1) put(x, z, Road.Local) }
  // reserve landmark lots
  const lots: [string, number, number, number][] = [['monas', 56, 44, 0], ['bundaran', 49, 62, 0], ['gbk', 39, 103, 1], ['jis', 87, 31, 0], ['istiqlal', 69, 39, 3], ['cathedral', 69, 44, 3], ['fatahillah', 51, 23, 0], ['dpr', 39, 113, 0], ['hospital', 69, 58, 0], ['university', 88, 107, 0], ['powerplant', 110, 27, 0], ['powerplant', 110, 60, 1], ['waterplant', 78, 90, 1], ['waterplant', 24, 65, 0], ['waste', 110, 48, 1], ['pasar', 46, 31, 0], ['pasar', 33, 40, 1]]
  for (const [id, x, z, rot] of lots) {
    const [bw, bh] = w.size(DEFS[id], rot)
    for (let k = -1; k <= bh; k++) for (let j = -1; j <= bw; j++) { if (!inside(x + j, z + k)) continue; const i = idx(x + j, z + k), edge = k < 0 || j < 0 || k === bh || j === bw; if (!edge) { w.terrain[i] = Terrain.Land; w.road[i] = 0; w.roadDir[i] = 0 } else if (!w.road[i] && w.terrain[i] === Terrain.Land && id !== 'monas' && id !== 'bundaran') w.road[i] = Road.Local }
  }
  prune(w, r)
  // busway on Corridor 1 (partial: the player finishes it), MRT & KRL alignments
  for (let z = 24; z <= 126; z++) if (w.road[idx(50, z)] === Road.Arterial && z < 58) w.busway[idx(50, z)] = 1
  for (const z of [27, 34, 42, 49, 55]) w.station[idx(50, z)] = 1
  const railLine = (cells: [number, number][], t: number, st: number[]) => cells.forEach(([x, z], k) => { const i = idx(x, z); if (w.terrain[i] === Terrain.Sea) return; w.rail[i] = t; if (st.includes(k)) w.station[i] = 2; if (w.road[i] === Road.Local && !w.isRoad(x, z)) w.road[i] = 0 })
  const krl: [number, number][] = []; for (let z = 24; z <= 100; z++) krl.push([63, z]); railLine(krl.filter(([x, z]) => !(x === 63 && z >= 39 && z <= 55)).filter(([, z]) => z >= 57), Rail.KRL, [1, 14, 28, 40])

  // ---- buildings -----------------------------------------------------------
  const put2 = (id: string, x: number, z: number, rot: number) => w.add(id, x, z, rot, { prog: 1, tint: tintFor(r), legacy: true, pop: 0, jobs: 0, age: 200 })
  for (const [id, x, z, rot] of lots) if (w.canPlace(DEFS[id], x, z, rot)) put2(id, x, z, rot); else console.warn('lot blocked', id)
  fill(w, r, put2, (x) => Math.max(0, 1 - Math.abs(x - 50) / 9))
  // ---- greenery ------------------------------------------------------------
  plant(w, r, true)
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) w.touch(x, z)
  return w
}

function plant(w: World, r: Rng, margin: boolean) {
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { const i = idx(x, z); if (w.terrain[i] !== Terrain.Land || w.road[i] || w.bld[i] || w.rail[i]) continue; const d = w.district[i], n = noise2(x * 0.13, z * 0.13, 21); w.tree[i] = d === D.Merdeka ? 4 : d === D.Rural || (margin && (x < 6 || x > 121 || z > 122)) ? (n > 0.42 ? 3 : 1) : r() < 0.55 ? 1 + Math.floor(r() * 2) : 0 }
}

/** Remove useless stubs and roads over water that lead nowhere. */
function prune(w: World, r: Rng) {
  for (let i = 0; i < NN; i++) if (w.road[i] === Road.Local && w.terrain[i] !== Terrain.Land) w.road[i] = 0
  // local bridges are too expensive for old Jakarta: only collectors and above span rivers
  for (let k = 0; k < 6; k++) for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { const i = idx(x, z); if (!w.road[i]) continue; const m = w.mask(x, z), c = (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + ((m >> 3) & 1); if (c === 0 || (c === 1 && w.road[i] === Road.Local && k < 3 && r() < 0.8) || (c === 1 && w.terrain[i] !== Terrain.Land)) w.road[i] = 0 }
  // break up parallel double-width asphalt left by overlapping grids
  for (let z = 1; z < N - 1; z++) for (let x = 1; x < N - 1; x++) { const i = idx(x, z); if (w.road[i] !== Road.Local) continue; for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) if (w.road[idx(x + a, z)] && w.road[idx(x, z + b)] && w.road[idx(x + a, z + b)]) { w.road[i] = 0; break } }
  // keep only the largest connected network plus anything big enough to matter
  const seen = new Uint8Array(NN); const comps: number[][] = []
  for (let i = 0; i < NN; i++) { if (!w.road[i] || seen[i]) continue; const q = [i], c: number[] = []; seen[i] = 1; while (q.length) { const j = q.pop()!; c.push(j); const x = j % N, z = (j / N) | 0; for (let d = 0; d < 4; d++) { const a = x + DX[d], b = z + DZ[d]; if (!w.isRoad(a, b)) continue; const k = idx(a, b); if (!seen[k] && w.connects(j, k)) { seen[k] = 1; q.push(k) } } } comps.push(c) }
  comps.sort((a, b) => b.length - a.length); for (const c of comps.slice(1)) for (const i of c) w.road[i] = 0
}

const ZONE_OF: Record<number, number> = { [D.Suburb]: Zone.Residential, [D.CBD]: Zone.Office, [D.OldTown]: Zone.Commercial, [D.Kampung]: Zone.Residential, [D.Commercial]: Zone.Commercial, [D.Industrial]: Zone.Industrial, [D.Port]: Zone.Industrial, [D.Coast]: Zone.Residential, [D.Menteng]: Zone.Residential, [D.Senayan]: Zone.Mixed, [D.Merdeka]: 0, [D.Rural]: Zone.Residential }

function fill(w: World, r: Rng, put: (id: string, x: number, z: number, rot: number) => void, spine: (x: number, z: number) => number) {
  const tryPut = (id: string, x: number, z: number) => { const d = DEFS[id], rot = w.roadNear(x, z, d.w, d.h); if (rot < 0) return false; const q = d.w !== d.h ? rot : rot; if (!w.canPlace(d, x, z, q)) return false; put(id, x, z, q); return true }
  // services first so every district has a believable, if thin, set
  const wish: [string, number, number[]][] = [['musholla', 26, [D.Kampung, D.Suburb, D.Menteng, D.Coast, D.Commercial]], ['puskesmas', 6, [D.Kampung, D.Suburb]], ['school', 9, [D.Suburb, D.Kampung, D.Menteng]], ['police', 5, [D.Suburb, D.CBD, D.Commercial]], ['fire', 4, [D.Suburb, D.Kampung, D.Industrial]], ['park', 22, [D.Menteng, D.Suburb, D.CBD, D.OldTown]], ['pasar', 3, [D.Suburb, D.Kampung]]]
  if (w.area !== 'classic') wish.push(['waste', 2, [D.Suburb, D.Kampung, D.Industrial]])
  for (const [id, n, ds] of wish) { let k = 0; for (const b of w.buildings.values()) if (b.def === id) k++; for (let t = 0; t < 4000 && k < n; t++) { const x = 6 + Math.floor(r() * 114), z = w.area === 'classic' ? 14 + Math.floor(r() * 108) : 2 + Math.floor(r() * 122); if (!ds.includes(w.district[idx(x, z)])) continue; let close = false; for (const b of w.buildings.values()) if (b.def === id && Math.abs(b.x - x) + Math.abs(b.z - z) < 9) { close = true; break } if (!close && tryPut(id, x, z)) k++ } }
  const order: [number, number][] = []; for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) order.push([x, z])
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] }
  // big footprints first
  for (const [x, z] of order) {
    const i = idx(x, z); if (w.terrain[i] !== Terrain.Land || w.bld[i] || w.road[i] || w.rail[i]) continue; const d = w.district[i], q = r(), near = d === D.CBD ? spine(x, z) : 0
    if (d === D.CBD) { if (q < 0.5 + near * 0.4) { const k = r(); tryPut(k < 0.28 + near * 0.42 ? 'tower' : k < 0.72 ? 'officeL' : k < 0.86 ? 'hotel' : k < 0.93 ? 'mall' : 'apartment', x, z) } }
    else if (d === D.Menteng) { if (q < 0.05) tryPut(r() < 0.5 ? 'hotel' : 'apartment', x, z) }
    else if (d === D.Senayan) { if (q < 0.6) tryPut(pick(r, ['mixed', 'apartment', 'mall', 'officeL', 'hotel']), x, z) }
    else if (d === D.Industrial || d === D.Port) { if (q < 0.8) tryPut(d === D.Port ? pick(r, ['containers', 'containers', 'warehouse']) : pick(r, ['warehouse', 'warehouse', 'factory', 'factory', 'containers']), x, z) }
    else if (d === D.Suburb) { if (q < 0.035) tryPut(pick(r, ['apartment', 'rusun', 'mixed', 'officeL', 'mall']), x, z) }
    else if (d === D.Kampung) { if (q < 0.018) tryPut('rusun', x, z) } else if (d === D.Commercial) { if (q < 0.1) tryPut(pick(r, ['mall', 'mixed', 'hotel', 'officeL']), x, z) }
  }
  for (const [x, z] of order) {
    const i = idx(x, z); if (w.terrain[i] !== Terrain.Land || w.road[i] || w.rail[i]) continue; const d = w.district[i]; if (d === D.Merdeka) continue
    const near = w.roadNear(x, z, 1, 1) >= 0; if (near && d !== D.Rural) w.zone[i] = ZONE_OF[d]
    if (w.bld[i] || !near) continue; const q = r(); let art = 0; for (let k = 0; k < 4; k++) { const a = x + DX[k], b = z + DZ[k]; if (inside(a, b)) art = Math.max(art, w.road[idx(a, b)] === 4 ? 0 : w.road[idx(a, b)] % 5) }
    if (d === D.Kampung) { if (q < 0.93) { const c = art >= 2 && r() < 0.6; if (c) w.zone[i] = Zone.Commercial; tryPut(c ? pick(r, ['ruko', 'ruko', 'minimart', 'foodcourt']) : r() < 0.13 ? 'kos' : 'kampung', x, z) } }
    else if (d === D.Suburb) { const edge = w.area === 'classic' ? clamp((Math.min(x - 13, 113 - x, 119 - z) + 4) / 16, 0.12, 1) : 1; if (q < 0.86 * edge) { const c = art >= 2 && r() < 0.55; if (c) w.zone[i] = r() < 0.75 ? Zone.Commercial : Zone.Office; tryPut(c ? (w.zone[i] === Zone.Office ? 'office' : pick(r, ['ruko', 'ruko', 'ruko', 'minimart', 'foodcourt'])) : pick(r, ['perumahan', 'perumahan', 'perumahan', 'kampung', 'kos']), x, z) } }
    else if (d === D.Menteng) { if (q < 0.9) tryPut(art >= 2 && r() < 0.35 ? pick(r, ['ruko', 'office', 'colonial']) : 'perumahan', x, z) }
    else if (d === D.OldTown) { if (q < 0.9) tryPut(r() < 0.72 ? 'colonial' : pick(r, ['ruko', 'foodcourt', 'ruko']), x, z) }
    else if (d === D.Commercial) { if (q < 0.93) tryPut(pick(r, ['ruko', 'ruko', 'ruko', 'ruko', 'office', 'minimart', 'foodcourt']), x, z) }
    else if (d === D.CBD) { if (q < 0.8) tryPut(pick(r, ['office', 'office', 'ruko', 'park', 'minimart']), x, z) }
    else if (d === D.Senayan) { if (q < 0.4) tryPut(pick(r, ['park', 'office', 'ruko']), x, z) }
    else if (d === D.Industrial || d === D.Port) { if (q < 0.6) tryPut('workshop', x, z) }
    else if (d === D.Coast) { let wet = false; for (let k = -2; k <= 0; k++) if (inside(x, z + k) && w.terrain[idx(x, z + k)] === Terrain.Sea) wet = true; if (q < 0.9) tryPut(wet || r() < 0.4 ? 'nelayan' : 'kampung', x, z) }
    else if (d === D.Rural) { if (q < 0.16) tryPut(pick(r, ['kampung', 'perumahan', 'kampung']), x, z) }
  }
}
