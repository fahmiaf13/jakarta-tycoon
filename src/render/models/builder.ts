import * as THREE from 'three'
import { SCALE } from '../textures'

export type V3 = [number, number, number]
/** Colour flag: multiply by the per-instance tint. */
export const TINT = 0x1000000

/**
 * Accumulates detailed geometry with per-vertex material data into one compact
 * buffer. A transform stack lets kit parts be authored in local wall space.
 */
export class MB {
  p: number[] = []; n: number[] = []; u: number[] = []; c: number[] = []; m: number[] = []; i: number[] = []
  lod: number
  private L = 0; private cr = 255; private cg = 255; private cb = 255; private ct = 0; private p1 = 0; private p2 = 0; private p3 = 0
  private st: number[][] = []
  private tx = 0; private ty = 0; private tz = 0; private cs = 1; private sn = 0; private sc = 1
  constructor(lod = 0) { this.lod = lod }

  mat(layer: number, col = 0xffffff, p1 = 0, p2 = 0, p3 = 0) {
    this.L = layer; this.cr = (col >> 16) & 255; this.cg = (col >> 8) & 255; this.cb = col & 255; this.ct = col & TINT ? 255 : 0
    this.p1 = p1; this.p2 = p2; this.p3 = p3
    return this
  }
  push(x: number, y: number, z: number, ry = 0, s = 1) {
    this.st.push([this.tx, this.ty, this.tz, this.cs, this.sn, this.sc])
    const { cs, sn, sc } = this
    this.tx += (cs * x + sn * z) * sc; this.ty += y * sc; this.tz += (-sn * x + cs * z) * sc
    const c = Math.cos(ry), q = Math.sin(ry)
    this.cs = cs * c - sn * q; this.sn = sn * c + cs * q; this.sc = sc * s
    return this
  }
  pop() { [this.tx, this.ty, this.tz, this.cs, this.sn, this.sc] = this.st.pop()!; return this }
  at(x: number, y: number, z: number, ry: number, f: () => void, s = 1) { this.push(x, y, z, ry, s); f(); this.pop() }

  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number): number {
    const { cs, sn, sc } = this
    this.p.push(this.tx + (cs * x + sn * z) * sc, this.ty + y * sc, this.tz + (-sn * x + cs * z) * sc)
    this.n.push(cs * nx + sn * nz, ny, -sn * nx + cs * nz)
    this.u.push(u, v); this.c.push(this.cr, this.cg, this.cb, this.ct); this.m.push(this.L, this.p1, this.p2, this.p3)
    return this.p.length / 3 - 1
  }
  tri(a: number, b: number, c: number) { this.i.push(a, b, c) }

  /** Counter-clockwise quad a,b,c,d (a bottom-left). uv: explicit rect [u0,v0,u1,v1] or metres-based. */
  quad(a: V3, b: V3, c: V3, d: V3, uv?: [number, number, number, number]) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    let l = Math.hypot(nx, ny, nz)
    if (l < 1e-9) { const wX = c[0] - a[0], wY = c[1] - a[1], wZ = c[2] - a[2]; nx = uy * wZ - uz * wY; ny = uz * wX - ux * wZ; nz = ux * wY - uy * wX; l = Math.hypot(nx, ny, nz) || 1 }
    nx /= l; ny /= l; nz /= l
    let r: number[]
    if (uv) r = [uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]]
    else {
      const s = 1 / SCALE[this.L], w = Math.hypot(ux, uy, uz) * s, h = Math.hypot(vx, vy, vz) * s
      const w2 = Math.hypot(c[0] - d[0], c[1] - d[1], c[2] - d[2]) * s
      let o = 0, q = 0
      if (Math.abs(ny) < 0.5) { o = (a[0] + a[2]) * s; q = a[1] * s }
      const off = (w - w2) / 2
      r = [o, q, o + w, q, o + w - off, q + h, o + off, q + h]
    }
    const k = this.vert(a[0], a[1], a[2], nx, ny, nz, r[0], r[1]); this.vert(b[0], b[1], b[2], nx, ny, nz, r[2], r[3])
    this.vert(c[0], c[1], c[2], nx, ny, nz, r[4], r[5]); this.vert(d[0], d[1], d[2], nx, ny, nz, r[6], r[7])
    this.i.push(k, k + 1, k + 2, k, k + 2, k + 3)
    return this
  }
  /** Wall-plane rectangle facing +z at depth z. */
  rect(x0: number, y0: number, x1: number, y1: number, z = 0, uv?: [number, number, number, number]) { return this.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], uv) }
  /** Horizontal rectangle facing up. */
  floor(x0: number, z0: number, x1: number, z1: number, y = 0) { return this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]) }

  /** Axis-aligned box, centre x/z, base y. faces: string of f b l r t d to emit. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, faces = 'fblrt') {
    const a = x - w / 2, b = x + w / 2, e = z - d / 2, f = z + d / 2, t = y + h
    for (const s of faces) {
      if (s === 'f') this.quad([a, y, f], [b, y, f], [b, t, f], [a, t, f])
      else if (s === 'b') this.quad([b, y, e], [a, y, e], [a, t, e], [b, t, e])
      else if (s === 'l') this.quad([a, y, e], [a, y, f], [a, t, f], [a, t, e])
      else if (s === 'r') this.quad([b, y, f], [b, y, e], [b, t, e], [b, t, f])
      else if (s === 't') this.quad([a, t, f], [b, t, f], [b, t, e], [a, t, e])
      else if (s === 'd') this.quad([a, y, e], [b, y, e], [b, y, f], [a, y, f])
    }
    return this
  }
  cyl(x: number, y: number, z: number, r0: number, r1: number, h: number, seg = 12, cap = true) { return this.lathe(x, y, z, [[r0, 0], [r1, h]], seg, cap) }
  /** Surface of revolution. Profile points [radius, y]; smooth around, faceted between profile segments unless smooth. */
  lathe(x: number, y: number, z: number, pr: [number, number][], seg = 16, cap = true, smooth = false) {
    if (this.lod > 0) seg = Math.max(5, Math.round(seg / (this.lod > 1 ? 2.4 : 1.6)))
    const s = 1 / SCALE[this.L]
    const nrm = (k: number) => { const a = pr[k], b = pr[k + 1]; const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l] }
    let v = 0
    for (let k = 0; k < pr.length - 1; k++) {
      const [r0, y0] = pr[k], [r1, y1] = pr[k + 1]; const n = nrm(k)
      let n0 = n, n1 = n
      if (smooth) { if (k > 0) { const q = nrm(k - 1); n0 = [n[0] + q[0], n[1] + q[1]] } if (k < pr.length - 2) { const q = nrm(k + 1); n1 = [n[0] + q[0], n[1] + q[1]] } const f = (q: number[]) => { const l = Math.hypot(q[0], q[1]) || 1; return [q[0] / l, q[1] / l] }; n0 = f(n0); n1 = f(n1) }
      const len = Math.hypot(r1 - r0, y1 - y0) * s, base = this.p.length / 3, per = Math.max(r0, r1) * 2 * Math.PI * s
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a)
        this.vert(x + c * r0, y + y0, z + q * r0, c * n0[0], n0[1], q * n0[0], (j / seg) * per, v); this.vert(x + c * r1, y + y1, z + q * r1, c * n1[0], n1[1], q * n1[0], (j / seg) * per, v + len)
      }
      for (let j = 0; j < seg; j++) { const b = base + j * 2; if (r0 > 1e-4) this.i.push(b, b + 1, b + 2); if (r1 > 1e-4) this.i.push(b + 1, b + 3, b + 2) }
      v += len
    }
    const last = pr[pr.length - 1]
    if (cap && last[0] > 1e-3) { const c = this.vert(x, y + last[1], z, 0, 1, 0, 0, 0); const b = this.p.length / 3; for (let j = 0; j <= seg; j++) { const a = (j / seg) * 6.28318; this.vert(x + Math.cos(a) * last[0], y + last[1], z + Math.sin(a) * last[0], 0, 1, 0, Math.cos(a) * last[0] * s, Math.sin(a) * last[0] * s) } for (let j = 0; j < seg; j++) this.i.push(c, b + j + 1, b + j) }
    return this
  }
  sphere(x: number, y: number, z: number, r: number, seg = 12, sy = 1) { const pr: [number, number][] = []; const k = Math.max(4, seg >> 1); for (let i = 0; i <= k; i++) { const a = -Math.PI / 2 + (Math.PI * i) / k; pr.push([Math.max(0, Math.cos(a) * r), Math.sin(a) * r * sy]) } return this.lathe(x, y, z, pr, seg, false, true) }
  /** Round bar between two points. */
  tube(a: V3, b: V3, r: number, seg = 6) {
    if (this.lod > 0) seg = 3
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(d[0], d[1], d[2]); if (l < 1e-5) return this
    d[0] /= l; d[1] /= l; d[2] /= l
    const up = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]
    let e = [up[1] * d[2] - up[2] * d[1], up[2] * d[0] - up[0] * d[2], up[0] * d[1] - up[1] * d[0]]; const q = Math.hypot(e[0], e[1], e[2]); e = e.map((v) => v / q)
    const f = [d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]]
    const base = this.p.length / 3, s = 1 / SCALE[this.L]
    for (let j = 0; j <= seg; j++) { const t = (j / seg) * 6.28318, c = Math.cos(t), k = Math.sin(t), nx = e[0] * c + f[0] * k, ny = e[1] * c + f[1] * k, nz = e[2] * c + f[2] * k; this.vert(a[0] + nx * r, a[1] + ny * r, a[2] + nz * r, nx, ny, nz, (j / seg) * r * 6.28 * s, 0); this.vert(b[0] + nx * r, b[1] + ny * r, b[2] + nz * r, nx, ny, nz, (j / seg) * r * 6.28 * s, l * s) }
    for (let j = 0; j < seg; j++) { const k = base + j * 2; this.i.push(k, k + 2, k + 1, k + 1, k + 2, k + 3) }
    return this
  }
  /** Vertical extrusion of a CCW-from-above polygon footprint. wall(i) may override wall emission. */
  prism(pts: [number, number][], y0: number, y1: number, top = true, wall?: (a: [number, number], b: [number, number], i: number) => void) {
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; if (wall) wall(a, b, i); else this.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]) }
    if (top) { const s = 1 / SCALE[this.L], k = this.p.length / 3; let cx = 0, cz = 0; for (const p of pts) { cx += p[0] / pts.length; cz += p[1] / pts.length } this.vert(cx, y1, cz, 0, 1, 0, cx * s, cz * s); for (const p of pts) this.vert(p[0], y1, p[1], 0, 1, 0, p[0] * s, p[1] * s); for (let i = 0; i < pts.length; i++) this.i.push(k, k + 1 + i, k + 1 + ((i + 1) % pts.length)) }
    return this
  }
  /** Smooth skin through closed cross-sections (each the same length), along any axis. */
  loft(sec: V3[][], closeEnds = true) {
    const m = sec[0].length, base = this.p.length / 3, s = 1 / SCALE[this.L]
    const N: V3[][] = sec.map((r) => r.map(() => [0, 0, 0] as V3))
    for (let i = 0; i < sec.length - 1; i++) for (let j = 0; j < m; j++) {
      const k = (j + 1) % m, a = sec[i][j], b = sec[i][k], c = sec[i + 1][k], d = sec[i + 1][j]
      const e = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], f = [d[0] - b[0], d[1] - b[1], d[2] - b[2]]
      const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]
      for (const t of [N[i][j], N[i][k], N[i + 1][k], N[i + 1][j]]) { t[0] += n[0]; t[1] += n[1]; t[2] += n[2] }
    }
    for (let i = 0; i < sec.length; i++) for (let j = 0; j <= m; j++) { const v = sec[i][j % m], n = N[i][j % m], l = Math.hypot(n[0], n[1], n[2]) || 1; this.vert(v[0], v[1], v[2], n[0] / l, n[1] / l, n[2] / l, j * s * 0.3, i * s * 0.3) }
    const w = m + 1
    for (let i = 0; i < sec.length - 1; i++) for (let j = 0; j < m; j++) { const a = base + i * w + j; this.i.push(a, a + 1, a + w + 1, a, a + w + 1, a + w) }
    if (closeEnds) for (const e of [0, sec.length - 1]) {
      const r = sec[e]; let cx = 0, cy = 0, cz = 0; for (const v of r) { cx += v[0] / m; cy += v[1] / m; cz += v[2] / m }
      const o = sec[e ? e - 1 : 1]; let ox = 0, oy = 0, oz = 0; for (const v of o) { ox += v[0] / m; oy += v[1] / m; oz += v[2] / m }
      const l = Math.hypot(cx - ox, cy - oy, cz - oz) || 1, n: V3 = [(cx - ox) / l, (cy - oy) / l, (cz - oz) / l]
      const c = this.vert(cx, cy, cz, ...n, 0, 0), b = this.p.length / 3; for (const v of r) this.vert(v[0], v[1], v[2], ...n, 0, 0)
      for (let j = 0; j < m; j++) if (e) this.i.push(c, b + j, b + ((j + 1) % m)); else this.i.push(c, b + ((j + 1) % m), b + j)
    }
    return this
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), nv = this.p.length / 3
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3))
    const n = new Int8Array(nv * 4); for (let k = 0; k < nv; k++) for (let a = 0; a < 3; a++) n[k * 4 + a] = Math.max(-127, Math.min(127, Math.round(this.n[k * 3 + a] * 127)))
    const nb = new THREE.InterleavedBuffer(n, 4)
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(nb, 3, 0, true))
    g.setAttribute('aUv', new THREE.BufferAttribute(new Float32Array(this.u), 2))
    g.setAttribute('aCol', new THREE.BufferAttribute(new Uint8Array(this.c), 4, true))
    g.setAttribute('aMat', new THREE.BufferAttribute(new Uint8Array(this.m.map((v) => Math.max(0, Math.min(255, v)))), 4, false))
    g.setIndex(nv < 65535 ? new THREE.BufferAttribute(new Uint16Array(this.i), 1) : new THREE.BufferAttribute(new Uint32Array(this.i), 1))
    g.computeBoundingSphere(); g.computeBoundingBox()
    return g
  }
}
