import * as THREE from 'three'
import { U } from './uber'
import { clamp, lerp } from '../core/rng'

const SKY_FRAG = /* glsl */ `
varying vec3 vD; uniform vec3 uTop, uHor, uGnd; uniform vec3 uSunD, uSunC, uMoonD; uniform float uCover, uStorm, uNightK, uT, uFlash; uniform sampler2D uNz; uniform float uDisc;
float n(vec2 p){ return texture2D(uNz, p).r; }
void main(){ vec3 d = normalize(vD); float h = d.y; float t = pow(clamp(h, 0., 1.), .42);
  vec3 c = mix(uHor, uTop, t); float sd = max(dot(d, uSunD), 0.);
  c += uSunC * (pow(sd, 8.) * .16 + pow(sd, 90.) * .35) * (1. - uStorm * .85); c += uSunC * smoothstep(.9996, .99985, sd) * 22. * uDisc * (1. - uCover * .8);
  if (uNightK > .01) { vec2 sp = d.xz / (abs(d.y) + .25) * 60.; vec2 i = floor(sp); float r = fract(sin(dot(i, vec2(12.9, 78.2))) * 43758.5); float s = smoothstep(.985, 1., r) * smoothstep(.32, .0, length(fract(sp) - .5)); c += s * uNightK * .5 * smoothstep(.12, .5, h) * (1. - uCover); float m = max(dot(d, uMoonD), 0.); c += vec3(.8, .86, 1.) * (smoothstep(.9994, .9997, m) * 3. + pow(m, 220.) * .22) * uNightK * uDisc; }
  if (h > .015) { vec2 p = d.xz / (h + .14) * .055 + uT * vec2(.0011, .0005); float w = n(p) * .62 + n(p * 2.7 + .3) * .26 + n(p * 7. + uT * .002) * .12; float cv = smoothstep(.66 - uCover * .42, .86 - uCover * .30, w);
    float den = smoothstep(.5, 1., w); vec3 lit = mix(uHor * 1.05 + uSunC * .32, uTop * .5 + uHor * .35, den * (.45 + uStorm * .55)); lit *= 1. - uStorm * .45; lit += uSunC * pow(sd, 5.) * .3 * (1. - den); lit += uFlash * vec3(.8, .85, 1.) * den; c = mix(c, lit, cv * smoothstep(.0, .16, h) * .94); }
  if (h < 0.) c = mix(uHor, uGnd, smoothstep(0., .18, -h));
  gl_FragColor = vec4(c, 1.); }`

export interface SkyState { hour: number; cover: number; storm: number; haze: number }
type Key = { e: number; top: number; hor: number; sun: number; si: number; amb: number }
/** Palette keyed by solar elevation (degrees). */
const KEYS: Key[] = [
  { e: -20, top: 0x03060f, hor: 0x141a2b, sun: 0x8fa8d8, si: 0.32, amb: 0.5 },
  { e: -9, top: 0x0a1430, hor: 0x3a3048, sun: 0x8fa0d0, si: 0.25, amb: 0.55 },
  { e: -3, top: 0x1d3160, hor: 0xb0684e, sun: 0xff8a50, si: 0.3, amb: 0.7 },
  { e: 3, top: 0x35588f, hor: 0xe8a070, sun: 0xff9a52, si: 2.4, amb: 0.75 },
  { e: 12, top: 0x4f7cae, hor: 0xe6c6a0, sun: 0xffc684, si: 4.6, amb: 0.72 },
  { e: 30, top: 0x3f74ae, hor: 0xbfd3df, sun: 0xffe9c8, si: 5.8, amb: 0.7 },
  { e: 80, top: 0x3a70ac, hor: 0xb4cfe0, sun: 0xfff4e2, si: 6.2, amb: 0.7 },
]
const cA = new THREE.Color(), cB = new THREE.Color()

