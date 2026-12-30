import { M } from '../textures'
import { rng } from '../../core/rng'
import type { V3 } from './builder'
import { B } from './kit'

const TILE = [[0, 0], [0.5, 0], [0, 0.5], [0.5, 0.5]]
/** Leaf card oriented by an arbitrary frame; normals bent outward from the canopy for soft volume lighting. */
function card(b: B, c: V3, u: V3, v: V3, tile: number, cn: V3, ao: number, col: number) {
  b.mat(M.LEAF, col, ao); const [tu, tv] = TILE[tile], e = 0.004, q: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
  const k = b.p.length / 3
  for (const [s, t] of q) { const p: V3 = [c[0] + u[0] * s + v[0] * t, c[1] + u[1] * s + v[1] * t, c[2] + u[2] * s + v[2] * t]; const n = [p[0] - cn[0], (p[1] - cn[1]) * 0.8 + 1.4, p[2] - cn[2]], l = Math.hypot(n[0], n[1], n[2]) || 1; b.vert(p[0], p[1], p[2], n[0] / l, n[1] / l, n[2] / l, tu + e + ((s + 1) / 2) * (0.5 - 2 * e), tv + e + ((t + 1) / 2) * (0.5 - 2 * e)) }
  b.i.push(k, k + 1, k + 2, k, k + 2, k + 3)
}
function canopy(b: B, seed: number, cx: number, cy: number, cz: number, rx: number, ry: number, n: number, size: number, tile: number, col: number[]) {
  const r = rng(seed); if (!b.lod) { n = Math.ceil(n * 1.5); size *= 0.84 } else if (b.lod === 1) { n = Math.ceil(n * 0.42); size *= 1.45 } else if (b.lod > 1) { n = Math.ceil(n * 0.13); size *= 2.35 }
  for (let i = 0; i < n; i++) { const a = r() * 6.283, w = Math.sqrt(1 - (r() * 1.7 - 0.7) ** 2 || 0) || 0.3, h = r() * 1.5 - 0.5, q = 0.55 + 0.45 * r(), p: V3 = [cx + Math.cos(a) * rx * w * q, cy + h * ry * q, cz + Math.sin(a) * rx * w * q]; const t = r() * 6.283, f = (r() - 0.5) * 1.5, s = size * (0.75 + r() * 0.5); const u: V3 = [Math.cos(t) * s, 0, Math.sin(t) * s], v: V3 = [-Math.sin(t) * Math.sin(f) * s, Math.cos(f) * s, Math.cos(t) * Math.sin(f) * s]; const ao = 110 + 145 * Math.min(1, Math.max(0, 0.5 + (p[1] - cy) / (ry * 1.6))) * (0.6 + 0.4 * q); card(b, p, u, v, tile, [cx, cy - ry * 0.3, cz], ao, col[Math.floor(r() * col.length)]) }
}
/**
 * One continuous, tapering limb along a smooth curve. `r` gives the radius at each control point;
 * `flare` swells the foot into buttress roots, `rings` adds the leaf scars of a palm trunk.
 */
