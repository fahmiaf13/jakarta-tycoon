import * as THREE from 'three'
import { idx, wx } from './core/constants'
import { DEFS } from './world/catalog'
import { jobCost, jobDays } from './sim/desk'
import { DEPTS, type Dept } from './sim/govern'
import { rebuildCost, Simulation, type Mode } from './sim/simulation'
import { generate } from './world/mapgen'
import { AREAS } from './world/areas'
import { loadReal } from './world/real'
import type { Sky as Weather } from './sim/weather'
import { makeLeafAtlas, makeSignAtlas, makeTextureArrays } from './render/textures'
import { U, bindTextures } from './render/uber'
import { Sky } from './render/sky'
import { Post, QUALITY, type Quality } from './render/post'
import { ModelStore } from './render/instances'
import { CityView } from './render/cityview'
import { Movers } from './render/movers'
import { Effects } from './render/fx'
import { Overlay, type OverlayId } from './render/overlay'
import { CameraRig, type CamMode } from './input/camera'
import { Tools, pickBuilding, pickGround, toCell, toolOverlay, type Tool } from './input/tools'
import { useUI, type Snapshot } from './ui/store'
import * as db from './save/db'
import { SCENE } from './ui/looks'
import { probe, STEPS, type Probe } from './ui/guide'
import { Sound, type Cue } from './audio/sound'

/** Sound of a finished build gesture; anything not listed lands like a building. */
const BUILT: Partial<Record<Tool['k'], Cue>> = { road: 'road', busway: 'road', rail: 'road', drain: 'road', zone: 'zone', bulldoze: 'demolish' }
const TIERS: Quality[] = ['low', 'medium', 'high', 'ultra']
const frame = () => new Promise<void>((r) => setTimeout(r, 0))

