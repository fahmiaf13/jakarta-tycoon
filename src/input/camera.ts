import * as THREE from 'three'
import { HALF, cellOf, idx, inside } from '../core/constants'
import { clamp, lerp } from '../core/rng'
import type { World } from '../world/world'

export type CamMode = 'iso' | 'orbit' | 'close' | 'district'
interface Preset { fov: number; pitch: [number, number, number]; span: [number, number, number] }
/** [default, min, max]; span is the height of the view in metres at the focus point. */
const MODES: Record<CamMode, Preset> = {
  iso: { fov: 20, pitch: [0.62, 0.62, 0.62], span: [330, 60, 2300] },
  orbit: { fov: 38, pitch: [0.5, 0.07, 1.5], span: [240, 14, 2300] },
  close: { fov: 46, pitch: [0.2, 0.03, 0.9], span: [34, 7, 150] },
  district: { fov: 30, pitch: [1.02, 0.7, 1.45], span: [900, 300, 2600] },
}

/** Goal-seeking camera: every input moves a target state and the view eases after it. */
export class CameraRig {
  cam = new THREE.PerspectiveCamera(20, 1, 1, 12000)
  mode: CamMode = 'iso'; focus = new THREE.Vector3(); edgeScroll = true
  private goal = { x: -160, z: -20, span: 330, yaw: Math.PI / 4, pitch: 0.62, fov: 20 }
  private cur = { x: -160, z: -20, span: 330, yaw: Math.PI / 4, pitch: 0.62, fov: 20 }
  keys = new Set<string>(); pointer = { x: 0, y: 0, inside: false }
  /** slow cinematic orbit behind the main menu */
  idle = false
  private world: World
  constructor(w: World) { this.world = w }
  setWorld(w: World) { this.world = w }
  get span() { return this.cur.span }
  get yaw() { return this.cur.yaw }
  /** Where the player has asked the view to go, before it eases there. */
  get aim() { return this.goal }
  setMode(m: CamMode) { const p = MODES[m]; this.mode = m; this.goal.fov = p.fov; this.goal.pitch = p.pitch[0]; this.goal.span = p.span[0]; if (m === 'iso') this.goal.yaw = Math.round((this.goal.yaw - Math.PI / 4) / (Math.PI / 2)) * (Math.PI / 2) + Math.PI / 4 }
  goto(x: number, z: number, span?: number) { this.goal.x = x; this.goal.z = z; if (span) this.goal.span = clamp(span, MODES[this.mode].span[1], MODES[this.mode].span[2]) }
  /** Go to a spot on the street and turn, no further than needed, until no building stands in the way. */
  watch(x: number, z: number, span: number) {
    this.goto(x, z, span); const n = this.mode === 'iso' ? 4 : 8, y0 = this.goal.yaw; let best = 9; for (let k = 0; k < n; k++) { const turn = ((k & 1 ? 1 : -1) * ((k + 1) >> 1) * Math.PI * 2) / n, v = this.world.hidden(x, z, y0 + turn, this.goal.pitch) + k * 0.01; if (v < best) { best = v; this.goal.yaw = y0 + turn } }
  }
  /** Jump without easing (menu, loading, tests). */
  snap(s: Partial<typeof this.goal>) { Object.assign(this.goal, s); Object.assign(this.cur, this.goal) }
  rotate(dx: number, dy: number) { this.goal.yaw -= dx * 0.005; if (this.mode !== 'iso') { const p = MODES[this.mode].pitch; this.goal.pitch = clamp(this.goal.pitch + dy * 0.004, p[1], p[2]) } }
  turn(d: number) { this.goal.yaw += (d * Math.PI) / 2 }
  /** Drag so the ground stays under the cursor. */
  pan(dx: number, dy: number, vh: number) { const k = this.cur.span / vh, s = Math.sin(this.cur.yaw), c = Math.cos(this.cur.yaw), f = 1 / Math.max(0.25, Math.sin(this.cur.pitch)); this.goal.x -= (c * dx + s * dy * f) * k; this.goal.z -= (-s * dx + c * dy * f) * k; this.bound() }
  zoom(f: number, at: THREE.Vector3 | null) { const p = MODES[this.mode], n = clamp(this.goal.span * f, p.span[1], p.span[2]), r = n / this.goal.span; this.goal.span = n; if (at) { this.goal.x = at.x + (this.goal.x - at.x) * r; this.goal.z = at.z + (this.goal.z - at.z) * r; this.bound() } }
  private lift = 0
  private roof(x: number, z: number) { let top = -1e9; for (const dx of [-8, 8]) for (const dz of [-8, 8]) { const a = cellOf(x + dx), c = cellOf(z + dz); if (!inside(a, c)) continue; const b = this.world.buildings.get(this.world.bld[idx(a, c)]); if (b) top = Math.max(top, this.world.h(x, z) + this.world.box(b).h + 4) } return top }
  private bound() { const L = HALF - 10; this.goal.x = clamp(this.goal.x, -L, L); this.goal.z = clamp(this.goal.z, -L, L) }
  update(dt: number, aspect: number) {
    const g = this.goal, c = this.cur, K = this.keys, v = g.span * 0.9 * dt; let mx = 0, mz = 0
    if (K.has('KeyA') || K.has('ArrowLeft')) mx--; if (K.has('KeyD') || K.has('ArrowRight')) mx++; if (K.has('KeyW') || K.has('ArrowUp')) mz--; if (K.has('KeyS') || K.has('ArrowDown')) mz++
    if (this.edgeScroll && this.pointer.inside && !this.idle) { const e = 5; if (this.pointer.x <= e) mx--; else if (this.pointer.x >= innerWidth - e - 1) mx++; if (this.pointer.y <= e) mz--; else if (this.pointer.y >= innerHeight - e - 1) mz++ }
    if (mx || mz) { const s = Math.sin(c.yaw), q = Math.cos(c.yaw), l = Math.hypot(mx, mz); g.x += ((q * mx + s * mz) / l) * v; g.z += ((-s * mx + q * mz) / l) * v; this.bound() }
    if (this.idle) g.yaw += dt * 0.022
    const k = 1 - Math.exp(-dt * 9), kz = 1 - Math.exp(-dt * 7)
    c.x = lerp(c.x, g.x, k); c.z = lerp(c.z, g.z, k); c.yaw = lerp(c.yaw, g.yaw, k); c.pitch = lerp(c.pitch, g.pitch, kz); c.span = Math.exp(lerp(Math.log(c.span), Math.log(g.span), kz)); c.fov = lerp(c.fov, g.fov, kz)
    const cam = this.cam, dist = c.span / (2 * Math.tan((c.fov * Math.PI) / 360)), y = this.world.h(c.x, c.z)
    this.focus.set(c.x, y + Math.min(6, c.span * 0.05), c.z)
    cam.position.set(c.x + Math.sin(c.yaw) * Math.cos(c.pitch) * dist, this.focus.y + Math.sin(c.pitch) * dist, c.z + Math.cos(c.yaw) * Math.cos(c.pitch) * dist)
    // rise over any building the camera would otherwise sit inside
    const need = this.roof(cam.position.x, cam.position.z) - cam.position.y; this.lift += (Math.max(0, need) - this.lift) * (need > this.lift ? 1 - Math.exp(-dt * 14) : 1 - Math.exp(-dt * 3))
    cam.position.y = Math.max(cam.position.y + this.lift, this.world.h(cam.position.x, cam.position.z) + 1.7)
    cam.fov = c.fov; cam.aspect = aspect; cam.near = Math.max(0.4, Math.min(dist * 0.04, 8)); cam.far = dist + 13000; cam.lookAt(this.focus); cam.updateProjectionMatrix(); cam.updateMatrixWorld()
    return dist
  }
}
