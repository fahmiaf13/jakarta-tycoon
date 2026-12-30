import * as THREE from 'three'
import { N, CELL, HALF, idx, wx, District as D, Terrain } from '../core/constants'
import { DEFS } from '../world/catalog'
import type { Building, World } from '../world/world'
import { hash2, rng } from '../core/rng'
import { Ground, Water, tiles } from './ground'
import { Roads } from './roads'
import { RailView } from './rail'
import { InstanceField, type Handle, type ModelStore } from './instances'
import { MODELS } from './models'
import { MB } from './models/builder'
import { M } from './textures'
import { makeUber } from './uber'

interface View { main?: Handle; props: Handle[]; site: Handle[]; layers: number; h: number }
const ABANDONED = 0x6e675c
const FRONT_LIT = new Set(['ruko', 'minimart', 'foodcourt', 'mall', 'hotel', 'mixed', 'pasar', 'officeL', 'office', 'tower', 'hospital', 'musholla', 'istiqlal', 'monas', 'bundaran'])

const TALL = new Set(['tower', 'hotel', 'mall', 'officeL', 'apartment'])

/** Mirrors the simulated world into instances and merged chunks. Reads the world, never writes to it. */
export class CityView {
  group = new THREE.Group()
  field: InstanceField; ground: Ground; roads: Roads; rail: RailView; water: Water
  private views = new Map<number, View>()
  private w: World
  private seen = { bld: -1, road: -1 }
  private bakeAt = 0; private bakeNeeded = true; private kindAt = 0
  private abandoned = new Set<number>()

  constructor(w: World, store: ModelStore) {
    this.w = w
    this.field = new InstanceField(store); this.roads = new Roads(w, this.field); this.rail = new RailView(w, this.roads.real); this.ground = new Ground(w, this.roads.real); this.water = new Water()
    this.group.add(this.field.group, this.ground.mesh, this.ground.outside, this.roads.group, this.rail.group, this.water.mesh, this.water.far, this.skyline())
    w.onAdd.push(this.add); w.onRemove.push(this.remove)
    for (const b of w.buildings.values()) this.add(b)
    this.harbour()
  }

  private add = (b: Building) => {
    const d = DEFS[b.def], [x, z] = this.w.centre(b), y = this.w.h(x, z), rot = this.w.yaw(b), sc = this.w.scale
    const key = `${d.model}:${b.v}`, h = MODELS[d.model].h
    if (b.src && d.cat !== 'landmark') { this.views.set(b.id, { props: [], site: [], layers: 0, h }); return }
    const main = this.field.add(key, x, y, z, rot, b.src ? 1.13 : sc, b.seed, b.tint, b.prog >= 1 ? 999 : b.prog * h, d.cat === 'landmark' ? -0.55 : TALL.has(b.def) ? -0.07 : 0)
    const v: View = { main, props: [], site: [], layers: 0, h }
    this.views.set(b.id, v)
    if (b.prog >= 1) this.dress(b, v)
  }
  /** Props (trees, parked bikes, vendors) arrive with the finished building. */
  private dress(b: Building, v: View) {
    const [x, z] = this.w.centre(b), y = this.w.h(x, z), a = this.w.yaw(b), k = b.src ? 1.13 : this.w.scale, c = Math.cos(a) * k, s = Math.sin(a) * k, d = DEFS[b.def]
    for (const p of this.field.store.get(`${d.model}:${b.v}`).props) v.props.push(this.field.add(p.key.includes(':') ? p.key : `${p.key}:0`, x + p.x * c + p.z * s, y + p.y * k, z - p.x * s + p.z * c, p.x * 7 + b.seed * 6 + (this.w.real ? a : 0), p.s * k))
  }
  private remove = (b: Building) => {
    const v = this.views.get(b.id); if (!v) return
    if (v.main) this.field.remove(v.main); for (const h of v.props) this.field.remove(h); for (const h of v.site) this.field.remove(h)
    this.views.delete(b.id); this.abandoned.delete(b.id)
  }