/** Owns the renderer, the frame loop and the bridge between simulation, input and UI. */
export class Engine {
  private r: THREE.WebGLRenderer; private scene = new THREE.Scene(); private sky!: Sky; private post!: Post; private store = new ModelStore(); private view!: CityView; private movers!: Movers; private fx!: Effects; private overlay!: Overlay
  rig!: CameraRig; tools!: Tools; sim!: Simulation; private quality: Quality = 'high'; private scale = 1; private last = 0; private frames = 0; private camSig = ''; private shadowTick = 0; private uiAt = 0; private saveAt = 0; private selId: number | null = null; private down = { x: 0, y: 0, b: -1, moved: false }; private userOverlay: OverlayId = 'none'; private perf = { t: 0, n: 0, slow: 0, fast: 0 }; private abort = new AbortController(); private started = false; private loadingCity = false
  private canvas: HTMLCanvasElement
  /** the store this engine publishes to, reachable from the dev console */
  readonly ui = useUI
  readonly sound = new Sound(useUI.getState().sound); private lastEvent: unknown = null; private offSound = useUI.subscribe((s, p) => { if (s.sound !== p.sound) this.sound.setVolumes(s.sound) })
  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }); this.r.shadowMap.enabled = true; this.r.shadowMap.autoUpdate = false; this.r.toneMapping = THREE.NoToneMapping; this.r.toneMappingExposure = 1.7; this.r.info.autoReset = false
    this.scene.fog = new THREE.FogExp2(0xffffff, 0.0002)
  }
  async init() {
    const ui = useUI.getState(), step = async (p: number, t: string) => { ui.set({ loading: p, loadingText: t }); await frame() }
    this.quality = ui.quality
    await step(0.08, 'Mixing concrete, asphalt and terracotta'); const arr = makeTextureArrays(this.r, this.quality === 'low' ? 256 : 512)
    await step(0.25, 'Painting shop signs'); bindTextures(arr, makeSignAtlas(), makeLeafAtlas())
    await step(0.32, 'Raising the sun over Tanjung Priok'); this.sky = new Sky(this.scene, this.r); this.overlay = new Overlay(); this.movers = new Movers(); this.fx = new Effects(); this.tools = new Tools(this.store); this.scene.add(this.movers.group, this.fx.group, this.tools.group)
    await step(0.45, 'Laying out the city'); if (ui.area === 'selatan') await loadReal(); const sim = new Simulation('campaign', generate(ui.area)); sim.bootstrap()
    await step(0.6, 'Building ten million homes, roughly'); this.rig = new CameraRig(sim.w); this.attach(sim)
    this.post = new Post(this.r, this.scene, this.rig.cam, this.quality); this.applyQuality(this.quality); this.menuShot()
    await step(0.8, 'Opening the roads'); this.view.sync(0, 1e9); for (let k = 0; k < 3; k++) { this.rig.update(0.016, innerWidth / innerHeight); this.view.field.update(this.rig.cam, 60); this.store.pump(1e9) }
    await step(0.92, 'Compiling the light'); this.bind(); this.last = performance.now(); this.started = true; this.r.setAnimationLoop(this.loop)
    await new Promise((r) => setTimeout(r, 400)); ui.set({ loading: 1, screen: 'menu' })
  }
  private menuShot() { this.rig.setMode('orbit'); this.rig.idle = true; const [x, z] = AREAS[this.sim.w.area].shot; this.rig.snap({ x: wx(x), z: wx(z), span: 260, yaw: 0.5, pitch: 0.3, fov: 38 }) }
  private attach(sim: Simulation) {
    if (this.view) this.view.dispose()
    this.sim = sim; this.view = new CityView(sim.w, this.store); this.view.field.lodScale = QUALITY[this.quality].lod; this.scene.add(this.view.group); this.rig?.setWorld(sim.w); this.selId = null; this.route = null; this.tools.route = null; this.movers.peds = []; this.camSig = ''
    sim.traffic.cap = Math.round(QUALITY[this.quality].cars * (sim.w.real ? 1.5 : 1)); sim.weather.onThunder = () => { this.fx.strike(this.rig.focus); this.sound.thunder() }
    const live = () => useUI.getState().screen === 'game'; sim.onNote = (n) => { if (live()) this.sound.note(n); this.push() }; sim.onMission = () => this.sound.cue('mission'); sim.onSeason = () => { if (live()) void this.saveGame(this.ballot) }
  }
  // ---- session control ----
  private async swap(make: () => Promise<Simulation | null>, text: string) {
    if (this.loadingCity) return false; this.loadingCity = true; const ui = useUI.getState(); ui.set({ screen: 'loading', loading: 0.35, loadingText: text }); await new Promise((r) => setTimeout(r, 60))
    try { const s = await make(); if (!s) { this.toast('That save could not be opened'); ui.set({ screen: 'menu' }); return false } this.attach(s); this.view.sync(performance.now() / 1000, 1e9); this.rig.idle = false; this.rig.setMode('iso'); const [cx, cz] = AREAS[s.w.area].start; this.rig.snap({ x: wx(cx), z: wx(cz), span: 420, yaw: Math.PI / 4, pitch: 0.62, fov: 20 }); this.setTool({ k: 'select' }); this.saveAt = performance.now() / 1000 + 90; ui.set({ screen: 'game', loading: 1, cam: 'iso', paused: false }); this.push(); return true }
    catch (e) { console.error(e); this.toast('That city could not be opened'); ui.set({ screen: 'menu' }); return false }
    finally { this.loadingCity = false }
  }
  async newGame(mode: Mode) { useUI.getState().set({ guide: -1 }); const ok = await this.swap(async () => { const a = useUI.getState().area; if (a === 'selatan') await loadReal(); const s = new Simulation(mode, generate(a)); s.bootstrap(); return s }, mode === 'campaign' ? 'Swearing in the governor' : 'Unrolling a blank permit'); if (ok && mode === 'campaign' && !useUI.getState().taught) this.teach(0); return ok }
  loadGame(slot: string) { useUI.getState().set({ guide: -1 }); return this.swap(() => db.load(slot), 'Reopening the city') }
  /** A lost city is not saved over the one before it. */
  private get lost() { return this.sim.office.result?.won === false }
  private get auto() { const a = this.sim.w.area; return `auto-${this.sim.mode}${a === 'classic' ? '' : `-${a}`}` }
  async saveGame(slot: string) { try { await db.save(slot, this.sim); useUI.getState().set({ saved: Date.now() }); if (!slot.startsWith('auto')) { this.toast('City saved'); this.sound.cue('saved') } } catch (e) { console.error(e); this.toast('Saving failed: browser storage is unavailable') } }
  async toMenu() { if (!this.lost) await this.saveGame(this.auto); this.setTool({ k: 'select' }); this.setOverlay('none'); this.menuShot(); this.select(null); useUI.getState().set({ screen: 'menu', paused: false, guide: -1 }) }
  toast(text: string) { useUI.getState().set({ toast: { text, id: performance.now() } }) }

  // ---- commands from the UI ----
  setTool(t: Tool) { this.tools.setTool(t); useUI.getState().set({ tool: t, hint: null }); if (t.k !== 'select') this.select(null); const o = toolOverlay(t); this.overlay.set(o === 'none' ? this.userOverlay : o) }
  setOverlay(o: OverlayId) { this.userOverlay = o; this.overlay.set(o); useUI.getState().set({ overlay: o }) }
  setCam(m: CamMode) { this.rig.setMode(m); useUI.getState().set({ cam: m }) }
  get userOverlayId() { return this.userOverlay }
  undo() { if (!this.sim.canUndo) return; const e = this.sim.undo(); if (e) { this.toast(e); this.sound.cue('error') } else { this.toast('Undone'); this.sound.cue('zone'); if (this.selId !== null && !this.sim.w.buildings.has(this.selId)) this.select(null) } this.push() }
  policy(id: string) { const e = this.sim.policy(id); if (e) { this.toast(e); this.sound.cue('error') } else this.sound.cue('zone'); this.push() }
  fund(id: Dept, v: number) { this.sim.fund(id, v); this.push() }
  /** After an election: start the next term, or go back to the save made when the campaign began. */
  carryOn() { this.sim.office.carryOn(); this.sound.cue('mission'); this.push() }
  private get ballot() { return `auto-vote-${this.sim.w.area}` }
  async retry() { const slot = this.ballot; if (!(await this.loadGame(slot))) this.toast('No save from before this election') }
  private route: number | null = null
  /** Mark where a project goes and fly there; the same one again, or null, clears it. */
  /** Called after every frame, for whatever the interface pins to the map. */ private after: (() => void) | null = null
  eachFrame(f: () => void) { this.after = f; return () => { if (this.after === f) this.after = null } }
  private spot = new THREE.Vector3()
  /** Where a cell is on the screen, or null when it is behind the camera. */
  screen(x: number, z: number): [number, number] | null { const X = wx(x), Z = wx(z), v = this.spot.set(X, this.sim.w.h(X, Z) + 6, Z).project(this.rig.cam); return v.z > 1 ? null : [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight] }
  /** Mark a proposal on the map, or unmark it; `fly` brings the camera along. */
  showRoute(id: number | null, fly = true) {
    const site = id === null || id === this.route ? undefined : this.sim.sites.open.find((q) => q.id === id); if (site) { this.route = site.id; this.tools.route = { cells: [], stops: [], high: false, site }; if (this.tools.tool.k !== 'select') this.setTool({ k: 'select' }); if (fly) this.goto(site.x, site.z, 300); this.push(); return }
    const p = id === null || id === this.route ? undefined : [...this.sim.works.open, ...this.sim.works.active].find((q) => q.id === id); this.route = p ? p.id : null; this.tools.route = p ? { cells: p.cells, stops: p.stops, high: p.kind === 'rail' } : null
    if (p) { if (this.tools.tool.k !== 'select') this.setTool({ k: 'select' }); const x = p.cells.map((c) => c % 128), z = p.cells.map((c) => c >> 7), a = Math.min(...x), b = Math.max(...x), c = Math.min(...z), d = Math.max(...z); if (fly) this.goto((a + b) / 2, (c + d) / 2, Math.max(260, Math.max(b - a, d - c) * 26)) } this.push()
  }
  approve(id: number) { const e = this.sim.works.approve(id); if (e) { this.toast(e); this.sound.cue('error') } else { this.sound.cue('build'); if (this.route === id) this.showRoute(null) } this.push() }
  reject(id: number) { this.sim.works.reject(id); if (this.route === id) this.showRoute(null); this.sound.cue('demolish'); this.push() }
  /** Public buildings: sign one, turn it down, look for another plot, or ask for one. */
  approveSite(id: number) { const e = this.sim.sites.approve(id); if (e) { this.toast(e); this.sound.cue('error') } else { this.sound.cue('build'); if (this.route === id) this.showRoute(null) } this.push() }
  rejectSite(id: number) { this.sim.sites.reject(id); if (this.route === id) this.showRoute(null); this.sound.cue('demolish'); this.push() }
  otherSite(id: number) { const e = this.sim.sites.other(id); this.answer(e); if (!e) { this.route = null; this.showRoute(id) } }
  askSite(def: string, ward: string) { const e = this.sim.sites.ask(def, ward); this.answer(e); if (!e) { this.toast('Drawn up. Decide under Projects'); const p = this.sim.sites.open[this.sim.sites.open.length - 1]; this.showRoute(p.id); useUI.getState().set({ pin: 's' + p.id, ...(ward ? { tab: 'works' } : {}) }) } }
  /** Send a crew to a report or call it back; take on or let go an extra crew. */
  /** Send a crew and go and watch, or call it back. */
  sendCrew(id: number) { const d = this.sim.desk; this.answer(d.send(id)); const r = d.reports.find((q) => q.id === id), at = r?.left ? d.at(r) : undefined; if (at) { useUI.getState().set({ pin: '' }); this.watch(at[0], at[1]) } }
  staff(n: 1 | -1) { this.answer(this.sim.desk.staff(n)) }
  private answer(e: string) { if (e) { this.toast(e); this.sound.cue('error') } else this.sound.cue('zone'); this.push() }
  prioritise(name: string) { const e = this.sim.prioritise(name); if (e) { this.toast(e); this.sound.cue('error') } else this.sound.cue('zone'); this.push() }
  rebuild(id: number) { const e = this.sim.rebuild(id); if (e) { this.toast(e); this.sound.cue('error') } else { this.toast('Rebuilding has started'); this.sound.cue('build') } this.push() }
  private lesson: Probe | null = null
  /** Move the lessons on, or end them with −1. */
  teach(n: number) { this.lesson = n >= 0 && n < STEPS.length ? probe(this) : null; useUI.getState().set(this.lesson ? { guide: n } : { guide: -1, taught: true }) }
  private lessons() { const n = useUI.getState().guide; if (n < 0 || !this.lesson) return; if (STEPS[n].done(probe(this), this.lesson)) this.teach(n + 1) }
  setSpeed(s: number) { this.sim.speed = s; this.push() }
  setTax(i: number, v: number) { this.sim.tax[i] = v; this.push() }
  setHour(h: number | null) { this.sim.lockHour = h !== null; if (h !== null) this.sim.hour = h; this.push() }
  setWeather(k: Weather | null) { const w = this.sim.weather; w.locked = k !== null; if (k) w.set(k, 60); this.push() }
  choose(i: number) { const e = this.sim.event; if (!e) return; this.sim.event = null; e.choices[i].run(this.sim); this.push() }
  /** Go and see what happens on a street, from a side where nothing is in the way. */
  watch(x: number, z: number) { this.rig.watch(wx(x), wx(z), SCENE) }
  goto(x: number, z: number, span = 260) { this.rig.goto(wx(x), wx(z), span) }
  select(id: number | null) { this.selId = id; this.tools?.select(this.sim, id); this.push() }
  demolish() { if (this.selId === null) return; const b = this.sim.w.buildings.get(this.selId); if (!b) return; const go = () => this.sim.bulldoze([[b.x, b.z]]), e = this.sim.grows ? this.sim.act(go) : go(); if (e) { this.toast(e); this.sound.cue('error') } else { this.sound.cue('demolish'); this.select(null) } }
  setQuality(q: Quality) { this.scale = 1; this.applyQuality(q); useUI.getState().set({ quality: q }) }
  private applyQuality(q: Quality) {
    const o = QUALITY[q]; if (q !== this.quality) { this.quality = q; this.post.setQuality(q) }
    this.view.field.lodScale = o.lod; this.view.field.dirty = true; this.sim.traffic.cap = Math.round(o.cars * (this.sim.w.real ? 1.5 : 1)); this.movers.pedCap = o.peds
    const s = this.sky.sun.shadow; if (s.mapSize.x !== o.shadow) { s.mapSize.set(o.shadow, o.shadow); s.map?.dispose(); s.map = null } this.resize()
  }
  private resize = () => { const dpr = Math.min(devicePixelRatio || 1, QUALITY[this.quality].dpr) * this.scale; this.r.setPixelRatio(dpr); this.r.setSize(innerWidth, innerHeight, false); this.post.composer.setSize(innerWidth, innerHeight, false); this.camSig = '' }

  // ---- input ----
  private bind() {
    const c = this.canvas, o = { signal: this.abort.signal }, rig = this.rig, live = () => useUI.getState().screen === 'game' && !useUI.getState().paused
    addEventListener('resize', this.resize, o); c.addEventListener('contextmenu', (e) => e.preventDefault(), o)
    addEventListener('pointermove', (e) => { rig.pointer.x = e.clientX; rig.pointer.y = e.clientY; rig.pointer.inside = live(); if (this.down.b >= 0) { const dx = e.movementX, dy = e.movementY; if (Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > 4) this.down.moved = true; if (this.down.moved) { if (this.down.b === 2) rig.rotate(dx, dy); else if (this.down.b === 1 || (this.down.b === 0 && this.tools.tool.k === 'select')) rig.pan(dx, dy, innerHeight) } } }, o)
    document.addEventListener('pointerleave', () => { rig.pointer.inside = false }, o); addEventListener('blur', () => { rig.keys.clear(); rig.pointer.inside = false }, o)
    c.addEventListener('pointerdown', (e) => { if (!live()) return; c.setPointerCapture(e.pointerId); this.down = { x: e.clientX, y: e.clientY, b: e.button, moved: false }; if (e.button === 0) { this.tools.move(toCell(pickGround(rig.cam, e.clientX, e.clientY, this.sim))); this.tools.down() } }, o)
    c.addEventListener('pointerup', (e) => {
      const d = this.down; this.down = { ...d, b: -1 }; if (!live()) return
      if (d.b === 0) { if (this.tools.tool.k === 'select') { if (!d.moved) useUI.getState().set({ pin: '' }); if (!d.moved) this.select(pickBuilding(rig.cam, e.clientX, e.clientY, this.sim)) } else { const k = this.tools.tool.k, r = this.tools.up(this.sim); if (r) { this.toast(r); this.sound.cue('error') } else if (r === '') this.sound.cue(BUILT[k] ?? 'build'); this.push() } }
      if (d.b === 2 && !d.moved) { if (!this.tools.cancel()) { if (this.tools.tool.k !== 'select') this.setTool({ k: 'select' }); else this.select(null) } }
    }, o)
    c.addEventListener('dblclick', (e) => { if (!live() || this.tools.tool.k !== 'select') return; const id = pickBuilding(rig.cam, e.clientX, e.clientY, this.sim); if (id === null) return; const b = this.sim.w.buildings.get(id)!, [x, z] = this.sim.w.centre(b); this.setCam('close'); rig.goto(x, z, Math.max(30, Math.min(140, DEFS[b.def].height * 1.6))) }, o)
    c.addEventListener('wheel', (e) => { e.preventDefault(); if (!live()) return; rig.zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * (e.ctrlKey ? 0.012 : 0.0035)), pickGround(rig.cam, e.clientX, e.clientY, this.sim)) }, { ...o, passive: false })
    addEventListener('keydown', (e) => {
      if (!live() || (e.target as HTMLElement).matches?.('input,textarea,select') || e.altKey) return; if (e.code === 'KeyZ') { e.preventDefault(); if (!e.repeat && this.sim.grows) this.undo(); return } if (e.metaKey || e.ctrlKey) return; rig.keys.add(e.code); if (e.repeat) return; const s = this.sim
      switch (e.code) {
        case 'Space': e.preventDefault(); this.setSpeed(s.speed ? 0 : 1); break
        case 'Digit1': this.setSpeed(1); break; case 'Digit2': this.setSpeed(2); break; case 'Digit3': this.setSpeed(4); break
        case 'KeyQ': rig.turn(-1); break; case 'KeyE': rig.turn(1); break
        case 'KeyR': this.tools.rot = (this.tools.rot + 1) & 3; break
        case 'KeyB': if (this.sim.grows) this.setTool({ k: 'bulldoze' }); break
        case 'KeyM': { const v = useUI.getState().sound; useUI.getState().set({ sound: { ...v, muted: !v.muted } }); break }
        case 'KeyP': useUI.getState().set({ photo: !useUI.getState().photo }); break
        case 'F1': case 'F2': case 'F3': case 'F4': e.preventDefault(); this.setCam((['iso', 'orbit', 'close', 'district'] as const)[+e.code[1] - 1]); break
        case 'Escape': if (useUI.getState().photo) useUI.getState().set({ photo: false }); else if (useUI.getState().pin) useUI.getState().set({ pin: '' }); else if (this.tools.cancel()) break; else if (this.tools.tool.k !== 'select') this.setTool({ k: 'select' }); else if (this.selId !== null) this.select(null); else useUI.getState().set({ paused: true }); break
      }
    }, o)
    addEventListener('keyup', (e) => rig.keys.delete(e.code), o)
    document.addEventListener('visibilitychange', () => { this.last = performance.now(); if (document.hidden && !this.lost && useUI.getState().screen === 'game') void this.saveGame(this.auto) }, o)
  }

  // ---- frame ----
  private loop = (t: number) => {
    const raw = (t - this.last) / 1000; this.last = t; const dt = Math.min(0.1, Math.max(0.001, raw)); const st = useUI.getState(), now = t / 1000, sim = this.sim, live = st.screen === 'game'
    if (this.loadingCity) return
    if (live) { if (!st.paused) sim.tick(dt) } else if (st.screen === 'menu') { sim.speed = 1; sim.lockHour = true; sim.hour = 17.35; sim.weather.locked = true; const e = sim.event, m = sim.mode; sim.event = null; sim.mode = 'sandbox'; sim.tick(dt); sim.mode = m; sim.event = e }
    this.rig.edgeScroll = st.edge; const dist = this.rig.update(dt, innerWidth / innerHeight), cam = this.rig.cam, W = sim.weather
    U.uTime.value = now; U.uSigT.value = sim.traffic.T; U.uWet.value = W.wet; U.uRain.value = W.rain; U.uWind.value = W.wind
    const mist = Math.max(0, 1 - Math.abs(sim.hour - 6.3) / 1.6) * 0.5, fog = this.scene.fog as THREE.FogExp2
    fog.density = (0.00012 + W.rain * 0.00042 + mist * 0.0003 + sim.stats.pollution * 0.00025) * Math.min(1, 950 / dist)
    this.sky.update({ hour: sim.hour, cover: W.cover, storm: W.storm, haze: 0.3 + sim.stats.pollution }, now, W.flash); this.sky.dome.position.copy(cam.position); this.sky.dome.scale.setScalar(cam.far * 0.009)
    this.view.water.reflect(this.sky.seaEnv, this.scene.environmentIntensity)
    const mt = this.view.ground.mountains; mt.color.copy(fog.color).multiplyScalar(0.72); mt.opacity = 0.55 * (1 - W.cover * 0.6)
    this.r.toneMappingExposure = 1.62 + W.storm * 0.35 * (1 - this.sky.night)
    if (this.frames % 8 === 0) this.view.construct(sim.building)
    this.view.sync(now, 3); this.view.rail.update(cam); this.store.pump(3)
    if (this.frames % 10 === 0) { sim.flood.write(this.view.water.data); this.view.water.upload(sim.flood.sea) }
    this.overlay.update(sim, now, dt)
    if (live) { this.tools.move(this.rig.pointer.inside ? toCell(pickGround(cam, this.rig.pointer.x, this.rig.pointer.y, sim)) : null); this.tools.update(sim); const h = this.tools.hint; if (h?.text !== st.hint?.text || h?.cost !== st.hint?.cost) st.set({ hint: h }) }
    // instance lists only change when the view or the city does
    const sig = [cam.position.x, cam.position.y, cam.position.z, this.rig.focus.x, this.rig.focus.z, cam.fov].map((v) => v.toFixed(2)).join(), moved = sig !== this.camSig, f = this.view.field
    if (moved || f.dirty || this.frames % 30 === 0) { this.camSig = sig; f.update(cam, 40) }
    const run = st.paused ? 0 : dt; this.movers.update(sim, cam, this.rig.focus, run, QUALITY[this.quality].lod); this.fx.update(sim, cam, this.rig.focus, run, Math.max(0.03, 1 - this.sky.night) * (1 - W.storm * 0.5), this.r.domElement.height)
    const ext = Math.min(1500, Math.max(26, this.rig.span * (innerWidth / innerHeight) * 0.62 + (cam.position.distanceTo(this.rig.focus) < 400 ? 40 : 0))), near = ext < 260
    this.sky.fitShadow(this.rig.focus.x, this.rig.focus.y, this.rig.focus.z, ext); this.movers.shadows(near)
    if (moved || near || ++this.shadowTick % 12 === 0 || W.flash > 0) this.r.shadowMap.needsUpdate = true
    this.r.info.reset(); this.post.composer.render(dt); this.frames++; this.post.bloom.luminanceMaterial.threshold = 2.1 - this.sky.night * 1.2
    this.after?.()
    if (live && sim.event && sim.event !== this.lastEvent) this.sound.cue('event'); this.lastEvent = sim.event
    this.sound.update(sim, cam, this.rig.focus, this.rig.span, { live, paused: st.paused, night: this.sky.night })
    if (now > this.uiAt) { this.uiAt = now + 0.25; this.push(); if (live) this.lessons() }
    if (live && !this.lost && now > this.saveAt) { this.saveAt = now + 90; void this.saveGame(this.auto) }
    this.adapt(raw)
  }
  /** Hold the frame rate by trading resolution first, then whole quality tiers. */
  private adapt(raw: number) {
    const p = this.perf; if (raw > 0.4 || document.hidden) return; p.t += raw; p.n++; if (p.t < 1.5) return; const ms = (p.t / p.n) * 1000; p.t = p.n = 0; useUI.getState().set({ fps: Math.round(1000 / ms) }); if (!useUI.getState().auto || useUI.getState().screen === 'loading') return
    if (ms > 24) { p.slow++; p.fast = 0 } else if (ms < 17.6) { p.fast++; p.slow = 0 } else p.slow = p.fast = 0
    if (p.slow >= 2) { p.slow = 0; if (this.scale > 0.7) { this.scale = Math.max(0.7, this.scale - 0.15); this.resize() } else { const i = TIERS.indexOf(this.quality); if (i > 0) this.setQuality(TIERS[i - 1]) } }
    if (p.fast >= 8 && this.scale < 1) { p.fast = 0; this.scale = Math.min(1, this.scale + 0.1); this.resize() }
  }
  get stats() { return { calls: this.r.info.render.calls, tris: this.r.info.render.triangles, geos: this.r.info.memory.geometries, tex: this.r.info.memory.textures, visible: this.view.field.visible, scale: this.scale, quality: this.quality, fps: useUI.getState().fps } }

  /** Publish an immutable snapshot for React. */
  push() {
    if (!this.started && !this.view) return; const s = this.sim, w = s.w, m = s.missions[s.mission]; let sel: Snapshot['sel'] = null
    if (this.selId !== null) { const b = w.buildings.get(this.selId); if (!b) { this.selId = null; this.tools.select(s, null) } else { const i = b.z * 128 + b.x; sel = { ...b, title: (b.src && w.real?.titles.get(b.src)) || '', land: s.land[i], pollution: s.poll[i], depth: s.flood.d[i], place: w.placeName(idx(b.x, b.z)), supply: Math.min(1, s.stats.power[0] / Math.max(1, s.stats.power[1])) } } }
    if (this.route !== null && ![...s.works.open, ...s.works.active, ...s.sites.open].some((p) => p.id === this.route)) { this.route = null; this.tools.route = null } const wanted = s.sites.wanted
    const goals = s.mode === 'campaign' && m ? m.goals.map((g) => { const n = g.now(s); return { text: g.text, now: n, target: g.target, pct: g.fmt === 'pct', below: !!g.below, done: g.below ? n <= g.target : n >= g.target } }) : []
    useUI.getState().set({ snap: { mode: s.mode, area: w.area, day: s.day, hour: s.hour, speed: s.speed, money: s.money, stats: { ...s.stats, demand: { ...s.stats.demand } }, tax: [...s.tax], sky: s.weather.kind, flow: s.traffic.flow, cars: s.traffic.n, buses: s.traffic.brtBuses, riders: s.transit.riders, brtRiders: s.transit.brtRiders, lines: s.transit.lines.length + s.traffic.brtLines.length, flooded: s.flood.flooded, stage: s.flood.stage, maxDepth: s.flood.maxDepth, mission: s.mission, missionId: m?.id ?? '', missionTitle: m?.title ?? '', brief: m?.brief ?? '', hint: m?.hint ?? '', reward: m?.reward ?? 0, goals, focus: m?.focus, missions: s.mode === 'campaign' && !s.base ? s.missions.length + 5 : s.missions.length, notes: s.notes.slice(0, 12), event: s.event, sel, history: s.history.slice(), ended: s.ended, lockHour: s.lockHour, lockWeather: s.weather.locked, policies: s.policies, spells: s.spells, undo: s.canUndo, ruins: s.ruins.map((r) => ({ id: r.id, name: DEFS[r.def].name, place: w.placeName(idx(r.x, r.z)), x: r.x, z: r.z, cost: rebuildCost(r.def) })), depts: DEPTS.map(({ id }) => ({ id, fund: s.funds[id], grade: s.grade[id], cost: s.deptCost(id) })), wards: s.wards, focusOn: s.focus, desk: { crews: s.desk.crews, busy: s.desk.busy, reports: s.desk.reports.map((r) => { return { id: r.id, kind: r.kind, ward: r.ward, sev: r.sev, left: r.left, cost: jobCost(r), days: jobDays(r), at: s.desk.at(r) } }) }, projects: [...s.works.active, ...s.works.open].map((p) => ({ id: p.id, kind: p.kind, title: p.title, gain: p.gain, cost: p.cost, days: p.days, left: p.days - Math.max(0, p.day), active: p.day >= 0, at: s.works.at(p), needed: p.day < 0 && !!m?.needs?.includes(p.kind) })), sites: s.sites.open.map((p) => ({ id: p.id, def: p.def, x: p.x, z: p.z, place: p.place, gain: p.gain, cost: p.cost, clear: p.clear, moved: p.moved, jobs: p.jobs, asked: p.asked, needed: s.sites.needed(p.def, wanted) })), rising: s.grows ? [] : [...s.building].flatMap((id) => { const b = w.buildings.get(id); return b && DEFS[b.def].cat !== 'grown' ? [{ id, def: b.def, x: b.x, z: b.z, place: w.placeName(idx(b.x, b.z)), prog: b.prog }] : [] }), route: this.route, office: { support: s.office.support, days: s.office.daysLeft, term: s.office.term, result: s.office.result, votes: Object.fromEntries(s.wards.map((q) => [q.name, s.office.vote(q)])) } } })
  }
  dispose() { this.offSound(); this.sound.dispose(); this.abort.abort(); this.r.setAnimationLoop(null); this.view?.dispose(); this.post?.composer.dispose(); this.r.dispose() }
}
