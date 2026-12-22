import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export type Point = [x: number, y: number, z: number]
export type Surface = (u: number, v: number) => Point
export type Finish = [material: T.Material, color: number]
type Section = [z: number, width: number, bottom: number, top: number, centerX?: number]
export const tau = Math.PI * 2

/** Swept superellipse. The axial parameter advances one station at a time. */
function loft(stations: Section[], power: number, side: number): Surface {
  const last = stations.length - 1
  const section = (t: number, axis: number) => {
    const i = Math.min(Math.floor(t), last - 1)
    const p = t - i
    const a = stations[Math.max(0, i - 1)][axis] ?? 0
    const b = stations[i][axis] ?? 0
    const c = stations[i + 1][axis] ?? 0
    const d = stations[Math.min(i + 2, last)][axis] ?? 0
    const m0 = (c - a) * 0.5
    const m1 = (d - b) * 0.5
    return b + p * (m0 + p * (3 * (c - b) - 2 * m0 - m1 + p * (2 * (b - c) + m0 + m1)))
  }
  const round = (n: number) => Math.sign(n) * Math.abs(n) ** power
  return (angle, t) => {
    const low = section(t, 2)
    const high = section(t, 3)
    return [
      side * (section(t, 4) + section(t, 1) * round(Math.cos(angle))),
      (low + high + (high - low) * round(Math.sin(angle))) * 0.5,
      section(t, 0),
    ]
  }
}

/** Batch rigid pieces by material; per-vertex colors let a paint finish be shared. */
export class Parts {
  private buckets = new Map<T.Material, T.BufferGeometry[]>()
  constructor(readonly detailed: boolean) {}

  private add(g: T.BufferGeometry, [material, color]: Finish) {
    const rgb = new T.Color(color)
    const colors = new Float32Array(g.getAttribute('position').count * 3)
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i)
    g.setAttribute('color', new T.BufferAttribute(colors, 3))
    if (!this.buckets.has(material)) this.buckets.set(material, [])
    this.buckets.get(material)!.push(g)
  }

  patch(finish: Finish, columns: number, rows: number, point: Surface, uvRect = [0, 0, 1, 1]) {
    const pos: number[] = []
    const uv: number[] = []
    const indices: number[] = []
    for (let i = 0; i <= rows; i++) {
      const v = i / rows
      for (let j = 0; j <= columns; j++) {
        const u = j / columns
        pos.push(...point(u, v))
        uv.push(uvRect[0] + u * uvRect[2], uvRect[1] + v * uvRect[3])
        if (i < rows && j < columns) {
          const a = i * (columns + 1) + j
          const b = a + columns + 1
          indices.push(a, a + 1, b, b, a + 1, b + 1)
        }
      }
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    g.setIndex(indices)
    g.computeVertexNormals()
    this.add(g, finish)
  }

  body(finish: Finish, stations: Section[], power = 0.65, side = 1): Surface {
    const surface = loft(stations, power, side)
    const end = stations.length - 1
    const n = this.detailed ? 40 : 16
    this.patch(finish, n, end * (this.detailed ? 6 : 2), (u, v) => surface(u * tau, v * end))
    for (const t of [0, end]) {
      const [z, , low, high, x = 0] = stations[t]
      this.patch(finish, n, 1, (u, v) => (v ? surface(u * tau, t) : [side * x, (low + high) / 2, z]))
    }
    // Decals follow the shell at a different tessellation density. Keep them
    // clear of the intersections between the two triangulations.
    const lift = this.detailed ? 0.003 : 0.006
    return (a, t) => {
      const [x, y, z] = surface(a, t)
      return [x + side * lift * Math.cos(a), y + lift * Math.sin(a), z]
    }
  }

  ellipsoid(finish: Finish, center: Point, radii: Point) {
    const n = this.detailed ? 24 : 12
    this.add(new T.SphereGeometry(1, n, n / 2).scale(...radii).translate(...center), finish)
  }

  box(finish: Finish, center: Point, size: Point, slope = 0) {
    this.add(new T.BoxGeometry(...size).rotateX(slope).translate(...center), finish)
  }

  tube(finish: Finish, radius: number, ...points: Point[]) {
    const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)))
    const n = points.length === 2 ? 1 : points.length * (this.detailed ? 4 : 2)
    this.add(new T.TubeGeometry(curve, n, radius, this.detailed ? 10 : 5), finish)
  }

  build(target: T.Group, shadows = this.detailed) {
    for (const [material, geometries] of this.buckets) {
      const mesh = new T.Mesh(mergeGeometries(geometries), material)
      mesh.name = material.name
      mesh.castShadow = shadows && !material.transparent
      mesh.receiveShadow = !material.transparent
      target.add(mesh)
    }
    this.buckets.clear()
  }
}
