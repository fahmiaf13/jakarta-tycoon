/**
 * Bakes the true-to-life Jakarta Selatan: every street, flyover, building footprint, park and tree site
 * from OpenStreetMap, plus the simulation grid that rides on those streets.
 *
 *   node tools/bake-real.mjs           from the download cached in tools/osm/real
 *   node tools/bake-real.mjs --fetch   download first
 *
 * One grid cell is 30 m of the real city and 20 world units, so the whole area is drawn at 2/3 scale.
 * Data © OpenStreetMap contributors, Open Database License.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const N = 128, M = 30, K = 20 / M /* world units per real metre */, HERE = new URL('.', import.meta.url).pathname, CACHE = HERE + 'osm/real/', LAT = -6.22946, LON = 106.8118
const DX = [0, 1, 0, -1], DZ = [-1, 0, 1, 0], I = (x, z) => z * N + x, inside = (x, z) => x >= 0 && z >= 0 && x < N && z < N
const D = { Suburb: 0, CBD: 1, Kampung: 3, Commercial: 4, Menteng: 8, Senayan: 9, Park: 10 }, R = { Local: 1, Collector: 2, Arterial: 3 }
const kx = 111320 * Math.cos((LAT * Math.PI) / 180), kz = 110574

// ---- download
const a = 1920 / kz + 0.0006, b = 1920 / kx + 0.0006, BOX = `${LAT - a},${LON - b},${LAT + a},${LON + b}`
const Q = { bld: `(way["building"](${BOX});relation["building"](${BOX}););`, road: `(way["highway"](${BOX});way["railway"](${BOX}););`, land: `(way["leisure"](${BOX});relation["leisure"](${BOX});way["natural"](${BOX});relation["natural"](${BOX});way["landuse"](${BOX});way["amenity"="parking"](${BOX});way["building:part"](${BOX});node["natural"="tree"](${BOX});way["man_made"](${BOX}););`,
  misc: `(way["waterway"](${BOX});relation["boundary"="administrative"]["admin_level"="7"](${BOX});nwr["amenity"](${BOX});nwr["shop"="mall"](${BOX});nwr["tourism"="hotel"](${BOX});node["railway"="station"](${BOX}););` }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
for (const k in Q) if (process.argv.includes('--fetch') || !existsSync(`${CACHE}${k}.json`)) for (let t = 0; ; t++) {
  const res = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: new URLSearchParams({ data: `[out:json][timeout:100];${Q[k]}out geom;` }), headers: { 'User-Agent': 'city-map-baker/1.0' } }).catch((e) => ({ ok: false, status: String(e) }))
  if (res.ok) { mkdirSync(CACHE, { recursive: true }); writeFileSync(`${CACHE}${k}.json`, await res.text()); console.log('downloaded', k); break }
  if (t > 7) throw new Error(`Overpass: ${res.status}`); await wait(8000)
}
const load = (k) => JSON.parse(readFileSync(`${CACHE}${k}.json`)), ROADS = load('road').elements, BLD = load('bld').elements, LAND = load('land').elements, MISC = load('misc'), T = (e) => e.tags ?? {}

// ---- geometry helpers; everything below is in cells (1 = 30 m), y down = south
const P = (g) => [N / 2 + ((g.lon - LON) * kx) / M, N / 2 - ((g.lat - LAT) * kz) / M], line = (e) => e.geometry.filter(Boolean).map(P), key = (p) => p[0].toFixed(3) + ',' + p[1].toFixed(3)
const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]), len = (c) => { let l = 0; for (let i = 1; i < c.length; i++) l += dist(c[i], c[i - 1]); return l }
const mean = (c) => { let x = 0, z = 0, A = 0; for (let i = 0; i < c.length; i++) { const p = c[i], q = c[(i + 1) % c.length], f = p[0] * q[1] - q[0] * p[1]; A += f; x += (p[0] + q[0]) * f; z += (p[1] + q[1]) * f } return Math.abs(A) < 1e-9 ? c[0] : [x / (3 * A), z / (3 * A)] }
const area = (c) => { let A = 0; for (let i = 0; i < c.length; i++) { const p = c[i], q = c[(i + 1) % c.length]; A += p[0] * q[1] - q[0] * p[1] } return A / 2 }
const within = (p, c) => { let r = false; for (let i = 0, j = c.length - 1; i < c.length; j = i++) if (c[i][1] > p[1] !== c[j][1] > p[1] && p[0] < ((c[j][0] - c[i][0]) * (p[1] - c[i][1])) / (c[j][1] - c[i][1]) + c[i][0]) r = !r; return r }
const dense = (c, n = 6) => { const o = []; for (let i = 0; i < c.length - 1; i++) { const k = Math.max(1, Math.ceil(dist(c[i], c[i + 1]) * n)); for (let q = 0; q < k; q++) o.push([c[i][0] + ((c[i + 1][0] - c[i][0]) * q) / k, c[i][1] + ((c[i + 1][1] - c[i][1]) * q) / k]) } o.push(c.at(-1)); return o }
function chains(ways) {
  const used = new Set(), ends = new Map(), out = []
  ways.forEach((w, i) => { for (const p of [w[0], w.at(-1)]) { const k = key(p); if (ends.has(k)) ends.get(k).push(i); else ends.set(k, [i]) } })
  for (let i = 0; i < ways.length; i++) { if (used.has(i)) continue; used.add(i); let c = ways[i].slice()
    for (const side of [0, 1]) for (;;) { const tip = side ? c[0] : c.at(-1), prev = side ? c[1] : c.at(-2), k = key(tip); let best = null, bs = 0.3; for (const j of ends.get(k) ?? []) { if (used.has(j)) continue; const w = ways[j], f = key(w[0]) === k ? w : w.slice().reverse(), u = [tip[0] - prev[0], tip[1] - prev[1]], v = [f[1][0] - f[0][0], f[1][1] - f[0][1]], s = (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v) || 1); if (s > bs) { bs = s; best = [j, f] } } if (!best) break; used.add(best[0]); c = side ? best[1].slice(1).reverse().concat(c) : c.concat(best[1].slice(1)) }
    out.push(c) }
  return out
}
function stitch(w) { const out = [], L = w.map((q) => q.slice()), eq = (p, q) => dist(p, q) < 0.01; while (L.length) { let c = L.pop(); for (let go = true; go && !eq(c[0], c.at(-1));) { go = false; for (let i = 0; i < L.length; i++) { const q = L[i]; if (eq(c.at(-1), q[0])) c = c.concat(q.slice(1)); else if (eq(c.at(-1), q.at(-1))) c = c.concat(q.slice(0, -1).reverse()); else continue; L.splice(i, 1); go = true; break } } if (c.length > 3) out.push(c) } return out }
const rings = (e) => (e.geometry ? [line(e)] : stitch((e.members ?? []).filter((m) => m.geometry && m.role !== 'inner').map(line)))
const fillPoly = (c, f, n = N) => { const s = n / N; for (let z = 0; z < n; z++) { const y = (z + 0.5) / s, xs = []; for (let i = 0; i < c.length; i++) { const p = c[i], q = c[(i + 1) % c.length]; if (p[1] > y !== q[1] > y) xs.push(p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0])) } xs.sort((p, q) => p - q); for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k] * s - 0.5)); (x + 0.5) / s < xs[k + 1] && x < n; x++) f(x, z) } }
const num = (v) => { const q = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(q) ? q : 0 }
const rnd = (() => { let s = 7919; return () => { s = (s * 16807) % 2147483647; return s / 2147483647 } })()

