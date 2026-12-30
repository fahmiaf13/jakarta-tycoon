import { M, SCALE } from '../textures'
import { TINT, type V3 } from './builder'
import type { B } from './kit'

/** Horizontal cross-section: height, half-width, half-depth, centre x, centre z. */
type Ring = [y: number, rx: number, rz: number, cx?: number, cz?: number]
/** Limb ids read by the walk cycle in the vertex shader. */
const LEG = [1, 2], ARM = [3, 4], SKIRT = 5
/** Per-person colour channels resolved in the fragment shader. */
const SKIN = 1, TROUSERS = 2, BATIK = 3, SCARF = 4

/** Smooth skin through a stack of rings. `sq` < 1 squares the section off; `mod` scales the radius per angle and height. */
function body(b: B, rings: Ring[], seg: number, sq = 1, mod?: (t: number, y: number) => number) {
  if (b.lod) seg = Math.max(5, Math.round(seg * 0.5))
  const R = [...rings].sort((p, q) => p[0] - q[0]), s = 1 / SCALE[b['L']], base = b.p.length / 3, p = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), sq)
  b.loft(R.map(([y, rx, rz, cx = 0, cz = 0]) => Array.from({ length: seg }, (_, k): V3 => { const t = (1 - k / seg) * 6.28318, g = mod ? mod(t, y) : 1; return [cx + p(Math.cos(t)) * rx * g, y, cz + p(Math.sin(t)) * rz * g] })))
  R.forEach(([y, rx, rz], i) => { for (let j = 0; j <= seg; j++) { const k = (base + i * (seg + 1) + j) * 2; b.u[k] = (j / seg) * (rx + rz) * 3.14 * s; b.u[k + 1] = y * s } })
}
const smooth = (a: number, c: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (c - a))); return t * t * (3 - 2 * t) }

