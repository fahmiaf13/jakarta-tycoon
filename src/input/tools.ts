import * as THREE from 'three'
import { CELL, N, Rail, Road, ROADS, Terrain, Zone, cellOf, idx, inside, wx } from '../core/constants'
import { msg } from '../core/lang'
import { DEFS } from '../world/catalog'
import type { Simulation } from '../sim/simulation'
import { PRICES } from '../sim/simulation'
import type { ModelStore } from '../render/instances'
import { ZONE_RGB, type OverlayId } from '../render/overlay'

export type Tool =
  | { k: 'select' } | { k: 'road'; t: number } | { k: 'zone'; t: number } | { k: 'build'; def: string } | { k: 'rail'; t: number }
  | { k: 'busway' } | { k: 'halte' } | { k: 'station' } | { k: 'drain' } | { k: 'riverwall' } | { k: 'seawall' } | { k: 'bulldoze' }
export type Cell = [number, number]
export interface Hint { text: string; cost: number; ok: boolean }

const RECT = new Set(['zone', 'bulldoze', 'seawall', 'riverwall']), LINE = new Set(['road', 'rail', 'busway', 'drain'])
export const toolOverlay = (t: Tool): OverlayId => {
  if (t.k === 'zone') return 'zones'; if (t.k === 'busway' || t.k === 'halte' || t.k === 'rail' || t.k === 'station') return 'transit'; if (t.k === 'drain' || t.k === 'riverwall' || t.k === 'seawall') return 'drain'
  if (t.k === 'build') { const d = DEFS[t.def]; if (t.def === 'pump' || t.def === 'pond') return 'flood'; const c = d.cover?.[0].kind; if (c && c !== 'faith' && d.cat !== 'landmark') return c }
  return 'none'
}

