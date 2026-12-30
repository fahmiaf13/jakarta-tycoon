import * as THREE from 'three'
import { makeTextureArrays, makeSignAtlas, makeLeafAtlas } from '../render/textures'
import { bindTextures, U, makeUber } from '../render/uber'
import { Sky } from '../render/sky'
import { Post, type Quality } from '../render/post'
import { InstanceField, ModelStore } from '../render/instances'
import { MODELS, PEDS, VEHICLES, buildGeo } from '../render/models'

/** Development asset viewer: /gallery.html?m=tower:0,ruko:1&h=15&d=60 */
const q = new URLSearchParams(location.search), num = (k: string, d: number) => (q.has(k) ? +q.get(k)! : d)
const r = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }); r.setSize(innerWidth, innerHeight); r.setPixelRatio(1); document.body.style.margin = '0'; document.body.appendChild(r.domElement)
r.shadowMap.enabled = true; r.toneMapping = THREE.NoToneMapping; r.toneMappingExposure = num('exp', 1.7)
const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0xffffff, 0.0003)
const cam = new THREE.PerspectiveCamera(num('fov', 32), innerWidth / innerHeight, 0.5, 5000)
bindTextures(makeTextureArrays(r, 512), makeSignAtlas(), makeLeafAtlas())
const blank = (v: number[]) => { const t = new THREE.DataTexture(new Uint8Array(v), 1, 1); t.needsUpdate = true; return t }; U.uLight.value = blank([150, 120, 80, 0]); U.uOver.value = blank([0, 0, 0, 0]); U.uCell.value = blank([0, 0, 0, 0])
const sky = new Sky(scene, r), store = new ModelStore(), f = new InstanceField(store); scene.add(f.group); f.lodScale = num('lod', 6)
const gnd = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshStandardMaterial({ color: 0x6d6a64, roughness: 0.9 })); gnd.rotation.x = -Math.PI / 2; gnd.position.y = -0.4; gnd.receiveShadow = true; scene.add(gnd)
let x = 0, maxH = 0
const info: Record<string, number[]> = {}
for (const k of (q.get('m') ?? 'ruko:0').split(',')) {
  const [n, v] = k.split(':')
  if (MODELS[n]) { const d = MODELS[n]; x += d.r * 0.8; const L = store.get(k), g = [0, 1, 2].map((l) => buildGeo(d.fn, +v || 0, l).geo.index!.count / 3); info[k] = g; f.add(k, x, 0, 0, num('rot', 0), 1, Math.abs(Math.sin(x)), [0xe8d8b8, 0xc8d8d0, 0xf0e0c8, 0xd8c0a8][f['batches'].size % 4]); for (const p of L.props) f.add(p.key + ':0', x + p.x, p.y, p.z, 0, p.s); x += d.r * 0.8; maxH = Math.max(maxH, d.h) }
  else { const fn = VEHICLES[n] ?? PEDS[+v || 0]; const { geo } = buildGeo(fn, 0, num('vl', 0)); info[k] = [geo.index!.count / 3]; const m = new THREE.InstancedMesh(geo, makeUber(VEHICLES[n] ? 'solid' : 'walker'), 1); geo.setAttribute('iData', new THREE.InstancedBufferAttribute(new Float32Array([0.3, VEHICLES[n] ? 999 : num('walk', 1), 0.35, 0]), 4)); geo.setAttribute('iTint', new THREE.InstancedBufferAttribute(new Float32Array([0.75, 0.2, 0.15]), 3)); const st = VEHICLES[n] ? (n.length === 3 && 'mrtlrtkrl'.includes(n) ? 5 : n === 'brt' ? 4 : 2.8) : 1; x += st / 2; m.setMatrixAt(0, new THREE.Matrix4().makeRotationY(num('rot', 0.5)).setPosition(x, -0.4, 0)); m.castShadow = true; m.frustumCulled = false; x += st / 2; scene.add(m); maxH = Math.max(maxH, 3) }
}
const post = new Post(r, scene, cam, (q.get('q') as Quality) ?? 'high'), W = Math.max(x, 2)
const D = num('d', Math.max(W * 1.3, maxH * 2)), yaw = num('yaw', 0.5), pit = num('p', 0.35), tx = num('tx', W / 2), ty = num('ty', maxH * 0.4), tz = num('tz', 0)
cam.position.set(tx + Math.sin(yaw) * Math.cos(pit) * D, ty + Math.sin(pit) * D, tz + Math.cos(yaw) * Math.cos(pit) * D); cam.lookAt(tx, ty, tz); cam.updateMatrixWorld()
post.composer.setSize(innerWidth, innerHeight); U.uWet.value = num('wet', 0)
sky.update({ hour: num('h', 15), cover: num('cover', 0.35), storm: 0, haze: 0.3 }, 0, 0, true); sky.fitShadow(W / 2, 0, 0, Math.max(W * 0.8, maxH * 1.2, 6))
let n = 0
r.setAnimationLoop((t) => { U.uTime.value = t / 1000; store.pump(300); f.update(cam, 100); post.composer.render(); if (n++ === 6) { (window as unknown as { ready: boolean; info: unknown }).ready = true; (window as unknown as { info: unknown }).info = info } })