const HEAD: Ring[] = [[1.497, 0.02, 0.022, 0, 0.05], [1.508, 0.036, 0.042, 0, 0.038], [1.53, 0.051, 0.064, 0, 0.022], [1.56, 0.062, 0.077, 0, 0.012], [1.595, 0.069, 0.085, 0, 0.006], [1.63, 0.073, 0.089, 0, 0.002], [1.665, 0.073, 0.09], [1.7, 0.066, 0.082, 0, -0.003], [1.725, 0.048, 0.06, 0, -0.005], [1.742, 0.02, 0.026, 0, -0.006]]
/** Head radii at any height, so hair and scarves can follow the skull. */
function skull(y: number): [number, number, number] {
  let i = 0; while (i < HEAD.length - 2 && HEAD[i + 1][0] < y) i++
  const a = HEAD[i], c = HEAD[i + 1], t = Math.max(0, Math.min(1, (y - a[0]) / (c[0] - a[0]))), f = (k: 1 | 2 | 4) => (a[k] ?? 0) + ((c[k] ?? 0) - (a[k] ?? 0)) * t
  return [f(1), f(2), f(4)]
}
function head(b: B) {
  b.mat(M.PLASTIC, 0x9a6b4c, 0, 0, SKIN); body(b, HEAD, 18); body(b, [[1.4, 0.056, 0.058, 0, -0.008], [1.46, 0.05, 0.053, 0, -0.004], [1.545, 0.048, 0.052, 0, 0]], 12)
  if (b.lod) return
  body(b, [[1.574, 0.012, 0.008, 0, 0.09], [1.581, 0.017, 0.016, 0, 0.093], [1.592, 0.013, 0.017, 0, 0.094], [1.612, 0.008, 0.012, 0, 0.091], [1.634, 0.006, 0.007, 0, 0.087]], 8)
  for (const q of [-1, 1]) {
    b.mat(M.PLASTIC, 0x90624a, 0, 0, SKIN); body(b, [[1.592, 0.004, 0.008, q * 0.071, 0.002], [1.604, 0.008, 0.014, q * 0.075, -0.002], [1.63, 0.009, 0.019, q * 0.079, -0.006], [1.648, 0.005, 0.012, q * 0.077, -0.006]], 7)
    b.mat(M.PLASTIC, 0xe6e0d6); b.sphere(q * 0.029, 1.623, 0.0765, 0.0115, 8, 0.56)
    b.mat(M.PLASTIC, 0x1a100a); b.sphere(q * 0.029, 1.623, 0.0822, 0.0078, 8, 0.8); b.box(q * 0.03, 1.642, 0.083, 0.034, 0.0065, 0.012, 'flrtd')
  }
  b.mat(M.PLASTIC, 0x7d4a3c, 0, 0, SKIN); body(b, [[1.5405, 0.01, 0.004, 0, 0.082], [1.545, 0.0185, 0.0055, 0, 0.0825], [1.5505, 0.0205, 0.0045, 0, 0.084], [1.555, 0.011, 0.004, 0, 0.0845]], 8)
}
/** Hair follows the skull; below the hairline it dips inside the head, which leaves a clean edge. */
function hair(b: B, col: number, front: number, side: number, back: number, puff = 1.09) {
  b.mat(M.PLASTIC, col); const R: Ring[] = []; for (let y = back - 0.02; y < 1.722; y += b.lod ? 0.045 : 0.017) { const [x, z, c] = skull(Math.max(1.56, y)); R.push([y, x * puff + 0.003, z * puff + 0.003, 0, c - 0.004]) } R.push([1.736, 0.047 * puff, 0.059 * puff, 0, -0.008], [1.75, 0.029 * puff, 0.037 * puff, 0, -0.008], [1.757, 0.005, 0.006, 0, -0.008])
  body(b, R, 20, 1, (t, y) => { const s = Math.sin(t), line = s > 0 ? side + (front - side) * Math.pow(s, 0.55) : side + (back - side) * -s; return 0.6 + 0.4 * smooth(line - 0.007, line + 0.004, y) })
}
function peci(b: B) { b.mat(M.FABRIC, 0x15161a); body(b, [[1.672, 0.081, 0.099], [1.69, 0.082, 0.1], [1.768, 0.073, 0.092], [1.776, 0.066, 0.084]], 18) }
function hijab(b: B) {
  b.mat(M.FABRIC, 0xe8dcd0, 0, 0, SCARF)
  body(b, [[1.22, 0.186, 0.142, 0, 0.012], [1.3, 0.196, 0.138, 0, 0.004], [1.37, 0.178, 0.122], [1.42, 0.135, 0.106, 0, 0.002], [1.46, 0.098, 0.094, 0, 0.008], [1.49, 0.081, 0.092, 0, 0.012], [1.503, 0.078, 0.092, 0, 0.012], [1.515, 0.077, 0.093, 0, 0.012], [1.527, 0.079, 0.095, 0, 0.01], [1.54, 0.08, 0.097, 0, 0.007], [1.575, 0.084, 0.101, 0, 0.002], [1.61, 0.087, 0.104, 0, -0.002], [1.645, 0.088, 0.106, 0, -0.005], [1.663, 0.087, 0.105, 0, -0.006], [1.68, 0.086, 0.104, 0, -0.007], [1.693, 0.082, 0.1, 0, -0.007], [1.71, 0.076, 0.092, 0, -0.008], [1.738, 0.055, 0.067, 0, -0.008], [1.757, 0.024, 0.03, 0, -0.008]], 40, 1, (t, y) => {
    const d = Math.hypot((t - 1.5708) / 1.0, (y - 1.6) / 0.088), face = 0.8 + 0.2 * smooth(0.84, 1.06, d)
    return face * (1 + 0.035 * Math.sin(t * 7 + y * 30) * smooth(1.5, 1.35, y))
  })
}

