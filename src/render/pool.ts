import * as THREE from 'three'

/** One dynamic instanced mesh per model and LOD; matrices are rewritten each frame. */
export class Pool {
  mesh: THREE.InstancedMesh; n = 0; private data: THREE.InstancedBufferAttribute; private tint: THREE.InstancedBufferAttribute
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, depth: THREE.Material, cap: number) {
    this.mesh = new THREE.InstancedMesh(geo, mat, cap); this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.customDepthMaterial = depth
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.data = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage); this.tint = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('iData', this.data); geo.setAttribute('iTint', this.tint)
  }
  push(x: number, y: number, z: number, h: number, seed: number, b: number, tint: number, s = 1, c2 = 0) {
    if (this.n >= this.mesh.instanceMatrix.count) return
    const o = this.n * 16, m = this.mesh.instanceMatrix.array as Float32Array, c = Math.cos(h) * s, q = Math.sin(h) * s
    m[o] = c; m[o + 1] = 0; m[o + 2] = -q; m[o + 3] = 0; m[o + 4] = 0; m[o + 5] = s; m[o + 6] = 0; m[o + 7] = 0; m[o + 8] = q; m[o + 9] = 0; m[o + 10] = c; m[o + 11] = 0; m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1
    const d = this.data.array as Float32Array, t = this.tint.array as Float32Array, k = this.n
    d[k * 4] = seed; d[k * 4 + 1] = b; d[k * 4 + 2] = c2; d[k * 4 + 3] = 0; t[k * 3] = ((tint >> 16) & 255) / 255; t[k * 3 + 1] = ((tint >> 8) & 255) / 255; t[k * 3 + 2] = (tint & 255) / 255
    this.n++
  }
  flush() {
    const n = this.n; this.mesh.count = n; this.mesh.visible = n > 0; this.n = 0; if (!n) return
    for (const [a, k] of [[this.mesh.instanceMatrix, 16], [this.data, 4], [this.tint, 3]] as [THREE.InstancedBufferAttribute, number][]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * k); a.needsUpdate = true }
  }
}
