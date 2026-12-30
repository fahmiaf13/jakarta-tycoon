import { msg } from '../core/lang'
import { clamp } from '../core/rng'
import type { AreaId } from '../world/areas'
import type { Ward } from './govern'
import type { Simulation } from './simulation'

/** Days in a term, days of campaigning before the vote, and the support at which the council loses patience, for how long; it leaves a new term alone at first. */
export const TERM = 300, SEASON = 60, FLOOR = 0.2, PATIENCE = 45, GRACE = 150
/** Happiness at which half of a kelurahan would vote for the governor. */
const HOPE: Record<AreaId, number> = { pusat: 0.655, selatan: 0.6, classic: 0.53 }, HOPE_GRID = 0.63, HOPE_MAX = 0.06
export interface Result { won: boolean; /** the vote, or the council before it came to one */ by: 'vote' | 'council'; share: number; term: number; wards: { name: string; vote: number }[] }
export interface OfficeSave { term: number; next: number; support: number; credit: number; raise: number; seasoned: boolean; low: number; grudge?: [string, number][] }

/** Public support, elections every term, and losing the job. Campaign only. */
export class Office {
  term = 1; next = TERM; support = 0.5; result: Result | null = null
  /** goodwill or anger over single decisions, which fades; what people have come to expect since; days below the floor */
  private credit = 0; private raise = 0; private seasoned = false; private low = 0; private s: Simulation; private hope: number
  /** anger in a kelurahan where people lost their homes to a public plan, which fades too */ private grudge = new Map<string, number>()
  constructor(s: Simulation) { this.s = s; this.hope = s.w.area === 'selatan' && !s.w.real ? HOPE_GRID : HOPE[s.w.area] }
  get daysLeft() { return Math.max(0, this.next - this.s.day) }
  favour(v: number) { this.credit = clamp(this.credit + v, -0.15, 0.15) }
  hurt(ward: string, v: number) { this.grudge.set(ward, Math.min(0.25, (this.grudge.get(ward) ?? 0) + v)) }
  /** Share of a kelurahan that would vote for the governor today. */
  vote(w: Pick<Ward, 'happy' | 'name'>) { return clamp(0.5 + (w.happy - this.hope - this.raise) * 3 + this.credit - (this.grudge.get(w.name) ?? 0) - (this.s.money < 0 ? 0.08 : 0), 0.03, 0.97) }
  private poll() { let v = 0, n = 0; for (const w of this.s.wards) { v += this.vote(w) * w.pop; n += w.pop } return n ? v / n : 0.5 }
  /** Opening figure for a new city, or for a save from before elections. */
  begin(fresh: boolean) { this.support = this.poll(); if (!fresh) { this.support = Math.max(0.45, this.support); this.next = this.s.day + TERM } }

  daily() {
    const s = this.s; this.credit *= 0.985; for (const [n, v] of this.grudge) if (v < 0.004) this.grudge.delete(n); else this.grudge.set(n, v * 0.985); this.support += (this.poll() - this.support) * 0.05
    if (this.support < FLOOR && this.daysLeft < TERM - GRACE) { this.low++; if (this.low === 1) s.note('bad', msg('The council is losing patience. Win back support within {0} days or lose your post.', PATIENCE)); if (this.low >= PATIENCE) { this.finish('council'); return } } else this.low = 0
    if (s.day >= this.next) { this.finish('vote'); return }
    if (this.daysLeft <= SEASON && !this.seasoned && !s.event) { s.onSeason(); this.seasoned = true; s.event = this.season() } else if (s.day % 50 === 0) s.note('info', msg('Poll: {0}% would vote for you. The election is in {1} days.', Math.round(this.support * 100), this.daysLeft))
  }
  private season(): NonNullable<Simulation['event']> {
    const lead = this.support >= 0.5
    return { title: 'Election season', body: msg('The election is in {0} days. The latest poll puts you at {1}%; you need 50%.', this.daysLeft, Math.round(this.support * 100)), choices: [
      { label: 'Hand out food parcels', effect: '−Rp 120 M · support up 5%, fading by election day', run: (s) => { s.money -= 120; this.favour(0.05) } },
      { label: 'Debate your rivals', effect: lead ? 'Support up 3%: people already like your record' : 'Support down 3%: your record is hard to defend', run: () => this.favour(lead ? 0.03 : -0.03) },
      { label: 'Let the work speak', effect: 'No effect', run: () => {} },
    ] }
  }
  private finish(by: Result['by']) {
    const won = by === 'vote' && this.support >= 0.5, wards = this.s.wards.map((w) => ({ name: w.name, vote: this.vote(w) })).sort((a, b) => b.vote - a.vote)
    this.result = { won, by, share: this.support, term: this.term, wards }
  }
  /** Begin the next term after a win. People get used to what they have, so the bar rises a little. */
  carryOn() { if (!this.result?.won) return; this.raise = Math.min(HOPE_MAX, this.raise + Math.max(0, this.s.stats.happy - this.hope - this.raise) * 0.3); this.result = null; this.term++; this.next = this.s.day + TERM; this.seasoned = false; this.low = 0 }
  save(): OfficeSave { return { term: this.term, next: this.next, support: this.support, credit: this.credit, raise: this.raise, seasoned: this.seasoned, low: this.low, grudge: [...this.grudge] } }
  load(d: OfficeSave) { this.term = d.term; this.next = d.next; this.support = d.support; this.credit = d.credit; this.raise = d.raise; this.seasoned = d.seasoned; this.low = d.low; this.grudge = new Map(d.grudge ?? []) }
}
