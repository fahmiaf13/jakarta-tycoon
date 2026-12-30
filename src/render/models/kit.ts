import { MB, TINT } from './builder'
import { M, shopUV, boardUV } from '../textures'
import type { Rng } from '../../core/rng'
import { pick } from '../../core/rng'

/** Builder plus prop attachments (trees etc. that are instanced separately). */
export class B extends MB {
  props: { key: string; x: number; z: number; s: number; y: number }[] = []
  wi = 0
  prop(key: string, x: number, z: number, s = 1, y = 0) { this.props.push({ key, x, z, s, y }) }
}

export const PAL = {
  kampung: [0x9fc9b0, 0x7fbdb8, 0xe7c9a0, 0xe9dfc4, 0xa9c4d8, 0xe2b3a4, 0xd9d3c4, 0xc8d49a, 0xf0e2b0, 0xc7b3cf, 0xe8e4da],
  roof: [0xb0563a, 0x9c4a33, 0xa8603f, 0x7d4a3c, 0x8f4638],
  seng: [0xb9b6ae, 0x9aa3a6, 0xa58f7e, 0x7f9aa8, 0xb07f63],
  ruko: [0xe9e2d0, 0xd8d2c6, 0xe6cfa6, 0xcfd8d6, 0xe3b9a0, 0xb9c9c0, 0xf0ead9],
  cloth: [0xc23b3b, 0x2f6fb0, 0xf0f0ea, 0xe6b23a, 0x3f8f6a, 0x7a4b8f, 0x222831, 0xe88fa3],
}
const DARK = 0x3a3d40

export interface Win { frame?: number; grille?: boolean; kind?: number; refl?: number; sill?: boolean; tint?: number; split?: number; lite?: boolean; /** sits on a solid wall instead of in an opening cut by wall() */ proud?: boolean }
/** Framed window with recessed glazing, mullions, sill and optional security grille (teralis). */
export function win(b: B, x0: number, y0: number, x1: number, y1: number, o: Win = {}) {
  if (o.proud) { b.push(0, 0, b.lod ? 0 : 0.125); win(b, x0, y0, x1, y1, { ...o, proud: false }); b.pop(); return }
  const w = x1 - x0, h = y1 - y0, k = b.wi++, z = b.lod === 0 ? -0.1 : 0.025
  b.mat(M.GLASS, o.tint ?? 0x55626a, (k * 37) % 251, o.kind ?? 0, o.refl ?? 45)
  b.rect(x0, y0, x1, y1, z, [k, 0.02, k + Math.min(0.99, w / 3 + 0.3), 0.98])
  if (b.lod > 0) return
  const f = 0.07, fc = o.frame ?? 0xf2f0ea
  b.mat(M.PLASTIC, fc)
  if (o.lite) { const n = Math.max(2, Math.round(w / 0.9)); for (let i = 1; i < n; i++) b.rect(x0 + (w * i) / n - 0.03, y0, x0 + (w * i) / n + 0.03, y1, -0.05); b.rect(x0, y0, x1, y0 + f, -0.04); b.rect(x0, y1 - f, x1, y1, -0.04); b.rect(x0, y0, x0 + f, y1, -0.04); b.rect(x1 - f, y0, x1, y1, -0.04); return }
  b.box(x0 + f / 2, y0, -0.05, f, h, 0.1, 'flr'); b.box(x1 - f / 2, y0, -0.05, f, h, 0.1, 'flr')
  b.box((x0 + x1) / 2, y0, -0.05, w, f, 0.1, 'ft'); b.box((x0 + x1) / 2, y1 - f, -0.05, w, f, 0.1, 'fd')
  const n = o.split ?? Math.max(1, Math.round(w / 0.8))
  for (let i = 1; i < n; i++) b.box(x0 + (w * i) / n, y0, -0.06, 0.05, h, 0.08, 'flr')
  if (h > 1.1) b.box((x0 + x1) / 2, y0 + h * 0.72, -0.06, w, 0.045, 0.08, 'ftd')
  if (o.sill !== false) { b.mat(M.CONCRETE, 0xd8d4ca); b.box((x0 + x1) / 2, y0 - 0.09, 0.07, w + 0.24, 0.09, 0.26, 'flrtd') }
  if (o.grille) { b.mat(M.METAL, 0x2c2f31); const m = Math.round(w / 0.16); for (let i = 1; i < m; i++) b.box(x0 + (w * i) / m, y0, 0.03, 0.018, h, 0.018, 'flr'); b.box((x0 + x1) / 2, y0 + h / 2, 0.03, w, 0.03, 0.02, 'ftd') }
}
export function door(b: B, x0: number, y0: number, x1: number, y1: number, col = 0x6b452b) {
  const w = x1 - x0
  b.mat(M.WOOD, col); b.rect(x0, y0, x1, y1, b.lod ? 0.03 : -0.1)
  if (b.lod) return
  b.mat(M.WOOD, 0x4a3020); for (const s of [x0 + 0.04, x1 - 0.04]) b.box(s, y0, -0.03, 0.08, y1 - y0, 0.12, 'flr'); b.box((x0 + x1) / 2, y1 - 0.08, -0.03, w, 0.08, 0.12, 'fd')
  b.box((x0 + x1) / 2, y0 + 0.25, -0.085, w * 0.66, 0.65, 0.03, 'flrt'); b.box((x0 + x1) / 2, y0 + 1.1, -0.085, w * 0.66, 0.75, 0.03, 'flrt')
  b.mat(M.GOLD, 0xc9a45a); b.sphere(x1 - 0.16, y0 + 1.0, -0.04, 0.045, 6)
}

