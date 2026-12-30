import * as THREE from 'three'
import type { TexSet } from './textures'

/** Uniforms shared by every material in the world. */
export const U = {
  uAlb: { value: null as THREE.Texture | null },
  uNrm: { value: null as THREE.Texture | null },
  uNoise: { value: null as THREE.Texture | null },
  uSign: { value: null as THREE.Texture | null },
  uLeaf: { value: null as THREE.Texture | null },
  /** rgb = night light pools, a = ground height / 16 */
  uLight: { value: null as THREE.Texture | null },
  uOver: { value: null as THREE.Texture | null },
  /** r = ground kind, g = flood depth (0..4 m) */
  uCell: { value: null as THREE.Texture | null },
  uOverOn: { value: 0 },
  uTime: { value: 0 },
  uSigT: { value: 0 },
  uNight: { value: 0 },
  uLit: { value: 0 },
  uWet: { value: 0 },
  uRain: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3) },
  uSunCol: { value: new THREE.Color(1, 0.9, 0.75) },
  uFogH: { value: 220 },
  uWind: { value: 0.4 },
  uMap: { value: 2560 },
  /** 1: the ground map holds smooth cover fields (paved, earth, asphalt) instead of one material per cell */
  uSoft: { value: 0 },
}

export function bindTextures(t: TexSet, sign: THREE.Texture, leaf: THREE.Texture) {
  U.uAlb.value = t.albedo; U.uNrm.value = t.normal; U.uNoise.value = t.noise
  U.uSign.value = sign; U.uLeaf.value = leaf
}

// Height-aware fog with in-scattering toward the sun, shared by all fogged materials.
THREE.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG
varying vec3 vFogW;
#endif`
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
vFogW = (inverse(viewMatrix) * mvPosition).xyz;
#endif`
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
uniform vec3 fogColor; varying vec3 vFogW; uniform float fogDensity;
uniform vec3 uSunDir; uniform vec3 uSunCol; uniform float uFogH;
#endif`
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
{ float vFogDepth = distance(vFogW, cameraPosition); vec3 fd = (vFogW - cameraPosition) / max(vFogDepth, .01);
  { vec3 q = gl_FragColor.rgb; if (!(q.r + q.g + q.b < 1e6)) q = vec3(3.); gl_FragColor.rgb = clamp(q, 0., 3.2); } // sun glints must not swamp the bloom chain
  float hh = exp(-max(vFogW.y, 0.) / uFogH);
  float ff = 1. - exp(-pow(vFogDepth * fogDensity, 1.35) * mix(.45, 1., hh));
  float ss = pow(max(dot(fd, uSunDir), 0.), 6.);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor + uSunCol * ss * .35, clamp(ff, 0., 1.)); }
#endif`

/** Walk cycle. aMat.y = limb id (1/2 legs, 3/4 arms, 5 skirt), aMat.z = stride %, iData.y = pace in m/s (0 = standing, below 0 = bent over work). */
const WALKFN = /* glsl */ `
void rotAt(inout vec3 p, inout vec3 n, float y0, float a){ float c = cos(a), s = sin(a), y = p.y - y0, z = p.z; p.y = y0 + y * c + z * s; p.z = z * c - y * s; n = vec3(n.x, n.y * c + n.z * s, n.z * c - n.y * s); }
void pose(inout vec3 p, inout vec3 n){
  float id = aMat.y, on = step(.01, iData.y), wk = step(iData.y, -.01), amp = on * (aMat.z > .5 ? aMat.z / 100. : 1.), ph = uTime * 4.6 * iData.y + iData.x * 40., s1 = sin(ph), c1 = cos(ph);
  float sg = id < 1.5 || id > 3.5 ? 1. : -1.;
  if (id > .5 && id < 2.5) { rotAt(p, n, .48, -(1. - smoothstep(.41, .55, p.y)) * amp * (.05 + .95 * max(0., sg * c1))); rotAt(p, n, .86, sg * s1 * .42 * amp); }
  else if (id > 2.5 && id < 4.5) { rotAt(p, n, 1.1, (1. - smoothstep(1.03, 1.17, p.y)) * (.16 + .3 * on * (.6 + .6 * sg * s1))); rotAt(p, n, 1.37, sg * s1 * .46 * on); }
  else if (id > 4.5) { float w = 1. - smoothstep(.1, .9, p.y); p.z *= 1. + w * .75 * abs(s1) * on; p.x *= 1. + w * .06 * s1 * on; }
  if (wk > .5) { float w = sin(uTime * 3.2 + iData.x * 40.); if (id > 2.5 && id < 4.5) rotAt(p, n, 1.37, .62 + .2 * w); if (id < .5 || (id > 2.5 && id < 4.5)) rotAt(p, n, .9, -smoothstep(.82, 1.02, p.y) * (.24 + .07 * w)); }
  p.y -= .86 * (1. - cos(.42 * s1)) * on; p.x += s1 * .012 * on;
}
`

