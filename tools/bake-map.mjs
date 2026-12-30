/**
 * Turns OpenStreetMap data into the compact grid maps the game ships with.
 *
 *   node tools/bake-map.mjs            bake every area from the cached download
 *   node tools/bake-map.mjs --fetch    download fresh data from the Overpass API first
 *
 * Output: src/world/maps/<area>.json. The game never contacts OpenStreetMap itself.
 * Data © OpenStreetMap contributors, available under the Open Database License.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const N = 128, M = 30 /* real metres per cell */, HERE = new URL('.', import.meta.url).pathname, CACHE = HERE + 'osm/', OUT = HERE + '../src/world/maps/'
const DX = [0, 1, 0, -1], DZ = [-1, 0, 1, 0], I = (x, z) => z * N + x, inside = (x, z) => x >= 0 && z >= 0 && x < N && z < N
const R = { Local: 1, Collector: 2, Arterial: 3, OneWay: 5 }
const D = { Suburb: 0, CBD: 1, Kampung: 3, Commercial: 4, Industrial: 5, Menteng: 8, Senayan: 9, Park: 10 }

/** `turn` rotates the map clockwise in degrees, so a diagonal main axis can run along the grid. */
const AREAS = {
  pusat: {
    lat: -6.1845, lon: 106.827, turn: 0,
    landmarks: [['monas', -6.17539, 106.82715, 5, 5, 0], ['bundaran', -6.19497, 106.82305, 3, 3, 0], ['istiqlal', -6.17015, 106.8313, 4, 4, 3], ['cathedral', -6.16915, 106.8333, 2, 2, 3]],
    villas: ['Menteng', 'Gondangdia', 'Cikini'], arena: [],
    corridor: /^Jalan (Jenderal Sudirman|Mohammad Husni Thamrin|Medan Merdeka Barat|Majapahit)$/,
    rails: [{ kind: 3, way: /Jakarta Kota–Bogor/, stops: ['Juanda', 'Gambir', 'Gondangdia', 'Cikini'] }, { kind: 3, way: /Tanah Abang–Manggarai/, stops: ['Tanah Abang', 'Karet', 'BNI City', 'Sudirman'] }],
  },
  selatan: {
    lat: -6.2262, lon: 106.8118, turn: 0,
    landmarks: [['gbk', -6.21858, 106.8026, 8, 7, 0], ['dpr', -6.2102, 106.8002, 4, 3, 0]],
    villas: ['Selong', 'Gunung', 'Rawa Barat', 'Melawai', 'Petogogan'], arena: ['Gelora'],
    corridor: /^Jalan (Jenderal Sudirman|Sisingamangaraja)$/,
    rails: [{ kind: 1, way: /MRT Jakarta/, stops: ['ASEAN Headquarters', 'Blok M BCA'] }],
  },
}

// ---------------------------------------------------------------- download
async function fetchArea(id, a) {
  const r = (N / 2) * M * 1.45 / 110600, b = `${a.lat - r},${a.lon - r},${a.lat + r},${a.lon + r}`
  const q = `[out:json][timeout:90];(way["highway"~"^(trunk|primary|secondary|tertiary|residential|unclassified|living_street)$"](${b});way["railway"~"^(rail|subway|light_rail)$"](${b});way["waterway"~"^(river|canal)$"](${b});way["natural"="water"](${b});relation["natural"="water"](${b});way["landuse"](${b});relation["landuse"](${b});way["leisure"~"^(park|garden|stadium|sports_centre|golf_course)$"](${b});relation["leisure"~"^(park|garden|stadium|sports_centre)$"](${b});relation["boundary"="administrative"]["admin_level"="7"](${b}););out geom;
(way["building"]["building:levels"](${b});way["building"]["height"](${b});nwr["amenity"~"^(place_of_worship|school|university|hospital|clinic|police|fire_station|marketplace)$"](${b});nwr["shop"="mall"](${b});nwr["tourism"="hotel"](${b});node["railway"~"^(station|halt)$"](${b}););out tags center;`
  for (const h of ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter']) {
    try { const res = await fetch(h, { method: 'POST', body: new URLSearchParams({ data: q }), headers: { 'User-Agent': 'city-map-baker/1.0' }, signal: AbortSignal.timeout(110000) }); if (!res.ok) throw new Error(`HTTP ${res.status}`); const d = await res.json(); if (d.remark) throw new Error(d.remark); mkdirSync(CACHE, { recursive: true }); writeFileSync(`${CACHE}${id}.json`, JSON.stringify(d)); console.log(id, 'downloaded', d.elements.length, 'elements'); return } catch (e) { console.warn(id, h, String(e)) }
  }
  throw new Error(`Could not download ${id}`)
}

