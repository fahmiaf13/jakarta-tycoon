import { N, NN, idx, inside, DX, DZ, Terrain, Zone, Road, Rail, ROADS, District as D } from '../core/constants'
import { World, type Building } from '../world/world'
import { DEFS, COVERS, type BDef, type Cover } from '../world/catalog'
import { generate, tintFor } from '../world/mapgen'
import { clamp, lerp } from '../core/rng'
import { Flood } from './flood'
import { Weather } from './weather'
import { Traffic } from './traffic'
import { Transit } from './transit'
import { missionsFor, secondTerm, type Base, type Mission } from './campaign'
import { AREAS } from '../world/areas'
import { msg } from '../core/lang'
import { MAX_POLICIES, POLICY_FEE, combined, type Spell } from './policy'
import { draw } from './events'
import { Office, type OfficeSave } from './office'
import { Works, type WorksSave } from './projects'
import { Facilities, type SitesSave } from './facilities'
import { Desk, type DeskSave } from './desk'
import { DEPTS, DRIFT, FOCUS_TOLL, FUND_MAX, FUND_MIN, MAX_FOCUS, MOBILE, STAFF, bits, deptOf, full, withIssues, worth, type Dept, type Ward } from './govern'

/** The campaign opens with milder flood waves, which reach full strength over two terms while defences go up. */
const floodForce = (day: number) => Math.min(1, 0.8 + (day / 600) * 0.2)
export type Mode = 'campaign' | 'sandbox'
export interface Note { id: number; kind: 'info' | 'good' | 'warn' | 'bad'; text: string; at?: [number, number]; day: number }
export interface Choice { label: string; effect: string; run: (s: Simulation) => void }
export interface CityEvent { title: string; body: string; choices: Choice[] }
export interface Stats {
  pop: number; jobs: number; jobsC: number; jobsI: number; jobsO: number; workers: number; unemployment: number; happy: number; education: number; health: number; crime: number; pollution: number; land: number
  demand: { R: number; C: number; I: number; O: number }; income: number; expense: number; tax: [number, number, number]; books: { label: string; v: number }[]
  power: [number, number]; water: [number, number]; cov: Record<Cover, number>; housing: number; abandoned: number
}
/** Cell layers a player action can change. */
const UNDO = ['road', 'roadDir', 'busway', 'rail', 'station', 'zone', 'drain', 'wallC', 'tree', 'link', 'mod'] as const
interface Undo { cells: [number, number, number][]; added: number[]; removed: Building[]; cost: number }
const TRACK_COST = [0, 20, 13, 11]
export const PRICES = { drain: 1.6, seawall: 9, riverwall: 7, busway: 3, halte: 9, station: [0, 34, 24, 24], track: TRACK_COST, zone: 0.12, bulldoze: 0.4 }

/** A plot left empty by a fire, with what stood there. */
export interface Ruin { id: number; def: string; x: number; z: number; rot: number; v: number; seed: number; tint: number; src?: number; legacy?: boolean }
/** What the city pays to put a burnt building back. */
export const rebuildCost = (def: string) => { const d = DEFS[def]; return Math.round(4 + d.height * d.w * d.h * 0.1) }