/** Sky dome, sun/moon light, image-based lighting and fog colour, all driven by one clock. */
export class Sky {
  sun = new THREE.DirectionalLight(0xffffff, 3)
  dome: THREE.Mesh
  sunDir = new THREE.Vector3(0, 1, 0)
  lightDir = new THREE.Vector3(0, 1, 0)
  night = 0
  elevation = 45
  private mat: THREE.ShaderMaterial
  private env = new THREE.Scene()
  private envDome: THREE.Mesh
  private pmrem: THREE.PMREMGenerator
  private rt: THREE.WebGLRenderTarget | null = null
  private lastEnv = -99
  private lastSig = ''
  private sky = new THREE.Color()
  private skylineMat = new THREE.MeshBasicMaterial({ color: 0x888888 })
  private groundMat = new THREE.MeshBasicMaterial({ color: 0x777777 })
  private scene: THREE.Scene
  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    this.scene = scene
    this.mat = new THREE.ShaderMaterial({
      vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.); gl_Position = p.xyww; }',
      fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
      uniforms: { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uGnd: { value: new THREE.Color() }, uSunD: { value: this.sunDir }, uSunC: { value: new THREE.Color() }, uMoonD: { value: new THREE.Vector3(-0.4, 0.55, -0.6).normalize() }, uCover: { value: 0.3 }, uStorm: { value: 0 }, uNightK: { value: 0 }, uT: U.uTime, uFlash: { value: 0 }, uNz: U.uNoise, uDisc: { value: 1 } },
    })
    const geo = new THREE.SphereGeometry(100, 48, 32)
    this.dome = new THREE.Mesh(geo, this.mat); this.dome.frustumCulled = false; this.dome.renderOrder = -10
    scene.add(this.dome, this.sun, this.sun.target)
    this.sun.castShadow = true
    const s = this.sun.shadow; s.mapSize.set(2048, 2048); s.bias = -0.0004; s.normalBias = 0.35; s.camera.near = 10; s.camera.far = 3000; s.radius = 1.6

    this.pmrem = new THREE.PMREMGenerator(renderer)
    this.envDome = new THREE.Mesh(geo, this.mat)
    this.env.add(this.envDome)
    const g = new THREE.Mesh(new THREE.CircleGeometry(99, 40), this.groundMat); g.rotation.x = -Math.PI / 2; g.position.y = -3; this.env.add(g)
    // A ring of anonymous blocks gives glass towers a skyline to reflect.
    const box = new THREE.BoxGeometry(1, 1, 1), im = new THREE.InstancedMesh(box, this.skylineMat, 90), m = new THREE.Matrix4()
    for (let i = 0; i < 90; i++) { const a = i * 2.399, r = 42 + (i % 7) * 7, h = 4 + ((i * 37) % 23) * (i % 3 ? 0.55 : 1.15); m.makeRotationY(a).scale(new THREE.Vector3(3 + (i % 4), h, 3 + (i % 3))).setPosition(Math.cos(a) * r, h / 2 - 3, Math.sin(a) * r); im.setMatrixAt(i, m); im.setColorAt(i, cA.setScalar(0.6 + ((i * 17) % 10) * 0.05)) }
    im.frustumCulled = false; this.env.add(im); this.blocks = im
  }
  /** Open-sky environment for water, without the stand-in skyline that glass towers reflect. */
  seaEnv: THREE.Texture | null = null; private seaRt: THREE.WebGLRenderTarget | null = null; private blocks: THREE.Object3D
  update(st: SkyState, now: number, flash: number, force = false) {
    // Jakarta sits near the equator: the sun climbs almost overhead, leaning north.
    const a = ((st.hour - 6) / 12) * Math.PI, el = Math.sin(a)
    this.sunDir.set(Math.cos(a), el * 0.93, -0.36 * Math.max(0.25, Math.abs(el)) - 0.12).normalize()
    const e = (Math.asin(this.sunDir.y) * 180) / Math.PI; this.elevation = e
    let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1].e < e) i++
    const k0 = KEYS[i], k1 = KEYS[i + 1], t = clamp((e - k0.e) / (k1.e - k0.e), 0, 1), u = this.mat.uniforms
    const grey = st.cover * 0.35 + st.storm * 0.55
    const mixc = (a0: number, b0: number, out: THREE.Color) => out.set(a0).lerp(cB.set(b0), t)
    mixc(k0.top, k1.top, u.uTop.value); mixc(k0.hor, k1.hor, u.uHor.value); mixc(k0.sun, k1.sun, u.uSunC.value)
    const lum = u.uHor.value.r * 0.3 + u.uHor.value.g * 0.5 + u.uHor.value.b * 0.2
    cA.setRGB(lum * 0.72, lum * 0.78, lum * 0.84).multiplyScalar(1 - st.storm * 0.5)
    u.uTop.value.lerp(cA, clamp(grey * 1.1, 0, 0.92)); u.uHor.value.lerp(cA, grey * 0.8)
    // Tropical haze: pale, slightly warm horizon.
    u.uTop.value.lerp(u.uHor.value, st.haze * 0.25)
    u.uGnd.value.copy(u.uHor.value).multiplyScalar(0.55)
    this.night = clamp((2 - e) / 9, 0, 1)
    u.uCover.value = st.cover; u.uStorm.value = st.storm; u.uNightK.value = clamp((-4 - e) / 8, 0, 1); u.uFlash.value = flash
    const dayBright = Math.max(0.02, 1 - this.night)
    const scale = lerp(1, 0.55, st.storm)
    u.uTop.value.multiplyScalar(lerp(0.75, 1.0, dayBright) * scale); u.uHor.value.multiplyScalar(lerp(0.8, 1.0, dayBright) * scale)
    // key light: sun by day, moon after dusk
    const moon = e < -4
    this.lightDir.copy(moon ? (u.uMoonD.value as THREE.Vector3) : this.sunDir); if (this.lightDir.y < 0.09) { this.lightDir.y = 0.09; this.lightDir.normalize() }
    const fade = moon ? clamp((-4 - e) / 4, 0, 1) : clamp((e + 4) / 5, 0, 1)
    this.sun.color.copy(u.uSunC.value); this.sun.intensity = lerp(k0.si, k1.si, t) * fade * (1 - st.cover * 0.45) * (1 - st.storm * 0.8) + flash * 4
    this.sky.copy(u.uHor.value)
    const fog = this.scene.fog as THREE.FogExp2
    fog.color.copy(this.sky).lerp(u.uTop.value, 0.12)
    U.uSunDir.value.copy(this.lightDir); U.uSunCol.value.copy(this.sun.color).multiplyScalar(moon ? 0.03 : 0.8 * fade * (1 - st.storm) * (1 - st.cover * 0.5) * (1 - this.night * 0.6))
    U.uNight.value = Math.max(this.night, st.storm * 0.42)
    // share of lit windows through the evening
    const h = st.hour; U.uLit.value = clamp(h > 12 ? (h < 22 ? this.night : lerp(1, 0.32, clamp((h - 22) / 3, 0, 1))) : lerp(0.32, 0.55, clamp((h - 4) / 1.5, 0, 1)) * this.night, st.storm * 0.35, 1)
    this.scene.environmentIntensity = lerp(k0.amb, k1.amb, t) * lerp(1.0, 1.25, this.night) + flash
    const sig = `${Math.round(e * 1.5)}|${st.cover.toFixed(1)}|${st.storm.toFixed(1)}`
    if (force || (sig !== this.lastSig && now - this.lastEnv > 1.2)) {
      this.lastSig = sig; this.lastEnv = now
      this.skylineMat.color.copy(this.sky).multiplyScalar(0.42).lerp(cA.copy(this.sun.color).multiplyScalar(0.16 * this.sun.intensity * (moon ? 0 : 1)), 0.4); if (this.night > 0.5) this.skylineMat.color.add(cA.setRGB(0.05, 0.036, 0.02))
      this.groundMat.color.copy(this.sky).multiplyScalar(0.34).add(cA.copy(this.sun.color).multiplyScalar(0.045 * this.sun.intensity)); if (this.night > 0.5) this.groundMat.color.add(cA.setRGB(0.035, 0.022, 0.01))
      u.uDisc.value = 0; const n = this.pmrem.fromScene(this.env, 0, 0.1, 200, { size: 128 }); this.blocks.visible = false; const sea = this.pmrem.fromScene(this.env, 0, 0.1, 200, { size: 128 }); this.blocks.visible = true; u.uDisc.value = 1; this.seaRt?.dispose(); this.seaRt = sea; this.seaEnv = sea.texture
      this.scene.environment = n.texture; this.rt?.dispose(); this.rt = n
    }
  }
  /** Fits the shadow frustum to the visible ground, snapped to texels to stop shimmer. */
  fitShadow(cx: number, cy: number, cz: number, extent: number) {
    const s = this.sun.shadow, c = s.camera, d = this.lightDir
    const texel = (extent * 2) / s.mapSize.x
    const up = Math.abs(d.y) > 0.99 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0), r = new THREE.Vector3().crossVectors(up, d).normalize(), q = new THREE.Vector3().crossVectors(d, r)
    const p = new THREE.Vector3(cx, cy, cz), a = Math.round(p.dot(r) / texel) * texel, b = Math.round(p.dot(q) / texel) * texel, z = p.dot(d)
    p.set(0, 0, 0).addScaledVector(r, a).addScaledVector(q, b).addScaledVector(d, z)
    this.sun.target.position.copy(p); this.sun.position.copy(p).addScaledVector(d, 1200); this.sun.target.updateMatrixWorld(); this.sun.updateMatrixWorld()
    if (c.right !== extent) { c.left = c.bottom = -extent; c.right = c.top = extent; c.far = 2600; c.updateProjectionMatrix(); s.normalBias = clamp(texel * 1.4, 0.08, 1.4); s.bias = -0.00012 - texel * 0.0002 }
  }
}
