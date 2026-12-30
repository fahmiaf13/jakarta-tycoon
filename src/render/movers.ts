import * as THREE from 'three'
import { DX, DZ, N, ROADS, idx, inside, wx, cellOf, HALF } from '../core/constants'
import type { Simulation } from '../sim/simulation'
import { CAR, CARS } from '../world/track'
import { VT } from '../sim/traffic'
import { hash2 } from '../core/rng'
import type { Ribbon } from '../world/real'
import { PEDS, VEHICLES, buildGeo } from './models'
import { U, makeDepth, makeUber, makeWalkerDepth } from './uber'

const PAINT = [0xf2f2ee, 0xe9e9e4, 0x1b1d20, 0x24272b, 0x9ba0a4, 0x7b8084, 0xc9ccce, 0x8a1c1c, 0x1f3d66, 0x5a4a3a, 0xb8a070, 0x2f4a3a]
const ANGKOT = [0x1f8f8a, 0xc03020, 0x2a66b0, 0x3f9a4a]
const SHIRT = [0xd8c8b0, 0x8a3a3a, 0x3a5a8a, 0xe8e4da, 0x4a7a5a, 0xc98a3a, 0x7a4a7a, 0x2a2e33]

/** Index of the school pupil in PEDS, drawn at child height. */
const PUPIL = 2

/** One dynamic instanced mesh per model and LOD; matrices are rewritten each frame. */
class Pool {
  mesh: THREE.InstancedMesh; n = 0; private data: THREE.InstancedBufferAttribute; private tint: THREE.InstancedBufferAttribute
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, depth: THREE.Material, cap: number) {
    this.mesh = new THREE.InstancedMesh(geo, mat, cap); this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.customDepthMaterial = depth
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.data = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage); this.tint = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('iData', this.data); geo.setAttribute('iTint', this.tint)
  }
  push(x: number, y: number, z: number, h: number, seed: number, b: number, tint: number, s = 1, c2 = 0) {
    if (this.n >= this.mesh.instanceMatrix.count) return
    const o = this.n * 16, m = this.mesh.instanceMatrix.array as Float32Array, c = Math.cos(h) * s, q = Math.sin(h) * s
    m[o] = c; m[o + 1] = 0; m[o + 2] = -q; m[o + 3] = 0; m[o + 4] = 0; m[o + 5] = s; m[o + 6] = 0; m[o + 7] = 0; m[o + 8] = q; m[o + 9] = 0; m[o + 10] = c; m[o + 11] = 0; m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1
    const d = this.data.array as Float32Array, t = this.tint.array as Float32Array, k = this.n
    d[k * 4] = seed; d[k * 4 + 1] = b; d[k * 4 + 2] = c2; d[k * 4 + 3] = 0; t[k * 3] = ((tint >> 16) & 255) / 255; t[k * 3 + 1] = ((tint >> 8) & 255) / 255; t[k * 3 + 2] = (tint & 255) / 255
    this.n++
  }
  flush() {
    const n = this.n; this.mesh.count = n; this.mesh.visible = n > 0; this.n = 0; if (!n) return
    for (const [a, k] of [[this.mesh.instanceMatrix, 16], [this.data, 4], [this.tint, 3]] as [THREE.InstancedBufferAttribute, number][]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * k); a.needsUpdate = true }
  }
}

/** Size of a vehicle near the rim of the map: it shrinks away before the asphalt ends. */
const rim = (x: number, z: number) => Math.max(0, Math.min(1, (HALF - 5 - Math.max(Math.abs(x), Math.abs(z))) / 9))
interface Chain { p: Float32Array; w: number; lanes: number; id: number }
/** Joins the mapped pieces of each toll carriageway end to end: x, rise, z, distance. */
function chains(R: Ribbon[]): Chain[] {
  const M = R.filter((r) => r.cls === 7 && !r.link), key = (p: Float32Array, i: number) => `${Math.round(p[i])},${Math.round(p[i + 1])}`, from = new Map(M.map((r) => [key(r.p, 0), r])), ends = new Set(M.map((r) => key(r.p, r.p.length - 4))), used = new Set<Ribbon>(), o: Chain[] = []
  for (const r0 of [...M.filter((r) => !ends.has(key(r.p, 0))), ...M]) { if (used.has(r0)) continue; const v: number[] = []; let s = 0, w = 0; for (let r: Ribbon | undefined = r0; r && !used.has(r); r = from.get(key(r.p, r.p.length - 4))) { used.add(r); w = w ? Math.min(w, r.w) : r.w; for (let i = v.length ? 4 : 0; i < r.p.length; i += 4) { const k = v.length; if (k) s += Math.hypot(r.p[i] - v[k - 4], r.p[i + 1] - v[k - 2]); v.push(r.p[i], r.p[i + 2], r.p[i + 1], s) } } if (s > 60) o.push({ p: Float32Array.from(v), w, lanes: Math.max(1, Math.min(4, Math.round(w / 2.5))), id: o.length }) } return o
}