// ---------------------------------------------------------------- helpers
/** Join ways that share an end point into long polylines. */
function chains(ways) {
  const L = ways.map((w) => w.slice()), key = (p) => p[0].toFixed(3) + ',' + p[1].toFixed(3), used = new Set(), ends = new Map(), out = []
  L.forEach((w, i) => { for (const p of [w[0], w.at(-1)]) { const k = key(p); if (ends.has(k)) ends.get(k).push(i); else ends.set(k, [i]) } })
  for (let i = 0; i < L.length; i++) {
    if (used.has(i)) continue; used.add(i); let c = L[i]
    for (const side of [0, 1]) for (;;) { const tip = side ? c[0] : c.at(-1), prev = side ? c[1] : c.at(-2), k = key(tip); let best = null, bs = 0.3; for (const j of ends.get(k) ?? []) { if (used.has(j)) continue; const w = L[j], f = key(w[0]) === k ? w : w.slice().reverse(), a = [tip[0] - prev[0], tip[1] - prev[1]], b = [f[1][0] - f[0][0], f[1][1] - f[0][1]], s = (a[0] * b[0] + a[1] * b[1]) / (Math.hypot(...a) * Math.hypot(...b) || 1); if (s > bs) { bs = s; best = [j, f] } } if (!best) break; used.add(best[0]); c = side ? best[1].slice(1).reverse().concat(c) : c.concat(best[1].slice(1)) }
    out.push(c)
  }
  return out
}
const len = (c) => { let l = 0; for (let i = 1; i < c.length; i++) l += Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1]); return l }
/** Points every quarter cell, cut where the line leaves the map. */
function pieces(c) { const out = []; let cur = []; for (let i = 0; i < c.length - 1; i++) { const [a, b] = [c[i], c[i + 1]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 4)); for (let k = 0; k < n; k++) { const p = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]; if (inside(Math.floor(p[0]), Math.floor(p[1]))) cur.push(p); else if (cur.length) { out.push(cur); cur = [] } } } if (cur.length) out.push(cur); return out.filter((p) => p.length > 5) }
function polygonCells(rings, f) { for (let z = 0; z < N; z++) { const y = z + 0.5, xs = []; for (const r of rings) for (let i = 0; i < r.length - 1; i++) { const [a, b] = [r[i], r[i + 1]]; if (a[1] > y !== b[1] > y) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])) } xs.sort((a, b) => a - b); for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k] - 0.5)); x + 0.5 < xs[k + 1] && x < N; x++) f(x, z) } }

/** Cheapest rectilinear path that hugs a real-world line, with few bends. cost(x,z,dir) may veto with Infinity. */
function hug(pts, a, b, cost, turn, reach = 4) {
  const dist = new Map(); for (const [px, pz] of pts) for (let z = Math.floor(pz - reach); z <= pz + reach; z++) for (let x = Math.floor(px - reach); x <= px + reach; x++) if (inside(x, z)) { const d = Math.hypot(x + 0.5 - px, z + 0.5 - pz), k = I(x, z); if (d <= reach + 0.5 && d < (dist.get(k) ?? 1e9)) dist.set(k, d) }
  dist.set(I(...a), 0); dist.set(I(...b), 0); const G = new Map(), from = new Map(), heap = [], put = (f, s) => { let i = heap.push([f, s]) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p } }, pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let m = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m } } return t }
  for (let d = 0; d < 4; d++) { const s = I(...a) * 4 + d; G.set(s, 0); put(0, s) } const goal = I(...b)
  while (heap.length) {
    const [f, s] = pop(), c = s >> 2, d = s & 3; if (f > G.get(s)) continue
    if (c === goal) { const out = []; let q = s; while (q !== undefined) { const k = q >> 2; if (out.at(-1) !== k) out.push(k); q = from.get(q) } return out.reverse() }
    for (let e = 0; e < 4; e++) { if (e === ((d + 2) & 3)) continue; const x = (c % N) + DX[e], z = ((c / N) | 0) + DZ[e]; if (!inside(x, z)) continue; const k = I(x, z), q = dist.get(k); if (q === undefined) continue; const g = G.get(s) + 1 + 0.55 * Math.max(0, q - 0.6) ** 1.6 + (e !== d ? turn : 0) + cost(x, z, e); if (g < (G.get(k * 4 + e) ?? 1e9)) { G.set(k * 4 + e, g); from.set(k * 4 + e, s); put(g, k * 4 + e) } }
  }
  return null
}