// ---- ribbons: every carriageway exactly where it lies
const CLS = { motorway: 7, trunk: 6, primary: 5, secondary: 4, tertiary: 3, unclassified: 2, residential: 2, living_street: 1, service: 0, busway: 8, footway: 9, pedestrian: 9, path: 9, cycleway: 9 }
const ways = []
for (const e of ROADS) {
  const t = T(e), h = t.highway?.replace('_link', ''), c = CLS[h]; if (c === undefined || !e.geometry || t.tunnel === 'yes' || t.tunnel === 'building_passage' || num(t.layer) < 0 || t.indoor === 'yes' || (c === 9 && t.bridge) || t.area === 'yes') continue
  const one = t.oneway === 'yes' || h === 'motorway' || t.junction === 'roundabout', link = /_link$/.test(t.highway); let lanes = num(t.lanes) || (c >= 6 ? 3 : c === 5 ? (one ? 3 : 4) : c === 4 ? (one ? 2 : 4) : 2); if (link) lanes = num(t.lanes) || 1; if (c < 2) lanes = c === 1 ? 1 : Math.min(2, lanes); if (c >= 8) lanes = 1
  let w = lanes * (c >= 5 ? 3.3 : 3); if (c === 2) w = Math.max(5, Math.min(8, num(t.width) || 5.5)); if (c === 1) w = 3.6; if (c === 0) w = t.service === 'parking_aisle' ? 4.5 : 4; if (c === 8) w = 3.8; if (c === 9) w = h === 'pedestrian' ? 4 : 2
  ways.push({ id: e.id, name: t.name ?? '', c, link, one, lanes: Math.min(8, lanes), w: w / M, pts: line(e), layer: num(t.layer) || (t.bridge ? 1 : 0), bridge: !!t.bridge, h: null })
}
// heights: bridges that pass over another street rise, and their approaches ramp down at 6 %
const cross = (p, q, r, s) => { const d = (q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0]); if (Math.abs(d) < 1e-9) return false; const u = ((r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0])) / d, v = ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / d; return u > 0.001 && u < 0.999 && v > 0.001 && v < 0.999 }
for (const w of ways) if (w.bridge) { w.over = false; for (const o of ways) { if (o === w || o.c === 9 || o.layer >= w.layer) continue; for (let i = 1; i < w.pts.length && !w.over; i++) for (let j = 1; j < o.pts.length; j++) if (cross(w.pts[i - 1], w.pts[i], o.pts[j - 1], o.pts[j])) { w.over = true; break } if (w.over) break } }
// a bridge is often mapped in several pieces: neighbours of an overpass on the same layer rise with it
for (let go = true; go;) { go = false; const hot = new Set(ways.filter((w) => w.over).flatMap((w) => [key(w.pts[0]) + w.layer, key(w.pts.at(-1)) + w.layer])); for (const w of ways) if (w.bridge && !w.over && (hot.has(key(w.pts[0]) + w.layer) || hot.has(key(w.pts.at(-1)) + w.layer))) { w.over = true; go = true } }
const LIFT = (6.9 * K) / 20 /* cells of rise per layer, in horizontal cell units */, SLOPE = 0.06, H = new Map(), G = new Map()
for (const w of ways) if (w.c >= 2 && w.c <= 8) for (let i = 1; i < w.pts.length; i++) { const p = key(w.pts[i - 1]), q = key(w.pts[i]), d = dist(w.pts[i - 1], w.pts[i]); if (!G.has(p)) G.set(p, []); if (!G.has(q)) G.set(q, []); G.get(p).push([q, d]); G.get(q).push([p, d]) }
{ const q = []; for (const w of ways) if (w.over) w.pts.forEach((p, i) => { const k = key(p), v = w.layer * LIFT; if (w.pts.length > 2 && (i === 0 || i === w.pts.length - 1)) return; if (v > (H.get(k) ?? 0)) { H.set(k, v); q.push(k) } })
  for (let h = 0; h < q.length; h++) for (const [n, d] of G.get(q[h]) ?? []) { const v = H.get(q[h]) - d * SLOPE; if (v > (H.get(n) ?? 0) + 1e-6) { H.set(n, v); q.push(n) } } }
for (const w of ways) w.h = w.pts.map((p) => H.get(key(p)) ?? 0)

// ---- simulation grid
const terrain = new Uint8Array(N * N), road = new Uint8Array(N * N), link = new Uint8Array(N * N), px = new Float32Array(N * N), pz = new Float32Array(N * N), ph = new Float32Array(N * N), sep = new Float32Array(N * N), cw = new Float32Array(N * N), place = new Uint8Array(N * N), district = new Uint8Array(N * N), lot = new Uint8Array(N * N), corridor = new Set()
for (let i = 0; i < N * N; i++) { px[i] = (i % N) + 0.5; pz[i] = ((i / N) | 0) + 0.5 }
const names = ['']; for (const e of MISC.elements) if (T(e).boundary) for (const c of rings(e)) { names.push(T(e).name); fillPoly(c, (x, z) => { place[I(x, z)] = names.length - 1 }) }
const GBK = P({ lat: -6.21858, lon: 106.8026 }), gx = Math.round(GBK[0] - 3.5), gz = Math.round(GBK[1] - 4); for (let z = 0; z < 8; z++) for (let x = 0; x < 7; x++) lot[I(gx + x, gz + z)] = 1

const cellKey = new Map()
/** Cheapest 4-connected cell path that stays on a real line. */
function hug(pts, A, B, cost) {
  const near = new Map(); for (const [x0, z0] of pts) for (let z = Math.floor(z0) - 2; z <= z0 + 2; z++) for (let x = Math.floor(x0) - 2; x <= x0 + 2; x++) if (inside(x, z)) { const d = Math.hypot(x + 0.5 - x0, z + 0.5 - z0), k = I(x, z); if (d < (near.get(k) ?? 2.4)) near.set(k, d) } near.set(A, 0); near.set(B, 0)
  const g = new Map([[A, 0]]), from = new Map(), open = [[0, A]], done = new Set()
  while (open.length) { let m = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[m][0]) m = i; const [f, c] = open[m]; open[m] = open.at(-1); open.pop(); if (done.has(c)) continue; done.add(c); if (c === B) { const o = [c]; let k = c; while (from.has(k)) { k = from.get(k); o.push(k) } return o.reverse() }
    for (let d = 0; d < 4; d++) { const x = (c % N) + DX[d], z = ((c / N) | 0) + DZ[d]; if (!inside(x, z)) continue; const k = I(x, z), q = near.get(k); if (q === undefined || done.has(k)) continue; const v = f + 1 + 2.2 * q * q + (k === B ? 0 : cost(k)); if (v < (g.get(k) ?? 1e9)) { g.set(k, v); from.set(k, c); open.push([v, k]) } } }
  return null
}
const dirOf = (a0, b0) => { const dx = (b0 % N) - (a0 % N), dz = ((b0 / N) | 0) - ((a0 / N) | 0); return dx === 1 ? 1 : dx === -1 ? 3 : dz === 1 ? 2 : 0 }
/** Lay one stretch: cells take the class, sit on the line, and link only along it. */
function lay(pts, hs, A, B, type, s, c, corr) {
  if (A === B) return true; const D0 = pts, path = hug(D0, A, B, (k) => (lot[k] ? 80 : road[k] ? (type >= 2 ? 1.2 : 2.6) : 0)); if (!path) return false
  let at = 0; path.forEach((k, n) => {
    const fresh = !road[k]; if (n && n < path.length - 1 || fresh) { // project onto the line, always moving forward
      let bi = at, bd = 1e9; const lim = Math.min(D0.length - 1, at + 24); for (let i = at; i <= lim; i++) { const d = Math.hypot(D0[i][0] - (k % N) - 0.5, D0[i][1] - ((k / N) | 0) - 0.5); if (d < bd) { bd = d; bi = i } } at = bi; if (fresh) { px[k] = D0[bi][0]; pz[k] = D0[bi][1]; ph[k] = hs[bi] } }
    if (type > road[k] || fresh) { road[k] = type; sep[k] = s; cw[k] = c } if (corr) corridor.add(k)
    if (n) { const d = dirOf(path[n - 1], k); link[path[n - 1]] |= 1 << d; link[k] |= 1 << ((d + 2) & 3) }
  }); return true
}
const cellAt = (p) => { const x = Math.floor(p[0]), z = Math.floor(p[1]); return inside(x, z) ? I(x, z) : -1 }
const withH = (w) => { const o = [], hs = []; for (let i = 0; i < w.pts.length - 1; i++) { const k = Math.max(1, Math.ceil(dist(w.pts[i], w.pts[i + 1]) * 6)); for (let q = 0; q < k; q++) { const f = q / k; o.push([w.pts[i][0] + (w.pts[i + 1][0] - w.pts[i][0]) * f, w.pts[i][1] + (w.pts[i + 1][1] - w.pts[i][1]) * f]); hs.push(w.h[i] + (w.h[i + 1] - w.h[i]) * f) } } o.push(w.pts.at(-1)); hs.push(w.h.at(-1)); return [o, hs] }
const typeOf = (c) => (c >= 5 ? R.Arterial : c >= 3 ? R.Collector : R.Local), CORR = /^Jalan (Jenderal Sudirman|Sisingamangaraja|Panglima Polim Raya)$/