const VPARS = /* glsl */ `
attribute vec2 aUv; attribute vec4 aCol; attribute vec4 aMat;
varying vec2 vU; varying vec4 vC; flat varying vec4 vM; varying vec3 vW; varying float vLY; flat varying vec4 vI; flat varying vec3 vTint;
#ifdef USE_INSTANCING
attribute vec4 iData; attribute vec3 iTint;
#endif
uniform float uTime; uniform float uWind;
#ifdef WALKER
WALKFN
#endif
`
const VMAIN = /* glsl */ `
#include <begin_vertex>
vU = aUv; vC = aCol; vM = aMat; vLY = position.y;
#ifdef USE_INSTANCING
  vI = iData; vTint = iTint;
  vec3 iPos = instanceMatrix[3].xyz;
#else
  vI = vec4(0., 999., 0., 0.); vTint = vec3(1.);
  vec3 iPos = vec3(0.);
#endif
#ifdef LEAFY
  { float k = smoothstep(2., 12., position.y) * uWind; float ph = iPos.x * .05 + iPos.z * .07;
    transformed.x += (sin(uTime * 1.3 + ph + position.y * .3) * .16 + sin(uTime * 3.1 + position.z * 1.7 + ph) * .05) * k;
    transformed.z += (cos(uTime * 1.1 + ph + position.x * .3) * .13 + sin(uTime * 3.7 + position.x * 1.9) * .05) * k; }
#endif
#ifdef WALKER
  { vec3 n = vec3(0., 1., 0.); pose(transformed, n); }
#endif
`

