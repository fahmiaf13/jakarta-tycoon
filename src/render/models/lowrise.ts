import { parked } from './vehicles'
import { TINT } from './builder'
import { M, N_SHOPS, SIGN, boardUV } from '../textures'
import { rng, pick, type Rng } from '../../core/rng'
import { B, PAL, ac, antenna, awning, billboard, dish, door, fence, gable, hip, laundry, lot, parkedMoto, pot, punched, rail, roofKit, shopSign, sides, toren, wall, win, type Open } from './kit'

type RoofKind = 'gable' | 'hip' | 'seng' | 'dak'
interface House { w: number; d: number; fl: number; col: number; roof: RoofKind; warung?: boolean; grille?: boolean }

export function house(b: B, r: Rng, o: House) {
  const { w, d, fl, col } = o, fh = 3.05, H = fl * fh
  const set = () => b.mat(M.PLASTER, col), trim = pick(r, [0xf2efe6, 0xffffff, 0xd8c8a8, 0x7a4d33])
  const dc = pick(r, [0x6b452b, 0x4d6b57, 0x3d5870, 0x7a3b2a])
  b.mat(M.CERAMIC, pick(r, [0x9c5a48, 0x6e7b72, 0xb9ab93])); b.box(0, 0, 0, w + 0.05, 0.4, d + 0.05, 'fblr')
  sides(b, w, d, (sw, s) => {
    for (let f = 0; f < fl; f++) {
      const y = f * fh, op: Open[] = [], g = o.grille !== false && f === 0
      if (s === 0 && f === 0) {
        if (o.warung) op.push({ x0: -sw / 2 + 0.5, x1: sw / 2 - 1.7, y0: 0.95, y1: 2.35, fill: (q, x0, y0, x1, y1) => { q.mat(M.GLASS, 0x99a0a0, 7, 2, 8); q.rect(x0, y0, x1, y1, q.lod ? 0.03 : -0.14, [2, 0.02, 2.99, 0.98]) } })
        else op.push({ x0: -sw / 2 + 0.6, x1: -sw / 2 + 0.6 + Math.min(2.2, sw * 0.36), y0: 0.9, y1: 2.25, fill: (q, ...a) => win(q, ...a, { frame: trim, grille: g }) })
        const dx = sw / 2 - 1.05; op.push({ x0: dx - 0.45, x1: dx + 0.45, y0: 0.12, y1: 2.25, fill: (q, ...a) => door(q, ...a, dc) })
        if (sw > 6.4 && !o.warung) op.push({ x0: dx - 2.1, x1: dx - 0.75, y0: 0.9, y1: 2.25, fill: (q, ...a) => win(q, ...a, { frame: trim, grille: g }) })
      } else {
        const n = s === 0 ? Math.max(1, Math.floor(sw / 3)) : s === 2 ? 1 : Math.max(1, Math.floor(sw / 4.2))
        for (let i = 0; i < n; i++) { const c = -sw / 2 + (sw * (i + 0.5)) / n; op.push({ x0: c - 0.65, x1: c + 0.65, y0: y + 0.95, y1: y + 2.25, fill: (q, ...a) => win(q, ...a, { frame: trim, grille: g }) }) }
      }
      wall(b, -sw / 2, sw / 2, y, y + fh, set, op)
      if (s === 0 && f > 0 && b.lod < 2) { b.mat(M.CONCRETE, 0xcfc9ba); b.box(0, y - 0.14, 0.55, sw, 0.16, 1.1, 'flrtd'); rail(b, -sw / 2, sw / 2, y, 1.05, 0.9, pick(r, [0x2f3335, 0x8a8d8d, 0x5f7f6c])) }
      if (s % 2 && r() < 0.6) ac(b, r() * sw * 0.4 - sw * 0.2 + 1, y + 0.3)
      if (s === 0 && r() < 0.5) ac(b, 0.3, y + 2.35)
    }
  })
  const rc = pick(r, PAL.roof), sc = pick(r, PAL.seng)
  if (o.roof === 'gable') gable(b, w, d, H, d * 0.27, 0.6, () => b.mat(M.ROOFTILE, rc), set)
  else if (o.roof === 'hip') hip(b, w, d, H, Math.min(w, d) * 0.3, 0.6, () => b.mat(M.ROOFTILE, rc))
  else if (o.roof === 'seng') {
    const y1 = H + d * 0.13, y0 = H + 0.05; b.mat(M.SENG, sc); b.quad([-w / 2 - 0.4, y0, d / 2 + 0.7], [w / 2 + 0.4, y0, d / 2 + 0.7], [w / 2 + 0.4, y1, -d / 2 - 0.3], [-w / 2 - 0.4, y1, -d / 2 - 0.3])
    b.mat(M.SENG, 0x6f6a62); b.quad([w / 2 + 0.4, y0 - 0.03, d / 2 + 0.7], [-w / 2 - 0.4, y0 - 0.03, d / 2 + 0.7], [-w / 2 - 0.4, y1 - 0.03, -d / 2 - 0.3], [w / 2 + 0.4, y1 - 0.03, -d / 2 - 0.3])
    set(); b.box(0, H, -d / 2 + 0.1, w, d * 0.12, 0.2, 'fblr')
    if (b.lod === 0) { for (let i = 0; i < 4; i++) { b.mat(M.PLASTIC, 0x2a2a2a); const x = (r() - 0.5) * w * 0.8, z = (r() - 0.5) * d * 0.7, y = y0 + (y1 - y0) * (0.5 - z / (d + 1)) + 0.02; b.at(x, y, z, r() * 3, () => b.lathe(0, 0, 0, [[0.18, 0.02], [0.3, 0.02], [0.3, 0.14], [0.18, 0.14]], 9, false)) } }
  } else {
    b.mat(M.MEMBRANE, 0xf0ece2); b.floor(-w / 2, -d / 2, w / 2, d / 2, H + 0.02); set(); for (const [x, z, bw, bd] of [[0, d / 2 - 0.08, w, 0.16], [0, -d / 2 + 0.08, w, 0.16], [w / 2 - 0.08, 0, 0.16, d], [-w / 2 + 0.08, 0, 0.16, d]]) b.box(x, H, z, bw, 0.7, bd)
    toren(b, w / 2 - 1.1, H, -d / 2 + 1.1, r); laundry(b, -w / 2 + 0.4, w / 2 - 2, H + 1.75, d * 0.05, r); laundry(b, -w / 2 + 0.4, w / 2 - 2.4, H + 1.75, -d * 0.2, r); if (r() < 0.5) dish(b, -w / 2 + 1, H, -d / 2 + 1, r() * 6)
  }
  if (o.roof !== 'dak' && b.lod === 0) { b.mat(M.METAL, 0xa5a8a8); const x = w * 0.3; b.tube([x, H, 0], [x, H + d * 0.27 + 2.2, 0], 0.03, 4); for (let i = 0; i < 5; i++) b.tube([x - 0.5 + i * 0.03, H + d * 0.27 + 2.1, -0.4 + i * 0.2], [x + 0.5 - i * 0.03, H + d * 0.27 + 2.1, -0.4 + i * 0.2], 0.012, 3) }
  if (o.warung) { awning(b, -0.3, 2.7, w * 0.9, 1.5, pick(r, [0xc23b2e, 0x2f6fb0, 0x2f8a55, 0xe0a030]), d / 2); shopSign(b, -0.3, 2.62, w * 0.55, 0.85, pick(r, [0, 19, 17, 20, 31, 32]), 0.14 + d / 2, 120)
    if (b.lod === 0) { b.mat(M.WOOD, 0x8a6240); b.box(-0.6, 0.72, d / 2 + 0.95, w * 0.55, 0.07, 0.55); for (const x of [-1, 1]) b.box(-0.6 + x * w * 0.24, 0, d / 2 + 0.95, 0.08, 0.72, 0.4); b.box(-0.6, 0.4, d / 2 + 1.55, w * 0.5, 0.06, 0.28); for (const x of [-1, 1]) b.box(-0.6 + x * w * 0.2, 0, d / 2 + 1.55, 0.06, 0.4, 0.2)
      for (let i = 0; i < 7; i++) { b.mat(M.PLASTIC, pick(r, [0xe8c33a, 0xd23c2e, 0x3f9f5a, 0xf0f0f0])); b.cyl(-0.6 - w * 0.22 + i * w * 0.07, 0.79, d / 2 + 0.95, 0.07, 0.07, 0.26, 7) } b.mat(M.PLASTIC, 0x4a9ed0); b.cyl(w * 0.32, 0, d / 2 + 0.5, 0.17, 0.17, 0.5, 9); b.cyl(w * 0.32 + 0.4, 0, d / 2 + 0.5, 0.17, 0.17, 0.5, 9) } }
}
const roofFor = (r: Rng): RoofKind => { const q = r(); return q < 0.42 ? 'gable' : q < 0.58 ? 'hip' : q < 0.8 ? 'seng' : 'dak' }