interface Ped { from: number; next: number; after: number; cell: number; dir: number; s: number; side: number; v: number; kind: number; seed: number }

/** Everything that moves: road traffic, trains, pedestrians and the light they throw at night. */
export class Movers {
  group = new THREE.Group(); peds: Ped[] = []; pedCap = 200; private pools: Pool[][] = []; private trains: Pool[][] = []; private walkers: Pool[][] = []; private beams: THREE.InstancedMesh; private pt = { x: 0, y: 0, z: 0, h: 0 }
  private fr = new THREE.Frustum(); private pm = new THREE.Matrix4(); private sp = new THREE.Sphere()
  drawn = 0; private toll: Chain[] = []; private tollOf: unknown = null; private tollT = 0
  constructor() {
    const mat = makeUber('solid'), wm = makeUber('walker'), dep = makeDepth(), add = (p: Pool) => { this.group.add(p.mesh); return p }
    for (const k of VT) { const cap = k === 'motor' || k === 'mpv' ? 420 : 240; this.pools.push([0, 1, 2].map((l) => add(new Pool(buildGeo(VEHICLES[k], 0, l).geo, mat, dep, cap)))) }
    for (const k of ['mrt', 'lrt', 'krl']) this.trains.push([0, 1].map((l) => add(new Pool(buildGeo(VEHICLES[k], 0, l).geo, mat, dep, 120))))
    // walkers use iData.y as gait speed, so their shadows must not read it as a clip height
    const wd = makeWalkerDepth()
    for (const f of PEDS) this.walkers.push([0, 1].map((l) => add(new Pool(buildGeo(f, 0, l).geo, wm, wd, 160))))
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5)
    const bm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: { uNight: U.uNight, uWet: U.uWet },
      vertexShader: 'varying vec2 v; void main(){ v = vec2(position.x * 2., position.z); gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 v; uniform float uNight; uniform float uWet; void main(){ float w = mix(.22, 1., v.y); float a = smoothstep(1., .1, abs(v.x) / w) * smoothstep(0., .1, v.y) * pow(clamp(1. - v.y, 0., 1.), 1.6); gl_FragColor = vec4(vec3(1., .88, .66) * a * uNight * mix(.42, .3, uWet), 1.); }' })
    this.beams = new THREE.InstancedMesh(g, bm, 700); this.beams.frustumCulled = false; this.beams.renderOrder = 3; this.group.add(this.beams)
  }
  update(sim: Simulation, cam: THREE.PerspectiveCamera, focus: THREE.Vector3, dt: number, lod: number) {
    const tr = sim.traffic, al = sim.trafficAlpha, A = tr.a, B = tr.b; this.drawn = 0
    this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.fr.setFromProjectionMatrix(this.pm)
    const sc = sim.w.scale, zoom = lod * sc * (0.6 / Math.tan((cam.fov * Math.PI) / 360)), d0 = 75 * zoom, d1 = 230 * zoom, d2 = (1500 * zoom) / sc, C = cam.position, S = this.sp, night = U.uNight.value > 0.25; let nb = 0
    const bm = this.beams.instanceMatrix.array as Float32Array
    for (let i = 0; i < tr.n; i++) {
      const o = i * 4, x = A[o] + (B[o] - A[o]) * al, y = A[o + 1] + (B[o + 1] - A[o + 1]) * al, z = A[o + 2] + (B[o + 2] - A[o + 2]) * al
      const edge = rim(x, z); if (!edge) continue; S.center.set(x, y, z); S.radius = 9; if (!this.fr.intersectsSphere(S)) continue
      const D = Math.hypot(x - C.x, y - C.y, z - C.z); if (D > d2) continue
      let dh = B[o + 3] - A[o + 3]; dh -= 6.283185 * Math.round(dh / 6.283185)
      const h = A[o + 3] + dh * al, t = tr.type[i], sd = tr.seed[i] % 1, fade = tr.dying[i] > 0 ? Math.max(0.05, Math.min(1, tr.dying[i] / 0.4)) : Math.min(1, 0.05 + tr.age[i] * 2.5)
      const tint = t === 4 ? ANGKOT[(sd * 4) | 0] : PAINT[(sd * PAINT.length) | 0]
      this.pools[t][D < d0 ? 0 : D < d1 ? 1 : 2].push(x, y, z, h, sd, 999, tint, fade * edge * sc); this.drawn++
      if (night && D < d1 * 2.2 && nb < 700) { const mo = t >= 6 && t <= 9, w = (mo ? 2.6 : 4.6) * sc, L = (mo ? 8 : 13) * sc, f = (mo ? 0.9 : 2.2) * sc, k = nb++ * 16, c = Math.cos(h), s = Math.sin(h); bm.fill(0, k, k + 16); bm[k] = c * w; bm[k + 2] = -s * w; bm[k + 5] = 1; bm[k + 8] = s * L; bm[k + 10] = c * L; bm[k + 12] = x + s * f; bm[k + 13] = y + 0.12; bm[k + 14] = z + c * f; bm[k + 15] = 1 }
    }
    if (sim.w.real) { // toll road: scenery that follows the hour, not part of the simulated traffic
      if (this.tollOf !== sim.w.real) { this.tollOf = sim.w.real; this.toll = chains(sim.w.real.ribbons) } this.tollT += dt * Math.min(sim.speed, 3); const hr = sim.hour, busy = 0.35 + 0.65 * Math.max(Math.exp(-(((hr - 8) / 3) ** 2)), Math.exp(-(((hr - 17.5) / 3.5) ** 2)))
      for (const l of this.toll) { const P = l.p, n = P.length / 4, L = P[(n - 1) * 4 + 3]; for (let q = 0; q < l.lanes; q++) { const gap = 24, v = 13 - q * 1.6, m = Math.floor(L / gap); let e = 0; const at: number[] = []; for (let k = 0; k < m; k++) if (hash2(k, q, l.id) < busy) at.push((k * gap + hash2(k, q, 5) * 12 + this.tollT * v) % (m * gap)); at.sort((a, b) => a - b)
        for (const s of at) { while (e < n - 2 && P[e * 4 + 7] < s) e++; const a = e * 4, t = (s - P[a + 3]) / (P[a + 7] - P[a + 3] || 1), hx = P[a + 4] - P[a], hz = P[a + 6] - P[a + 2], hl = Math.hypot(hx, hz) || 1, o = ((q + 0.5) / l.lanes - 0.5) * l.w * 0.86, x = P[a] + hx * t + (hz / hl) * o, z = P[a + 2] + hz * t - (hx / hl) * o; const edge = rim(P[a] + hx * t, P[a + 2] + hz * t); if (!edge) continue; S.center.set(x, 4, z); S.radius = 12; if (!this.fr.intersectsSphere(S)) continue; const D = Math.hypot(x - C.x, C.y, z - C.z); if (D > d2) continue; const key = Math.round(s - this.tollT * v) * 7 + q, sd = Math.abs(Math.sin(key * 0.371)) % 1, ty = sd < 0.4 ? 0 : sd < 0.6 ? 1 : sd < 0.8 ? 2 : sd < 0.9 ? 3 : 10, y = sim.w.h(x, z) + P[a + 1] + (P[a + 5] - P[a + 1]) * t + 0.1; this.pools[ty][D < d0 ? 0 : D < d1 ? 1 : 2].push(x, y, z, Math.atan2(hx, hz), sd, 999, PAINT[(l.id * 5 + q * 3 + Math.floor(sd * 97)) % PAINT.length], edge * sc) } } }
    }
    this.beams.count = nb; this.beams.visible = nb > 0; if (nb) this.beams.instanceMatrix.needsUpdate = true
    for (const l of [...sim.transit.lines, ...sim.transit.passing]) for (let k = 0; k < l.trains; k++) {
      const { s, dir } = sim.transit.along(l, k, sim.transit.t), n = CARS[l.kind]
      for (let c = 0; c < n; c++) { const q = s + (c - (n - 1) / 2) * CAR * sc; if (q < CAR * sc * 0.5 || q > l.len - CAR * sc * 0.4) continue /* in the tunnel or past the edge */; sim.transit.sample(l, q, this.pt, dir); const p = this.pt; S.center.set(p.x, p.y, p.z); S.radius = 14; if (!this.fr.intersectsSphere(S)) continue; const D = Math.hypot(p.x - C.x, p.y - C.y, p.z - C.z); this.trains[l.kind - 1][D < d1 * 1.4 ? 0 : 1].push(p.x, p.y, p.z, dir > 0 ? p.h : p.h + Math.PI, 0.4, 999, 0xffffff, sc) }
    }
    this.walk(sim, cam, focus, dt, d1, 24 * zoom)
    for (const a of this.pools) for (const p of a) p.flush(); for (const a of this.trains) for (const p of a) p.flush(); for (const a of this.walkers) for (const p of a) p.flush()
  }

  /** Street life near the camera. Crowd size follows how many people live and work on the block, the hour and the rain. */
  private walk(sim: Simulation, cam: THREE.PerspectiveCamera, F: THREE.Vector3, dt: number, far: number, near: number) {
    const w = sim.w, D = cam.position.distanceTo(F), run = Math.min(sim.speed, 1), hr = sim.hour
    const mood = (hr < 5 ? 0.12 : hr > 22 ? 0.35 : 1) * (1 - sim.weather.rain * 0.75), want = D > far * 1.6 ? 0 : Math.round(this.pedCap * mood), R = 7
    if (this.peds.length > want) this.peds.length = want
    for (let k = 0; k < 10 && this.peds.length < want; k++) { const x = cellOf(F.x) + Math.round((Math.random() * 2 - 1) * R), z = cellOf(F.z) + Math.round((Math.random() * 2 - 1) * R); if (!this.walkable(w, x, z)) continue; let crowd = 0; for (let d = 0; d < 4; d++) if (inside(x + DX[d], z + DZ[d])) { const b = w.buildings.get(w.bld[idx(x + DX[d], z + DZ[d])]); if (b) crowd += b.pop + b.jobs * 1.5 } if (Math.random() * 90 > crowd + 8) continue; const m = w.mask(x, z), ds = [0, 1, 2, 3].filter((d) => m & (1 << d)); if (!ds.length) continue; this.peds.push({ from: -1, next: -1, after: -1, cell: idx(x, z), dir: ds[(Math.random() * ds.length) | 0], s: Math.random() * 20, side: Math.random() < 0.5 ? 1 : -1, v: 0.9 + Math.random() * 0.6, kind: (Math.random() * PEDS.length) | 0, seed: Math.random() }) }
    for (let i = this.peds.length - 1; i >= 0; i--) {
      const p = this.peds[i], x = p.cell % N, z = (p.cell / N) | 0; if (!w.road[p.cell]) { this.peds.splice(i, 1); continue }
      p.s += p.v * dt * run * (w.real ? w.scale : 1)
      if (w.real) { if (!this.stroll(w, p, F, R)) { this.peds.splice(i, 1); continue } this.step(w, p, cam, near, run); continue }
      if (p.s > 20) { p.s -= 20; const a = x + DX[p.dir], c = z + DZ[p.dir]; if (this.walkable(w, a, c) && (w.mask(x, z) >> p.dir) & 1) { p.cell = idx(a, c); if (Math.abs(a - cellOf(F.x)) > R + 3 || Math.abs(c - cellOf(F.z)) > R + 3) { this.peds.splice(i, 1); continue } } else { p.dir = (p.dir + 2) & 3; p.side *= -1 } }
      const cx = p.cell % N, cz = (p.cell / N) | 0, dx = DX[p.dir], dz = DZ[p.dir], off = Math.min(9.3, ROADS[w.road[p.cell]].half + 0.75 + p.seed * 0.9) * p.side, X = wx(cx) + dx * (p.s - 10) + dz * off, Z = wx(cz) + dz * (p.s - 10) - dx * off
      const Y = w.h(X, Z) + 0.19, size = (p.kind === PUPIL ? 0.76 : 0.95) + ((p.seed * 7.3) % 1) * 0.09
      this.walkers[p.kind][Math.hypot(X - cam.position.x, Y - cam.position.y, Z - cam.position.z) < near ? 0 : 1].push(X, Y, Z, Math.atan2(dx, dz), p.seed, run > 0 ? p.v / size : 0, SHIRT[(p.seed * SHIRT.length) | 0], size, (p.seed * 5.7) % 1)
    }
  }
  private onward(w: Simulation['w'], c: number, back: number, r: number) { const x = c % N, z = (c / N) | 0, m = w.mask(x, z), o: number[] = []; for (let d = 0; d < 4; d++) if (m & (1 << d) && this.walkable(w, x + DX[d], z + DZ[d])) { const j = idx(x + DX[d], z + DZ[d]); if (j !== back) o.push(j) } return o.length ? o[Math.floor(r * o.length) % o.length] : back }
  /** Pedestrian on a true-shape street: walks node to node, `side` picks the pavement. */
  private stroll(w: Simulation['w'], p: Ped, F: THREE.Vector3, R: number) {
    if (p.next < 0) { p.next = this.onward(w, p.cell, -1, Math.random()); p.after = p.next < 0 ? -1 : this.onward(w, p.next, p.cell, Math.random()); p.from = p.cell; p.s = Math.random() * 12 } if (p.next < 0 || p.after < 0 || !w.road[p.next] || !w.road[p.after]) return false
    const [ax, az] = w.node(p.cell), [bx, bz] = w.node(p.next), L = Math.hypot(bx - ax, bz - az); if (p.s < L) return true
    p.s -= L; p.from = p.cell; p.cell = p.next; p.next = p.after; if (p.next === p.from) p.side *= -1; p.after = this.onward(w, p.next, p.cell, Math.random()); return p.after >= 0 && Math.abs((p.cell % N) - cellOf(F.x)) <= R + 3 && Math.abs(((p.cell / N) | 0) - cellOf(F.z)) <= R + 3
  }
  private step(w: Simulation['w'], p: Ped, cam: THREE.PerspectiveCamera, near: number, run: number) {
    const A = w.node(p.cell), B = w.node(p.next), O = w.node(p.from), E = w.node(p.after), nor = (a: [number, number], b: [number, number]): [number, number] => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l] }, n = nor(A, B), mix = (q: [number, number]): [number, number] => { const x = n[0] + q[0], z = n[1] + q[1], l = Math.hypot(x, z); if (l < 0.6) return n; const k = Math.min(1.5, 2 / l) / l; return [x * k, z * k] }
    const n0 = p.from === p.cell ? n : mix(nor(O, A)), n1 = mix(nor(B, E)), L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, t = Math.min(1, p.s / L), s0 = w.section(p.cell), s1 = w.section(p.next), o0 = (s0[0] + s0[1] / 2 + 0.5 + p.seed * 0.8) * p.side, o1 = (s1[0] + s1[1] / 2 + 0.5 + p.seed * 0.8) * p.side
    const x0 = A[0] + n0[0] * o0, z0 = A[1] + n0[1] * o0, x1 = B[0] + n1[0] * o1, z1 = B[1] + n1[1] * o1, X = x0 + (x1 - x0) * t, Z = z0 + (z1 - z0) * t, Y = w.h(X, Z) + 0.06, size = ((p.kind === PUPIL ? 0.76 : 0.95) + ((p.seed * 7.3) % 1) * 0.09) * w.scale
    this.walkers[p.kind][Math.hypot(X - cam.position.x, Y - cam.position.y, Z - cam.position.z) < near ? 0 : 1].push(X, Y, Z, Math.atan2(x1 - x0, z1 - z0), p.seed, run > 0 ? p.v / size * w.scale : 0, SHIRT[(p.seed * SHIRT.length) | 0], size, (p.seed * 5.7) % 1)
  }
  private walkable(w: Simulation['w'], x: number, z: number) { if (w.real && inside(x, z) && (w.real.ramp[idx(x, z)] || w.section(idx(x, z))[2] > 0.5)) return false; return inside(x, z) && w.road[idx(x, z)] > 0 && w.road[idx(x, z)] !== 4 }
  shadows(on: boolean) { for (const a of [...this.pools, ...this.trains, ...this.walkers]) for (const p of a) p.mesh.castShadow = on; }
}