// divided roads first: one row of cells down the middle of the two carriageways
const twin = ways.filter((w) => w.one && !w.link && w.c >= 3 && w.c <= 6 && w.name), byName = new Map(); for (const w of twin) { if (!byName.has(w.name)) byName.set(w.name, []); byName.get(w.name).push(w) }
const mids = []
for (const [name, ws] of byName) {
  const heights = new Map(); for (const w of ws) w.pts.forEach((p, i) => heights.set(key(p), w.h[i])); const cs = chains(ws.map((w) => w.pts)).sort((p, q) => len(q) - len(p)), all = cs.map((c) => dense(c, 4)), used = cs.map((c) => new Uint8Array(dense(c, 4).length))
  const W = ws.reduce((s, w) => s + w.w * len(w.pts), 0) / ws.reduce((s, w) => s + len(w.pts), 0), cls = Math.max(...ws.map((w) => w.c))
  all.forEach((c, ci) => { let run = []; const flush = () => { if (run.length > 6) mids.push({ name, cls, W, run }); run = [] }
    for (let i = 0; i < c.length; i++) { if (used[ci][i]) { flush(); continue } const p = c[i], q = c[Math.min(c.length - 1, i + 1)], o = c[Math.max(0, i - 1)], dx = q[0] - o[0], dz = q[1] - o[1], l = Math.hypot(dx, dz) || 1; let best = null, bd = 2.6
      all.forEach((e, ei) => { for (let j = 0; j < e.length; j++) { if (ei === ci && Math.abs(i - j) < 14) continue; const d = dist(p, e[j]); if (d >= bd) continue; const u = e[Math.min(e.length - 1, j + 1)], v = e[Math.max(0, j - 1)], s = ((u[0] - v[0]) * dx + (u[1] - v[1]) * dz) / (Math.hypot(u[0] - v[0], u[1] - v[1]) * l || 1); if (s < -0.7) { bd = d; best = [ei, j] } } })
      if (best) { const e = all[best[0]][best[1]]; for (let j = Math.max(0, best[1] - 3); j <= Math.min(all[best[0]].length - 1, best[1] + 3); j++) used[best[0]][j] = 1; run.push([(p[0] + e[0]) / 2, (p[1] + e[1]) / 2, bd / 2, i, ci]) } else run.push([p[0], p[1], 0, i, ci]) }
    flush() })
}
mids.sort((p, q) => q.cls - p.cls || q.run.length - p.run.length)
const hAt = (p, name) => { let b = 0, bd = 2.3; for (const w of ways) { if (w.name !== name || w.link) continue; for (let i = 1; i < w.pts.length; i++) { const u = w.pts[i - 1], v = w.pts[i], l2 = (v[0] - u[0]) ** 2 + (v[1] - u[1]) ** 2 || 1, f = Math.max(0, Math.min(1, ((p[0] - u[0]) * (v[0] - u[0]) + (p[1] - u[1]) * (v[1] - u[1])) / l2)), d = Math.hypot(u[0] + (v[0] - u[0]) * f - p[0], u[1] + (v[1] - u[1]) * f - p[1]); if (d < bd) { bd = d; b = w.h[i - 1] + (w.h[i] - w.h[i - 1]) * f } } } return b }
const medians = []
for (const m of mids) {
  const sm = m.run.map((p, i) => { let x = 0, z = 0, s = 0, n = 0; for (let k = -5; k <= 5; k++) { const q = m.run[i + k]; if (q) { x += q[0]; z += q[1]; s += q[2]; n++ } } return [x / n, z / n, s / n] }); let seg = []; const segs = []; for (const p of sm) { if (cellAt(p) >= 0) seg.push(p); else { if (seg.length > 6) segs.push(seg); seg = [] } } if (seg.length > 6) segs.push(seg)
  for (const g of segs) {
    // skip stretches another carriageway already covered
    const s = g.reduce((v, p) => v + p[2], 0) / g.length, hs = g.map((p) => hAt(p, m.name)), n = Math.max(1, Math.round(g.length / 48)); if (len(g) < 1.5) continue
    const near = (p) => { let b = cellAt(p), bd = 1.3; for (let z = -1; z <= 1; z++) for (let x = -1; x <= 1; x++) { const X = Math.floor(p[0]) + x, Z = Math.floor(p[1]) + z; if (!inside(X, Z) || !road[I(X, Z)]) continue; const d = Math.hypot(px[I(X, Z)] - p[0], pz[I(X, Z)] - p[1]); if (d < bd) { bd = d; b = I(X, Z) } } return b }
    let A = near(g[0]); for (let k = 1; k <= n; k++) { const f = Math.floor(((k - 1) * (g.length - 1)) / n), t = Math.floor((k * (g.length - 1)) / n), B = near(g[t]); if (lay(g.slice(f, t + 1), hs.slice(f, t + 1), A, B, typeOf(m.cls), s, m.W, CORR.test(m.name) && s > 0)) A = B }
    if (s > 0.12) medians.push(g.map((p, i) => [p[0], p[1], hs[i], p[2]]))
  }
}
// every vertex of a divided road resolves to the cell that carries it
for (const w of twin) for (const p of w.pts) { let b = -1, bd = 2.2; const x0 = Math.floor(p[0]), z0 = Math.floor(p[1]); for (let z = z0 - 2; z <= z0 + 2; z++) for (let x = x0 - 2; x <= x0 + 2; x++) if (inside(x, z) && road[I(x, z)]) { const d = Math.hypot(px[I(x, z)] - p[0], pz[I(x, z)] - p[1]); if (d < bd) { bd = d; b = I(x, z) } } if (b >= 0) cellKey.set(key(p), b) }
// the rest, street by street between real junctions
const rest = ways.filter((w) => w.c >= 1 && w.c <= 6 && !twin.includes(w)).sort((p, q) => (p.link - q.link) || q.c - p.c || len(q.pts) - len(p.pts)), deg = new Map(); for (const w of [...rest, ...twin]) for (const p of w.pts) deg.set(key(p), (deg.get(key(p)) ?? 0) + 1)
const cellFor = (p) => { const k = key(p); if (cellKey.has(k)) return cellKey.get(k); const c = cellAt(p); if (c < 0) return -1; let b = c; if (road[c] || lot[c]) { let bd = Math.hypot(px[c] - p[0], pz[c] - p[1]) < 0.4 && !lot[c] ? -1 : 0.95; for (let d = 0; d < 4 && bd > 0; d++) { const x = (c % N) + DX[d], z = ((c / N) | 0) + DZ[d]; if (!inside(x, z) || road[I(x, z)] || lot[I(x, z)]) continue; const e = Math.hypot(x + 0.5 - p[0], z + 0.5 - p[1]); if (e < bd) { bd = e; b = I(x, z) } } } cellKey.set(k, b); return b }
let failed = 0; const ramp = new Uint8Array(N * N)
for (const w of rest) {
  let from = 0; for (let i = 1; i < w.pts.length; i++) { if (i < w.pts.length - 1 && (deg.get(key(w.pts[i])) < 2)) continue; const sub = { pts: w.pts.slice(from, i + 1), h: w.h.slice(from, i + 1) }; from = i
    const [pts, hs] = withH(sub); let i0 = 0, i1 = pts.length - 1; while (i0 < i1 && cellAt(pts[i0]) < 0) i0++; while (i1 > i0 && cellAt(pts[i1]) < 0) i1--; if (i1 - i0 < 1) continue; const A = i0 ? cellAt(pts[i0]) : cellFor(pts[0]), B = i1 < pts.length - 1 ? cellAt(pts[i1]) : cellFor(pts[i1]); if (A < 0 || B < 0) continue
    if (len(pts) < 0.55 && A !== B && Math.abs((A % N) - (B % N)) + Math.abs(((A / N) | 0) - ((B / N) | 0)) > 1) { cellKey.set(key(sub.pts.at(-1)), A); continue }
    const n = Math.max(1, Math.round(len(pts.slice(i0, i1 + 1)) / 2.4)); let a0 = A, f = i0; for (let k = 1; k <= n; k++) { const t = k === n ? i1 : i0 + Math.round(((i1 - i0) * k) / n), b0 = k === n ? B : cellAt(pts[t]); if (k < n && road[b0] && b0 !== a0 && !(link[b0] === 0)) { const alt = [0, 1, 2, 3].map((d) => b0 + DX[d] + DZ[d] * N).filter((c) => c >= 0 && c < N * N && !road[c] && !lot[c] && Math.hypot((c % N) + 0.5 - pts[t][0], ((c / N) | 0) + 0.5 - pts[t][1]) < 1.05); if (!alt.length) continue; if (lay(pts.slice(f, t + 1), hs.slice(f, t + 1), a0, alt[0], typeOf(w.c), w.w / 4, w.w / 2, false)) { a0 = alt[0]; f = t } continue } if (lay(pts.slice(f, t + 1), hs.slice(f, t + 1), a0, b0, typeOf(w.c), w.w / 4, w.w / 2, false)) { a0 = b0; f = t } else failed++ }
    if (w.link) for (const p of pts) { const c = cellAt(p); if (c >= 0) ramp[c] = 1 } }
}
for (let i = 0; i < N * N; i++) if (lot[i]) { for (let d = 0; d < 4; d++) if (link[i] & (1 << d)) { const x = (i % N) + DX[d], z = ((i / N) | 0) + DZ[d]; if (inside(x, z)) link[I(x, z)] &= ~(1 << ((d + 2) & 3)) } road[i] = 0; link[i] = 0; corridor.delete(i) }
// the busway corridor stays in one piece: where a roundabout breaks the avenue, carry it round on the mapped lanes
for (let pass = 0; pass < 4; pass++) {
  const id = new Int16Array(N * N).fill(-1), comps = []; for (let i = 0; i < N * N; i++) { if (road[i] !== R.Arterial || id[i] >= 0) continue; const q = [i]; id[i] = comps.length; for (const c of q) for (let d = 0; d < 4; d++) if (link[c] & (1 << d)) { const k = c + DX[d] + DZ[d] * N; if (road[k] === R.Arterial && id[k] < 0) { id[k] = comps.length; q.push(k) } } comps.push(q) }
  const cs = [...corridor].filter((i) => road[i] === R.Arterial); let best = null, bd = 9; for (const a of cs) for (const b of cs) if (id[a] < id[b]) { const d = Math.hypot(px[a] - px[b], pz[a] - pz[b]); if (d < bd) { bd = d; best = [a, b] } } if (!best) break
  const [A, B] = best, G = new Map(), add = (p, q) => { const k = key(p); if (!G.has(k)) G.set(k, { p, e: [] }); G.get(k).e.push(q) }; for (const w of ways) if (w.c >= 3 && w.c <= 6 && !w.link) for (let i = 1; i < w.pts.length; i++) { const u = w.pts[i - 1], v = w.pts[i]; if (Math.hypot(u[0] - px[A], u[1] - pz[A]) > 14) continue; add(u, v); add(v, u) }
  const nr = (c) => { let b = null, m = 1e9; for (const [k, g] of G) { const d = Math.hypot(g.p[0] - px[c], g.p[1] - pz[c]); if (d < m) { m = d; b = k } } return b }, S = nr(A), T = nr(B), D = new Map([[S, 0]]), F = new Map(), done = new Set()
  for (;;) { let u = null, m = 1e9; for (const [k, d] of D) if (!done.has(k) && d < m) { m = d; u = k } if (u === null || u === T) break; done.add(u); for (const q of G.get(u).e) { const k = key(q), d = m + dist(G.get(u).p, q); if (G.has(k) && d < (D.get(k) ?? 1e9)) { D.set(k, d); F.set(k, u) } } }
  const P = [[px[B], pz[B]]]; if (D.has(T)) for (let k = T; k !== undefined; k = F.get(k)) P.push(G.get(k).p); P.push([px[A], pz[A]]); P.reverse(); const L = dense(P, 6); const ok = lay(L, L.map(() => 0), A, B, R.Arterial, sep[A], cw[A], true); console.log('corridor joined', [A % N, (A / N) | 0], [B % N, (B / N) | 0], bd.toFixed(1), 'cells away', ok); if (!ok) break
}
// one connected network
{ const seen = new Uint8Array(N * N), comps = []; for (let i = 0; i < N * N; i++) { if (!road[i] || seen[i]) continue; const q = [i]; seen[i] = 1; for (const c of q) for (let d = 0; d < 4; d++) if (link[c] & (1 << d)) { const k = I((c % N) + DX[d], ((c / N) | 0) + DZ[d]); if (!seen[k]) { seen[k] = 1; q.push(k) } } comps.push(q) } comps.sort((p, q) => q.length - p.length); let cut = 0; for (const c of comps.slice(1)) { // tie a stray piece to a neighbour if one touches, else let it stay scenery
  let ok = false; for (const i of c) { for (let d = 0; d < 4 && !ok; d++) { const x = (i % N) + DX[d], z = ((i / N) | 0) + DZ[d]; if (inside(x, z) && comps[0].includes(I(x, z)) && road[I(x, z)] < 3) { link[i] |= 1 << d; link[I(x, z)] |= 1 << ((d + 2) & 3); ok = true } } if (ok) break } if (ok) comps[0].push(...c); else { cut += c.length; for (const i of c) { road[i] = 0; link[i] = 0; corridor.delete(i) } } } console.log('network', comps[0].length, 'dropped', cut, 'unlaid', failed) }

