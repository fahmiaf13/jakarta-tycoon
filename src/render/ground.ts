import * as THREE from 'three'
import { N, NN, CELL, HALF, idx, inside, Terrain, District as D, wx } from '../core/constants'
import { M } from './textures'
import { MB } from './models/builder'
import { U, makeUber } from './uber'
import type { World } from '../world/world'
import { KIND_RES, type RealCity } from './realcity'
import { clamp, noise2, rng } from '../core/rng'

/** Split a merged mesh into square tiles that share its vertex buffers, so the renderer can cull each one. */
export function tiles(geo: THREE.BufferGeometry, mat: THREE.Material, size: number): THREE.Mesh[] {
  const p = geo.attributes.position, ix = geo.index!.array, bins = new Map<string, number[]>()
  for (let i = 0; i < ix.length; i += 3) { const k = `${Math.floor(p.getX(ix[i]) / size)},${Math.floor(p.getZ(ix[i]) / size)}`; let b = bins.get(k); if (!b) bins.set(k, (b = [])); b.push(ix[i], ix[i + 1], ix[i + 2]) }
  return [...bins.values()].map((b) => {
    const g = new THREE.BufferGeometry(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.setIndex(new THREE.BufferAttribute(new Uint32Array(b), 1))
    const box = new THREE.Box3(), v = new THREE.Vector3(); for (const i of b) box.expandByPoint(v.fromBufferAttribute(p, i)); g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere())
    const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; return m
  })
}

