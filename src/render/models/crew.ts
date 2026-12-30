import { M } from '../textures'
import { rng, pick } from '../../core/rng'
import type { B } from './kit'
import type { V3 } from './builder'

/** Things a kelurahan complains about, and what a crew brings along. Origin on the ground, front to +z. */

const BAG = [0x17181a, 0x17181a, 0x1c1d20, 0x222326, 0x2a2b2e, 0xd8d8d0, 0xc9c6ba, 0x8f3a32, 0x35608c]
function bag(b: B, x: number, y: number, z: number, r: number, col: number) {
  b.mat(M.PLASTIC, col, 60); b.sphere(x, y + r * 0.62, z, r, b.lod ? 6 : 10, 0.78); if (!b.lod) b.lathe(x, y + r * 1.28, z, [[r * 0.22, 0], [r * 0.08, r * 0.14], [r * 0.26, r * 0.36]], 6, false)
}
function scraps(b: B, r: ReturnType<typeof rng>, n: number, R: number) {
  for (let i = 0; i < (b.lod ? n >> 1 : n); i++) { const a = r() * 6.283, d = Math.sqrt(r()) * R, k = r(); b.push(Math.cos(a) * d, 0, Math.sin(a) * d, r() * 6.283)
    if (k < 0.55) { b.mat(M.PLASTIC, pick(r, [0xe2dfd4, 0xd8d0ba, 0xd8d8d8, 0xc4beb0, 0xb8453a, 0x4a7ca8, 0xc8b050])); const w = 0.06 + r() * 0.12; b.quad([-w, 0.03, w * 0.7], [w, 0.05 + r() * 0.08, w * 0.7], [w, 0.03, -w * 0.7], [-w, 0.05, -w * 0.7]) }
    else if (k < 0.8) { b.mat(M.PLASTIC, pick(r, [0x9ac8d8, 0x4a9a5a, 0xe0e8ea])); b.tube([-0.12, 0.05, 0], [0.12, 0.05, 0], 0.045, 5) }
    else { b.mat(M.WOOD, 0xb08a58); b.box(0, 0, 0, 0.3 + r() * 0.3, 0.05, 0.25 + r() * 0.2) } b.pop() }
}
/** A heap of rubbish bags, cartons and loose plastic. */
export function heap(b: B, v: number) {
  const r = rng(v * 13 + 5); b.mat(M.DIRT, 0x6a5c48); b.lathe(0, 0, 0, [[1.75, 0.02], [1.2, 0.22], [0.5, 0.42], [0.05, 0.48]], b.lod ? 8 : 14, false, true)
  for (let i = 0; i < (b.lod ? 9 : 17); i++) { const a = i * 2.4 + r(), d = 1.45 * Math.sqrt((i + 0.3) / 17), s = 0.27 + r() * 0.2; bag(b, Math.cos(a) * d, Math.max(0, 0.62 - d * 0.42), Math.sin(a) * d, s, pick(r, BAG)) }
  for (let i = 0; i < 3; i++) { const a = r() * 6.283; b.push(Math.cos(a) * 1.35, 0.05, Math.sin(a) * 1.35, r() * 3); b.mat(M.WOOD, 0xb58d58); b.box(0, 0, 0, 0.6, 0.4 + r() * 0.2, 0.45, 'fblrt'); b.pop() }
  if (v % 2) { b.mat(M.PLASTIC, 0xf4f4f0); b.box(0.5, 0.75, -0.2, 0.5, 0.3, 0.35, 'fblrt') } scraps(b, r, 34, 2.4)
}
/** Loose litter over a few metres of street. */
export function litter(b: B, v: number) { const r = rng(v * 29 + 3); scraps(b, r, 80, 2.6); for (let i = 0; i < 3; i++) { const a = r() * 6.283; bag(b, Math.cos(a) * 1.4, 0, Math.sin(a) * 1.4, 0.2 + r() * 0.1, pick(r, BAG)) } }