// ---- water, land
const areas = [], AK = { pitch: 1, swimming_pool: 2, water: 3, parking: 4, park: 5, garden: 5, grass: 5, golf_course: 5, wood: 5, recreation_ground: 5, cemetery: 5, brownfield: 6, construction: 6, playground: 5, greenery: 5, meadow: 5, scrub: 5, sports_centre: 5 }, green = []
const rivers = []; for (const e of MISC.elements) if (/^(river|canal)$/.test(T(e).waterway ?? '') && e.geometry && !T(e).tunnel) { const w = Math.min(24, num(T(e).width) || (/Banjir/.test(T(e).name ?? '') ? 30 : 11)); rivers.push([line(e), w / M]) }
for (const [r] of rivers) for (const p of dense(r, 4)) { const c = cellAt(p); if (c >= 0 && !lot[c]) terrain[c] = 1 }
for (const e of LAND) { const t = T(e), k = AK[t.leisure] ?? AK[t.natural] ?? AK[t.landuse] ?? AK[t.amenity]; if (!k) continue; for (const c of rings(e)) { const q = key(c[0]) === key(c.at(-1)) ? c.slice(0, -1) : c; if (q.length < 3 || !q.some((p) => cellAt(p) >= 0)) continue; if (k === 1 && within(GBK, q)) continue; areas.push([k, q, t.leisure ?? t.natural ?? '']); if (k === 5) { green.push(q); fillPoly(q, (x, z) => { if (!road[I(x, z)]) district[I(x, z)] = D.Park }) } if (k === 3) fillPoly(q, (x, z) => { if (!road[I(x, z)] && !lot[I(x, z)]) terrain[I(x, z)] = 1 }) } }