const FPARS = /* glsl */ `
#include <map_pars_fragment>
precision highp sampler2DArray;
varying vec2 vU; varying vec4 vC; flat varying vec4 vM; varying vec3 vW; varying float vLY; flat varying vec4 vI; flat varying vec3 vTint;
uniform sampler2DArray uAlb; uniform sampler2DArray uNrm; uniform sampler2D uNoise; uniform sampler2D uSign; uniform sampler2D uLight; uniform sampler2D uOver; uniform sampler2D uCell;
#ifdef LEAFY
uniform sampler2D uLeaf;
#endif
uniform float uTime; uniform float uSigT; uniform float uNight; uniform float uLit; uniform float uWet; uniform float uRain; uniform float uOverOn; uniform float uMap; uniform float uSoft;
#ifndef USE_FOG
uniform vec3 uSunDir; uniform vec3 uSunCol;
#endif
float hh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float gRough, gMetal, gAO; vec3 gN2; vec3 gEmi; float gWet; float gFlatten; vec2 gUV;
#ifdef ROAD
ROADFN
#endif
vec4 layer(int l, vec2 uv, out vec4 nt){ nt = texture(uNrm, vec3(uv, float(l))); vec4 a = texture(uAlb, vec3(uv, float(l))); a.rgb *= a.rgb; return a; }
vec4 layerG(int l, vec2 uv, vec2 dx, vec2 dy, out vec4 nt){ nt = textureGrad(uNrm, vec3(uv, float(l)), dx, dy); vec4 a = textureGrad(uAlb, vec3(uv, float(l)), dx, dy); a.rgb *= a.rgb; return a; }
/* Tropical weathering of plaster and concrete: runoff, damp and mould, hairline cracks, and render that has dropped off the brick. */
void wallWear(int L, inout vec3 c, vec3 tint, vec3 wn, float up, vec4 big){
  float side = 1. - abs(wn.y); if (side < .3) return;
  float dist = length(vW - cameraPosition), age = .45 + .75 * hh(vec2(vI.x * 13., 2.));
  vec2 P = gUV * (L == 0 ? 3. : 4.) + vI.x * vec2(37., 0.);
  vec4 S = texture2D(uNoise, vec2(P.x * .16, P.y * .011));
  if (dist > 170.) { c *= mix(vec3(.99), vec3(.66, .64, .60), max(smoothstep(.48, .74, S.g) * .6 * age, smoothstep(1.4, .0, up) * .4)); return; }
  vec4 A = texture2D(uNoise, P * .045), F = texture2D(uNoise, vec2(P.x * .9, P.y * .035));
  c *= .90 + .22 * A.r;
  float run = smoothstep(.50, .74, S.g * .62 + F.r * .38) * (.55 + .45 * F.b); c *= mix(vec3(1.), vec3(.47, .44, .38), run * .62 * age * side);
  vec4 D = texture2D(uNoise, P * .23 + .41);
  float damp = smoothstep(1.5, .0, up - (A.g - .5) * 3.) * smoothstep(.30, .62, D.g); c = mix(c, c * vec3(.44, .43, .34), damp * .75 * age);
  float fade = smoothstep(95., 35., dist); if (fade <= 0.) return;
  // hairline cracks, only in some areas of a wall
  float cr = abs(A.b + (D.b - .5) * .30 - .5), cw = max(fwidth(cr), .0012), cl = (1. - smoothstep(cw * .4, cw * 1.6, cr)) * smoothstep(.50, .60, A.a) * min(1., .004 / cw);
  c *= 1. - .62 * cl * fade;
  // second octave of the same surface keeps the render grainy at arm's length
  vec4 nt; vec4 mi = layer(L, gUV * 5.7 + .3, nt); float nf = smoothstep(26., 7., dist); c *= mix(1., clamp(mi.g / .78, .7, 1.25), nf * .5); gN2.xy += (nt.xy * 2. - 1.) * nf * .8;
  if (L == 0 && up < 14.) {
    float sp = A.g * .55 + D.r * .33 + F.g * .0 + texture2D(uNoise, P * 1.1).b * .12 + .10 * smoothstep(3.5, .0, up) + .035 * (age - .8), th = .665, e = max(fwidth(sp), .002);
    float hole = smoothstep(th - e, th + e, sp) * fade, lip = smoothstep(th - .016, th, sp) * (1. - hole) * fade;
    if (hole > 0.) { vec4 bn; vec4 br = layer(2, P / 1.6, bn); float mortar = smoothstep(th + .035, th + .012, sp); vec3 bc = mix(br.rgb * .85, vec3(.36, .34, .31) * (.7 + .5 * D.a), mortar) * mix(.45, 1., smoothstep(th, th + .012, sp)); c = mix(c, bc, hole); gN2.xy = mix(gN2.xy, (bn.xy * 2. - 1.) * (1. - mortar), hole); gRough = mix(gRough, .95, hole); }
    c *= 1. + .10 * lip;
  }
}
/* Room behind a pane: returns colour, light multiplier in a. uv is in room units. */
vec4 room(vec2 uv, vec3 rd, float kind, float seed, float depth){
  vec2 id = floor(uv); vec3 p = vec3(fract(uv), 0.);
  float h = hh(id + seed * 91.7), h2 = hh(id * 1.7 + seed * 13.1 + 4.);
  rd.z = max(rd.z, .05) / depth; vec3 inv = 1. / (abs(rd) + 1e-4);
  vec3 t3 = vec3((rd.x > 0. ? 1. - p.x : p.x) * inv.x, (rd.y > 0. ? 1. - p.y : p.y) * inv.y, inv.z);
  float t = min(t3.x, min(t3.y, t3.z)); vec3 q = p + rd * t;
  vec3 wall = mix(vec3(.62, .57, .50), vec3(.50, .56, .58), h2); vec3 c; float l = 1. - .45 * q.z;
  if (t == t3.y) { if (rd.y > 0.) { c = vec3(.75); float s = step(abs(fract(q.x * 2.) - .5), .3) * step(abs(fract(q.z * 2.) - .5), .12); l += 3. * s; } else c = mix(vec3(.30, .20, .13), vec3(.32), step(.5, h)); }
  else if (t == t3.x) c = wall * .8;
  else { c = wall; float f = step(q.y, .38 + .25 * hh(vec2(floor(q.x * 5.), h * 50.))) * step(.12, hh(vec2(floor(q.x * 5.), h * 20.))); c = mix(c, vec3(.22, .16, .12) + .25 * vec3(hh(vec2(floor(q.x * 5.), h)), h2, h), f * .8);
    if (kind > 1.5) { float s = step(.12, fract(q.y * 5.)); c = mix(vec3(.3), mix(vec3(.75, .5, .2), vec3(.3, .55, .7), hh(floor(q.xy * vec2(9., 5.)) + h)), s); l = 1.; } }
  float cur = step(.58, h2) * step(kind, .5) + step(.72, h2) * step(.5, kind) * step(kind, 1.5);
  float drop = fract(h2 * 7.3); if (cur > .5 && p.y > (kind < .5 ? .0 : 1. - drop)) { c = mix(vec3(.72, .66, .55), vec3(.55, .60, .62), h) * (.85 + .15 * sin(p.x * 60.)); l = .55; }
  return vec4(c, l);
}
/* Occupancy: whole office bays stay late together, homes flicker on one by one. */
float occ(vec2 cell, float kind, float s){ float a = hh(cell + s), g = hh(floor(cell / vec2(5., 1.)) + s * 1.7 + 11.); return kind < .5 ? a : mix(a, g, .68); }
float glow(float h){ return .10 + 1.05 * h * h; }
float litP(float kind){ return kind < .5 ? .78 * uLit : kind < 1.5 ? .48 * uLit : min(1., uLit * 1.6); }
vec3 litCol(float kind, float h){ return kind < .5 ? mix(vec3(1., .62, .30), vec3(.80, .90, 1.), step(.62, h)) : kind < 1.5 ? mix(vec3(1., .74, .44), vec3(.86, .93, 1.), h * h) : mix(vec3(1., .82, .58), vec3(.95, .97, 1.), h); }
`