/** Later additions to a save; older saves do not have them. */
export interface Extra { policies?: string[]; spells?: Spell[]; seen?: string[]; dryDays?: number; base?: Base | null; ruins?: Ruin[]; funds?: Record<Dept, number>; grade?: Record<Dept, number>; focus?: string[]; floodLog?: [string, number][]; desk?: DeskSave; works?: WorksSave; sites?: SitesSave; office?: OfficeSave }
/** The whole city model. Runs on fixed steps and knows nothing about React or Three.js. */
export class Simulation {
  w: World; flood: Flood; weather = new Weather(); traffic: Traffic; transit: Transit
  mode: Mode; money = 1250; day = 0; hour = 15.2; speed = 1; lockHour = false; tax: [number, number, number] = [0.1, 0.1, 0.1]; ended = false
  cover: Record<Cover, Float32Array>; land = new Float32Array(NN); poll = new Float32Array(NN); powerImport = 0; waterImport = 0
  notes: Note[] = []; private noteId = 1; event: CityEvent | null = null; mission = 0; missionDone: string[] = []; private nextEvent = 26; history: { pop: number; money: number; happy: number; flow: number }[] = []
  stats: Stats; onNote: (n: Note) => void = () => {}; onMission: (i: number) => void = () => {}; private acc = { t: 0, f: 0, d: 0, m: 0, h: 0 }; private cv = -1; private emergencies = new Map<number, 'fire' | 'medic' | 'police'>()
  private pending = new Set<number>()
  /** Policies in force, passing situations, events drawn lately, and what they add up to. */
  policies: string[] = []; spells: Spell[] = []; seen: string[] = []; fx = combined(this)
  /** The city when the second term began, and days in a row without serious flooding. */
  base: Base | null = null; dryDays = 0
  missions: Mission[]
  /** Zoned land builds itself up only in the sandbox. In the campaign the city stays as it is until the governor acts. */
  readonly grows: boolean
  private burnt: Ruin[] = []
  /** Budget of each department (1 = 100%), how well it works now, and what its buildings cost a day. */
  funds = full(1); grade = full(1); private upkeep = full(0)
  /** Kelurahan with extra crews, the state of every kelurahan, and its last 30 days of flooding as bits. */
  focus: string[] = []; wards: Ward[] = []; private wet = new Map<string, number>()
  desk: Desk; works = new Works(this); sites = new Facilities(this); office: Office; /** the election campaign is about to start */ onSeason: () => void = () => {}; private places: string[] = []; private placeOf = new Uint8Array(NN); private raw: Record<Cover, Float32Array>
  constructor(mode: Mode, world?: World) {
    this.mode = mode; this.grows = mode === 'sandbox'; this.w = world ?? generate(); this.missions = missionsFor(this.w.area, !!this.w.real); this.cover = Object.fromEntries(COVERS.map((c) => [c, new Float32Array(NN)])) as Record<Cover, Float32Array>
    this.raw = Object.fromEntries(COVERS.map((c) => [c, new Float32Array(NN)])) as Record<Cover, Float32Array>; { const at = new Map<string, number>(); for (let i = 0; i < NN; i++) { const n = this.w.placeName(i); let k = at.get(n); if (k === undefined) { k = this.places.length; at.set(n, k); this.places.push(n) } this.placeOf[i] = k } } this.desk = new Desk(this, this.places, !this.grows); this.office = new Office(this)
    this.flood = new Flood(this.w); if (!this.grows) this.flood.force = floodForce(0); this.traffic = new Traffic(this.w, this.flood.d); this.transit = new Transit(this.w); this.traffic.onLost = (j) => this.emergencies.delete(j); this.traffic.onArrive = (j) => this.arrived(j)
    this.stats = { pop: 0, jobs: 0, jobsC: 0, jobsI: 0, jobsO: 0, workers: 0, unemployment: 0, happy: 0.5, education: 0, health: 0, crime: 0, pollution: 0, land: 0.4, demand: { R: 0.5, C: 0.4, I: 0.4, O: 0.3 }, income: 0, expense: 0, tax: this.tax, books: [], power: [0, 0], water: [0, 0], cov: Object.fromEntries(COVERS.map((c) => [c, 0])) as Record<Cover, number>, housing: 0, abandoned: 0 }
    for (const b of this.w.buildings.values()) this.track(b); this.w.onAdd.push((b) => this.track(b)); this.w.onRemove.push((b) => this.pending.delete(b.id))
    if (mode === 'sandbox') this.money = 999999
  }
  private track(b: Building) { if (b.prog < 1) this.pending.add(b.id) }
  /** Seed occupancy of the inherited city and balance utilities against it. */
  bootstrap() {
    for (const b of this.w.buildings.values()) { const d = DEFS[b.def]; b.pop = Math.round((d.pop ?? 0) * (0.72 + b.seed * 0.2)); b.jobs = Math.round((d.jobs ?? 0) * (0.5 + b.seed * 0.2)) }
    this.services(); this.environment(); this.environment(); this.economy(false)
    const p = this.stats.power[1] - this.stats.power[0], q = this.stats.water[1] - this.stats.water[0]
    this.powerImport = Math.max(0, p) + this.stats.power[1] * 0.1; this.waterImport = Math.max(0, q) + this.stats.water[1] * 0.08
    for (let i = 0; i < 6; i++) this.economy(false); this.survey(false); this.office.begin(true)
    this.warm()
  }
  /** Restore scalar state from a save, then rebuild everything derived. */
  bootstrapFrom(d: { day: number; money: number; hour: number; tax: [number, number, number]; mission: number; done: string[]; imports: [number, number]; flood: { d: ArrayBuffer; risk: ArrayBuffer; stage: number; upstream: number }; weather: string; wet: number; history: Simulation['history'] } & Extra) {
    this.day = d.day; this.money = d.money; this.hour = d.hour; this.tax = this.stats.tax = d.tax; this.mission = d.mission; this.missionDone = d.done; [this.powerImport, this.waterImport] = d.imports
    this.flood.d.set(new Float32Array(d.flood.d)); this.flood.risk.set(new Float32Array(d.flood.risk)); this.flood.stage = d.flood.stage; this.flood.upstream = d.flood.upstream; this.weather.kind = d.weather as Weather['kind']; this.weather.wet = d.wet; this.history = d.history; this.nextEvent = this.day + 20
    this.policies = d.policies ?? []; this.spells = d.spells ?? []; this.seen = d.seen ?? []; this.dryDays = d.dryDays ?? 0; this.base = d.base ?? null; this.burnt = d.ruins ?? []; this.funds = { ...full(1), ...d.funds }; this.grade = { ...full(1), ...d.grade }; this.focus = d.focus ?? []; this.wet = new Map(d.floodLog ?? []); if (d.desk) this.desk.load(d.desk); if (d.works) this.works.load(d.works); if (d.sites) this.sites.load(d.sites); if (d.office) this.office.load(d.office)
    for (const b of this.w.buildings.values()) if (b.fire > 0) this.burning.add(b.id)
    this.services(); this.environment(); this.economy(false); this.economy(false); this.refresh(); this.economy(false); this.survey(false); if (!this.grows) this.flood.force = floodForce(this.day); if (!d.office) this.office.begin(false); this.warm()
    if (this.mode === 'campaign' && (this.base || this.mission >= this.missions.length)) this.extend()
  }
  /** Pre-roll traffic so the city is already moving on the first frame. */
  private warm() {
    this.transit.sync(); this.traffic.rebuild(); this.transit.estimate(this.traffic, this.stats.jobs, this.fx); this.trafficTarget()
    for (let k = 0; k < 600; k++) { if (k % 2 === 0) this.traffic.populate(0.4); this.traffic.step(1 / 15); if (k % 12 === 0) this.traffic.measure(); if (k % 15 === 0) this.traffic.refreshField() }
    if (!this.grows && !this.works.open.length && !this.works.active.length) this.works.begin(); if (!this.grows && this.day === 0 && !this.sites.open.length) this.sites.begin()
  }
  note(kind: Note['kind'], text: string, at?: [number, number]) { const n = { id: this.noteId++, kind, text, at, day: this.day }; if (this.notes.some((m) => m.text === text && this.day - m.day < 4)) return; this.notes.unshift(n); this.notes.length = Math.min(this.notes.length, 30); this.onNote(n) }
  get month() { return Math.floor((this.day % 360) / 30) }
  spend(v: number): boolean { if (this.mode === 'sandbox') return true; if (this.money < v) return false; this.money -= v; return true }

  /** Advance by real seconds. All subsystems consume fixed quanta. */
  tick(dt: number) {
    const s = this.speed; if (s === 0 || this.event || this.office.result) return; const g = Math.min(dt, 0.1) * s
    if (!this.lockHour) this.hour = (this.hour + (g * 24) / 520) % 24
    this.weather.step(g, this.month); const a = this.acc; a.t += g; a.f += g; a.d += g; a.m += g; a.h += g; let k = 0
    while (a.t >= 1 / 15 && k++ < 6) { a.t -= 1 / 15; this.traffic.step(1 / 15) } if (a.t > 0.3) a.t = 0
    k = 0; while (a.f >= 0.25 && k++ < 3) { a.f -= 0.25; this.flood.step(this.weather.rain, this.cover.waste) } this.transit.t += g
    if (a.m >= 0.5) { a.m = 0; this.traffic.populate(0.5); this.traffic.measure(); this.traffic.refreshField(); this.build(0.5); this.fires(0.5) }
    if (a.d >= 2.4) { a.d -= 2.4; this.daily() }
  }
  /** How far the current day has run, 0..1. */
  get dayPart() { return clamp(this.acc.d / 2.4, 0, 1) }
  get trafficAlpha() { return clamp(this.acc.t * 15, 0, 1) }

  private build(dt: number) { for (const id of this.pending) { const b = this.w.buildings.get(id); if (!b) { this.pending.delete(id); continue } const d = DEFS[b.def]; b.prog = Math.min(1, b.prog + dt / (5 + d.height * 0.16 + d.w * 1.2)); if (b.prog >= 1) { this.pending.delete(id); this.w.bldV++; b.pop = Math.round((d.pop ?? 0) * 0.35); b.jobs = Math.round((d.jobs ?? 0) * 0.35); if (d.cat !== 'grown') this.note('good', msg('{0} is open.', d.name), [b.x, b.z]) } } }
  get building() { return this.pending }

