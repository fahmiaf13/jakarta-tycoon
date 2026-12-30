import * as THREE from 'three'
import { DX, DZ, N, ROADS, Road, idx, inside, opp } from '../core/constants'
import { hash2 } from '../core/rng'
import { TRAVEL, jobDays, type Kind, type Report } from '../sim/desk'
import type { Simulation } from '../sim/simulation'
import { loose } from '../world/lanes'
import type { World } from '../world/world'
import { buildGeo } from './models'
import * as C from './models/crew'
import type { B } from './models/kit'
import { CREW } from './models/people'
import { garbageTruck } from './models/vehicles'
import { VT } from '../sim/traffic'
import { Pool } from './pool'
import { makeDepth, makeUber, makeWalkerDepth } from './uber'

/** One street cell driven through: heading in and heading out. */
type Step = [c: number, a: number, b: number]
interface Thing { x: number; y: number; z: number; h: number; /** towards the middle of the street */ ix: number; iz: number; v: number; u: number; s: number }
interface Plan { spot: number; sev: number; roadV: number; way: Step[]; /** index of the spot on the way */ at: number; things: Thing[]; hands: number }
/** A report on the street. `clock` runs in days from the moment the crew sets out. */
interface Scene { kind: Kind; id: number; plan: Plan; clock: number; total: number; out: number; seen: boolean; amount: number }
interface Leave { kind: Kind; plan: Plan; t: number }
interface Scar { x: number; y: number; z: number; h: number; s: number; left: number }

/** vehicle, worker, tool, and whether work moves along the street or stays put */
const TEAM: Record<Kind, { car: number; hand: number; hands: number; tool: 'broom' | 'shovel' | ''; roll: boolean }> = {
  rubbish: { car: -1, hand: 0, hands: 5, tool: 'broom', roll: true }, road: { car: VT.indexOf('openTruck'), hand: 1, hands: 4, tool: 'shovel', roll: true }, drain: { car: VT.indexOf('openTruck'), hand: 0, hands: 4, tool: 'shovel', roll: true },
  flood: { car: VT.indexOf('openTruck'), hand: 1, hands: 3, tool: '', roll: false }, crime: { car: VT.indexOf('police'), hand: 2, hands: 3, tool: '', roll: false }, sick: { car: VT.indexOf('ambulance'), hand: 3, hands: 3, tool: '', roll: false },
}
/** things per severity, and what stands there while the crew works */
const COUNT: Record<Kind, number[]> = { rubbish: [16, 32, 48], road: [5, 9, 13], drain: [5, 9, 12], flood: [4, 7, 10], crime: [1, 2, 3], sick: [6, 11, 16] }
const BACK = 5, AHEAD = 7, HOME = 0.7 /* days to walk back to the vehicle */
const ease = (t: number) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t) }, sat = (t: number) => Math.max(0, Math.min(1, t))

/** What people report, standing in the street where it is, and the crews that come and put it right. Follows the simulation; decides nothing. */
export class Scenes {
  group = new THREE.Group(); private live = new Map<number, Scene>(); private gone: Leave[] = []; private scars: Scar[] = []; private of: Simulation | null = null; private o = new Float32Array(4); private q = new Float32Array(4)
  private kit: Record<string, Pool[][]> = {}; private hands: Pool[][]; private truck: Pool[]; private far = 0; private near = 0; private cam = new THREE.Vector3(); private sc = 1; private fr!: THREE.Frustum; private sp = new THREE.Sphere()
  constructor() {
    const mat = makeUber('solid'), dep = makeDepth(), wm = makeUber('walker'), wd = makeWalkerDepth(), pool = (f: (b: B, v: number) => void, v: number, cap: number, walk = false) => [0, 1].map((l) => { const p = new Pool(buildGeo(f, v, l).geo, walk ? wm : mat, walk ? wd : dep, cap); this.group.add(p.mesh); return p })
    const put = (k: string, f: (b: B, v: number) => void, n: number, cap: number) => { this.kit[k] = Array.from({ length: n }, (_, v) => pool(f, v, cap)) }
    put('heap', C.heap, 4, 90); put('litter', C.litter, 3, 90); put('hole', C.pothole, 3, 60); put('patch', C.patch, 1, 160); put('silt', C.silt, 3, 60); put('break', C.breakin, 2, 30); put('cone', C.cone, 1, 60); put('broom', C.broom, 1, 60); put('shovel', C.shovel, 1, 60); put('bins', C.bins, 1, 40); put('pump', C.mobilePump, 1, 30); put('tent', C.tent, 2, 40)
    this.hands = CREW.map((f) => pool(f, 0, 60, true)); this.truck = pool(garbageTruck, 0, 16)
  }