interface Look { top: number; flag?: number; sleeve: 'short' | 'long'; tuck?: boolean; legs: 'trousers' | 'skirt' | 'sarong'; leg: number; legFlag?: number; shoe: number; sole?: number; bare?: boolean; slim?: number }
function figure(b: B, o: Look) {
  const w = o.slim ?? 1, wrap = o.legs !== 'trousers', cloth = () => b.mat(M.FABRIC, o.top, 0, 0, o.flag ?? 0)
  for (const k of [0, 1]) {
    const q = k ? 1 : -1, x = q * 0.088, id = LEG[k], amp = wrap ? 72 : 100
    if (wrap) { b.mat(M.PLASTIC, 0x9a6b4c, id, amp, SKIN); body(b, [[0.06, 0.036, 0.042, x], [0.12, 0.034, 0.038, x, -0.004], [0.3, 0.05, 0.056, x, -0.012], [0.44, 0.048, 0.052, x], [0.56, 0.06, 0.064, x], [0.8, 0.075, 0.08, x]], 10) }
    else { b.mat(M.FABRIC, o.leg, id, amp, o.legFlag ?? TROUSERS); body(b, [[0.055, 0.058, 0.07, x, 0.008], [0.075, 0.06, 0.07, x, 0.004], [0.12, 0.055, 0.063, x, -0.002], [0.28, 0.06, 0.069, x, -0.01], [0.4, 0.06, 0.066, x, -0.003], [0.45, 0.062, 0.067, x, 0.004], [0.5, 0.065, 0.071, x, 0.006], [0.55, 0.069, 0.075, x, 0.004], [0.64, 0.077, 0.085, x], [0.78, 0.084, 0.095, x, -0.004], [0.9, 0.078, 0.088, x, -0.006]], 14) }
    b.mat(M.PLASTIC, o.sole ?? 0x1b1a19, id, amp); body(b, [[0, 0.043, 0.122, x, 0.05], [0.018, 0.046, 0.128, x, 0.05], [0.024, 0.045, 0.126, x, 0.05]], 14, 0.85)
    b.mat(M.PLASTIC, o.bare ? 0x9a6b4c : o.shoe, id, amp, o.bare ? SKIN : 0); body(b, [[0.022, 0.041, 0.12, x, 0.05], [0.045, 0.042, 0.115, x, 0.046], [0.062, 0.039, 0.085, x, 0.026], [0.082, 0.037, 0.055, x, 0], [0.11, 0.036, 0.045, x, -0.006]], 14)
    if (o.bare) { b.mat(M.PLASTIC, 0x3a2a1c, id, amp); body(b, [[0.03, 0.046, 0.026, x, 0.09], [0.06, 0.043, 0.02, x, 0.075], [0.066, 0.036, 0.012, x, 0.07]], 10) }
    // arms: sleeve, forearm, hand and thumb hang slightly away from the body
    const a = q * w, id2 = ARM[k], long = o.sleeve === 'long'
    cloth(); b.mat(M.FABRIC, o.top, id2, 0, o.flag ?? 0)
    body(b, [[1.402, 0.016, 0.022, a * 0.162], [1.39, 0.033, 0.04, a * 0.169], [1.36, 0.046, 0.053, a * 0.18], [1.3, 0.052, 0.059, a * 0.193], [1.22, 0.053, 0.059, a * 0.204], [1.17, 0.053, 0.058, a * 0.208], ...(long ? [[1.12, 0.047, 0.052, a * 0.213], [1.08, 0.046, 0.05, a * 0.216], [1.0, 0.044, 0.047, a * 0.221], [0.9, 0.037, 0.04, a * 0.226], [0.865, 0.036, 0.039, a * 0.228]] as Ring[] : [])], 12)
    b.mat(M.PLASTIC, 0x9a6b4c, id2, 0, SKIN)
    if (!long) body(b, [[1.23, 0.042, 0.045, a * 0.204], [1.14, 0.038, 0.041, a * 0.212], [1.1, 0.037, 0.04, a * 0.215], [1.04, 0.039, 0.042, a * 0.219], [0.94, 0.03, 0.034, a * 0.225], [0.86, 0.022, 0.028, a * 0.229]], 10)
    body(b, [[0.89, 0.022, 0.027, a * 0.228], [0.85, 0.021, 0.034, a * 0.229, 0.004], [0.81, 0.019, 0.041, a * 0.229, 0.007], [0.775, 0.017, 0.04, a * 0.228, 0.008], [0.73, 0.014, 0.034, a * 0.224, 0.01], [0.695, 0.011, 0.024, a * 0.219, 0.012], [0.68, 0.006, 0.012, a * 0.217, 0.013]], 10)
    if (!b.lod) body(b, [[0.845, 0.01, 0.012, a * 0.225, 0.036], [0.81, 0.011, 0.012, a * 0.222, 0.05], [0.775, 0.009, 0.01, a * 0.218, 0.056], [0.762, 0.004, 0.005, a * 0.217, 0.056]], 7)
  }
  // hips, then the garment over them
  if (o.legs === 'trousers') { b.mat(M.FABRIC, o.leg, 0, 0, o.legFlag ?? TROUSERS); body(b, [[0.77, 0.07, 0.06], [0.82, 0.135 * w, 0.1], [0.88, 0.158 * w, 0.112], [0.96, 0.15 * w, 0.107], [1.02, 0.144 * w, 0.102]], 18) }
  else { b.mat(M.FABRIC, o.leg, SKIRT, 0, o.legFlag ?? 0); const h = o.legs === 'sarong' ? 0.14 : 0.1; body(b, [[h, 0.182, 0.172], [h + 0.02, 0.182, 0.172], [0.3, 0.172, 0.158], [0.5, 0.166, 0.146], [0.7, 0.163, 0.13], [0.84, 0.166 * w, 0.122], [0.94, 0.152 * w, 0.11], [1.03, 0.142 * w, 0.102]], 26, 1, (t, y) => 1 + 0.05 * Math.sin(t * 9 + 0.6) * smooth(0.9, 0.25, y)) }
  if (o.tuck) { b.mat(M.PLASTIC, 0x17120e); body(b, [[0.985, 0.152 * w, 0.109], [1.02, 0.151 * w, 0.108]], 18); b.mat(M.METAL, 0xc8b98a); b.box(0, 0.987, 0.108, 0.04, 0.032, 0.012, 'flrtd') }
  cloth(); body(b, [...(o.tuck ? [[1.012, 0.147 * w, 0.105], [1.05, 0.157 * w, 0.114]] : [[0.815, 0.173 * w, 0.128], [0.83, 0.174 * w, 0.128], [0.92, 0.166 * w, 0.122], [1.04, 0.156 * w, 0.114]]) as Ring[], [1.14, 0.16 * w, 0.115, 0, 0.002], [1.24, 0.172 * w, 0.12, 0, 0.004], [1.32, 0.176 * w, 0.115, 0, 0.001], [1.37, 0.175 * w, 0.102, 0, -0.005], [1.4, 0.156 * w, 0.088, 0, -0.008], [1.425, 0.113, 0.076, 0, -0.009], [1.445, 0.078, 0.067, 0, -0.008], [1.458, 0.062, 0.061, 0, -0.006]], 22, 0.9)
}
/** Collar and button placket for shirts. */
function collar(b: B, col: number, flag = 0) {
  if (b.lod) return; b.mat(M.FABRIC, col, 0, 0, flag); body(b, [[1.435, 0.073, 0.07, 0, -0.004], [1.45, 0.07, 0.072, 0, -0.002], [1.485, 0.058, 0.062, 0, -0.008], [1.49, 0.055, 0.058, 0, -0.008]], 16)
  b.mat(M.PLASTIC, 0xf2efe6); for (let i = 0; i < 5; i++) b.sphere(0, 1.36 - i * 0.075, 0.101 + Math.min(i, 2) * 0.009, 0.0065, 6)
}
function strap(b: B, x0: number, x1: number, col: number) { b.mat(M.FABRIC, col); for (const z of [1, -1]) { const p: V3[] = [[x0, 1.425, z * 0.06], [x0 * 0.7 + x1 * 0.3, 1.3, z * 0.132], [x0 * 0.35 + x1 * 0.65, 1.12, z * 0.13], [x1, 0.96, z * 0.09]]; for (let i = 0; i < 3; i++) b.tube(p[i], p[i + 1], 0.013, 5) } }

