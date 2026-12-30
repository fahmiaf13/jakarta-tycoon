import * as THREE from 'three'

/** Material layers in the PBR texture array. Values ≥ 24 are shader-only materials. */
export const M = {
  PLASTER: 0, CONCRETE: 1, BRICK: 2, ROOFTILE: 3, SENG: 4, ASPHALT: 5, PAVING: 6, GRASS: 7, DIRT: 8, METAL: 9,
  WOOD: 10, CERAMIC: 11, ACP: 12, MEMBRANE: 13, STONE: 14, FABRIC: 15, SAND: 16, GOLD: 17, BARK: 18, PLASTIC: 19,
  LAYERS: 20,
  GLASS: 24, LAMP: 25, SIGN: 26, FACADE: 27, PAINT: 28, SIGNAL: 29, LEAF: 30, WATER: 31,
} as const

/** Metres covered by one repeat of each layer. */
export const SCALE = [3, 4, 1.6, 2.2, 2.4, 6, 2.4, 5, 5, 2, 1.6, 1.8, 3, 5, 4, 2, 5, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]

const FRAG = /* glsl */ `
precision highp float;
uniform int uLayer; uniform int uPass; uniform vec2 uRes;
in vec2 vUv; out vec4 o;
float h1(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec2 h2(vec2 p){ return vec2(h1(p),h1(p+17.7)); }
float vn(vec2 u,float f){ vec2 p=u*f,i=floor(p),t=fract(p); t=t*t*t*(t*(t*6.-15.)+10.);
  #define H(a) h1(mod(i+a,f)+f*.137)
  return mix(mix(H(vec2(0,0)),H(vec2(1,0)),t.x),mix(H(vec2(0,1)),H(vec2(1,1)),t.x),t.y); }
float fbm(vec2 u,float f){ float a=.5,s=0.; for(int i=0;i<6;i++){ s+=a*vn(u,f); f*=2.; a*=.5; } return s; }
vec3 wor(vec2 u,float f){ vec2 p=u*f,i=floor(p),t=fract(p); float a=9.,b=9.,id=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); vec2 c=mod(i+g,f); vec2 r=g+h2(c+f)-t; float d=dot(r,r);
    if(d<a){b=a;a=d;id=h1(c+3.);} else if(d<b) b=d; } return vec3(sqrt(a),sqrt(b)-sqrt(a),id); }
float plates(vec2 u,vec2 f){ vec2 p=u*f,i=floor(p),t=fract(p); float a=9.,b=9.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y),r=g+h2(mod(i+g,f)+5.)-t; float d=dot(r,r); if(d<a){b=a;a=d;} else if(d<b) b=d; } return sqrt(b)-sqrt(a); }
float crack(vec2 u,float f){ vec2 w=u+.03*vec2(fbm(u,5.),fbm(u+.37,5.)); return smoothstep(.0,.035,wor(w,f).y); }
vec4 bricks(vec2 u,vec2 n,float g){ vec2 p=u*n; float row=floor(p.y); p.x+=mod(row,2.)*.5; vec2 id=vec2(mod(floor(p.x),n.x),mod(row,n.y)); vec2 f=fract(p);
  vec2 e=min(f,1.-f)*vec2(1.,n.x/n.y); float m=smoothstep(g*.5,g*1.4,min(e.x,e.y)); return vec4(m,h1(id+7.),f); }
// height
float H_(int L,vec2 u){
  if(L==0) return .5+.10*fbm(u,14.)+.10*fbm(u*vec2(1.,2.),22.)+.10*vn(u,150.);
  if(L==1) return .55+.16*fbm(u,16.)-.3*smoothstep(.62,.7,vn(u,64.))*smoothstep(.5,.6,vn(u,9.)) -.25*(1.-smoothstep(.0,.006,min(abs(u.y-.5),min(u.y,1.-u.y))));
  if(L==2){ vec4 b=bricks(u,vec2(8,24),.06); return b.x*(.7+.12*b.y)+.15*fbm(u,40.); }
  if(L==3){ vec2 p=u*vec2(10,8); float r=floor(p.y); vec2 f=fract(p); float hump=.5+.5*cos((f.x-.5)*6.2831); return hump*.55+(1.-f.y)*.45+.05*h1(vec2(floor(p.x),r)); }
  if(L==4) return .5+.5*sin(u.x*6.2831*24.);
  if(L==5) return .5+.35*fbm(u,70.)+.25*vn(u,220.);
  if(L==6){ vec2 p=u*12.; vec2 c=floor(p); float k=mod(c.x+c.y,2.); vec2 q=k<.5?vec2(p.x,p.y*2.):vec2(p.x*2.,p.y); vec2 f=fract(q); vec2 e=min(f,1.-f)*(k<.5?vec2(1.,.5):vec2(.5,1.)); return smoothstep(.0,.07,min(e.x,e.y))*(.8+.1*h1(floor(q)))+.1*fbm(u,60.); }
  if(L==7) return fbm(u,60.)*.6+.4*vn(u*vec2(1.,1.),200.);
  if(L==8) return fbm(u,12.)*.7+.3*wor(u,40.).x;
  if(L==9) return .5+.05*vn(u*vec2(1.,1.),64.);
  if(L==10){ float b=u.x*8.; float f=fract(b); float g=smoothstep(.0,.05,min(f,1.-f)); return g*(.75+.12*vn(vec2(u.x*8.,u.y),32.))+.1*vn(vec2(fract(u.x*4.),u.y*.25),128.); }
  if(L==11){ vec2 f=fract(u*6.); vec2 e=min(f,1.-f); return smoothstep(.0,.035,min(e.x,e.y)); }
  if(L==12){ vec2 f=fract(u*vec2(2.,2.)); vec2 e=min(f,1.-f); return smoothstep(.0,.014,min(e.x,e.y)); }
  if(L==13) return .5+.12*fbm(u,8.)-.3*(1.-smoothstep(.0,.01,abs(u.x-.5)));
  if(L==14){ vec2 f=fract(u*vec2(4.,8.)+vec2(.5*mod(floor(u.y*8.),2.),0.)); vec2 e=min(f,1.-f)*vec2(2.,1.); return smoothstep(.0,.02,min(e.x,e.y))+.06*fbm(u,30.); }
  if(L==15) return .5+.25*sin(u.x*6.2831*90.)*sin(u.y*6.2831*90.)+.3*vn(u,6.);
  if(L==16) return .5+.3*fbm(u,30.)+.15*sin((u.y+.04*vn(u,6.))*6.2831*20.);
  if(L==17) return .5+.06*fbm(u,20.);
  if(L==18){ vec2 w=u+.09*(vec2(fbm(u,8.),fbm(u+.37,8.))-.5); float k=.35+.65*fbm(u+.2,7.); return .42*smoothstep(.0,.42,plates(w,vec2(17.,4.)))*k+.26*smoothstep(.0,.4,plates(w+.31,vec2(34.,9.)))+.36*fbm(u*vec2(3.,1.),16.); }
  return .5+.03*vn(u,50.);
}
void main(){
  vec2 u=vUv; int L=uLayer; float h=H_(L,u);
  if(uPass==1){
    float s=1.; if(L==2||L==6) s=2.; if(L==3) s=5.; if(L==4) s=6.; if(L==11||L==12) s=.8; if(L==14) s=.8; if(L==17||L==9||L==19) s=.4; if(L==15) s=.8; if(L==0) s=2.; if(L==1) s=2.4; if(L==5) s=2.2; if(L==7||L==8) s=3.; if(L==18) s=1.5;
    vec2 e=1./uRes; float dx=H_(L,fract(u+vec2(e.x,0)))-H_(L,fract(u-vec2(e.x,0))), dy=H_(L,fract(u+vec2(0,e.y)))-H_(L,fract(u-vec2(0,e.y)));
    vec3 n=normalize(vec3(-dx*s,-dy*s,.35));
    float ao=1.; if(L==2||L==6||L==11||L==14) ao=mix(.55,1.,smoothstep(.1,.7,h)); if(L==3) ao=mix(.4,1.,smoothstep(.0,.7,h)); if(L==4) ao=mix(.7,1.,h); if(L==7) ao=mix(.5,1.,smoothstep(.2,.65,h)); if(L==10) ao=mix(.6,1.,smoothstep(.2,.7,h)); if(L==18) ao=mix(.35,1.,smoothstep(.12,.6,h));
    float m=0.; if(L==4) m=.35; if(L==9) m=.85; if(L==12) m=.35; if(L==17) m=1.;
    o=vec4(n.xy*.5+.5,ao,m); return;
  }
  vec3 c=vec3(.9); float r=.8; float big=fbm(u,4.), fine=fbm(u,48.);
  if(L==0){ c=vec3(.93)*(.9+.14*big)*(.97+.06*fine); r=.88; c*=.96+.05*vn(u,150.); }
  if(L==1){ c=vec3(.80,.79,.77)*(.75+.4*big)*(.94+.12*fine); r=.82; c*=mix(.8,1.,smoothstep(.0,.008,min(abs(u.y-.5),min(u.y,1.-u.y)))); }
  if(L==2){ vec4 b=bricks(u,vec2(8,24),.06); c=mix(vec3(.62,.58,.52),mix(vec3(.52,.24,.16),vec3(.70,.36,.24),b.y),b.x)*(.8+.35*fine); r=.9; }
  if(L==3){ vec2 id=floor(u*vec2(10,8)); float k=h1(id+2.); c=mix(vec3(.80,.72,.68),vec3(1.05,1.,.95),k)*(.62+.38*smoothstep(.1,.8,h))*(.8+.35*big); r=.78; c=mix(c,vec3(.38,.42,.34),smoothstep(.56,.72,fbm(u+.5,9.))*.45); }
  if(L==4){ c=vec3(.88)*(.86+.2*big); float ru=smoothstep(.52,.68,fbm(u+.13,6.)+.12*vn(u,60.)); c=mix(c,vec3(.52,.29,.16)*(.7+.5*fine),ru*.75); r=mix(.42,.9,ru); }
  if(L==5){ float ag=vn(u,256.); c=vec3(.155,.155,.16)*(.72+.5*fine)+.055*step(.8,ag)*vn(u,128.); r=.9; }
  if(L==6){ float k=h1(floor(u*12.)); c=mix(vec3(.50,.47,.44),vec3(.62,.59,.55),k)*(.55+.45*smoothstep(.1,.7,h))*(.8+.35*big); r=.86; }
  if(L==7){ float k=fbm(u,20.); c=mix(vec3(.13,.20,.055),vec3(.30,.36,.12),k)*(.55+.8*h); c=mix(c,vec3(.36,.31,.17),smoothstep(.62,.78,fbm(u+.3,7.))*.6); r=.95; }
  if(L==8){ c=mix(vec3(.34,.25,.17),vec3(.50,.40,.29),fbm(u,14.))*(.7+.5*h); r=.96; }
  if(L==9){ c=vec3(.9)*(.92+.1*vn(vec2(u.x,.5),256.)); r=.38+.12*big; }
  if(L==10){ float bd=floor(u.x*8.); float gr=vn(vec2(u.x*.9+bd*.1,u.y*.12),128.); c=vec3(.95,.9,.85)*(.62+.38*gr)*(.8+.3*h1(vec2(bd,3.))); r=.75; }
  if(L==11){ float k=h1(floor(u*6.)); c=vec3(.95)*(.93+.07*k); c=mix(vec3(.6,.58,.55),c,smoothstep(.2,.8,h)); r=mix(.8,.22,smoothstep(.2,.8,h)); }
  if(L==12){ float k=h1(floor(u*2.)); c=vec3(.94)*(.965+.04*k); c=mix(vec3(.25),c,smoothstep(.2,.9,h)); r=.36+.06*k; }
  if(L==13){ c=vec3(.72,.72,.70)*(.68+.55*big)*(.95+.1*fine); r=.88; c=mix(c,vec3(.32,.33,.30),smoothstep(.55,.75,fbm(u+.7,5.))*.5); }
  if(L==14){ float v=smoothstep(.0,.06,abs(fbm(u,6.)-.5)); c=mix(vec3(.78,.77,.74),vec3(.95,.94,.92),v)*(.94+.08*fine); c*=mix(.72,1.,smoothstep(.2,.8,h)); r=.42; }
  if(L==15){ c=vec3(.95)*(.86+.2*vn(u,6.)); r=.92; }
  if(L==16){ c=mix(vec3(.66,.56,.42),vec3(.80,.72,.57),fbm(u,18.)); r=.95; }
  if(L==17){ c=vec3(1.)*(.9+.12*big); r=.24+.1*big; }
  if(L==18){ float k=smoothstep(.10,.55,h); c=mix(vec3(.15,.115,.085),mix(vec3(.33,.27,.21),vec3(.47,.42,.35),fine),k)*(.8+.4*big); c=mix(c,vec3(.50,.52,.44),smoothstep(.60,.70,fbm(u+.6,9.))*.45*k); r=.95; }
  if(L==19){ c=vec3(.95); r=.5; }
  o=vec4(sqrt(clamp(c,0.,1.)),r);
}`