export type Open = { x0: number; y0: number; x1: number; y1: number; fill: (b: B, x0: number, y0: number, x1: number, y1: number) => void }
/** Wall in the XY plane (facing +z) with real openings cut through it, including reveals. */
export function wall(b: B, x0: number, x1: number, y0: number, y1: number, set: () => void, op: Open[] = []) {
  set()
  if (b.lod > 0 || !op.length) { b.rect(x0, y0, x1, y1); for (const o of op) o.fill(b, o.x0, o.y0, o.x1, o.y1); return }
  const ys = [...new Set([y0, y1, ...op.flatMap((o) => [o.y0, o.y1])])].sort((a, c) => a - c)
  for (let i = 0; i < ys.length - 1; i++) {
    const a = ys[i], c = ys[i + 1]; if (c - a < 1e-4) continue
    const cut = op.filter((o) => o.y0 < c - 1e-4 && o.y1 > a + 1e-4).sort((p, q) => p.x0 - q.x0)
    let x = x0; for (const o of cut) { if (o.x0 > x + 1e-4) b.rect(x, a, o.x0, c); x = Math.max(x, o.x1) } if (x < x1 - 1e-4) b.rect(x, a, x1, c)
  }
  const d = 0.16
  for (const o of op) {
    b.quad([o.x0, o.y0, 0], [o.x0, o.y0, -d], [o.x0, o.y1, -d], [o.x0, o.y1, 0]); b.quad([o.x1, o.y0, -d], [o.x1, o.y0, 0], [o.x1, o.y1, 0], [o.x1, o.y1, -d])
    b.quad([o.x0, o.y0, 0], [o.x1, o.y0, 0], [o.x1, o.y0, -d], [o.x0, o.y0, -d]); b.quad([o.x0, o.y1, -d], [o.x1, o.y1, -d], [o.x1, o.y1, 0], [o.x0, o.y1, 0])
  }
  for (const o of op) o.fill(b, o.x0, o.y0, o.x1, o.y1)
}
/** Runs f for the 4 sides of a w×d box: local wall space, side width passed. 0 front,1 right,2 back,3 left. */
export function sides(b: B, w: number, d: number, f: (sw: number, side: number) => void) {
  b.at(0, 0, d / 2, 0, () => f(w, 0)); b.at(w / 2, 0, 0, Math.PI / 2, () => f(d, 1)); b.at(0, 0, -d / 2, Math.PI, () => f(w, 2)); b.at(-w / 2, 0, 0, -Math.PI / 2, () => f(d, 3))
}