function bough(b: B, ctl: V3[], r: number[], seg: number, o: { col?: number; flare?: number; rings?: number; sub?: number; seed?: number; /** 0..255, how far the bark is worn smooth */ smooth?: number } = {}) {
  b.mat(M.BARK, o.col ?? 0xffffff, o.smooth ?? 0)
  const lod = b.lod, sub = lod ? 1 : o.sub ?? 5, m = lod > 1 ? 3 : lod ? Math.max(4, seg >> 2) : seg, n = (ctl.length - 1) * sub, sd = o.seed ?? 0
  const at = (i: number): V3 => ctl[Math.max(0, Math.min(ctl.length - 1, i))]
  const P: V3[] = [], R: number[] = []
  for (let i = 0; i <= n; i++) {
    const k = Math.min(ctl.length - 2, Math.floor(i / sub)), t = i / sub - k, a = at(k - 1), p = at(k), q = at(k + 1), z = at(k + 2)
    P.push([0, 1, 2].map((e) => 0.5 * (2 * p[e] + (q[e] - a[e]) * t + (2 * a[e] - 5 * p[e] + 4 * q[e] - z[e]) * t * t + (3 * p[e] - a[e] - 3 * q[e] + z[e]) * t * t * t)) as V3); R.push(r[k] + (r[k + 1] - r[k]) * t)
  }
  const G: V3[][] = [], V: number[] = []; let e: V3 = [1, 0, 0], v = 0
  for (let i = 0; i <= n; i++) {
    const p = P[i], u = P[Math.max(0, i - 1)], w = P[Math.min(n, i + 1)], l = Math.hypot(w[0] - u[0], w[1] - u[1], w[2] - u[2]) || 1, d: V3 = [(w[0] - u[0]) / l, (w[1] - u[1]) / l, (w[2] - u[2]) / l]
    // carry the ring frame along the curve so the bark never twists
    const k = e[0] * d[0] + e[1] * d[1] + e[2] * d[2]; e = [e[0] - d[0] * k, e[1] - d[1] * k, e[2] - d[2] * k]; const q = Math.hypot(...e) || 1; e = [e[0] / q, e[1] / q, e[2] / q]
    const f: V3 = [d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]], row: V3[] = []
    if (i) v += Math.hypot(p[0] - u[0], p[1] - u[1], p[2] - u[2]); V.push(v)
    const foot = o.flare ? o.flare * Math.exp(-Math.max(0, p[1]) / 0.42) : 0, scar = o.rings && !lod ? 1 + 0.07 * (1 - ((v / o.rings) % 1)) : 1
    for (let j = 0; j < m; j++) { const t = (j / m) * 6.28318, c = Math.cos(t), s = Math.sin(t); const g = R[i] * scar * (1 + foot * (0.55 + 0.75 * Math.pow(0.5 + 0.5 * Math.cos(5 * t + sd), 2)) + (lod ? 0 : 0.055 * Math.sin(3 * t + p[1] * 1.7 + sd) + 0.03 * Math.sin(5 * t - p[1] * 2.9 + sd))); row.push([p[0] + (e[0] * c + f[0] * s) * g, p[1] + (e[1] * c + f[1] * s) * g, p[2] + (e[2] * c + f[2] * s) * g]) }
    G.push(row)
  }
  const wrap = Math.max(1, Math.round(r[0] * 6.28)), base = b.p.length / 3
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    const g = G[i][j % m], x = G[i][(j + 1) % m], y = G[i][(j + m - 1) % m], z = G[Math.min(n, i + 1)][j % m], w = G[Math.max(0, i - 1)][j % m]
    const A = [x[0] - y[0], x[1] - y[1], x[2] - y[2]], L = [z[0] - w[0], z[1] - w[1], z[2] - w[2]], N = [A[1] * L[2] - A[2] * L[1], A[2] * L[0] - A[0] * L[2], A[0] * L[1] - A[1] * L[0]], l = Math.hypot(...N) || 1
    b.vert(g[0], g[1], g[2], N[0] / l, N[1] / l, N[2] / l, (j / m) * wrap, V[i])
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const k = base + i * (m + 1) + j; b.i.push(k, k + 1, k + m + 1, k + 1, k + m + 2, k + m + 1) }
  return P
}
/** Main limbs that grow out of the trunk, each splitting into finer branches that reach into the canopy. */
function crown(b: B, r: () => number, n: number, y0: number, reach: number, top: number, r0: number, col: number) {
  if (b.lod > 1) return
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283 + r() * 0.7, c = Math.cos(a), s = Math.sin(a), R = reach * (0.8 + r() * 0.4), H = top + r() * 0.9, y = y0 + r() * 0.5, h = H - y, bend = (r() - 0.5) * 0.9
    const P = bough(b, [[c * 0.04, y - 0.7, s * 0.04], [c * R * 0.12, y + h * 0.16, s * R * 0.12], [c * R * 0.5 - s * bend, y + h * 0.58, s * R * 0.5 + c * bend], [c * R, H, s * R]], [r0, r0 * 0.86, r0 * 0.5, r0 * 0.16], 8, { col, seed: i * 2.1, sub: 3 })
    if (b.lod) continue
    for (let k = 0; k < 3; k++) { const p = P[Math.floor(P.length * (0.42 + k * 0.17))], t = a + (k % 2 ? 1 : -1) * (0.6 + r() * 0.5), l = R * (0.3 + r() * 0.16), up = 0.8 + r() * 1.1; bough(b, [p, [p[0] + Math.cos(t) * l * 0.5, p[1] + up * 0.35, p[2] + Math.sin(t) * l * 0.5], [p[0] + Math.cos(t) * l, p[1] + up, p[2] + Math.sin(t) * l]], [r0 * 0.36, r0 * 0.24, r0 * 0.07], 5, { col, sub: 2 }) }
  }
}

