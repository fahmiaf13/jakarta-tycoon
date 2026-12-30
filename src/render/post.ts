import * as THREE from 'three'
import { BlendFunction, BloomEffect, Effect, EffectAttribute, EffectComposer, EffectPass, RenderPass, SMAAEffect, SMAAPreset, ToneMappingEffect, ToneMappingMode, VignetteEffect } from 'postprocessing'
// @ts-expect-error n8ao ships no type declarations
import { N8AOPostPass } from 'n8ao'
import { U } from './uber'

/** Screen-space reflections on wet, up-facing surfaces (roads after rain, flood water, canals). */
class WetReflection extends Effect {
  constructor(cam: THREE.PerspectiveCamera) {
    super('WetReflection', /* glsl */ `
      uniform mat4 uIP; uniform mat4 uIV; uniform mat4 uVP; uniform vec3 uCam; uniform float uWetK; uniform sampler2D uNz; uniform float uTm; uniform float uRainK;
      vec3 wpos(vec2 uv, float d){ vec4 p = uIP * vec4(uv * 2. - 1., d * 2. - 1., 1.); return (uIV * vec4(p.xyz / p.w, 1.)).xyz; }
      void mainImage(const in vec4 col, const in vec2 uv, const in float depth, out vec4 o){
        o = col; if (uWetK < .02 || depth > .99995) return;
        vec3 p = wpos(uv, depth); vec3 n = normalize(cross(dFdx(p), dFdy(p))); if (abs(n.y) < .96 || p.y > 12.) return;
        vec3 v = normalize(p - uCam); float dist = length(p - uCam); if (dist > 900.) return;
        float pud = smoothstep(.46, .60, texture2D(uNz, p.xz * .021).r * .7 + texture2D(uNz, p.xz * .09).g * .3 + uWetK * .14 - .06);
        vec2 rip = (texture2D(uNz, p.xz * .35 + uTm * .05).rg - .5) * (.03 + .05 * uRainK);
        vec3 r = normalize(reflect(v, vec3(rip.x, 1., rip.y))); float f = .04 + .96 * pow(1. - max(dot(-v, vec3(0., 1., 0.)), 0.), 5.); f = mix(.10, 1., f) * uWetK * mix(.35, 1., pud);
        float st = 1.2 + dist * .012; float t = st * (.5 + fract(sin(dot(uv, vec2(12.9898, 78.233))) * 43758.5)); vec3 hit = vec3(0.); float ok = 0.;
        for (int i = 0; i < 26; i++) { vec3 q = p + r * t; vec4 c = uVP * vec4(q, 1.); vec2 s = c.xy / c.w * .5 + .5; if (s.x < 0. || s.x > 1. || s.y < 0. || s.y > 1.) break;
          float sd = texture2D(depthBuffer, s).r; vec3 w = wpos(s, sd); float dz = length(q - uCam) - length(w - uCam); if (dz > 0. && dz < st * 2.6 + t * .12 && sd < .99995) { vec2 e = smoothstep(0., .12, s) * (1. - smoothstep(.88, 1., s)); hit = min(texture2D(inputBuffer, s).rgb, vec3(6.)); ok = e.x * e.y; break; } t += st; st *= 1.13; }
        o.rgb = col.rgb + hit * ok * f * .85; }`, {
      attributes: EffectAttribute.DEPTH, blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform>([['uIP', new THREE.Uniform(cam.projectionMatrixInverse)], ['uIV', new THREE.Uniform(cam.matrixWorld)], ['uVP', new THREE.Uniform(new THREE.Matrix4())], ['uCam', new THREE.Uniform(cam.position)], ['uWetK', new THREE.Uniform(0)], ['uNz', new THREE.Uniform(null)], ['uTm', new THREE.Uniform(0)], ['uRainK', new THREE.Uniform(0)]]),
    })
    this.cam = cam
  }
  private cam: THREE.PerspectiveCamera
  override update() { const u = this.uniforms; (u.get('uVP')!.value as THREE.Matrix4).multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse); u.get('uWetK')!.value = U.uWet.value; u.get('uNz')!.value = U.uNoise.value; u.get('uTm')!.value = U.uTime.value; u.get('uRainK')!.value = U.uRain.value }
}
/** Gentle filmic grade: lifted blacks, warm highlights, restrained saturation. */
class Grade extends Effect {
  constructor() { super('Grade', /* glsl */ `uniform float uK; void mainImage(const in vec4 c, const in vec2 uv, out vec4 o){ vec3 x = c.rgb; float l = dot(x, vec3(.2126, .7152, .0722)); x = mix(vec3(l), x, 1.42); x = mix(x, x * x * (3. - 2. * x), uK); x *= mix(vec3(.99, 1., 1.01), vec3(1.025, 1., .97), smoothstep(0., .8, l)); o = vec4(x, c.a); }`, { uniforms: new Map([['uK', new THREE.Uniform(0.6)]]) }) }
  override update() { this.uniforms.get('uK')!.value = 0.62 - 0.4 * U.uNight.value }
}

