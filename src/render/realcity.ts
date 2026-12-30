import * as THREE from 'three'
import { CELL, DX, DZ, HALF, N, NN, ROADS, Road, District as D, idx, inside } from '../core/constants'
import { hash2, noise2 } from '../core/rng'
import { signalled, sigOffset } from '../world/junctions'
import { REAL_SCALE as S, type Print, type Real } from '../world/real'
import { rounded, streets, type Line, type Pt } from '../world/streets'
import type { World } from '../world/world'
import type { Handle, InstanceField } from './instances'
import { MB } from './models/builder'
import { M, SCALE } from './textures'
import { makeUber } from './uber'
import { icon, pemuda } from './icons'
import ICON from '../world/icons.json'

export interface Piece { m: THREE.Mesh[]; h: Handle[]; lights: number[] }
/** A drawn stretch of street: ribbon, first point, and whether a junction blanks its markings. */
interface Seg { r: Line; k: number; plain: boolean }
type V3 = [number, number, number]
interface Arm { x: number; z: number; a: number; h: number; c: number; l: number; up: boolean; thin: boolean }
interface Turn { x: number; z: number; o: [number, number][]; c: number; walk: number }
/** Print styles from 20 up are buildings with a model of their own, in the order they first appear in icons.json. */
const KEYS = [...new Set(Object.values(ICON).map((v) => v.key))]
const PAVE = 0, LOW = 1, HIGH = 2, SOLID = 3
const Q = 1024, PX = Q / (N * CELL)
const WALLS = [0xf0e8d8, 0xe9e2d2, 0xf4efe4, 0xdcd4c2, 0xe6d5bb, 0xd7dcd6, 0xefdcc6, 0xe3e6e4, 0xd9c7ae, 0xf1ead0], TILES = [0xb4583c, 0xa84f36, 0x9c5a44, 0xb8694a, 0x8f4a38, 0x7d5546, 0xa3644e], SENG = [0x9a9c98, 0x8d8478, 0xa8a49a, 0x7f6a58, 0x8f9a9c]
const GLASS = [0x5f7f8c, 0x4c6f80, 0x6d8a86, 0x7a8f98, 0x496274, 0x86949a, 0x587a72, 0x8b8f86], CLAD = [0xd8dad6, 0xb9c0c2, 0xe6e2d8, 0x9aa4a8, 0xc9c2b2], FLATS = [0xe8e0d0, 0xd9cdb8, 0xe3d9cc, 0xcfd3d0, 0xe0c9ae, 0xd3c2ae]
const pickOf = <T,>(a: T[], r: number) => a[Math.floor(r * a.length) % a.length]

/** Draws the mapped city in its own shape: streets, flyovers, rivers, buildings and planting, one 16×16-cell chunk at a time. */
export class RealCity {
  private w: World; private g: Real; private f: InstanceField
  private segs: Seg[][] = Array.from({ length: 64 }, () => []); private prints: number[][] = Array.from({ length: 64 }, () => []); private flat: number[][] = Array.from({ length: 64 }, () => []); private water: [number, number][][] = Array.from({ length: 64 }, () => []); private props: [string, number, number, number, number, number, number][][] = Array.from({ length: 64 }, () => [])
  /** what covers each 2.5-unit square: 1 street, 2 building */
  private cover = new Uint8Array(Q * Q)
  private mats: THREE.Material[]; private turns: Turn[][] = Array.from({ length: 64 }, () => []); private caps: number[][][] = Array.from({ length: 64 }, () => [])
  private rivers: { w: number; p: Float32Array }[]
  constructor(w: World, f: InstanceField) {
    this.w = w; this.g = w.real!; this.f = f; const off = (k: number) => ({ polygonOffset: true, polygonOffsetFactor: -k, polygonOffsetUnits: -k * 4 })
    this.mats = [makeUber('road', off(1)), makeUber('road', off(2)), makeUber('road', off(3)), makeUber('solid')]
    this.rivers = this.g.rivers.map((r) => { const q: Pt[] = []; for (let i = 0; i < r.p.length; i += 2) q.push([r.p[i], r.p[i + 1], 0, 0, 0, i / 2]); return { w: r.w, p: Float32Array.from(rounded(q, () => [r.w * 2.5 + 10, 4]).flatMap((v) => [v[0], v[1]])) } })
    this.lines(); this.corners(); this.shapes(); this.planting()
  }
  private chunk(x: number, z: number) { const a = Math.floor((x + HALF) / CELL) >> 4, b = Math.floor((z + HALF) / CELL) >> 4; return a >= 0 && b >= 0 && a < 8 && b < 8 ? b * 8 + a : -1 }
  private cell(x: number, z: number) { const a = Math.floor((x + HALF) / CELL), b = Math.floor((z + HALF) / CELL); return inside(a, b) ? idx(a, b) : -1 }
  private mark(x: number, z: number, v: number) { const a = Math.floor((x + HALF) * PX), b = Math.floor((z + HALF) * PX); if (a >= 0 && b >= 0 && a < Q && b < Q) this.cover[b * Q + a] = v }
  /** Whether a street is drawn at this point. */
  paved(x: number, z: number) { return this.at(x, z) === 1 }
  private at(x: number, z: number) { const a = Math.floor((x + HALF) * PX), b = Math.floor((z + HALF) * PX); return a >= 0 && b >= 0 && a < Q && b < Q ? this.cover[b * Q + a] : 0 }