/** Dense kampung block: several self-built houses on a shared lot threaded by a gang. */
export function kampung(b: B, v: number) {
  const r = rng(v * 7919 + 11)
  lot(b, 20, 20, M.PAVING, 0xd8d2c6, 0.06)
  const gx = (r() - 0.5) * 3, gw = 1.5, rows = v % 3 === 0 ? 3 : 2
  let first = true
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -9.8 : gx + gw / 2, x1 = s < 0 ? gx - gw / 2 : 9.8; let z = -9.8; const cuts: number[] = []; for (let i = 0; i < rows; i++) cuts.push(0.8 + r() * 0.4); const T = cuts.reduce((a, c) => a + c, 0)
    for (let i = 0; i < rows; i++) {
      const dz = (19.6 * cuts[i]) / T, w = x1 - x0 - 0.3 - r() * 0.5, d = dz - 0.5 - r() * 0.9, front = i === rows - 1, fl = r() < 0.42 ? 2 : r() < 0.1 ? 3 : 1
      const ry = front ? 0 : s < 0 ? Math.PI / 2 : -Math.PI / 2, col = first ? 0xffffff | TINT : pick(r, PAL.kampung); first = false
      b.at((x0 + x1) / 2, 0.06, z + dz / 2, ry, () => house(b, r, { w: (ry ? d : w) - 0.2, d: (ry ? w : d) - (front ? 1.2 : 0.1), fl, col, roof: roofFor(r), warung: front && r() < 0.55 })); z += dz
    }
  }
  for (let i = 0; i < 4; i++) { b.at(gx + (r() - 0.5) * 0.5, 0.06, -7 + i * 4.4, 0, () => pot(b, (i % 2 ? 0.55 : -0.55), 0, 0.8 + r() * 0.5)) }
  parkedMoto(b, gx - 2.4, 9.2, 0.4, pick(r, [0xb02222, 0x1f4d9a, 0x222222])); parkedMoto(b, gx + 2.2, 9.1, -0.3, pick(r, [0x1c1c1c, 0xd0d0d0, 0x20603a]))
  if (r() < 0.6) b.prop(pick(r, ['banana', 'mango']), gx + 0.4, -9, 0.8)
  if (b.lod === 0) { b.mat(M.FABRIC, 0xffffff); for (let i = 0; i < 9; i++) { b.mat(M.FABRIC, i % 2 ? 0xffffff : 0xd01f26); const x = gx - 3 + i * 0.7, y = 4.6 - Math.sin((i / 8) * 3.14) * 0.5; const k = b.vert(x, y, 9.6, 0, 0, 1, 0, 0); b.vert(x + 0.25, y - 0.5, 9.6, 0, 0, 1, 0, 0); b.vert(x + 0.5, y, 9.6, 0, 0, 1, 0, 0); b.tri(k, k + 1, k + 2); b.tri(k, k + 2, k + 1) } }
}
/** Perumahan: two detached houses with carports, gardens and gates. */
export function perumahan(b: B, v: number) {
  const r = rng(v * 104729 + 5); lot(b, 20, 20, M.GRASS, 0xffffff, 0.08)
  const twin = v % 2 === 0, xs = twin ? [-5, 5] : [0], W = twin ? 9.6 : 19.4, col = pick(r, PAL.ruko)
  xs.forEach((x, k) => b.at(x, 0.08, 0, 0, () => {
    const hw = twin ? 5.7 : 11.5, hd = twin ? 9.5 : 10.5, c = k === 0 ? 0xffffff | TINT : col, two = r() < 0.6 || !twin
    b.mat(M.PAVING, 0xe8e2d6); b.floor(-W / 2 + 0.3, 3, W / 2 - 0.3, 9.6, 0.03)
    b.at(-W / 2 + hw / 2 + 0.3, 0, -2.4, 0, () => { house(b, r, { w: hw, d: hd, fl: two ? 2 : 1, col: c, roof: v % 3 === 2 ? 'dak' : r() < 0.5 ? 'hip' : 'gable', grille: true })
      if (b.lod < 2) { b.mat(M.PLASTER, 0xf1ede4); for (const q of [-1, 1]) b.box(q * (hw / 2 - 0.4), 0, hd / 2 + 1.7, 0.3, 2.8, 0.3); b.mat(M.CONCRETE, 0xe4dfd2); b.box(0, 2.8, hd / 2 + 1, hw, 0.22, 2.1, 'fblrtd') } })
    const cx = W / 2 - (W - hw - 0.4) / 2 - 0.1, cwid = W - hw - 0.6 // carport
    b.mat(M.SENG, 0x8fa0a8); b.quad([cx - cwid / 2, 2.5, 5.5], [cx + cwid / 2, 2.5, 5.5], [cx + cwid / 2, 2.9, -1], [cx - cwid / 2, 2.9, -1]); if (b.lod < 2) { b.quad([cx + cwid / 2, 2.47, 5.5], [cx - cwid / 2, 2.47, 5.5], [cx - cwid / 2, 2.87, -1], [cx + cwid / 2, 2.87, -1]); b.mat(M.METAL, 0x4a4e50); for (const q of [-1, 1]) b.box(cx + q * (cwid / 2 - 0.1), 0, 5.2, 0.1, 2.5, 0.1); parkedCar(b, cx, 2, r) }
    fence(b, -W / 2 + 0.15, W / 2 - 0.15, 9.6, 1.35, 0xe6e0d2)
    b.mat(M.PLASTER, 0xd8d2c4); b.box(W / 2 - 0.08, 0, 0, 0.16, 1.9, 19); if (k === 0) b.box(-W / 2 + 0.08, 0, 0, 0.16, 1.9, 19); b.box(0, 0, -9.7, W, 2, 0.16)
    for (let i = 0; i < 3; i++) pot(b, -W / 2 + 1 + i * 0.9, 8.6, 1); b.prop(pick(r, ['mango', 'palmS', 'flamboyant', 'bougain']), -W / 2 + 1.8, 7.2, 0.6 + r() * 0.25)
  }))
}
/** Static parked car body used in carports and lots (same silhouette family as traffic). */
export function parkedCar(b: B, x: number, z: number, r: Rng, ry = 0) {
  if (b.lod > 0) return
  const c = pick(r, [0xe8e8e6, 0x2a2c30, 0x9aa0a6, 0x7a1d1d, 0x1f3658, 0xc9c4b8])
  const kind = Math.floor(r() * 3); b.at(x, 0.1, z, ry, () => parked(b, kind, c))
}