export type Quality = 'low' | 'medium' | 'high' | 'ultra'
export const QUALITY: Record<Quality, { dpr: number; msaa: number; ao: boolean; aoHalf: boolean; ssr: boolean; shadow: number; lod: number; cars: number; peds: number; bloom: boolean }> = {
  low: { dpr: 0.85, msaa: 0, ao: false, aoHalf: true, ssr: false, shadow: 1024, lod: 0.6, cars: 260, peds: 60, bloom: true },
  medium: { dpr: 1.0, msaa: 0, ao: true, aoHalf: true, ssr: true, shadow: 2048, lod: 0.8, cars: 480, peds: 140, bloom: true },
  high: { dpr: 1.35, msaa: 4, ao: true, aoHalf: true, ssr: true, shadow: 3072, lod: 1, cars: 750, peds: 260, bloom: true },
  ultra: { dpr: 2, msaa: 4, ao: true, aoHalf: false, ssr: true, shadow: 4096, lod: 1.4, cars: 1000, peds: 420, bloom: true },
}

export class Post {
  composer: EffectComposer
  bloom!: BloomEffect
  private r: THREE.WebGLRenderer; private s: THREE.Scene; private c: THREE.PerspectiveCamera
  constructor(r: THREE.WebGLRenderer, s: THREE.Scene, c: THREE.PerspectiveCamera, q: Quality) { this.r = r; this.s = s; this.c = c; this.composer = this.make(q) }
  private make(q: Quality) {
    const o = QUALITY[q], comp = new EffectComposer(this.r, { frameBufferType: THREE.HalfFloatType, multisampling: o.msaa })
    comp.addPass(new RenderPass(this.s, this.c))
    if (o.ao) { const sz = this.r.getSize(new THREE.Vector2()), ao = new N8AOPostPass(this.s, this.c, sz.x, sz.y); Object.assign(ao.configuration, { aoRadius: 5, distanceFalloff: 1.2, intensity: 2.6, halfRes: o.aoHalf, depthAwareUpsampling: true, aoSamples: 12, denoiseSamples: 6, denoiseRadius: 10, gammaCorrection: false, color: new THREE.Color(0x05070c), transparencyAware: false, autoDetectTransparency: false }); comp.addPass(ao) }
    if (o.ssr) comp.addPass(new EffectPass(this.c, new WetReflection(this.c)))
    this.bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1.6, luminanceSmoothing: 0.35, intensity: 0.55, radius: 0.66 })
    const fx: Effect[] = []; if (o.bloom) fx.push(this.bloom); fx.push(new ToneMappingEffect({ mode: ToneMappingMode.AGX }), new Grade(), new VignetteEffect({ offset: 0.28, darkness: 0.42 }))
    if (!o.msaa) { comp.addPass(new EffectPass(this.c, ...fx)); comp.addPass(new EffectPass(this.c, new SMAAEffect({ preset: SMAAPreset.MEDIUM }))) } else comp.addPass(new EffectPass(this.c, ...fx))
    return comp
  }
  setQuality(q: Quality) { this.composer.dispose(); this.composer = this.make(q) }
}
