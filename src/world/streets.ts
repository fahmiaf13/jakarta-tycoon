import type { Real, Ribbon } from './real'

/** A drawn street: points with their normal, width and rise. `s` runs along it, `J` lists where junctions blank its markings (position, reach), `at` is each point's place in the mapped polyline `raw` (x, z). `own[k]` is the mapped piece from point k to k + 1. */
export interface Line { own: Ribbon[]; w: Float32Array; x: Float32Array; z: Float32Array; y: Float32Array; nx: Float32Array; nz: Float32Array; s: Float32Array; J: [number, number][]; at: Float32Array; raw: Float32Array }
/** x, z, rise, (unused), junction radius, position in the source polyline */
export type Pt = [number, number, number, number, number, number]

/** Streets are mapped in short pieces; pieces that run straight on into each other become one line. */
function joined(R: Ribbon[]): { pts: Pt[]; src: Ribbon[] }[] {
  interface End { r: Ribbon; first: boolean; dx: number; dz: number }
  const at = new Map<string, End[]>(), next = new Map<Ribbon, [End | null, End | null]>()
  for (const r of R) { const p = r.p, n = p.length / 4; next.set(r, [null, null]); for (const first of [true, false]) { const i = first ? 0 : n - 1, j = first ? 1 : n - 2, l = Math.hypot(p[j * 4] - p[i * 4], p[j * 4 + 1] - p[i * 4 + 1]) || 1, k = `${Math.round(p[i * 4] * 8)},${Math.round(p[i * 4 + 1] * 8)}`, e = { r, first, dx: (p[j * 4] - p[i * 4]) / l, dz: (p[j * 4 + 1] - p[i * 4 + 1]) / l }, a = at.get(k); if (a) a.push(e); else at.set(k, [e]) } }
  for (const E of at.values()) { const c: [number, End, End][] = []; for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) { const a = E[i], b = E[j]; if (a.r === b.r || a.r.cls !== b.r.cls || a.r.link !== b.r.link || a.r.one !== b.r.one || (a.r.one && a.first === b.first)) continue; const d = a.dx * b.dx + a.dz * b.dz; if (d < (E.length === 2 ? -0.2 : -0.75)) c.push([d, a, b]) } c.sort((p, q) => p[0] - q[0]); for (const [, a, b] of c) { const A = next.get(a.r)!, B = next.get(b.r)!, i = a.first ? 0 : 1, j = b.first ? 0 : 1; if (A[i] || B[j]) continue; A[i] = b; B[j] = a } }
  const used = new Set<Ribbon>(), o: { pts: Pt[]; src: Ribbon[] }[] = []
  const walk = (r0: Ribbon, fwd0: boolean) => { const pts: Pt[] = [], src: Ribbon[] = []; let r = r0, fwd = fwd0; for (;;) { used.add(r); const p = r.p, n = p.length / 4; for (let k = 0; k < n; k++) { const i = (fwd ? k : n - 1 - k) * 4; if (!k && pts.length) { pts[pts.length - 1][4] = Math.max(pts[pts.length - 1][4], p[i + 3]); continue } if (pts.length) src.push(r); pts.push([p[i], p[i + 1], p[i + 2], 0, p[i + 3], pts.length]) } const e = next.get(r)![fwd ? 1 : 0]; if (!e || used.has(e.r)) break; r = e.r; fwd = e.first } o.push({ pts, src }) }
  for (const r of R) { if (used.has(r)) continue; const [a, b] = next.get(r)!; if (!a) walk(r, true); else if (!b && !r.one) walk(r, false) }
  for (const r of R) if (!used.has(r)) walk(r, true); return o
}
/** Replaces every bend with a curve. `f` gives the wanted radius and the furthest the line may leave the mapped corner. */
export function rounded(P: Pt[], f: (i: number) => [number, number]): Pt[] {
  const o: Pt[] = [P[0]]
  for (let i = 1; i < P.length - 1; i++) {
    const a = P[i - 1], v = P[i], b = P[i + 1], la = Math.hypot(v[0] - a[0], v[1] - a[1]), lb = Math.hypot(b[0] - v[0], b[1] - v[1]); if (la < 0.05 || lb < 0.05) { o.push(v); continue }
    const ux = (v[0] - a[0]) / la, uz = (v[1] - a[1]) / la, wx = (b[0] - v[0]) / lb, wz = (b[1] - v[1]) / lb, th = Math.acos(Math.max(-1, Math.min(1, ux * wx + uz * wz))); if (th < 0.05 || th > 2.6) { o.push(v); continue }
    const [R, off] = f(i), t = Math.min(la * 0.49, lb * 0.49, R * Math.tan(th / 2), (2 * off) / Math.sin(th / 2)), n = Math.max(2, Math.min(9, Math.ceil(th / 0.16))), A = t / la, B = t / lb
    for (let k = 0; k <= n; k++) { const q = k / n, g = 1 - q, c0 = g * g, c1 = 2 * g * q, c2 = q * q, m = (d: number) => c0 * (v[d] + (a[d] - v[d]) * A) + c1 * v[d] + c2 * (v[d] + (b[d] - v[d]) * B); o.push([m(0), m(1), m(2), 0, k === n >> 1 ? v[4] : 0, m(5)]) }
  }
  o.push(P[P.length - 1]); return o
}
const made = new WeakMap<Real, Line[]>()
/** Every street as it is drawn. Traffic drives on these same lines. */
export function streets(g: Real): Line[] {
  const old = made.get(g); if (old) return old; const o: Line[] = []; made.set(g, o)
  for (const c of joined(g.ribbons)) {
    const { pts, src } = c, X: number[] = [], Z: number[] = [], Y: number[] = [], W: number[] = [], s: number[] = [], own: Ribbon[] = [], at: number[] = [], J: [number, number][] = []; let L = 0
    const soft = rounded(pts, (q) => { const k = src[Math.min(src.length - 1, Math.floor(q))]; return [k.link ? 26 : k.cls >= 5 ? 60 : k.cls >= 3 ? 32 : k.cls === 9 || k.cls < 2 ? 8 : 16, pts[Math.round(q)][4] ? k.w * 0.17 : 2.4] })
    soft.forEach((v, i) => { if (i) { const u = soft[i - 1], l = Math.hypot(v[0] - u[0], v[1] - u[1]); if (l < 0.02) { if (v[4]) J.push([L, v[4] + 1.2]); return } const k = Math.max(1, Math.ceil(l / 8)), o = src[Math.min(src.length - 1, Math.floor((u[5] + v[5]) / 2))]; for (let q = 1; q <= k; q++) { const t = q / k; X.push(u[0] + (v[0] - u[0]) * t); Z.push(u[1] + (v[1] - u[1]) * t); Y.push(u[2] + (v[2] - u[2]) * t); W.push(o.w); own.push(o); at.push(u[5] + (v[5] - u[5]) * t); s.push(L + l * t) } L += l } else { X.push(v[0]); Z.push(v[1]); Y.push(v[2]); W.push(src[0].w); at.push(0); s.push(0) } if (v[4]) J.push([L, v[4] + 1.2]) })
    const m = X.length; if (m < 2) continue
    // where the mapped width changes, taper instead of stepping
    const T = W.slice(); if (new Set(W).size > 1) for (let a = 0; a < m; a++) { let t = 0, n = 0; for (let b = a; b >= 0 && s[a] - s[b] < 16; b--) { t += W[b]; n++ } for (let b = a + 1; b < m && s[b] - s[a] < 16; b++) { t += W[b]; n++ } T[a] = t / n }
    const nx = new Float32Array(m), nz = new Float32Array(m); for (let i = 0; i < m; i++) { const a = Math.max(0, i - 1), b = Math.min(m - 1, i + 1); let ux = X[i] - X[a], uz = Z[i] - Z[a], vx = X[b] - X[i], vz = Z[b] - Z[i]; const lu = Math.hypot(ux, uz) || 1, lv = Math.hypot(vx, vz) || 1; ux /= lu; uz /= lu; vx /= lv; vz /= lv; let tx = ux + vx, tz = uz + vz; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l; const c = Math.max(0.7, i === 0 || i === m - 1 ? 1 : tx * vx + tz * vz); nx[i] = tz / c; nz[i] = -tx / c }
    o.push({ own, x: Float32Array.from(X), z: Float32Array.from(Z), y: Float32Array.from(Y), w: Float32Array.from(T), nx, nz, s: Float32Array.from(s), J, at: Float32Array.from(at), raw: Float32Array.from(pts.flatMap((p) => [p[0], p[1]])) })
  }
  return o
}