function helmet(b: B, col: number) { b.mat(M.PLASTIC, col); body(b, [[1.668, 0.098, 0.12, 0, 0.004], [1.682, 0.094, 0.115, 0, 0.002], [1.73, 0.086, 0.104], [1.775, 0.056, 0.068], [1.79, 0.012, 0.014]], 18) }
function cap(b: B, col: number) { b.mat(M.FABRIC, col); body(b, [[1.668, 0.082, 0.1], [1.7, 0.084, 0.102], [1.74, 0.07, 0.086], [1.765, 0.03, 0.038]], 16); b.box(0, 1.67, 0.13, 0.13, 0.012, 0.09, 'fblrtd') }
/** Reflective bands round the chest. */
function bands(b: B, w: number) { b.mat(M.FABRIC, 0xe6ecd0); for (const y of [1.08, 1.24]) body(b, [[y, 0.18 * w, 0.128, 0, 0.004], [y + 0.04, 0.181 * w, 0.128, 0, 0.004]], 22, 0.9) }
/** City workers who come when a report is answered: sweeper, road worker, officer, medic. */
export const CREW: ((b: B) => void)[] = [
  (b) => { figure(b, { top: 0xf0641a, sleeve: 'long', legs: 'trousers', leg: 0xe85c16, legFlag: 0, shoe: 0x1c1d1e, slim: 1.02 }); head(b); hair(b, 0x15100d, 1.69, 1.632, 1.555); bands(b, 1.02); cap(b, 0xf0641a) },
  (b) => { figure(b, { top: 0xd8dc2a, sleeve: 'long', legs: 'trousers', leg: 0x2b3f63, legFlag: 0, shoe: 0x5a4026, slim: 1.05 }); head(b); hair(b, 0x15100d, 1.69, 1.632, 1.555); bands(b, 1.05); helmet(b, 0xf2f2ec) },
  (b) => { figure(b, { top: 0x8c7a5a, sleeve: 'short', tuck: true, legs: 'trousers', leg: 0x4a3a28, legFlag: 0, shoe: 0x121212, slim: 1.05 }); head(b); hair(b, 0x15100d, 1.69, 1.632, 1.555); cap(b, 0x3a2f22) },
  (b) => { figure(b, { top: 0xf4f6f6, sleeve: 'long', legs: 'trousers', leg: 0x2f7f78, legFlag: 0, shoe: 0xe8e8e4, slim: 0.96 }); head(b); hijab(b) },
]

