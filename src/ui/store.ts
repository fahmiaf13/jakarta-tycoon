import { create } from 'zustand'
import { VOLUMES, type Volumes } from '../audio/volumes'
import type { Hint, Tool } from '../input/tools'
import type { CamMode } from '../input/camera'
import type { OverlayId } from '../render/overlay'
import { REAL, type AreaId } from '../world/areas'
import type { Quality } from '../render/post'
import { setLang, type Lang } from '../core/lang'
import type { Result } from '../sim/office'
import type { Work } from '../sim/projects'
import type { Kind } from '../sim/desk'
import type { Dept, Ward } from '../sim/govern'
import type { Spell } from '../sim/policy'
import type { CityEvent, Mode, Note, Stats } from '../sim/simulation'
import type { Sky } from '../sim/weather'
import type { Building } from '../world/world'

export interface GoalView { text: string; now: number; target: number; pct: boolean; below: boolean; done: boolean }
/** Plain copy of the simulation, refreshed four times a second for React. */
export interface Snapshot {
  mode: Mode; area: AreaId; day: number; hour: number; speed: number; money: number; stats: Stats; tax: [number, number, number]; sky: Sky; flow: number; cars: number; buses: number; riders: number; brtRiders: number; lines: number; flooded: number; stage: number; maxDepth: number
  mission: number; missionId: string; missionTitle: string; brief: string; hint: string; reward: number; goals: GoalView[]; focus?: [number, number]; missions: number; notes: Note[]; event: CityEvent | null; sel: (Building & { title: string; land: number; pollution: number; depth: number; place: string; supply: number }) | null; history: { pop: number; money: number; happy: number; flow: number }[]; ended: boolean; lockHour: boolean; lockWeather: boolean; policies: string[]; spells: Spell[]; undo: number; ruins: { id: number; name: string; place: string; x: number; z: number; cost: number }[]; depts: { id: Dept; fund: number; grade: number; cost: number }[]; wards: Ward[]; focusOn: string[]
  desk: { crews: number; busy: number; reports: { id: number; kind: Kind; ward: string; sev: number; left: number; cost: number; days: number; at?: [number, number] }[] }
  projects: { id: number; kind: Work; title: string; gain: string; cost: number; days: number; left: number; active: boolean; needed: boolean; at: [number, number] }[]
  sites: { id: number; def: string; x: number; z: number; place: string; gain: string; cost: number; clear: number; moved: number; jobs: number; asked: boolean; needed: boolean }[]; rising: { id: number; def: string; x: number; z: number; place: string; prog: number }[]; route: number | null
  office: { support: number; days: number; term: number; result: Result | null; votes: Record<string, number> }
}
export type Screen = 'loading' | 'error' | 'menu' | 'game'
interface UI {
  screen: Screen; loading: number; loadingText: string; error: string; snap: Snapshot | null; tool: Tool; overlay: OverlayId; cam: CamMode; hint: Hint | null; toast: { text: string; id: number } | null
  quality: Quality; auto: boolean; edge: boolean; fps: number; paused: boolean; photo: boolean; saved: number; sound: Volumes; area: AreaId; lang: Lang
  /** lesson being taught, or −1; `taught` once finished or skipped */
  guide: number; taught: boolean
  /** open panel and kelurahan, the matter whose card stands on the map, the one pointed at in a panel, and whether crests show on the map */
  tab: string; ward: string; pin: string; hot: string; pins: boolean
  set: (p: Partial<UI>) => void
}
const stored = (() => { try { return JSON.parse(localStorage.getItem('jmr-settings') ?? '{}') as { quality?: Quality; auto?: boolean; edge?: boolean; sound?: Partial<Volumes>; area?: AreaId; lang?: Lang; taught?: boolean } } catch { return {} } })()
const first: Lang = stored.lang ?? (navigator.language.toLowerCase().startsWith('id') ? 'id' : 'en'); setLang(first); document.documentElement.lang = first
export const useUI = create<UI>((set) => ({
  screen: 'loading', loading: 0, loadingText: 'Surveying the city', error: '', snap: null, tool: { k: 'select' }, overlay: 'none', cam: 'iso', hint: null, toast: null,
  quality: stored.quality ?? 'medium', auto: stored.auto ?? true, edge: stored.edge ?? true, fps: 0, paused: false, photo: false, saved: 0, sound: { ...VOLUMES, ...stored.sound }, area: stored.area && [...REAL, 'classic'].includes(stored.area) ? stored.area : 'pusat', lang: first, guide: -1, taught: stored.taught ?? false, tab: 'mission', ward: '', pin: '', hot: '', pins: true,
  set,
}))
useUI.subscribe((s, p) => { if (s.lang !== p.lang) { setLang(s.lang); document.documentElement.lang = s.lang } if (s.lang !== p.lang || s.taught !== p.taught || s.quality !== p.quality || s.auto !== p.auto || s.edge !== p.edge || s.sound !== p.sound || s.area !== p.area) try { localStorage.setItem('jmr-settings', JSON.stringify({ quality: s.quality, auto: s.auto, edge: s.edge, sound: s.sound, area: s.area, lang: s.lang, taught: s.taught })) } catch { /* storage may be unavailable */ } })