const FMAP = /* glsl */ `
gUV = vU; int L = int(vM.x + .5);
#ifdef GROUND
{ vec2 jw = vW.xz + ((texture2D(uNoise, vW.xz * .021).rg - .5) * 9. + (texture2D(uNoise, vW.xz * .13).rg - .5) * 2.4); if (uSoft < .5) L = int(texture2D(uCell, jw / uMap + .5).r * 255. + .5); else L = 7; gUV = vW.xz * .2; }
#endif
#ifdef ROAD
if (L == 5) gUV = vW.xz / 6.;
#endif
gEmi = vec3(0.); gAO = 1.; gN2 = vec3(0., 0., 1.); gRough = .8; gMetal = 0.; gWet = 0.; gFlatten = 0.;
#ifdef USE_INSTANCING
#ifndef WALKER
if (vLY > vI.y) discard;
#endif
#endif
vec3 wn0 = normalize(cross(dFdx(vW), dFdy(vW)));
vec3 tcol = vC.rgb * vC.rgb; tcol = mix(tcol, tcol * vTint * vTint, vC.a);
#ifdef WALKER
if (vM.w > .5) { // per-person colours: 1 skin, 2 trousers, 3 batik, 4 scarf
  float a = hh(vec2(vI.x * 91., 3.)), e = hh(vec2(vI.x * 57., 8.));
  if (vM.w < 1.5) tcol *= mix(vec3(1.5, 1.42, 1.36), vec3(.52, .46, .42), vI.z);
  else if (vM.w < 2.5) tcol *= a < .4 ? mix(vec3(.035, .055, .11), vec3(.13, .19, .30), e) : a < .65 ? vec3(.022, .023, .027) : a < .85 ? mix(vec3(.30, .23, .14), vec3(.16, .13, .09), e) : vec3(.13, .14, .13);
  else if (vM.w < 3.5) { vec2 p = vU * 22.; p.x += .5 * mod(floor(p.y), 2.); vec2 f = fract(p) - .5; float r = length(f), g = atan(f.y, f.x); float fl = smoothstep(.04, .0, abs(r - .30 - .07 * cos(g * 4.))) + smoothstep(.10, .06, r) + smoothstep(.03, .0, abs(r - .17)); vec2 d = abs(fract(vU * 66.) - .5); fl = max(fl, .55 * smoothstep(.16, .08, length(d)) * step(.42, r)); fl = mix(clamp(fl, 0., 1.), .4, smoothstep(.15, .5, fwidth(p.x) + fwidth(p.y))); tcol = mix(tcol * vec3(.34, .28, .24), vec3(.62, .44, .20), fl); }
  else tcol = a < .3 ? vec3(.72, .66, .56) : a < .5 ? vec3(.035, .036, .045) : a < .7 ? vec3(.45, .22, .22) : a < .85 ? vec3(.12, .17, .28) : vec3(.20, .30, .24);
}
#endif
vec3 viewW = normalize(vW - cameraPosition);
vec4 lm = texture2D(uLight, vW.xz / uMap + .5);
float hAbove = max(vW.y - lm.a * 16., 0.);
vec4 big = texture2D(uNoise, vW.xz * .0043 + vW.y * .003);
#ifdef LEAFY
if (L == 30) {
  vec4 lf = texture2D(uLeaf, vU); float al = lf.a; al = (al - .42) / max(fwidth(al), .02) + .5; if (al < .5) discard;
  diffuseColor.rgb = lf.rgb * tcol * (.8 + .5 * big.r); gRough = .74; gAO = vM.y / 255.;
} else
#endif
if (L < 20) {
  vec4 nt; vec4 a = layer(L, gUV, nt); vec3 c = a.rgb * tcol; gRough = a.a; gMetal = nt.a; gAO = nt.b;
#ifdef GROUND
  if (L == 1) c *= .56; else if (L == 7) c *= vec3(.80, .86, .74); else if (L == 16) c *= .8;
  if (uSoft > .5) {
    vec3 g = texture2D(uCell, vW.xz / uMap + .5).rgb + (texture2D(uNoise, vW.xz * .11).g - .5) * .10; vec3 e = max(fwidth(g), vec3(.035)); g = smoothstep(vec3(.5) - e, vec3(.5) + e, g); vec4 n2;
    vec4 q; vec2 dx = dFdx(vW.xz), dy = dFdy(vW.xz); // gradients taken outside the branches: most pixels need one material only
    if (g.g > .003) { q = layerG(8, gUV, dx * .2, dy * .2, n2); c = mix(c, q.rgb, g.g); nt = mix(nt, n2, g.g); gRough = mix(gRough, q.a, g.g); }
    if (g.r > .003) { q = layerG(6, gUV * 1.6, dx * .32, dy * .32, n2); c = mix(c, q.rgb * vec3(.60, .59, .57), g.r); nt = mix(nt, n2, g.r); gRough = mix(gRough, q.a, g.r); }
    if (g.b > .003) { q = layerG(5, vW.xz / 6., dx / 6., dy / 6., n2); c = mix(c, q.rgb, g.b); nt = mix(nt, n2, g.b); gRough = mix(gRough, q.a, g.b); }
    gAO = nt.b;
  }
#endif
  gN2 = vec3((nt.xy * 2. - 1.) * vec2(1., 1.), 0.); gN2.z = sqrt(max(0., 1. - dot(gN2.xy, gN2.xy)));
#ifdef WALKER
  if (L == 15) { vec2 fp = vU * vec2(5., 2.2) + vI.x * 7.; vec3 fo = texture2D(uNoise, fp).rgb; gN2.xy = gN2.xy * .06 + (fo.rg - .5) * 1.1; c *= .72 + .56 * fo.b; }
#endif
  if (L == 18) { // bark: some species wear smooth; moss climbs the shaded foot
    float sm = vM.y / 255.; c = mix(c, tcol * vec3(.33, .29, .24) * (.7 + .6 * texture2D(uNoise, gUV * vec2(.5, 1.6)).r), sm); gN2.xy *= 1. - .7 * sm; gAO = mix(gAO, 1., sm);
    float mo = smoothstep(1.6, .1, hAbove) * smoothstep(.42, .62, texture2D(uNoise, vW.xz * .4 + vW.y * .23).g); c = mix(c, vec3(.085, .115, .035) * (.6 + a.r), mo * .6); }
  if (L == 0 || L == 1) wallWear(L, c, tcol, wn0, hAbove, big);
  if (L == 12) { // rain streaks, grime at the foot of walls
    float s = texture2D(uNoise, vec2((vW.x + vW.z) * .11, vW.y * .012)).g; float gr = texture2D(uNoise, (vW.xz + vW.y) * .03).b;
    float k = smoothstep(.52, .78, s) * .38 + smoothstep(1.6, .0, hAbove) * .34 * smoothstep(.3, .65, gr); k *= .35;
    c *= mix(vec3(1.), vec3(.42, .40, .36), k * (1. - abs(wn0.y))); }
  if (wn0.y > .6) c *= .82 + .36 * big.g;
  if (L == 5) { // asphalt: patches, cracks, oil
    float pa = texture2D(uNoise, floor(vW.xz * .32) * .173).r; vec2 pf = abs(fract(vW.xz * .32) - .5); if (uSoft < .5) c *= pa > .69 && max(pf.x, pf.y) < .44 ? .62 : 1.; else c *= .92 + .16 * texture2D(uNoise, vW.xz * .05).g;
    float cr = abs(texture2D(uNoise, vW.xz * .031).b - .5) + abs(texture2D(uNoise, vW.xz * .11).r - .5) * .22; c *= mix(.45, 1., smoothstep(.0, .011, cr)); c *= .8 + .5 * texture2D(uNoise, vW.xz * .013).a;
#ifdef ROAD
roadMarks(c, gRough);
#endif
}
  diffuseColor.rgb = c;
} else if (L == 24) {
  // Glazing: reflective coating over a parallax interior.
  vec3 dpx = dFdx(vW), dpy = dFdy(vW); vec2 dux = dFdx(vU), duy = dFdy(vU); float det = dux.x * duy.y - dux.y * duy.x; det = abs(det) < 1e-9 ? 1e-9 : det;
  vec3 T = (dpx * duy.y - dpy * dux.y) / det, B = (dpy * dux.x - dpx * duy.x) / det; float lt = max(length(T), .01), lb = max(length(B), .01);
  vec3 N0 = dot(wn0, viewW) > 0. ? -wn0 : wn0; vec3 rd = vec3(dot(viewW, T / lt) / lt, dot(viewW, B / lb) / lb, dot(viewW, -N0));
  float kind = vM.z; vec4 r = room(vU, rd, kind, vM.y / 255. + vI.x, 4.5);
  float dfade = smoothstep(420., 160., length(vW - cameraPosition)); r = mix(vec4(.34, .34, .33, .8), r, dfade);
  float h = hh(floor(vU) + (vM.y / 255. + vI.x) * 37.); float on = step(occ(floor(vU), kind, (vM.y / 255. + vI.x) * 37.), litP(kind));
  vec3 lc = litCol(kind, fract(h * 9.7)); float refl = vM.w / 255.;
  gEmi += r.rgb * r.a * lc * on * uNight * (kind > 1.5 ? 1.5 : 1.9 * glow(fract(h * 5.3))) + r.rgb * r.a * (1. - uNight) * .10 * (1. - refl);
  diffuseColor.rgb = mix(vec3(.03, .035, .04), tcol, clamp(refl * 1.3, 0., 1.)); gMetal = refl; gRough = .07;
  vec2 pid = floor(vU * vec2(2., 1.)); gN2 = vec3((hh(pid + 3.) - .5) * .022, (hh(pid + 9.) - .5) * .022, 1.);
} else if (L == 27) {
  // Distant facade: windows resolved analytically, fades to its average when minified.
  vec2 f = fract(vU); vec2 fw = fwidth(vU); float mg = vM.z / 255. * .5; vec2 e = smoothstep(vec2(mg) - fw, vec2(mg) + fw, f) * (1. - smoothstep(1. - mg - fw, 1. - mg + fw, f));
  float w = e.x * e.y; float avg = (1. - 2. * mg) * (1. - 2. * mg); w = mix(w, avg, smoothstep(.35, .9, max(fw.x, fw.y)));
  float kind = vM.w > 127. ? 1. : 0.; float refl = kind > .5 ? (vM.w - 128.) / 127. : .25;
  float h = hh(floor(vU) + (vM.y / 255. + vI.x) * 37.); float p = litP(kind); float on = mix(step(occ(floor(vU), kind, (vM.y / 255. + vI.x) * 37.), p) * glow(fract(h * 5.3)), p * .4, smoothstep(.5, 1.2, max(fw.x, fw.y)));
  vec3 gl = kind > .5 ? tcol : vec3(.05, .06, .07);
  diffuseColor.rgb = mix(kind > .5 ? mix(tcol, vec3(.35), .5) : tcol, gl, w); gMetal = w * refl; gRough = mix(.75, .1, w);
  gEmi += litCol(kind, fract(h * 9.7)) * on * w * uNight * 1.0;
} else if (L == 25) { // lamps: y = strength, z = mode (0 night, 1 always, 2 aviation blink, 3 hot/fire)
  float k = vM.y / 40.; float m = vM.z; diffuseColor.rgb = tcol * .5; gRough = .3;
  float on = m < .5 ? smoothstep(.15, .5, uNight) : m < 1.5 ? .35 + .65 * uNight : m < 2.5 ? step(.55, fract(uTime * .55 + vI.x)) : .8 + .2 * sin(uTime * 9. + vW.y * 3.);
  gEmi += tcol * k * on;
} else if (L == 26) {
  vec4 s = texture2D(uSign, vU); diffuseColor.rgb = s.rgb; gRough = .4; gEmi += s.rgb * (.06 + 1.15 * uNight) * vM.y / 255.;
} else if (L == 28) { diffuseColor.rgb = tcol; gRough = vM.y / 255.; gMetal = vM.z / 255.; }
else if (L == 29) { // traffic signal: y = lens (0 r,1 y,2 g), iData.w = phase axis, z = offset
  float t = mod(uSigT + vI.z, 24.); float ax = vI.w; float tt = mod(t + ax * 12., 24.); float st = tt < 9.5 ? 2. : tt < 11.5 ? 1. : 0.;
  float on = step(abs(st - vM.y), .1); diffuseColor.rgb = tcol * .12; gEmi += tcol * on * 3.; gRough = .3; }
/* wetness and puddles on up-facing surfaces */
{ float up = smoothstep(.75, .97, abs(wn0.y)); 
#ifndef LEAFY
  float pud = smoothstep(.50, .60, texture2D(uNoise, vW.xz * .021).r * .7 + texture2D(uNoise, vW.xz * .09).g * .3 + uWet * .14 - .06) * uWet;
  float hard = (L == 5 || L == 6 || L == 1 || L == 13 || L == 14) ? 1. : (L == 7 || L == 8 || L == 16) ? .45 : .25; if (hAbove > 3.) hard *= .6;
  gWet = up * uWet * hard; diffuseColor.rgb *= 1. - .48 * gWet; gRough = mix(gRough, .28, gWet * .8); float pp = pud * up * hard; gRough = mix(gRough, .04, pp); gFlatten = pp; diffuseColor.rgb *= 1. - .4 * pp; gMetal = mix(gMetal, 0., pp);
#else
  gRough = mix(gRough, .3, uWet * .7);
#endif
}
if (uOverOn > 0.) { vec4 ov = texture2D(uOver, vW.xz / uMap + .5); float g = dot(diffuseColor.rgb, vec3(.3, .59, .11)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(g) * .55 + .05, .85 * uOverOn); diffuseColor.rgb = mix(diffuseColor.rgb, ov.rgb * (.35 + g), ov.a * .85 * uOverOn); gMetal *= 1. - uOverOn; gEmi *= 1. - .8 * uOverOn; gEmi += ov.rgb * ov.a * uOverOn * (.10 + .10 * uNight); }
`