/** Exposed end wall of a terrace: concrete frame, rainwater pipe and vent blocks, as built rather than blank. */
function partyWall(b: B, D: number, H: number, fh: number, fl: number, r: () => number) {
  b.mat(M.CONCRETE, 0xd6d1c5); for (let f = 1; f <= fl; f++) b.box(0, f * fh - 0.32, 0.025, D, 0.32, 0.05, 'ftd'); for (const x of [-D / 2 + 0.16, 0, D / 2 - 0.16]) b.box(x, 0, 0.02, 0.32, H, 0.04, 'flr')
  b.mat(M.CONCRETE, 0xa9a498); b.box(0, 0, 0.035, D, 0.45, 0.07, 'ft')
  if (b.lod) return
  const x = -D * 0.28; b.mat(M.PLASTIC, 0xb9b8b0); b.tube([x, 0.1, 0.12], [x, H, 0.12], 0.055, 8); b.mat(M.METAL, 0x5a5d5e); for (let y = 0.8; y < H; y += 1.75) b.box(x, y, 0.09, 0.16, 0.04, 0.18, 'flrtd')
  for (let f = 0; f < fl; f++) if (r() < 0.7) { const c = D * 0.24, y = f * fh + 2.2; b.mat(M.PLASTIC, 0x1b1c1c); b.rect(c - 0.5, y, c + 0.5, y + 0.5, 0.012); b.mat(M.CONCRETE, 0xe0dbd0); for (let i = 0; i <= 5; i++) b.box(c - 0.5 + i * 0.2, y, 0.03, 0.035, 0.5, 0.06, 'flr'); for (let i = 0; i <= 2; i++) b.box(c, y + i * 0.25 - 0.02, 0.03, 1.04, 0.035, 0.06, 'ftd') }
}
/** Ruko: a row of narrow shophouses, each with its own signage, colour and history. */
export function ruko(b: B, v: number) {
  const r = rng(v * 6151 + 3); lot(b, 20, 20, M.PAVING, 0xcfcac0)
  const units = 4, uw = 20 / units, fl0 = 2 + (v % 3), D = 13, z0 = -3.2
  b.mat(M.CONCRETE, 0xffffff); b.floor(-10, 3.3, 10, 10, 0.13)
  for (let k = 0; k < units; k++) {
    const x = -10 + uw * (k + 0.5), fl = Math.max(2, fl0 + (r() < 0.3 ? 1 : 0)), fh = 3.5, H = fl * fh, c = k === 1 ? 0xffffff | TINT : pick(r, PAL.ruko), s0 = Math.floor(r() * 36), set = () => b.mat(v % 4 === 3 ? M.CERAMIC : M.PLASTER, c)
    b.at(x, 0.12, z0, 0, () => {
      set(); b.box(0, 0, 0, uw, H, D, 'lr')
      if (b.lod < 2) for (const q of k === 0 ? [-1] : k === units - 1 ? [1] : []) b.at((q * uw) / 2, 0, 0, (q * Math.PI) / 2, () => partyWall(b, D, H, fh, fl, r))
      b.at(0, 0, D / 2, 0, () => {
        const shut = r() < 0.22
        wall(b, -uw / 2, uw / 2, 0, fh, set, [{ x0: -uw / 2 + 0.35, x1: uw / 2 - 0.35, y0: 0.05, y1: 2.75, fill: (q, x0, y0, x1, y1) => {
          const z = q.lod ? 0.02 : -0.15
          if (shut) { q.mat(M.SENG, 0xa9b0b4); q.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [0, 0, 1.1, 0.01]) } else { q.mat(M.GLASS, 0x707a7c, (k * 53 + v) % 250, 2, 14); q.rect(x0, y0, x1, y1, z, [k, 0.01, k + 0.99, 0.99]); if (!q.lod) { q.mat(M.METAL, 0x9da1a3); for (const t of [0, 0.5, 1]) q.box(x0 + (x1 - x0) * t, y0, -0.1, 0.07, y1 - y0, 0.08, 'flr'); q.box((x0 + x1) / 2, y0 + 2.1, -0.1, x1 - x0, 0.07, 0.08, 'ftd') } }
          if (!q.lod) { q.mat(M.SENG, 0x7e8588); q.box((x0 + x1) / 2, y1 - 0.02, 0.12, x1 - x0, 0.32, 0.3, 'flrd') }
        } }])
        const style = Math.floor(r() * 4)
        for (let f = 1; f < fl; f++) {
          const y = f * fh; if (b.lod > 1) { set(); b.rect(-uw / 2, y, uw / 2, y + fh); win(b, -uw / 2 + 0.6, y + 0.9, uw / 2 - 0.6, y + 2.5); continue }
          const op: Open[] = style === 0 ? [{ x0: -uw / 2 + 0.5, x1: uw / 2 - 0.5, y0: y + 0.9, y1: y + 2.6, fill: (q, ...a) => win(q, ...a, { frame: 0x3a3d40, split: 4 }) }] : [-1, 1].map((q) => ({ x0: q * 1.15 - 0.75, x1: q * 1.15 + 0.75, y0: y + 0.95, y1: y + 2.5, fill: (h: B, ...a: [number, number, number, number]) => win(h, ...a, { frame: style === 1 ? 0xf0eee6 : 0x54402e, grille: style === 2 }) }))
          wall(b, -uw / 2, uw / 2, y, y + fh, set, op)
          if (style === 3) { b.mat(M.CONCRETE, 0xd9d4c8); b.box(0, y - 0.1, 0.5, uw - 0.2, 0.15, 1, 'flrtd'); rail(b, -uw / 2 + 0.15, uw / 2 - 0.15, y + 0.05, 0.95) } else { b.mat(M.CONCRETE, 0xe2ddd0); b.box(0, y - 0.12, 0.1, uw, 0.2, 0.2, 'ftd') }
          if (r() < 0.75) ac(b, (r() - 0.5) * 2, y + 0.12); if (r() < 0.4) ac(b, 1.4, y + 2.7)
        }
        shopSign(b, 0, 2.9, uw - 0.3, 1.05, s0, 0.25)
        if (r() < 0.55) awning(b, 0, 2.85, uw - 0.4, 1.7, pick(r, [0x2e7d4f, 0xb33225, 0x25508c, 0xd6992c, 0x5a5f63])); if (r() < 0.5) b.at(uw / 2 - 0.25, fh + 0.7, 0, Math.PI / 2, () => { shopSign(b, -0.75, 0, 1.1, 0.7, s0 + 9, 0.06); b.push(-0.75, 0, 0, Math.PI); shopSign(b, 0, 0, 1.1, 0.7, s0 + 9, 0.06); b.pop() })
        if (r() < 0.3) { b.mat(M.SIGN, 0xffffff, 190); const by = fh * (fl - 1) + 0.2; b.rect(-uw / 2 + 0.35, by, uw / 2 - 0.35, by + 2, 0.3, boardUV(s0)); b.mat(M.METAL, 0x44484a); b.box(0, by, 0.15, uw - 0.6, 2.05, 0.28, 'lrtd') }
      })
      b.at(0, 0, -D / 2, Math.PI, () => { for (let f = 0; f < fl; f++) { wall(b, -uw / 2, uw / 2, f * fh, f * fh + fh, set, [{ x0: -0.7, x1: 0.7, y0: f * fh + 1.2, y1: f * fh + 2.4, fill: (q, ...a) => win(q, ...a, { grille: f === 0 }) }]); if (r() < 0.6) ac(b, 1.3, f * fh + 1) } })
      if (r() < 0.25) { gable(b, uw, D, H, 1.7, 0.1, () => b.mat(M.SENG, pick(r, PAL.seng)), set) } else { b.mat(M.MEMBRANE); b.floor(-uw / 2, -D / 2, uw / 2, D / 2, H); set(); b.box(0, H, D / 2 - 0.1, uw, 1.1, 0.2); b.box(uw / 2 - 0.08, H, 0, 0.16, 0.8, D); if (k === 0) b.box(-uw / 2 + 0.08, H, 0, 0.16, 0.8, D); b.box(0, H, -D / 2 + 0.1, uw, 0.8, 0.2); toren(b, 1, H, -D / 2 + 1.4, r); if (r() < 0.5) toren(b, -0.6, H, -D / 2 + 1.4, r); laundry(b, -1.8, 1.8, H + 1.8, 0, r); if (r() < 0.4) dish(b, -1.4, H, 2, r() * 6)
        if (b.lod < 2 && r() < 0.35) { b.mat(M.SENG, 0x8b9498); b.quad([-uw / 2, H + 2.4, -1], [uw / 2, H + 2.4, -1], [uw / 2, H + 2.9, -D / 2], [-uw / 2, H + 2.9, -D / 2]); b.quad([uw / 2, H + 2.38, -1], [-uw / 2, H + 2.38, -1], [-uw / 2, H + 2.88, -D / 2], [uw / 2, H + 2.88, -D / 2]) } }
    })
  }
  for (let i = 0; i < 7; i++) if (r() < 0.75) parkedMoto(b, -8.5 + i * 1.1 + (i > 3 ? 6 : 0), 6.3, 0.35 + r() * 0.2, pick(r, [0xb02222, 0x1c1c1c, 0x1f4d9a, 0xdadada, 0x20603a]))
  if (r() < 0.6) parkedCar(b, 1.5, 6.6, r, 0.05); if (b.lod < 2) for (let i = 0; i < 2; i++) { b.mat(M.CONCRETE, 0xb7b2a6); b.box(-6 + i * 12, 0, 9.1, 1.4, 0.35, 1.4) } b.prop('ketapang', -6, 9.1, 0.55, 0.3); if (v % 2) b.prop('bougain', 6, 9.1, 0.8, 0.3)
}
/** Street-food court: tarpaulin stalls, gerobak carts, plastic stools. */
export function foodcourt(b: B, v: number) {
  const r = rng(v * 311 + 9); lot(b, 20, 20, M.PAVING, 0xc9beb0)
  for (let k = 0; k < 5; k++) { const x = -7.6 + k * 3.8, c = pick(r, [0x1f5fa8, 0xe07b1c, 0x2f8a4f, 0xc23224]); b.at(x, 0.12, -4.5, 0, () => {
    b.mat(M.METAL, 0x777a7c); if (b.lod < 2) for (const i of [-1.6, 1.6]) for (const j of [-2, 2]) b.tube([i, 0, j], [i, 2.6, j], 0.035, 4); b.mat(M.FABRIC, c); b.quad([-1.8, 2.5, 2.4], [1.8, 2.5, 2.4], [1.8, 3.1, 0], [-1.8, 3.1, 0]); b.quad([1.8, 2.5, -2.4], [-1.8, 2.5, -2.4], [-1.8, 3.1, 0], [1.8, 3.1, 0]); if (b.lod < 2) { b.quad([1.8, 2.48, 2.4], [-1.8, 2.48, 2.4], [-1.8, 3.08, 0], [1.8, 3.08, 0]) } b.mat(M.FABRIC, 0xe9e2d0); b.rect(-1.7, 0.1, 1.7, 2.5, -2); shopSign(b, 0, 1.75, 3, 0.8, pick(r, [0, 4, 5, 16, 20, 26, 27, 34]), 0.05 + 2.3, 160); gerobak(b, 0, 0.6, r) }) }
  for (let k = 0; k < 6; k++) { const x = -7 + (k % 3) * 7, z = 2.4 + Math.floor(k / 3) * 4; if (b.lod < 2) { b.mat(M.WOOD, 0xa87b4d); b.box(x, 0.84, z, 2.6, 0.06, 0.9); b.mat(M.METAL, 0x55585a); for (const i of [-1.1, 1.1]) b.box(x + i, 0.12, z, 0.06, 0.72, 0.7) } if (b.lod === 0) for (let i = 0; i < 6; i++) { b.mat(M.PLASTIC, pick(r, [0xd0342a, 0x2a62b0, 0x2f9a57])); b.lathe(x - 0.9 + (i % 3) * 0.9, 0.12, z + (i < 3 ? -0.85 : 0.85), [[0.19, 0], [0.14, 0.42]], 8) } }
  if (b.lod < 2) { b.mat(M.METAL, 0x3a3d40); for (const x of [-9, 9]) b.tube([x, 0, 5], [x, 4.4, 5], 0.05, 5); for (let i = 0; i < 12; i++) { const t = (i + 0.5) / 12; b.mat(M.LAMP, 0xffc46a, 130); b.sphere(-9 + 18 * t, 4.3 - Math.sin(t * 3.14) * 0.8, 5, 0.09, 5) } }
  b.prop('trembesi', -8.6, 8.6, 0.5); b.prop('ketapang', 8.8, 8.6, 0.6); for (let i = 0; i < 5; i++) parkedMoto(b, -4 + i * 1, 9, 0.3, pick(r, [0xb02222, 0x1c1c1c, 0x1f4d9a]))
}
export function gerobak(b: B, x: number, z: number, r: Rng, y = 0) {
  if (b.lod > 1) return
  const c = pick(r, [0x2f7fb8, 0xd9e2d4, 0x3c9a5f, 0xc93a2c, 0xe5b53a])
  b.at(x, y, z, 0, () => { b.mat(M.WOOD, c); b.box(0, 0.42, 0, 1.7, 0.55, 0.75); if (b.lod) return; b.mat(M.CERAMIC, 0xe8e6de); b.box(0, 0.97, 0, 1.8, 0.05, 0.85); b.mat(M.GLASS, 0x8a9490, 20, 2, 20); b.rect(-0.8, 1.02, 0.1, 1.6, 0.36, [0, 0, 0.98, 0.98]); b.box(-0.35, 1.02, 0, 0.9, 0.58, 0.7, 'lrb'); b.mat(M.WOOD, 0x6b4a2e); for (const i of [-0.82, 0.82]) for (const j of [-0.35, 0.35]) b.box(i, 1.0, j, 0.05, 1.0, 0.05); b.mat(M.SENG, c); b.box(0, 2.0, 0, 2.1, 0.06, 1.2, 'fblrtd'); b.mat(M.METAL, 0xb9bcbc); b.lathe(0.45, 1.02, 0, [[0.24, 0], [0.27, 0.3], [0.05, 0.36]], 10); b.mat(M.PLASTIC, 0x1a1a1a); for (const j of [-0.42, 0.42]) { b.push(-0.4, 0.3, j); b.tube([0, 0, -0.03], [0, 0, 0.03], 0.3, 10); b.pop() } b.mat(M.LAMP, 0xffd28a, 120); b.sphere(0.2, 1.88, 0, 0.07, 5) })
}
/** Minimarket with bright canopy fascia and parking apron. */
export function minimart(b: B, v: number) {
  const r = rng(v * 97 + 1); lot(b, 20, 20, M.CONCRETE); const c = [0x1a4fa3, 0xc4202a, 0x0f8a4b][v % 3]
  b.at(0, 0.12, -4, 0, () => { b.mat(M.PLASTER, 0xf1efe8); b.box(0, 0, 0, 17, 4.6, 10.5, 'blr'); b.at(0, 0, 5.25, 0, () => { wall(b, -8.5, 8.5, 0, 4.6, () => b.mat(M.ACP, 0xf1efe8), [{ x0: -8, x1: 8, y0: 0.15, y1: 3, fill: (q, x0, y0, x1, y1) => { q.mat(M.GLASS, 0x88908e, 30, 2, 12); q.rect(x0, y0, x1, y1, q.lod ? 0.02 : -0.14, [0, 0.01, 3.99, 0.99]); if (!q.lod) { q.mat(M.METAL, 0xc9cccd); for (let i = 0; i <= 8; i++) q.box(x0 + (i * (x1 - x0)) / 8, y0, -0.08, 0.06, y1 - y0, 0.1, 'flr'); q.mat(M.FABRIC, c); q.box(0, 0.15, -0.05, 16, 0.5, 0.02, 'f') } } }]); b.mat(M.ACP, c); b.box(0, 3.15, 0.45, 17.4, 1.5, 0.9, 'flrtd'); b.mat(M.LAMP, 0xffffff, 40, 0); b.box(0, 3.1, 0.88, 17.4, 0.07, 0.06, 'fd'); shopSign(b, 0, 3.3, 5.2, 1.2, 1, 0.92, 255) }); roofKit(b, 17, 10.5, 4.6, r, 0.5); for (let i = 0; i < 3; i++) b.at(-8.5, 2.6, -3 + i * 2.6, -Math.PI / 2, () => ac(b, 0, 0)) })
  b.mat(M.PLASTIC, 0xffffff); if (b.lod < 2) for (let i = 0; i < 6; i++) b.box(-7.5 + i * 3, 0.12, 5, 0.12, 0.012, 4.4, 't'); parkedCar(b, -6, 5, r); parkedCar(b, 0, 5.1, r); for (let i = 0; i < 5; i++) parkedMoto(b, 4.6 + i * 0.95, 4.2, 0.3, pick(r, [0xb02222, 0x1c1c1c, 0x1f4d9a])); gerobak(b, 7.5, 8, r, 0.12); billboardPole(b, -9, 9, c)
}
function billboardPole(b: B, x: number, z: number, c: number) { b.mat(M.METAL, 0x8d9092); b.tube([x, 0, z], [x, 6, z], 0.12, 8); b.at(x, 5, z, 0.5, () => { shopSign(b, 0, 0, 2.6, 1.6, 1, 0.12, 255); b.push(0, 0, 0, Math.PI); shopSign(b, 0, 0, 2.6, 1.6, 1, 0.12, 255); b.pop(); b.mat(M.ACP, c); b.box(0, 1.6, 0, 2.7, 0.3, 0.3) }) }