// ---- buildings
const lv = (t) => num(t['building:levels']), prints = []
for (const e of BLD) { const t = T(e); if (t.building === 'roof' || t.building === 'construction') continue; for (let c of rings(e)) { if (key(c[0]) === key(c.at(-1))) c = c.slice(0, -1); if (c.length < 3) continue; if (area(c) < 0) c.reverse(); const m = mean(c), i = cellAt(m); if (i < 0 || (lot[i] && dist(m, GBK) < 4.6)) continue; prints.push({ c, m, i, t, id: e.id, A: Math.abs(area(c)) * M * M, L: lv(t), h: num(t.height), owner: -1 }) } }
for (const e of LAND) if (T(e)['building:part'] && e.geometry && (lv(T(e)) > 8 || num(T(e).height) > 30)) { let c = line(e).slice(0, -1); if (c.length < 3) continue; if (area(c) < 0) c.reverse(); const m = mean(c), i = cellAt(m); if (i >= 0) prints.push({ c, m, i, t: T(e), id: e.id, A: Math.abs(area(c)) * M * M, L: lv(T(e)), h: num(T(e).height), owner: -1 }) }
const towers = new Float32Array(N * N); for (const p of prints) if (p.L >= 14 || p.h > 50) towers[p.i] += Math.max(p.L, p.h / 4) / 25
const small = new Float32Array(N * N); for (const p of prints) if (p.A < 75) small[p.i]++
const blur = (f, r) => { const o = new Float32Array(N * N); for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { let v = 0; for (let q = -r; q <= r; q++) for (let p = -r; p <= r; p++) if (inside(x + p, z + q)) v += f[I(x + p, z + q)]; o[I(x, z)] = v } return o }
const tl = blur(towers, 2), sl = blur(small, 2), nm = (i, l) => l.includes(names[place[i]]); for (let i = 0; i < N * N; i++) if (district[i] !== D.Park) district[i] = nm(i, ['Gelora']) ? D.Senayan : tl[i] > 1.4 ? D.CBD : sl[i] > 26 ? D.Kampung : nm(i, ['Selong', 'Gunung', 'Rawa Barat', 'Petogogan', 'Kramat Pela', 'Pulo']) ? D.Menteng : nm(i, ['Melawai']) ? D.Commercial : D.Suburb
const free = (i) => i >= 0 && !road[i] && !terrain[i] && !lot[i] && !bld[i], bld = new Uint16Array(N * N), list = [['gbk', gx, gz, 1]], extra = []
const put = (def, x, z, w, h) => { list.push([def, x, z, 0]); const id = list.length; for (let q = 0; q < h; q++) for (let p = 0; p < w; p++) bld[I(x + p, z + q)] = id; return id }
const poi = []; for (const e of MISC.elements) { const t = T(e), k = t.amenity === 'hospital' ? 'hospital' : t.amenity === 'university' ? 'university' : t.amenity === 'school' ? 'school' : t.amenity === 'police' ? 'police' : t.amenity === 'fire_station' ? 'fire' : t.amenity === 'clinic' ? 'puskesmas' : t.amenity === 'marketplace' ? 'pasar' : t.amenity === 'place_of_worship' && t.religion === 'muslim' ? 'musholla' : t.shop === 'mall' ? 'mall' : t.tourism === 'hotel' ? 'hotel' : ''; if (!k) continue; const g = e.lat !== undefined ? P(e) : e.geometry ? mean(line(e)) : null; if (g && cellAt(g) >= 0) poi.push([k, g, e.geometry ? line(e) : null]) }
const SIZE = { tower: [2, 2], officeL: [2, 2], hotel: [2, 2], apartment: [2, 2], mall: [2, 2], hospital: [3, 2], university: [3, 3], school: [2, 2], pasar: [2, 2], police: [2, 1], fire: [2, 1] }
const kindOf = (p) => { const t = p.t, b0 = t.building, L = p.L || p.h / 3.8; for (const [k, g, c] of poi) if ((c ? within(p.m, c) : within(g, p.c)) && (k !== 'mall' || p.A > 2500) && (k !== 'hotel' || L > 5) && !(k === 'university' && L > 12)) return k; if (/mosque/.test(b0)) return 'musholla'; if (/school/.test(b0)) return 'school'; if (/hospital/.test(b0)) return 'hospital'; if (/hotel/.test(b0) || /otel/.test(t.name ?? '')) return 'hotel'; if (/apart|resid/.test(b0) && L > 6 || /partem|esidence|partment/.test(t.name ?? '')) return 'apartment'; if (/retail|mall/.test(b0) && p.A > 2500) return 'mall'; return L >= 24 ? 'tower' : L >= 9 ? 'officeL' : '' }
// tall and special buildings claim plots first, nearest to where they stand
const big = prints.map((p) => [p, kindOf(p)]).filter(([p, k]) => k && (SIZE[k] || k === 'musholla' || k === 'puskesmas')).sort((p, q) => (q[0].L * 60 + q[0].A) - (p[0].L * 60 + p[0].A)), taken = {}
for (const [p, k] of big) {
  if (['school', 'hospital', 'university', 'police', 'fire', 'pasar', 'puskesmas', 'musholla'].includes(k)) { if ((taken[k] ??= []).some((q) => dist(q, p.m) < (k === 'musholla' ? 2.5 : k === 'puskesmas' ? 5 : 4))) continue }
  let best = null, bd = 2.6; const go = (w, h, def) => { for (let z = Math.floor(p.m[1]) - 3; z <= p.m[1] + 2; z++) for (let x = Math.floor(p.m[0]) - 3; x <= p.m[0] + 2; x++) { const d = Math.hypot(x + w / 2 - p.m[0], z + h / 2 - p.m[1]); if (d >= bd || !inside(x, z) || !inside(x + w - 1, z + h - 1)) continue; let ok = true; for (let q = 0; q < h && ok; q++) for (let s = 0; s < w; s++) if (!free(I(x + s, z + q))) { ok = false; break } if (ok) { bd = d; best = [def, x, z, w, h] } } }
  go(...(SIZE[k] ?? [1, 1]), k); if (!best && SIZE[k]) { bd = 1.9; go(1, 1, p.L >= 6 ? 'office' : p.A > 400 ? 'ruko' : 'minimart') }
  if (best) { p.owner = put(...best); (taken[k] ??= []).push(p.m) }
}
// large floor plates occupy the cells they cover, so nothing is built through them
for (const p of prints) if (p.A > 1400) { if (p.owner < 0) { const c = [p.i, ...[0, 1, 2, 3].map((d) => p.i + DX[d] + DZ[d] * N)].find(free); if (c !== undefined) p.owner = put(p.L >= 6 ? 'office' : district[c] === D.Senayan ? 'foodcourt' : 'office', c % N, (c / N) | 0, 1, 1) } if (p.owner >= 0) fillPoly(p.c, (x, z) => { const i = I(x, z); if (free(i)) { bld[i] = p.owner; extra.push(p.owner, i) } }) }
// ordinary buildings: each plot takes in the houses that stand on it
const host = (p) => { let b = -1, bd = 1.9; for (let z = p.m[1] - 2; z <= p.m[1] + 2; z++) for (let x = p.m[0] - 2; x <= p.m[0] + 2; x++) { const X = Math.floor(x), Z = Math.floor(z); if (!inside(X, Z)) continue; const i = I(X, Z); if (road[i] || terrain[i] || lot[i]) continue; const d = Math.hypot(X + 0.5 - p.m[0], Z + 0.5 - p.m[1]); if (d < bd) { bd = d; b = i } } return b }
const on = new Map(); for (const p of prints) if (p.owner < 0) { const i = host(p); if (i < 0) continue; if (bld[i]) p.owner = bld[i]; else { if (!on.has(i)) on.set(i, []); on.get(i).push(p) } }
for (const [i, ps] of on) { const x = i % N, z = (i / N) | 0; let art = 0; for (let d = 0; d < 4; d++) if (inside(x + DX[d], z + DZ[d])) art = Math.max(art, road[I(x + DX[d], z + DZ[d])]); const d = district[i], q = rnd(), A = ps.reduce((s, p) => s + p.A, 0), L = Math.max(...ps.map((p) => p.L)); const def = L >= 5 || d === D.CBD && (A > 350 || art >= 2) ? 'office' : art >= 2 && q < 0.72 || d === D.Commercial && q < 0.6 ? (q < 0.45 ? 'ruko' : q < 0.55 ? 'foodcourt' : q < 0.62 ? 'minimart' : 'office') : d === D.Kampung || A / ps.length < 60 ? (q < 0.18 ? 'kos' : 'kampung') : q < 0.1 ? 'kos' : 'perumahan'; const id = put(def, x, z, 1, 1); for (const p of ps) p.owner = id }