/** Terrain surface, the ground-kind map it blends from, and the street-light bake. */
export class Ground {
  mesh = new THREE.Group(); outside = new THREE.Group()
  private cell: Uint8Array<ArrayBuffer>; private cellTex: THREE.DataTexture
  private LN = 1024; private light = new Uint8Array(1024 * 1024 * 4); private lightTex: THREE.DataTexture
  private w: World
  dispose() { this.cellTex.dispose(); this.lightTex.dispose() }
  private real: RealCity | null
  constructor(w: World, real: RealCity | null = null) {
    this.w = w; this.real = real; const R = real ? KIND_RES : N; this.cell = new Uint8Array(R * R * 4); U.uSoft.value = real ? 1 : 0
    this.cellTex = new THREE.DataTexture(this.cell, R, R); this.cellTex.magFilter = this.cellTex.minFilter = real ? THREE.LinearFilter : THREE.NearestFilter; U.uCell.value = this.cellTex
    this.lightTex = new THREE.DataTexture(this.light, this.LN, this.LN); this.lightTex.magFilter = this.lightTex.minFilter = THREE.LinearFilter; U.uLight.value = this.lightTex
    for (const m of tiles(this.geometry(), makeUber('ground'), 320)) { m.receiveShadow = true; this.mesh.add(m) }
    this.kinds(); this.buildOutside()
  }
  /** 10 m vertex grid; river and sea beds are carved, banks slope over half a cell. */
  private geometry() {
    const w = this.w, G = N * 2, b = new MB(); b.mat(M.GRASS)
    const depth = (x: number, z: number) => { // x,z in half-cells
      const cx = x / 2, cz = z / 2; let d = 1e9, sea = false; const xs = Number.isInteger(cx) ? [cx - 1, cx] : [Math.floor(cx)], zs = Number.isInteger(cz) ? [cz - 1, cz] : [Math.floor(cz)]
      for (const q of zs) for (const p of xs) { if (!inside(p, q)) continue; const t = w.terrain[idx(p, q)]; if (t === Terrain.Sea) sea = true; d = Math.min(d, t === Terrain.Land || w.real ? 0 : t === Terrain.River ? 5.2 : 6.5) } if (d === 0 && sea) return 1.4; return d > 1e8 ? 0 : d }
    for (let z = 0; z <= G; z++) for (let x = 0; x <= G; x++) { const X = x * 10 - HALF, Z = z * 10 - HALF; b.vert(X, w.h(X, Z) - 0.14 - depth(x, z), Z, 0, 1, 0, X, Z) }
    for (let z = 0; z < G; z++) for (let x = 0; x < G; x++) { const a = z * (G + 1) + x; if ((x + z) & 1) b.i.push(a, a + G + 1, a + 1, a + 1, a + G + 1, a + G + 2); else b.i.push(a, a + G + 1, a + G + 2, a, a + G + 2, a + 1) }
    const g = b.build(); g.deleteAttribute('normal'); /* packed normals overflow while accumulating */ g.computeVertexNormals(); return g
  }
  kinds() {
    const w = this.w; if (this.real) { this.real.kinds(this.cell); this.cellTex.needsUpdate = true; return }
    for (let i = 0; i < NN; i++) {
      const x = i % N, z = (i / N) | 0, t = w.terrain[i], d = w.district[i], n = noise2(x * 0.21, z * 0.21, 77); let k: number = M.GRASS
      if (t === Terrain.Sea) k = M.SAND; else if (t === Terrain.River) k = M.DIRT
      else if (w.bld[i]) k = d === D.CBD || d === D.OldTown || d === D.Port ? M.CONCRETE : M.DIRT
      else if (w.road[i]) k = M.CONCRETE; else if (d === D.Merdeka || d === D.Rural || d === D.Senayan) k = n > 0.78 ? M.DIRT : M.GRASS
      else if (d === D.Coast || d === D.Port) k = n > 0.45 ? M.SAND : M.DIRT; else k = n > 0.58 ? M.DIRT : M.GRASS
      this.cell[i * 4] = k; this.cell[i * 4 + 3] = 255
    }
    this.cellTex.needsUpdate = true
  }
  /** Splat every lamp and lit frontage into one top-down light map (rgb, sqrt-encoded) with ground height in alpha. */
  bakeLights(l: Float32Array, n: number) {
    const L = this.LN, acc = new Float32Array(L * L * 3), px = L / (N * CELL)
    for (let k = 0; k < n; k++) {
      const o = k * 6, X = (l[o] + HALF) * px, Z = (l[o + 1] + HALF) * px, R = l[o + 2] * px, x0 = Math.max(0, Math.floor(X - R)), x1 = Math.min(L - 1, Math.ceil(X + R)), z0 = Math.max(0, Math.floor(Z - R)), z1 = Math.min(L - 1, Math.ceil(Z + R))
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const dx = x + 0.5 - X, dz = z + 0.5 - Z, q = 1 - (dx * dx + dz * dz) / (R * R); if (q <= 0) continue; const f = q * q, a = (z * L + x) * 3; acc[a] += l[o + 3] * f; acc[a + 1] += l[o + 4] * f; acc[a + 2] += l[o + 5] * f }
    }
    for (let z = 0; z < L; z++) for (let x = 0; x < L; x++) { const i = z * L + x, a = i * 3, o = i * 4; for (let c = 0; c < 3; c++) this.light[o + c] = Math.min(255, Math.sqrt(acc[a + c] / (1 + acc[a + c] * 0.35)) * 230); this.light[o + 3] = clamp((this.w.h((x + 0.5) / px - HALF, (z + 0.5) / px - HALF) / 16) * 255, 0, 255) }
    this.lightTex.needsUpdate = true
  }
  /** Hazy hinterland beyond the playable map plus the volcanoes south of the city. */
  private buildOutside() {
    const w = this.w, b = new MB(), R = 9000, z0 = w.area === 'classic' ? 12 : 0, zc = z0 * CELL - HALF; b.mat(M.DIRT, 0xa9a79a)
    const q = (x0: number, z0: number, x1: number, z1: number, y: number) => b.floor(x0, z0, x1, z1, y)
    q(-R, zc, -HALF, HALF, 1.2); q(HALF, zc, R, HALF, 1.2); q(-R, HALF, R, R, 5.5)
    if (!z0) { q(-R, -R, R, -HALF, 1.2); for (let x = 0; x < N; x++) { const X = x * CELL - HALF; b.quad([X, w.h(X, -HALF) - 0.14, -HALF], [X + CELL, w.h(X + CELL, -HALF) - 0.14, -HALF], [X + CELL, 1.2, -HALF - 200], [X, 1.2, -HALF - 200]) } }
    for (const s of [-1, 1]) for (let z = z0; z < N; z++) { const y0 = w.h(s * HALF, z * CELL - HALF) - 0.14, y1 = w.h(s * HALF, (z + 1) * CELL - HALF) - 0.14, Z = z * CELL - HALF, a = s * HALF, c = s * (HALF + 200); if (s > 0) b.quad([a, y1, Z + CELL], [c, 1.2, Z + CELL], [c, 1.2, Z], [a, y0, Z]); else b.quad([c, 1.2, Z + CELL], [a, y1, Z + CELL], [a, y0, Z], [c, 1.2, Z]) }
    const m = new THREE.Mesh(b.build(), makeUber('solid')); m.receiveShadow = true; this.outside.add(m)
    const mt = new MB(), r = rng(4); mt.mat(M.PLASTIC, 0x4a5a5e)
    for (const [cx, cz, h, rad] of [[-3200, 10800, 1500, 3400], [600, 11800, 1900, 4200], [2900, 11200, 1650, 3000], [6200, 11800, 1000, 3600]]) { const n = 40; let pr: number[] = []; for (let k = 0; k <= 9; k++) { const t = k / 9, cur: number[] = []; for (let j = 0; j <= n; j++) { const a = (j / n) * 6.2832, rr = rad * (1 - t) ** 1.7 + 160 * (1 - t * 0.2), f = 1 + 0.12 * Math.sin(a * 9 + k) * (1 - t) + 0.05 * (r() - 0.5); const y = h * t - (t > 0.95 ? 60 * Math.sin(a * 2) : 0); cur.push(mt.vert(cx + Math.cos(a) * rr * f, y, cz + Math.sin(a) * rr * f, Math.cos(a) * 0.7, 0.7, Math.sin(a) * 0.7, 0, 0)) } if (k) for (let j = 0; j < n; j++) mt.i.push(pr[j], cur[j], pr[j + 1], pr[j + 1], cur[j], cur[j + 1]); pr = cur } }
    const mm = new THREE.MeshBasicMaterial({ color: 0x6f8394, fog: false, transparent: true, opacity: 0.5, depthWrite: false }); const mts = new THREE.Mesh(mt.build(), mm); mts.renderOrder = -5; mts.name = 'mountains'; this.outside.add(mts)
  }
  get mountains() { return (this.outside.getObjectByName('mountains') as THREE.Mesh).material as THREE.MeshBasicMaterial }
}
export const cellX = wx

