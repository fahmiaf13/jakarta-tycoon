import * as THREE from 'three'
import { N, idx, inside, wx, DX, DZ, Road, Terrain, District as D, ROADS, Zone } from '../core/constants'
import { M, SCALE } from './textures'
import { MB } from './models/builder'
import { makeUber } from './uber'
import type { World } from '../world/world'
import type { Handle, InstanceField } from './instances'
import { hash2 } from '../core/rng'
import { signalled, sigOffset } from '../world/junctions'
import { RealCity } from './realcity'

const cnt = (m: number) => (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + ((m >> 3) & 1)
const ANG = [Math.PI, Math.PI / 2, 0, -Math.PI / 2] // rotation that maps local +z to direction d

/** Builds the merged street mesh of a 16×16-cell chunk and dresses it with street furniture. */
export class Roads {
  group = new THREE.Group(); private mat = makeUber('road')
  private ch = new Map<number, { m: THREE.Mesh | null; h: Handle[]; lights: number[] }>()
  private w: World; private f: InstanceField
  /** Set on a true-shape map, where it draws the streets and buildings instead of the tiles below. */
  real: RealCity | null = null; private rc = new Map<number, { m: THREE.Mesh[]; h: Handle[]; lights: number[] }>()
  constructor(w: World, f: InstanceField) { this.w = w; this.f = f; if (w.real) this.real = new RealCity(w, f) }
  lights(): number[] { const o: number[] = []; for (const c of [...this.ch.values(), ...this.rc.values()]) for (const v of c.lights) o.push(v); return o }
  build(key: number) {
    if (this.real) { const q = this.rc.get(key); if (q) { for (const m of q.m) { this.group.remove(m); m.geometry.dispose() } for (const h of q.h) this.f.remove(h) } const p = this.real.build(key); this.rc.set(key, p); for (const m of p.m) this.group.add(m); return }
    const cz = key >> 8, cx = key & 255, w = this.w, old = this.ch.get(key)
    if (old) { if (old.m) { this.group.remove(old.m); old.m.geometry.dispose() } for (const h of old.h) this.f.remove(h) }
    const b = new MB(), rec = { m: null as THREE.Mesh | null, h: [] as Handle[], lights: [] as number[] }; this.ch.set(key, rec)
    for (let z = cz * 16; z < Math.min(N, cz * 16 + 16); z++) for (let x = cx * 16; x < Math.min(N, cx * 16 + 16); x++) { if (!inside(x, z)) continue; const i = idx(x, z); if (w.road[i]) { this.tile(b, x, z); this.dress(rec, x, z) } else this.offroad(rec, x, z); this.extras(rec, x, z) }
    if (b.i.length) { const g = b.build(); rec.m = new THREE.Mesh(g, this.mat); rec.m.receiveShadow = true; rec.m.castShadow = false; rec.m.matrixAutoUpdate = false; this.group.add(rec.m) }
  }
  private tile(b: MB, x: number, z: number) {
    const w = this.w, i = idx(x, z), t = w.road[i], R = ROADS[t], hw = R.half, m = w.mask(x, z), n = cnt(m), X = wx(x), Z = wx(z), sig = signalled(w, x, z), CUR = 0.17
    const H = (a: number, c: number) => w.h(X + a, Z + c) + 0.02, up = (a: number, c: number, q: number): [number, number, number] => [X + a, H(a, c) + q, Z + c]
    const bw = w.busway[i], hwArm = (d: number) => { const q = w.road[idx(x + DX[d], z + DZ[d])]; return Math.min(hw, ROADS[q].half) }
    const od = w.roadDir[i] - 1
    // vertex with explicit (across, along) marking coordinates
    const rv = (a: number, c: number, u: number, v: number) => b.vert(X + a, H(a, c), Z + c, 0, 1, 0, u, v)
    /** strip along direction d from distance s0 to s1 (from tile centre) */
    const arm = (d: number, s0: number, s1: number, half: number, flag: number, type = t) => {
      const dx = DX[d], dz = DZ[d], lx = dz, lz = -dx; b.mat(M.ASPHALT, 0xffffff, type, flag, type === Road.OneWay ? (od === d ? 1 : 2) : bw); const S = 2
      for (let k = 0; k < S; k++) { const p = s0 + ((s1 - s0) * k) / S, q = s0 + ((s1 - s0) * (k + 1)) / S; const a = rv(dx * p + lx * half, dz * p + lz * half, half, 10 - p), c = rv(dx * p - lx * half, dz * p - lz * half, -half, 10 - p), e = rv(dx * q - lx * half, dz * q - lz * half, -half, 10 - q), g = rv(dx * q + lx * half, dz * q + lz * half, half, 10 - q); b.i.push(a, c, e, a, e, g) }
    }
    const nearSig = (d: number) => { const a = x + DX[d], c = z + DZ[d]; return signalled(w, a, c) ? 1 : 0 }
    const walk = t === Road.Highway ? M.CONCRETE : M.PAVING, wc = t === Road.Highway ? 0xd8d4c8 : t === Road.Arterial ? 0xcdbfad : w.district[i] === D.OldTown ? 0xb5a28c : w.district[i] === D.Kampung ? 0xb3aa9b : 0xc4bdb0
    if (n === 2 && (m === 3 || m === 6 || m === 12 || m === 9)) { // curve
      const [d0, d1] = m === 3 ? [0, 1] : m === 6 ? [1, 2] : m === 12 ? [2, 3] : [3, 0], kx = (DX[d0] + DX[d1]) * 10, kz = (DZ[d0] + DZ[d1]) * 10, a0 = Math.atan2(DZ[d0] * 10 - kz, DX[d0] * 10 - kx); let a1 = Math.atan2(DZ[d1] * 10 - kz, DX[d1] * 10 - kx); let da = a1 - a0; while (da > Math.PI) da -= 6.28318; while (da < -Math.PI) da += 6.28318; a1 = a0 + da; const S = 10
      const P = (r: number, k: number): [number, number] => { const a = a0 + (da * k) / S; return [kx + Math.cos(a) * r, kz + Math.sin(a) * r] }, sgn = da > 0 ? 1 : -1
      const strip = (r0: number, r1: number, y0: number, y1: number, set: () => void) => { set(); for (let k = 0; k < S; k++) { const a = P(r0, k), c = P(r0, k + 1), e = P(r1, k + 1), g = P(r1, k); const q = [up(a[0], a[1], y0), up(c[0], c[1], y0), up(e[0], e[1], y1), up(g[0], g[1], y1)] as [number, number, number][]; if (sgn > 0) b.quad(q[3], q[2], q[1], q[0]); else b.quad(q[0], q[1], q[2], q[3]) } }
      b.mat(M.ASPHALT, 0xffffff, t, 0, t === Road.OneWay ? 1 : bw); for (let k = 0; k < S; k++) { const v = (kk: number, r: number) => { const p = P(r, kk); return rv(p[0], p[1], r - 10, (kk / S) * 15.7) }; const a = v(k, 10 - hw), c = v(k + 1, 10 - hw), e = v(k + 1, 10 + hw), g = v(k, 10 + hw); if (sgn > 0) b.i.push(a, e, c, a, g, e); else b.i.push(a, c, e, a, e, g) }
      const set = () => b.mat(walk, wc), curb = () => b.mat(M.CONCRETE, 0xe6e2d8)
      if (10 - hw > 0.3) { strip(0.01, 10 - hw - 0.18, CUR, CUR, set); strip(10 - hw - 0.18, 10 - hw, CUR, CUR, curb); strip(10 - hw, 10 - hw + 0.001, CUR, 0, curb) }
      strip(10 + hw + 0.18, 10 + hw, CUR, CUR, () => { curb() }); strip(10 + hw, 10 + hw + 0.18, CUR, CUR, curb); strip(10 + hw - 0.001, 10 + hw, 0, CUR, curb)
      set(); for (let k = 0; k < S; k++) { const out = (kk: number): [number, number] => { const a = a0 + (da * kk) / S, c = Math.cos(a), s = Math.sin(a), q = 20 / Math.max(Math.abs(c), Math.abs(s)); return [kx + c * q, kz + s * q] }; const a = P(10 + hw + 0.18, k), c = P(10 + hw + 0.18, k + 1), e = out(k + 1), g = out(k), q = [up(a[0], a[1], CUR), up(c[0], c[1], CUR), up(e[0], e[1], CUR), up(g[0], g[1], CUR)] as [number, number, number][]; if (sgn > 0) b.quad(q[3], q[2], q[1], q[0]); else b.quad(q[0], q[1], q[2], q[3]); if (k === S / 2 - 1) { const kk: [number, number] = [kx - Math.sign(kx) * 20, kz - Math.sign(kz) * 20]; const o0 = out(S / 2); void o0; void kk } }
      if (t === Road.Arterial || t === Road.Highway) { strip(9.6, 10.4, 0.28, 0.28, () => b.mat(t === Road.Highway ? M.CONCRETE : M.GRASS, 0xffffff)); strip(9.6, 9.601, 0.28, 0, curb); strip(10.399, 10.4, 0, 0.28, curb) }
      return
    }
    // junction or straight: carriageway = centre block ∪ arms
    const arms = [0, 1, 2, 3].map((d) => (m & (1 << d) ? hwArm(d) : 0)); let main = -1 // through axis for minor junctions
    if (!sig && n >= 2) { if ((m & 5) === 5 && (n === 2 || Math.min(arms[0], arms[2]) >= Math.max(arms[1], arms[3]))) main = 0; else if ((m & 10) === 10) main = 1 }
    let bx: number, bz: number // centre block half extents
    if (main >= 0 || n <= 1) {
      const ds = main === 0 ? [0, 2] : main === 1 ? [1, 3] : [0, 1, 2, 3].filter((d) => m & (1 << d)); if (!ds.length) ds.push(0, 2)
      for (const d of ds) arm(d, n <= 1 ? -hw * 0.7 : 0, 10, hw, nearSig(d)); for (let d = 0; d < 4; d++) if (m & (1 << d) && !ds.includes(d)) arm(d, hw, 10, arms[d], 0, w.road[idx(x + DX[d], z + DZ[d])] === Road.Highway ? t : Math.min(t === 5 ? 1 : t, w.road[idx(x + DX[d], z + DZ[d])]))
      const vert = ds[0] % 2 === 0; bx = vert ? hw : n <= 1 ? hw * 0.7 : 10; bz = vert ? (n <= 1 ? hw * 0.7 : 10) : hw; if (n > 1) { if (vert) bz = 0; else bx = 0 }
      for (const d of ds) arms[d] = hw
      if ((t === Road.Arterial || t === Road.Highway) && n >= 2) for (const d of ds) { const hy = 0.26, a = 0.38, dx = DX[d], dz = DZ[d], lx = dz, lz = -dx, e = nearSig(d) ? 5.2 : 10, P = (s: number, q: number, y: number) => up(dx * s + lx * q, dz * s + lz * q, y), wide = n >= 3 && t !== Road.Highway ? 4 : 0; if (wide >= e) continue; const g = t === Road.Highway
        if (g) { b.mat(M.CONCRETE, 0xd8d5cc); b.quad(P(wide, 0.3, 0), P(e, 0.3, 0), P(e, 0.1, 0.95), P(wide, 0.1, 0.95)); b.quad(P(e, -0.3, 0), P(wide, -0.3, 0), P(wide, -0.1, 0.95), P(e, -0.1, 0.95)); b.quad(P(wide, 0.1, 0.95), P(e, 0.1, 0.95), P(e, -0.1, 0.95), P(wide, -0.1, 0.95)) }
        else { b.mat(M.CONCRETE, 0xe6e2d8); b.quad(P(wide, a, 0), P(e, a, 0), P(e, a, hy), P(wide, a, hy)); b.quad(P(e, -a, 0), P(wide, -a, 0), P(wide, -a, hy), P(e, -a, hy)); b.quad(P(e, a, 0), P(e, -a, 0), P(e, -a, hy), P(e, a, hy)); b.mat(M.GRASS, 0xb8e08a); b.quad(P(wide, a, hy), P(e, a, hy), P(e, -a, hy), P(wide, -a, hy)) } }
    } else {
      bx = Math.max(arms[0], arms[2], n === 3 && !(m & 1 && m & 4) ? 0 : 0) || hw; bz = Math.max(arms[1], arms[3]) || hw
      b.mat(M.ASPHALT, 0xffffff, 9, 0, 0); const a = rv(-bx, bz, 99, 99), c = rv(bx, bz, 99, 99), e = rv(bx, -bz, 99, 99), g = rv(-bx, -bz, 99, 99); b.i.push(a, c, e, a, e, g)
      for (let d = 0; d < 4; d++) if (m & (1 << d)) { const s = d % 2 ? bx : bz; if (s < 10) arm(d, s, 10, arms[d], 0) }
    }
    // sidewalks: complement on a cut grid, with kerbs and rounded corners
    const cut = (v: number[]) => [...new Set(v.map((q) => Math.round(q * 1000) / 1000))].filter((q) => q >= -10 && q <= 10).sort((p, q) => p - q)
    const xs = cut([-10, 10, -arms[0], arms[0], -arms[2], arms[2], -bx, bx]), zs = cut([-10, 10, -arms[1], arms[1], -arms[3], arms[3], -bz, bz])
    const isR = (a: number, c: number) => { if (Math.abs(a) > 10 || Math.abs(c) > 10) return true; if (Math.abs(a) < bx && Math.abs(c) < bz) return true; if (Math.abs(a) < arms[0] && c < 0 && arms[0]) return true; if (Math.abs(a) < arms[2] && c > 0 && arms[2]) return true; if (Math.abs(c) < arms[1] && a > 0 && arms[1]) return true; return Math.abs(c) < arms[3] && a < 0 && arms[3] > 0 }
    for (let p = 0; p < xs.length - 1; p++) for (let q = 0; q < zs.length - 1; q++) {
      const x0 = xs[p], x1 = xs[p + 1], z0 = zs[q], z1 = zs[q + 1]; if (x1 - x0 < 0.02 || z1 - z0 < 0.02) continue; const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; if (isR(cx, cz)) continue
      const rE = x1 < 9.99 && isR(x1 + 0.01, cz), rW = x0 > -9.99 && isR(x0 - 0.01, cz), rS = z1 < 9.99 && isR(cx, z1 + 0.01), rN = z0 > -9.99 && isR(cx, z0 - 0.01)
      const r = Math.min(3, x1 - x0, z1 - z0) * 0.95, pts: [number, number][] = [], corner = (ax: number, az: number, round: boolean, sx: number, sz: number, cw: boolean) => { if (!round || r < 0.4) { pts.push([ax, az]); return } const ox = ax - sx * r, oz = az - sz * r, n0 = pts.length; for (let k = 0; k <= 4; k++) { const f = (cw ? k : 4 - k) / 4, an = (f * Math.PI) / 2; pts.push([ox + sx * r * Math.sin(an), oz + sz * r * Math.cos(an)]) }
        // carriageway continues into the rounded corner
        b.mat(M.ASPHALT, 0xffffff, 9, 0, 0); const c0 = rv(ax, az, 99, 99), e = pts.slice(n0).map((p) => rv(p[0], p[1], 99, 99)); for (let k = 0; k < 4; k++) b.i.push(c0, e[k + 1], e[k]) }
      // CCW from above: (−,+) → (+,+) → (+,−) → (−,−)
      corner(x0, z1, rW && rS, -1, 1, false); corner(x1, z1, rE && rS, 1, 1, true); corner(x1, z0, rE && rN, 1, -1, false); corner(x0, z0, rW && rN, -1, -1, true)
      b.mat(walk, wc); const s = 1 / SCALE[walk], k0 = b.vert(X + cx, H(cx, cz) + CUR, Z + cz, 0, 1, 0, (X + cx) * s, (Z + cz) * s); for (const v of pts) b.vert(X + v[0], H(v[0], v[1]) + CUR, Z + v[1], 0, 1, 0, (X + v[0]) * s, (Z + v[1]) * s); for (let k = 0; k < pts.length; k++) b.i.push(k0, k0 + 1 + k, k0 + 1 + ((k + 1) % pts.length))
      b.mat(M.CONCRETE, 0xe6e2d8); for (let k = 0; k < pts.length; k++) { const a = pts[k], c = pts[(k + 1) % pts.length]; const mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2, l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (l < 0.01) continue; const nx = (c[1] - a[1]) / l, nz = -(c[0] - a[0]) / l; const ox = -nx, oz = -nz; if (!isR(mx + ox * 0.05, mz + oz * 0.05) || Math.abs(mx) > 9.98 || Math.abs(mz) > 9.98) { if (Math.abs(mx) > 9.98 || Math.abs(mz) > 9.98 || Math.abs(nx) + Math.abs(nz) < 1.05) continue } b.quad(up(a[0], a[1], -0.02), up(c[0], c[1], -0.02), up(c[0], c[1], CUR), up(a[0], a[1], CUR)); const ii = 0.2; b.quad(up(a[0], a[1], CUR + 0.012), up(c[0], c[1], CUR + 0.012), up(c[0] - ox * ii, c[1] - oz * ii, CUR + 0.012), up(a[0] - ox * ii, a[1] - oz * ii, CUR + 0.012)) }
    }
    if (t === Road.Highway) for (let d = 0; d < 4; d++) if (!(m & (1 << d)) && n === 2) { const dx = DX[d], dz = DZ[d], lx = dz, lz = -dx, P = (q: number, o: number, y: number) => up(dx * o + lx * q, dz * o + lz * q, y); b.mat(M.CONCRETE, 0xd8d5cc); b.quad(P(-10, 9.35, 0.1), P(10, 9.35, 0.1), P(10, 9.55, 1.1), P(-10, 9.55, 1.1)); b.quad(P(10, 9.95, 0), P(-10, 9.95, 0), P(-10, 9.75, 1.1), P(10, 9.75, 1.1)); b.quad(P(-10, 9.55, 1.1), P(10, 9.55, 1.1), P(10, 9.75, 1.1), P(-10, 9.75, 1.1)) }
  }
  private put(rec: { h: Handle[] }, key: string, x: number, z: number, rot: number, s = 1, a = 0, w = 0, dy = 0) { rec.h.push(this.f.add(key, x, this.w.h(x, z) + dy, z, rot, s, hash2(Math.round(x * 7), Math.round(z * 7), 3), 0xffffff, 999, a, w)) }
  private dress(rec: { h: Handle[]; lights: number[] }, x: number, z: number) {
    const w = this.w, i = idx(x, z), t = w.road[i], m = w.mask(x, z), n = cnt(m), X = wx(x), Z = wx(z), hw = ROADS[t].half, r = hash2(x, z, 1), r2 = hash2(x, z, 2), d = w.district[i], river = w.terrain[i] !== Terrain.Land
    const lamp = (px: number, pz: number, rot: number, big: number) => { this.put(rec, 'lamp:' + big, px, pz, rot, 1, 0, 0, 0.1); if (big) rec.lights.push(px, pz, 28, 0.86, 0.66, 0.44); else rec.lights.push(px + Math.sin(rot) * 2, pz + Math.cos(rot) * 2, 25, 0.72, 0.45, 0.22) }
    const straight = m === 5 || m === 10, vert = m === 5 || (m & 5) === 5
    // local frame: u along road, v across
    const at = (u: number, v: number): [number, number] => (vert ? [X + v, Z + u] : [X + u, Z + v]), side = (v: number) => (vert ? (v > 0 ? -Math.PI / 2 : Math.PI / 2) : v > 0 ? Math.PI : 0)
    if (signalled(w, x, z)) { const off = sigOffset(x, z); for (let q = 0; q < 4; q++) if (m & (1 << q)) { const lx = DZ[q], lz = -DX[q], e = Math.min(9.4, hw + 0.9); /* faces traffic arriving from arm q; pole on that traffic's left kerb */ this.put(rec, 'signal:0', X - lx * e + DX[q] * e, Z - lz * e + DZ[q] * e, ANG[q], 1, off, q % 2, 0.15) } }
    if (river && straight) { const p0 = vert ? Math.PI / 2 : 0; this.put(rec, 'parapet:0', X, Z, p0); this.put(rec, 'parapet:0', X, Z, p0 + Math.PI); this.put(rec, 'pier:0', X, Z, vert ? Math.PI / 2 : 0) }
    if (straight || (n === 3 && !signalled(w, x, z))) {
      const vv = m === 5 || (n === 3 && (m & 5) === 5), k = vv ? z : x
      if (t === Road.Arterial) { if (w.station[i] !== 1 && k % 2 === 0 && !w.rail[i] && straight) { const [a, c] = [X, Z]; lamp(a, c, vert ? Math.PI / 2 : 0, 1) } if (!river && straight && !w.rail[i]) for (const s of [-1, 1]) { const [a, c] = at(r * 6 - 3, s * 9.35); if ((k + (s > 0 ? 1 : 0)) % 2 === 0) this.put(rec, d === D.CBD || d === D.Merdeka ? (k % 4 < 2 ? 'palm:' + (k % 3) : 'trembesi:0') : 'ketapang:' + (k % 2), a, c, r * 6, d === D.CBD ? 0.85 : 0.72) } if (straight && r2 < 0.05 && !river) { const [a, c] = at(0, 9.3); this.put(rec, 'board:' + Math.floor(r * 5), a, c, vert ? 0.3 : Math.PI / 2 - 0.3); rec.lights.push(a, c, 12, 0.7, 0.7, 0.75) } }
      else if (t === Road.Highway) { if (straight && k % 2 === 0) lamp(X, Z, vert ? Math.PI / 2 : 0, 1); if (straight && k % 14 === 5) this.put(rec, 'gantry:0', X, Z, vert ? 0 : Math.PI / 2) }
      else if (t === Road.Collector) { const s = k % 2 ? 1 : -1; if (straight && !w.rail[i]) { const [a, c] = at(-3, s * 7); lamp(a, c, side(s * 7), 0); if (!river && r < 0.75) { const [p, q] = at(4, -s * 8.4); this.put(rec, (d === D.Menteng ? 'trembesi:' : 'ketapang:') + (k % 2), p, q, r * 6, 0.62) } if (k % 9 === 4 && !river) { const [p, q] = at(3, s * 8); this.put(rec, 'busStop:0', p, q, side(s), 1, 0, 0, 0.18) } } }
      else { const s = k % 2 ? 1 : -1; if (straight) { if (k % 2 === 0) { const [a, c] = at(2, s * 4.2); lamp(a, c, side(s), 0) } if (d !== D.CBD && d !== D.Menteng && d !== D.Port) { const nx = vert ? 0 : 1, nz = vert ? 1 : 0, nm = w.isRoad(x + nx, z + nz) ? w.mask(x + nx, z + nz) : 0; const [a, c] = at(-10, 4.9); if (nm) this.put(rec, 'pole:' + (Math.floor(r * 3)), a, c, vert ? -Math.PI / 2 : 0) } } if (r2 < 0.34 && !river && straight) { const [a, c] = at(r * 12 - 6, -s * 6.6); this.put(rec, pickTree(d, r), a, c, r * 6, 0.55 + r * 0.3) } }
      const z0 = this.nearZone(x, z); if (straight && !river && t !== Road.Highway && t !== Road.Arterial && r2 > 0.62 && (z0 === Zone.Commercial || d === D.Kampung || d === D.Commercial || d === D.OldTown) && r > 0.35) { const v = hw + 1.6, [a, c] = at(5 - r * 8, r > 0.6 ? v : -v); this.put(rec, 'vendor:' + Math.floor(r2 * 100) % 6, a, c, side(r > 0.6 ? 1 : -1), 1, 0, 0, 0.17); rec.lights.push(a, c, 7, 0.8, 0.55, 0.28) }
    }
    if (w.station[i] === 1 && t === Road.Arterial) { this.put(rec, 'halte:0', X, Z, vert ? Math.PI / 2 : 0, 1, 0, 0, 0.1); rec.lights.push(X, Z, 15, 0.9, 0.95, 1.05) }
  }
  private nearZone(x: number, z: number) { for (let d = 0; d < 4; d++) if (inside(x + DX[d], z + DZ[d])) { const q = this.w.zone[idx(x + DX[d], z + DZ[d])]; if (q) return q } return 0 }
  private offroad(rec: { h: Handle[] }, x: number, z: number) {
    const w = this.w, i = idx(x, z), n = w.tree[i]; if (!n || w.bld[i] || w.terrain[i] !== Terrain.Land) return
    for (let k = 0; k < n; k++) { const a = hash2(x * 5 + k, z, 6), c = hash2(x, z * 5 + k, 7); if (w.rail[i] && Math.abs(a - 0.5) < 0.3 && Math.abs(c - 0.5) < 0.3) continue; this.put(rec, pickTree(w.district[i], hash2(x + k, z - k, 8)), wx(x) + (a - 0.5) * 18, wx(z) + (c - 0.5) * 18, a * 6, 0.6 + c * 0.45, 0, 0, -0.1) }
  }
  /** Station lights, drains, flood walls. */
  private extras(rec: { h: Handle[]; lights: number[] }, x: number, z: number) {
    const w = this.w, i = idx(x, z), X = wx(x), Z = wx(z)
    if (w.rail[i] && w.station[i] === 2) rec.lights.push(X, Z, 18, 0.85, 0.95, 1.1)
    if (w.drain[i] && w.terrain[i] === Terrain.Land && !w.road[i] && !w.bld[i]) { let v = false; for (const d of [0, 2]) if (inside(x, z + DZ[d]) && w.drain[idx(x, z + DZ[d])]) v = true; this.put(rec, 'channel:0', X, Z, v ? Math.PI / 2 : 0) }
    if (w.wallC[i]) for (let d = 0; d < 4; d++) { const a = x + DX[d], c = z + DZ[d]; if (!inside(a, c)) continue; const q = w.terrain[idx(a, c)], me = w.terrain[i]; if (me === Terrain.Land && q === Terrain.Sea) this.put(rec, 'seawall:0', X, Z, ANG[d] + Math.PI); else if (me === Terrain.River && q === Terrain.Land && !w.road[i]) this.put(rec, 'riverwall:0', wx(a), wx(c), ANG[d]) }
  }
}
const pickTree = (d: number, r: number) => { const a = d === D.Kampung || d === D.Suburb ? ['mango:0', 'mango:1', 'banana:0', 'palmS:0', 'ketapang:0', 'mango:0', 'mango:1', 'palmS:1', 'flamboyant:0'] : d === D.Coast || d === D.Port ? ['palm:0', 'palm:1', 'palmS:0', 'banana:1'] : d === D.Rural ? ['mango:0', 'trembesi:1', 'banana:0', 'banana:1', 'palm:2', 'mango:1'] : ['trembesi:0', 'trembesi:2', 'trembesi:1', 'mango:0', 'palm:0', 'ketapang:1', 'ketapang:0', 'mango:1', 'trembesi:0', 'flamboyant:1']; return a[Math.floor(r * a.length)] }
