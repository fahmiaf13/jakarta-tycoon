import * as THREE from 'three'
import { makeDepth, makeUber } from './uber'
import { MODELS, buildGeo, type ModelDef } from './models'
import type { B } from './models/kit'

export interface Handle { b: Batch; i: number }
interface Loaded { geos: (THREE.BufferGeometry | null)[]; want: boolean[]; props: B['props']; def: ModelDef; v: number }

/** Builds model geometry lazily under a per-frame time budget, nearest LODs on demand. */
export class ModelStore {
  private m = new Map<string, Loaded>()
  private queue: [Loaded, number][] = []
  pending = 0
  get(key: string): Loaded {
    let l = this.m.get(key)
    if (!l) { const [k, v] = key.split(':'), def = MODELS[k]; if (!def) throw new Error(`Unknown model ${key}`); const g = buildGeo(def.fn, +v || 0, 2); l = { geos: [null, null, g.geo], want: [false, false, true], props: g.props, def, v: +v || 0 }; this.m.set(key, l) }
    return l
  }
  request(l: Loaded, lod: number) { if (!l.want[lod]) { l.want[lod] = true; this.queue.push([l, lod]); this.pending++ } }
  pump(ms: number) { const t = performance.now(); while (this.queue.length && performance.now() - t < ms) { const [l, lod] = this.queue.shift()!; l.geos[lod] = buildGeo(l.def.fn, l.v, lod).geo; this.pending-- } }
}

const EMPTY = new THREE.InstancedBufferAttribute(new Float32Array(16), 16)
export class Batch {
  n = 0; cap = 16
  m = new Float32Array(16 * 16); d = new Float32Array(16 * 4); t = new Float32Array(16 * 3)
  h: Handle[] = []
  meshes: (THREE.InstancedMesh | null)[] = [null, null, null]
  cnt = [0, 0, 0]
  R: number; hy: number; L: Loaded; key: string
  constructor(key: string, L: Loaded) { this.key = key; this.L = L; this.hy = L.def.h / 2; this.R = Math.hypot(L.def.r, L.def.h / 2) }
}

