import * as THREE from 'three'
import { CELL, DECK, HALF, ROADS, Road, idx, inside } from '../core/constants'
import { CAR, GAUGE, seek, side, type Track } from '../world/track'
import type { World } from '../world/world'
import type { RealCity } from './realcity'
import { B, shopSign } from './models/kit'
import { M, SIGN } from './textures'
import { makeUber } from './uber'

type V3 = [number, number, number]
const CONC = [0xd8d4ca, 0xc9ced0, 0xcfc8ba], BAND = [0x1c4f9f, 0xc8202a, 0xd86a1c], HW = 4.5, BOTTOM = 2.1

/** Viaducts, ground track, stations and tunnel mouths, swept along the same curves the trains follow. */
export class RailView {
  group = new THREE.Group(); private near: THREE.Mesh[] = []; private seen = -1; private mat = makeUber('solid'); private w: World; private real: RealCity | null
  constructor(w: World, real: RealCity | null) { this.w = w; this.real = real }
  sync() {
    if (this.seen === this.w.railV) return; this.seen = this.w.railV
    for (const m of this.group.children) (m as THREE.Mesh).geometry.dispose(); this.group.clear(); this.near = []
    const T = this.w.tracks().tracks; for (const t of T) this.track(t, T.filter((o) => o !== t && o.kind === t.kind))
  }
  /** Sleepers, wires and signs only matter close up. */
  update(cam: THREE.Camera) { const d = 620 * this.w.scale; for (const m of this.near) { const s = m.geometry.boundingSphere!; m.visible = s.center.distanceTo(cam.position) - s.radius < d } }
  private add(b: B, close: boolean) { if (!b.i.length) return; const g = b.build(); if (!g.boundingSphere) g.computeBoundingSphere(); const m = new THREE.Mesh(g, this.mat); m.castShadow = !close; m.receiveShadow = true; m.matrixAutoUpdate = false; this.group.add(m); if (close) this.near.push(m) }
  /** Whether a column standing here would block a street. */
  private street(x: number, z: number): boolean {
    if (this.real) return this.real.paved(x, z); const a = Math.floor((x + HALF) / CELL), b = Math.floor((z + HALF) / CELL); if (!inside(a, b)) return false; const w = this.w, i = idx(a, b), t = w.road[i]; if (!t) return false
    const u = Math.abs(x - (a + 0.5) * CELL + HALF), v = Math.abs(z - (b + 0.5) * CELL + HALF), m = w.mask(a, b), h = ROADS[t].half - 0.4, off = m === 5 ? u : m === 10 ? v : Math.min(u, v); return off < h && !((t === Road.Arterial || t === Road.Highway) && (m === 5 || m === 10) && off < 1.2)
  }
  private track(t: Track, others: Track[]) {
    const w = this.w, S = w.scale, n = t.dist.length, p = t.pts, c = CONC[t.kind - 1]
    const dir = (i: number): [number, number] => { const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3, x = p[b] - p[a], z = p[b + 2] - p[a + 2], l = Math.hypot(x, z) || 1; return [x / l, z / l] }, D = Array.from({ length: n }, (_, i) => dir(i))
    /** point at section i, u to the left and v above rail level */
    const P = (i: number, u: number, v: number): V3 => [p[i * 3] + D[i][1] * u * S, p[i * 3 + 1] + v * S, p[i * 3 + 2] - D[i][0] * u * S], yaw = (i: number) => Math.atan2(D[i][0], D[i][1]) - Math.PI / 2
    const halls = t.stops.map((s, q) => [seek(t, Math.max(0, s - t.reach[q])), Math.min(n - 1, seek(t, s + t.reach[q]) + 1), seek(t, s)] as const), hall = (i: number) => halls.find(([a, b]) => i >= a && i < b)
    const halls0 = new Set(halls.flat())
    // sections: every point on a bend, fewer on the straight
    const cut: number[] = [0]; for (let i = 1; i < n; i++) { const a = cut[cut.length - 1], turn = Math.acos(Math.min(1, D[a][0] * D[i][0] + D[a][1] * D[i][1])); if (i === n - 1 || turn > 0.045 || t.dist[i] - t.dist[a] > 11 || t.lift[i] < DECK * S * 0.97 || halls0.has(i)) cut.push(i) }
    const crowd = others.length ? (q: V3) => others.some((o) => { for (let k = 0; k < o.dist.length; k++) if (Math.hypot(o.pts[k * 3] - q[0], o.pts[k * 3 + 2] - q[2]) < (HW - 0.3) * S) return true; return false }) : () => false
    let b = new B(0), d = new B(0), count = 0, pier = -1e9
    const strip = (m: B, i: number, j: number, u0: number, v0: number, u1: number, v1: number) => m.quad(P(i, u0, v0), P(j, u0, v0), P(j, u1, v1), P(i, u1, v1))
    /** thin bar along the track */
    const bar = (m: B, i: number, j: number, u: number, v0: number, v1: number, r: number, base = false) => { strip(m, i, j, u - r, v1, u + r, v1); strip(m, i, j, u + r, v1, u + r, v0); strip(m, i, j, u - r, v0, u - r, v1); if (base) strip(m, i, j, u + r, v0, u - r, v0) }
    const drop = t.joins[0] || t.joins[1] ? 0.03 : 0
    for (let k = 0; k + 1 < cut.length; k++) {
      const i = cut[k], j = cut[k + 1], up = Math.min(t.lift[i], t.lift[j]) / S, ground = up < 0.7, low = !ground && up < 4.4 && t.kind === 3, bank = !ground && up < (low ? 1.3 : 4.4), at = hall(i)
      if (ground) { b.mat(M.CONCRETE, 0x8f877a); strip(b, i, j, -4.2, -0.1, 4.2, -0.1); strip(b, i, j, 4.2, -0.1, 5.2, -0.75); strip(b, i, j, -5.2, -0.75, -4.2, -0.1) } else {
        b.mat(M.CONCRETE, c); strip(b, i, j, -HW, -drop, HW, -drop)
        if (bank) { const g = Math.max(t.lift[i], t.lift[j]) / S + 0.5; strip(b, i, j, HW, 0, HW, -g); strip(b, i, j, -HW, -g, -HW, 0) } else if (low) { strip(b, i, j, HW, 0, HW, -0.8); strip(b, i, j, HW, -0.8, -HW, -0.8); strip(b, i, j, -HW, -0.8, -HW, 0) } else { strip(b, i, j, HW, 0, HW, -0.55); strip(b, i, j, HW, -0.55, 2.9, -0.8); strip(b, i, j, 2.9, -0.8, 1.7, -BOTTOM); strip(b, i, j, 1.7, -BOTTOM, -1.7, -BOTTOM); strip(b, i, j, -1.7, -BOTTOM, -2.9, -0.8); strip(b, i, j, -2.9, -0.8, -HW, -0.55); strip(b, i, j, -HW, -0.55, -HW, 0) }
        if (!at) for (const q of [-1, 1]) if (!crowd(P(i, q * HW, 0)) && !crowd(P(j, q * HW, 0))) bar(b, i, j, q * (HW - 0.1), -0.02, 1.05, 0.1)
      }
      // the two tracks, with the crossover a terminating train uses to change sides
      b.mat(M.CONCRETE, ground ? 0x7d7468 : 0x9d988d); for (const q of [-GAUGE, GAUGE]) strip(b, i, j, q - 1, 0.1, q + 1, 0.1); b.mat(M.METAL, 0x77706a); const rails = (a: number, e: number, h: number) => { for (const r of [-0.62, 0.62]) b.quad(P(i, a + r - 0.07, h), P(j, e + r - 0.07, h), P(j, e + r + 0.07, h), P(i, a + r + 0.07, h)) }
      for (const q of [-GAUGE, GAUGE]) { rails(q, q, 0.26); for (const r of [-0.62, 0.62]) { strip(b, i, j, q + r + 0.07, 0.26, q + r + 0.07, 0.08); strip(b, i, j, q + r - 0.07, 0.08, q + r - 0.07, 0.26) } }
      for (const g of [1, -1]) { const a = side(t, t.dist[i], g, S), e = side(t, t.dist[j], g, S); if (Math.abs(a) < 0.999 || Math.abs(e) < 0.999) rails(a * GAUGE, e * GAUGE, 0.255) }
      d.mat(M.CONCRETE, ground ? 0x6d655b : 0xb4afa4); const L = t.dist[j] - t.dist[i], m = Math.max(1, Math.round(L / (1.5 * S))); for (let q = 0; q < m; q++) { const f = q / m, A = P(i, 0, 0.1), C = P(j, 0, 0.1); d.at(A[0] + (C[0] - A[0]) * f, A[1] + (C[1] - A[1]) * f, A[2] + (C[2] - A[2]) * f, yaw(i), () => { for (const s of [-GAUGE, GAUGE]) d.box(0, 0, s * S, 0.3 * S, 0.07 * S, 1.9 * S, 'fbtlr') }) }
      if (t.kind !== 2) { d.mat(M.PLASTIC, 0x222222); for (const q of [-GAUGE, GAUGE]) for (const v of [5.2, 5.7]) d.tube(P(i, q, v), P(j, q, v), 0.025 * S, 3) }
      if (at) this.hall(b, d, t, i, j, at, P, strip, up)
      // columns: on the line where the ground is free, straddling the street where it is not
      const span = 25 * S; if (!ground && !bank && !low && t.dist[i] - pier >= span * 0.8 && !(w.real && i === 0)) {
        const ok = (x: number, z: number) => !this.street(x, z), foot = (u: number, s: B, r: number, top: number) => { const [x, , z] = P(i, u, 0), y = w.h(x, z) - 2; s.cyl(x, y, z, r * S, r * S, p[i * 3 + 1] - top * S - y, 12, false) }, [x, , z] = P(i, 0, 0); let put = 0
        if (ok(x, z)) put = 1; else for (let u = 5.2; u <= 10.5 && !put; u += 0.6) { const a = P(i, u, 0), e = P(i, -u, 0); if (ok(a[0], a[2]) && ok(e[0], e[2])) put = u }
        if (!put && t.dist[i] - pier > span * 1.7) put = 1
        b.mat(M.CONCRETE, c); if (put === 1) { foot(0, b, 1.05, 3.4); b.at(x, p[i * 3 + 1], z, yaw(i), () => { const h = 1.9; b.quad([-1.1 * S, -3.5 * S, h * 0.55 * S], [1.1 * S, -3.5 * S, h * 0.55 * S], [1.1 * S, -BOTTOM * S, h * S], [-1.1 * S, -BOTTOM * S, h * S]); b.quad([1.1 * S, -3.5 * S, -h * 0.55 * S], [-1.1 * S, -3.5 * S, -h * 0.55 * S], [-1.1 * S, -BOTTOM * S, -h * S], [1.1 * S, -BOTTOM * S, -h * S]); for (const q of [1, -1]) { const e = 1.1 * S; b.quad([q * e, -3.5 * S, q * h * 0.55 * S], [q * e, -3.5 * S, -q * h * 0.55 * S], [q * e, -BOTTOM * S, -q * h * S], [q * e, -BOTTOM * S, q * h * S]) } }) }
        else if (put) { foot(put, b, 0.75, BOTTOM); foot(-put, b, 0.75, BOTTOM); b.at(x, p[i * 3 + 1] - (BOTTOM + 1.3) * S, z, yaw(i), () => b.box(0, 0, 0, 1.7 * S, 1.3 * S, (put * 2 + 1.7) * S)) }
        if (put) { pier = t.dist[i]; if (t.kind !== 2 && !at) { d.mat(M.METAL, 0x8a9296); for (const s of [-1, 1]) { d.tube(P(i, s * 4.2, 0), P(i, s * 4.2, 6), 0.1 * S, 6); d.tube(P(i, s * 4.2, 5.6), P(i, s * GAUGE, 5.3), 0.05 * S, 4) } } }
      }
      if (ground && !at && t.kind !== 2 && t.dist[i] - pier >= span) { pier = t.dist[i]; d.mat(M.METAL, 0x8a9296); for (const s of [-1, 1]) { d.tube(P(i, s * 4.8, -0.8), P(i, s * 4.8, 6), 0.1 * S, 6); d.tube(P(i, s * 4.8, 5.6), P(i, s * GAUGE, 5.3), 0.05 * S, 4) } }
      if (++count >= 26) { this.add(b, false); this.add(d, true); b = new B(0); d = new B(0); count = 0 }
    }
    for (const e of [0, 1]) {
      const i = e ? n - 1 : 0, up = t.lift[i] / S; if (t.joins[e] || (e === 0 && t.portal)) continue; b.at(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], yaw(i), () => { const s = e ? -1 : 1; if (up > 0.7) { b.mat(M.CONCRETE, c); b.box(s * 0.2 * S, -0.55 * S, 0, 0.4 * S, (t.through ? 0.5 : 1.6) * S, 9 * S); b.box(s * 0.2 * S, -BOTTOM * S, 0, 0.4 * S, 1.55 * S, 4.2 * S) } if (!t.through) { b.mat(M.PAINT, 0xc23a2a); for (const q of [-GAUGE, GAUGE]) b.box(s * 1.4 * S, 0.1 * S, q * S, 0.7 * S, 1.1 * S, 1.9 * S) } })
    }
    if (t.portal) this.mouth(b, t, P, strip)
    this.add(b, false); this.add(d, true)
  }
  /** One stretch of station: platforms, screens and roof follow the track; the ticket hall and stairs hang under the middle. */
  private hall(b: B, d: B, t: Track, i: number, j: number, [a, e, mid]: readonly [number, number, number], P: (i: number, u: number, v: number) => V3, strip: (m: B, i: number, j: number, u0: number, v0: number, u1: number, v1: number) => void, up: number) {
    const S = this.w.scale, col = BAND[t.kind - 1], D = (k: number) => Math.atan2(P(k, 0, 0)[2] - P(k, 1, 0)[2], P(k, 0, 0)[0] - P(k, 1, 0)[0]), first = i === a, end = j >= e
    for (const q of [-1, 1]) {
      const s = (m: B, u0: number, v0: number, u1: number, v1: number) => { if (q > 0) strip(m, i, j, u0, v0, u1, v1); else strip(m, i, j, -u1, v1, -u0, v0) }
      b.mat(M.CONCRETE, 0xd9d6cc); s(b, 4.0, 1.1, 8.4, 1.1); s(b, 8.4, 1.1, 8.4, -0.9); s(b, 8.4, -0.9, 4.0, -0.9); s(b, 4.0, -0.9, 4.0, 1.1); d.mat(M.PLASTIC, 0xe8c21c); s(d, 4.4, 1.12, 4.75, 1.12)
      b.mat(M.GLASS, 0x8fb0bc, 9, 2, 80); s(b, 8.35, 3.5, 8.35, 1.1); s(b, 8.25, 1.1, 8.25, 3.5); b.mat(M.ACP, col); s(b, 8.45, 4.2, 8.45, 3.5); s(b, 8.2, 3.5, 8.2, 4.2); d.mat(M.LAMP, 0xf4f8ff, 80); s(d, 6.6, 5.45, 6.2, 5.45)
      d.mat(M.METAL, 0xdfe2e2); if (Math.floor(i / 2) !== Math.floor(j / 2)) d.tube(P(i, q * 8, 1.1), P(i, q * 8.4, 5.4), 0.13 * S, 6)
      for (const [k, on] of [[i, first], [j, end]] as const) if (on) { const c = P(k, q * 6.2, -0.9); b.mat(M.CONCRETE, 0xd9d6cc); b.at(c[0], c[1], c[2], D(k), () => b.box(0, 0, 0, 4.4 * S, 2 * S, 0.3 * S)) }
    }
    const R = 10, r = (k: number): [number, number] => [-9.4 + (18.8 * k) / R, 5.2 + Math.sin((k / R) * Math.PI) * 3]; for (let k = 0; k < R; k++) { const [u0, v0] = r(k), [u1, v1] = r(k + 1); if (k === 4 || k === 5) b.mat(M.GLASS, 0x9fc0cc, 3, 1, 120); else b.mat(M.ACP, 0xeef0ef); strip(b, i, j, u0, v0, u1, v1); b.mat(M.ACP, 0xc4c8c8); strip(b, i, j, u1, v1 - 0.2, u0, v0 - 0.2) }
    if (up < 8) return
    const len = Math.min(t.dist[e] - t.dist[a], 42 * S) / 2, inn = Math.abs(t.dist[i] - t.dist[mid]) < len
    if (inn) { b.mat(M.CONCRETE, 0xcfcabf); strip(b, i, j, 7, -5.5, -7, -5.5); for (const q of [-1, 1]) { const s = (v0: number, v1: number) => { if (q > 0) strip(b, i, j, 7, v1, 7, v0); else strip(b, i, j, -7, v0, -7, v1) }; b.mat(M.CONCRETE, 0xcfcabf); s(-5.5, -4.5); b.mat(M.GLASS, 0x8fb0bc, 9, 2, 80); s(-4.5, -2.4); b.mat(M.ACP, col); s(-2.4, -0.9) } for (const [k, on] of [[i, Math.abs(t.dist[Math.max(a, i - 1)] - t.dist[mid]) >= len || first], [j, Math.abs(t.dist[j] - t.dist[mid]) >= len || end]] as const) if (on) { const c = P(k, 0, -5.5); b.mat(M.CONCRETE, 0xcfcabf); b.at(c[0], c[1], c[2], D(k), () => b.box(0, 0, 0, 14 * S, 4.6 * S, 0.3 * S)) } }
    if (i <= mid && j > mid) for (const q of [-1, 1]) {
      const c = P(i, q * 8.5, 0), h = Math.atan2(P(i, q, 0)[0] - P(i, 0, 0)[0], P(i, q, 0)[2] - P(i, 0, 0)[2]); d.at(c[0], c[1], c[2], h, () => d.at(0, 0, 0, 0, () => shopSign(d, 0, 2.3, 6, 1.3, SIGN.stasiun, 0.2, 255), S))
      const f = P(i, q * 8.1, 0), y = this.w.h(f[0], f[2]), rise = (f[1] - y) / S - 5.5, m = Math.max(4, Math.round(rise / 0.32)); b.at(f[0], y, f[2], h, () => b.at(0, 0, 0, 0, () => { b.mat(M.CONCRETE, 0xc9c5ba); for (let k = 0; k < m; k++) b.box(3.5 + k * 0.55, (k * rise) / m - 0.3, 0, 0.57, rise / m + 0.3, 2, 'fblrtd'); b.box(3.5 + m * 0.55 + 1, rise - 0.3, -0.3, 2.2, 0.3, 2.6); b.mat(M.ACP, col); b.quad([3.2, 2.5, 1.15], [3.5 + m * 0.55, rise + 2.5, 1.15], [3.5 + m * 0.55, rise + 2.5, -1.15], [3.2, 2.5, -1.15]); b.quad([3.2, 2.4, -1.15], [3.5 + m * 0.55, rise + 2.4, -1.15], [3.5 + m * 0.55, rise + 2.4, 1.15], [3.2, 2.4, 1.15]); b.mat(M.METAL, 0x9aa0a2); for (const u of [-1.05, 1.05]) b.tube([3.2, -0.2, u], [3.2, 2.5, u], 0.07, 5) }, S))
    }
  }
  /** Where the line comes up out of its tunnel. */
  private mouth(b: B, t: Track, P: (i: number, u: number, v: number) => V3, strip: (m: B, i: number, j: number, u0: number, v0: number, u1: number, v1: number) => void) {
    const S = this.w.scale, e = seek(t, 1.15 * CAR * S) + 1; for (let i = 0; i < e; i++) { const j = i + 1; b.mat(M.CONCRETE, 0xbfb9ad); strip(b, i, j, -6, 6.9, 6, 6.9); strip(b, i, j, 6, 6.9, 6, -1); strip(b, i, j, -6, -1, -6, 6.9); b.mat(M.CONCRETE, 0x3b3a38); strip(b, i, j, 5, 6.1, -5, 6.1); strip(b, i, j, 5, -0.2, 5, 6.1); strip(b, i, j, -5, 6.1, -5, -0.2) }
    const y = Math.atan2(P(e, 0, 0)[0] - P(e - 1, 0, 0)[0], P(e, 0, 0)[2] - P(e - 1, 0, 0)[2]), o = P(e, 0, 0), a = P(0, 0, 0)
    b.at(o[0], o[1], o[2], y, () => { b.mat(M.CONCRETE, 0xcfc9bd); for (const q of [-1, 1]) b.box(q * 5.7 * S, -1 * S, 0, 1.4 * S, 8.4 * S, 0.7 * S); b.box(0, 6.1 * S, 0, 10 * S, 1.3 * S, 0.7 * S) }); b.at(a[0], a[1], a[2], Math.atan2(P(1, 0, 0)[0] - a[0], P(1, 0, 0)[2] - a[2]), () => { b.mat(M.CONCRETE, 0xbfb9ad); b.box(0, -1 * S, -0.2 * S, 12 * S, 7.9 * S, 0.4 * S); b.mat(M.PLASTIC, 0x0b0b0b); b.box(0, -0.2 * S, 0.1 * S, 10 * S, 6.3 * S, 0.1 * S) })
  }
}