const FNORM = /* glsl */ `
#include <normal_fragment_maps>
{ vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(gUV), s1 = dFdy(gUV);
  vec3 q1p = cross(q1, normal), q0p = cross(normal, q0); vec3 T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y; float dt = max(dot(T, T), dot(B, B)); float sc = dt == 0. ? 0. : inversesqrt(dt);
  vec3 m = gN2; m.xy *= 1. - gFlatten;
  if (gFlatten > .01 && uRain > .01) { vec2 rp = vW.xz * 1.6; vec2 ri = floor(rp); float rt = fract(uTime * 1.3 + hh(ri)); vec2 rc = fract(rp) - .5 - (vec2(hh(ri + 2.), hh(ri + 5.)) - .5) * .5; float rd = length(rc); m.xy += normalize(rc + 1e-4) * sin((rd - rt * .5) * 50.) * smoothstep(.07, .0, abs(rd - rt * .5)) * (1. - rt) * .5 * uRain * gFlatten; }
  float fadeN = 1. / (1. + dot(fwidth(gUV), vec2(1.)) * 1.5);
  if (sc > 0.) normal = normalize(T * sc * m.x * fadeN + B * sc * m.y * fadeN + normal * m.z); }
`

const FEND = /* glsl */ `
#include <lights_fragment_end>
{ // baked street-lighting: thousands of lamps for the cost of one texture fetch
  reflectedLight.indirectDiffuse = mix(vec3(dot(reflectedLight.indirectDiffuse, vec3(.3, .5, .2))), reflectedLight.indirectDiffuse, .5); // tropical haze: shade is far less blue than a clear sky
  float fall = exp(-max(hAbove - 2., 0.) / 7.); vec3 wN = inverseTransformDirection(normal, viewMatrix); float up = .55 + .45 * wN.y;
  reflectedLight.indirectDiffuse += material.diffuseContribution * lm.rgb * lm.rgb * fall * up * uNight * 1.05;
  // moonlit haze plus city glow keeps the night readable; landmarks carry floodlights (iData.z < 0)
  reflectedLight.indirectDiffuse += material.diffuseContribution * uNight * (vec3(.013, .019, .036) + vec3(.016, .010, .005) * exp(-hAbove / 30.));
  reflectedLight.indirectDiffuse += material.diffuseContribution * vec3(1., .80, .54) * max(-vI.z, 0.) * uNight * .6 * (.25 + .75 * exp(-vLY / 60.)) * (1. - .5 * wN.y);
  reflectedLight.indirectSpecular += lm.rgb * lm.rgb * fall * uNight * gWet * .10;
}
`

