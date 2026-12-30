import { Simulation, type Extra, type Mode } from '../sim/simulation'
import { World, type Building } from '../world/world'
import type { AreaId } from '../world/areas'
import { loadReal } from '../world/real'
import { NN, idx } from '../core/constants'

const DB = 'jakarta-metropolis', STORE = 'saves', VERSION = 1
export interface SaveMeta { slot: string; mode: Mode; area: AreaId; day: number; pop: number; money: number; at: number }
interface SaveData extends SaveMeta, Extra { v: number; cells: Record<string, ArrayBuffer>; buildings: Building[]; nextId: number; hour: number; tax: [number, number, number]; mission: number; done: string[]; imports: [number, number]; flood: { d: ArrayBuffer; risk: ArrayBuffer; stage: number; upstream: number }; weather: string; wet: number; history: Simulation['history'] }
const CELLS = ['terrain', 'elev', 'vh', 'road', 'roadDir', 'busway', 'rail', 'station', 'zone', 'drain', 'wallC', 'district', 'tree'] as const

const open = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'slot' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
const run = async <T,>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => { const db = await open(); try { return await new Promise<T>((ok, no) => { const t = db.transaction(STORE, mode), r = f(t.objectStore(STORE)); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error) }) } finally { db.close() } }

export async function save(slot: string, s: Simulation) {
  const w = s.w, cells: Record<string, ArrayBuffer> = {}; for (const k of CELLS) cells[k] = w[k].slice().buffer as ArrayBuffer
  if (w.real) { cells.link = w.link.slice().buffer as ArrayBuffer; cells.mod = w.mod.slice().buffer as ArrayBuffer }
  const d: SaveData = { v: VERSION, slot, mode: s.mode, area: w.area, day: s.day, pop: s.stats.pop, money: s.money, at: Date.now(), cells, buildings: [...w.buildings.values()].map((b) => ({ ...b })), nextId: w.nextId, hour: s.hour, tax: [...s.tax], mission: s.mission, done: [...s.missionDone], imports: [s.powerImport, s.waterImport], flood: { d: s.flood.d.slice().buffer as ArrayBuffer, risk: s.flood.risk.slice().buffer as ArrayBuffer, stage: s.flood.stage, upstream: s.flood.upstream }, weather: s.weather.kind, wet: s.weather.wet, history: s.history, policies: [...s.policies], spells: s.spells.map((p) => ({ ...p })), seen: [...s.seen], dryDays: s.dryDays, base: s.base, ruins: s.ruins.map((r) => ({ ...r })), funds: { ...s.funds }, grade: { ...s.grade }, focus: [...s.focus], floodLog: s.wetDays, desk: s.grows ? undefined : s.desk.save(), works: s.grows ? undefined : s.works.save(), sites: s.grows ? undefined : s.sites.save(), office: s.grows ? undefined : s.office.save() }
  if (w.real) cells.rails = new Uint8Array([1]).buffer
  await run('readwrite', (o) => o.put(d))
}
export async function list(): Promise<SaveMeta[]> { try { const a = await run('readonly', (o) => o.getAll() as IDBRequest<SaveData[]>); return a.filter((d) => d.v === VERSION).map(({ slot, mode, area, day, pop, money, at }) => ({ slot, mode, area: area ?? 'classic', day, pop, money, at })).sort((a, b) => b.at - a.at) } catch { return [] } }
export async function load(slot: string): Promise<Simulation | null> {
  const d = await run('readonly', (o) => o.get(slot) as IDBRequest<SaveData | undefined>); if (!d || d.v !== VERSION) return null
  const w = new World(); w.area = d.area ?? 'classic' /* saves made before areas existed */; for (const k of CELLS) { const C = w[k].constructor as new (b: ArrayBuffer) => Uint8Array; (w[k] as Uint8Array).set(new C(d.cells[k])) } if (d.cells.mod) w.real = await loadReal() /* Selatan saves from before the true-shape map stay on the old grid */
  for (const b of d.buildings) w.add(b.def, b.x, b.z, b.rot, b); if (d.cells.mod) { w.link.set(new Uint8Array(d.cells.link)); w.mod.set(new Uint8Array(d.cells.mod)); if (!d.cells.rails) { /* saved before the LRT and the commuter line were mapped */ const old = idx(13, 112); if (w.rail[old] === 1 && !w.real!.rail[old]) w.rail[old] = 0; for (let i = 0; i < NN; i++) if (w.real!.rail[i] && !w.rail[i] && !w.bld[i] && (w.real!.rail[i] > 1 || i === idx(14, 113))) w.rail[i] = w.real!.rail[i] } } w.nextId = d.nextId; for (let z = 0; z < 8; z++) for (let x = 0; x < 8; x++) w.chunks.add((z << 8) | x)
  const s = new Simulation(d.mode, w); s.bootstrapFrom(d); return s
}
export const remove = (slot: string) => run('readwrite', (o) => o.delete(slot) as IDBRequest<undefined>)