  private lines() {
    for (const r of streets(this.g)) { const { x: X, z: Z, y: Y, w: T, nx, nz, s, J } = r, m = X.length
      for (let k = 0; k < m - 1; k++) { const mx = (X[k] + X[k + 1]) / 2, mz = (Z[k] + Z[k + 1]) / 2, c = this.chunk(mx, mz); if (c < 0) continue; const ms = (s[k] + s[k + 1]) / 2, half = (s[k + 1] - s[k]) / 2; this.segs[c].push({ r, k, plain: J.some(([q, d]) => Math.abs(q - ms) < d + half * 0.5) })
        if ((Y[k] + Y[k + 1]) / 2 < 1.2) for (let t = 0; t <= 1; t += 0.25) for (let o = -T[k] / 2; o <= T[k] / 2; o += 1.4) this.mark(X[k] + (X[k + 1] - X[k]) * t + nx[k] * o, Z[k] + (Z[k + 1] - Z[k]) * t + nz[k] * o, 1) }
    }
  }
  /** Where streets meet: kerb returns between neighbouring arms, and a round fill under every end. */
  private corners() {
    const at = new Map<string, Arm[]>(), key = (x: number, z: number) => `${Math.round(x * 8)},${Math.round(z * 8)}`
    for (const r of this.g.ribbons) { if (r.cls > 6) continue; const p = r.p, n = p.length / 4; for (let i = 0; i < n; i++) { const x = p[i * 4], z = p[i * 4 + 1], up = p[i * 4 + 2] > 0.35; let a = at.get(key(x, z)); if (!a) at.set(key(x, z), (a = [])); for (const d of [-1, 1]) { let k = i + d; if (k < 0 || k >= n) continue; while (k + d >= 0 && k + d < n && Math.hypot(p[k * 4] - x, p[k * 4 + 1] - z) < 5) k += d; const l = Math.hypot(p[k * 4] - x, p[k * 4 + 1] - z); if (l > 0.3) a.push({ x, z, a: Math.atan2(p[k * 4 + 1] - z, p[k * 4] - x), h: r.w / 2, c: r.cls, l, up, thin: r.link }) } } }
    for (const A of at.values()) { if (!A.length) continue
      const { x, z } = A[0], c = this.chunk(x, z); if (c < 0 || A.some((q) => q.up)) continue; if (A.length === 2 && Math.cos(A[0].a - A[1].a) < -0.9) continue
      const H = A.map((q) => q.h).sort((p, q) => q - p), through = A.some((p) => p.h >= H[1] && A.some((q) => q !== p && q.c === p.c && q.h >= H[1] - 0.2 && Math.cos(q.a - p.a) < -0.94)); if (!through) this.caps[c].push([x, z, A.length === 1 ? H[0] : H[1], Math.max(...A.map((q) => q.c)), A.length === 1 && A[0].c >= 2 ? 0.8 : 0]); if (A.length < 2) continue
      A.sort((p, q) => p.a - q.a); for (let i = 0; i < A.length; i++) {
        const p = A[i], q = A[(i + 1) % A.length]; let th = q.a - p.a; if (th <= 0) th += Math.PI * 2; if (th < 0.45 || th > 2.75) continue; const sn = Math.sin(th), cs = Math.cos(th), a = (q.h + p.h * cs) / sn, b = (p.h + q.h * cs) / sn, lo = Math.min(p.c, q.c), R = lo < 2 ? 2 : lo < 3 ? 3.6 : lo < 5 ? 5.5 : 7.5, t = Math.min(R / Math.tan(th / 2), 9, Math.max(1, Math.min(p.l * 1.4 - a, q.l * 1.4 - b))); if (a > 26 || b > 26 || a + t < 0) continue
        // corner point, then the arc's two ends along either kerb
        const ux = Math.cos(p.a), uz = Math.sin(p.a), vx = Math.cos(q.a), vz = Math.sin(q.a), px = x - uz * p.h + ux * a, pz = z + ux * p.h + uz * a, S0: [number, number] = [px + ux * t, pz + uz * t], S1: [number, number] = [px + vx * t, pz + vz * t], o: [number, number][] = [], n = lo < 2 ? 3 : 5, k2 = Math.cos(th / 2) ** 2 // conic weight close to a true arc
        for (let k = 0; k <= n; k++) { const f = k / n, g = 1 - f, w = Math.max(0.35, Math.sqrt(Math.max(0, 1 - k2))), d = g * g + 2 * g * f * w + f * f; o.push([(g * g * S0[0] + 2 * g * f * w * px + f * f * S1[0]) / d, (g * g * S0[1] + 2 * g * f * w * pz + f * f * S1[1]) / d]) }
        const hi = Math.max(p.c, q.c); this.turns[c].push({ x: px, z: pz, o, c: hi, walk: lo < 2 ? 0 : p.thin || q.thin ? 0.7 : lo >= 5 ? 2.2 : lo >= 3 ? 1.6 : 0.8 })
      }
    }
  }
  private raster(p: Float32Array, f: (i: number) => void) {
    let z0 = 1e9, z1 = -1e9; const n = p.length / 2; for (let i = 0; i < n; i++) { z0 = Math.min(z0, p[i * 2 + 1]); z1 = Math.max(z1, p[i * 2 + 1]) }
    for (let z = Math.max(0, Math.floor((z0 + HALF) * PX)); z <= Math.min(Q - 1, (z1 + HALF) * PX); z++) { const y = (z + 0.5) / PX - HALF, xs: number[] = []; for (let i = 0, j = n - 1; i < n; j = i++) { const a = p[i * 2 + 1], b = p[j * 2 + 1]; if (a > y !== b > y) xs.push(p[i * 2] + ((y - a) / (b - a)) * (p[j * 2] - p[i * 2])) } xs.sort((a, b) => a - b); for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil((xs[k] + HALF) * PX - 0.5)); x < Q && (x + 0.5) / PX - HALF < xs[k + 1]; x++) f(z * Q + x) }
  }
  private shapes() {
    this.g.prints.forEach((p, i) => { const c = this.chunk(p.cx, p.cz); if (c >= 0) this.prints[c].push(i); this.raster(p.p, (k) => { if (!this.cover[k]) this.cover[k] = 2 }) })
    this.g.areas.forEach((a, i) => { if (a.kind > 3) return; let x = 0, z = 0; const n = a.p.length / 2; for (let k = 0; k < n; k++) { x += a.p[k * 2] / n; z += a.p[k * 2 + 1] / n } const c = this.chunk(x, z); if (c >= 0) this.flat[c].push(i) })
    this.rivers.forEach((r, i) => { for (let k = 0; k + 3 < r.p.length; k += 2) { const c = this.chunk((r.p[k] + r.p[k + 2]) / 2, (r.p[k + 1] + r.p[k + 3]) / 2); if (c >= 0) this.water[c].push([i, k]) } })
  }
  /** Lamps, street trees and verge planting, fixed once from the map. */
  private planting() {
    const add = (key: string, x: number, z: number, rot: number, s: number, light = 0, y = 0) => { const c = this.chunk(x, z); if (c >= 0) this.props[c].push([key, x, z, rot, s, light, y]) }
    const T = this.g.trees; for (let i = 0; i < T.length; i += 4) { const x = T[i], z = T[i + 1], k = T[i + 2], c = this.cell(x, z), r = hash2(Math.round(x), Math.round(z), 4); if (c < 0) continue; const d = this.w.district[c]; add(k === 2 ? pickOf(d === D.CBD ? ['trembesi:0', 'palm:0', 'ketapang:0', 'trembesi:2'] : ['trembesi:0', 'ketapang:0', 'ketapang:1', 'mango:0', 'trembesi:1'], r) : k === 3 ? pickOf(['mango:0', 'mango:1', 'palmS:0', 'banana:0', 'ketapang:0', 'palmS:1', 'flamboyant:0'], r) : pickOf(['trembesi:0', 'trembesi:1', 'trembesi:2', 'ketapang:1', 'mango:1', 'palm:1', 'flamboyant:1'], r), x, z, r * 6.28, T[i + 3] * 0.8) }
    const every = new Set<Line>(); for (const q of this.segs) for (const s of q) every.add(s.r)
    for (const r of every) { const q0 = r.own[0], c = q0.cls, main = c >= 3 && c <= 6 && !q0.link; if (!main && c !== 2) continue; const step = main ? 26 : 30; let next = step * 0.6, side = 1
      for (let k = 1; k < r.x.length - 1; k++) { if (r.s[k] < next || r.y[k] > 0.4) continue; next = r.s[k] + step; side = q0.one ? 1 : -side; const o = r.w[k] / 2 + 0.7, x = r.x[k] + r.nx[k] * o * side, z = r.z[k] + r.nz[k] * o * side; if (this.at(x, z)) continue; add('lamp:0', x, z, Math.atan2(-r.nx[k] * side, -r.nz[k] * side), S * (main ? 1.05 : 0.85), 1) } }
    for (const m of this.g.medians) { let run = 9; for (let i = 0; i + 7 < m.length; i += 4) { const x = m[i], z = m[i + 1], l = Math.hypot(m[i + 4] - x, m[i + 5] - z); run += l; if (m[i + 2] > 0.4 || run < 9) continue; run = 0; const a = Math.atan2(m[i + 4] - x, m[i + 5] - z); if (this.at(x, z) === 1) continue; add((i / 4) % 2 ? 'lamp:1' : pickOf(['palm:0', 'palm:1', 'ketapang:0'], hash2(i, x | 0, 2)), x, z, a, (i / 4) % 2 ? S : 0.5, (i / 4) % 2 ? 2 : 0) } }
  }

  build(key: number): Piece {
    const c = (key >> 8) * 8 + (key & 255), w = this.w, g = this.g, rail = w.tracks().map, out: Piece = { m: [], h: [], lights: [] }, B = [new MB(), new MB(), new MB(), new MB()]
    for (const s of this.segs[c]) { const i = this.cell((s.r.x[s.k] + s.r.x[s.k + 1]) / 2, (s.r.z[s.k] + s.r.z[s.k + 1]) / 2); if (i >= 0 && w.mod[i] && (w.road[i] || g.road[i] || s.r.own[s.k].cls < 2)) continue; this.street(B, s) }
    for (const t of this.turns[c]) { const i = this.cell(t.x, t.z); if (i < 0 || !w.mod[i]) this.turn(B, t) }
    for (const [x, z, r, k, walk] of this.caps[c]) { const i = this.cell(x, z); if (i < 0 || !w.mod[i]) this.cap(B, x, z, r, k, walk) }
    for (const [i, k] of this.water[c]) this.canal(B, i, k)
    for (const i of this.flat[c]) this.ground(B[LOW], i)
    for (const i of this.prints[c]) { const p = g.prints[i], b = p.owner > 0 ? w.live.get(p.owner) : undefined; if (p.owner > 0 ? !b : p.cell >= 0 && w.mod[p.cell]) continue; this.building(B[SOLID], p, i, !!b?.abandon) }
    for (const [k, x, z, rot, s, light, y] of this.props[c]) { const i = this.cell(x, z); if (i >= 0 && w.mod[i]) continue; if (rail.near(x, z, 5.5) || Math.hypot(x - g.statue[0], z - g.statue[1]) < 13) continue; out.h.push(this.f.add(k, x, w.h(x, z) + y, z, rot, s, hash2(Math.round(x * 7), Math.round(z * 7), 3))); if (light === 1) out.lights.push(x + Math.sin(rot) * 2, z + Math.cos(rot) * 2, 17, 0.72, 0.47, 0.24); else if (light === 2) out.lights.push(x, z, 21, 0.86, 0.66, 0.44) }
    { const [x, z] = g.statue, i = this.cell(x, z); if (i >= 0 && !w.mod[i] && ((i / N) >> 4) * 256 + ((i % N) >> 4) === key) B[SOLID].at(x, w.h(x, z), z, 2.4, () => pemuda(B[SOLID]), S) }
    const x0 = (key & 255) * 16, z0 = (key >> 8) * 16; for (let z = z0; z < z0 + 16; z++) for (let x = x0; x < x0 + 16; x++) { const i = idx(x, z); if (w.road[i]) { if (w.mod[i]) this.player(B, i); this.dress(out, i) } if (w.rail[i] && w.station[i] === 2) out.lights.push((x + 0.5) * CELL - HALF, (z + 0.5) * CELL - HALF, 14, 0.85, 0.95, 1.1) }
    B.forEach((b, k) => { if (!b.i.length) return; const m = new THREE.Mesh(b.build(), this.mats[k]); m.receiveShadow = true; m.castShadow = k === SOLID; m.matrixAutoUpdate = false; if (k !== SOLID) m.renderOrder = -3 + k; out.m.push(m) }); return out
  }

  // ---- streets ----
  private lane(x: number, z: number) { const a = Math.floor((x + HALF) / CELL), b = Math.floor((z + HALF) / CELL); for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) if (inside(a + j, b + k) && this.w.busway[idx(a + j, b + k)]) return true; return false }
  private street(B: MB[], s: Seg) {
    const r = s.r, k = s.k, src = r.own[k], w = this.w, c = src.cls, b = B[c >= 3 && c <= 8 ? HIGH : LOW], lift = 0.05 + (c === 9 ? 0 : c * 0.006)
    const Y = (q: number, o: number) => w.h(r.x[q] + r.nx[q] * o, r.z[q] + r.nz[q] * o) + r.y[q], strip = (m: MB, sa: number, da: number, se: number, de: number, y: number, uv: (o: number, q: number) => [number, number]) => { const v = (q: number, f: number, d: number) => { const o = (f * r.w[q]) / 2 + d; const u = uv(o, q); return m.vert(r.x[q] + r.nx[q] * o, Y(q, o) + y, r.z[q] + r.nz[q] * o, 0, 1, 0, u[0], u[1]) }; const p = v(k, sa, da), n = v(k, se, de), t = v(k + 1, se, de), z = v(k + 1, sa, da); m.i.push(p, t, n, p, z, t) }
    const flat = (l: number) => (o: number, q: number): [number, number] => [(r.x[q] + r.nx[q] * o) / SCALE[l], (r.z[q] + r.nz[q] * o) / SCALE[l]]
    if (c === 9) { b.mat(M.PAVING, 0xc9bfae); strip(b, -1, 0, 1, 0, lift, flat(M.PAVING)); return }
    const cellD = this.cell(r.x[k], r.z[k]), slum = c === 1 && cellD >= 0 && w.district[cellD] === D.Kampung
    if (slum) b.mat(M.CONCRETE, 0xb9b3a6); else b.mat(M.ASPHALT, 0xffffff, s.plain || c < 2 ? 9 : 10, src.lanes, (src.one ? 0 : 1) | (c === 8 && this.lane(r.x[k], r.z[k]) ? 2 : 0))
    strip(b, -1, 0, 1, 0, lift, slum ? flat(M.CONCRETE) : (o, q) => [(o / r.w[q] + 0.5) * src.lanes, r.s[q] / S])
    const up = (r.y[k] + r.y[k + 1]) / 2
    if (up < 0.35) { if (c >= 2 && c <= 6) { const sw = src.link ? 0.7 : c >= 5 ? 2.2 : c >= 3 ? 1.6 : 0.8, p = B[PAVE]; p.mat(M.PAVING, c >= 5 ? 0xcdbfad : 0xc4bdb0); for (const q of [-1, 1]) if (q > 0) strip(p, 1, 0, 1, sw, 0.03, flat(M.PAVING)); else strip(p, -1, -sw, -1, 0, 0.03, flat(M.PAVING)); p.mat(M.CONCRETE, 0xe6e2d8); for (const q of [-1, 1]) if (q > 0) strip(p, 1, -0.02, 1, 0.16, 0.045, flat(M.CONCRETE)); else strip(p, -1, -0.16, -1, 0.02, 0.045, flat(M.CONCRETE)) } return }
    // flyover: parapets, girder and piers on a bridge, retaining walls on its approach
    const m = B[SOLID], P = (q: number, f: number, y: number): V3 => { const o = Math.sign(f) * (r.w[q] / 2 + (Math.abs(f) > 1 ? 0.22 : 0)); return [r.x[q] + r.nx[q] * o, Y(q, o) + y, r.z[q] + r.nz[q] * o] }, open = src.bridge && up > 2.2, down = (q: number) => (open ? -0.95 : -r.y[q] - 0.2)
    m.mat(M.CONCRETE, 0xd3cec2); for (const q of [-1, 1]) { const o = q, e = q * 1.1, A = q > 0 ? k : k + 1, C = q > 0 ? k + 1 : k // walk so the outer face looks outward
      m.quad(P(C, e, down(C)), P(A, e, down(A)), P(A, e, 0.6), P(C, e, 0.6)); m.quad(P(A, o, 0), P(C, o, 0), P(C, o, 0.6), P(A, o, 0.6)); m.quad(P(C, e, 0.6), P(A, e, 0.6), P(A, o, 0.6), P(C, o, 0.6)) }
    if (open) { m.mat(M.CONCRETE, 0xa9a498); m.quad(P(k, 1.1, -0.95), P(k + 1, 1.1, -0.95), P(k + 1, -1.1, -0.95), P(k, -1.1, -0.95)); if (Math.floor(r.s[k] / 17) !== Math.floor(r.s[k + 1] / 17)) { const x = r.x[k], z = r.z[k]; if (this.at(x, z) !== 1) { m.mat(M.CONCRETE, 0xbdb8ac); const h = r.y[k]; m.cyl(x, w.h(x, z) - 0.3, z, 0.55, 0.55, h - 0.7, 10, false); m.at(x, w.h(x, z) + h - 1.7, z, Math.atan2(-r.nz[k], r.nx[k]), () => m.box(0, 0, 0, Math.min(r.w[k] * 0.8, 6), 0.8, 1)) } } }
  }
  /** Kerb return: asphalt out to the arc, then kerb and pavement round the outside. */
  private turn(B: MB[], t: Turn) {
    const w = this.w, b = B[t.c >= 3 ? HIGH : LOW], n = t.o.length, y = 0.046 + t.c * 0.006, V = (m: MB, p: [number, number], d: number) => m.vert(p[0], w.h(p[0], p[1]) + d, p[1], 0, 1, 0, p[0] / 2.4, p[1] / 2.4), tri = (m: MB, a: number, c: number, e: number, A: [number, number], C: [number, number], E: [number, number]) => { if ((C[0] - A[0]) * (E[1] - A[1]) - (C[1] - A[1]) * (E[0] - A[0]) > 0) m.i.push(a, e, c); else m.i.push(a, c, e) }
    b.mat(M.ASPHALT, 0xffffff, 9); const P: [number, number] = [t.x, t.z], c = V(b, P, y), v = t.o.map((q) => V(b, q, y)); for (let k = 0; k + 1 < n; k++) tri(b, c, v[k], v[k + 1], P, t.o[k], t.o[k + 1]); if (!t.walk) return
    const out = (d: number) => t.o.map((q, k): [number, number] => { const a = t.o[Math.max(0, k - 1)], e = t.o[Math.min(n - 1, k + 1)], l = Math.hypot(e[0] - a[0], e[1] - a[1]) || 1; let x = (e[1] - a[1]) / l, z = -(e[0] - a[0]) / l; if (x * (q[0] - P[0]) + z * (q[1] - P[1]) < 0) { x = -x; z = -z } return [q[0] + x * d, q[1] + z * d] }), p = B[PAVE]
    const band = (d0: number, d1: number, h: number) => { const a = out(d0), e = out(d1), i = a.map((q) => V(p, q, h)), j = e.map((q) => V(p, q, h)); for (let k = 0; k + 1 < n; k++) { tri(p, i[k], j[k], j[k + 1], a[k], e[k], e[k + 1]); tri(p, i[k], j[k + 1], i[k + 1], a[k], e[k + 1], a[k + 1]) } }
    p.mat(M.PAVING, t.c >= 5 ? 0xcdbfad : 0xc4bdb0); band(0, t.walk, 0.03); p.mat(M.CONCRETE, 0xe6e2d8); band(-0.02, 0.16, 0.045)
  }
  private cap(B: MB[], x: number, z: number, r: number, c: number, walk: number) {
    const w = this.w, disc = (m: MB, R: number, d: number) => { const o = m.vert(x, w.h(x, z) + d, z, 0, 1, 0, x / 2.4, z / 2.4), n = R < 3 ? 8 : 12; for (let k = 0; k <= n; k++) { const a = (k / n) * 6.28319, X = x + Math.cos(a) * R, Z = z + Math.sin(a) * R; m.vert(X, w.h(X, Z) + d, Z, 0, 1, 0, X / 2.4, Z / 2.4) } for (let k = 0; k < n; k++) m.i.push(o, o + k + 2, o + k + 1) }
    const b = B[c >= 3 ? HIGH : LOW]; b.mat(M.ASPHALT, 0xffffff, 9); disc(b, r, 0.044 + c * 0.006); if (walk) { const p = B[PAVE]; p.mat(M.PAVING, 0xc4bdb0); disc(p, r + walk, 0.03) }
  }
  /** Streets the player has laid or rebuilt, joined node to node. */
  private player(B: MB[], i: number) {
    const w = this.w, t = w.road[i], x = i % N, z = (i / N) | 0, [X, Z] = w.node(i), hw = ROADS[t].half * S, m = w.mask(x, z), b = B[HIGH], p = B[PAVE], y = (a: number, c: number) => w.h(a, c) + 0.1
    const run = (d: number) => { const j = idx(x + DX[d], z + DZ[d]), [a, c] = w.node(j), f = w.mod[j] ? 0.5 : 1, ex = X + (a - X) * f, ez = Z + (c - Z) * f, L = Math.hypot(ex - X, ez - Z) || 1, nx = (ez - Z) / L, nz = -(ex - X) / L
      const q = (m2: MB, o0: number, o1: number, dy: number, uv: (o: number, e: number) => [number, number]) => { const v = (e: number, o: number) => { const px = (e ? ex : X) + nx * o, pz = (e ? ez : Z) + nz * o, u = uv(o, e); return m2.vert(px, y(px, pz) + dy, pz, 0, 1, 0, u[0], u[1]) }; const A = v(0, o0), C = v(0, o1), E = v(1, o1), G = v(1, o0); m2.i.push(A, E, C, A, G, E) }
      b.mat(M.ASPHALT, 0xffffff, t, 0, t === Road.OneWay ? (w.roadDir[i] - 1 === d ? 1 : 2) : w.busway[i]); q(b, -hw, hw, 0, (o, e) => [o / S, e ? 0 : L / S]); p.mat(M.PAVING, 0xc4bdb0); q(p, -hw - 1.6, hw + 1.6, -0.07, (o, e) => [(o + e * 3) / 2.4, (e * L) / 2.4]) }
    for (let d = 0; d < 4; d++) if (m & (1 << d)) run(d); b.mat(M.ASPHALT, 0xffffff, 9, 0, 0); const o = b.vert(X, y(X, Z) + 0.01, Z, 0, 1, 0, 99, 99), n = 12; for (let k = 0; k <= n; k++) { const a = (k / n) * 6.2832; b.vert(X + Math.cos(a) * hw, y(X, Z) + 0.01, Z + Math.sin(a) * hw, 0, 1, 0, 99, 99) } for (let k = 0; k < n; k++) b.i.push(o, o + k + 2, o + k + 1)
  }
  private put(o: Piece, key: string, x: number, z: number, rot: number, s = S, a = 0, d = 0, y = 0) { o.h.push(this.f.add(key, x, this.w.h(x, z) + y, z, rot, s, hash2(x | 0, z | 0, 3), 0xffffff, 999, a, d)) }
  private dress(o: Piece, i: number) {
    const w = this.w, x = i % N, z = (i / N) | 0, [X, Z] = w.node(i), m = w.mask(x, z), half = w.mod[i] ? ROADS[w.road[i]].half * S : this.g.sep[i] + this.g.cw[i] / 2
    if (signalled(w, x, z)) { const off = sigOffset(x, z); for (let d = 0; d < 4; d++) if (m & (1 << d)) { const [a, c] = w.node(idx(x + DX[d], z + DZ[d])), l = Math.hypot(a - X, c - Z) || 1, dx = (a - X) / l, dz = (c - Z) / l, e = half + 0.9; const px = X - dz * -e + dx * e, pz = Z + dx * -e + dz * e; if (this.at(px, pz) !== 1) this.put(o, 'signal:0', px, pz, Math.atan2(dx, dz), S, off, d % 2, 0.05) } }
    if (w.station[i] === 1) { const p: number[] = []; for (let d = 0; d < 4; d++) if (m & (1 << d)) p.push(idx(x + DX[d], z + DZ[d])); const a = w.node(p[0] ?? i), c = w.node(p[1] ?? i); const t = Math.atan2(a[0] - c[0], a[1] - c[1]), k = w.lowRail(i) ? 6.6 : 0 /* older saves have one beside the MRT ramp */; this.put(o, 'halte:0', X + Math.cos(t) * k, Z - Math.sin(t) * k, t + Math.PI / 2, S, 0, 0, 0.08); o.lights.push(X, Z, 12, 0.9, 0.95, 1.05) }
  }

  // ---- water and sports ground ----
  private canal(B: MB[], i: number, k: number) {
    const r = this.rivers[i], p = r.p, w = this.w, n = p.length / 2, j = k / 2, hw = r.w / 2, nor = (q: number): [number, number] => { const a = Math.max(0, q - 1), b = Math.min(n - 1, q + 1), x = p[b * 2] - p[a * 2], z = p[b * 2 + 1] - p[a * 2 + 1], l = Math.hypot(x, z) || 1; return [z / l, -x / l] }
    const n0 = nor(j), n1 = nor(j + 1), L = Math.hypot(p[k + 2] - p[k], p[k + 3] - p[k + 1]), T = Math.max(1, Math.ceil(L / 8)); const pt = (t: number, o: number): [number, number] => [p[k] + (p[k + 2] - p[k]) * t + (n0[0] + (n1[0] - n0[0]) * t) * o, p[k + 1] + (p[k + 3] - p[k + 1]) * t + (n0[1] + (n1[1] - n0[1]) * t) * o]
    for (let q = 0; q < T; q++) { const a = q / T, e = (q + 1) / T, v = (t: number, o: number, y: number): V3 => { const c = pt(t, o); return [c[0], w.h(c[0], c[1]) + y, c[1]] }; B[PAVE].mat(M.PAINT, 0x3a463c, 22, 0); B[PAVE].quad(v(a, hw, 0.02), v(a, -hw, 0.02), v(e, -hw, 0.02), v(e, hw, 0.02))
      const mid = pt((a + e) / 2, 0); if (this.at(mid[0], mid[1]) === 1) continue; const m = B[SOLID]; m.mat(M.STONE, 0xb9b2a4); for (const s of [-1, 1]) { const A = s > 0 ? a : e, C = s > 0 ? e : a, o = s * (hw + 0.5), i2 = s * hw; m.quad(v(C, o, -0.2), v(A, o, -0.2), v(A, o, 0.7), v(C, o, 0.7)); m.quad(v(A, i2, 0), v(C, i2, 0), v(C, i2, 0.7), v(A, i2, 0.7)); m.quad(v(C, o, 0.7), v(A, o, 0.7), v(A, i2, 0.7), v(C, i2, 0.7)) } }
  }
  private poly(b: MB, p: Float32Array, y: (x: number, z: number) => number, l: number) {
    const v: THREE.Vector2[] = []; for (let i = 0; i < p.length; i += 2) v.push(new THREE.Vector2(p[i], p[i + 1])); const f = THREE.ShapeUtils.triangulateShape(v, []), k = b.p.length / 3; for (const q of v) b.vert(q.x, y(q.x, q.y), q.y, 0, 1, 0, q.x / SCALE[l], q.y / SCALE[l])
    for (const [a, c, e] of f) { const A = v[a], C = v[c], E = v[e]; if ((C.x - A.x) * (E.y - A.y) - (C.y - A.y) * (E.x - A.x) > 0) b.i.push(k + a, k + e, k + c); else b.i.push(k + a, k + c, k + e) }
  }
  private ground(b: MB, i: number) {
    const { kind, p } = this.g.areas[i], h = (x: number, z: number) => this.w.h(x, z) + (kind === 1 ? 0.06 : 0.08); let A = 0; for (let k = 0, j = p.length - 2; k < p.length; j = k, k += 2) A += p[j] * p[k + 1] - p[k] * p[j + 1]; A = Math.abs(A / 2) / (S * S)
    if (kind === 1 && A > 2500) b.mat(M.GRASS, 0xa8e07c); else if (kind === 1) b.mat(M.PAINT, pickOf([0x2f6f5a, 0x35618f, 0xa4553a, 0x3f7d52], hash2(i, 3, 1)), 200, 0); else if (kind === 2) b.mat(M.PAINT, 0x37a9cc, 20, 0); else b.mat(M.PAINT, 0x3d5048, 20, 0)
    this.poly(b, p, h, kind === 1 && A > 2500 ? M.GRASS : M.PAINT)
    if (kind === 1) { b.mat(M.PAINT, 0xe8e8e0, 190, 0); const n = p.length / 2; let cx = 0, cz = 0; for (let k = 0; k < n; k++) { cx += p[k * 2] / n; cz += p[k * 2 + 1] / n } const at = (k: number, f: number): V3 => { const x = cx + (p[k * 2] - cx) * f, z = cz + (p[k * 2 + 1] - cz) * f; return [x, h(x, z) + 0.02, z] }, t = 0.16 / Math.max(3, Math.sqrt(A) * 0.33); for (let k = 0; k < n; k++) { const e = (k + 1) % n, q = [at(k, 0.9), at(e, 0.9), at(e, 0.9 - t), at(k, 0.9 - t)] as [V3, V3, V3, V3], up = (q[1][2] - q[0][2]) * (q[2][0] - q[0][0]) - (q[1][0] - q[0][0]) * (q[2][2] - q[0][2]); if (up > 0) b.quad(...q); else b.quad(q[3], q[2], q[1], q[0]) } }
  }

  // ---- buildings ----
  private building(b: MB, p: Print, id: number, ruin: boolean) {
    const n = p.p.length / 2, w = this.w, r = hash2(id, 1, 9), r2 = hash2(id, 2, 9), r3 = hash2(id, 3, 9), y0 = w.h(p.cx, p.cz), st = p.style, top = p.h, seed = (r * 250) | 0, P: [number, number][] = []; for (let k = n - 1; k >= 0; k--) P.push([p.p[k * 2], p.p[k * 2 + 1]]) // counter-clockwise from above
    if (st === 99) return; if (st >= 20) { icon(b, KEYS[st - 20], p.p, y0, top, seed, S); return }
    const tone = (c: number) => (ruin ? 0x7a736a : c), edges = (y1: number, y2: number, f: (L: number) => [number, number, number, number] | undefined, o = 0) => { for (let k = 0; k < n; k++) { const a = P[k], c = P[(k + 1) % n], L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (L < 0.05) continue; const nx = (-(c[1] - a[1]) / L) * o, nz = ((c[0] - a[0]) / L) * o, ex = nz, ez = -nx; b.quad([a[0] + nx - ex, y0 + y1, a[1] + nz - ez], [c[0] + nx + ex, y0 + y1, c[1] + nz + ez], [c[0] + nx + ex, y0 + y2, c[1] + nz + ez], [a[0] + nx - ex, y0 + y2, a[1] + nz - ez], f(L)) } }
    const F = 3.7 * S, floors = Math.max(1, Math.round(top / F)), win = (u: number) => (L: number): [number, number, number, number] => [0, 0, Math.max(1, Math.round(L / u)), floors], cap = (y: number, l: number, c: number) => { b.mat(l, tone(c)); this.poly(b, p.p, () => y0 + y, l) }
    const parapet = (h: number, c: number) => { b.mat(M.CONCRETE, tone(c)); edges(top, top + h, () => undefined); for (let k = 0; k < n; k++) { const a = P[k], e = P[(k + 1) % n], L = Math.hypot(e[0] - a[0], e[1] - a[1]); if (L < 0.4) continue; const nx = ((e[1] - a[1]) / L) * 0.2, nz = (-(e[0] - a[0]) / L) * 0.2; b.quad([e[0] + nx, y0 + top, e[1] + nz], [a[0] + nx, y0 + top, a[1] + nz], [a[0] + nx, y0 + top + h, a[1] + nz], [e[0] + nx, y0 + top + h, e[1] + nz]); b.quad([a[0], y0 + top + h, a[1]], [e[0], y0 + top + h, e[1]], [e[0] + nx, y0 + top + h, e[1] + nz], [a[0] + nx, y0 + top + h, a[1] + nz]) } }
    // bounding box along the longest wall
    let bi = 0, bl = 0; for (let k = 0; k < n; k++) { const a = P[k], c = P[(k + 1) % n], L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (L > bl) { bl = L; bi = k } } const A0 = P[bi], A1 = P[(bi + 1) % n], ux = (A1[0] - A0[0]) / bl, uz = (A1[1] - A0[1]) / bl; let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9, ar = 0; P.forEach((q, k) => { const u = q[0] * ux + q[1] * uz, v = -q[0] * uz + q[1] * ux; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); const e = P[(k + 1) % n]; ar += q[0] * e[1] - e[0] * q[1] }); ar = Math.abs(ar / 2)
    const lu = u1 - u0, lv = v1 - v0, box = ar / Math.max(0.01, lu * lv), wp = (u: number, v: number, y: number): V3 => [u * ux - v * uz, y0 + y, u * uz + v * ux], um = (u0 + u1) / 2, vm = (v0 + v1) / 2
    const crate = (fu: number, fv: number, h: number, c: number, l: number = M.CONCRETE) => { const hu = (lu * fu) / 2, hv = (lv * fv) / 2; b.mat(l, tone(c)); const q = [wp(um - hu, vm + hv, 0), wp(um + hu, vm + hv, 0), wp(um + hu, vm - hv, 0), wp(um - hu, vm - hv, 0)]; for (let k = 0; k < 4; k++) { const a = q[k], c2 = q[(k + 1) % 4]; b.quad([a[0], y0 + top, a[2]], [c2[0], y0 + top, c2[2]], [c2[0], y0 + top + h, c2[2]], [a[0], y0 + top + h, a[2]]) } b.quad([q[0][0], y0 + top + h, q[0][2]], [q[1][0], y0 + top + h, q[1][2]], [q[2][0], y0 + top + h, q[2][2]], [q[3][0], y0 + top + h, q[3][2]]) }

    if (st === 4) { // office tower: glass between floor bands
      const g = tone(pickOf(GLASS, r)), c = tone(pickOf(CLAD, r2)), lob = F * 1.6; b.mat(M.GLASS, g, seed, 2, 90); edges(-0.3, lob, (L) => [0, 0, Math.max(1, Math.round(L / 2.8)), 1]); b.mat(M.GLASS, g, seed, 1, 120 + ((r3 * 90) | 0)); edges(lob, top, (L) => [0, 0, Math.max(1, Math.round(L / 2.4)), Math.max(1, floors - 2)])
      const fh = (top - lob) / Math.max(1, floors - 2), t = r3 < 0.5 ? 0.95 : 0.7; b.mat(M.ACP, c); for (let k = 0; k <= floors - 2; k++) edges(lob + k * fh - t, lob + k * fh + 0.02, () => undefined, 0.36)
      if (r2 > 0.55) for (let k = 0; k < n; k++) { const a = P[k], e = P[(k + 1) % n], L = Math.hypot(e[0] - a[0], e[1] - a[1]), m = Math.floor(L / 4.8); if (m < 1 || n > 40) continue; const tx = (e[0] - a[0]) / L, tz = (e[1] - a[1]) / L; for (let q = 0; q <= m; q++) { const x = a[0] + tx * (L * q) / m, z = a[1] + tz * (L * q) / m, o = 0.46; b.quad([x - tx * 0.2 - tz * o, y0 + lob, z - tz * 0.2 + tx * o], [x + tx * 0.2 - tz * o, y0 + lob, z + tz * 0.2 + tx * o], [x + tx * 0.2 - tz * o, y0 + top, z + tz * 0.2 + tx * o], [x - tx * 0.2 - tz * o, y0 + top, z - tz * 0.2 + tx * o]) } }
      cap(top, M.CONCRETE, 0xa8a59c); parapet(1.6, c); crate(0.5, 0.5, 2.6, c, M.ACP); if (top > 120) { b.mat(M.METAL, 0xc8ccce); const q = wp(um, vm, 0); b.cyl(q[0], y0 + top + 2.6, q[2], 0.35, 0.08, top * 0.09, 6); b.mat(M.LAMP, 0xff3020, 80, 2); b.box(q[0], y0 + top + 2.6 + top * 0.09, q[2], 0.5, 0.5, 0.5) } return
    }
    if (st === 5) { // flats and hotels: rendered walls with slab edges and balconies
      const c = tone(pickOf(FLATS, r)), s = r3 < 0.6; b.mat(M.FACADE, c, seed, 62, 0); edges(-0.3, top, win(2.3)); b.mat(M.PLASTER, tone(s ? 0xf2eee4 : 0xbfb6a6)); const o = s ? 0.55 : 0.16; for (let k = 1; k < floors; k++) { const y = (k * top) / floors; edges(y - 0.12, y + (s ? 0.42 : 0.1), () => undefined, o); if (s) for (let q = 0; q < n; q++) { const a = P[q], e = P[(q + 1) % n], L = Math.hypot(e[0] - a[0], e[1] - a[1]); if (L < 1.5) continue; const nx = (-(e[1] - a[1]) / L) * o, nz = ((e[0] - a[0]) / L) * o; b.quad([a[0] + nx - nz, y0 + y + 0.42, a[1] + nz + nx], [e[0] + nx + nz, y0 + y + 0.42, e[1] + nz - nx], [e[0], y0 + y + 0.42, e[1]], [a[0], y0 + y + 0.42, a[1]]) } }
      cap(top, M.CONCRETE, 0xb0aca2); parapet(1, c); crate(0.35, 0.4, 2.4, c); return
    }
    if (st === 3 || st === 6 || st === 2) { // mid-rise, malls, shop rows
      const glass = st === 3 ? r < 0.45 : st === 6 ? r < 0.2 : false, c = tone(glass ? pickOf(GLASS, r2) : pickOf(st === 2 ? WALLS : CLAD.concat(WALLS), r2)); b.mat(M.FACADE, c, seed, glass ? 34 : st === 6 ? 150 : 84, glass ? 185 : 0); edges(-0.3, top, win(st === 6 ? 4.6 : 2.3), 0.2)
      if (st !== 2 || r3 < 0.6) { b.mat(M.CONCRETE, tone(st === 3 ? 0xddd8cc : 0xcfc8ba)); for (let k = 1; k < floors; k++) edges((k * top) / floors - 0.14, (k * top) / floors + 0.14, () => undefined, 0.42) }
      if (st === 2) { b.mat(M.SENG, tone(pickOf([0xb0453a, 0x3f7f5a, 0x35618f, 0xc98a2a, 0x8a8f90], r3))); for (let k = 0; k < n; k++) { const a = P[k], e = P[(k + 1) % n], L = Math.hypot(e[0] - a[0], e[1] - a[1]); if (L < 2.5) continue; const nx = (-(e[1] - a[1]) / L) * 0.9, nz = ((e[0] - a[0]) / L) * 0.9; b.quad([a[0] + nx, y0 + 1.75, a[1] + nz], [e[0] + nx, y0 + 1.75, e[1] + nz], [e[0], y0 + 2.15, e[1]], [a[0], y0 + 2.15, a[1]]) } }
      cap(top, M.CONCRETE, st === 6 ? 0xc6c3ba : 0xa9a398); parapet(st === 2 ? 0.55 : 0.8, c); if (box > 0.6 && ar > 60) crate(0.22, 0.26, 1.7, 0xc2beb4); return
    }
    if (st === 8) { // arena: colonnade under a membrane shell
      b.mat(M.FACADE, tone(0xd9d4c8), seed, 70, 0); edges(-0.3, top * 0.72, (L) => [0, 0, Math.max(1, Math.round(L / 3.4)), 3]); b.mat(M.MEMBRANE, tone(0xeeede6)); const ring = (f: number, o: number): [number, number][] => P.map(([x, z]) => [p.cx + (x - p.cx) * f + Math.sign(x - p.cx) * o, p.cz + (z - p.cz) * f + Math.sign(z - p.cz) * o]); const R = [[1, 0.9, 0.7], [0.82, 0, 0.94], [0.5, 0, 1.08], [0.02, 0, 1.13]].map(([f, o, y]) => ({ q: ring(f, o), y: y * top }))
      for (let l = 0; l < 3; l++) for (let k = 0; k < n; k++) { const e = (k + 1) % n, a = R[l], c = R[l + 1]; b.quad([a.q[k][0], y0 + a.y, a.q[k][1]], [a.q[e][0], y0 + a.y, a.q[e][1]], [c.q[e][0], y0 + c.y, c.q[e][1]], [c.q[k][0], y0 + c.y, c.q[k][1]]) } return
    }
    // houses, kampung and mosques
    const wall = tone(st === 7 ? 0xf2efe6 : pickOf(WALLS, r)); b.mat(M.FACADE, wall, seed, st === 1 ? 142 : 122, 0); edges(-0.3, top, win(st === 1 ? 2.1 : 2.7))
    if (st === 7) { cap(top, M.CONCRETE, 0xd9d6cc); parapet(0.5, 0xf2efe6); const q = wp(um, vm, 0), R = Math.min(5, Math.min(lu, lv) * 0.3), c = pickOf([0x2f8f5a, 0xd9b23a, 0x3f86a8, 0xe9ecea], r2); b.mat(M.PLASTER, wall); b.cyl(q[0], y0 + top, q[2], R * 0.96, R * 0.96, R * 0.35, 16, false); b.mat(M.CERAMIC, tone(c)); b.lathe(q[0], y0 + top + R * 0.35, q[2], [[R, 0], [R * 0.98, R * 0.3], [R * 0.8, R * 0.68], [R * 0.45, R * 0.95], [0.02, R * 1.2]], 18, false, true); const t = wp(u0 + 0.7, v0 + 0.7, 0), h = top * 1.9 + 3; b.mat(M.PLASTER, wall); b.cyl(t[0], y0, t[2], 0.55, 0.45, h, 8); b.mat(M.CERAMIC, tone(c)); b.lathe(t[0], y0 + h, t[2], [[0.7, 0], [0.6, 0.5], [0.02, 1.5]], 8, false, true); return }
    const seng = st === 1 && r2 < 0.24, l = seng ? M.SENG : M.ROOFTILE, col = tone(pickOf(seng ? SENG : TILES, r3))
    if (Math.max(lu, lv) > Math.min(lu, lv) * 4.5) { cap(top, M.SENG, 0xb9bfc2); parapet(0.18, 0xd9dcdc) } // shelters and canopies
    else if (box > 0.84 && lv > 1.2) { const o = 0.42, a = u0 - o, e = u1 + o, c = v0 - o, d = v1 + o, long = lu >= lv, half = (long ? d - c : e - a) / 2, rise = half * (seng ? 0.3 : 0.52), hip = st === 1 && r3 < 0.55 ? 0 : half * 0.9, y = top - 0.1; b.mat(l, col)
      // eaves corners, counter-clockwise from above, then the ridge
      const q = long ? [wp(a, d, y), wp(e, d, y), wp(e, c, y), wp(a, c, y)] : [wp(e, d, y), wp(e, c, y), wp(a, c, y), wp(a, d, y)], R0 = long ? wp(a + hip, vm, y + rise) : wp(um, d - hip, y + rise), R1 = long ? wp(e - hip, vm, y + rise) : wp(um, c + hip, y + rise); b.quad(q[0], q[1], R1, R0); b.quad(q[2], q[3], R0, R1); if (hip) { b.quad(q[1], q[2], R1, R1); b.quad(q[3], q[0], R0, R0) } else { b.mat(M.PLASTER, wall); b.quad(q[1], q[2], R1, R1); b.quad(q[3], q[0], R0, R0) }
      if (st === 0 && r2 > 0.7) { const t = wp(um + lu * 0.2, vm + lv * 0.22, 0); b.mat(M.PLASTIC, 0xe07a2a); b.cyl(t[0], y0 + top + rise * 0.55, t[2], 0.42, 0.42, 1, 8) } }
    else { cap(top, st === 1 ? M.SENG : M.ROOFTILE, col); if (st === 0) parapet(0.25, 0xe6ded0) }
  }

  private base: Uint8Array | null = null
  /** Share of each 2.5-unit square a polygon covers, so that edges stay smooth between squares. */
  private fill(p: Float32Array, o: Float32Array) {
    let z0 = 1e9, z1 = -1e9; const n = p.length / 2, U = 4; for (let i = 0; i < n; i++) { z0 = Math.min(z0, p[i * 2 + 1]); z1 = Math.max(z1, p[i * 2 + 1]) }
    for (let v = Math.max(0, Math.floor((z0 + HALF) * PX * U)); v <= Math.min(Q * U - 1, (z1 + HALF) * PX * U); v++) { const y = (v + 0.5) / (PX * U) - HALF, xs: number[] = []; for (let i = 0, j = n - 1; i < n; j = i++) { const a = p[i * 2 + 1], b = p[j * 2 + 1]; if (a > y !== b > y) xs.push((p[i * 2] + ((y - a) / (b - a)) * (p[j * 2] - p[i * 2]) + HALF) * PX) } xs.sort((a, b) => a - b); const R = (v >> 2) * Q
      for (let k = 0; k + 1 < xs.length; k += 2) { const a = Math.max(0, xs[k]), b = Math.min(Q, xs[k + 1]); for (let x = Math.floor(a); x < b; x++) o[R + x] = Math.min(1, o[R + x] + (Math.min(b, x + 1) - Math.max(a, x)) / U) } }
  }
  private soften(a: Float32Array, r: number, times = 2) { const t = new Float32Array(Q * Q), k = 1 / (2 * r + 1); for (let n = 0; n < times; n++) for (const [src, dst, step, row] of [[a, t, 1, Q], [t, a, Q, 1]] as const) for (let l = 0; l < Q; l++) { const o = l * row; let s = 0; for (let i = -r; i <= r; i++) s += src[o + Math.max(0, i) * step]; for (let i = 0; i < Q; i++) { dst[o + i * step] = s * k; s += src[o + Math.min(Q - 1, i + r + 1) * step] - src[o + Math.max(0, i - r) * step] } } }
  /** Ground cover as smooth fields, read as contours by the shader: r paved, g bare earth, b asphalt; grass is what is left. */
  kinds(out: Uint8Array) {
    const w = this.w
    if (!this.base) {
      const F = () => new Float32Array(Q * Q), near = F(), park = F(), earth = F(), lot = F(), gain = F(), slum = F(), o = (this.base = new Uint8Array(Q * Q * 4))
      for (const p of this.g.prints) this.fill(p.p, near); const wide = near.slice(); this.soften(near, 2); this.soften(wide, 5)
      for (const a of this.g.areas) if (a.kind === 5) this.fill(a.p, park); else if (a.kind === 6) this.fill(a.p, earth); else if (a.kind === 4) this.fill(a.p, lot); for (const f of [park, earth, lot]) this.soften(f, 1, 1)
      for (let z = 0; z < Q; z++) for (let x = 0; x < Q; x++) { const d = w.district[idx(x >> 3, z >> 3)], i = z * Q + x; gain[i] = d === D.CBD || d === D.Commercial ? 1 : d === D.Senayan ? 0.25 : 0; slum[i] = d === D.Kampung ? 1 : 0 } this.soften(gain, 9); this.soften(slum, 9)
      for (let z = 0; z < Q; z++) for (let x = 0; x < Q; x++) { const i = z * Q + x, n = noise2(x * 0.09, z * 0.09, 77), yard = near[i] * 2.1 + (wide[i] * 5 - near[i] * 2.1) * gain[i], pv = Math.max(yard, slum[i] * (0.35 + n * 0.75) + near[i] * slum[i]) * (1 - park[i]); o[i * 4] = Math.min(1, pv) * 255; o[i * 4 + 1] = Math.min(1, Math.max(earth[i], slum[i] * 0.85)) * 255; o[i * 4 + 2] = Math.min(1, lot[i]) * 255; o[i * 4 + 3] = 255 }
    }
    out.set(this.base)
    // plots built on since: a rounded yard round the new building
    for (let i = 0; i < NN; i++) if (w.mod[i] && w.bld[i]) { const same = (d: number) => { const x = (i % N) + DX[d], z = ((i / N) | 0) + DZ[d]; return inside(x, z) && w.bld[idx(x, z)] === w.bld[i] }, e = [0, 1, 2, 3].map((d) => (same(d) ? 9 : 2.9)), x0 = (i % N) * 8, z0 = ((i / N) | 0) * 8; for (let z = 0; z < 8; z++) for (let x = 0; x < 8; x++) { const u = x - 3.5, v = z - 3.5, a = Math.max(0, u > 0 ? u - e[1] + 1.4 : -u - e[3] + 1.4), b = Math.max(0, v > 0 ? v - e[2] + 1.4 : -v - e[0] + 1.4), k = ((z0 + z) * Q + x0 + x) * 4; out[k] = Math.max(out[k], Math.min(255, Math.max(0, (0.5 + (1.4 - Math.hypot(a, b)) * 0.5) * 255))) } }
  }
}
export const KIND_RES = Q