/** Pedestrian types; per-person skin, trousers, shirt and scarf colours come from instance data. */
export const PEOPLE: ((b: B) => void)[] = [
  // t-shirt and jeans
  (b) => { figure(b, { top: 0xffffff | TINT, sleeve: 'short', legs: 'trousers', leg: 0xffffff, shoe: 0xd8d6d0, sole: 0xf0eee8 }); head(b); hair(b, 0x15100d, 1.69, 1.632, 1.555) },
  // hijab, tunic and long skirt
  (b) => { figure(b, { top: 0xffffff | TINT, sleeve: 'long', legs: 'skirt', leg: 0x6a5f6c, shoe: 0x3a2a26, slim: 0.92 }); head(b); hijab(b); b.mat(M.PLASTIC, 0x6b3f28, 0); b.box(0.235, 0.86, -0.02, 0.07, 0.2, 0.25, 'fblrtd'); strap(b, -0.08, 0.2, 0x5a3422) },
  // SD pupil in the red and white uniform (scaled down per instance)
  (b) => { figure(b, { top: 0xf6f6f2, sleeve: 'short', tuck: true, legs: 'trousers', leg: 0x9a1f22, legFlag: 0, shoe: 0x17171a, sole: 0xe8e8e4, slim: 0.95 }); head(b); hair(b, 0x15100d, 1.685, 1.63, 1.56); collar(b, 0xf6f6f2); b.mat(M.FABRIC, 0xa81e22); body(b, [[1.2, 0.012, 0.008, 0, 0.125], [1.24, 0.026, 0.009, 0, 0.126], [1.4, 0.014, 0.009, 0, 0.1], [1.43, 0.018, 0.012, 0, 0.076]], 6); b.mat(M.FABRIC, 0x2a4f9a); body(b, [[1.0, 0.12, 0.05, 0, -0.18], [1.03, 0.14, 0.075, 0, -0.185], [1.22, 0.14, 0.08, 0, -0.185], [1.36, 0.12, 0.06, 0, -0.17], [1.4, 0.08, 0.03, 0, -0.15]], 14, 0.7); for (const q of [-1, 1]) for (const [p, c] of [[[q * 0.1, 1.41, -0.08], [q * 0.105, 1.42, 0.03]], [[q * 0.105, 1.42, 0.03], [q * 0.115, 1.28, 0.112]], [[q * 0.115, 1.28, 0.112], [q * 0.135, 1.08, 0.06]]] as [V3, V3][]) b.tube(p, c, 0.017, 5) },
  // office worker with a laptop bag
  (b) => { figure(b, { top: 0xffffff | TINT, sleeve: 'long', tuck: true, legs: 'trousers', leg: 0x2a2d33, legFlag: 0, shoe: 0x1a1310 }); head(b); hair(b, 0x120e0c, 1.695, 1.64, 1.57, 1.07); collar(b, 0xffffff | TINT); b.mat(M.FABRIC, 0x23211f); b.box(-0.24, 0.78, -0.02, 0.09, 0.28, 0.36, 'fblrtd'); strap(b, 0.09, -0.21, 0x23211f) },
  // blouse, jeans, long hair and a tote
  (b) => { figure(b, { top: 0xffffff | TINT, sleeve: 'short', legs: 'trousers', leg: 0xffffff, shoe: 0xc8b49c, slim: 0.88 }); head(b); hair(b, 0x1c120d, 1.7, 1.6, 1.53, 1.12); b.mat(M.PLASTIC, 0x1c120d); body(b, [[1.26, 0.05, 0.016, 0, -0.118], [1.32, 0.078, 0.026, 0, -0.108], [1.42, 0.086, 0.036, 0, -0.085], [1.52, 0.082, 0.05, 0, -0.05], [1.6, 0.078, 0.06, 0, -0.036]], 14); b.mat(M.FABRIC, 0xd9cba8); body(b, [[0.72, 0.03, 0.14, 0.25], [0.74, 0.045, 0.15, 0.25], [0.98, 0.04, 0.16, 0.25], [1.0, 0.03, 0.155, 0.25]], 12, 0.6); b.tube([0.25, 1, 0.09], [0.17, 1.42, 0.02], 0.009, 5); b.tube([0.25, 1, -0.09], [0.17, 1.42, -0.02], 0.009, 5) },
  // batik shirt and peci
  (b) => { figure(b, { top: 0xffffff | TINT, flag: BATIK, sleeve: 'long', legs: 'trousers', leg: 0x22242a, legFlag: 0, shoe: 0x17110d, slim: 1.05 }); head(b); hair(b, 0x1b1714, 1.69, 1.63, 1.56, 1.05); peci(b); collar(b, 0xffffff | TINT, BATIK) },
  // ojek rider between orders
  (b) => { figure(b, { top: 0x178a45, sleeve: 'long', legs: 'trousers', leg: 0xffffff, shoe: 0x2a2a2c, sole: 0xc8c6c0, slim: 1.04 }); head(b); hair(b, 0x15100d, 1.69, 1.632, 1.555); b.mat(M.FABRIC, 0x15181a); body(b, [[1.255, 0.181, 0.125, 0, 0.004], [1.29, 0.182, 0.123, 0, 0.003]], 22, 0.9); b.mat(M.PLASTIC, 0x178a45); body(b, [[1.655, 0.09, 0.108, 0, -0.004], [1.69, 0.092, 0.11, 0, -0.005], [1.74, 0.077, 0.092, 0, -0.006], [1.772, 0.045, 0.054, 0, -0.007], [1.782, 0.012, 0.014, 0, -0.007]], 18); b.mat(M.PLASTIC, 0x141618); b.box(0, 1.662, 0.115, 0.13, 0.012, 0.07, 'fblrtd') },
  // baju koko and sarong
  (b) => { figure(b, { top: 0xf0ede2, sleeve: 'long', legs: 'sarong', leg: 0xffffff | TINT, legFlag: BATIK, shoe: 0, bare: true, slim: 1.02 }); head(b); hair(b, 0x6a655e, 1.69, 1.63, 1.56, 1.05); peci(b); collar(b, 0xf0ede2) },
]