/** Kos / walk-up flats with external corridors. */
export function kos(b: B, v: number) {
  const r = rng(v * 53 + 21), fl = 3 + (v % 3), fh = 3.1, W = 17, D = 11.5; lot(b, 20, 20, M.PAVING, 0xd2cdc2); const set = () => b.mat(M.PLASTER, 0xffffff | TINT)
  b.at(0, 0.12, -3, 0, () => {
    b.at(0, 0, -D / 2, Math.PI, () => punched(b, W, 0, fl, fh, set, 6, { wh: 1.2, ww: 0.42, acs: r })); for (const s of [1, -1]) b.at((s * W) / 2, 0, 0, (s * Math.PI) / 2, () => punched(b, D, 0, fl, fh, set, 3, { wh: 1.3, ww: 0.4, acs: r }))
    b.at(0, 0, D / 2, 0, () => { for (let f = 0; f < fl; f++) { const y = f * fh, op: Open[] = []; for (let i = 0; i < 5; i++) { const c = -W / 2 + (W * (i + 0.5)) / 5; op.push({ x0: c - 1.35, x1: c - 0.5, y0: y + 0.05, y1: y + 2.15, fill: (q, ...a) => door(q, ...a, 0x3f6b62) }, { x0: c - 0.2, x1: c + 1.1, y0: y + 0.9, y1: y + 2.15, fill: (q, ...a) => win(q, ...a, { grille: f === 0 }) }) } wall(b, -W / 2, W / 2, y, y + fh, set, op); if (f) { b.mat(M.CONCRETE, 0xd3cec2); b.box(0, y - 0.15, 0.85, W, 0.2, 1.7, 'flrtd'); rail(b, -W / 2, W / 2, y + 0.05, 1.62, 1, 0x3b6a80); if (b.lod === 0) for (let i = 0; i < 5; i++) if (r() < 0.6) { b.mat(M.FABRIC, pick(r, PAL.cloth)); const x = -W / 2 + r() * (W - 1); b.rect(x, y + 0.25, x + 0.9, y + 1.02, 1.68) } } } if (b.lod < 2) { b.mat(M.CONCRETE, 0xe6e1d5); for (let i = 0; i <= 5; i++) b.box(-W / 2 + (W * i) / 5, 0, 1.6, 0.28, fl * fh, 0.28) } })
    b.at(0, 0, 0.8, 0, () => roofKit(b, W, D + 1.6, fl * fh, r, 0.9)); laundry(b, -6, -1, fl * fh + 1.8, 2, r); laundry(b, -6, -1, fl * fh + 1.8, 3.2, r)
  })
  for (let i = 0; i < 11; i++) parkedMoto(b, -7 + i * 0.95, 6.4, 0.2, pick(r, [0xb02222, 0x1c1c1c, 0x1f4d9a, 0xd8d8d8])); fence(b, -9.8, 9.8, 9.6, 1.5, 0xcfc8b8); b.prop('mango', 8, 7, 0.6)
}
/** Small neighbourhood mosque: onion dome, minaret, arched serambi. */
export function musholla(b: B, v: number) {
  const r = rng(v + 77); lot(b, 20, 20, M.CERAMIC, 0xe8e6de, 0.25); const g = [0x2e8b6a, 0x3b7fb0, 0xc9a13b][v % 3], w = 13, d = 13
  b.at(0, 0.25, -1.5, 0, () => {
    sides(b, w, d, (sw) => { const op: Open[] = []; for (let i = 0; i < 4; i++) { const c = -sw / 2 + (sw * (i + 0.5)) / 4; op.push({ x0: c - 0.75, x1: c + 0.75, y0: 0.4, y1: 3.2, fill: (q, x0, y0, x1, y1) => { win(q, x0, y0, x1, y1, { frame: g, sill: false }); arch(q, c, y1, 0.95, g) } }) } wall(b, -sw / 2, sw / 2, 0, 5.2, () => b.mat(M.PLASTER, 0xf4f2ea), op); b.mat(M.CERAMIC, g); b.box(0, 4.7, 0.06, sw, 0.35, 0.12, 'ftd') })
    if (b.lod < 2) { b.mat(M.PLASTER, 0xf4f2ea); for (let i = 0; i < 6; i++) b.cyl(-w / 2 + 0.3 + (i * (w - 0.6)) / 5, 0, d / 2 + 2.4, 0.2, 0.17, 3.5, 10); b.box(0, 3.5, d / 2 + 1.3, w + 0.4, 0.3, 2.9, 'fblrtd'); for (let i = 0; i < 5; i++) b.at(-w / 2 + 0.3 + ((i + 0.5) * (w - 0.6)) / 5, 3.45, d / 2 + 2.42, 0, () => arch(b, 0, -0.9, 1.1, g)) }
    b.mat(M.CONCRETE, 0xe2dfd5); b.floor(-w / 2, -d / 2, w / 2, d / 2, 5.2); b.box(0, 5.2, 0, w + 0.5, 0.3, d + 0.5, 'fblrtd'); b.mat(M.PLASTER, 0xf4f2ea); b.cyl(0, 5.5, 0, 3.6, 3.6, 1.3, 20); dome(b, 0, 6.8, 0, 3.7, g); for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { b.mat(M.PLASTER, 0xf4f2ea); b.cyl(i * 5, 5.5, j * 5, 0.8, 0.8, 0.7, 10); dome(b, i * 5, 6.2, j * 5, 0.85, g) }
  })
  b.at(7.8, 0.25, 7.5, 0, () => minaret(b, 17, 0.95, g)); b.prop('palmS', -8, 8, 0.8); for (let i = 0; i < 6; i++) parkedMoto(b, -5 + i * 1, 8.7, 0.2, pick(r, [0xb02222, 0x1c1c1c]))
}
export function arch(b: B, x: number, y: number, r: number, col: number) { if (b.lod) return; b.mat(M.PLASTER, col); const n = 8; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI, c = ((i + 1) / n) * Math.PI, q = r + 0.16, s = 1.25; b.quad([x + Math.cos(a) * r, y + Math.sin(a) * r * s, 0.07], [x + Math.cos(a) * q, y + Math.sin(a) * q * s, 0.07], [x + Math.cos(c) * q, y + Math.sin(c) * q * s, 0.07], [x + Math.cos(c) * r, y + Math.sin(c) * r * s, 0.07]) } }
export function dome(b: B, x: number, y: number, z: number, r: number, col: number, layer: number = M.CERAMIC) { b.mat(layer, col); b.lathe(x, y, z, [[1, 0], [1.1, 0.18], [1.13, 0.38], [1.06, 0.62], [0.9, 0.85], [0.66, 1.06], [0.38, 1.24], [0.14, 1.4], [0.03, 1.58]].map(([a, h]) => [a * r, h * r] as [number, number]), 24, false, true); b.mat(M.GOLD, 0xd9b45a); b.lathe(x, y + r * 1.5, z, [[0.02, 0], [0.09, 0.12], [0.02, 0.24], [0.06, 0.32], [0.01, 0.6]].map(([a, h]) => [a * r + 0.01, h * r] as [number, number]), 8, false, true) }
export function minaret(b: B, h: number, r: number, col: number) { b.mat(M.PLASTER, 0xf4f2ea); b.cyl(0, 0, 0, r * 1.5, r * 1.5, 2.2, 8); b.cyl(0, 2.2, 0, r, r * 0.86, h * 0.62, 8, false); for (const k of [0.45, 0.76]) { b.mat(M.CERAMIC, col); b.cyl(0, h * k, 0, r * 1.2, r * 1.55, 0.35, 12); if (!b.lod) { b.mat(M.METAL, 0xd8d6cc); for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283; b.tube([Math.cos(a) * r * 1.45, h * k + 0.35, Math.sin(a) * r * 1.45], [Math.cos(a) * r * 1.45, h * k + 1.1, Math.sin(a) * r * 1.45], 0.03, 3) } } } b.mat(M.PLASTER, 0xf4f2ea); b.cyl(0, h * 0.76, 0, r * 0.75, r * 0.75, h * 0.12, 8); if (!b.lod) { b.mat(M.PLASTIC, 0x8a8c8c); for (let i = 0; i < 4; i++) b.at(0, h * 0.84, 0, i * 1.571, () => b.lathe(0, 0, r * 0.95, [[0.08, -0.1], [0.24, 0.2]], 8, false)) } dome(b, 0, h * 0.88, 0, r * 0.85, col); b.mat(M.LAMP, 0x5affa0, 90); b.sphere(0, h * 0.86, r * 0.78, 0.12, 5) }

