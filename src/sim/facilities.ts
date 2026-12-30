import { N, NN, Terrain, idx, inside } from '../core/constants'
import { msg } from '../core/lang'
import { DEFS, type BDef, type Cover } from '../world/catalog'
import type { Simulation } from './simulation'

/** A public building a department wants to put up: where, what it does for people, and who has to make way. */
export interface Site {
  id: number; def: string; x: number; z: number; rot: number; place: string; /** kelurahan it was asked for, '' for anywhere */ ward: string; asked: boolean
  cost: number; gain: string; /** small buildings on the plot, and the people living and working there */ clear: number; moved: number; jobs: number
}
export interface SitesSave { open: Site[]; rest: [string, number, number, number][]; next: number }
/** What the departments can propose. Landmarks are not theirs to repeat. */
export const FACILITIES = ['puskesmas', 'hospital', 'school', 'university', 'police', 'fire', 'waste', 'park', 'pasar', 'musholla', 'pump', 'pond', 'powerplant', 'waterplant']
const SMALL: Record<Cover, string[]> = { health: ['puskesmas'], education: ['school'], police: ['police'], fire: ['fire'], park: ['park'], waste: ['waste'], faith: ['musholla', 'pasar'] }, BIG: Partial<Record<Cover, string>> = { health: 'hospital', education: 'university' }
const WEIGHT: Record<Cover, number> = { health: 1, education: 1, police: 1, fire: 0.8, park: 0.9, waste: 0.7, faith: 0.35 }
const MAX_OPEN = 4, MAX_ALL = 8, REST = 45, EVERY = 6, FIRST_ID = 1e6
/** Fewest residents a building has to help before a department asks for it. */
const WORTH = 60
const reach = (d: BDef) => d.cover?.[0]?.r ?? (d.id === 'pump' ? 7 : 0)
const flood = (def: string) => def === 'pump' || def === 'pond'

/** Finds plots for public buildings and puts up the ones the governor signs. Campaign only. */
export class Facilities {
  open: Site[] = []; private rest: [string, number, number, number][] = []; private next = 0; private id = FIRST_ID; private s: Simulation
  constructor(s: Simulation) { this.s = s }

  daily() {
    const s = this.s; this.rest = this.rest.filter((r) => r[3] > s.day)
    this.open = this.open.filter((p) => { const f = this.plot(DEFS[p.def], p.x, p.z, p.rot); if (!f) return false; this.price(p, f); return true })
    if (s.day >= this.next) { this.next = s.day + EVERY; this.propose() }
  }
  begin() { this.propose(); this.propose() }
  /** Kinds of service the current mission still lacks. */
  get wanted(): Cover[] { const s = this.s, m = s.missions[s.mission]; return m ? m.goals.flatMap((g) => (g.cover && g.now(s) < g.target ? [g.cover] : [])) : [] }
  needed(def: string, wanted = this.wanted) { return !!DEFS[def].cover?.some((c) => wanted.includes(c.kind)) }

  /** Shortages first, then what the mission lacks, then whatever reaches too few people. */
  private propose() {
    const s = this.s, st = s.stats, on = (def: string) => this.open.some((p) => p.def === def) || this.rising(def), wanted = this.wanted, first: string[] = [], pick = (c: Cover) => { const big = BIG[c]; if (big && !s.locked(DEFS[big]) && !on(big) && s.money > DEFS[big].cost * 1.6 && Math.random() < 0.35) return big; const L = SMALL[c]; return L[(Math.random() * L.length) | 0] }
    if (st.power[0] < st.power[1] * 1.03) first.push('powerplant'); if (st.water[0] < st.water[1] * 1.03) first.push('waterplant')
    for (const c of wanted) if (!this.open.some((p) => DEFS[p.def].cover?.[0]?.kind === c)) first.push(pick(c))
    const rest = [...(Object.keys(SMALL) as Cover[]).map((c) => [(1 - st.cov[c]) * WEIGHT[c] * (0.5 + Math.random()), pick(c)] as const), [0.6 * Math.random(), Math.random() < 0.6 ? 'pump' : 'pond'] as const].sort((a, b) => b[0] - a[0]).map((a) => a[1]), urgent = first.filter((d) => !on(d) || this.needed(d, wanted))
    if (this.open.filter((p) => !p.asked).length >= MAX_OPEN) { const drop = this.open.find((p) => !p.asked && !this.needed(p.def, wanted)); if (!urgent.length || !drop) return; this.open = this.open.filter((p) => p !== drop) }
    for (const def of [...urgent, ...rest.filter((d) => !on(d))].slice(0, 5)) { const p = this.plan(def, ''); if (p) { this.open.push(p); if (s.day > 0) s.note('info', msg('New proposal: {0}.', msg('{0} in {1}', DEFS[def].name, p.place)), [p.x, p.z]); return } }
  }
  private rising(def: string) { for (const id of this.s.building) if (this.s.w.buildings.get(id)?.def === def) return true; return false }