/** Lane markings evaluated analytically: vU = (across, along) metres, vM.y road type, vM.z flags, vM.w busway/one-way. */
const ROADFN = /* glsl */ `
float ln(float x, float w){ float f = fwidth(x) + 1e-4; return clamp((w * .5 - abs(x)) / f + .5, 0., 1.) * min(1., w / f * 1.4); }
float dash(float s, float p, float d){ float f = fwidth(s) + 1e-4; float q = abs(mod(s, p) - p * .5); return clamp((d * .5 - q) / f + .5, 0., 1.); }
void roadMarks(inout vec3 c, inout float rough){
  float a = vU.x, s = vU.y, A = abs(a); float t = vM.y, fl = vM.z, ex = vM.w; vec3 W = vec3(.74, .73, .69), Y = vec3(.78, .55, .10); float m = 0., y = 0.;
  float wear = .55 + .45 * smoothstep(.32, .55, texture2D(uNoise, vW.xz * .23).g); float zone = fl > .5 ? smoothstep(4.6, 5., s) : 1.;
  if (t > 9.5) { // true-shape carriageway: a counts lanes from the left kerb, fl = lanes, ex bit 0 = two-way
    float w = 3.1, q = a * w, c0 = fl * .5; bool two = mod(ex, 2.) > .5; float k = clamp(floor(a + .5), 0., fl);
    if (fl > 1.5 && k > .5 && k < fl - .5) { bool mid = two && abs(k - c0) < .3; m = ln((a - k) * w, mid ? .15 : .12) * (mid && fl > 3.5 ? 1. : dash(s, mid ? 6. : 9., 3.)); }
    if (fl > 2.5 || !two) m = max(m, max(ln(q - .28, .13), ln((fl - a) * w - .28, .13)));
    if (ex > 1.5) c = mix(c, vec3(.30, .085, .06) * (.7 + .6 * c.r * 4.), .8);
    c = mix(c, W, m * wear); rough = mix(rough, .6, m * .6); return; }
  if (t > 8.5) return;
  if (t < 1.5) m = ln(a, .12) * dash(s, 5., 2.4) * zone;
  else if (t < 2.5) { m = max(ln(a, .14) * (fl > .5 ? zone : dash(s, 5., 2.5)), max(ln(A - 3., .11) * dash(s, 5., 2.) * zone, ln(A - 5.72, .13))); }
  else if (t < 3.5) { m = max(max(ln(A - 6.1, .11) * dash(s, 5., 2.) * zone, ln(A - 8.2, .14)), ln(A - 3.45, .11) * dash(s, 5., 2.) * zone * (1. - step(.5, ex)));
    if (ex > .5) { float bw = smoothstep(.55, .6, A) * (1. - smoothstep(3.32, 3.38, A)); c = mix(c, vec3(.30, .085, .06) * (.7 + .6 * c.r * 4.), bw * .82); y = max(ln(A - 3.45, .2), ln(A - .62, .12)); } }
  else if (t < 4.5) { m = max(max(ln(A - 3.7, .14) * dash(s, 10., 4.), ln(A - 6.4, .14) * dash(s, 10., 4.)), max(ln(A - 8.75, .18), ln(A - .85, .18))); }
  else { m = ln(a, .11) * dash(s, 5., 2.4) * zone; float d = ex > 1.5 ? s : 10. - s; vec2 q = vec2(A - 1.65, d - 5.); float sh = step(abs(q.x), .09) * step(abs(q.y + .3), 1.1); float hd = step(0., q.y - .8) * step(q.y - .8 + abs(q.x) * 2.2, 1.1); if (fl < .5) m = max(m, max(sh, hd) * smoothstep(.5, .1, fwidth(a))); }
  if (fl > .5) { float hw = t < 1.5 || t > 4.5 ? 3.2 : t < 2.5 ? 5.7 : t < 3.5 ? 8.2 : 8.7; float in1 = step(A, hw); float ff = fwidth(a) + 1e-4; float st = clamp((.27 - abs(mod(a, 1.) - .5)) / ff + .5, 0., 1.); st = mix(st, .54, smoothstep(.3, .9, ff)); m = max(m, st * step(.7, s) * step(s, 3.1) * in1); m = max(m, step(3.75, s) * step(s, 4.15) * step(a, -.1) * in1); }
  if (fl > 1.5) { }
  c = mix(c, W, m * wear); c = mix(c, Y, y * wear); rough = mix(rough, .6, max(m, y) * .6);
  c *= 1. - .16 * (1. - smoothstep(.0, .5, abs(A - 1.6))) * step(t, 4.6);
}
`
export type UberKind = 'solid' | 'leaf' | 'walker' | 'ground' | 'road'