  /** Raise buildings under construction floor by floor inside their scaffolding. */
  construct(ids: Set<number>) {
    for (const id of ids) {
      const b = this.w.buildings.get(id), v = this.views.get(id); if (!b || !v) continue
      const d = DEFS[b.def], [x, z] = this.w.centre(b), y = this.w.h(x, z), s = Math.min(d.w, d.h) * this.w.scale, top = b.prog * v.h
      if (v.main) this.field.setProgress(v.main, Math.max(0.2, top))
      const want = Math.min(Math.ceil((top + 1) / (3 * s)), 12)
      while (v.layers < want) { v.site.push(this.field.add('scaffold:0', x, y + v.layers * 3 * s, z, 0, s)); v.layers++ }
      if (v.h > 38 && b.prog > 0.02 && v.site.length === v.layers) v.site.push(this.field.add('towerCrane:0', x - d.w * CELL * 0.42, y, z - d.h * CELL * 0.42, b.seed * 6.28, Math.max(0.6, (v.h + 14) / 74)))
    }
    for (const [id, v] of this.views) if (v.site.length && !ids.has(id)) { const b = this.w.buildings.get(id)!; for (const h of v.site) this.field.remove(h); v.site = []; v.layers = 0; if (v.main) this.field.setProgress(v.main, 999); this.dress(b, v); this.bakeNeeded = true }
  }
  private markAbandoned() {
    for (const b of this.w.buildings.values()) { const a = b.abandon > 0; if (a !== this.abandoned.has(b.id)) { const v = this.views.get(b.id); if (!v) continue; if (v.main) this.field.setTint(v.main, a ? ABANDONED : b.tint); else this.w.touch(b.x, b.z); if (a) this.abandoned.add(b.id); else this.abandoned.delete(b.id) } }
  }

  /** Incremental sync, bounded per frame. */
  sync(now: number, budgetMs: number) {
    const w = this.w, t0 = performance.now(); this.rail.sync()
    for (const k of w.chunks) { w.chunks.delete(k); this.roads.build(k); this.bakeNeeded = true; if (performance.now() - t0 > budgetMs) break }
    if ((w.bldV !== this.seen.bld || w.roadV !== this.seen.road) && now > this.kindAt) {
      if (w.roadV !== this.seen.road) this.bakeNeeded = true
      this.seen.bld = w.bldV; this.seen.road = w.roadV; this.kindAt = now + 0.4; this.ground.kinds(); this.markAbandoned()
    }
    if (this.bakeNeeded && now > this.bakeAt && !w.chunks.size) { this.bakeAt = now + 6; this.bakeNeeded = false; this.bake() }
  }
  private bake() {
    const L = this.roads.lights()
    for (const b of this.w.buildings.values()) {
      if (b.prog < 1 || b.abandon || !FRONT_LIT.has(b.def)) continue
      const d = DEFS[b.def], [x, z] = this.w.centre(b), a = (b.rot * Math.PI) / 2, r = d.h * CELL * 0.5, big = d.w > 1 ? 1.5 : 1
      L.push(x + Math.sin(a) * r, z + Math.cos(a) * r, 11 + d.w * 5, 0.62 * big, 0.56 * big, 0.46 * big)
      if (d.cat === 'landmark') L.push(x, z, d.w * 11, 1, 0.9, 0.7)
    }
    this.ground.bakeLights(new Float32Array(L), L.length / 6)
  }

  /** Cranes on the quay, ships alongside, boats on the Muara Angke shore. */
  private harbour() {
    const w = this.w
    for (let x = 2, q = 0; x < N - 2; x++) {
      let z = 0; while (z < N && w.terrain[idx(x, z)] === Terrain.Sea) z++
      if (z < 3 || z >= N) continue
      const d = w.district[idx(x, z)], shore = wx(z) - CELL / 2
      if (d === D.Port) { q++; if (q % 4 === 1 && !w.bld[idx(x, z)]) this.field.add('quayCrane:0', wx(x), w.h(wx(x), wx(z)), shore + 12, Math.PI, 1, x / N); if (q % 12 === 6) this.field.add('cargoShip:0', wx(x), 0.1, shore - 34, Math.PI / 2, 1, x / N) }
      else if (d === D.Coast || d === D.OldTown) { const r = hash2(x, z, 5); if (r < 0.55) this.field.add(`fishingBoat:${x % 4}`, wx(x) + r * 8, 0.1, shore - 12 - r * 30, r * 6, 1, r); if (x % 9 === 4) this.field.add(`phinisi:${x % 3}`, wx(x), 0.1, shore - 62, 0.4 + r, 1, r) }
    }
  }