export interface TexSet { albedo: THREE.Texture; normal: THREE.Texture; noise: THREE.Texture }

/** Renders every PBR layer (albedo+roughness, normal+AO+metal) into texture arrays on the GPU. */
export function makeTextureArrays(renderer: THREE.WebGLRenderer, size: number): TexSet {
  const mat = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: 'in vec3 position; out vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: FRAG,
    uniforms: { uLayer: { value: 0 }, uPass: { value: 0 }, uRes: { value: new THREE.Vector2(size, size) } },
    depthTest: false, depthWrite: false,
  })
  const tri = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
  const scene = new THREE.Scene()
  const mesh = new THREE.Mesh(tri, mat)
  mesh.frustumCulled = false
  scene.add(mesh)
  const cam = new THREE.Camera()
  const out: THREE.Texture[] = []
  const prev = renderer.getRenderTarget()
  for (let pass = 0; pass < 2; pass++) {
    const rt = new THREE.WebGLArrayRenderTarget(size, size, M.LAYERS, { depthBuffer: false, generateMipmaps: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 8 })
    mat.uniforms.uPass.value = pass
    for (let l = 0; l < M.LAYERS; l++) {
      if (l === M.LAYERS - 1) rt.texture.generateMipmaps = true
      mat.uniforms.uLayer.value = l
      renderer.setRenderTarget(rt, l)
      renderer.render(scene, cam)
    }
    out.push(rt.texture)
  }
  renderer.setRenderTarget(prev)
  mat.dispose()
  tri.dispose()

  // Tiling low-frequency noise, four independent channels.
  const S = 256, data = new Uint8Array(S * S * 4)
  const lat = (f: number, s: number) => { const g = new Float32Array(f * f); for (let i = 0; i < g.length; i++) { const v = Math.sin((i + 1) * 127.1 + s * 311.7) * 43758.5453; g[i] = v - Math.floor(v) } return g }
  for (let c = 0; c < 4; c++) {
    const acc = new Float32Array(S * S); let amp = 0.5
    for (let o = 0, f = 8; o < 5; o++, f *= 2, amp *= 0.5) {
      const g = lat(f, c * 7 + o)
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const px = (x / S) * f, py = (y / S) * f, xi = Math.floor(px), yi = Math.floor(py)
        let u = px - xi, v = py - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v)
        const a = g[yi * f + xi], b = g[yi * f + ((xi + 1) % f)], cc = g[((yi + 1) % f) * f + xi], d = g[((yi + 1) % f) * f + ((xi + 1) % f)]
        acc[y * S + x] += amp * (a + (b - a) * u + (cc - a) * v + (a - b - cc + d) * u * v)
      }
    }
    for (let i = 0; i < S * S; i++) data[i * 4 + c] = Math.max(0, Math.min(255, acc[i] * 263))
  }
  const noise = new THREE.DataTexture(data, S, S)
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping
  noise.minFilter = THREE.LinearMipmapLinearFilter
  noise.magFilter = THREE.LinearFilter
  noise.generateMipmaps = true
  noise.needsUpdate = true
  return { albedo: out[0], normal: out[1], noise }
}

