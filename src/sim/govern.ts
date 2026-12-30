import type { Cover } from '../world/catalog'

/** A city department whose budget the governor sets in the campaign. */
export type Dept = 'health' | 'education' | 'police' | 'fire' | 'waste' | 'transit' | 'flood' | 'works'
export const DEPTS: { id: Dept; name: string; less: string }[] = [
  { id: 'health', name: 'Health', less: 'Clinics and hospitals reach fewer homes' }, { id: 'education', name: 'Education', less: 'Schools reach fewer homes, offices hire less' }, { id: 'police', name: 'Safety', less: 'Fewer patrols, more crime' }, { id: 'fire', name: 'Fire brigade', less: 'More fires break out' },
  { id: 'waste', name: 'Cleaning', less: 'Rubbish piles up and blocks drains' }, { id: 'transit', name: 'Transit', less: 'Fewer services and riders, more cars' }, { id: 'flood', name: 'Flood control', less: 'Drains and pumps work slower' }, { id: 'works', name: 'Road and drain repair', less: 'Roads break up and drains silt up' },
]
/** Rp billion a day per resident that each department spends on people and programmes, on top of its buildings. A state grant pays for this much, so a 100% budget is neutral. */
export const STAFF = 0.000012
export const FUND_MIN = 0.5, FUND_MAX = 1.5
/** How well a department works at a given budget. Cuts hurt more than extra money helps. */
export const worth = (fund: number) => (fund < 1 ? 1 - (1 - fund) * 0.8 : 1 + (fund - 1) * 0.4)
/** Part of the gap to that level closed each day. */
export const DRIFT = 0.12
export const full = <T,>(v: T) => Object.fromEntries(DEPTS.map((d) => [d.id, v])) as Record<Dept, T>
/** Which department a building's running costs belong to; the rest are paid as before. */
export const deptOf = (def: string): Dept | undefined => ({ puskesmas: 'health', hospital: 'health', school: 'education', university: 'education', police: 'police', fire: 'fire', waste: 'waste', pump: 'flood', pond: 'flood' } as Record<string, Dept>)[def]

/** Kelurahan that get extra crews at once, and the share of crews each one takes from everywhere else. */
export const MAX_FOCUS = 2, FOCUS_TOLL = 0.04
/** Services with crews that can be sent to a kelurahan. */
export const MOBILE: ReadonlySet<Cover> = new Set<Cover>(['health', 'police', 'fire', 'waste'])

/** How one kelurahan is doing. Shares run 0..1. */
export interface Ward { name: string; x: number; z: number; pop: number; happy: number; health: number; education: number; police: number; fire: number; waste: number; pollution: number; /** condition of streets and drains */ road: number; drain: number; /** days with flooded buildings among the last 30 */ wet: number; issue: string }
type State = Omit<Ward, 'issue'>
const ISSUES: [string, (w: State) => number][] = [['Floods', (w) => w.wet / 8], ['Rubbish', (w) => (1 - w.waste) * 0.75], ['Crime', (w) => (1 - w.police) * 0.75], ['Health care', (w) => (1 - w.health) * 0.75], ['Fire risk', (w) => (1 - w.fire) * 0.7], ['Foul air', (w) => w.pollution * 4], ['Broken roads', (w) => (0.95 - w.road) * 1.2], ['Blocked drains', (w) => (0.95 - w.drain) * 1.2]]
/** Names the most pressing problem of each kelurahan, leaning towards what is worse there than in the city as a whole; '' when nothing stands out. */
export function withIssues(L: State[]): Ward[] {
  const pop = L.reduce((n, w) => n + w.pop, 0) || 1, mean = ISSUES.map(([, f]) => L.reduce((n, w) => n + f(w) * w.pop, 0) / pop)
  return L.map((w) => { let issue = '', top = -1e9; ISSUES.forEach(([n, f], k) => { const v = f(w), q = v + (v - mean[k]) * 1.5; if (v > 0.35 && q > top) { top = q; issue = n } }); return { ...w, issue } })
}
export const bits = (v: number) => { let n = 0; for (v >>>= 0; v; v &= v - 1) n++; return n }