  /** The rest of Greater Jakarta: cheap facade blocks out to the haze, one draw call. */
  private skyline() {
    const b = new MB(), r = rng(91), tint = [0xc8bca6, 0xb8b2a4, 0xd0cab8, 0xb09f88, 0x99a4a4, 0xc2a988], roofs = [0xb87a60, 0xa8705a, 0x9a7a6a, 0xa89a8c, 0x9f9f9c, 0xb0a090], E = HALF + 14
    const block = (x: number, z: number, w: number, h: number, d: number, y: number) => {
      const glass = h > 45, c = tint[(r() * tint.length) | 0], fl = Math.max(1, Math.round(h / 3.6)), seed = (r() * 200) | 0
      b.at(x, y, z, r() < 0.8 ? 0 : 0.35, () => {
        for (let s = 0; s < 4; s++) { const sw = s % 2 ? d : w, sd = s % 2 ? w : d; b.at(0, 0, 0, (s * Math.PI) / 2, () => { b.mat(M.FACADE, glass ? 0x6f8790 : c, seed + s, glass ? 26 : 100, glass ? 190 : 0); b.rect(-sw / 2, 0, sw / 2, h, sd / 2, [0, 0, Math.max(2, Math.round(sw / 3.4)), fl]) }) }
        if (h < 11) { b.mat(M.ROOFTILE, roofs[(r() * roofs.length) | 0]); const o = 0.8, rh = d * 0.26; b.quad([-w / 2 - o, h, d / 2 + o], [w / 2 + o, h, d / 2 + o], [w / 2 + o, h + rh, 0], [-w / 2 - o, h + rh, 0]); b.quad([w / 2 + o, h, -d / 2 - o], [-w / 2 - o, h, -d / 2 - o], [-w / 2 - o, h + rh, 0], [w / 2 + o, h + rh, 0]) }
        else { b.mat(M.CONCRETE, 0x9f9a90); b.floor(-w / 2, -d / 2, w / 2, d / 2, h); b.box(w * 0.15, h, 0, w * 0.3, 3.5, d * 0.3) }
      })
    }
    const inland = this.w.area !== 'classic', zc = inland ? -HALF : 13 * CELL - HALF, depth = inland ? 2 * HALF : 2 * HALF - 260; this.water.far.visible = !inland
    for (let k = 0; k < 17000; k++) {
      const u = r(), far = Math.pow(u, 1.7) * 2600, side = r() * (inland ? 1.3 : 1); let x: number, z: number, y = 1.2
      if (side < 0.32) { x = -E - far; z = zc + r() * (depth + far * 0.6) } else if (side < 0.64) { x = E + far; z = zc + r() * (depth + far * 0.6) } else if (side > 1) { z = -E - far; x = (r() - 0.5) * (2 * E + far * 2) } else { z = E + far; x = (r() - 0.5) * (2 * E + far * 2); y = 5.5 }
      if (z > HALF) y = 5.5
      if (Math.abs(x) < HALF + 200 && z < HALF) y = Math.max(y, this.w.h(Math.sign(x) * HALF, z) * (1 - (Math.abs(x) - HALF) / 200) + 1.2 * ((Math.abs(x) - HALF) / 200))
      x = Math.round(x / 14) * 14 + (r() - 0.5) * 2; z = Math.round(z / 17) * 17
      const t = r(), h = t < 0.86 ? 4 + r() * 5 : t < 0.97 ? 12 + r() * 14 : 45 + r() * 90, s = t < 0.86 ? 12 + r() * 16 : 16 + r() * 12
      block(x, z, s, h, s * (0.7 + r() * 0.4), y - 0.4)
    }
    const g = new THREE.Group(); g.name = 'skyline'; g.add(...tiles(b.build(), makeUber('solid'), 700)); return g
  }

  dispose() {
    const w = this.w; w.onAdd = w.onAdd.filter((f) => f !== this.add); w.onRemove = w.onRemove.filter((f) => f !== this.remove)
    this.field.clear(); this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose() } }); this.group.removeFromParent(); this.water.tex.dispose(); this.ground.dispose()
  }
}