/* ------------------------------------------------------------------ signs */
type Sign = [string, string, string, string?]
const SHOPS: Sign[] = [
  ['WARTEG BAHARI', '#f4d13a', '#b3201b', 'Nasi · Lauk · Es Teh'], ['INDOJAYA', '#e8e9ec', '#1a4fa3', 'minimarket 24 jam'], ['APOTEK SEHAT', '#0f8a4b', '#ffffff', 'Resep Dokter'], ['FOTOCOPY', '#1c56a8', '#ffe04a', 'Print · Jilid · Laminating'],
  ['SOTO BETAWI', '#a31d17', '#ffe9a8', 'H. Mamat — sejak 1971'], ['BAKSO SOLO', '#f3efe2', '#b8251c', 'Mie Ayam · Pangsit'], ['PULSA & DATA', '#d9271e', '#ffffff', 'Token Listrik · Transfer'], ['BENGKEL MOTOR', '#ffcb1f', '#1b1b1b', 'Ganti Oli · Tambal Ban'],
  ['LAUNDRY KILAT', '#2a9fd6', '#ffffff', '3 Jam Selesai'], ['TOKO EMAS MAJU', '#8c1414', '#f6cf5a', 'Jual · Beli · Tukar'], ['BANK NUSA', '#0d2f63', '#ffffff', 'ATM 24 Jam'], ['OPTIK CAHAYA', '#ffffff', '#0c6a8a', 'Periksa Mata Gratis'],
  ['PADANG SEDERHANA', '#20683a', '#ffe36b', 'Rumah Makan'], ['TOKO BANGUNAN', '#ef7d1a', '#1a1a1a', 'Cat · Semen · Pipa'], ['SALON MELATI', '#d96a9a', '#ffffff', 'Potong · Creambath'], ['KOPI TUKU RASA', '#2a211b', '#e8d3ad', 'es kopi susu'],
  ['MARTABAK 88', '#ffd12b', '#9b1a12', 'Manis · Telur'], ['TOKO KELONTONG', '#7d2b1d', '#f6e6c8', 'Sembako Murah'], ['ELEKTRONIK JAYA', '#122d5e', '#5fe0ff', 'TV · AC · Kulkas'], ['WARUNG KOPI', '#4a2d1b', '#f1d8a8', 'Indomie · Roti Bakar'],
  ['NASI GORENG KEBON', '#c12a16', '#ffe28a', 'Kambing · Ayam'], ['KLINIK 24 JAM', '#ffffff', '#c8102e', 'dr. Umum · Gigi'], ['TOKO BATIK', '#5a2f16', '#f0c96a', 'Pekalongan · Solo'], ['SEAFOOD 99', '#0b5b83', '#ffffff', 'Ikan Bakar Muara'],
  ['PEGADAIAN', '#0f7a3a', '#ffffff', 'Solusi Cepat'], ['KANTOR POS', '#e0601a', '#ffffff', 'Kirim · Bayar'], ['SATE MADURA', '#b01a1a', '#ffffff', 'Cak Rudi'], ['AYAM GEPREK', '#ff8a1c', '#5a1006', 'Level 1 – 10'],
  ['WARNET GALAXY', '#231648', '#8dffcf', 'Game · Print'], ['DISTRO URBAN', '#111111', '#f4f4f4', 'kaos · jaket'], ['TOKO BUKU', '#f3f0e6', '#1c4d8c', 'Alat Tulis · Kitab'], ['GADO-GADO BU SRI', '#4c7a27', '#fff3c4', 'Ketoprak · Lontong'],
  ['MIE ACEH', '#7a1410', '#ffd66b', 'Kepiting · Daging'], ['PENJAHIT RAPI', '#36506b', '#ffffff', 'Jas · Kebaya'], ['ES TELER 27', '#d62d57', '#ffffff', 'Segar!'], ['HOTEL MELATI', '#0f3d3a', '#f4e4b8', 'AC · WiFi'],
  ['PASAR RAKYAT', '#0d6b57', '#ffffff', 'Pasar Jaya'], ['SDN 03 PAGI', '#c8191e', '#ffffff', 'Sekolah Dasar Negeri'], ['PUSKESMAS', '#ffffff', '#0a7b45', 'Kecamatan'], ['PEMADAM', '#b8120f', '#ffffff', 'Kebakaran & Penyelamatan'],
  ['POLSEK', '#3a2c1c', '#f4d35a', 'Melayani Masyarakat'], ['RSUD JAKARTA', '#ffffff', '#1a4b9c', 'Instalasi Gawat Darurat'], ['UNIVERSITAS', '#f5c518', '#1a1a1a', 'Kampus Nusantara'], ['STASIUN', '#12315f', '#ffffff', 'Pintu Masuk'],
  ['HALTE BUSWAY', '#143a7b', '#ffffff', 'TransJakarta'], ['IGD', '#d3151a', '#ffffff', 'Emergency 24h'], ['PARKIR', '#1b4aa0', '#ffffff', 'Motor · Mobil'], ['MUSHOLLA', '#0b5c3b', '#f8e9a8', 'Al-Ikhlas'],
]
const BOARDS: Sign[] = [
  ['kopi nusantara', '#1f1510', '#f2b45a', 'Rasa yang membangunkan Jakarta'], ['TELKO5G', '#c4121f', '#ffffff', 'Sinyal kuat sampai gang sempit'], ['GARUDA LINES', '#0d3c55', '#8fe3dd', 'Terbang ke 80 kota'], ['MIE GORENG MANTAP', '#f7b500', '#a5120c', 'Seleraku, seleramu'],
  ['METROPOLIS LIVING', '#10231e', '#e4d3a0', 'Apartemen mulai Rp 480 juta'], ['SABUN SEGAR', '#1b8ed1', '#ffffff', 'Bersih maksimal'], ['OJOLku', '#07933f', '#ffffff', 'Pesan. Jemput. Sampai.'], ['TEH PUCUK HIJAU', '#0e5f2a', '#f7f3b0', 'Dinginnya pas'],
  ['JAKARTA FAIR', '#3b0f5c', '#ffcf4a', 'Kemayoran · Juni – Juli'], ['BANK NUSA', '#0a2a5e', '#ffffff', 'Nabung mulai seribu'], ['MOTOR RAYA', '#141414', '#ff4a2a', 'DP ringan, langsung jalan'], ['LIGA NUSANTARA', '#7a0c12', '#ffffff', 'Final di GBK'],
  ['SKINCARE AYU', '#f0c9c4', '#7a2440', 'Glowing tropis'], ['STREAMFLIX ID', '#0a0a0c', '#e31b23', 'Film lokal terbaik'], ['BELANJA.ID', '#ef5b1c', '#ffffff', '12.12 gratis ongkir'], ['DILARANG BUANG SAMPAH', '#0b6b4a', '#ffffff', 'Pemprov DKI Jakarta'],
]
export const N_SHOPS = SHOPS.length
export const SIGN = { sd: 37, puskesmas: 38, damkar: 39, polsek: 40, rs: 41, kampus: 42, stasiun: 43, halte: 44, igd: 45, parkir: 46, mushola: 47, pasar: 36, minimart: 1, hotel: 35, bank: 10 }
/** uv rect [u0,v0,u1,v1] of a shop sign (64 slots, 8×8 in the top half). */
export const shopUV = (i: number): [number, number, number, number] => { const k = i % SHOPS.length, x = k % 8, y = Math.floor(k / 8); return [x / 8, 1 - (y + 1) / 16, (x + 1) / 8, 1 - y / 16] }
export const boardUV = (i: number): [number, number, number, number] => { const k = i % 16, x = k % 4, y = Math.floor(k / 4); return [x / 4, 0.5 - (y + 1) / 8, (x + 1) / 4, 0.5 - y / 8] }