// ---- appearance of each footprint
const hashes = (i) => { const v = Math.sin(i * 127.1) * 43758.5453; return v - Math.floor(v) }
const ICON = JSON.parse(readFileSync(`${HERE}../src/world/icons.json`)), KEYS = [...new Set(Object.values(ICON).map((v) => v.key))], shown = new Set()
const look = (p, n) => { const k = ICON[p.id]; if (k) { const again = shown.has(p.id); shown.add(p.id); return [k.h * 10, again ? 99 : 20 + KEYS.indexOf(k.key)] } const t = p.t, r = hashes(n), L = p.L; let h = p.h || (L ? L * (L > 12 ? 4 : 3.6) + (L > 3 ? 1 : 0.6) : 0), s
  if (!h) h = p.A < 45 ? 3 + r : p.A < 110 ? (r < 0.55 ? 3.4 + r : 6 + r) : p.A < 320 ? (r < 0.3 ? 4 : 6.4 + r * 1.6) : p.A < 900 ? 7 + r * 4 : 9 + r * 4
  if (/stadium|sports/.test(t.building ?? '') || (district[p.i] === D.Senayan && p.A > 2500 && L <= 2 && !p.h)) { h = Math.max(h, 13 + Math.min(12, p.A / 2500)); s = 8 }
  else if (t.building === 'mosque') { s = 7; h = Math.max(6, Math.min(h, 11)) } else if (h >= 45) s = /apart|resid|hotel/.test(t.building ?? '') || /partem|esidence|partment|otel/.test(t.name ?? '') ? 5 : 4; else if (h > 15) s = 3; else if (p.A > 2500) s = 6; else if (h > 9 || t.building === 'commercial' || t.building === 'retail' || (p.A > 420 && district[p.i] !== D.Menteng)) s = 2; else s = district[p.i] === D.Kampung || p.A < 55 ? 1 : 0
  return [Math.round(h * 10), s] }

// ---- railways on their real alignment: MRT and LRT on viaducts, the commuter line on the ground
const rail = new Uint8Array(N * N), station = new Uint8Array(N * N), ri = new Uint8Array(N * N), rs = new Float32Array(N * N), rails = []
/** Midway between the two mapped tracks, evenly spaced, with the corners of the map data taken out. */
function centreline(ways) {
  const [p0, p1] = chains(ways).sort((p, q) => len(q) - len(p)); if (!p0) return []; const o = dense(p1 ?? p0, 8), step = 0.1; let c = dense(p0, 8).map((p) => { let b = null, bd = 1.6; for (const q of o) { const d = dist(p, q); if (d < bd) { bd = d; b = q } } return b ? [(p[0] + b[0]) / 2, (p[1] + b[1]) / 2] : p })
  const even = (g) => { const r = [g[0]]; let d = 0; for (let i = 1; i < g.length; i++) { const l = dist(g[i - 1], g[i]); for (; d + step <= l; ) { d += step; r.push([g[i - 1][0] + ((g[i][0] - g[i - 1][0]) * d) / l, g[i - 1][1] + ((g[i][1] - g[i - 1][1]) * d) / l]) } d -= l } return r }
  c = even(c); for (let k = 0; k < 2; k++) c = even(c.map((_, i) => { let x = 0, z = 0, w = 0; const R = Math.min(8, i, c.length - 1 - i); for (let q = -R; q <= R; q++) { const g = Math.exp(-(q * q) / 32); x += c[i + q][0] * g; z += c[i + q][1] * g; w += g } return [x / w, z / w] })); return c
}
const RW = (f) => ROADS.filter((e) => e.geometry && f(T(e)) && T(e).tunnel !== 'yes').map(line), stops = MISC.elements.filter((e) => T(e).railway === 'station' && e.lat !== undefined).map((e) => P(e))
for (const [kind, ways] of [[1, RW((t) => t.railway === 'subway' && /MRT/.test(t.name ?? ''))], [2, RW((t) => t.railway === 'light_rail')], [3, RW((t) => t.railway === 'rail')]]) {
  let c = centreline(ways); if (kind === 1 && c.length && c[0][1] > c.at(-1)[1]) c.reverse()
  const inn = c.map((p) => cellAt(p) >= 0), i0 = inn.indexOf(true), i1 = inn.lastIndexOf(true); if (i0 < 0) continue; const from = Math.max(0, i0 - 20), portal = from === 0 && kind === 1; c = c.slice(from, i1 + 21); const a = i0 - from, z = i1 - from
  const path = hug(c.slice(a, z + 1), cellAt(c[a]), cellAt(c[z]), (k) => (lot[k] ? 90 : bld[k] ? 5 : rail[k] ? 200 : 0)); if (!path) { console.log('no path', kind); continue }
  // the MRT leaves its tunnel here and climbs to the viaduct, which starts 12 cells further on
  const lift = c.map((_, i) => { if (kind === 3) return rivers.some(([r]) => dense(r, 4).some((q) => dist(q, c[i]) < 1.1)) ? 0.22 : 0; if (!portal) return 1; const t = Math.max(0, Math.min(1, (i * 0.1 - 1.4) / 10.6)); return t * t * (3 - 2 * t) })
  rails.push({ kind, c, lift, portal }); let u = a; path.forEach((k, n) => { let bi = u, bd = 9; for (let i = u; i <= Math.min(z, u + 45); i++) { const d = Math.hypot(c[i][0] - (k % N) - 0.5, c[i][1] - ((k / N) | 0) - 0.5); if (d < bd) { bd = d; bi = i } } u = bi; rail[k] = kind; ri[k] = rails.length; rs[k] = n === 0 ? 0 : n === path.length - 1 ? c.length - 1 : bi })
  const half = [0, 1.95, 1.3, 1.95][kind], halt = []; for (const p of stops) { let bi = -1, bd = 1.5; c.forEach((q, i) => { const d = dist(p, q); if (d < bd) { bd = d; bi = i } }); if (bi < 0) continue; let b = path[1]; for (const k of path) if (Math.abs(rs[k] - bi) < Math.abs(rs[b] - bi)) b = k; station[b] = 1; halt.push(rs[b]) }
  // buildings keep clear of the track: outlines that reach it are cut back on both sides
  let cut = 0, gone = 0; const side = (g, x, y, nx, ny, d) => { const o = []; g.forEach((p, i) => { const q = g[(i + 1) % g.length], a = (p[0] - x) * nx + (p[1] - y) * ny - d, b = (q[0] - x) * nx + (q[1] - y) * ny - d; if (a >= 0) o.push(p); if (a >= 0 !== b >= 0) o.push([p[0] + ((q[0] - p[0]) * a) / (a - b), p[1] + ((q[1] - p[1]) * a) / (a - b)]) }); return o.length > 2 && Math.abs(area(o)) * M * M > 30 ? o : null }
  for (const p of prints.slice()) { const hit = [], r = Math.sqrt(p.A) / M + 6; if (!c.some((q, i) => i % 20 === 0 && dist(q, p.m) < r)) continue; const e = dense([...p.c, p.c[0]], 6); let clear = 0; c.forEach((q, i) => { const w = halt.some((h) => Math.abs(h - i) < half * 10 + 2) ? 0.36 : 0.2; if (within(q, p.c) || e.some((v) => dist(v, q) < w)) { hit.push(i); clear = Math.max(clear, w) } }); if (!hit.length) continue
    if (/station|transportation/.test(p.t.building ?? '')) { p.dead = true; gone++; continue }
    const i = hit[hit.length >> 1], q = c[i], g = c[Math.min(c.length - 1, i + 3)], b = c[Math.max(0, i - 3)], l = dist(g, b), nx = (g[1] - b[1]) / l, ny = -(g[0] - b[0]) / l, off = hit.map((k) => (c[k][0] - q[0]) * nx + (c[k][1] - q[1]) * ny), A = side(p.c, ...q, nx, ny, Math.max(...off) + clear), B = side(p.c, ...q, -nx, -ny, -Math.min(...off) + clear), parts = [A, B].filter(Boolean).sort((v, w) => Math.abs(area(w)) - Math.abs(area(v)))
    cut++; if (!parts.length) { p.dead = true; gone++; continue } p.c = parts[0]; if (parts[1]) prints.push({ ...p, c: parts[1], twin: prints.indexOf(p) }) }
  console.log('rail', kind, 'cells', path.length, 'stations', halt.length, 'cut', cut, 'gone', gone, 'on buildings', path.filter((k) => bld[k]).length)
}

