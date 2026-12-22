import * as THREE from 'three'

export class Random {
  constructor(private seed: number) {}
  next() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0
    return this.seed / 4294967296
  }
  between(min: number, max: number) {
    return min + this.next() * (max - min)
  }
  pick<T>(list: readonly T[]) {
    return list[Math.floor(this.next() * list.length)]
  }
}

export type Point = { x: number; y: number; z: number }
type Profile = [offset: number, height: number, u: number][]

// Sweep a cross section along the physics spline, using distance for the texture coordinate.
export function ribbon(
  start: number,
  end: number,
  spacing: number,
  path: (s: number, offset: number) => Point,
  profile: Profile,
  tileLength: number
) {
  const rows = Math.ceil((end - start) / spacing)
  const cols = profile.length
  const positions = [],
    uvs = [],
    indices = []
  for (let i = 0; i <= rows; i++) {
    const distance = ((end - start) * i) / rows
    for (let j = 0; j < cols; j++) {
      const [x, y, u] = profile[j]
      const p = path(start + distance, x)
      positions.push(p.x, p.y + y, p.z)
      uvs.push(u, distance / tileLength)
      if (i < rows && j < cols - 1) {
        const v = i * cols + j
        indices.push(v, v + 1, v + cols, v + 1, v + 1 + cols, v + cols)
      }
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

export function paint(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d')!)
  const map = new THREE.CanvasTexture(canvas)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return map
}

type Batch = {
  geometry: THREE.BufferGeometry
  material: THREE.Material
  matrices: THREE.Matrix4[]
  colors: THREE.Color[]
  shadow: boolean
}

export const cube = new THREE.BoxGeometry()
export const quad = new THREE.PlaneGeometry()
export const concrete = new THREE.MeshLambertMaterial()
const up = new THREE.Vector3(0, 1, 0)

// Batch by material and district so off-camera scenery and shadow casters are culled together.
export class Props {
  private batches = new Map<string, Batch>()
  private temp = new THREE.Object3D()
  constructor(private scene: THREE.Scene) {}
  add(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    yaw = 0,
    pitch = 0,
    roll = 0,
    shadow = true
  ) {
    this.temp.position.set(x, y, z)
    this.temp.rotation.set(pitch, yaw, roll, 'YXZ')
    this.temp.scale.set(w, h, d)
    this.append(geometry, material, color, shadow)
  }
  private append(geometry: THREE.BufferGeometry, material: THREE.Material, color: number, shadow: boolean) {
    const { x, z } = this.temp.position
    const id = [Math.round(x / 320), Math.round(z / 320), geometry.id, material.uuid, +shadow].join('/')
    if (!this.batches.has(id)) this.batches.set(id, { geometry, material, matrices: [], colors: [], shadow })
    const b = this.batches.get(id)!
    this.temp.updateMatrix()
    b.matrices.push(this.temp.matrix.clone())
    b.colors.push(new THREE.Color(color))
  }
  box(
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    yaw = 0,
    pitch = 0,
    roll = 0
  ) {
    this.add(cube, concrete, color, x, y, z, w, h, d, yaw, pitch, roll)
  }
  beam(color: number, a: Point, b: Point, size: number) {
    const v = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z)
    this.temp.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
    this.temp.scale.set(size, v.length(), size)
    this.temp.quaternion.setFromUnitVectors(up, v.normalize())
    this.append(cube, concrete, color, true)
  }
  finish() {
    for (const { geometry, material, matrices, colors, shadow } of this.batches.values()) {
      const mesh = new THREE.InstancedMesh(geometry, material, matrices.length)
      for (let i = 0; i < matrices.length; i++) {
        mesh.setMatrixAt(i, matrices[i])
        mesh.setColorAt(i, colors[i])
      }
      mesh.castShadow = shadow
      mesh.receiveShadow = true
      this.scene.add(mesh)
    }
    this.batches.clear()
  }
}