export function makeSignAtlas(): THREE.CanvasTexture {
  const S = 2048, c = document.createElement('canvas')
  c.width = c.height = S
  const g = c.getContext('2d')!
  g.fillStyle = '#222'; g.fillRect(0, 0, S, S)
  g.textAlign = 'center'; g.textBaseline = 'middle'
  const fonts = ['900 {}px Archivo, Arial', '800 {}px Georgia, serif', '900 {}px "Arial Black", Arial', '800 {}px "Trebuchet MS", Arial']
  const fit = (t: string, f: string, max: number, px: number) => { let s = px; do { g.font = f.replace('{}', String(s)); s -= 2 } while (g.measureText(t).width > max && s > 8) }
  SHOPS.forEach((s, i) => {
    const x = (i % 8) * 256, y = Math.floor(i / 8) * 128
    g.fillStyle = s[1]; g.fillRect(x, y, 256, 128)
    g.fillStyle = s[2]; g.globalAlpha = 0.9
    if (i % 3 === 0) g.fillRect(x, y + 96, 256, 32); else if (i % 3 === 1) { g.lineWidth = 6; g.strokeStyle = s[2]; g.strokeRect(x + 7, y + 7, 242, 114) } else g.fillRect(x, y, 256, 10)
    g.globalAlpha = 1
    fit(s[0], fonts[i % 4], 222, 46); g.fillText(s[0], x + 128, y + 50)
    g.fillStyle = i % 3 === 0 ? s[1] : s[2]; fit(s[3]!, '600 {}px Archivo, Arial', 220, 20); g.fillText(s[3]!, x + 128, y + (i % 3 === 0 ? 113 : 94))
  })
  BOARDS.forEach((s, i) => {
    const x = (i % 4) * 512, y = 1024 + Math.floor(i / 4) * 256
    const gr = g.createLinearGradient(x, y, x + 512, y + 256); gr.addColorStop(0, s[1]); gr.addColorStop(1, '#0c0c10')
    g.save(); g.beginPath(); g.rect(x, y, 512, 256); g.clip()
    g.fillStyle = s[1]; g.fillRect(x, y, 512, 256); g.globalAlpha = 0.45; g.fillStyle = gr; g.fillRect(x, y, 512, 256)
    g.globalAlpha = 0.28; g.fillStyle = s[2]
    if (i % 4 === 0) for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(x + 430, y + 128, 30 + k * 34, 0, 7); g.lineWidth = 9; g.strokeStyle = s[2]; g.stroke() }
    else if (i % 4 === 1) { g.beginPath(); g.moveTo(x + 300, y + 256); g.lineTo(x + 440, y); g.lineTo(x + 512, y); g.lineTo(x + 512, y + 256); g.fill() }
    else if (i % 4 === 2) { for (let k = 0; k < 12; k++) g.fillRect(x + 350 + (k % 4) * 42, y + 60 + Math.floor(k / 4) * 46, 30, 34) }
    else { g.beginPath(); g.ellipse(x + 440, y + 210, 150, 110, 0.4, 0, 7); g.fill() }
    g.globalAlpha = 1; g.fillStyle = s[2]; g.textAlign = 'left'
    fit(s[0], fonts[i % 4], 430, 64); g.fillText(s[0], x + 34, y + 104)
    fit(s[3]!, '500 {}px Archivo, Arial', 400, 28); g.fillText(s[3]!, x + 36, y + 172)
    g.restore()
  })
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter
  return t
}