/** Turns pointer cells into previews and, on release, into simulation commands. */
export class Tools {
  group = new THREE.Group(); tool: Tool = { k: 'select' }; rot = 0; hint: Hint | null = null
  /** a project's route to mark on the map while nothing else is being placed */ route: { cells: number[]; stops: number[]; high: boolean; /** a building instead of a line */ site?: { def: string; x: number; z: number; rot: number } } | null = null
  private start: Cell | null = null; private at: Cell | null = null; private tiles: THREE.InstancedMesh; private ring: THREE.Mesh; private ghost: THREE.Mesh | null = null; private ghostKey = ''; private store: ModelStore; private gmat: THREE.MeshStandardMaterial
  private sel: THREE.LineSegments
  constructor(store: ModelStore) {
    this.store = store
    const g = new THREE.PlaneGeometry(CELL * 0.94, CELL * 0.94).rotateX(-Math.PI / 2)
    this.tiles = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.42, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), 4096); this.tiles.frustumCulled = false; this.tiles.count = 0; this.tiles.renderOrder = 5
    this.tiles.setColorAt(0, new THREE.Color())
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.992, 1, 128).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffc04a, transparent: true, opacity: 0.85, depthTest: false, fog: false })); this.ring.visible = false; this.ring.renderOrder = 6
    this.gmat = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.62, roughness: 0.6, depthWrite: true })
    this.sel = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)), new THREE.LineBasicMaterial({ color: 0xffc04a, fog: false, transparent: true, opacity: 0.95 })); this.sel.visible = false; this.sel.renderOrder = 6
    this.group.add(this.tiles, this.ring, this.sel)
  }
  setTool(t: Tool) { this.tool = t; this.start = null; this.hint = null }
  get dragging() { return this.start !== null }
  cancel(): boolean { if (this.start) { this.start = null; return true } return false }
  down() { if (this.tool.k !== 'select' && this.at) this.start = this.at }
  move(c: Cell | null) { this.at = c }
  /** Commit the current gesture. Returns an error message, '' on success, or null when nothing was attempted. */
  up(sim: Simulation): string | null { return sim.act(() => this.commit(sim)) }
  private commit(sim: Simulation): string | null {
    const s = this.start; this.start = null; if (!s || !this.at) return null; const c = this.cells(s, this.at, sim), t = this.tool, [x, z] = this.at
    switch (t.k) {
      case 'road': return sim.layRoad(c, t.t)
      case 'rail': return sim.layRail(c, t.t)
      case 'zone': return sim.paintZone(c, t.t)
      case 'busway': return sim.busway(c)
      case 'drain': return sim.drain(c)
      case 'seawall': return sim.walls(c, true)
      case 'riverwall': return sim.walls(c, false)
      case 'bulldoze': return sim.bulldoze(c)
      case 'halte': return c.length ? sim.halte(c[0][0], c[0][1]) : null
      case 'station': return sim.station(x, z)
      case 'build': { const [ox, oz] = this.origin(t.def, x, z); return sim.place(t.def, ox, oz, this.rot) }
    }
    return null
  }
  private origin(def: string, x: number, z: number): Cell { const d = DEFS[def], w = this.rot & 1 ? d.h : d.w, h = this.rot & 1 ? d.w : d.h; return [x - ((w - 1) >> 1), z - ((h - 1) >> 1)] }
  private cells(a: Cell, b: Cell, sim: Simulation): Cell[] {
    const t = this.tool, o: Cell[] = [], w = sim.w
    if (w.real && (t.k === 'busway' || t.k === 'halte')) { const ok = t.k === 'busway' ? (i: number) => w.road[i] === Road.Arterial : (i: number) => w.busway[i] > 0; a = w.snap(a[0], a[1], ok); b = w.snap(b[0], b[1], ok); if (t.k === 'halte') return [b]; const p = w.follow(idx(a[0], a[1]), idx(b[0], b[1]), ok); if (p.length) return p.map((i) => [i % N, (i / N) | 0]) }
    // dragging between two points on one street rebuilds that street; anything longer round is a new road
    if (w.real && t.k === 'road') { const p = w.follow(idx(a[0], a[1]), idx(b[0], b[1]), (i) => w.road[i] > 0); if (p.length > 1 && p.length - 1 <= (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1])) * 1.25) return p.map((i) => [i % N, (i / N) | 0]) }
    if (w.real && t.k === 'drain') { const p = w.follow(idx(a[0], a[1]), idx(b[0], b[1]), (i) => w.road[i] > 0); if (p.length) return p.map((i) => [i % N, (i / N) | 0]) }
    if (RECT.has(t.k)) { for (let z = Math.min(a[1], b[1]); z <= Math.max(a[1], b[1]); z++) for (let x = Math.min(a[0], b[0]); x <= Math.max(a[0], b[0]); x++) o.push([x, z]) }
    else if (LINE.has(t.k)) { const dx = Math.sign(b[0] - a[0]), dz = Math.sign(b[1] - a[1]), xf = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]); let [x, z] = a; o.push([x, z]); const gx = () => { while (x !== b[0]) o.push([(x += dx), z]) }, gz = () => { while (z !== b[1]) o.push([x, (z += dz)]) }; if (xf) { gx(); gz() } else { gz(); gx() } }
    else o.push(b)
    return o.filter(([x, z]) => inside(x, z) && (t.k !== 'seawall' || o.length === 1 || sim.coastal(x, z)) && (t.k !== 'riverwall' || o.length === 1 || sim.w.terrain[idx(x, z)] === Terrain.River))
  }
  select(sim: Simulation, id: number | null) {
    const b = id === null ? undefined : sim.w.buildings.get(id); this.sel.visible = !!b; if (!b) return
    const { x, z, hx, hz, h } = sim.w.box(b); this.sel.position.set(x, sim.w.h(x, z) + 0.2, z); this.sel.scale.set(hx * 2 + 1.4, Math.max(4, h + 1), hz * 2 + 1.4)
  }
  /** See-through model of a building that is not there yet, with a ring round what it reaches. */
  private model(sim: Simulation, def: string, x: number, z: number, rot: number, ok: boolean) {
    const w = sim.w, d = DEFS[def], [fw, fh] = w.size(d, rot), cx = wx(x) + ((fw - 1) * CELL) / 2, cz = wx(z) + ((fh - 1) * CELL) / 2, y = w.h(cx, cz)
    if (this.ghostKey !== d.model) { if (this.ghost) this.group.remove(this.ghost); const L = this.store.get(`${d.model}:0`), g = new THREE.BufferGeometry(); g.index = L.geos[2]!.index; g.setAttribute('position', L.geos[2]!.attributes.position); g.setAttribute('normal', L.geos[2]!.attributes.normal); this.ghost = new THREE.Mesh(g, this.gmat); this.ghost.renderOrder = 5; this.ghost.castShadow = false; this.group.add(this.ghost); this.ghostKey = d.model }
    this.ghost!.visible = true; this.ghost!.position.set(cx, y, cz); this.ghost!.rotation.y = w.yaw({ x, z, rot, def }); this.ghost!.scale.setScalar(w.scale); this.gmat.color.set(ok ? 0xbfe6ff : 0xff8a78); this.gmat.emissive.set(ok ? 0x123a52 : 0x5a140c)
    const r = d.cover?.[0]?.r ?? (def === 'pump' ? 7 : def === 'pond' ? 6 : 0); if (r) { this.ring.visible = true; this.ring.position.set(cx, y + 1, cz); this.ring.scale.setScalar(r * CELL) }
  }
  update(sim: Simulation) {
    const t = this.tool, at = this.at; this.tiles.count = 0; this.ring.visible = false; if (this.ghost) this.ghost.visible = false; this.hint = null; /* a proposed plot shows through the towers around it */ (this.tiles.material as THREE.Material).depthTest = !(t.k === 'select' && this.route?.site); if (t.k === 'select' ? !this.route : !at) return
    const w = sim.w, m = new THREE.Matrix4(), good = new THREE.Color(0.25, 0.85, 1), bad = new THREE.Color(1, 0.16, 0.1), col = new THREE.Color(); let n = 0
    const put = (x: number, z: number, c: THREE.Color) => { if (n >= 4096) return; const [px, pz] = w.real && w.road[idx(x, z)] && t.k !== 'rail' ? w.node(idx(x, z)) : [wx(x), wx(z)]; m.makeTranslation(px, w.h(px, pz) + 0.35 + (w.rail[idx(x, z)] || t.k === 'rail' ? 10.6 * w.scale : 0), pz); this.tiles.setMatrixAt(n, m); this.tiles.setColorAt(n++, c) }
    if (t.k === 'select' || !at) {
      const r = this.route!, site = r.site, stop = new THREE.Color(1, 0.62, 0.08), S = new Set(r.stops); if (site) { const [a, b] = w.size(DEFS[site.def], site.rot); for (let k = 0; k < b; k++) for (let j = 0; j < a; j++) put(site.x + j, site.z + k, w.bld[idx(site.x + j, site.z + k)] ? bad : good); this.model(sim, site.def, site.x, site.z, site.rot, true) }
      for (const i of r.cells) { const [px, pz] = w.real && w.road[i] && !r.high ? w.node(i) : [wx(i % N), wx((i / N) | 0)]; m.makeTranslation(px, w.h(px, pz) + 0.5 + (r.high ? 10.6 * w.scale : 0), pz); this.tiles.setMatrixAt(n, m); this.tiles.setColorAt(n++, S.has(i) ? stop : good) }
    } else if (t.k === 'build') {
      const d = DEFS[t.def], [ox, oz] = this.origin(t.def, at[0], at[1]); const [fw, fh] = w.size(d, this.rot), clear = w.canPlace(d, ox, oz, this.rot), access = w.roadNear(ox, oz, fw, fh) >= 0 || t.def === 'pond', ok = clear && access && !sim.locked(d) && (sim.mode === 'sandbox' || sim.money >= d.cost)
      for (let k = 0; k < fh; k++) for (let j = 0; j < fw; j++) if (inside(ox + j, oz + k)) put(ox + j, oz + k, ok ? good : bad)
      this.model(sim, t.def, ox, oz, this.rot, ok)
      this.hint = { text: !clear ? 'Needs clear, dry land' : !access ? 'Needs road access' : sim.locked(d) ? msg('Unlocks at {0} residents', '#' + d.unlock) : ok ? d.name : 'Not enough money', cost: d.cost, ok }
    } else {
      const c = this.cells(this.start ?? at, at, sim); let cost = 0, ok = true, why = ''; const i0 = idx(at[0], at[1])
      const fail = (s: string) => { ok = false; why ||= s }
      for (const [x, z] of c) {
        const i = idx(x, z); let e = ''
        if (t.k === 'road') { e = sim.canRoad(x, z); if (!e) { cost += sim.roadCost(x, z, t.t); if (w.bld[i]) cost += DEFS[w.buildings.get(w.bld[i])!.def].w ** 2 * 6 } col.copy(good) }
        else if (t.k === 'rail') { e = w.terrain[i] === Terrain.Sea ? 'Too deep to build' : w.bld[i] ? 'Track cannot cross buildings' : w.rail[i] && w.rail[i] !== t.t ? 'Another line is in the way' : ''; if (!w.rail[i]) cost += PRICES.track[t.t]; col.copy(good) }
        else if (t.k === 'zone') { const free = w.terrain[i] === Terrain.Land && !w.road[i] && w.zone[i] !== t.t; if (!free) continue; cost += PRICES.zone; const q = ZONE_RGB[t.t]; if (t.t === Zone.None) col.setRGB(0.7, 0.7, 0.7); else col.setRGB((q[0] / 255) ** 2.2, (q[1] / 255) ** 2.2, (q[2] / 255) ** 2.2) }
        else if (t.k === 'busway') { if (w.road[i] !== Road.Arterial) { e = 'Busway lanes run on arterial roads' } else if (!w.busway[i]) cost += PRICES.busway; col.copy(good) }
        else if (t.k === 'drain') { if (w.terrain[i] !== Terrain.Land) continue; if (!w.drain[i]) cost += PRICES.drain; col.copy(good) }
        else if (t.k === 'seawall') { if (!sim.coastal(x, z)) e = 'Sea walls go on the shoreline'; else if (!w.wallC[i]) cost += PRICES.seawall; col.copy(good) }
        else if (t.k === 'riverwall') { if (w.terrain[i] !== Terrain.River) e = 'Normalisation applies to river cells'; else if (!w.wallC[i]) cost += PRICES.riverwall; col.copy(good) }
        else if (t.k === 'bulldoze') { if (!(w.bld[i] || (sim.grows && (w.road[i] || w.rail[i] || w.drain[i] || w.wallC[i] || w.zone[i])))) continue; cost += PRICES.bulldoze; col.copy(bad) }
        else if (t.k === 'halte') { const k = w.mask(x, z); e = !w.busway[i] ? 'Shelters go on a busway lane' : w.station[i] ? 'Already a shelter' : !w.through(k) ? 'Shelters need a straight cell' : w.lowRail(i) ? 'The railway is too low here' : ''; cost = PRICES.halte; col.copy(good) }
        else if (t.k === 'station') { e = !w.rail[i] ? 'Place stations on elevated track' : w.station[i] === 2 ? 'Already a station' : ''; cost = PRICES.station[w.rail[i] || Rail.MRT]; col.copy(good) }
        if (e) fail(e); put(x, z, e ? bad : col)
      }
      if (t.k === 'busway' && c.some(([x, z]) => w.road[idx(x, z)] === Road.Arterial)) { ok = true; why = '' }
      if (ok && sim.mode !== 'sandbox' && cost > sim.money) fail('Not enough money')
      const label = t.k === 'road' ? msg('{0}, {1} m', ROADS[t.t].name, '#' + c.length * CELL) : t.k === 'zone' ? msg('{0} plots', '#' + c.length) : t.k === 'rail' ? msg('{0}, {1} m', 'Elevated track', '#' + c.length * CELL) : t.k === 'bulldoze' ? 'Clear' : t.k === 'halte' ? 'Busway shelter' : t.k === 'station' ? 'Elevated station' : msg('{0} m', '#' + c.length * CELL)
      this.hint = { text: ok ? label : why, cost, ok }; void i0
    }
    this.tiles.count = n; if (n) { this.tiles.instanceMatrix.needsUpdate = true; this.tiles.instanceColor!.needsUpdate = true }
  }
}