  /** Is there anything here for the camera, and how close? −1 when not. */
  private lod(x: number, y: number, z: number, r = 4) { const d = Math.hypot(x - this.cam.x, y - this.cam.y, z - this.cam.z); if (d > this.far) return -1; this.sp.center.set(x, y, z); this.sp.radius = r; return this.fr.intersectsSphere(this.sp) ? (d < this.near ? 0 : 1) : -1 }
  private put(k: string, v: number, x: number, y: number, z: number, h: number, s = 1) { if (s < 0.03) return; const l = this.lod(x, y, z); if (l < 0) return; const a = this.kit[k]; a[v % a.length][l].push(x, y, z, h, 0.5, 999, 0xffffff, s * this.sc) }
  /** pace > 0 walks, 0 stands, < 0 bends over the work */
  private man(P: Pool[], x: number, y: number, z: number, h: number, seed: number, pace: number, tint = 0xffffff, s = 1) { const l = this.lod(x, y, z, 2); if (l >= 0) P[l].push(x, y, z, h, seed, pace, tint, s * this.sc, (seed * 5.7) % 1) }

  private step(w: World, x: number, z: number) { if (!inside(x, z)) return false; const c = idx(x, z); return w.road[c] > 0 && w.road[c] !== Road.Highway && !(w.real && w.real.ramp[c]) }
  /** The way in, past the spot, and out again. */
  private route(w: World, spot: number, seed: number): { way: Step[]; at: number } {
    const dirs = (c: number) => { const m = w.mask(c % N, (c / N) | 0); return [0, 1, 2, 3].filter((d) => m & (1 << d) && this.step(w, (c % N) + DX[d], ((c / N) | 0) + DZ[d])) }
    const D = dirs(spot), flip = seed % 2, i = D[flip % D.length] ?? 0, j = D[(flip + 1) % Math.max(1, D.length)] ?? opp(i), way: Step[] = [[spot, opp(i), j]]
    const turn = (c: number, a: number, back: boolean) => { const L = dirs(c).filter((d) => d !== (back ? a : opp(a))), ok = L.filter((d) => !w.real || !(back ? loose(c, opp(d), a) : loose(c, a, d))), want = back ? opp(a) : a, P = ok.length ? ok : L; return P.includes(want) ? want : P[0] }
    let c = spot, h = opp(i); for (let k = 0; k < BACK; k++) { c = c - DX[h] - DZ[h] * N; if (!w.road[c] || way.some((s) => s[0] === c)) break; const f = turn(c, h, true); if (f === undefined) { way.unshift([c, h, h]); break } way.unshift([c, opp(f), h]); h = opp(f) }
    const at = way.length - 1; c = spot; h = j; for (let k = 0; k < AHEAD; k++) { c = c + DX[h] + DZ[h] * N; if (!w.road[c] || way.some((s) => s[0] === c)) break; const f = turn(c, h, false); if (f === undefined) { way.push([c, h, h]); break } way.push([c, h, f]); h = f }
    return { way, at }
  }
  /** Position `u` cells along the way, `f` × half the street from the middle and `off` metres beyond; left of the vehicle is the kerb it stops at. */
  private on(s: Simulation, p: Plan, u: number, f: number, off: number, right = false) {
    const k = Math.max(0, Math.min(p.way.length - 1, Math.floor(u))), [c, a, b] = p.way[k], t = sat(u - k), half = ROADS[s.w.road[c]]?.half ?? 5, o = this.o, a2 = (f + off / half) * half
    if (right) { s.traffic.ghost(c, opp(b), opp(a), 1 - t, a2, o); o[3] += Math.PI } else s.traffic.ghost(c, a, b, t, a2, o); return o
  }
  private plan(s: Simulation, r: Report, spot: number): Plan {
    const { way, at } = this.route(s.w, spot, r.id), p: Plan = { spot, sev: r.sev, roadV: s.w.roadV, way, at, things: [], hands: TEAM[r.kind].hands }, n = COUNT[r.kind][r.sev - 1], long = Math.min(way.length - at - 0.1, [0.95, 1.5, 2.1][r.sev - 1]), R = (i: number, k: number) => hash2(i, k, r.id * 7 + spot)
    const q = this.q; for (let i = 0; i < n; i++) {
      const u = at + 0.12 + ((i + 0.2 + R(i, 1) * 0.6) / n) * (long - 0.2), right = r.kind !== 'flood' && r.kind !== 'sick' && r.kind !== 'crime' && R(i, 2) > 0.62, spill = r.kind === 'rubbish' && i % 2 === 1
      const f = r.kind === 'road' ? 0.35 + R(i, 3) * 0.45 : spill ? 0.86 : 1, off = r.kind === 'road' ? 0 : spill ? R(i, 3) * 0.8 : r.kind === 'drain' ? 0.2 + R(i, 3) * 0.6 : r.kind === 'sick' ? 1.1 + (i % 2) * 0.9 : r.kind === 'crime' ? 2 : 1.1 + R(i, 3) * 0.9
      this.on(s, p, u, 0, 0, right); q.set(this.o); this.on(s, p, u, f, off, right); const [x, , z, h] = this.o, dx = q[0] - x, dz = q[2] - z, L = Math.hypot(dx, dz) || 1
      p.things.push({ x, y: this.ground(s, x, z), z, h: h + (r.kind === 'rubbish' || r.kind === 'drain' ? R(i, 4) * 6.28 : 0), ix: dx / L, iz: dz / L, v: Math.floor(R(i, 5) * 12), u, s: (0.75 + R(i, 6) * 0.5) * (r.kind === 'rubbish' ? 1.3 : 1) })
    }
    return p
  }
  private ground(s: Simulation, x: number, z: number) { return s.w.h(x, z) + (s.w.real ? 0.08 : 0.19) }