// ---- trees: mapped ones, parks, medians, verges and gardens; never on a roof, a road or a pitch
const S = 5, occ = new Uint8Array(N * S * N * S), mark = (x, z, v) => { const X = Math.floor(x * S), Z = Math.floor(z * S); if (X >= 0 && Z >= 0 && X < N * S && Z < N * S && v > occ[Z * N * S + X]) occ[Z * N * S + X] = v }, at = (x, z) => { const X = Math.floor(x * S), Z = Math.floor(z * S); return X >= 0 && Z >= 0 && X < N * S && Z < N * S ? occ[Z * N * S + X] : 9 }
for (const w of ways) { const r = w.w / 2 + (w.c === 9 ? 0 : 0.03); for (const p of dense(w.pts, 8)) for (let z = -r; z <= r + 0.01; z += 0.12) for (let x = -r; x <= r + 0.01; x += 0.12) mark(p[0] + x, p[1] + z, 2) } for (const p of prints) if (!p.dead) fillPoly(p.c, (x, z) => { occ[z * N * S + x] = 3 }, N * S); for (const [k, c] of areas) if (k < 5) fillPoly(c, (x, z) => { occ[z * N * S + x] = Math.max(occ[z * N * S + x], 4) }, N * S); for (const [r, w] of rivers) for (const p of dense(r, 8)) for (let z = -w / 2; z <= w / 2; z += 0.12) for (let x = -w / 2; x <= w / 2; x += 0.12) mark(p[0] + x, p[1] + z, 4)
for (const r of rails) for (const p of r.c) for (let z = -0.3; z <= 0.31; z += 0.1) for (let x = -0.3; x <= 0.31; x += 0.1) mark(p[0] + x, p[1] + z, 2)
const trees = [], tree = new Uint8Array(N * N), grow = (x, z, k, s) => { const i = cellAt([x, z]); if (i < 0 || at(x, z) || (lot[i] && dist([x, z], GBK) < 4.9)) return false; const c = S * N; void c; trees.push([x, z, k, s]); tree[i] = Math.min(4, tree[i] + 1); for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) mark(x + p / S, z + q / S, 1); return true }
for (const e of LAND) if (e.type === 'node') grow(...P(e), 0, 0.8)
for (const [k, c, name] of areas) if (k === 5) { const xs = c.map((p) => p[0]), zs = c.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), n = Math.min(1500, Math.abs(area(c)) * (name === 'wood' ? 3.4 : name === 'golf_course' ? 0.5 : name === 'sports_centre' ? 0.4 : 1.7)); for (let q = 0, g = 0; g < n && q < n * 5; q++) { const p = [x0 + rnd() * (x1 - x0), z0 + rnd() * (z1 - z0)]; if (within(p, c) && grow(...p, 1, 0.6 + rnd() * 0.5)) g++ } }
for (const w of ways) if (w.c >= 2 && w.c <= 6 && !w.link) { const c = dense(w.pts, 3), off = w.w / 2 + 0.085; for (let i = 2; i < c.length - 2; i += 2) for (const s of [-1, 1]) { if (rnd() > (w.c >= 3 ? 0.62 : 0.4)) continue; const dx = c[i + 1][0] - c[i - 1][0], dz = c[i + 1][1] - c[i - 1][1], l = Math.hypot(dx, dz) || 1; if ((H.get(key(w.pts[0])) ?? 0) > 0.02) continue; grow(c[i][0] - (dz / l) * off * s, c[i][1] + (dx / l) * off * s, 2, 0.5 + rnd() * 0.35) } }
for (let k = 0; k < 9000; k++) { const x = rnd() * N, z = rnd() * N, i = cellAt([x, z]); if (district[i] === D.CBD && rnd() < 0.5) continue; grow(x, z, 3, 0.4 + rnd() * 0.35) }