/** Trembesi / rain tree: the wide umbrella crown of Jakarta's boulevards. */
export function trembesi(b: B, v: number) { const r = rng(v + 3), col = 0xe2d8ca; bough(b, [[0, -0.35, 0], [0.05, 0.5, 0], [0.12, 1.9, 0.05], [0.1, 3.3, 0.05], [0.1, 4, 0.05]], [0.56, 0.5, 0.43, 0.4, 0.16], 18, { col, flare: 0.8, seed: v, sub: 4 }); crown(b, r, 6, 3.1, 4.6, 7.2, 0.27, col); canopy(b, v * 9 + 1, 0, 8.4, 0, 6.8, 2.5, 150, 1.5, 2, [0xffffff, 0xe4ecd0, 0xf6f2d4]) }
export function ketapang(b: B, v: number) {
  const col = 0xf4eee2, r = rng(v + 5); bough(b, [[0, -0.3, 0], [0.04, 0.6, 0.02], [0.02, 3.5, 0.06], [0.12, 6.5, 0], [0.1, 9.2, 0]], [0.27, 0.23, 0.18, 0.12, 0.04], 12, { col, smooth: 120, flare: 0.55, seed: v })
  // ketapang branches in flat, separate tiers
  const L = b.lod > 1 ? 2 : 4; for (let i = 0; i < L; i++) { const y = 3.8 + (i * 5.8) / L, R = 3.7 - (i * 2.4) / L; if (b.lod < 2) for (let k = 0; k < 5; k++) { const a = (k / 5) * 6.283 + i + r() * 0.4, c = Math.cos(a), s = Math.sin(a); bough(b, [[0.05, y - 0.35, 0.02], [c * R * 0.4, y - 0.12, s * R * 0.4], [c * R * 0.85, y + 0.1, s * R * 0.85]], [0.075, 0.05, 0.015], 6, { col, smooth: 120, sub: 3 }) } canopy(b, v * 7 + i, 0, y, 0, R, 0.7, 26, 1.05, 2, [0xffffff, 0xe0f0c8, 0xfff0d0]) }
}
export function flamboyant(b: B, v: number) { const r = rng(v + 9), col = 0xf6ecdc; bough(b, [[0, -0.3, 0], [0.03, 0.5, 0.02], [-0.06, 1.7, 0.05], [0, 2.9, 0]], [0.38, 0.33, 0.29, 0.14], 14, { col, flare: 0.7, seed: v }); crown(b, r, 5, 2.4, 3.2, 5.4, 0.19, col); canopy(b, v * 5 + 2, 0, 6.2, 0, 4.7, 2, 95, 1.25, 3, [0xffffff, 0xffe8d8]) }
export function mango(b: B, v: number) { const r = rng(v + 12), col = 0xcabfae; bough(b, [[0, -0.3, 0], [0.04, 0.5, 0], [0.08, 1.6, 0.04], [0, 2.9, 0]], [0.35, 0.3, 0.26, 0.12], 14, { col, flare: 0.6, seed: v + 2 }); crown(b, r, 5, 2.3, 2.3, 5.4, 0.17, col); canopy(b, v * 3 + 4, 0, 6, 0, 3.6, 3.2, 105, 1.25, 0, [0xffffff, 0xdcecc8, 0xeef4d0]) }
export function banana(b: B, v: number) { const r = rng(v + 21); for (let k = 0; k < 3; k++) { const x = (r() - 0.5) * 1.6, z = (r() - 0.5) * 1.6, h = 2 + r() * 1; b.mat(M.PLASTIC, 0x8a9a5a); b.lathe(x, 0, z, [[0.2, 0], [0.13, h]], 7); const n = b.lod ? 4 : 7; for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + r(), c = Math.cos(a), s = Math.sin(a), l = 1.35; const p: V3 = [x + c * l * 0.95, h + 0.75, z + s * l * 0.95]; card(b, p, [c * l, 0.32 - (i % 3) * 0.4, s * l], [-s * 0.62, 0.1, c * 0.62], 1, [x, h - 1, z], 225, 0xe4ffc0) } } }
export function bougain(b: B, v: number) { canopy(b, v + 40, 0, 1.1, 0, 1.35, 0.9, 26, 0.75, 3, [0xffc8f0, 0xffffff, 0xffd0a8]) }
function palmTree(b: B, v: number, H: number, n: number, L: number) {
  const r = rng(v + 60), lean = (r() - 0.5) * 1.4, w = H > 6 ? 1 : 0.8
  const P = bough(b, [[0, -0.3, 0], [lean * 0.03, H * 0.08, 0.02], [lean * 0.25, H * 0.5, lean * 0.18], [lean, H, lean * 0.4]], [0.25 * w, 0.2 * w, 0.16 * w, 0.13 * w], 12, { col: 0xe8dccb, smooth: 190, flare: 0.5, rings: 0.24, sub: Math.round(H * 3.4), seed: v }), p = P[P.length - 1]
  b.mat(M.PLASTIC, 0x7a8a4a); b.sphere(p[0], p[1] + 0.1, p[2], 0.24 * w, 9, 1.9)
  if (!b.lod && H > 6) for (let i = 0; i < 6; i++) { const a = i * 1.05 + r(); b.mat(M.PLASTIC, i % 3 ? 0x7f8f3c : 0xa8843c); b.sphere(p[0] + Math.cos(a) * 0.3, p[1] - 0.16 - (i % 2) * 0.16, p[2] + Math.sin(a) * 0.3, 0.13, 8, 1.2) }
  if (b.lod > 1) n = Math.ceil(n * 0.5)
  const seg = b.lod > 1 ? 1 : b.lod ? 2 : 5
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + r() * 0.2, c = Math.cos(a), s = Math.sin(a); let e = 0.95 - (i / n) * 1.35, q: V3 = [p[0], p[1] + 0.25, p[2]]
    // each frond is a drooping spine with two leaflet blades folded down from it
    const fold = 0.42, S: { q: V3; e: number }[] = [{ q, e }]
    for (let k = 0; k < seg; k++) { const l = L / seg; q = [q[0] + c * Math.cos(e) * l, q[1] + Math.sin(e) * l, q[2] + s * Math.cos(e) * l]; e -= (0.95 / seg) * (0.6 + (k / seg) * 0.9); S.push({ q, e }) }
    b.mat(M.LEAF, i % 5 ? 0xffffff : 0xf0e6b0, 140 + 100 * (1 - i / n))
    for (const h of [-1, 1]) {
      const k0 = b.p.length / 3
      S.forEach(({ q, e }, k) => { const W = 0.93 * (1 - 0.72 * (k / seg) ** 3), u = 0.505 + (k / seg) * 0.49, up: V3 = [-c * Math.sin(e), Math.cos(e), -s * Math.sin(e)], sx = -s * h, sz = c * h, N: V3 = [up[0] + sx * fold, up[1] + 0.2, up[2] + sz * fold], l = Math.hypot(...N); b.vert(q[0], q[1], q[2], N[0] / l, N[1] / l, N[2] / l, u, 0.25); b.vert(q[0] + sx * W - up[0] * fold * W, q[1] - up[1] * fold * W, q[2] + sz * W - up[2] * fold * W, N[0] / l, N[1] / l, N[2] / l, u, h > 0 ? 0.495 : 0.005) })
      for (let k = 0; k < seg; k++) { const t = k0 + k * 2; b.i.push(t, t + 1, t + 2, t + 1, t + 3, t + 2) }
    }
  }
}
export function palm(b: B, v: number) { palmTree(b, v, 9.5, 18, 3.4) }
export function palmS(b: B, v: number) { palmTree(b, v + 9, 4.4, 14, 2.3) }