/** Pasar: long market hall with clerestory seng roof and stalls spilling out. */
export function pasar(b: B, v: number) {
  const r = rng(v * 71 + 2); lot(b, 40, 40, M.CONCRETE); b.at(0, 0.12, -4, 0, () => {
    const W = 34, D = 24; if (b.lod < 2) for (let i = 0; i <= 6; i++) for (const z of [-12, -4, 4, 12]) { b.mat(M.CONCRETE, 0xc9c4b8); b.box(-W / 2 + (W * i) / 6, 0, z, 0.45, 5.4, 0.45) } b.mat(M.PLASTER, 0xffffff | TINT); b.box(0, 0, -D / 2, W, 5.4, 0.3); for (const s of [-1, 1]) b.box((s * W) / 2, 0, -2, 0.3, 5.4, D - 4)
    b.at(0, 0, 0, 0, () => { gable(b, W, D, 5.4, 2.4, 1.2, () => b.mat(M.SENG, 0x5f8f86), () => b.mat(M.PLASTER, 0xe2ddcf)); b.at(0, 7, 0, 0, () => gable(b, W - 4, 7, 1.4, 1.1, 0.6, () => b.mat(M.SENG, 0x5f8f86), () => b.mat(M.PLASTER, 0xe2ddcf))) }); b.mat(M.PLASTIC, 0x2c2a27); b.floor(-W / 2, -D / 2, W / 2, D / 2, 0.02)
    for (let i = 0; i < 14; i++) for (let j = 0; j < 4; j++) { const x = -15.6 + i * 2.4, z = -9 + j * 6; if (b.lod > 1) continue; b.mat(M.WOOD, 0x9a7048); b.box(x, 0, z, 2.1, 0.8, 1.6, 'fblrt'); if (b.lod === 0) for (let k = 0; k < 4; k++) { b.mat(M.PLASTIC, pick(r, [0xc9362a, 0x4f9a35, 0xe89a24, 0xe6d24a, 0x7a3f7a, 0x86b04a])); b.sphere(x - 0.7 + k * 0.48, 0.84, z + (r() - 0.5) * 0.5, 0.26, 6, 0.6) } }
    b.at(0, 0, D / 2 + 0.6, 0, () => { b.mat(M.PLASTER, 0xf0ece0); b.box(0, 5, 0, 16, 3.4, 0.5); shopSign(b, 0, 5.4, 12, 2.6, SIGN.pasar, 0.28, 255) })
  })
  for (let k = 0; k < 9; k++) { const x = -17 + k * 4.2, c = pick(r, [0x1f5fa8, 0xe07b1c, 0x2f8a4f, 0xc23224, 0xe8c23a]); b.at(x, 0.12, 13, (r() - 0.5) * 0.2, () => { if (b.lod < 2) { b.mat(M.METAL, 0x55585a); b.tube([0, 0, 0], [0, 2.4, 0], 0.03, 4); b.mat(M.WOOD, 0x9a7048); b.box(0, 0.5, 0, 1.9, 0.08, 1.2) } b.mat(M.FABRIC, c); b.lathe(0, 2.1, 0, [[1.7, 0], [0.05, 0.75]], 8, false); if (b.lod === 0) for (let q = 0; q < 6; q++) { b.mat(M.PLASTIC, pick(r, [0xc9362a, 0x4f9a35, 0xe89a24, 0xe6d24a])); b.sphere(-0.7 + (q % 3) * 0.7, 0.62, q < 3 ? -0.3 : 0.3, 0.2, 6, 0.7) } }) }
  for (let i = 0; i < 16; i++) parkedMoto(b, -17 + i * 0.95, 17.5, 0.3, pick(r, [0xb02222, 0x1c1c1c, 0x1f4d9a])); b.prop('ketapang', 17, 17.5, 0.8)
}
/** Colonial rowhouses for Kota Tua: arcades, shutters, tall tile roofs, peeling lime plaster. */
export function colonial(b: B, v: number) {
  const r = rng(v * 401 + 8), c = [0xf0ece0, 0xe6dcc2, 0xd9c6a4, 0xe9e6de][v % 4], g = pick(r, [0x3c6b52, 0x6b3a2a, 0x46616f]), W = 19.4, D = 14, fh = 4.4, H = fh * 2; lot(b, 20, 20, M.STONE, 0xb7ab98)
  const set = () => b.mat(M.PLASTER, c); b.at(0, 0.12, -2.4, 0, () => {
    sides(b, W, D, (sw, s) => { const n = Math.round(sw / 3.2); for (let f = 0; f < 2; f++) { const op: Open[] = []; for (let i = 0; i < n; i++) { const x = -sw / 2 + (sw * (i + 0.5)) / n; op.push({ x0: x - 0.65, x1: x + 0.65, y0: f * fh + (s === 0 && !f ? 0.1 : 0.9), y1: f * fh + 3.2, fill: (q, x0, y0, x1, y1) => { win(q, x0, y0, x1, y1, { frame: g, split: 2, sill: f > 0 }); if (q.lod < 2) { q.mat(M.WOOD, g); for (const [e, k] of [[x0, -1], [x1, 1]]) { q.box(e + k * 0.36, y0, 0.05, 0.66, y1 - y0, 0.07, 'flrt'); } } if (!q.lod) { q.mat(M.WOOD, 0x24382e); for (const [e, k] of [[x0, -1], [x1, 1]]) for (let j = 0; j < 9; j++) q.box(e + k * 0.36, y0 + 0.15 + (j * (y1 - y0 - 0.2)) / 9, 0.09, 0.52, 0.03, 0.02, 'ft') } arch(q, x, y1, 0.7, 0xf6f3ea) } }) } wall(b, -sw / 2, sw / 2, f * fh, f * fh + fh, set, op) } b.mat(M.PLASTER, 0xf6f3ea); b.box(0, fh - 0.15, 0.1, sw, 0.3, 0.2, 'ftd'); b.box(0, H - 0.3, 0.15, sw + 0.3, 0.4, 0.3, 'ftd'); if (b.lod < 2) for (let i = 0; i <= n; i += 2) b.box(-sw / 2 + (sw * i) / n, 0, 0.07, 0.4, H, 0.14, 'flr') })
    hip(b, W, D, H, 4.6, 0.7, () => b.mat(M.ROOFTILE, 0xa2553c)); for (const x of [-4, 4]) if (b.lod < 2) b.at(x, H + 0.9, D / 2 - 1.4, 0, () => { set(); b.box(0, 0, 0, 1.6, 1.6, 2.4, 'flr'); win(b, -0.5, 0.3, 0.5, 1.4, { frame: g, proud: true }); b.at(0, 0, 0, Math.PI / 2, () => gable(b, 2.4, 1.6, 1.6, 0.7, 0.2, () => b.mat(M.ROOFTILE, 0xa2553c), set)) })
    if (v % 2) { b.mat(M.PLASTER, 0xf6f3ea); for (let i = 0; i < 6; i++) b.cyl(-W / 2 + 0.6 + (i * (W - 1.2)) / 5, 0, D / 2 + 2.3, 0.28, 0.22, 3.8, 12); b.box(0, 3.8, D / 2 + 1.3, W, 0.4, 2.8, 'fblrtd'); rail(b, -W / 2, W / 2, 4.2, D / 2 + 2.6, 0.9, 0x2c3a34) }
  })
  if (b.lod < 2) { b.mat(M.METAL, 0x20302a); for (const x of [-8.5, 8.5]) { b.tube([x, 0, 8.8], [x, 3.4, 8.8], 0.07, 6); b.mat(M.LAMP, 0xffc880, 110); b.sphere(x, 3.6, 8.8, 0.24, 8); b.mat(M.METAL, 0x20302a) } }
}
/** Stilt houses, nets and moored boats of the fishing settlement. */
export function nelayan(b: B, v: number) {
  const r = rng(v * 613 + 4); b.mat(M.WOOD, 0x8d7b66); b.box(0, 0.7, 6, 19.6, 0.12, 6); if (b.lod < 2) for (let i = 0; i < 8; i++) for (const z of [3.4, 8.6]) b.tube([-9 + i * 2.6, -2, z], [-9 + i * 2.6, 0.7, z], 0.1, 5)
  for (let k = 0; k < 3; k++) { const x = -6.6 + k * 6.6; b.at(x, 1.2, -2 + r(), (r() - 0.5) * 0.12, () => { if (b.lod < 2) { b.mat(M.WOOD, 0x6e5f4e); for (const i of [-2.4, 0, 2.4]) for (const j of [-3.4, 0, 3.4]) b.tube([i, -3, j], [i, 0, j], 0.12, 5) } const c = pick(r, [0x9ab8b4, 0xc8b48a, 0x8fae92, 0xb7a08a, 0x7f9fb5]); sides(b, 5.4, 7.4, (sw, s) => wall(b, -sw / 2, sw / 2, 0, 2.7, () => b.mat(M.WOOD, c), s === 0 ? [{ x0: -1.9, x1: -0.7, y0: 0.8, y1: 1.9, fill: (q, ...a) => win(q, ...a, { frame: 0x5d4a36 }) }, { x0: 0.6, x1: 1.5, y0: 0.02, y1: 2, fill: (q, ...a) => door(q, ...a) }] : [{ x0: -0.6, x1: 0.6, y0: 0.9, y1: 1.9, fill: (q, ...a) => win(q, ...a, { frame: 0x5d4a36 }) }])); gable(b, 5.4, 7.4, 2.7, 1.6, 0.6, () => b.mat(M.SENG, pick(r, PAL.seng)), () => b.mat(M.WOOD, c)); b.mat(M.WOOD, 0x8d7b66); b.box(0, -0.12, 0.6, 6, 0.12, 9) }) }
  if (b.lod === 0) for (let i = 0; i < 4; i++) { b.mat(M.FABRIC, 0x3f7a86); b.at(-7 + i * 4, 0.84, 7.8, r() * 3, () => b.sphere(0, 0.1, 0, 0.7, 8, 0.35)); b.mat(M.PLASTIC, 0x2f6fb0); b.cyl(-5 + i * 4, 0.82, 4.4, 0.28, 0.28, 0.85, 10) }
  laundry(b, -8, -3, 2.4, 5, r); b.prop('palm', 8.6, -8, 0.9)
}
export function park(b: B, v: number) {
  const r = rng(v * 29 + 5); lot(b, 20, 20, M.GRASS, 0xffffff, 0.1); b.mat(M.PAVING, 0xe6d8c6); b.box(0, 0.05, 0, 2.2, 0.08, 20, 't'); b.box(0, 0.05, 0, 20, 0.085, 2.2, 't'); b.mat(M.PAVING, 0xd8c4ae); b.cyl(0, 0.05, 0, 4.4, 4.4, 0.1, 24)
  if (v % 2 === 0) { b.mat(M.STONE, 0xd9d4c8); b.lathe(0, 0.15, 0, [[2.2, 0], [2.3, 0.5], [2.0, 0.5], [2.0, 0.2]], 20, true); b.mat(M.STONE, 0xe6e2d8); b.lathe(0, 0.2, 0, [[0.3, 0], [0.22, 1], [1.0, 1.35], [1.05, 1.42], [0.2, 1.5], [0.16, 2.1], [0.02, 2.2]], 14) } else { b.mat(M.PLASTIC, 0xd43a2c); if (b.lod < 2) { b.tube([-1.6, 0, -1], [-1.6, 2.4, 0], 0.06); b.tube([-1.6, 0, 1], [-1.6, 2.4, 0], 0.06); b.tube([1.6, 0, -1], [1.6, 2.4, 0], 0.06); b.tube([1.6, 0, 1], [1.6, 2.4, 0], 0.06); b.tube([-1.6, 2.4, 0], [1.6, 2.4, 0], 0.06); b.mat(M.PLASTIC, 0x2b6fc0); for (const x of [-0.8, 0.8]) { b.box(x, 0.5, 0, 0.6, 0.05, 0.3); b.tube([x - 0.25, 0.5, 0], [x - 0.25, 2.4, 0], 0.015, 3); b.tube([x + 0.25, 0.5, 0], [x + 0.25, 2.4, 0], 0.015, 3) } } }
  for (const [x, z, a] of [[5.6, 1.6, 0], [-5.6, 1.6, 0], [5.6, -1.6, Math.PI], [-5.6, -1.6, Math.PI]]) if (b.lod < 2) b.at(x, 0.12, z, a, () => { b.mat(M.WOOD, 0x8a5f3a); b.box(0, 0.42, 0.3, 1.7, 0.06, 0.45); b.box(0, 0.6, 0.52, 1.7, 0.4, 0.05); b.mat(M.METAL, 0x2c3032); for (const i of [-0.7, 0.7]) b.box(i, 0, 0.35, 0.06, 0.42, 0.4) })
  for (const x of [-1.6, 1.6]) if (b.lod < 2) { b.mat(M.METAL, 0x26302c); b.tube([x * 5, 0, x], [x * 5, 3.6, x], 0.06, 6); b.mat(M.LAMP, 0xffe0a8, 100); b.sphere(x * 5, 3.75, x, 0.22, 8) }
  for (const [x, z] of [[-6.5, -6.5], [6.5, -6.5], [-6.5, 6.5], [6.5, 6.5]]) b.prop(pick(r, ['trembesi', 'flamboyant', 'ketapang', 'palm', 'mango']), x + r() * 2 - 1, z + r() * 2 - 1, 0.7 + r() * 0.3); for (let i = 0; i < 6; i++) b.prop('bougain', -8 + r() * 16, (r() < 0.5 ? -1 : 1) * (3.4 + r() * 5), 0.5 + r() * 0.4)
}
export { N_SHOPS, antenna, billboard }
