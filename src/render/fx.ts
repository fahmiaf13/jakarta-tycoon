import * as THREE from 'three'
import type { Simulation } from '../sim/simulation'
import { DEFS } from '../world/catalog'
import { U } from './uber'

const DROPS = 11000, PUFFS = 700

/** Rain streaks, lightning bolts, smoke and flame. */
export class Effects {
  group = new THREE.Group()
  private rain: THREE.LineSegments; private rainU = { uTime: U.uTime, uAmt: { value: 0 }, uWind: U.uWind, uC: { value: new THREE.Vector3() }, uSize: { value: 60 }, uCol: { value: new THREE.Color() } }
  private pts: THREE.Points; private pos = new Float32Array(PUFFS * 3); private dat = new Float32Array(PUFFS * 4); private vel = new Float32Array(PUFFS * 3); private life = new Float32Array(PUFFS * 2); private head = 0; private pu = { uScale: { value: 500 }, uSky: { value: new THREE.Color(0.6, 0.65, 0.7) } }
  private bolt: THREE.Mesh; private emitAcc = 0; private stacks: { x: number; y: number; z: number; k: number }[] = []; private stackV = -1
  constructor() {
    const p = new Float32Array(DROPS * 6), e = new Float32Array(DROPS * 2); for (let i = 0; i < DROPS; i++) { const a = [Math.random(), Math.random(), Math.random()]; p.set([...a, ...a], i * 6); e[i * 2 + 1] = 1 }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('e', new THREE.BufferAttribute(e, 1))
    this.rain = new THREE.LineSegments(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.rainU,
      vertexShader: 'attribute float e; uniform float uTime, uWind, uSize, uAmt; uniform vec3 uC; varying float vA; void main(){ vec3 s = vec3(uWind * 3.5, -17., uWind * 1.6); vec3 p = position * uSize + s * uTime * (1. + position.x * .25) * (uSize / 60.); p = mod(p - uC + uSize * .5, uSize) - uSize * .5 + uC; p -= s * e * .034 * sqrt(uSize / 60.); vec4 m = viewMatrix * vec4(p, 1.); float d = -m.z; vA = (1. - e * .8) * smoothstep(.0, uSize * .08, d) * smoothstep(uSize * .62, uSize * .3, d) * step(position.z, uAmt); gl_Position = projectionMatrix * m; }',
      fragmentShader: 'uniform vec3 uCol; varying float vA; void main(){ if (vA < .01) discard; gl_FragColor = vec4(uCol, vA * .34); }' }))
    this.rain.frustumCulled = false; this.rain.renderOrder = 8
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); pg.setAttribute('d', new THREE.BufferAttribute(this.dat, 4).setUsage(THREE.DynamicDrawUsage))
    this.pts = new THREE.Points(pg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.pu, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'attribute vec4 d; uniform float uScale; varying vec4 vD; void main(){ vD = d; vec4 m = viewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * m; gl_PointSize = d.x > 0. ? min(d.x * uScale / -m.z, 420.) : 0.; }',
      fragmentShader: `varying vec4 vD; uniform vec3 uSky; void main(){ vec2 q = gl_PointCoord * 2. - 1.; float a = atan(q.y, q.x) + vD.w * 6.; float r = length(q) * (1. + .16 * sin(a * 3. + vD.w * 40.) + .09 * sin(a * 7.)); float k = smoothstep(1., .15, r) * vD.y; if (k < .004) discard;
        vec3 smoke = uSky * mix(.12, .85, clamp(vD.z, 0., 1.)); vec3 fire = mix(vec3(3.2, .7, .08), vec3(4., 2.2, .6), smoothstep(.6, 0., r)); float f = step(1.5, vD.z); gl_FragColor = vec4(mix(smoke, fire, f) * k, k * mix(1., .25, f)); }` }))
    this.pts.frustumCulled = false; this.pts.renderOrder = 7
    this.bolt = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 10, 14), fog: false, side: THREE.DoubleSide })); this.bolt.visible = false; this.bolt.frustumCulled = false
    this.group.add(this.rain, this.pts, this.bolt)
  }
  strike(at: THREE.Vector3) {
    const P: number[] = [], seg = (a: THREE.Vector3, b: THREE.Vector3, w: number) => { P.push(a.x - w, a.y, a.z, a.x + w, a.y, a.z, b.x + w, b.y, b.z, a.x - w, a.y, a.z, b.x + w, b.y, b.z, b.x - w, b.y, b.z) }
    const run = (p: THREE.Vector3, y1: number, w: number, br: number) => { while (p.y > y1) { const q = p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 60, -25 - Math.random() * 30, (Math.random() - 0.5) * 60)); seg(p, q, w); if (br && Math.random() < 0.22) run(q.clone(), q.y - 160, w * 0.4, br - 1); p = q } }
    run(new THREE.Vector3(at.x + (Math.random() - 0.5) * 1600, 900, at.z - 500 - Math.random() * 1200), 0, 2, 1)
    this.bolt.geometry.dispose(); this.bolt.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  }
  private puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, kind: number) { const i = this.head = (this.head + 1) % PUFFS; this.pos.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3); this.life[i * 2] = this.life[i * 2 + 1] = life; this.dat.set([size, 0, kind, Math.random()], i * 4) }
  update(sim: Simulation, cam: THREE.PerspectiveCamera, focus: THREE.Vector3, dt: number, light: number, viewH: number) {
    const w = sim.weather, on = w.rain > 0.02; this.rain.visible = on
    if (on) { const D = cam.position.distanceTo(focus), s = Math.min(420, Math.max(46, D * 0.55)); this.rainU.uSize.value = s; const f = new THREE.Vector3(); cam.getWorldDirection(f); this.rainU.uC.value.copy(cam.position).addScaledVector(f, s * 0.42); this.rainU.uAmt.value = Math.min(1, w.rain * 1.1); this.rainU.uCol.value.setRGB(0.62, 0.68, 0.74).multiplyScalar(0.18 + light) }
    this.bolt.visible = w.flash > 0.35
    this.pu.uScale.value = viewH / (2 * Math.tan((cam.fov * Math.PI) / 360)); this.pu.uSky.value.setRGB(0.74, 0.76, 0.78).multiplyScalar(0.08 + light)
    const g = dt * Math.min(sim.speed, 1.5); if (this.stackV !== sim.w.bldV) this.findStacks(sim)
    this.emitAcc += g; const wind = 0.6 + w.wind * 3
    if (this.emitAcc > 0.11) {
      this.emitAcc = 0
      for (const s of this.stacks) if (Math.random() < (s.k > 1 ? 0.5 : 0.09)) this.puff(s.x, s.y, s.z, wind, 2.4, wind * 0.4, s.k > 1 ? 5 : 2.4, s.k > 1 ? 9 : 6, 0.92)
      for (const id of sim.burning) { const b = sim.w.buildings.get(id); if (!b) continue; const [x, z] = sim.w.centre(b), d = DEFS[b.def], y = sim.w.h(x, z), r = d.w * 6, H = Math.min(d.height, 26); for (let k = 0; k < 3; k++) this.puff(x + (Math.random() - 0.5) * r * 1.5, y + H * (0.35 + Math.random() * 0.6), z + (Math.random() - 0.5) * r * 1.5, wind * 0.3, 3.5, 0, 2.2 + b.fire * 3, 0.8, 2); this.puff(x + (Math.random() - 0.5) * r, y + H, z + (Math.random() - 0.5) * r, wind, 4.5, wind * 0.4, 5 + b.fire * 4, 8, 0.12) }
    }
    for (let i = 0; i < PUFFS; i++) { if (this.life[i * 2] <= 0) { this.dat[i * 4] = 0; continue } const L = (this.life[i * 2] -= g) / this.life[i * 2 + 1], f = this.dat[i * 4 + 2] > 1.5; for (let k = 0; k < 3; k++) this.pos[i * 3 + k] += this.vel[i * 3 + k] * g; this.vel[i * 3 + 1] *= 1 - g * 0.12; this.dat[i * 4] = Math.max(0.01, this.dat[i * 4] + g * (f ? -1.4 : 1.7)); this.dat[i * 4 + 1] = f ? Math.min(1, L * 1.6) : Math.min(1, (1 - L) * 8) * Math.max(0, L) * 0.42 }
    this.pts.geometry.attributes.position.needsUpdate = true; this.pts.geometry.attributes.d.needsUpdate = true
  }
  /** Chimney tops in model space for the plants that smoke. */
  private findStacks(sim: Simulation) {
    this.stackV = sim.w.bldV; this.stacks = []; const put = (b: { x: number; z: number; rot: number; def: string }, px: number, y: number, pz: number, k: number) => { const a = (b.rot * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a), [x, z] = sim.w.centre(b as never); this.stacks.push({ x: x + px * c + pz * s, y: sim.w.h(x, z) + y, z: z - px * s + pz * c, k }) }
    for (const b of sim.w.buildings.values()) { if (b.prog < 1 || b.abandon) continue; if (b.def === 'powerplant') { put(b, 18, 41, -16, 2); put(b, 18, 41, -5, 2) } else if (b.def === 'factory' && this.stacks.length < 60) { put(b, -12, 27.8, -14, 1); put(b, -6, 27.8, -14, 1) } }
  }
}