  // ---- the governor's answers; each returns an error string or '' ----
  /** Ask for a building, in one kelurahan or wherever it helps most. */
  ask(def: string, ward: string): string {
    const d = DEFS[def]; if (this.s.locked(d)) return msg('Unlocks at {0} residents', '#' + d.unlock); if (this.open.some((p) => p.def === def && (ward ? p.place === ward : !p.ward))) return 'That is already on the table'
    if (this.open.length >= MAX_ALL) return 'Decide on some of the proposals first'; const p = this.plan(def, ward); if (!p) return ward ? 'No plot there where it would help enough' : 'No plot where it would help enough'; p.asked = true; this.open.push(p); return ''
  }
  /** Turn a plot down and look at another one for the same building. */
  other(id: number): string {
    const p = this.open.find((q) => q.id === id); if (!p) return 'That proposal is no longer possible'; const no = this.no(p); this.rest.push(no); const q = this.plan(p.def, p.ward)
    if (!q) { this.rest = this.rest.filter((r) => r !== no); return 'No other plot fits' } this.open = this.open.map((o) => (o === p ? { ...q, id, asked: p.asked } : o)); return ''
  }
  reject(id: number) { const p = this.open.find((q) => q.id === id); if (!p) return; this.rest.push(this.no(p)); this.open = this.open.filter((q) => q !== p) }
  approve(id: number): string {
    const s = this.s, p = this.open.find((q) => q.id === id), f = p && this.plot(DEFS[p.def], p.x, p.z, p.rot); if (!p || !f) { this.open = this.open.filter((q) => q !== p); return 'That proposal is no longer possible' }
    this.price(p, f); if (!s.spend(p.cost)) return 'Not enough money'; s.evict(f); s.w.add(p.def, p.x, p.z, p.rot); this.open = this.open.filter((q) => q !== p && !!this.plot(DEFS[q.def], q.x, q.z, q.rot)); return ''
  }
  private no(p: Site): [string, number, number, number] { return [p.def, p.x, p.z, this.s.day + REST] }

  // ---- finding a plot ----
  /** Whether a small building may be bought out for a public one. Named places stay. */
  private small(id: number) { const w = this.s.w, b = w.buildings.get(id)!, d = DEFS[b.def]; return d.cat === 'grown' && d.w === 1 && b.prog >= 1 && !(b.fire > 0) && !(b.src && w.real?.titles.get(b.src)) }
  private bare(i: number) { const w = this.s.w; return w.terrain[i] === Terrain.Land && !w.road[i] && !w.rail[i] && !w.real?.busy[i] && !(w.real?.green[i] && !w.mod[i]) && !this.s.works.reserved(i) && (!w.bld[i] || this.small(w.bld[i])) }
  /** Buildings that would have to go, or null when the plot cannot be used. */
  private plot(d: BDef, x: number, z: number, rot: number): number[] | null { const w = this.s.w, [a, h] = w.size(d, rot), ids = new Set<number>(); for (let k = 0; k < h; k++) for (let j = 0; j < a; j++) { if (!inside(x + j, z + k)) return null; const i = idx(x + j, z + k); if (!this.bare(i)) return null; if (w.bld[i]) ids.add(w.bld[i]) } return [...ids] }
  private price(p: Site, ids: number[]) { let moved = 0, jobs = 0; for (const id of ids) { const b = this.s.w.buildings.get(id)!; moved += b.pop; jobs += b.jobs } p.clear = ids.length; p.moved = Math.round(moved); p.jobs = Math.round(jobs); p.cost = Math.round(DEFS[p.def].cost + ids.length * 4 + (moved + jobs) * 0.15) }
  /** Reach of a service, counting buildings still going up. */
  private field(kind: Cover) { const s = this.s, F = s.cover[kind].slice(); for (const id of s.building) { const b = s.w.buildings.get(id), c = b && DEFS[b.def].cover?.find((q) => q.kind === kind); if (!b || !c) continue; const [a, h] = s.w.size(DEFS[b.def], b.rot); this.spread(b.x + a / 2 - 0.5, b.z + h / 2 - 0.5, c.r, (i, q) => { F[i] = 1 - (1 - F[i]) * (1 - c.s * q) }) } return F }
  private spread(cx: number, cz: number, R: number, f: (i: number, q: number) => void) { for (let z = Math.max(0, Math.ceil(cz - R)); z <= Math.min(N - 1, cz + R); z++) for (let x = Math.max(0, Math.ceil(cx - R)); x <= Math.min(N - 1, cx + R); x++) { const q = Math.hypot(x - cx, z - cz) / R; if (q < 1) f(idx(x, z), Math.min(1, (1 - q) * 2.2)) } }