  private daily() {
    this.day++; this.spells = this.spells.filter((p) => { if (p.until > this.day) return true; this.note('info', msg('{0}: over.', p.name)); return false }); this.drift(); this.refresh(); this.dryDays = this.flood.flooded > 60 ? 0 : this.dryDays + 1; this.w.floodV += this.day % 5 === 0 ? 1 : 0; this.transit.sync(); this.services(); if (this.day % 3 === 0) this.environment(); this.economy(true); this.survey(true); if (this.grows) this.grow(); else { this.flood.force = floodForce(this.day); this.works.daily(); this.sites.daily(); this.desk.daily(this.placeOf, (n) => ((this.wet.get(n) ?? 0) & 1) === 1); this.deploy() } this.trafficTarget(); if (this.day % 3 === 1) this.transit.estimate(this.traffic, this.stats.jobs, this.fx)
    if (this.day % 2 === 0) { this.history.push({ pop: this.stats.pop, money: this.money, happy: this.stats.happy, flow: this.traffic.flow }); if (this.history.length > 120) this.history.shift() }
    this.advise(); if (this.mode === 'campaign') { this.checkMission(); this.office.daily(); if (!this.event && !this.office.result && this.day >= this.nextEvent) { this.nextEvent = this.day + 22 + Math.random() * 18; this.event = draw(this) } }
    if (this.mode === 'campaign' && this.money < 0 && this.day % 6 === 0) this.note('bad', 'The treasury is overdrawn. Raise taxes or cut services.')
  }
  private trafficTarget() { const st = this.stats, shift = clamp(this.transit.riders / 2 / Math.max(1, st.workers), 0, 0.6), rush = 0.72 + 0.4 * Math.exp(-(((this.hour - 7.8) / 1.9) ** 2)) + 0.45 * Math.exp(-(((this.hour - 17.6) / 2.2) ** 2)) - (this.hour < 5 || this.hour > 22.5 ? 0.35 : 0); this.traffic.demand = (st.workers / 60000) * (1 - shift) * rush * this.fx.traffic; this.traffic.target = this.traffic.cap * 0.92 * clamp(this.traffic.demand * 0.95, 0.08, 1) }