/** Every static object in the world: LOD selection, frustum culling and GPU instancing. */
export class InstanceField {
  group = new THREE.Group()
  store: ModelStore
  private solid = makeUber('solid'); private leaf = makeUber('leaf'); private dSolid = makeDepth(); private dLeaf = makeDepth(true)
  private batches = new Map<string, Batch>()
  private fr = new THREE.Frustum(); private pm = new THREE.Matrix4()
  lodScale = 1; dirty = true; tris = 0; visible = 0
  constructor(store: ModelStore) { this.store = store }
  add(key: string, x: number, y: number, z: number, rot: number, s = 1, seed = 0, tint = 0xffffff, progress = 999, a = 0, w = 0): Handle {
    let b = this.batches.get(key); if (!b) { b = new Batch(key, this.store.get(key)); this.batches.set(key, b) }
    if (b.n === b.cap) { b.cap *= 2; const g = (o: Float32Array, k: number) => { const q = new Float32Array(b!.cap * k); q.set(o); return q }; b.m = g(b.m, 16); b.d = g(b.d, 4); b.t = g(b.t, 3) }
    const i = b.n++, o = i * 16, c = Math.cos(rot) * s, q = Math.sin(rot) * s, m = b.m
    m.fill(0, o, o + 16); m[o] = c; m[o + 2] = -q; m[o + 5] = s; m[o + 8] = q; m[o + 10] = c; m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1
    b.d.set([seed, progress, a, w], i * 4); b.t.set([((tint >> 16) & 255) / 255, ((tint >> 8) & 255) / 255, (tint & 255) / 255], i * 3)
    const h = { b, i }; b.h[i] = h; this.dirty = true; return h
  }
  remove(h: Handle) { const b = h.b, l = --b.n; if (h.i !== l) { b.m.copyWithin(h.i * 16, l * 16, l * 16 + 16); b.d.copyWithin(h.i * 4, l * 4, l * 4 + 4); b.t.copyWithin(h.i * 3, l * 3, l * 3 + 3); b.h[h.i] = b.h[l]; b.h[h.i].i = h.i } b.h.length = l; this.dirty = true }
  setProgress(h: Handle, v: number) { h.b.d[h.i * 4 + 1] = v; this.dirty = true }
  setTint(h: Handle, c: number) { h.b.t.set([((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255], h.i * 3); this.dirty = true }
  private mesh(b: Batch, l: number, need: number): THREE.InstancedMesh {
    let q = b.meshes[l]
    if (!q || q.instanceMatrix.count < need) {
      const cap = Math.max(8, Math.ceil(need * 1.5)), geo = b.L.geos[l]!
      const mk = (k: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * k), k); a.setUsage(THREE.DynamicDrawUsage); return a }
      if (q) this.free(q)
      // attributes live on a shallow geometry clone so index/vertex buffers are shared
      const g = new THREE.BufferGeometry(); g.index = geo.index; for (const k in geo.attributes) if (k[0] !== 'i') g.setAttribute(k, geo.attributes[k]); g.setAttribute('iData', mk(4)); g.setAttribute('iTint', mk(3))
      const lf = b.L.def.leaf; q = new THREE.InstancedMesh(g, lf ? this.leaf : this.solid, 0); q.instanceMatrix = mk(16); q.customDepthMaterial = lf ? this.dLeaf : this.dSolid
      q.frustumCulled = false; q.castShadow = true; q.receiveShadow = true; q.matrixAutoUpdate = false; b.meshes[l] = q; this.group.add(q)
    }
    return q
  }
  /** Rebuild visible instance lists. Returns true when anything was uploaded. */
  update(cam: THREE.PerspectiveCamera, pad: number) {
    this.dirty = false; this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.fr.setFromProjectionMatrix(this.pm)
    const pl = this.fr.planes, P = new Float64Array(24); for (let i = 0; i < 6; i++) { P[i * 4] = pl[i].normal.x; P[i * 4 + 1] = pl[i].normal.y; P[i * 4 + 2] = pl[i].normal.z; P[i * 4 + 3] = pl[i].constant }
    const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z, zoom = this.lodScale * (0.6 / Math.tan((cam.fov * Math.PI) / 360)); this.tris = 0; this.visible = 0
    const lists: number[][] = [[], [], []]
    for (const b of this.batches.values()) {
      lists[0].length = lists[1].length = lists[2].length = 0
      const Re = Math.min(b.R, 42) * (b.L.def.bias ?? 1), d0 = (Re * 6.5 + 14) * zoom * (b.L.def.near ?? 1), d1 = (Re * 21 + 40) * zoom, dc = (b.L.def.leaf ? b.R * 330 : b.R < 12 ? b.R * 62 + 110 : 1e9) * zoom, m = b.m, R0 = b.R + pad
      for (let i = 0; i < b.n; i++) {
        const o = i * 16, x = m[o + 12], s = m[o + 5], y = m[o + 13] + b.hy * s, z = m[o + 14], R = b.R * s + pad
        let ok = true; for (let k = 0; k < 24; k += 4) if (P[k] * x + P[k + 1] * y + P[k + 2] * z + P[k + 3] < -R) { ok = false; break }
        if (!ok) continue; const dx = x - cx, dy = Math.max(0, Math.abs(y - cy) - b.hy), dz = z - cz, D = Math.sqrt(dx * dx + dy * dy + dz * dz); if (D > dc) continue
        lists[D < d0 ? 0 : D < d1 ? 1 : 2].push(i)
      }
      void R0
      for (let l = 0; l < 2; l++) if (lists[l].length && !b.L.geos[l]) { this.store.request(b.L, l); const t = b.L.geos[l + 1] ? l + 1 : 2; for (const i of lists[l]) lists[t].push(i); lists[l].length = 0 }
      for (let l = 0; l < 3; l++) {
        const L = lists[l], n = L.length; if (!n) { const q = b.meshes[l]; if (q) { q.count = 0; q.visible = false } continue }
        const q = this.mesh(b, l, n), im = q.instanceMatrix, id = q.geometry.attributes.iData as THREE.InstancedBufferAttribute, it = q.geometry.attributes.iTint as THREE.InstancedBufferAttribute, A = im.array as Float32Array, D = id.array as Float32Array, T = it.array as Float32Array
        for (let k = 0; k < n; k++) { const i = L[k]; for (let e = 0, o = i * 16, w = k * 16; e < 16; e++) A[w + e] = m[o + e]; for (let e = 0; e < 4; e++) D[k * 4 + e] = b.d[i * 4 + e]; for (let e = 0; e < 3; e++) T[k * 3 + e] = b.t[i * 3 + e] }
        for (const [a, k] of [[im, 16], [id, 4], [it, 3]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, n * k); a.needsUpdate = true }
        q.count = n; q.visible = true; this.tris += (n * b.L.geos[l]!.index!.count) / 3; this.visible += n
      }
    }
  }
  /** Release a batch mesh. The model's vertex and index buffers are shared, so detach them before disposing. */
  private free(q: THREE.InstancedMesh) {
    const g = q.geometry; this.group.remove(q); g.index = null
    for (const k in g.attributes) if (k !== 'iData' && k !== 'iTint') g.deleteAttribute(k)
    g.dispose(); q.dispose()
  }
  clear() { for (const b of this.batches.values()) for (const q of b.meshes) if (q) this.free(q); this.batches.clear(); this.dirty = true }
}
void EMPTY
