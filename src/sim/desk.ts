import { CELL, DX, DZ, HALF, N, NN, Road, idx, inside } from '../core/constants'
import { msg } from '../core/lang'
import { clamp } from '../core/rng'
import { DEFS, type Cover } from '../world/catalog'
import type { Ward } from './govern'
import type { Simulation } from './simulation'

export type Kind = 'flood' | 'road' | 'drain' | 'rubbish' | 'crime' | 'sick'
/** What people report. `press` is how likely a kelurahan is to complain of it, 0 for not at all. */
export const KINDS: Record<Kind, { title: string; text: string; days: number; cost: number; cover?: Cover; press: (w: Ward, wetNow: boolean) => number }> = {
  flood: { title: 'Water in the houses', text: 'Streets are under water. A crew brings mobile pumps and clears the drains.', days: 7, cost: 8, press: (_, wet) => (wet ? 3 : 0) },
  road: { title: 'Potholes', text: 'Broken roads slow traffic and anger everyone who uses them.', days: 10, cost: 10, press: (w) => clamp((0.68 - w.road) * 3, 0, 1) },
  drain: { title: 'Blocked drains', text: 'Drains are full of silt. The next heavy rain will stay in the streets.', days: 10, cost: 9, press: (w) => clamp((0.68 - w.drain) * 3, 0, 1) },
  rubbish: { title: 'Rubbish on the corner', text: 'Nobody has collected it for days. A crew clears it and keeps the round going for a month.', days: 6, cost: 5, cover: 'waste', press: (w) => (1 - w.waste) * 0.6 },
  crime: { title: 'Break-ins at night', text: 'People ask for patrols. A crew sets up a post that stays for a month.', days: 9, cost: 6, cover: 'police', press: (w) => (1 - w.police) * 0.6 },
  sick: { title: 'Fever and diarrhoea', text: 'Too many are ill and care is far away. A mobile clinic stays for a month.', days: 8, cost: 7, cover: 'health', press: (w) => (1 - w.health) * 0.5 + (w.wet > 3 ? 0.4 : 0) },
}
/** `sev` runs 1 to 3; `left` is the days of work remaining, 0 while no crew is there; `since` is the day it last got worse. */
export interface Report { id: number; kind: Kind; ward: string; sev: number; since: number; left: number; /** street cell where it is; saves from before places were kept have none */ spot?: number }
export interface DeskSave { road: number[]; drain: number[]; names: string[]; reports: Report[]; crews: number; boosts: { ward: string; cover: Cover; until: number; kind?: Kind; spot?: number }[]; rest: [string, number][]; next: number }
export const CREWS = 2, MAX_CREWS = 5, HIRE = 60, WAGE = 0.8
/** Days without a crew before a report gets worse, and the most that can be open. */
const PATIENCE = 12, MAX_OPEN = 8
/** How well something works at a given condition: full from 80% up. */
const works = (c: number) => clamp(0.6 + 0.5 * c, 0.6, 1)
/** Days a crew needs to drive to a report before work starts. */
export const TRAVEL = 2
export const jobDays = (r: Report) => TRAVEL + KINDS[r.kind].days + (r.sev - 1) * 3
export const jobCost = (r: Report) => KINDS[r.kind].cost * r.sev

/** The governor's desk: wear of roads and drains, reports from the kelurahan, and the few crews that answer them. Campaign only. */
export class Desk {
  /** condition of streets and drains by kelurahan, 0..1 */
  road: Float32Array; drain: Float32Array; reports: Report[] = []; crews = CREWS; boosts: DeskSave['boosts'] = []; private rest = new Map<string, number>(); private next = 3; private id = 1
  private s: Simulation; private names: string[]
  constructor(s: Simulation, names: string[], active: boolean) {
    this.s = s; this.names = names; const start = (n: string, k: number) => { if (!active) return 1; let h = k; for (const c of n) h = (h * 31 + c.charCodeAt(0)) % 9973; return 0.55 + (h / 9973) * 0.4 }
    this.road = Float32Array.from(names, (n) => start(n, 7)); this.drain = Float32Array.from(names, (n) => start(n, 91))
  }
  get busy() { return this.reports.filter((r) => r.left > 0).length }
  get wages() { return (this.crews - CREWS) * WAGE }
  crewAt(ward: string, kind: Kind) { return this.reports.some((r) => r.ward === ward && r.kind === kind && r.left > 0) }
  boosted(ward: string, cover: Cover) { return this.boosts.some((b) => b.ward === ward && b.cover === cover) }
  /** What open reports and bad roads take off the happiness of homes in a kelurahan. */
  gloom(k: number) { let g = Math.max(0, 0.75 - this.road[k]) * 0.08, r = 0; for (const q of this.reports) if (q.ward === this.names[k] && !q.left) r += q.sev * 0.02; g += Math.min(0.08, r); return g }
  drainage(k: number) { return works(this.drain[k]) * (this.crewAt(this.names[k], 'flood') ? 3 : 1) }
  /** Speed the surface allows: full from 80% up, and much worse below. */
  roughness(k: number) { return clamp(0.4 + 0.75 * this.road[k], 0.5, 1) }
  /** Pumps wear with the drains they serve. */
  get pumps() { let n = 0; for (const v of this.drain) n += works(v); return n / Math.max(1, this.drain.length) }