  /** Service coverage fields: strongest nearby provider wins, with soft edges. */
  private services() {
    if (this.cv === this.w.bldV) return; this.cv = this.w.bldV; for (const c of COVERS) this.raw[c].fill(0)
    for (const b of this.w.buildings.values()) { const d = DEFS[b.def]; if (!d.cover || b.prog < 1 || b.abandon) continue; const [w, h] = this.w.size(d, b.rot), cx = b.x + w / 2 - 0.5, cz = b.z + h / 2 - 0.5
      for (const c of d.cover) { const F = this.raw[c.kind], R = c.r; for (let z = Math.max(0, Math.floor(cz - R)); z <= Math.min(N - 1, cz + R); z++) for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(N - 1, cx + R); x++) { const q = Math.hypot(x - cx, z - cz) / R; if (q >= 1) continue; const v = c.s * Math.min(1, (1 - q) * 2.2), i = idx(x, z); F[i] = 1 - (1 - F[i]) * (1 - v) } } }
    // parks that already exist on the map serve their neighbours until they are built over
    const g = this.w.real?.green; if (g) { const F = this.raw.park, R = 6; for (let i = 0; i < NN; i++) if (g[i] && !this.w.mod[i]) for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { const x = (i % N) + a, z = ((i / N) | 0) + b, q = Math.hypot(a, b) / R; if (q < 1 && inside(x, z)) F[idx(x, z)] = 1 - (1 - F[idx(x, z)]) * (1 - 0.2 * Math.min(1, (1 - q) * 2.2)) } }
    this.deploy()
  }
  /** Reach of the services as staffed today: buildings, times how well each department works, plus the crews sent to a kelurahan. */
  private deploy() {
    const on = this.places.map((n) => this.focus.includes(n)), rest = 1 - FOCUS_TOLL * this.focus.length
    for (const c of COVERS) { const F = this.cover[c], A = this.raw[c], q = c in this.grade ? this.grade[c as Dept] : 1, m = MOBILE.has(c), aid = this.places.map((n) => this.desk.boosted(n, c)); for (let i = 0; i < NN; i++) { const v = A[i] * q; const p = this.placeOf[i]; F[i] = Math.min(1, !m ? v : (on[p] ? v * 1.15 + 0.15 : v * rest) + (aid[p] ? 0.2 : 0)) } }
    const q = 0.5 + 0.5 * this.grade.flood, dry = this.places.map((_, k) => this.desk.drainage(k)), rough = this.places.map((_, k) => this.desk.roughness(k)); for (let i = 0; i < NN; i++) { const p = this.placeOf[i]; this.flood.care[i] = q * (on[p] ? 1.25 : rest) * dry[p]; this.traffic.rough[i] = rough[p] } for (const i of this.works.sites()) this.traffic.rough[i] *= 0.6
  }
  /** Departments grow into their budget, or wither, over a couple of weeks. */
  private drift() { let moved = false; for (const { id } of DEPTS) { const to = worth(this.funds[id]), g = this.grade[id]; if (g === to) continue; this.grade[id] = Math.abs(to - g) < 0.004 ? to : lerp(g, to, DRIFT); moved = true } if (moved) this.deploy() }
  fund(id: Dept, v: number) { if (!this.grows) this.funds[id] = clamp(v, FUND_MIN, FUND_MAX) }
  /** What a department costs a day at its present budget. */
  deptCost(id: Dept) { return (this.upkeep[id] + this.stats.pop * STAFF) * this.funds[id] }
  /** Send extra crews to a kelurahan or call them back. Returns an error string or ''. */
  prioritise(name: string): string {
    if (this.focus.includes(name)) this.focus = this.focus.filter((n) => n !== name); else { if (this.focus.length >= MAX_FOCUS) return msg('Only {0} kelurahan can have priority at once', MAX_FOCUS); this.focus = [...this.focus, name] }
    this.deploy(); this.survey(false); return ''
  }
  /** Takes stock of every kelurahan; once a day it also notes where buildings stood in water. */
  private survey(day: boolean) {
    const P = this.places.map(() => ({ n: 0, x: 0, z: 0, pop: 0, happy: 0, health: 0, education: 0, police: 0, fire: 0, waste: 0, pollution: 0, under: 0 })), c = this.cover
    for (const b of this.w.buildings.values()) { const i = idx(b.x, b.z), p = P[this.placeOf[i]], v = b.pop; p.n++; p.x += b.x; p.z += b.z; if (this.flood.d[i] > 0.12) p.under++; p.pop += v; p.happy += b.happy * v; p.pollution += this.poll[i] * v; for (const k of ['health', 'education', 'police', 'fire'] as const) p[k] += Math.min(1, c[k][i] * 1.25) * v; p.waste += Math.min(1, c.waste[i] * 1.25 * this.fx.waste) * v }
    this.wards = withIssues(P.flatMap((p, k) => {
      const name = this.places[k]; if (day) this.wet.set(name, (((this.wet.get(name) ?? 0) << 1) | (p.under >= Math.max(3, p.n * 0.05) ? 1 : 0)) & 0x3fffffff); if (p.pop < 200) return []; const q = 1 / p.pop
      return [{ name, x: Math.round(p.x / p.n), z: Math.round(p.z / p.n), pop: Math.round(p.pop), happy: p.happy * q, health: p.health * q, education: p.education * q, police: p.police * q, fire: p.fire * q, waste: p.waste * q, pollution: p.pollution * q, road: this.desk.road[k], drain: this.desk.drain[k], wet: bits(this.wet.get(name) ?? 0) }]
    }))
  }
  get wetDays() { return [...this.wet] }
  private blur(a: Float32Array, n: number, keep: number) { const t = new Float32Array(NN); for (let k = 0; k < n; k++) { for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { const i = idx(x, z); t[i] = (a[i] * 2 + a[x ? i - 1 : i] + a[x < N - 1 ? i + 1 : i] + a[z ? i - N : i] + a[z < N - 1 ? i + N : i]) / 6 } for (let i = 0; i < NN; i++) a[i] = t[i] * keep } }
  /** Pollution diffusion and land value. */
  private environment() {
    const w = this.w, P = new Float32Array(NN), C = new Float32Array(NN)
    for (const b of w.buildings.values()) { const d = DEFS[b.def]; if (b.prog < 1) continue; const [a, h] = w.size(d, b.rot), n = a * h; for (let k = 0; k < h; k++) for (let j = 0; j < a; j++) { const i = idx(b.x + j, b.z + k); if (d.pollution) P[i] += d.pollution * 2.6; C[i] += (b.jobs / n) / 260 + (b.pop / n) / 900 } }
    for (let i = 0; i < NN; i++) { if (w.road[i]) P[i] += this.traffic.density[i] * ROADS[w.road[i]].cap * 1.5; if (w.tree[i]) P[i] -= 0.03 * w.tree[i] } this.blur(P, 7, 0.97); this.blur(C, 8, 1)
    for (let i = 0; i < NN; i++) { this.poll[i] = clamp(lerp(this.poll[i], P[i] * this.fx.air, 0.5), 0, 1); let v = 0.2 + Math.min(0.34, C[i] * 0.42) + this.cover.park[i] * 0.13 + this.cover.education[i] * 0.07 + this.cover.health[i] * 0.06 + this.cover.police[i] * 0.05 + this.cover.faith[i] * 0.05 + this.transit.coverage[i] * 0.34 - this.poll[i] * 0.3 - this.flood.risk[i] * 0.3 - clamp(this.flood.d[i], 0, 0.6) * 0.3; if (w.district[i] === D.Menteng || w.district[i] === D.CBD) v += 0.08; this.land[i] = clamp(lerp(this.land[i] || v, v, 0.4), 0.02, 1) }
  }
  private economy(charge: boolean) {
    const w = this.w, st = this.stats; let pop = 0, jobs = 0, jC = 0, jI = 0, jO = 0, H = 0, hw = 0, pd = 0, ps = this.powerImport, wd = 0, ws = this.waterImport, up = 0, housing = 0, ab = 0, own = 0, pol = 0, lv = 0, ln = 0; this.upkeep = full(0); const cs = Object.fromEntries(COVERS.map((c) => [c, 0])) as Record<Cover, number>
    const pw = clamp(st.power[0] / Math.max(1, st.power[1]), 0, 1), wa = clamp(st.water[0] / Math.max(1, st.water[1]), 0, 1), dem = st.demand
    const gloom = this.places.map((_, k) => this.desk.gloom(k))
    for (const b of w.buildings.values()) {
      const d = DEFS[b.def]; b.age++; if (b.prog < 1) continue; const i = idx(b.x, b.z); if (d.power) { if (d.power < 0) ps -= d.power; else pd += d.power * (b.abandon ? 0 : 1) } if (d.water) { if (d.water < 0) ws -= d.water; else wd += d.water * (b.abandon ? 0 : 1) } if (d.cat !== 'grown') { const u = b.legacy ? d.upkeep * 0.7 : d.upkeep, k = this.grows ? undefined : deptOf(b.def); if (k) this.upkeep[k] += u; else up += u }
      b.flood = this.flood.d[i]; const c = this.cover
      if (b.abandon) { ab++; b.abandon += 1; b.pop = 0; b.jobs = 0; if (b.abandon > 45 && this.land[i] > 0.2 && Math.random() < 0.1 && dem.R > 0.2) b.abandon = 0; continue }
      let h = 0.45 + c.health[i] * 0.09 + c.education[i] * 0.09 + c.police[i] * 0.07 + c.fire[i] * 0.03 + c.park[i] * 0.1 + Math.min(1, c.waste[i] * this.fx.waste) * 0.04 + c.faith[i] * 0.05 + this.transit.coverage[i] * 0.2 + (this.traffic.flow - 0.55) * 0.22 - this.poll[i] * 0.26 - Math.min(0.36, b.flood) - this.flood.risk[i] * 0.1 - (1 - pw) * 0.4 - (1 - wa) * 0.4 - st.unemployment * 0.35 - st.crime * 0.06 - b.fire * 0.4 + this.fx.happy - gloom[this.placeOf[i]]
      if (d.cat === 'grown') h -= (this.tax[(d.pop ?? 0) > (d.jobs ?? 0) ? 0 : b.def === 'factory' || b.def === 'warehouse' || b.def === 'workshop' || b.def === 'containers' ? 2 : 1] - 0.1) * 2.6; h = clamp(h, 0.02, 1); b.happy = lerp(b.happy, h, 0.14)
      if (d.pop) { const cap = d.pop * clamp(0.62 + dem.R * 0.34 + (b.happy - 0.5) * 0.5, 0.2, 1); b.pop += (cap - b.pop) * 0.06; housing += d.pop; pop += b.pop; H += b.happy * b.pop; hw += b.pop; for (const k of COVERS) cs[k] += Math.min(1, c[k][i] * 1.25 * (k === 'waste' ? this.fx.waste : 1)) * b.pop; pol += this.poll[i] * b.pop }
      if (d.jobs) { const ind = b.def === 'factory' || b.def === 'warehouse' || b.def === 'workshop' || b.def === 'containers', off = b.def === 'office' || b.def === 'officeL' || b.def === 'tower', q = ind ? dem.I : off ? dem.O : dem.C, cap = d.cat !== 'grown' ? d.jobs : d.jobs * clamp(0.45 + q * 0.6, 0.2, 1) * (b.flood > 0.3 ? 0.6 : 1); b.jobs += (cap - b.jobs) * 0.07; jobs += b.jobs; if (ind) jI += b.jobs; else if (off) jO += b.jobs; else if (d.cat === 'grown') jC += b.jobs }
      if (d.cat === 'grown' && b.age > 40) { if (b.happy < 0.16) { if (Math.random() < 0.006) { b.abandon = 1; if (Math.random() < 0.3) this.note('warn', msg('{0} abandoned in {1}.', d.name, this.w.placeName(i)), [b.x, b.z]) } } } lv += this.land[i]; ln++
    }
    st.pop = Math.round(pop); st.jobs = Math.round(jobs); st.jobsC = Math.round(jC); st.jobsI = Math.round(jI); st.jobsO = Math.round(jO); st.workers = pop * 0.52; st.housing = housing; st.abandoned = ab; st.unemployment = clamp(1 - jobs / Math.max(1, st.workers), 0, 1); st.happy = hw ? H / hw : 0.5; st.land = ln ? lv / ln : 0.3; st.pollution = hw ? pol / hw : 0; for (const k of COVERS) st.cov[k] = hw ? cs[k] / hw : 0; st.education = lerp(st.education || st.cov.education, st.cov.education, 0.03); st.health = lerp(st.health || st.cov.health, clamp(st.cov.health * 0.8 + 0.2 - st.pollution * 0.3, 0, 1), 0.05); st.crime = clamp(0.55 - st.cov.police * 0.45 + st.unemployment * 0.5, 0, 1); st.power = [ps * this.fx.power, pd]; st.water = [ws, wd]; this.flood.pumpPower = pw * this.grade.flood * this.desk.pumps
    const vac = 1 - pop / Math.max(1, housing); const t = this.tax; dem.R = lerp(dem.R, clamp(0.42 + (jobs / Math.max(1, st.workers) - 0.92) * 1.2 + (st.happy - 0.5) * 1.1 - (t[0] - 0.1) * 4 - (vac - 0.14) * 1.2, 0, 1), 0.2); dem.C = lerp(dem.C, clamp(0.4 + (pop * 0.15 - jC) / Math.max(400, pop * 0.12) * 0.6 - (t[1] - 0.1) * 4 + (st.happy - 0.5) * 0.4, 0, 1), 0.2); dem.I = lerp(dem.I, clamp(0.42 + (pop * 0.07 - jI) / Math.max(400, pop * 0.06) * 0.6 - (t[2] - 0.1) * 4, 0, 1), 0.2); dem.O = lerp(dem.O, clamp(0.22 + st.education * 0.45 + (pop * 0.38 - jO) / Math.max(400, pop * 0.4) * 0.35 - (t[1] - 0.1) * 4, 0, 1), 0.2)
    let rd = 0; for (let i = 0; i < NN; i++) { if (w.road[i]) rd += 0.7 * ROADS[w.road[i]].upkeep * (w.terrain[i] ? 3 : 1); if (w.rail[i]) rd += 0.012; if (w.station[i]) rd += 0.03; if (w.busway[i]) rd += 0.003; if (w.drain[i]) rd += 0.0012; if (w.wallC[i]) rd += 0.002 }
    const land = 0.55 + st.land * 1.1, inR = pop * t[0] * 0.00105 * land, inC = (jC + jO) * t[1] * 0.0046 * land * this.fx.trade, inI = jI * t[2] * 0.0062, fare = (this.transit.riders - (this.policies.includes('freebus') ? this.transit.brtRiders : 0)) * 0.00012, prog = this.fx.cost, tour = this.countDef(['monas', 'gbk', 'jis', 'fatahillah', 'istiqlal', 'bundaran', 'cathedral'], 0, 0, N, N) * 0.25, imp = this.powerImport * 0.006 + this.waterImport * 0.005, share = (inR + inC + inI) * (this.w.area === 'selatan' && !this.w.real ? 0.38 : AREAS[this.w.area].levy)
    const grant = this.grows ? 0 : pop * STAFF * DEPTS.length; if (!this.grows) for (const k of DEPTS) own += this.deptCost(k.id); const crews = this.desk.wages
    st.books = [{ label: 'Residential tax', v: inR }, { label: 'Commercial & office tax', v: inC }, { label: 'Industrial tax', v: inI }, { label: 'Transit fares', v: fare }, { label: 'Tourism', v: tour }, ...(grant ? [{ label: 'State grant', v: grant }] : []), ...(share ? [{ label: 'Share kept by the province', v: -share }] : []), ...(this.grows ? [{ label: 'Services', v: -up }] : [{ label: 'Departments', v: -own }, ...(crews ? [{ label: 'Extra crews', v: -crews }] : []), { label: 'Parks, utilities & landmarks', v: -up }]), { label: 'Roads, rail & drains', v: -rd }, { label: 'Imported power & water', v: -imp }, ...(prog ? [{ label: 'Policies', v: -prog }] : [])]; st.income = inR + inC + inI + fare + tour + grant; st.expense = up + own + crews + rd + imp + share + Math.max(0, prog); st.income += Math.max(0, -prog); if (charge && this.mode === 'campaign') this.money += st.income - st.expense
  }

  /** Zoned land develops where demand, access and value line up; good land densifies. */
  private grow() {
    const w = this.w, dm = this.stats.demand, ok = this.stats.power[0] >= this.stats.power[1] * 0.96 && this.stats.water[0] >= this.stats.water[1] * 0.96, tries = 260; let built = 0; const max = 3 + Math.floor((dm.R + dm.C + dm.I + dm.O) * 2.4)
    for (let k = 0; k < tries && built < max; k++) {
      const i = (Math.random() * NN) | 0, z0 = w.zone[i]; if (!z0) continue; const x = i % N, z = (i / N) | 0, q = z0 === Zone.Residential ? dm.R : z0 === Zone.Commercial ? dm.C : z0 === Zone.Industrial ? dm.I : z0 === Zone.Office ? dm.O : Math.max(dm.R, dm.C); if (Math.random() > q || this.flood.d[i] > 0.15) continue
      const lv = this.land[i], id = w.bld[i], cur = id ? w.buildings.get(id) : undefined; if (cur && (DEFS[cur.def].cat !== 'grown' || DEFS[cur.def].w > 1 || cur.prog < 1 || cur.age < 90 || cur.src || lv < 0.5 || q < 0.55 || Math.random() > 0.07 || cur.def === 'colonial')) continue; if (!ok && Math.random() < 0.8) continue
      const big: string[] = z0 === Zone.Residential ? (lv > 0.55 ? ['apartment', 'apartment', 'rusun'] : ['rusun']) : z0 === Zone.Commercial ? (lv > 0.5 ? ['mall', 'hotel', 'hotel'] : []) : z0 === Zone.Office ? (lv > 0.56 ? ['tower', 'tower', 'officeL'] : ['officeL']) : z0 === Zone.Industrial ? ['warehouse', 'factory', 'containers', 'warehouse'] : ['mixed']; const small: string[] = z0 === Zone.Residential ? (lv > 0.42 ? ['perumahan', 'kos', 'perumahan'] : ['kampung', 'kampung', 'perumahan', 'kos']) : z0 === Zone.Commercial ? ['ruko', 'ruko', 'ruko', 'minimart', 'foodcourt'] : z0 === Zone.Office ? ['office'] : z0 === Zone.Industrial ? ['workshop'] : ['ruko', 'kos', 'office']
      const wantBig = big.length && Math.random() < (z0 === Zone.Industrial ? 0.75 : clamp(lv * 1.1 - 0.12, 0, 0.8)); if (wantBig && this.tryGrow(big[(Math.random() * big.length) | 0], x, z, z0, true)) { built++; continue } if (!cur && this.tryGrow(small[(Math.random() * small.length) | 0], x, z, z0, false)) built++
    }
  }
  private tryGrow(def: string, x: number, z: number, zone: number, clear: boolean): boolean {
    const w = this.w, d = DEFS[def], s = d.w; for (const [ox, oz] of s === 1 ? [[0, 0]] : [[0, 0], [1 - s, 0], [0, 1 - s], [1 - s, 1 - s]]) {
      const X = x + ox, Z = z + oz, kill = new Set<number>(); let good = true; for (let b = 0; b < s && good; b++) for (let a = 0; a < s; a++) { if (!inside(X + a, Z + b)) { good = false; break } const i = idx(X + a, Z + b); if (w.zone[i] !== zone || w.road[i] || w.rail[i] || w.real?.busy[i] || w.terrain[i] !== Terrain.Land) { good = false; break } const id = w.bld[i]; if (id) { const u = w.buildings.get(id)!; if (!clear || u.src || DEFS[u.def].cat !== 'grown' || DEFS[u.def].w > 1 || u.prog < 1) { good = false; break } kill.add(id) } } if (!good || kill.size > s * s * 0.8) continue
      const rot = w.roadNear(X, Z, s, s); if (rot < 0) continue; for (const id of kill) w.remove(id); w.add(def, X, Z, rot, { tint: tintFor(Math.random) }); return true }
    return false
  }

  private fires(dt: number) {
    if (Math.random() < dt * 0.09) this.calls()
    const dry = 1 - this.weather.wet * 0.9; if (this.mode === 'campaign' && Math.random() < dt * 0.0055 * dry * (1.4 - this.stats.cov.fire)) { const L = [...this.w.buildings.values()]; const b = L[(Math.random() * L.length) | 0]; if (b && b.prog >= 1 && DEFS[b.def].cat === 'grown') this.ignite(b) }
    for (const id of [...this.burning]) { const b = this.w.buildings.get(id); if (!b || b.fire <= 0) { this.burning.delete(id); this.emergencies.delete(id); continue } b.fire = Math.min(1, b.fire + dt * (0.011 - this.weather.rain * 0.02)); if (b.fire >= 1) { if (!this.grows) { const { def, x, z, rot, v, seed, tint, src, legacy } = b; this.burnt.push({ id, def, x, z, rot, v, seed, tint, src, legacy }) } this.note('bad', msg(this.grows ? '{0} burned down in {1}.' : '{0} burned down in {1}. Fund its rebuilding under City.', DEFS[b.def].name, this.w.placeName(idx(b.x, b.z))), [b.x, b.z]); this.w.remove(id); this.burning.delete(id) } else if (!this.emergencies.has(id)) this.send(b) }
  }
  burning = new Set<number>()
  /** Burnt plots nothing has been put on since. */
  get ruins() { return this.burnt.filter((r) => this.vacant(r)) }
  /** Mapped outlines may share a cell with a neighbour's, so only something else on the plot counts as taken. */
  private vacant(r: Ruin) { const w = this.w, [a, h] = w.size(DEFS[r.def], r.rot); for (let k = 0; k < h; k++) for (let j = 0; j < a; j++) { const i = idx(r.x + j, r.z + k); const b = w.buildings.get(w.bld[i]); if (this.works.reserved(i) || (b && !(r.src && b.src)) || (w.road[i] && (!w.real || w.mod[i])) || (w.rail[i] && !w.real?.rail[i])) return false } return true }
  /** Pay for a burnt building to go up again. Returns an error string or ''. */
  rebuild(id: number): string {
    const r = this.burnt.find((q) => q.id === id); if (!r || !this.vacant(r)) return 'That plot is no longer free'; if (!this.spend(rebuildCost(r.def))) return 'Not enough money'
    this.burnt = this.burnt.filter((q) => q !== r); this.w.add(r.def, r.x, r.z, r.rot, { ...r }); return ''
  }
  ignite(b: Building) { b.fire = 0.08; this.burning.add(b.id); this.note('bad', msg('Fire at {0}, {1}.', DEFS[b.def].name, this.w.placeName(idx(b.x, b.z))), [b.x, b.z]); this.send(b) }
  private roadBy(b: Building): number { const [w, h] = this.w.size(DEFS[b.def], b.rot); for (let k = -1; k <= h; k++) for (let j = -1; j <= w; j++) if ((k < 0 || j < 0 || k === h || j === w) && !((k < 0 || k === h) && (j < 0 || j === w)) && this.w.isRoad(b.x + j, b.z + k)) return idx(b.x + j, b.z + k); return -1 }
  /** An emergency vehicle has reached its call through live traffic. */
  private arrived(j: number) {
    const b = this.w.buildings.get(j), kind = this.emergencies.get(j); this.emergencies.delete(j); if (!b) return
    if (kind === 'fire' && b.fire > 0) { b.fire = 0; this.note('good', msg('Fire at {0} put out by Damkar.', DEFS[b.def].name), [b.x, b.z]) }
    else if (kind) b.happy = Math.min(1, b.happy + 0.12)
  }
  /** Medical and police calls. Answered calls comfort a block; a city without crews nearby loses heart. */
  private calls() {
    const L = [...this.w.buildings.values()], b = L[(Math.random() * L.length) | 0]; if (!b || b.pop < 1 || this.emergencies.has(b.id) || b.fire > 0) return; const medic = Math.random() > this.stats.crime, def = medic ? 'hospital' : 'police'
    let best: Building | null = null, m = 45; for (const u of L) if (u.def === def && u.prog >= 1) { const q = Math.abs(u.x - b.x) + Math.abs(u.z - b.z); if (q < m) { m = q; best = u } }
    const a = best ? this.roadBy(best) : -1, c = this.roadBy(b); if (best && a >= 0 && c >= 0 && this.traffic.dispatch(medic ? 14 : 16, a, c, b.id)) this.emergencies.set(b.id, medic ? 'medic' : 'police'); else b.happy = Math.max(0, b.happy - 0.06)
  }
  private send(b: Building) { let best: Building | null = null, m = 1e9; for (const u of this.w.buildings.values()) if (u.def === 'fire' && u.prog >= 1) { const q = Math.abs(u.x - b.x) + Math.abs(u.z - b.z); if (q < m) { m = q; best = u } } if (!best) return; const a = this.roadBy(best), c = this.roadBy(b); if (a >= 0 && c >= 0 && this.traffic.dispatch(15, a, c, b.id)) this.emergencies.set(b.id, 'fire') }

  private lastFlood = -99
  private advise() {
    const s = this.stats, f = this.flood; if (f.flooded > 120 && this.day - this.lastFlood > 10) { this.lastFlood = this.day; let bi = 0, bv = 0; for (let i = 0; i < NN; i++) if (f.d[i] > bv && this.w.bld[i]) { bv = f.d[i]; bi = i } this.note('bad', msg('Flooding in {0}: {1} m in the worst streets.', this.w.placeName(bi), bv.toFixed(1)), [bi % N, (bi / N) | 0]) }
    if (this.day % 9 !== 0) return; if (s.power[0] < s.power[1]) this.note('warn', this.grows ? 'Power demand exceeds supply. Rolling blackouts slow growth.' : 'Power demand exceeds supply. Homes and shops are going dark.'); else if (s.water[0] < s.water[1]) this.note('warn', this.grows ? 'Clean water is running short. Build a water works.' : 'Clean water is running short. Ask for a water works under Projects.'); else if (this.traffic.flow < 0.42) this.note('warn', 'Macet: traffic is close to gridlock on the main corridors.'); else if (s.unemployment > 0.16) this.note('warn', this.grows ? 'Unemployment is climbing. Zone more offices, shops or industry.' : 'Unemployment is climbing. Lower business taxes so shops and offices hire.'); else if (this.grows && s.demand.R > 0.72) this.note('info', 'Families are looking for homes. Zone more residential land.')
  }
  private checkMission() { const m = this.missions[this.mission]; if (!m) return; if (m.goals.every((g) => (g.below ? g.now(this) <= g.target : g.now(this) >= g.target))) { this.missionDone.push(m.id); this.money += m.reward; this.office.favour(0.05); this.note('good', msg('Mission complete: {0}. Rp {1} M released.', m.title, m.reward)); this.mission++; this.undos = []; this.dryDays = 0; if (this.mission === this.missions.length && !this.base) this.extend(); this.onMission(this.mission); if (this.mission >= this.missions.length) { this.ended = true } } }
  /** The seven missions are done: set five more, measured against the city as it stands. */
  private extend() {
    const st = this.stats; this.base ??= { pop: st.pop, riders: Math.max(4000, this.transit.riders), park: st.cov.park, happy: st.happy, drain: this.count(this.w.drain), safe: st.cov.police, day: this.day }
    this.missions = [...missionsFor(this.w.area, !!this.w.real), ...secondTerm(this.base)]; this.ended = this.mission >= this.missions.length
  }
  /** Start a situation that passes by itself. */
  spell(name: string, days: number, fx: Spell['fx']) { this.spells = [...this.spells.filter((p) => p.name !== name), { name, until: this.day + days, fx }]; this.refresh() }
  /** Put a policy in force or drop it. Returns an error string or ''. */
  policy(id: string): string {
    if (this.policies.includes(id)) this.policies = this.policies.filter((p) => p !== id); else { if (this.policies.length >= MAX_POLICIES) return msg('Only {0} policies can run at once', MAX_POLICIES); if (!this.spend(POLICY_FEE)) return 'Not enough money'; this.policies = [...this.policies, id] }
    this.refresh(); this.economy(false); return ''
  }
  /** Works out what policies and situations add up to. Rubbish on the streets blocks drains, so collection counts for the ground too. */
  private refresh() { this.fx = combined(this); this.fx.riders *= this.grade.transit; this.fx.happy += (this.grade.transit - 1) * 0.04; this.flood.soak = this.fx.soak * (0.8 + 0.2 * this.fx.waste) }
  mood(v: number) { for (const b of this.w.buildings.values()) b.happy = clamp(b.happy + v * 2, 0, 1) }

  // ---- queries used by missions and UI ----
  count(a: Uint8Array) { let n = 0; for (let i = 0; i < NN; i++) if (a[i]) n++; return n }
  countIn(a: Uint8Array, x0: number, z0: number, x1: number, z1: number) { let n = 0; for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (a[idx(x, z)]) n++; return n }
  countDef(ids: string[], x0: number, z0: number, x1: number, z1: number) { let n = 0; for (const b of this.w.buildings.values()) if (ids.includes(b.def) && b.prog >= 1 && b.x >= x0 && b.x <= x1 && b.z >= z0 && b.z <= z1) n++; return n }
  countRiverWall() { let n = 0; for (let i = 0; i < NN; i++) if (this.w.wallC[i] && this.w.terrain[i] === Terrain.River) n++; return n }
  countSeaWall() { let n = 0; for (let i = 0; i < NN; i++) if (this.w.wallC[i] && this.w.terrain[i] === Terrain.Land) n++; return n }
  coastal(x: number, z: number) { if (!inside(x, z) || this.w.terrain[idx(x, z)] !== Terrain.Land) return false; for (let d = 0; d < 4; d++) if (inside(x + DX[d], z + DZ[d]) && this.w.terrain[idx(x + DX[d], z + DZ[d])] === Terrain.Sea) return true; return false }

  // ---- undo ----
  private undos: Undo[] = []
  get canUndo() { return this.undos.length }
  /** Runs one player action and remembers how to take it back. */
  act(f: () => string | null): string | null {
    const w = this.w, was = UNDO.map((k) => w[k].slice()), money = this.money, added: number[] = [], removed: Building[] = [], a = (b: Building) => { added.push(b.id) }, d = (b: Building) => { removed.push({ ...b }) }
    w.onAdd.push(a); w.onRemove.push(d); let e: string | null; try { e = f() } finally { w.onAdd.splice(w.onAdd.indexOf(a), 1); w.onRemove.splice(w.onRemove.indexOf(d), 1) }
    if (e !== '') return e; const cells: Undo['cells'] = []; UNDO.forEach((k, q) => { const o = was[q], n = w[k]; for (let i = 0; i < NN; i++) if (o[i] !== n[i]) cells.push([q, i, o[i]]) })
    if (cells.length || added.length || removed.length) { this.undos.push({ cells, added, removed, cost: money - this.money }); if (this.undos.length > 20) this.undos.shift() } return e
  }
  /** Takes back the last action, money included. Returns an error string or ''. */
  undo(): string {
    const u = this.undos.pop(), w = this.w; if (!u) return 'Nothing to undo'; if (u.added.some((id) => !w.buildings.has(id))) return 'That building is already gone'
    for (const id of u.added) w.remove(id)
    // anything that grew on the spot since makes way for what stood there
    const clear = (i: number) => { const id = w.bld[i]; if (id) w.remove(id) }; for (const b of u.removed) { const [a, h] = w.size(DEFS[b.def], b.rot); for (let k = 0; k < h; k++) for (let j = 0; j < a; j++) clear(idx(b.x + j, b.z + k)) } for (const [q, i, v] of u.cells) if (v && (UNDO[q] === 'road' || UNDO[q] === 'rail')) clear(i)
    for (const b of u.removed) w.add(b.def, b.x, b.z, b.rot, b)
    for (const [q, i, v] of u.cells) { w[UNDO[q]][i] = v; w.touch(i % N, (i / N) | 0); if (UNDO[q] === 'road') for (const f of w.onCell) f(i) }
    for (const b of u.removed) if (b.fire > 0) this.burning.add(b.id)
    w.roadV++; w.railV++; w.bldV++; w.zoneV++; w.floodV++; if (this.mode === 'campaign') this.money += u.cost; return ''
  }

  // ---- player actions; each returns an error string or '' ----
  roadCost(x: number, z: number, t: number) { const i = idx(x, z), old = this.w.road[i]; if (old === t) return 0; const wet = this.w.terrain[i] === Terrain.River ? 4 : 1; return Math.max(1, ROADS[t].cost * wet - (old ? ROADS[old].cost * 0.5 * wet : 0)) }
  canRoad(x: number, z: number) { if (!inside(x, z)) return 'Outside the city'; const i = idx(x, z), id = this.w.bld[i]; if (this.w.terrain[i] === Terrain.Sea) return 'Too deep to build'; if (id && DEFS[this.w.buildings.get(id)!.def].cat !== 'grown') return 'Blocked by a public building'; return '' }
  layRoad(path: [number, number][], t: number): string {
    let c = 0; for (const [x, z] of path) { const e = this.canRoad(x, z); if (e) return e; c += this.roadCost(x, z, t); const id = this.w.bld[idx(x, z)]; if (id) c += DEFS[this.w.buildings.get(id)!.def].w ** 2 * 6 } if (!this.spend(c)) return 'Not enough money'
    const fresh = new Set(path.map(([x, z]) => idx(x, z)).filter((i) => !this.w.road[i])); path.forEach(([x, z], k) => { const i = idx(x, z), id = this.w.bld[i]; if (id) this.w.remove(id); let dir = 0; if (t === Road.OneWay) { const n = path[k + 1] ?? null, p = path[k - 1] ?? null, a = n ? [n[0] - x, n[1] - z] : p ? [x - p[0], z - p[1]] : [0, 1]; for (let d = 0; d < 4; d++) if (DX[d] === a[0] && DZ[d] === a[1]) dir = d + 1 } const bw = this.w.busway[i], st = this.w.station[i]; this.w.setRoad(x, z, t, dir); if (t === Road.Arterial) { this.w.busway[i] = bw; this.w.station[i] = st } }); this.w.joinPath(path, fresh); return ''
  }
  layRail(path: [number, number][], t: number): string { let c = 0; for (const [x, z] of path) { if (!inside(x, z)) return 'Outside the city'; const i = idx(x, z); if (this.w.terrain[i] === Terrain.Sea) return 'Too deep to build'; if (this.w.bld[i]) return 'Track cannot cross buildings. Follow a road or open land'; if (this.w.rail[i] && this.w.rail[i] !== t) return 'Another line is in the way'; if (!this.w.rail[i]) c += TRACK_COST[t] } if (!this.spend(c)) return 'Not enough money'; for (const [x, z] of path) { const i = idx(x, z); if (this.w.station[i] === 1) this.w.station[i] = 0; this.w.rail[i] = t; this.w.touch(x, z) } this.w.railV++; return '' }
  station(x: number, z: number): string { const i = idx(x, z), r = this.w.rail[i]; if (r) { if (this.w.station[i] === 2) return 'Already a station'; let m = 0; for (let d = 0; d < 4; d++) if (inside(x + DX[d], z + DZ[d]) && this.w.rail[idx(x + DX[d], z + DZ[d])] === r) m |= 1 << d; if ([3, 6, 12, 9].includes(m)) return 'Stations need straight track'; if (!this.spend(PRICES.station[r])) return 'Not enough money'; this.w.station[i] = 2; this.w.railV++; this.w.touch(x, z); return '' } return 'Place stations on elevated track' }
  halte(x: number, z: number): string { const i = idx(x, z); if (!this.w.busway[i]) return 'Shelters go on a busway lane'; if (this.w.station[i]) return 'Already a shelter'; const m = this.w.mask(x, z); if (!this.w.through(m)) return 'Shelters need a straight, uninterrupted cell'; if (this.w.lowRail(i)) return 'The railway is too low here for a shelter'; if (!this.spend(PRICES.halte)) return 'Not enough money'; this.w.station[i] = 1; this.w.roadV++; this.w.touch(x, z); return '' }
  busway(path: [number, number][]): string { const p = path.filter(([x, z]) => inside(x, z) && this.w.road[idx(x, z)] === Road.Arterial && !this.w.busway[idx(x, z)]); if (!p.length) return 'Busway lanes run on arterial roads'; if (!this.spend(p.length * PRICES.busway)) return 'Not enough money'; for (const [x, z] of p) { this.w.busway[idx(x, z)] = 1; this.w.touch(x, z) } this.w.roadV++; return '' }
  paintZone(cells: [number, number][], zone: number): string { const c = cells.filter(([x, z]) => { if (!inside(x, z)) return false; const i = idx(x, z); return this.w.terrain[i] === Terrain.Land && !this.w.road[i] && this.w.zone[i] !== zone && !(this.w.bld[i] && DEFS[this.w.buildings.get(this.w.bld[i])!.def].cat !== 'grown') }); if (!c.length) return ''; if (!this.spend(c.length * PRICES.zone)) return 'Not enough money'; for (const [x, z] of c) this.w.zone[idx(x, z)] = zone; this.w.zoneV++; return '' }
  drain(path: [number, number][]): string { const p = path.filter(([x, z]) => inside(x, z) && this.w.terrain[idx(x, z)] === Terrain.Land && !this.w.drain[idx(x, z)]); if (!p.length) return 'Already drained'; if (!this.spend(p.length * PRICES.drain)) return 'Not enough money'; for (const [x, z] of p) { const i = idx(x, z); this.w.drain[i] = 1; this.w.touch(x, z) } this.w.floodV++; return '' }
  walls(path: [number, number][], sea: boolean): string { const p = path.filter(([x, z]) => inside(x, z) && !this.w.wallC[idx(x, z)] && (sea ? this.coastal(x, z) : this.w.terrain[idx(x, z)] === Terrain.River)); if (!p.length) return sea ? 'Sea walls go on the shoreline' : 'Normalisation applies to river cells'; if (!this.spend(p.length * (sea ? PRICES.seawall : PRICES.riverwall))) return 'Not enough money'; for (const [x, z] of p) { this.w.wallC[idx(x, z)] = 1; this.w.touch(x, z) } this.w.floodV++; return '' }
  locked(d: BDef) { return this.mode === 'campaign' && !!d.unlock && this.stats.pop < d.unlock }
  place(def: string, x: number, z: number, rot: number): string { const d = DEFS[def]; if (this.locked(d)) return msg('Unlocks at {0} residents', '#' + d.unlock); if (!this.w.canPlace(d, x, z, rot)) return 'Needs clear, dry land'; const [w, h] = this.w.size(d, rot); for (let k = 0; k < h; k++) for (let j = 0; j < w; j++) if (this.works.reserved(idx(x + j, z + k))) return 'A public project needs this land'; if (this.w.roadNear(x, z, w, h) < 0 && def !== 'pond') return 'Needs road access'; if (!this.spend(d.cost)) return 'Not enough money'; this.w.add(def, x, z, rot, { tint: tintFor(Math.random), prog: this.mode === 'sandbox' ? 0.6 : 0 }); return '' }
  /** Take buildings down in the campaign. The kelurahan remembers people who had to leave. */
  evict(ids: Iterable<number>) {
    const lost = new Map<string, number>(); for (const id of ids) { const b = this.w.buildings.get(id); if (!b) continue; if (b.pop + b.jobs > 0) { const n = this.w.placeName(idx(b.x, b.z)); lost.set(n, (lost.get(n) ?? 0) + b.pop) } this.w.remove(id) }
    for (const [n, pop] of lost) this.office.hurt(n, 0.02 + (pop / Math.max(400, this.wards.find((q) => q.name === n)?.pop ?? 0)) * 3)
  }
  bulldoze(cells: [number, number][]): string { let n = 0; const ids = new Set<number>(); const go: number[] = []; for (const [x, z] of cells) { if (!inside(x, z)) continue; const i = idx(x, z); if (this.w.bld[i]) ids.add(this.w.bld[i]); else if (this.grows && (this.w.rail[i] || this.w.road[i] || this.w.drain[i] || this.w.wallC[i] || this.w.zone[i])) go.push(i) } for (const id of ids) { const c = DEFS[this.w.buildings.get(id)!.def].cat; if (c === 'landmark' && this.mode === 'campaign') return 'Landmarks are protected' } if (!this.spend((ids.size * 2 + go.length) * PRICES.bulldoze)) return 'Not enough money'; n += ids.size; if (this.grows) for (const id of ids) this.w.remove(id); else this.evict(ids); for (const i of go) { const x = i % N, z = (i / N) | 0; if (this.w.rail[i]) { this.w.rail[i] = 0; if (this.w.station[i] === 2) this.w.station[i] = 0; this.w.railV++; this.w.touch(x, z) } else if (this.w.road[i]) this.w.setRoad(x, z, 0); else { if (this.w.drain[i] || this.w.wallC[i]) { this.w.drain[i] = this.w.wallC[i] = 0; this.w.floodV++; this.w.touch(x, z) } this.w.zone[i] = 0; this.w.zoneV++ } n++ } return n ? '' : this.grows ? 'Nothing here' : 'Only buildings can be cleared here' }
}
export { Rail }