// ---------------------------------------------------------------- bake
function bake(id, a) {
  const E = JSON.parse(readFileSync(`${CACHE}${id}.json`)), els = E.elements, th = (a.turn * Math.PI) / 180, c = Math.cos(th), s = Math.sin(th), kx = 111320 * Math.cos((a.lat * Math.PI) / 180), kz = 110574
  const P = (la, lo) => { const e = ((lo - a.lon) * kx) / M, n = (-(la - a.lat) * kz) / M; return [N / 2 + e * c - n * s, N / 2 + e * s + n * c] }
  const line = (e) => e.geometry.filter(Boolean).map((g) => P(g.lat, g.lon)), at = (e) => (e.lat !== undefined ? P(e.lat, e.lon) : e.center ? P(e.center.lat, e.center.lon) : null)
  const rings = (e) => { if (e.geometry) return [line(e)]; const w = (e.members ?? []).filter((m) => m.geometry).map((m) => line(m)); return stitch(w) }
  const terrain = new Uint8Array(N * N), road = new Uint8Array(N * N), dir = new Uint8Array(N * N), rail = new Uint8Array(N * N), station = new Uint8Array(N * N), place = new Uint8Array(N * N), district = new Uint8Array(N * N), lot = new Uint8Array(N * N)
  const T = (e) => e.tags ?? {}

  // neighbourhoods
  const names = ['']; for (const e of els) if (T(e).boundary && T(e).name) { let k = 0; polygonCells(rings(e), (x, z) => { if (!k) { names.push(T(e).name); k = names.length - 1 } place[I(x, z)] = k }) }
  // water: mapped surfaces plus centrelines, so even narrow rivers stay continuous
  for (const e of els) if (T(e).natural === 'water' && !/fountain|pool|basin/.test(T(e).water ?? '')) { const cells = []; polygonCells(rings(e), (x, z) => cells.push(I(x, z))); if (cells.length > 5 || /river|canal/.test(T(e).water ?? '')) for (const k of cells) terrain[k] = 1 }
  const rivers = els.filter((e) => /river|canal/.test(T(e).waterway ?? '') && e.geometry && !T(e).tunnel)
  for (const w of chains(rivers.map(line))) if (len(w) > 14) for (const p of pieces(w)) { const A = p[0].map(Math.floor), B = p.at(-1).map(Math.floor), path = hug(p, A, B, (x, z) => (terrain[I(x, z)] ? -0.6 : 0), 0.4, 3); for (const k of path ?? []) terrain[k] = 1 }

  // landmark lots, on their true centres
  const lots = a.landmarks.map(([def, la, lo, w, h, rot]) => { const [x, z] = P(la, lo), W = rot & 1 ? h : w, H = rot & 1 ? w : h; return { def, w: W, h: H, rot, x: Math.max(1, Math.min(N - W - 1, Math.round(x - W / 2))), z: Math.max(1, Math.min(N - H - 1, Math.round(z - H / 2))) } })
  for (const l of lots) for (let z = 0; z < l.h; z++) for (let x = 0; x < l.w; x++) { lot[I(l.x + x, l.z + z)] = 1; terrain[I(l.x + x, l.z + z)] = 0 }
  const hi = lots.find((l) => l.def === 'bundaran')

  // open space and land use
  const green = new Uint8Array(N * N), use = new Uint8Array(N * N)
  for (const e of els) { const t = T(e), g = /^(park|garden|golf_course)$/.test(t.leisure ?? '') || /^(grass|forest|recreation_ground|cemetery|meadow|greenery|village_green)$/.test(t.landuse ?? ''), u = /^(commercial|retail)$/.test(t.landuse ?? '') ? 1 : t.landuse === 'industrial' ? 2 : 0; if (g || u) polygonCells(rings(e), (x, z) => { if (g) green[I(x, z)] = 1; else use[I(x, z)] = u }) }

  // roads, most important first; the second carriageway of a divided road falls onto the first
  const sideRoad = (x, z, d) => { let n = 0; for (const q of [(d + 1) & 3, (d + 3) & 3]) { const u = x + DX[q], v = z + DZ[q]; if (inside(u, v) && road[I(u, v)]) n++ } return n }
  const snap = (p, far) => { const x = Math.floor(p[0]), z = Math.floor(p[1]); let b = [x, z], bd = far; for (let v = z - 2; v <= z + 2; v++) for (let u = x - 2; u <= x + 2; u++) if (inside(u, v) && road[I(u, v)]) { const d = Math.hypot(u + 0.5 - p[0], v + 0.5 - p[1]); if (d < bd) { bd = d; b = [u, v] } } return b }
  const corridor = new Set(), byName = new Map()
  const covered = (set, pts) => { if (!set || !pts.length) return false; let n = 0; for (const [px, pz] of pts) { let hit = 0; for (let z = Math.floor(pz) - 3; z <= pz + 3 && !hit; z++) for (let x = Math.floor(px) - 3; x <= px + 3; x++) if (inside(x, z) && set.has(I(x, z)) && Math.hypot(x + 0.5 - px, z + 0.5 - pz) < 3) { hit = 1; break } n += hit } return n / pts.length > 0.85 }
  const lay = (cls, type, min, seg, turn, far) => {
    const g = new Map(); for (const e of els) if (cls.includes(T(e).highway) && e.geometry && !T(e).tunnel) { const k = T(e).name ?? '?'; if (g.has(k)) g.get(k).push(line(e)); else g.set(k, [line(e)]) }
    const all = [...g].flatMap(([name, w]) => chains(w).map((q) => ({ name, q, l: len(q) }))).filter((q) => q.l >= min).sort((p, q) => q.l - p.l)
    for (const { name, q } of all) for (const p of pieces(q)) {
      const n = Math.max(1, Math.round(p.length / 4 / seg)); let A = snap(p[0], far)
      for (let k = 1; k <= n; k++) {
        const from = Math.floor(((k - 1) * (p.length - 1)) / n), to = Math.floor((k * (p.length - 1)) / n), B = snap(p[to], far), sub = p.slice(Math.max(0, from - 4), to + 4)
        if (type >= R.Collector && covered(byName.get(name), p.slice(from, to))) { A = B; continue }
        const path = hug(sub, A, B, (x, z, d) => { const i = I(x, z); if (lot[i]) return 60; if (road[i]) return -0.7; return (terrain[i] ? (type === R.Local ? 40 : 3) : 0) + sideRoad(x, z, d) * (type === R.Local ? 5 : 3.2) }, turn); A = B; if (!path) continue
        if (type === R.Local) { const fresh = path.filter((i) => !road[i]); if (!fresh.length || path.some((i) => terrain[i] || lot[i])) continue; let bad = 0; for (const i of fresh) { const x = i % N, z = (i / N) | 0; let v = 0; for (let e = 0; e < 4; e++) { const u = x + DX[e], w = z + DZ[e]; if (inside(u, w) && road[I(u, w)] && !path.includes(I(u, w))) v = 1 } bad += v } if (bad > Math.max(2, fresh.length * 0.34)) continue; if (fresh.filter((i) => green[i]).length > fresh.length * 0.5) continue }
        for (const i of path) { if (lot[i]) continue; if (type > road[i]) road[i] = type; if (a.corridor.test(name)) corridor.add(i); if (type >= 2) (byName.get(name) ?? byName.set(name, new Set()).get(name)).add(i) }
      }
    }
  }
  lay(['trunk', 'primary'], R.Arterial, 5, 22, 3.2, 1.9); lay(['secondary'], R.Collector, 5, 18, 2.4, 1.7); lay(['tertiary'], R.Collector, 5, 16, 2, 1.6); lay(['residential', 'unclassified'], R.Local, 4, 14, 1.4, 1.3); lay(['living_street'], R.Local, 5, 12, 1.4, 1.3)

  // the roundabout: a one-way ring around the monument, clockwise because traffic keeps left
  if (hi) { const x0 = hi.x - 1, z0 = hi.z - 1, x1 = hi.x + 3, z1 = hi.z + 3; for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const e = x === x0 || x === x1 || z === z0 || z === z1; terrain[I(x, z)] = 0; road[I(x, z)] = e ? R.OneWay : 0; if (e) dir[I(x, z)] = z === z0 && x < x1 ? 2 : x === x1 && z < z1 ? 3 : z === z1 && x > x0 ? 4 : 1; corridor.delete(I(x, z)) } }

  // junctions that rounding pulled apart: join main-road stubs, and pieces of the busway corridor, to what they just missed
  const bridge = (from, goal, reach, type, mark) => { const prev = new Map([[from, -1]]), q = [[from, 0]]; for (const [c, n] of q) { if (n && goal(c)) { for (let k = prev.get(c); k !== -1; k = prev.get(k)) { if (road[k] < type) road[k] = type; if (mark) corridor.add(k) } if (mark) { corridor.add(c); if (road[c] < type) road[c] = type } return true } if (n < reach) for (let d = 0; d < 4; d++) { const x = (c % N) + DX[d], z = ((c / N) | 0) + DZ[d], k = I(x, z); if (inside(x, z) && !prev.has(k) && !lot[k] && road[k] !== R.OneWay) { prev.set(k, c); q.push([k, n + 1]) } } } return false }
  const parts = () => { const id = new Map(); let n = 0; for (const s of corridor) { if (id.has(s) || road[s] !== R.Arterial) continue; const q = [s]; id.set(s, n); for (const c of q) for (let d = 0; d < 4; d++) { const x = (c % N) + DX[d], z = ((c / N) | 0) + DZ[d], k = I(x, z); if (inside(x, z) && corridor.has(k) && road[k] === R.Arterial && !id.has(k)) { id.set(k, n); q.push(k) } } n++ } return id }
  for (let k = 0; k < 40; k++) { const id = parts(); let done = false; for (let reach = 2; reach <= 4 && !done; reach++) for (const [c, n] of id) if (bridge(c, (g) => id.has(g) && id.get(g) !== n, reach, R.Arterial, true)) { done = true; break } if (!done) break }
  for (let i = 0; i < N * N; i++) { const x = i % N, z = (i / N) | 0; if (road[i] < R.Collector || road[i] === R.OneWay || x < 2 || z < 2 || x > N - 3 || z > N - 3) continue; const near = new Set([i]); for (let d = 0; d < 4; d++) if (road[I(x + DX[d], z + DZ[d])]) near.add(I(x + DX[d], z + DZ[d])); if (near.size !== 2) continue
    const own = new Set([i]); let front = [i]; for (let h = 0; h < 9; h++) { const nx = []; for (const c of front) for (let d = 0; d < 4; d++) { const a = (c % N) + DX[d], b = ((c / N) | 0) + DZ[d]; if (inside(a, b) && road[I(a, b)] >= R.Collector && !own.has(I(a, b))) { own.add(I(a, b)); nx.push(I(a, b)) } } front = nx }
    bridge(i, (g) => road[g] >= R.Collector && !own.has(g), 4, road[i], false) }

  // alleys the map lacks at this scale: no built-up lot should be more than two cells from a street
  for (let guard = 0; guard < 900; guard++) {
    const ds = new Int16Array(N * N).fill(99), q = []; for (let i = 0; i < N * N; i++) if (road[i]) { ds[i] = 0; q.push(i) } for (let h = 0; h < q.length; h++) { const i = q[h]; for (let d = 0; d < 4; d++) { const x = (i % N) + DX[d], z = ((i / N) | 0) + DZ[d]; if (inside(x, z) && ds[I(x, z)] > ds[i] + 1) { ds[I(x, z)] = ds[i] + 1; q.push(I(x, z)) } } }
    let best = null; for (let i = 0; i < N * N; i++) { const x = i % N, z = (i / N) | 0; if (ds[i] < 3 || i in skip(guard) || dead[i] || green[i] || terrain[i] || lot[i] || x < 2 || z < 2 || x > N - 3 || z > N - 3) continue; if (!best || ds[i] > ds[best]) best = i } if (best === null) break; const lawn = (x, z) => green[I(x, z)] && green[I(Math.max(0, x - 2), z)] && green[I(Math.min(N - 1, x + 2), z)]
    let run = null; for (const v of [0, 1]) { const cells = [best]; let ends = 0; for (const e of v ? [0, 2] : [1, 3]) { let x = best % N, z = (best / N) | 0; for (let k = 0; k < 16; k++) { x += DX[e]; z += DZ[e]; if (!inside(x, z) || terrain[I(x, z)] || lot[I(x, z)] || lawn(x, z)) break; if (road[I(x, z)]) { ends++; break } cells.push(I(x, z)) } } if (ends && (!run || ends > run.ends || (ends === run.ends && cells.length < run.cells.length))) run = { cells, ends } }
    if (!run) { dead[best] = 1; continue } for (const i of run.cells) road[i] = R.Local; dead[best] = 1
  }
  dead.fill(0)

  // Merdeka Square is one open park; every other landmark gets a street around its lot, tied into the network
  const mo = lots.find((l) => l.def === 'monas'), square = (x, z) => mo && x >= mo.x - 12 && x < mo.x + mo.w + 8 && z >= mo.z - 11 && z < mo.z + mo.h + 14
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) if (square(x, z) && road[I(x, z)] < R.Collector) { road[I(x, z)] = 0; terrain[I(x, z)] = 0; green[I(x, z)] = 1 }
  for (const l of lots) if (l.def !== 'monas' && l.def !== 'bundaran') {
    const edge = []; for (let z = -1; z <= l.h; z++) for (let x = -1; x <= l.w; x++) if ((z < 0 || x < 0 || z === l.h || x === l.w) && inside(l.x + x, l.z + z)) edge.push([l.x + x, l.z + z])
    let best = null; for (const [ex, ez] of edge) for (let d = 0; d < 4; d++) { const cells = []; let x = ex, z = ez; for (let k = 0; k < 30; k++) { x += DX[d]; z += DZ[d]; if (!inside(x, z) || lot[I(x, z)] || edge.some((q) => q[0] === x && q[1] === z)) break; if (road[I(x, z)] >= R.Collector) { if (!best || cells.length < best.length) best = cells; break } cells.push(I(x, z)) } }
    for (const [x, z] of edge) if (!road[I(x, z)]) { road[I(x, z)] = R.Local; terrain[I(x, z)] = 0 } for (const i of best ?? []) if (!road[i]) road[i] = terrain[i] ? R.Collector : R.Local
  }

  // elevated rail on its real alignment
  for (const l of a.rails) {
    const w = els.filter((e) => l.way.test(T(e).name ?? '') && T(e).railway && e.geometry && !(T(e).tunnel && l.kind === 1)).map(line), best = chains(w).flatMap(pieces).sort((p, q) => q.length - p.length)[0]; if (!best) { console.log(id, 'no track for', l.way); continue }
    const path = hug(best, best[0].map(Math.floor), best.at(-1).map(Math.floor), (x, z) => (lot[I(x, z)] ? 80 : rail[I(x, z)] ? 50 : 0), 4, 4) ?? []; let n = 0; if (path.some((i) => rail[i])) { console.log(id, 'track conflict', l.way); continue } for (const i of path) rail[i] = l.kind
    for (const name of l.stops) { const e = els.find((e) => /station|halt/.test(T(e).railway ?? '') && T(e).name === name); if (!e) continue; const p = at(e); let b = -1, bd = 7; for (let k = 1; k < path.length - 1; k++) { if (path[k + 1] - path[k] !== path[k] - path[k - 1] || station[path[k]]) continue; const d = Math.hypot((path[k] % N) + 0.5 - p[0], ((path[k] / N) | 0) + 0.5 - p[1]); if (d < bd) { bd = d; b = path[k] } } if (b >= 0) { station[b] = 2; n++ } } console.log(id, 'rail', l.way.source, path.length, 'cells', n, 'stations')
  }

  // character of each block
  const tall = new Float32Array(N * N), lanes = new Float32Array(N * N); const blur = (f, r) => { const o = new Float32Array(N * N); for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { let v = 0; for (let q = -r; q <= r; q++) for (let p = -r; p <= r; p++) if (inside(x + p, z + q)) v += f[I(x + p, z + q)]; o[I(x, z)] = v } return o }
  const lv = (t) => { const v = parseFloat(t['building:levels'] ?? ''); return v > 0 ? v : (parseFloat(t.height ?? '') || 0) / 3.6 }
  for (const e of els) { const t = T(e), p = at(e); if (p && t.building && inside(...p.map(Math.floor)) && lv(t) >= 14) tall[I(...p.map(Math.floor))] += lv(t) / 25; if (t.highway === 'living_street' && e.geometry) for (const q of pieces(line(e))) for (const u of q) lanes[I(...u.map(Math.floor))] += 0.25 }
  const tl = blur(tall, 3), ln = blur(lanes, 3), is = (i, l) => l.includes(names[place[i]])
  for (let i = 0; i < N * N; i++) district[i] = green[i] || square(i % N, (i / N) | 0) ? D.Park : is(i, a.arena) ? D.Senayan : tl[i] > 2.2 ? D.CBD : is(i, a.villas) ? (use[i] === 1 ? D.Commercial : D.Menteng) : use[i] === 2 ? D.Industrial : use[i] === 1 ? D.Commercial : ln[i] > 15 ? D.Kampung : D.Suburb

  // real places become buildings of the matching kind, tallest and most important first
  const pois = [], near = (def, x, z, r) => pois.some((p) => (def === null || p[0] === def) && Math.abs(p[1] - x) + Math.abs(p[2] - z) < r), add = (def, e, r, all = 0) => { const p = at(e); if (!p) return; const x = Math.floor(p[0]), z = Math.floor(p[1]); if (!inside(x, z) || near(def, x, z, r) || (all && near(null, x, z, all))) return; pois.push([def, x, z, T(e).name ?? '']) }
  const B = els.map((e) => [e, T(e)]).filter(([e]) => at(e)), pick = (f) => B.filter(([, t]) => f(t))
  for (const [e] of pick((t) => t.amenity === 'hospital' && t.name)) add('hospital', e, 14); for (const [e] of pick((t) => t.shop === 'mall' && t.name)) add('mall', e, 6); for (const [e] of pick((t) => t.amenity === 'university' && t.name)) add('university', e, 20)
  for (const [e, t] of pick((t) => t.building && lv(t) >= 9).sort((p, q) => lv(q[1]) - lv(p[1]))) { const v = lv(t), k = t.building; add(/apart|resid/.test(k) || /partemen|esidence/.test(t.name ?? '') ? (/usun/.test(t.name ?? '') ? 'rusun' : 'apartment') : /hotel/.test(k) || t.tourism === 'hotel' ? 'hotel' : v >= 24 ? 'tower' : 'officeL', e, 1, 2) }
  for (const [e] of pick((t) => t.tourism === 'hotel' && t.name)) add('hotel', e, 5, 2)
  for (const [def, r, f] of [['fire', 10, (t) => t.amenity === 'fire_station'], ['police', 9, (t) => t.amenity === 'police'], ['school', 7, (t) => t.amenity === 'school' && t.name], ['puskesmas', 8, (t) => t.amenity === 'clinic' && t.name], ['pasar', 8, (t) => t.amenity === 'marketplace'], ['musholla', 6, (t) => t.amenity === 'place_of_worship' && t.religion === 'muslim' && !/stiqlal/.test(t.name ?? '')]]) for (const [e] of pick(f)) add(def, e, r)

  const b64 = (v) => Buffer.from(v).toString('base64'), pack = (v) => { const o = []; for (let i = 0; i < v.length;) { let n = 1; while (n < 255 && i + n < v.length && v[i + n] === v[i]) n++; o.push(n, v[i]); i += n } return b64(o) }
  const used = [...new Set(place)].sort((p, q) => p - q), nm = used.map((k) => names[k]); for (let i = 0; i < N * N; i++) place[i] = used.indexOf(place[i])
  const cor = new Uint8Array(N * N); for (const i of corridor) if (road[i] === R.Arterial) cor[i] = 1
  mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}${id}.json`, JSON.stringify({ source: `© OpenStreetMap contributors (ODbL), ${E.osm3s.timestamp_osm_base.slice(0, 10)}`, metres: M, turn: a.turn, names: nm, terrain: pack(terrain), road: pack(road), dir: pack(dir), rail: pack(rail), station: pack(station), district: pack(district), place: pack(place), corridor: pack(cor), lots: lots.map((l) => [l.def, l.x, l.z, l.rot]), pois }))
  const cnt = (v, f) => v.reduce((q, x) => q + (f(x) ? 1 : 0), 0); { const n = parts(), sz = {}; for (const v of n.values()) sz[v] = (sz[v] ?? 0) + 1; console.log(id, 'corridor pieces', Object.values(sz).join(' ')) }
  console.log(id, { arterial: cnt(road, (x) => x === 3), collector: cnt(road, (x) => x === 2), local: cnt(road, (x) => x === 1), water: cnt(terrain, (x) => x), pois: pois.length, places: nm.length, corridor: cnt(cor, (x) => x), lots: lots.map((l) => `${l.def}@${l.x},${l.z}`).join(' ') })
  if (process.argv.includes('--preview')) preview(id, { terrain, road, rail, station, district, lot, cor, pois }, els.filter((e) => /trunk|primary|secondary|tertiary/.test(T(e).highway ?? '') && e.geometry).map(line))
}
const dead = new Uint8Array(N * N), skip = () => ({})
/** Assemble relation members into closed rings. */
function stitch(w) { const out = [], L = w.map((q) => q.slice()), eq = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.01; while (L.length) { let c = L.pop(); for (let go = true; go && !eq(c[0], c.at(-1));) { go = false; for (let i = 0; i < L.length; i++) { const q = L[i]; if (eq(c.at(-1), q[0])) c = c.concat(q.slice(1)); else if (eq(c.at(-1), q.at(-1))) c = c.concat(q.slice(0, -1).reverse()); else continue; L.splice(i, 1); go = true; break } } if (c.length > 3) { if (!eq(c[0], c.at(-1))) c.push(c[0]); out.push(c) } } return out }
/** SVG with the grid on the left and the same grid under the true road lines on the right. */
function preview(id, m, lines) {
  const S = 7, col = ['#d9d2c0', '#9fb3d9', '', '#e0b99a', '#e8d58a', '#b9a3c9', '', '', '#c5d9a8', '#a9d6c9', '#7fb069'], rc = ['', '#fff', '#ffd97a', '#ff8a3a', '', '#e33']; let g = ''
  for (let i = 0; i < N * N; i++) { const x = (i % N) * S, z = ((i / N) | 0) * S; g += `<rect x="${x}" y="${z}" width="${S}" height="${S}" fill="${m.road[i] ? rc[m.road[i]] : m.lot[i] ? '#111' : m.terrain[i] ? '#3f7fc4' : col[m.district[i]]}"/>`; if (m.rail[i]) g += `<circle cx="${x + S / 2}" cy="${z + S / 2}" r="${m.station[i] ? 5 : 1.8}" fill="${m.station[i] ? '#d0f' : '#408'}"/>` }
  const W = N * S; writeFileSync(`${process.env.PREVIEW ?? '/tmp'}/${id}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" width="${W * 2 + 10}" height="${W}"><g>${g}</g><g transform="translate(${W + 10},0)"><g opacity=".45">${g}</g>${lines.map((l) => `<polyline fill="none" stroke="#000" stroke-width="1.6" points="${l.map((p) => p.map((v) => (v * S).toFixed(1)).join()).join(' ')}"/>`).join('')}</g></svg>`)
}

await Promise.all(Object.entries(AREAS).map(([id, a]) => (process.argv.includes('--fetch') || !existsSync(`${CACHE}${id}.json`) ? fetchArea(id, a) : null)))
for (const [id, a] of Object.entries(AREAS)) { if (process.env.TURN && id === 'selatan') a.turn = +process.env.TURN; dead.fill(0); bake(id, a) }