const ray = new THREE.Raycaster(), v2 = new THREE.Vector2()
/** Ground point under the cursor, iterated against the terrain height. */
export function pickGround(cam: THREE.PerspectiveCamera, px: number, py: number, sim: Simulation): THREE.Vector3 | null {
  ray.setFromCamera(v2.set((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2), cam); const o = ray.ray.origin, d = ray.ray.direction; if (d.y > -0.005) return null
  let y = 4; const p = new THREE.Vector3(); for (let k = 0; k < 4; k++) { p.copy(o).addScaledVector(d, (y - o.y) / d.y); y = sim.w.h(p.x, p.z) } return p
}
export const toCell = (p: THREE.Vector3 | null): Cell | null => { if (!p) return null; const x = cellOf(p.x), z = cellOf(p.z); return x >= 0 && z >= 0 && x < N && z < N ? [x, z] : null }
/** Nearest building whose bounding box the cursor ray enters. */
export function pickBuilding(cam: THREE.PerspectiveCamera, px: number, py: number, sim: Simulation): number | null {
  ray.setFromCamera(v2.set((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2), cam); const o = ray.ray.origin, d = ray.ray.direction; let best = 1e9, id: number | null = null
  for (const b of sim.w.buildings.values()) { const { x: cx, z: cz, hx, hz, h } = sim.w.box(b), y = sim.w.h(cx, cz); const ax = (cx - hx - o.x) / d.x, bx = (cx + hx - o.x) / d.x, ay = (y - o.y) / d.y, by = (y + Math.max(1, h) - o.y) / d.y, az = (cz - hz - o.z) / d.z, bz = (cz + hz - o.z) / d.z; const t0 = Math.max(Math.min(ax, bx), Math.min(ay, by), Math.min(az, bz)), t1 = Math.min(Math.max(ax, bx), Math.max(ay, by), Math.max(az, bz)); if (t1 >= Math.max(t0, 0) && t0 < best) { best = t0; id = b.id } }
  return id
}