export function ac(b: B, x: number, y: number, z = 0) {
  if (b.lod > 0) return
  b.at(x, y, z, 0, () => {
    b.mat(M.PLASTIC, 0xe4e3dc); b.box(0, 0, 0.24, 0.84, 0.56, 0.32, 'flrtd')
    b.mat(M.PLASTIC, 0x2a2c2e); b.push(-0.12, 0.28, 0.405); const n = 10; const c = b.vert(0, 0, 0, 0, 0, 1, 0, 0); for (let i = 0; i <= n; i++) b.vert(Math.cos((i / n) * 6.283) * 0.22, Math.sin((i / n) * 6.283) * 0.22, 0, 0, 0, 1, 0, 0); for (let i = 0; i < n; i++) b.tri(c, c + 1 + i, c + 2 + i); b.pop()
    b.mat(M.PLASTIC, 0xc9c8c2); b.box(-0.12, 0.06, 0.41, 0.03, 0.44, 0.01, 'f'); b.box(-0.12, 0.265, 0.41, 0.44, 0.03, 0.01, 'f')
    b.mat(M.METAL, DARK); b.box(-0.3, -0.05, 0.2, 0.04, 0.05, 0.4, 'flrd'); b.box(0.3, -0.05, 0.2, 0.04, 0.05, 0.4, 'flrd')
    b.mat(M.PLASTIC, 0xdedcd2); b.tube([0.4, 0.2, 0.12], [0.55, -0.9, 0.05], 0.025, 4)
  })
}
/** Rooftop water tank (toren) on a steel frame. */
export function toren(b: B, x: number, y: number, z: number, r: Rng) {
  const c = pick(r, [0xe8792a, 0x2368a8, 0xd9dcde, 0xe8792a, 0x2b8a57]), h = 0.7 + r() * 0.9
  if (b.lod < 2) { b.mat(M.METAL, 0x6f6a62); for (const [i, j] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) b.box(x + i, y, z + j, 0.08, h, 0.08, 'fblr'); b.box(x, y + h, z, 1.3, 0.07, 1.3, 'fblrtd') }
  b.mat(c === 0xd9dcde ? M.METAL : M.PLASTIC, c)
  if (b.lod === 0) b.lathe(x, y + h + 0.07, z, [[0.5, 0], [0.56, 0.06], [0.56, 0.4], [0.53, 0.43], [0.56, 0.47], [0.56, 0.8], [0.53, 0.83], [0.56, 0.87], [0.55, 1.15], [0.24, 1.38], [0.2, 1.46]], 14)
  else b.lathe(x, y + h + 0.07, z, [[0.55, 0], [0.55, 1.15], [0.2, 1.45]], 8)
}
export function dish(b: B, x: number, y: number, z: number, a = 0) {
  if (b.lod > 0) return
  b.at(x, y, z, a, () => { b.mat(M.METAL, 0x8b8d8f); b.tube([0, 0, 0], [0, 0.9, 0], 0.04); b.mat(M.METAL, 0xd2d4d4)
    const n = 12, rr = 0.62; b.push(0, 1.05, 0.05); for (const s of [1, -1]) { const c = b.vert(0, 0, -0.14, 0, 0.5 * s, 0.86 * s, 0, 0); for (let i = 0; i <= n; i++) { const t = (i / n) * 6.283; b.vert(Math.cos(t) * rr, Math.sin(t) * rr * 0.86, 0.1 - Math.sin(t) * 0.35, 0, 0.5 * s, 0.86 * s, 0, 0) } for (let i = 0; i < n; i++) if (s > 0) b.tri(c, c + 1 + i, c + 2 + i); else b.tri(c, c + 2 + i, c + 1 + i) } b.pop() })
}
export function antenna(b: B, x: number, y: number, z: number, h: number, light = true) {
  b.mat(M.METAL, 0xb9453b); const n = b.lod ? 2 : 6
  for (let i = 0; i < n; i++) { b.mat(M.METAL, i % 2 ? 0xe9e9e6 : 0xb9382e); b.tube([x, y + (h * i) / n, z], [x, y + (h * (i + 1)) / n, z], 0.18 - (0.12 * i) / n, 5) }
  if (b.lod === 0) for (let i = 1; i < 4; i++) { b.mat(M.METAL, 0xa9adb0); const q = y + h * (0.4 + i * 0.13); b.tube([x - 0.7, q, z], [x + 0.7, q, z], 0.03, 4) }
  if (light) { b.mat(M.LAMP, 0xff2a18, 255, 2); b.sphere(x, y + h, z, 0.35, 6) }
}
/** Steel or concrete balustrade along x. */
export function rail(b: B, x0: number, x1: number, y: number, z: number, h = 0.95, col = 0x4a4e50, step = 0.35) {
  if (b.lod > 1) return
  b.mat(M.METAL, col); const w = x1 - x0, c = (x0 + x1) / 2
  b.box(c, y + h - 0.05, z, w, 0.05, 0.05, b.lod ? 'fb' : 'fbtd')
  if (b.lod) { b.box(c, y + h * 0.4, z, w, 0.04, 0.03, 'fb'); return }
  b.box(c, y + 0.1, z, w, 0.03, 0.03, 'fbt'); const n = Math.max(1, Math.round(w / step)); for (let i = 0; i <= n; i++) b.box(x0 + (w * i) / n, y, z, 0.03, h - 0.05, 0.03, 'fblr')
}
export function awning(b: B, x: number, y: number, w: number, d: number, col: number, z = 0) {
  b.mat(M.FABRIC, col); b.quad([x - w / 2, y - 0.5, z + d], [x + w / 2, y - 0.5, z + d], [x + w / 2, y, z], [x - w / 2, y, z]); if (b.lod < 2) b.quad([x + w / 2, y - 0.51, z + d], [x - w / 2, y - 0.51, z + d], [x - w / 2, y - 0.02, z], [x + w / 2, y - 0.02, z])
  if (b.lod === 0) { b.mat(M.FABRIC, 0xf1ede2); const n = Math.round(w / 0.4); for (let i = 0; i < n; i++) { if (i & 1) b.mat(M.FABRIC, col); else b.mat(M.FABRIC, 0xf1ede2); const a = x - w / 2 + (w * i) / n; b.rect(a, y - 0.76, a + w / n, y - 0.5, z + d) } b.mat(M.METAL, 0x8d8f90); b.tube([x - w / 2, y - 0.5, z + d], [x - w / 2, y - 1.0, z], 0.02, 4); b.tube([x + w / 2, y - 0.5, z + d], [x + w / 2, y - 1.0, z], 0.02, 4) }
}
export function shopSign(b: B, x: number, y: number, w: number, h: number, i: number, z = 0.12, glow = 200) {
  b.mat(M.SIGN, 0xffffff, glow); b.rect(x - w / 2, y, x + w / 2, y + h, z + 0.02, shopUV(i))
  if (b.lod === 0) { b.mat(M.METAL, 0x55585a); b.box(x, y - 0.03, z / 2, w + 0.08, h + 0.06, z, 'lrtd') }
}
/** Double-sided freestanding billboard. */
export function billboard(b: B, x: number, y: number, z: number, w: number, h: number, i: number, ry = 0, post = true) {
  b.at(x, y, z, ry, () => {
    if (post) { b.mat(M.METAL, 0x6d7274); b.cyl(0, 0, 0, 0.42, 0.36, 9, 10); b.box(0, 9 - 0.3, 0, w * 0.7, 0.4, 0.5) }
    const y0 = post ? 9 : 0
    b.mat(M.SIGN, 0xffffff, 235); b.rect(-w / 2, y0, w / 2, y0 + h, 0.32, boardUV(i)); if (post) { b.push(0, 0, 0, Math.PI); b.rect(-w / 2, y0, w / 2, y0 + h, 0.32, boardUV(i + 5)); b.pop() }
    b.mat(M.METAL, 0x44484a); b.box(0, y0 - 0.15, 0, w + 0.3, h + 0.3, 0.6, post ? 'lrtd' : 'lrtdb')
    if (b.lod === 0) for (let k = -1; k <= 1; k++) { b.tube([k * w * 0.32, y0, 0.3], [k * w * 0.32, y0 - 0.2, 1.4], 0.03, 4); b.mat(M.LAMP, 0xfff2d0, 90); b.box(k * w * 0.32, y0 - 0.25, 1.4, 0.5, 0.12, 0.2); b.mat(M.METAL, 0x44484a) }
  })
}
/** Pitched tile roof with overhang, gable walls, fascia and ridge. Ridge runs along x. */
export function gable(b: B, w: number, d: number, y: number, rise: number, over: number, roof: () => void, end: () => void) {
  const hw = w / 2 + over, hd = d / 2 + over, k = rise / (d / 2), e = y - over * k, t = y + rise, th = 0.14
  roof(); b.quad([-hw, e, hd], [hw, e, hd], [hw, t, 0], [-hw, t, 0]); b.quad([hw, e, -hd], [-hw, e, -hd], [-hw, t, 0], [hw, t, 0])
  end(); const v = (x: number, s: number) => { const i = b.vert(x, y, -s * d / 2, s, 0, 0, 0, 0); b.vert(x, y, s * d / 2, s, 0, 0, d / 3, 0); b.vert(x, t, 0, s, 0, 0, d / 6, rise / 3); return i }
  const a = v(w / 2, 1), c = v(-w / 2, -1); b.tri(a, a + 2, a + 1); b.tri(c, c + 2, c + 1)
  if (b.lod < 2) { b.mat(M.WOOD, 0xd9cfbd); b.quad([-hw, e - th, hd], [hw, e - th, hd], [hw, e, hd], [-hw, e, hd]); b.quad([hw, e - th, -hd], [-hw, e - th, -hd], [-hw, e, -hd], [hw, e, -hd])
    for (const s of [1, -1]) { const x = s * hw; const f: [number, number, number][] = [[x, e - th, hd], [x, t - th, 0], [x, t, 0], [x, e, hd]], g: [number, number, number][] = [[x, t - th, 0], [x, e - th, -hd], [x, e, -hd], [x, t, 0]]; if (s > 0) { b.quad(f[0], f[1], f[2], f[3]); b.quad(g[0], g[1], g[2], g[3]) } else { b.quad(f[1], f[0], f[3], f[2]); b.quad(g[1], g[0], g[3], g[2]) } }
    b.mat(M.PLASTER, 0x8d8578); b.quad([hw, e - th, hd], [-hw, e - th, hd], [-hw, t - th, 0], [hw, t - th, 0]); b.quad([-hw, e - th, -hd], [hw, e - th, -hd], [hw, t - th, 0], [-hw, t - th, 0]) }
  if (b.lod === 0) { roof(); b.tube([-hw, t + 0.02, 0], [hw, t + 0.02, 0], 0.13, 6) }
}
/** Hipped (limasan) roof; optional second steep tier makes a joglo. */
export function hip(b: B, w: number, d: number, y: number, rise: number, over: number, roof: () => void, ridge = Math.max(0, w - d), top = 0) {
  const a = w / 2 + over, c = d / 2 + over, r = ridge / 2, t = y + rise, q = top; roof()
  b.quad([-a, y, c], [a, y, c], [r + q, t, q], [-r - q, t, q]); b.quad([a, y, -c], [-a, y, -c], [-r - q, t, -q], [r + q, t, -q]); b.quad([a, y, c], [a, y, -c], [r + q, t, -q], [r + q, t, q]); b.quad([-a, y, -c], [-a, y, c], [-r - q, t, q], [-r - q, t, -q])
  if (b.lod < 2) { b.mat(M.WOOD, 0xcfc4b0); b.box(0, y - 0.16, 0, a * 2, 0.16, c * 2, 'fblrd') }
  if (b.lod === 0) { roof(); for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.tube([i * a, y + 0.02, j * c], [i * (r + q), t + 0.02, j * q], 0.1, 5); b.tube([-r - q, t + 0.03, 0], [r + q, t + 0.03, 0], 0.12, 5) }
}
export function fence(b: B, x0: number, x1: number, z: number, h: number, wallC: number, gate = true) {
  const w = x1 - x0, g = gate ? Math.min(3.2, w * 0.4) : 0
  b.mat(M.PLASTER, wallC); b.box(x0 + (w - g) / 2, 0, z, w - g, h * 0.55, 0.16)
  if (b.lod < 2) rail(b, x0, x1 - g, h * 0.55, z, h * 0.5, 0x2f3335, 0.22)
  if (b.lod === 0) { b.mat(M.PLASTER, wallC); for (const x of [x0 + 0.15, x1 - g, x1 - 0.12]) { b.box(x, 0, z, 0.32, h + 0.2, 0.32); b.box(x, h + 0.2, z, 0.42, 0.08, 0.42, 'fblrtd') } if (gate) { b.mat(M.METAL, 0x35393b); rail(b, x1 - g + 0.2, x1 - 0.3, 0.05, z, h, 0x35393b, 0.18) } }
}
export function laundry(b: B, x0: number, x1: number, y: number, z: number, r: Rng) {
  if (b.lod > 0) return
  b.mat(M.METAL, 0x9a9a95); b.tube([x0, y - 1.5, z], [x0, y, z], 0.03, 4); b.tube([x1, y - 1.5, z], [x1, y, z], 0.03, 4); b.tube([x0, y - 0.05, z], [x1, y - 0.05, z], 0.012, 3)
  let x = x0 + 0.15; while (x < x1 - 0.4) { const w = 0.35 + r() * 0.45, h = 0.5 + r() * 0.55; b.mat(M.FABRIC, pick(r, PAL.cloth)); b.rect(x, y - 0.05 - h, x + w, y - 0.05, z + 0.01); b.push(0, 0, 0); b.quad([x + w, y - 0.05 - h, z - 0.01], [x, y - 0.05 - h, z - 0.01], [x, y - 0.05, z - 0.01], [x + w, y - 0.05, z - 0.01]); b.pop(); x += w + 0.08 + r() * 0.2 }
}
export function pot(b: B, x: number, z: number, s = 1) {
  if (b.lod > 0) return
  b.mat(M.PLASTIC, 0xa45a3a); b.lathe(x, 0, z, [[0.16 * s, 0], [0.24 * s, 0.35 * s], [0.27 * s, 0.38 * s]], 8, false); b.mat(M.GRASS, 0x9ed07a); b.sphere(x, 0.55 * s, z, 0.32 * s, 7, 0.9)
}
/** Parked underbone motorbike, a fixture of every Jakarta frontage. */
export function parkedMoto(b: B, x: number, z: number, ry: number, col: number) {
  if (b.lod > 0) return
  b.at(x, 0, z, ry, () => {
    b.mat(M.PLASTIC, 0x18191a); for (const q of [-0.6, 0.6]) { b.push(0, 0.29, q, Math.PI / 2); for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283, c = ((i + 1) / 10) * 6.283; b.tube([Math.cos(a) * 0.25, Math.sin(a) * 0.25, 0], [Math.cos(c) * 0.25, Math.sin(c) * 0.25, 0], 0.045, 4) } b.pop() }
    b.mat(M.PAINT, col, 60, 60); b.box(0, 0.32, -0.25, 0.26, 0.38, 0.75); b.box(0, 0.35, 0.42, 0.32, 0.62, 0.12); b.mat(M.PLASTIC, 0x202224); b.box(0, 0.7, -0.25, 0.26, 0.1, 0.8); b.tube([-0.33, 1.02, 0.36], [0.33, 1.02, 0.36], 0.025, 4); b.tube([0, 0.3, 0.58], [0, 1.0, 0.38], 0.03, 4)
  })
}
/** Glass curtain wall in wall space: one glazed plane, real fins and spandrels standing proud of it. */
export interface CW { glass: number; refl: number; frame: number; fin?: number; finEvery?: number; finD?: number; slab?: number; slabH?: number; slabD?: number; kind?: number; seed?: number }
export function curtain(b: B, w: number, y0: number, floors: number, fh: number, o: CW, x = 0) {
  const h = floors * fh, a = x - w / 2, c = x + w / 2, bay = 1.6, bays = Math.max(1, Math.round(w / 3.2)), s = o.seed ?? 3
  if (b.lod > 1) { b.mat(M.FACADE, o.glass, s, 26, 128 + Math.round(o.refl / 2)); b.rect(a, y0, c, y0 + h, 0, [0, 0, bays, floors]); return }
  b.mat(M.GLASS, o.glass, s, o.kind ?? 1, o.refl); b.rect(a, y0, c, y0 + h, 0, [0, 0, bays, floors])
  const sh = o.slabH ?? 0.75, sd = o.slabD ?? 0.09
  b.mat(M.METAL, o.slab ?? o.frame)
  for (let i = 0; i <= floors; i++) { const y = y0 + i * fh - (i ? sh * 0.5 : 0); if (b.lod) b.rect(a, y, c, y + sh * (i && i < floors ? 1 : 0.5), sd); else b.box(x, y, sd / 2, w, sh * (i && i < floors ? 1 : 0.5), sd, 'ftd') }
  const n = Math.round(w / (o.fin ?? bay)), ev = b.lod ? 2 : 1; b.mat(M.METAL, o.frame); const fd = o.finD ?? 0.16
  for (let i = 0; i <= n; i += ev) b.box(a + (w * i) / n, y0, fd / 2, 0.09, h, fd, b.lod ? 'f' : 'flr')
}
/** Punched-window masonry facade for mid-rises. */
export function punched(b: B, w: number, y0: number, floors: number, fh: number, set: () => void, bays: number, o: Win & { wh?: number; ww?: number; ledge?: number; acs?: Rng } = {}) {
  const bw = w / bays, ww = (o.ww ?? 0.6) * bw, wh = o.wh ?? 1.5
  if (b.lod > 1) { set(); const [r, g, q] = [(b as unknown as { cr: number }).cr, (b as unknown as { cg: number }).cg, (b as unknown as { cb: number }).cb]; const t = (b as unknown as { ct: number }).ct; b.mat(M.FACADE, (r << 16) | (g << 8) | q | (t ? TINT : 0), 9, 100, 0); b.rect(-w / 2, y0, w / 2, y0 + floors * fh, 0, [0, 0, bays, floors]); return }
  for (let f = 0; f < floors; f++) {
    const y = y0 + f * fh, op: Open[] = []
    for (let i = 0; i < bays; i++) { const c = -w / 2 + bw * (i + 0.5); op.push({ x0: c - ww / 2, x1: c + ww / 2, y0: y + 0.95, y1: y + 0.95 + wh, fill: (q, a, d, e, g) => win(q, a, d, e, g, f > 2 ? { ...o, lite: true } : o) }) }
    wall(b, -w / 2, w / 2, y, y + fh, set, op)
    if (o.ledge) { b.mat(M.CONCRETE, o.ledge); b.box(0, y - 0.12, 0.12, w, 0.24, 0.24, 'ftd') }
    if (o.acs) for (let i = 0; i < bays; i++) if (o.acs() < (f > 5 ? 0.2 : 0.45)) ac(b, -w / 2 + bw * (i + 0.5) + ww * 0.2, y + 0.2)
  }
}
/** Rooftop clutter: parapet, stair core, tanks, chillers, ducts. */
export function roofKit(b: B, w: number, d: number, y: number, r: Rng, par = 1.0, col = 0xbdb8ac) {
  b.mat(M.MEMBRANE, 0xffffff); b.floor(-w / 2, -d / 2, w / 2, d / 2, y)
  if (par > 0) { b.mat(M.CONCRETE, col); const t = 0.2; for (const [x, z, bw, bd] of [[0, d / 2 - t / 2, w, t], [0, -d / 2 + t / 2, w, t], [w / 2 - t / 2, 0, t, d - 2 * t], [-w / 2 + t / 2, 0, t, d - 2 * t]]) b.box(x, y, z, bw, par, bd) }
  if (b.lod > 1) return
  const cw = Math.min(5, w * 0.3); b.mat(M.PLASTER, 0xd6d2c6); b.at(-w * 0.22, y, -d * 0.2, 0, () => { b.box(0, 0, 0, cw, 2.8, cw * 0.8); b.mat(M.CONCRETE, 0xb5b0a4); b.box(0, 2.8, 0, cw + 0.4, 0.2, cw * 0.8 + 0.4, 'fblrtd'); door(b, -0.45, 0.02, 0.45, 2.1); })
  toren(b, w * 0.3, y, -d * 0.3, r); if (w > 9) toren(b, w * 0.3 - 1.5, y, -d * 0.3, r)
  const n = Math.min(6, Math.floor((w * d) / 60))
  for (let i = 0; i < n; i++) { const x = (r() - 0.35) * w * 0.55, z = d * (0.05 + r() * 0.32); b.mat(M.METAL, 0xc9ccca); b.box(x, y + 0.2, z, 1.5, 1.2, 1.1); if (b.lod === 0) { b.mat(M.PLASTIC, 0x2b2d2f); b.cyl(x, y + 1.4, z, 0.42, 0.42, 0.06, 12); b.mat(M.METAL, 0x777a7a); b.box(x, y, z, 1.6, 0.2, 0.9); b.tube([x + 0.7, y + 0.5, z], [x + 2.2, y + 0.5, z], 0.09, 6); b.tube([x + 2.2, y + 0.5, z], [x + 2.2, y, z], 0.09, 6) } }
  if (b.lod === 0 && r() < 0.6) dish(b, w * 0.1, y, -d * 0.35, r() * 6)
}
export function lot(b: B, w: number, d: number, layer: number = M.PAVING, col = 0xffffff, h = 0.12) { b.mat(layer, col); b.box(0, -0.6, 0, w, 0.6 + h, d) }