const blot = (b: B, r0: number, y: number, seed: number, squash = 0.75) => { const n = b.lod ? 12 : 26, k = b.vert(0, y, 0, 0, 1, 0, 0, 0); for (let i = 0; i <= n; i++) { const a = (i / n) * 6.283, d = r0 * (0.86 + 0.09 * Math.sin(a * 2 + seed) + 0.05 * Math.sin(a * 5 + seed * 2)); b.vert(Math.cos(a) * d, y, Math.sin(a) * d * squash, 0, 1, 0, Math.cos(a) * d, Math.sin(a) * d) } for (let i = 0; i < n; i++) b.tri(k, k + 2 + i, k + 1 + i) }
/** Broken asphalt: crumbled rim, dark hole, rainwater at the bottom. */
export function pothole(b: B, v: number) {
  const r = rng(v + 40); b.mat(M.DIRT, 0x8a8174); blot(b, 1.35, 0.02, v * 3 + 1); b.mat(M.DIRT, 0x37312a); blot(b, 1.02, 0.035, v * 3 + 2); b.mat(M.GLASS, 0x3f3a30, 20, 1, 60); blot(b, 0.62, 0.05, v * 3 + 5)
  for (let i = 0; i < (b.lod ? 5 : 14); i++) { const a = r() * 6.283, d = 1 + r() * 0.7; b.mat(M.STONE, 0x6f6c66); b.push(Math.cos(a) * d, 0, Math.sin(a) * d * 0.75, r() * 3); b.box(0, 0, 0, 0.1 + r() * 0.16, 0.07 + r() * 0.06, 0.1 + r() * 0.12, 'fblrt'); b.pop() }
}
/** Fresh asphalt over a mended hole. */
export function patch(b: B) { b.mat(M.ASPHALT, 0x4c4e52); b.floor(-1.5, -1.15, 1.5, 1.15, 0.03) }
/** Silt and rubbish dug up around a blocked gutter, in a black puddle. */
export function silt(b: B, v: number) {
  const r = rng(v * 17 + 9); b.mat(M.GLASS, 0x23261a, 12, 1, 70); blot(b, 2.3, 0.03, v + 3, 0.62); b.mat(M.DIRT, 0x4a4030); b.lathe(0, 0, 0, [[1.15, 0.02], [0.85, 0.3], [0.35, 0.52], [0.04, 0.56]], b.lod ? 8 : 14, false, true); b.lathe(1.1, 0, 0.35, [[0.6, 0.02], [0.35, 0.24], [0.04, 0.3]], 8, false, true); scraps(b, r, 22, 1.7); bag(b, -0.7, 0.1, 0.4, 0.24, pick(r, BAG))
}
/** Splinters of a broken window behind police tape. */
export function breakin(b: B, v: number) {
  const r = rng(v + 77); for (let i = 0; i < 26; i++) { b.mat(M.GLASS, 0x9ab8c0, 30, 1, 160); b.push((r() - 0.5) * 2.2, 0.03, (r() - 0.5) * 1.6, r() * 6); const w = 0.05 + r() * 0.12; b.quad([-w, 0, w], [w, 0.02, w * 0.4], [w * 0.6, 0.01, -w], [-w * 0.5, 0, -w * 0.8]); b.pop() }
  for (const [x, z] of [[-1.7, 1.2], [1.7, 1.2], [-1.7, -1.2], [1.7, -1.2]]) { b.mat(M.PAINT, 0xe8641a, 40, 20); b.lathe(x, 0, z, [[0.2, 0], [0.06, 0.95]], 8); b.mat(M.PAINT, 0xf4f4f0, 40, 20); b.lathe(x, 0.5, z, [[0.135, 0], [0.105, 0.2]], 8) }
  b.mat(M.PLASTIC, 0xf2cc18); for (const z of [-1.2, 1.2]) b.box(0, 0.8, z, 3.4, 0.11, 0.02, 'fb'); for (const x of [-1.7, 1.7]) b.box(x, 0.8, 0, 0.02, 0.11, 2.4, 'lr')
}
/** Traffic cone. */
export function cone(b: B) { b.mat(M.PLASTIC, 0x1b1b1c); b.box(0, 0, 0, 0.42, 0.05, 0.42, 'fblrt'); b.mat(M.PLASTIC, 0xf0581a); b.lathe(0, 0.05, 0, [[0.16, 0], [0.04, 0.68]], 10); b.mat(M.PLASTIC, 0xf6f6f2); b.lathe(0, 0.3, 0, [[0.118, 0], [0.09, 0.16]], 10) }
/** Bamboo broom, held in front of whoever sweeps. */
export function broom(b: B) { b.mat(M.WOOD, 0xb98d50); b.tube([0.12, 1.12, 0.34], [-0.04, 0.3, 0.86], 0.018, 5); b.mat(M.WOOD, 0x7a5a34); b.loft([[0.34, 0.05, 0.84], [0.16, 0.14, 0.93], [0.01, 0.22, 1.0]].map(([y, w, z]): V3[] => [[w, y, z - 0.05], [-w, y, z - 0.05], [-w, y, z + 0.05], [w, y, z + 0.05]])) }
export function shovel(b: B) { b.mat(M.WOOD, 0xa87c46); b.tube([0.14, 1.12, 0.32], [-0.02, 0.26, 0.86], 0.02, 5); b.mat(M.METAL, 0x6a7074); b.quad([-0.15, 0.03, 1.12], [0.12, 0.03, 1.12], [0.1, 0.3, 0.84], [-0.13, 0.3, 0.84]); b.quad([0.12, 0.03, 1.11], [-0.15, 0.03, 1.11], [-0.13, 0.3, 0.83], [0.1, 0.3, 0.83]) }
/** Two street bins that stay after a clean-up. */
export function bins(b: B) { [[-0.42, 0x2f8a4a], [0.42, 0xe8a020]].forEach(([x, c]) => { b.mat(M.PLASTIC, c, 60); b.lathe(x, 0.08, 0, [[0.27, 0], [0.33, 0.85]], 12); b.mat(M.PLASTIC, 0x2a2c2e, 60); b.lathe(x, 0.93, 0, [[0.36, 0], [0.34, 0.08], [0.05, 0.16]], 12, true) }) }
/** Diesel pump on a trailer with its hose laid along the street. */
export function mobilePump(b: B) {
  b.mat(M.PAINT, 0x1f5fb0, 70, 40); b.box(0, 0.6, 0, 1.4, 1.15, 2.3, 'fblrtd'); b.mat(M.METAL, 0x3a3f42); b.box(0, 0.42, 0.2, 1.1, 0.18, 3.2, 'fblrtd'); b.cyl(0.4, 1.75, -0.6, 0.07, 0.07, 0.6, 8); for (let i = 0; i < 5; i++) b.box(0.71, 0.8 + i * 0.16, 0, 0.02, 0.06, 1.6, 'r')
  b.mat(M.PLASTIC, 0x141516); for (const s of [-1, 1]) { b.push(s * 0.78, 0.36, -0.3, Math.PI / 2); b.tube([0, 0, -0.1], [0, 0, 0.1], 0.36, 12); b.pop() }
  b.mat(M.PLASTIC, 0x2f7fc8); const P: V3[] = [[0, 0.8, 1.2], [0.1, 0.3, 2], [0.5, 0.16, 3.4], [-0.1, 0.16, 5], [0.4, 0.16, 6.8], [0.3, 0.16, 8.2]]; for (let i = 0; i < P.length - 1; i++) b.tube(P[i], P[i + 1], 0.13, 8)
}
/** Canopy tent; v 0 is a clinic with a green cross, 1 a police post. */
export function tent(b: B, v: number) {
  b.mat(M.METAL, 0xc8cccc); for (const x of [-1.6, 1.6]) for (const z of [-1.3, 1.3]) b.cyl(x, 0, z, 0.045, 0.045, 2.3, 6)
  const c = v ? 0x3a4658 : 0xf4f6f4; b.mat(M.FABRIC, c); const T: V3 = [0, 3.25, 0], C: V3[] = [[-1.8, 2.3, 1.5], [1.8, 2.3, 1.5], [1.8, 2.3, -1.5], [-1.8, 2.3, -1.5]]; for (let i = 0; i < 4; i++) { const p = C[i], q = C[(i + 1) % 4]; b.quad(p, q, T, T); b.quad(q, p, T, T); b.quad([p[0], 2.02, p[2]], [q[0], 2.02, q[2]], q, p); b.quad([q[0], 2.02, q[2]], [p[0], 2.02, p[2]], p, q) }
  b.mat(M.WOOD, 0xe8e4d8); b.box(0.4, 0.72, 0.6, 1.8, 0.05, 0.6, 'fblrtd'); b.mat(M.METAL, 0x8a9094); for (const x of [-0.4, 1.2]) b.box(x, 0, 0.6, 0.05, 0.72, 0.5); b.mat(M.PLASTIC, v ? 0x2a5fa8 : 0xd8e8e4); for (const x of [-1.1, -0.5]) { b.box(x, 0.42, -0.6, 0.42, 0.05, 0.42, 'fblrtd'); b.box(x, 0.42, -0.8, 0.42, 0.5, 0.04) }
  if (v) { b.mat(M.LAMP, 0x3060ff, 220, 1); b.box(0, 3.2, 0, 0.3, 0.22, 0.3, 'fblrt') } else for (const s of [0, Math.PI]) { b.push(0, 2.16, 0, s); b.mat(M.PAINT, 0x1f9a58, 60, 20); b.box(0, -0.12, 1.52, 0.12, 0.26, 0.02, 'f'); b.box(0, -0.05, 1.525, 0.26, 0.12, 0.02, 'f'); b.pop() }
  b.mat(M.LAMP, 0xfff0cc, 160); b.box(0, 2.5, 0, 0.5, 0.06, 0.12, 'fblrd')
}