export function makeUber(kind: UberKind = 'solid', opts: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, shadowSide: kind === 'leaf' ? THREE.DoubleSide : THREE.FrontSide, ...opts })
  if (kind === 'leaf') { m.defines = { ...m.defines, LEAFY: 1 }; m.side = THREE.DoubleSide }
  if (kind === 'walker') m.defines = { ...m.defines, WALKER: 1 }
  if (kind === 'ground') m.defines = { ...m.defines, GROUND: 1 }
  if (kind === 'road') m.defines = { ...m.defines, ROAD: 1 }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VPARS.replace('WALKFN', WALKFN))
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + (kind === 'walker' ? '{ vec3 q = position; pose(q, objectNormal); }' : ''))
      .replace('#include <begin_vertex>', VMAIN)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        { vec4 wp = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
          vW = (modelMatrix * wp).xyz; }`)
    s.fragmentShader = s.fragmentShader.replace('#include <map_pars_fragment>', FPARS.replace('ROADFN', ROADFN))
      .replace('#include <fog_pars_fragment>', '')
      .replace('#include <common>', '#include <common>\n#include <fog_pars_fragment>')
      .replace('#include <map_fragment>', FMAP)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gMetal;')
      .replace('#include <normal_fragment_maps>', FNORM + (kind === 'leaf' ? '\nif (L == 30) normal = normalize(vNormal);' : ''))
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gEmi;')
      .replace('#include <lights_fragment_end>', FEND)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= gAO; reflectedLight.indirectSpecular *= mix(gAO, 1., gMetal * .5) * (gMetal > .1 ? 1. : smoothstep(-.2, .6, gAO));' + (kind === 'leaf' ? 'if (L == 30) { reflectedLight.directDiffuse += diffuseColor.rgb * uSunCol * pow(max(dot(viewW, uSunDir), 0.), 3.) * .25 * gAO; }' : ''))
  }
  m.customProgramCacheKey = () => 'uber-' + kind
  return m
}

/** Shadow material that walks in step with the figure casting it. */
export function makeWalkerDepth(): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = U.uTime
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aMat; attribute vec4 iData; uniform float uTime;\n' + WALKFN)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n{ vec3 n = vec3(0., 1., 0.); pose(transformed, n); }')
  }
  m.customProgramCacheKey = () => 'uberdepth-walker'
  return m
}

/** Shadow material: honours the construction clip height. */
export function makeDepth(leaf = false): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  if (leaf) m.side = THREE.DoubleSide
  m.onBeforeCompile = (s) => {
    if (leaf) s.uniforms.uLeaf = U.uLeaf
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec2 aUv; attribute vec4 aMat; varying vec2 vU; flat varying float vL; varying float vCut;
      #ifdef USE_INSTANCING
      attribute vec4 iData;
      #endif`).replace('#include <begin_vertex>', `#include <begin_vertex>
      vU = aUv; vL = aMat.x; vCut = 1.;
      #ifdef USE_INSTANCING
      vCut = iData.y - position.y;
      #endif`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vU; flat varying float vL; varying float vCut; ${leaf ? 'uniform sampler2D uLeaf;' : ''}`)
      .replace('#include <map_fragment>', `if (vCut < 0.) discard; ${leaf ? 'if (vL > 29.5 && texture2D(uLeaf, vU).a < .4) discard;' : ''}`)
  }
  m.customProgramCacheKey = () => 'uberdepth' + leaf
  return m
}