  daily(placeOf: Uint8Array, wetNow: (ward: string) => boolean) {
    const s = this.s, day = s.day, load = new Float32Array(this.names.length), cells = new Float32Array(this.names.length)
    for (let i = 0; i < NN; i++) if (s.w.road[i]) { load[placeOf[i]] += s.traffic.density[i]; cells[placeOf[i]]++ }
    // roads and drains settle where the repair budget can hold them; traffic and standing water pull them down
    this.names.forEach((n, k) => { const to = 0.86 * s.grade.works, wet = wetNow(n) ? 1 : 0; this.road[k] = clamp(this.road[k] + (to - clamp((load[k] / Math.max(1, cells[k])) * 0.5, 0, 0.2) - this.road[k]) * 0.02 - wet * 0.012, 0.1, 1); this.drain[k] = clamp(this.drain[k] + (to - 0.04 - (1 - s.fx.waste * s.grade.waste) * 0.1 - this.drain[k]) * 0.02 - wet * 0.015, 0.1, 1) })
    this.boosts = this.boosts.filter((b) => b.until > day)
    for (const r of [...this.reports]) {
      if (r.left) { if (--r.left === 0) this.finish(r); continue }
      if (r.kind === 'flood' && !wetNow(r.ward)) { this.close(r, 6); continue }
      if (day - r.since < PATIENCE) continue; r.since = day
      if (r.sev < 3) { r.sev++; if (r.sev === 3) s.note('bad', msg('{0}: “{1}” has been ignored for weeks.', r.ward, KINDS[r.kind].title), this.at(r)) }
      else { this.close(r, 25); this.cheer(r.ward, -0.08); s.mood(-0.006); s.office.favour(-0.015); s.note('bad', msg('{0} has given up waiting for the city: “{1}”.', r.ward, KINDS[r.kind].title), this.at(r)) }
    }
    // water is reported the day it comes; everything else arrives one by one
    for (const w of s.wards) if (wetNow(w.name) && this.reports.filter((r) => r.kind === 'flood').length < 3) this.open('flood', w.name)
    if (day >= this.next) { this.next = day + 4 + Math.floor(Math.random() * 3); this.draw(wetNow) }
  }
  /** Where a report is, in cells; between two when the street runs there. */
  at(r: Report): [number, number] | undefined { const c = this.place(r); if (c < 0) { const k = this.s.wards.find((q) => q.name === r.ward); return k && [k.x, k.z] } const [x, z] = this.s.w.node(c); return [(x + HALF) / CELL - 0.5, (z + HALF) / CELL - 0.5] }
  /** Street the report is about: a quiet one with homes or shops on it, in the open rather than under towers, or the deepest water. −1 when the kelurahan has none. */
  place(r: Report): number {
    const w = this.s.w, ok = (c: number) => { const x = c % N, z = (c / N) | 0; if (!w.road[c] || w.road[c] > Road.Arterial || w.rail[c] || !w.through(w.mask(x, z))) return false; const [X, Z] = w.node(c); return Math.max(Math.abs(X), Math.abs(Z)) < HALF - 60 && !(w.real && (w.real.ramp[c] || w.section(c)[2] > 0.5)) }
    if (r.spot !== undefined && (r.spot < 0 || w.road[r.spot])) return r.spot
    let rough = -1; const L: [number, number][] = []; for (let c = 0; c < NN; c++) {
      if (!w.road[c] || w.placeName(c) !== r.ward) continue; if (!ok(c)) { if (w.road[c] <= Road.Arterial && !(w.real && w.real.ramp[c])) rough = c; continue } const x = c % N, z = (c / N) | 0; let near = 0; for (let d = 0; d < 4; d++) if (inside(x + DX[d], z + DZ[d]) && w.bld[idx(x + DX[d], z + DZ[d])]) near++
      let tall = 0; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const u = inside(x + a, z + b) && w.buildings.get(w.bld[idx(x + a, z + b)]); if (u) tall += DEFS[u.def].height; if (inside(x + a, z + b) && w.terrain[idx(x + a, z + b)] && r.kind !== 'flood') tall += 60 }
      let v = near * 0.6 - Math.min(3, tall / 160) + Math.random() - (w.road[c] - 1) * 1.2 + (r.kind === 'flood' ? this.s.flood.d[c] * 20 : 0); for (const q of [...this.reports, ...this.boosts]) if (q !== r && q.spot !== undefined && Math.abs((q.spot % N) - x) + Math.abs(((q.spot / N) | 0) - z) < 5) v -= 5
      L.push([v, c])
    }
    // the governor should be able to see it from one of the four usual sides
    L.sort((a, b) => b[0] - a[0]); const seen = L.slice(0, 40).find(([, c]) => [1, 3, 5, 7].some((q) => w.hidden(...w.node(c), (q * Math.PI) / 4, 0.62) === 0))
    return (r.spot = seen?.[1] ?? L[0]?.[1] ?? rough)
  }
  private open(kind: Kind, ward: string) {
    if (this.reports.length >= MAX_OPEN || (this.rest.get(kind + ward) ?? 0) > this.s.day || this.reports.some((r) => r.kind === kind && r.ward === ward)) return
    const r: Report = { id: this.id++, kind, ward, sev: 1, since: this.s.day, left: 0 }; this.reports.push(r); this.s.note('warn', msg('Report from {0}: {1}.', ward, KINDS[kind].title), this.at(r))
  }
  private draw(wetNow: (ward: string) => boolean) {
    const L: [Kind, string, number][] = []; let sum = 0
    for (const w of this.s.wards) for (const k of Object.keys(KINDS) as Kind[]) { if (k === 'flood' || (this.rest.get(k + w.name) ?? 0) > this.s.day || this.reports.some((r) => r.kind === k && r.ward === w.name)) continue; const p = KINDS[k].press(w, wetNow(w.name)); if (p < 0.12) continue; const v = p * p * clamp(Math.sqrt(w.pop / 3000), 0.5, 1.5); L.push([k, w.name, v]); sum += v }
    // a city in good order writes fewer letters
    if (!L.length || Math.random() > sum / (this.s.wards.length * 0.25)) return; let q = Math.random() * sum; for (const [k, n, v] of L) if ((q -= v) <= 0) { this.open(k, n); return }
  }
  private close(r: Report, days: number) { this.reports = this.reports.filter((q) => q !== r); this.rest.set(r.kind + r.ward, this.s.day + days) }
  private cheer(ward: string, v: number) { const s = this.s; for (const b of s.w.buildings.values()) if (s.w.placeName(b.z * 128 + b.x) === ward) b.happy = clamp(b.happy + v, 0, 1) }
  private finish(r: Report) {
    const k = this.names.indexOf(r.ward), c = KINDS[r.kind].cover; this.close(r, c ? 40 : 15); if (r.kind === 'road') this.road[k] = 0.97; if (r.kind === 'drain') this.drain[k] = 0.97; if (r.kind === 'flood') this.drain[k] = Math.min(0.97, this.drain[k] + 0.2)
    if (c) this.boosts.push({ ward: r.ward, cover: c, until: this.s.day + 30, kind: r.kind, spot: r.spot }); this.cheer(r.ward, 0.05); this.s.note('good', msg('{0}: “{1}” dealt with.', r.ward, KINDS[r.kind].title), this.at(r))
  }
  /** Send a crew, or call it back. Returns an error string or ''. */
  send(id: number): string {
    const r = this.reports.find((q) => q.id === id); if (!r) return 'That report is closed'; if (r.left) { r.left = 0; r.since = this.s.day; return '' }
    if (this.busy >= this.crews) return 'Every crew is at work'; if (!this.s.spend(jobCost(r))) return 'Not enough money'; r.left = jobDays(r); return ''
  }
  /** Take on or let go an extra crew. */
  staff(n: 1 | -1): string {
    if (n > 0) { if (this.crews >= MAX_CREWS) return 'No more crews can be hired'; if (!this.s.spend(HIRE)) return 'Not enough money' } else { if (this.crews <= CREWS) return 'The first crews are permanent staff'; if (this.busy >= this.crews) return 'Every crew is at work' }
    this.crews += n; return ''
  }
  save(): DeskSave { return { road: [...this.road], drain: [...this.drain], names: [...this.names], reports: this.reports.map((r) => ({ ...r })), crews: this.crews, boosts: this.boosts.map((b) => ({ ...b })), rest: [...this.rest].filter(([, d]) => d > this.s.day), next: this.next } }
  load(d: DeskSave) { d.names.forEach((n, i) => { const k = this.names.indexOf(n); if (k >= 0) { this.road[k] = d.road[i]; this.drain[k] = d.drain[i] } }); this.reports = d.reports.map((r) => ({ ...r })); this.crews = d.crews; this.boosts = d.boosts; this.rest = new Map(d.rest); this.next = d.next; this.id = 1 + Math.max(0, ...this.reports.map((r) => r.id)) }
}