  private plan(def: string, ward: string): Site | null {
    const s = this.s, w = s.w, d = DEFS[def], c = flood(def) ? undefined : d.cover?.[0], R = reach(d), pop = new Float32Array(NN), g = new Float32Array(NN), use = new Float32Array(NN); for (const b of w.buildings.values()) { const i = idx(b.x, b.z); pop[i] += b.pop; use[i] += b.pop + b.jobs * 2 }
    // what is missing around each cell: people without the service, or people on ground that floods
    const F = c && this.field(c.kind), name = (i: number) => w.placeName(i)
    if (F) for (let i = 0; i < NN; i++) g[i] = pop[i] * (1 - Math.min(1, F[i] * 1.25)); else if (flood(def)) { const a = s.works.danger(); for (let i = 0; i < NN; i++) g[i] = a[i] > 0.3 ? pop[i] * Math.min(1, a[i]) : 0; for (const b of w.buildings.values()) if (flood(b.def)) this.spread(b.x, b.z, 7, (i) => { g[i] *= 0.2 }) }
    if (ward) for (let i = 0; i < NN; i++) if (g[i] && name(i) !== ward) g[i] *= 0.25
    const free = new Uint8Array(NN); for (let i = 0; i < NN; i++) free[i] = this.bare(i) ? 1 : 0
    const no = this.rest.filter((r) => r[0] === def), step = R > 11 ? 2 : 1, disc: [number, number, number][] = []; for (let b = -R; b <= R; b += step) for (let a = -R; a <= R; a += step) { const q = Math.hypot(a, b) / R; if (q < 1) disc.push([a, b, Math.min(1, (1 - q) * 2.2) * step * step]) }
    const dirty = d.pollution ?? 0; let best: { x: number; z: number; rot: number } | null = null, top = -1e9
    for (const turn of d.w === d.h ? [0] : [0, 1]) { const [fw, fh] = w.size(d, turn)
      for (let z = 0; z + fh <= N; z++) for (let x = 0; x + fw <= N; x++) {
        let ok = true, out = 0; for (let k = 0; k < fh && ok; k++) for (let j = 0; j < fw; j++) { const i = idx(x + j, z + k); if (!free[i]) { ok = false; break } out += use[i] } if (!ok) continue
        const cx = x + (fw >> 1), cz = z + (fh >> 1); if (ward && name(idx(cx, cz)) !== ward) continue; if (no.some((r) => Math.hypot(r[1] - x, r[2] - z) < Math.max(4, R * 0.5))) continue
        const face = w.roadNear(x, z, fw, fh); if (face < 0 && def !== 'pond') continue; if (d.w !== d.h && (face & 1) !== turn) continue
        let v = 0; for (const [a, b, q] of disc) if (inside(cx + a, cz + b)) v += g[idx(cx + a, cz + b)] * q; v -= out * 4
        if (dirty) for (let b = -4; b <= 4; b += 2) for (let a = -4; a <= 4; a += 2) if (inside(cx + a, cz + b)) v -= pop[idx(cx + a, cz + b)] * dirty * 0.5
        if (v > top) { top = v; best = { x, z, rot: Math.max(0, face) } }
      } }
    if (!best) return null; const { x, z, rot } = best, [fw, fh] = w.size(d, rot), ids = this.plot(d, x, z, rot); if (!ids) return null; let n = 0
    if (F && c) this.spread(x + fw / 2 - 0.5, z + fh / 2 - 0.5, c.r, (i, q) => { n += pop[i] * (Math.min(1, (1 - (1 - F[i]) * (1 - c.s * q)) * 1.25) - Math.min(1, F[i] * 1.25)) }); else if (R || def === 'pond') this.spread(x, z, R || 6, (i) => { n += g[i] })
    if ((c || flood(def)) && n < WORTH) return null
    const gain = def === 'powerplant' ? msg('{0} MW more. The city uses {1} of the {2} MW it has', -d.power!, '#' + Math.round(s.stats.power[1]), '#' + Math.round(s.stats.power[0])) : def === 'waterplant' ? msg('{0} ML of clean water a day more. The city uses {1} of {2}', -d.water!, '#' + Math.round(s.stats.water[1]), '#' + Math.round(s.stats.water[0])) : msg(flood(def) ? 'Keeps water away from about {0} residents on low ground' : 'Reaches about {0} more residents', '#' + Math.round(n / 10) * 10)
    const p: Site = { id: this.id++, def, x, z, rot, place: name(idx(x + (fw >> 1), z + (fh >> 1))), ward, asked: false, cost: 0, gain, clear: 0, moved: 0, jobs: 0 }; this.price(p, ids); return p
  }
  save(): SitesSave { return { open: this.open.map((p) => ({ ...p })), rest: this.rest.map((r) => [...r]), next: this.next } }
  load(d: SitesSave) { this.open = d.open; this.rest = d.rest; this.next = d.next; this.id = 1 + Math.max(FIRST_ID, ...d.open.map((p) => p.id)) }
}