  update(s: Simulation, cam: THREE.PerspectiveCamera, fr: THREE.Frustum, dt: number, zoom: number, cars: Pool[][], locals: Pool[][]) {
    if (this.of !== s) { this.of = s; this.live.clear(); this.gone = []; this.scars = [] } if (!s.desk.reports.length && !s.desk.boosts.length && !this.gone.length && !this.scars.length) return
    this.fr = fr; this.cam.copy(cam.position); this.sc = s.w.scale; this.near = 60 * zoom; this.far = (1300 * zoom) / this.sc; const g = s.event || s.office.result ? 0 : (Math.min(dt, 0.1) * s.speed) / 2.4 /* days */
    for (const q of this.live.values()) q.seen = false
    for (const r of s.desk.reports) {
      const spot = s.desk.place(r); if (spot < 0) continue; let q = this.live.get(r.id); const T = jobDays(r)
      if (!q) { q = { kind: r.kind, id: r.id, plan: this.plan(s, r, spot), clock: r.left ? T - r.left : 0, total: T, out: r.left ? 1 : 0, seen: true, amount: r.left ? 1 : 0 }; this.live.set(r.id, q) }
      q.seen = true; if (!r.left && (q.plan.sev !== r.sev || q.plan.roadV !== s.w.roadV)) q.plan = this.plan(s, r, spot); q.amount = Math.min(1, q.amount + g * 0.8)
      if (r.left) { q.out = 1; q.total = T; const rest = Math.max(0.02, r.left - s.dayPart); q.clock = Math.min(T, q.clock + (g * (T - q.clock)) / rest) } else if (q.out) { q.out = 0; q.clock = 0; q.amount = 0; this.gone.push({ kind: q.kind, plan: q.plan, t: 0 }) }
      this.draw(s, q, cars, locals)
    }
    // finished or given up on: a crew that was there drives off, and mended streets stay darker for a while
    for (const q of this.live.values()) if (!q.seen) { this.live.delete(q.id); if (q.out) { this.gone.push({ kind: q.kind, plan: q.plan, t: 0 }); if (q.kind === 'road') for (const o of q.plan.things) this.scars.push({ x: o.x, y: o.y, z: o.z, h: o.h, s: o.s, left: 40 }) } }
    this.gone = this.gone.filter((v) => { v.t += g / 3; if (v.t >= 1) return false; const p = v.plan, a = this.front(p, v.kind, 1), end = p.way.length - 0.05, u = a + (end - a) * v.t * v.t * (2 - v.t); this.car(s, v.kind, p, u, 1 - ease(v.t * 5), Math.min(1, (1 - v.t) * 6), cars); return true })
    this.scars = this.scars.filter((c) => { c.left -= g; if (c.left <= 0) return false; this.put('patch', 0, c.x, c.y - 0.02, c.z, c.h, c.s * Math.min(1, c.left)); return true })
    for (const b of s.desk.boosts) if (b.kind && b.spot !== undefined && b.spot >= 0) this.stay(s, b.kind, b.spot, b.until - s.day)
  }
  /** Where the vehicle stands when a share `p` of the work is done. */
  private front(p: Plan, k: Kind, done: number) { const first = p.at + 0.06, last = p.things[p.things.length - 1]?.u ?? first; return TEAM[k].roll ? first + Math.max(0, last - 0.42 - first) * done : first }
  private car(s: Simulation, k: Kind, p: Plan, u: number, park: number, size: number, cars: Pool[][]) {
    const c = p.way[Math.max(0, Math.min(p.way.length - 1, Math.floor(u)))][0], half = ROADS[s.w.road[c]]?.half ?? 5, wide = half > 7 ? 0.62 : 0.5, o = this.on(s, p, u, wide + (1 - wide) * park, 0.25 * park), l = this.lod(o[0], o[1], o[2], 8); if (l < 0) return
    const t = TEAM[k].car; (t < 0 ? this.truck[l] : cars[t][l]).push(o[0], o[1], o[2], o[3], 0.3, 999, 0xffffff, size * this.sc)
  }
  /** Stuff that remains for the month a crew's help lasts. */
  private stay(s: Simulation, k: Kind, spot: number, days: number) {
    if (k !== 'rubbish' && k !== 'crime' && k !== 'sick') return; const { way, at } = this.route(s.w, spot, 0), p: Plan = { spot, sev: 1, roadV: 0, way, at, things: [], hands: 0 }, o = this.on(s, p, at + 0.55, 1, k === 'rubbish' ? 1 : 2.4), z = Math.min(1, days)
    this.put(k === 'rubbish' ? 'bins' : 'tent', k === 'crime' ? 1 : 0, o[0], this.ground(s, o[0], o[2]), o[2], o[3] - Math.PI / 2, z)
  }