/** Alpha leaf atlas: 0 broadleaf cluster, 1 palm frond, 2 fine leaves, 3 flowers/banana. */
export function makeLeafAtlas(): THREE.CanvasTexture {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S
  const g = c.getContext('2d')!
  let sd = 5; const r = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647 }
  const leaf = (x: number, y: number, a: number, l: number, w: number, col: string) => {
    g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = col
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(l * 0.4, -w, l, 0); g.quadraticCurveTo(l * 0.4, w, 0, 0); g.fill()
    g.strokeStyle = 'rgba(210,230,150,.28)'; g.lineWidth = Math.max(1, w * 0.12); g.beginPath(); g.moveTo(0, 0); g.lineTo(l * 0.92, 0); g.stroke(); g.restore()
  }
  const green = (l: number, h = 88) => `hsl(${h + r() * 22 - 8},${38 + r() * 18}%,${l + r() * 13}%)`
  // broadleaf cluster
  for (let i = 0; i < 260; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 200; const k = i / 260; leaf(256 + Math.cos(a) * d, 256 + Math.sin(a) * d, a + (r() - 0.5) * 1.6, 44 + r() * 26, 10 + r() * 7, green(19 + k * 20)) }
  // palm frond: stem runs left→right along the middle of the tile
  g.strokeStyle = '#7c8a4a'; g.lineWidth = 7; g.beginPath(); g.moveTo(516, 256); g.lineTo(1016, 256); g.stroke()
  for (let i = 0; i < 92; i++) { const t = i / 92, x = 530 + t * 478, l = 190 * Math.pow(Math.sin(Math.PI * (0.12 + t * 0.83)), 0.7); for (const s of [-1, 1]) leaf(x, 256, s * (1.0 - t * 0.55 + r() * 0.12), l * (0.9 + r() * 0.2), 5.5, green(23 + r() * 12, 82)) }
  // fine leaves (trembesi)
  for (let i = 0; i < 900; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 222; leaf(256 + Math.cos(a) * d, 768 + Math.sin(a) * d, r() * 6.283, 18 + r() * 12, 5 + r() * 3, green(17 + (i / 900) * 22, 80)) }
  // flowers: flamboyant / bougainvillea
  for (let i = 0; i < 700; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 222; const f = i > 330 && r() > 0.25; leaf(768 + Math.cos(a) * d, 768 + Math.sin(a) * d, r() * 6.283, 18 + r() * 14, 7 + r() * 4, f ? `hsl(${350 + r() * 26},${72 + r() * 18}%,${40 + r() * 18}%)` : green(20)) }
  // Bleed colour into transparent texels so mip-maps do not pick up black fringes.
  const im = g.getImageData(0, 0, S, S), d = im.data
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 8) { d[i] = 58; d[i + 1] = 84; d[i + 2] = 36; d[i + 3] = 1 }
  const t = new THREE.DataTexture(d, S, S); t.colorSpace = THREE.SRGBColorSpace
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true
  return t as unknown as THREE.CanvasTexture
}