// ---- write
const i16 = (v) => Buffer.from(Int16Array.from(v, (q) => Math.max(-32767, Math.min(32767, Math.round(q)))).buffer).toString('base64'), W8 = (v) => (v - N / 2) * 20 * 8, u8 = (v) => Buffer.from(Uint8Array.from(v)).toString('base64')
const inMap = (p) => p[0] > -2 && p[1] > -2 && p[0] < N + 2 && p[1] < N + 2, rib = [], cut = (w) => { let c = [], h = []; const o = [], fl = () => { if (c.length > 1) o.push([c, h]); c = []; h = [] }; w.pts.forEach((p, i) => { const near = inMap(p) || (w.pts[i + 1] && inMap(w.pts[i + 1])) || (i && inMap(w.pts[i - 1])); if (near) { c.push(p); h.push(w.h[i]) } else fl() }); fl(); return o }
const use = new Map(); for (const w of ways) if (w.c >= 2 && w.c <= 6) w.pts.forEach((p, i) => { const k = key(p), e = i === 0 || i === w.pts.length - 1 ? 1 : 2; const u = use.get(k) ?? [0, 0]; u[0] += e; u[1] = Math.max(u[1], w.w); use.set(k, u) })
for (const w of ways) for (const [c, h] of cut(w)) { rib.push(w.c, w.lanes, (w.one ? 1 : 0) | (w.link ? 2 : 0) | (w.over ? 4 : 0), w.w * M * 100, c.length); c.forEach((p, i) => { const u = use.get(key(p)); rib.push(W8(p[0]), W8(p[1]), h[i] * 20 * 100, u && u[0] > 2 ? Math.round(u[1] * M * 50) : 0) }) }
const pr = []; prints.forEach((p, n) => { if (p.dead) return; const [h, s] = look(p, p.twin ?? n); let c = p.c.filter((q, i) => { const o = p.c[(i + p.c.length - 1) % p.c.length], e = p.c[(i + 1) % p.c.length], v = Math.abs((q[0] - o[0]) * (e[1] - o[1]) - (q[1] - o[1]) * (e[0] - o[0])) / (dist(o, e) || 1); return v > 0.004 }); if (c.length < 3) c = p.c; pr.push(p.owner, h, s, c.length); for (const q of c) pr.push(W8(q[0]), W8(q[1])) })
// names of the buildings that have one, by the building they became; the largest footprint wins
const named = new Map(); for (const p of prints) if (p.owner > 0 && !p.dead && p.t.name && p.A > 250 && !/^Halte|Parkir/.test(p.t.name)) { const o = named.get(p.owner), v = p.A * Math.max(1, p.L) * (ICON[p.id] ? 100 : 1); if (!o || v > o[1]) named.set(p.owner, [p.t.name.slice(0, 48), v]) }
const pond = areas.filter(([k]) => k === 3).map(([, c]) => mean(c)).sort((p, q) => dist(p, [18.5, 62]) - dist(q, [18.5, 62]))[0]; console.log('statue', pond, 'names', named.size)
// cells that ended up on the same point of a line go back to their own middle
{ const at = new Map(); for (let i = 0; i < N * N; i++) if (road[i]) { const k = `${W8(px[i]) | 0},${W8(pz[i]) | 0}`; if (at.has(k)) at.get(k).push(i); else at.set(k, [i]) } let n = 0; for (const a of at.values()) if (a.length > 1) for (const i of a) { const x = (i % N) + 0.5, z = ((i / N) | 0) + 0.5; if (Math.hypot(px[i] - x, pz[i] - z) > 0.5) { px[i] = x; pz[i] = z; n++ } } console.log('unstacked', n) }
// traffic goes round the pond, not through it
for (let i = 0; i < N * N; i++) if (road[i]) { const d = dist([px[i], pz[i]], pond); if (d < 1.1) { let sx = 0, sz = 0; for (let k = 0; k < 4; k++) if (link[i] & (1 << k)) { const j = i + DX[k] + DZ[k] * N; sx += px[j] - pond[0]; sz += pz[j] - pond[1] } const l = Math.hypot(sx, sz) || 1; console.log('round the pond', i % N, (i / N) | 0); px[i] = pond[0] + (sx / l) * 1.1; pz[i] = pond[1] + (sz / l) * 1.1 } }
const ar = []; for (const [k, c] of areas) { ar.push(k, c.length); for (const p of c) ar.push(W8(Math.max(-1, Math.min(N + 1, p[0]))), W8(Math.max(-1, Math.min(N + 1, p[1])))) }
const rv = []; for (const [c, w] of rivers) { rv.push(w * M * 10, c.length); for (const p of c) rv.push(W8(Math.max(-3, Math.min(N + 3, p[0]))), W8(Math.max(-3, Math.min(N + 3, p[1])))) }
const md = []; for (const g of medians) { const q = g.filter((_, i) => i % 6 === 0 || i === g.length - 1); md.push(q.length); for (const p of q) md.push(W8(p[0]), W8(p[1]), p[2] * 2000, p[3] * 2000) }
const cor = new Uint8Array(N * N); for (const i of corridor) if (road[i] === 3) cor[i] = 1
const out = { titles: [...named].map(([o, [n]]) => [o, n]), statue: pond.map(W8).map(Math.round), source: `© OpenStreetMap contributors (ODbL), ${MISC.osm3s.timestamp_osm_base.slice(0, 10)}`, names, terrain: u8(terrain), road: u8(road), link: u8(link), district: u8(district), place: u8(place), tree: u8(tree), corridor: u8(cor), ramp: u8(ramp), rail: u8(rail), station: u8(station), px: i16([...px].map(W8)), pz: i16([...pz].map(W8)), ph: i16([...ph].map((v) => v * 2000)), sep: i16([...sep].map((v) => v * 2000)), cw: i16([...cw].map((v) => v * 2000)), ri: u8(ri), rs: i16(rs), rails: i16(rails.flatMap((r) => [r.kind, r.portal ? 1 : 0, r.c.length, ...r.c.flatMap((p, i) => [W8(p[0]), W8(p[1]), r.lift[i] * 1000])])), list, extra, ribbons: i16(rib), prints: i16(pr), areas: i16(ar), rivers: i16(rv), medians: i16(md), trees: i16(trees.flatMap(([x, z, k, s]) => [W8(x), W8(z), k, s * 100])) }
writeFileSync(`${HERE}../src/world/maps/selatan-real.json`, JSON.stringify(out))
const cnt = (v, f) => v.reduce((q, x) => q + (f(x) ? 1 : 0), 0), defs = {}; for (const [d] of list) defs[d] = (defs[d] ?? 0) + 1
console.log({ arterial: cnt(road, (x) => x === 3), collector: cnt(road, (x) => x === 2), local: cnt(road, (x) => x === 1), corridor: cnt(cor, (x) => x), ways: ways.length, prints: prints.length, orphans: prints.filter((p) => p.owner < 0).length, over: ways.filter((w) => w.over).length, trees: trees.length, areas: areas.length, kb: Math.round(JSON.stringify(out).length / 1024) }); console.log(JSON.stringify(defs))
if (process.env.PREVIEW) { const Z = 14, o = [`<svg xmlns="http://www.w3.org/2000/svg" width="${N * Z}" height="${N * Z}"><rect width="100%" height="100%" fill="#efeadf"/>`]; for (const p of prints) o.push(`<polygon points="${p.c.map((q) => `${(q[0] * Z).toFixed(1)},${(q[1] * Z).toFixed(1)}`).join(' ')}" fill="${p.owner < 0 ? '#e0f' : '#c9bfae'}"/>`); for (const w of ways) if (w.c && w.c < 9) o.push(`<polyline fill="none" stroke="#999" stroke-width="${w.w * Z}" points="${w.pts.map((q) => `${(q[0] * Z).toFixed(1)},${(q[1] * Z).toFixed(1)}`).join(' ')}"/>`); for (let i = 0; i < N * N; i++) if (road[i]) { for (const d of [1, 2]) if (link[i] & (1 << d)) { const k = I((i % N) + DX[d], ((i / N) | 0) + DZ[d]); o.push(`<line x1="${px[i] * Z}" y1="${pz[i] * Z}" x2="${px[k] * Z}" y2="${pz[k] * Z}" stroke="${ph[i] > 0.02 ? '#00f' : ['', '#2a2', '#c80', '#e00'][Math.min(road[i], road[k])]}" stroke-width="1.6"/>`) } } o.push('</svg>'); writeFileSync(process.env.PREVIEW, o.join('')) }