  private draw(s: Simulation, q: Scene, cars: Pool[][], locals: Pool[][]) {
    const { plan: p, kind: k } = q, t = TEAM[k], n = p.things.length, W = p.hands, sc = this.sc, came = q.out ? sat(q.clock / TRAVEL) : 0, start = TRAVEL + 0.15, end = q.total - HOME, done = q.out ? sat((q.clock - start) / (end - start)) : 0, back = q.out ? sat((q.clock - end) / HOME) : 0, wet = k === 'flood'
    const o0 = p.things[0]; if (!o0 || this.lod(o0.x, o0.y, o0.z, 60 * sc) < 0) return
    if (q.out) this.car(s, k, p, came < 1 ? (p.at + 0.06) * (1 - (1 - came) ** 1.7) : this.front(p, k, done), ease((came - 0.75) * 4), Math.min(1, came * 8 + 0.02), cars)
    // each worker takes every W-th thing, one after the other
    const rounds = Math.ceil(n / W), busy = t.roll, at = done * rounds, fix = (i: number) => (busy ? sat((at - Math.floor(i / W) - 0.3) / 0.62) : sat(done * n * 1.05 - i))
    p.things.forEach((a, i) => {
      const left = (1 - fix(i)) * Math.min(1, q.amount * 1.6 - (i / n) * 0.6), y = a.y
      if (k === 'rubbish') { if (i % 2) this.put('litter', a.v, a.x, y, a.z, a.h, left > 0.03 ? a.s * (0.5 + 0.5 * left) * Math.min(1, left * 4) : 0); else this.put('heap', a.v, a.x, y, a.z, a.h, a.s * Math.cbrt(Math.max(0, left))) }
      else if (k === 'road') { const f = fix(i); if (f < 1) this.put('hole', a.v, a.x, y, a.z, a.h, a.s * Math.min(1, left * 3)); if (f > 0) this.put('patch', 0, a.x, y + 0.02, a.z, a.h, a.s * ease(f)); if (q.out && came === 1 && f < 1 && back === 0) for (const e of [-1, 1]) this.put('cone', 0, a.x + Math.sin(a.h) * 2.4 * e * sc, y, a.z + Math.cos(a.h) * 2.4 * e * sc, 0) }
      else if (k === 'drain') this.put('silt', a.v, a.x, y, a.z, a.h, a.s * Math.cbrt(Math.max(0, left)))
      else if (k === 'crime') { this.put('break', a.v, a.x, y, a.z, a.h, left > 0.02 ? Math.min(1, left * 3) : 0); if (left > 0.3) for (let e = 0; e < 3; e++) { const d = (e - 1) * 1.1; this.local(locals, a, a.x + a.ix * 2.2 * sc + Math.sin(a.h) * d * sc, a.z + a.iz * 2.2 * sc + Math.cos(a.h) * d * sc, Math.atan2(-a.ix, -a.iz), i * 3 + e) } }
      else if (k === 'sick') { if (left > 0.05) this.local(locals, a, a.x, a.z, a.h + (i % 3 === 0 ? 2.6 : i % 3 === 1 ? 0.2 : -0.5), i, Math.min(1, left * 4)) }
      else if (wet) { const f = s.flood.d[p.way[Math.min(p.way.length - 1, Math.floor(a.u))][0]]; this.put('litter', a.v, a.x + a.ix * 2 * sc, y + f, a.z + a.iz * 2 * sc, a.h + a.u, left * 0.8) }
    })
    if (!q.out || came < 1) return
    // where the crew gets off and on again
    const f = this.front(p, k, done), e0 = this.on(s, p, Math.max(0, f - 0.14), 1, 1.3), ex = e0[0], ez = e0[2], eh = e0[3], shown = ease((q.clock - TRAVEL) * 6) * (1 - ease((back - 0.85) * 7)); if (shown < 0.05) return
    if (!busy) { // these stay by their post while people are helped
      if (k !== 'sick' || n) { const u = p.at + 0.55, o = this.on(s, p, u, 1, wet ? -0.4 : 2.4), x = o[0], z = o[2], h = o[3], y = this.ground(s, x, z), up = ease((q.clock - TRAVEL) * 2.5) * (wet ? 1 - ease(back * 1.3) : 1); this.put(wet ? 'pump' : 'tent', k === 'crime' ? 1 : 0, x, y, z, wet ? h : h - Math.PI / 2, up); if (wet) this.put('pump', 0, x - Math.sin(h) * 5 * sc, y, z - Math.cos(h) * 5 * sc, h, up) }
      for (let i = 0; i < W; i++) { const beat = q.clock * 0.55 + i / W, leg = beat % 1, dir = Math.floor(beat) % 2 ? 1 : -1, a = -4 * dir + 8 * dir * sat(leg * 1.6), move = k !== 'sick' && leg < 0.62, sn = Math.sin(eh), cs = Math.cos(eh), side = (i - 1) * 0.9, tx = ex + sn * (7 + a) * sc + cs * side * sc, tz = ez + cs * (7 + a) * sc - sn * side * sc, x = k === 'sick' ? p.things[Math.min(n - 1, Math.floor(done * n) + i)].x + p.things[0].ix * 0.9 * sc : tx, z = k === 'sick' ? p.things[Math.min(n - 1, Math.floor(done * n) + i)].z + p.things[0].iz * 0.9 * sc : tz, gx = x + (ex - x) * ease(back), gz = z + (ez - z) * ease(back)
        this.man(this.hands[t.hand], gx, this.ground(s, gx, gz), gz, back > 0 ? Math.atan2(ex - x, ez - z) : move ? eh + (dir > 0 ? 0 : Math.PI) : k === 'sick' ? Math.atan2(-p.things[0].ix, -p.things[0].iz) : eh + Math.PI / 2, i * 0.31 + 0.1, back > 0 || move ? 1.4 : k === 'sick' || wet ? -1 : 0, 0xffffff, shown) }
      return
    }
    for (let i = 0; i < W && i < n; i++) {
      const last = Math.floor((n - 1 - i) / W), r = Math.min(last, Math.floor(at)), a = p.things[r * W + i], b = r ? p.things[(r - 1) * W + i] : null, stand = (v: Thing): [number, number] => { const d = 1.75 * v.s * sc; return [v.x + v.ix * d, v.z + v.iz * d] }, to = stand(a), from = b ? stand(b) : [ex, ez], c = Math.min(1, at - r), go = sat(c / 0.3), idle = c >= 0.95 || back > 0
      let x = from[0] + (to[0] - from[0]) * go, z = from[1] + (to[1] - from[1]) * go, h = go < 1 ? Math.atan2(to[0] - from[0], to[1] - from[1]) : Math.atan2(a.x - x, a.z - z), pace = go < 1 ? 1.6 : -1; if (idle) pace = 0
      if (back > 0) { h = Math.atan2(ex - x, ez - z); x += (ex - x) * ease(back); z += (ez - z) * ease(back); pace = 1.6 }
      const seed = i * 0.23 + 0.07, y = this.ground(s, x, z); this.man(this.hands[t.hand], x, y, z, h, seed, pace, 0xffffff, shown); this.put(t.tool, 0, x, y, z, h + (pace < 0 ? Math.sin(q.clock * 2.4 * 5.5 + i * 2) * 0.4 : 0), shown)
    }
  }
  private local(P: Pool[][], a: Thing, x: number, z: number, h: number, i: number, s = 1) { const e = hash2(i, a.v, 9), k = [0, 1, 4, 5, 7][Math.floor(e * 5)]; this.man(P[k], x, a.y, z, h, e, 0, [0xd8c8b0, 0x8a3a3a, 0x3a5a8a, 0xe8e4da, 0x4a7a5a, 0xc98a3a][i % 6], s * 0.95) }
  flush() { for (const a of Object.values(this.kit)) for (const v of a) for (const p of v) p.flush(); for (const a of this.hands) for (const p of a) p.flush(); for (const p of this.truck) p.flush() }
  shadows(on: boolean) { for (const m of this.group.children) (m as THREE.Mesh).castShadow = on }
}