/** One animated surface for sea, rivers, canals and flood water, displaced by the simulation's height field. */
export class Water {
  mesh: THREE.Mesh; far: THREE.Mesh
  data = new Float32Array(NN * 4); tex: THREE.DataTexture; private hf = new Uint16Array(NN * 4)
  constructor() {
    this.tex = new THREE.DataTexture(this.hf, N, N, THREE.RGBAFormat, THREE.HalfFloatType); this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter
    const mk = (far: boolean) => {
      const m = new THREE.MeshStandardMaterial({ color: 0x33463f, roughness: 0.07, metalness: 0, transparent: true })
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, U); s.uniforms.uWat = { value: this.tex }
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform sampler2D uWat; varying vec3 vWp; varying vec2 vDk;')
          .replace('#include <begin_vertex>', `vec3 transformed = position; ${far ? 'vDk = vec2(6., 2.);' : 'vec4 wt = texture2D(uWat, position.xz / 2560. + .5); transformed.y = wt.r; vDk = wt.gb;'} vWp = transformed;`)
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n#include <fog_pars_fragment>\nvarying vec3 vWp; varying vec2 vDk; uniform sampler2D uNoise; uniform sampler2D uLight; uniform float uTime; uniform float uNight; uniform float uRain; uniform float uWind; float gFoam;')
          .replace('#include <fog_pars_fragment>\n#include <lights', '#include <lights')
          .replace('#include <map_fragment>', `
            float sea = smoothstep(1.2, 1.9, vDk.y), fl = 1. - smoothstep(.2, .9, vDk.y); vec3 rc = vec3(.085, .080, .046), sc = vec3(.030, .068, .070), fc = vec3(.125, .095, .058);
            diffuseColor.rgb = mix(mix(rc, sc, sea), fc, fl); float nn = texture2D(uNoise, vWp.xz * .012 + uTime * .002).g; diffuseColor.rgb *= .75 + .5 * nn;
            float sh = 1. - smoothstep(.05, .5, vDk.x); gFoam = sh * smoothstep(.45, .7, texture2D(uNoise, vWp.xz * .09 + uTime * .012).r) * sea * .7; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.55), gFoam);
            diffuseColor.a = ${far ? '1.' : 'smoothstep(.02, .16, vDk.x) * mix(1., .92, fl)'}; if (diffuseColor.a < .02) discard;`)
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.06, .5, gFoam) + .05 * uRain;')
          .replace('#include <normal_fragment_maps>', `
            { vec2 p = vWp.xz; float vFogDepth = distance(vWp, cameraPosition); float amp = mix(.10, .30, sea) * (.6 + .5 * uWind); float fd = 1. / (1. + vFogDepth * .0022);
              vec2 a = texture2D(uNoise, p * .021 + uTime * vec2(.006, .004)).rg + texture2D(uNoise, p * .057 - uTime * vec2(.008, .011)).ba - 1.; vec2 c = texture2D(uNoise, p * .19 + uTime * vec2(-.02, .024)).rg - .5; vec2 g = (a * .7 + c * .5) * amp * fd;
              if (uRain > .01) { vec2 rp = p * .9; vec2 ri = floor(rp); float h1 = fract(sin(dot(ri, vec2(12.98, 78.23))) * 43758.5); float rt = fract(uTime * 1.1 + h1); vec2 rr = fract(rp) - .5; float d = length(rr); g += normalize(rr + 1e-4) * sin((d - rt * .5) * 40.) * smoothstep(.09, 0., abs(d - rt * .5)) * (1. - rt) * .22 * uRain * fd; }
              normal = normalize((viewMatrix * vec4(normalize(vec3(-g.x, 1., -g.y)), 0.)).xyz); }`)
          .replace('#include <emissivemap_fragment>', `{ vec3 lm = texture2D(uLight, vWp.xz / 2560. + .5 + normal.xy * .004).rgb; totalEmissiveRadiance += lm * lm * uNight * .10 + vec3(.007, .011, .018) * uNight; }`)
      }
      m.customProgramCacheKey = () => 'water' + far
      return m
    }
    const g = new THREE.PlaneGeometry(N * CELL, N * CELL, N, N).rotateX(-Math.PI / 2); this.mesh = new THREE.Mesh(g, mk(false)); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.renderOrder = 2
    const R = 9000, zc = 12 * CELL - HALF, f = new THREE.BufferGeometry(); const P: number[] = [], I: number[] = []; const q = (x0: number, z0: number, x1: number, z1: number) => { const k = P.length / 3; P.push(x0, 0, z1, x1, 0, z1, x1, 0, z0, x0, 0, z0); I.push(k, k + 1, k + 2, k, k + 2, k + 3) }; q(-R, -R, R, -HALF); q(-R, -HALF, -HALF, zc); q(HALF, -HALF, R, zc)
    f.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); f.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); f.setIndex(I); this.far = new THREE.Mesh(f, mk(true)); this.far.frustumCulled = false
  }
  /** Reflect the open sky; intensity follows the scene's environment. */
  reflect(env: THREE.Texture | null, k: number) { for (const m of [this.mesh, this.far]) { const t = m.material as THREE.MeshStandardMaterial; if (!t.envMap !== !env) t.needsUpdate = true; t.envMap = env; t.envMapIntensity = k } }
  upload(seaLevel: number) { const h = this.hf, d = this.data, c = THREE.DataUtils.toHalfFloat; for (let i = 0; i < d.length; i++) h[i] = c(d[i]); this.tex.needsUpdate = true; this.far.position.y = seaLevel }
}
