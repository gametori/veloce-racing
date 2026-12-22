import * as T from 'three'
import { type Finish, Parts, tau } from './geometry'
import type { Finishes } from './livery'

const radius = 0.365

function slickRubber() {
  const w = 512
  const h = 256
  const data = new Uint8Array(w * h * 4)
  let seed = 7
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let y = 0; y < h; y++) {
    // Rubber build-up at the shoulders, with a rubbed-out middle band.
    const shoulder = Math.min(1, Math.abs(y / h - 0.5) * 3)
    const wear = 94 + rand() * 42 + Math.sin(y * 0.22) * 11 + 18 * shoulder
    for (let x = 0; x < w; x++) {
      const grain = rand()
      const pickup = Math.sin(x * 0.053 + y * 0.19) * Math.cos(y * 0.92 + x * 0.11)
      const value = wear + grain * 73 + pickup * 21
      data.set([value, value, value, 255], 4 * (w * y + x))
    }
  }
  const map = new T.DataTexture(data, w, h)
  map.wrapS = T.RepeatWrapping
  map.anisotropy = 4
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return new T.MeshStandardMaterial({
    roughness: 0.95,
    roughnessMap: map,
    map,
    side: T.DoubleSide,
    vertexColors: true,
  })
}

function wheel(f: Finishes, tire: T.Material, detailed: boolean, front: boolean) {
  const rim = new T.Group()
  const b = new Parts(detailed)
  const w = front ? 0.154 : 0.197
  const n = detailed ? 72 : 28
  function lathe(finish: Finish, ...profile: [x: number, r: number][]) {
    b.patch(finish, n, profile.length - 1, (u, v) => {
      const [x, r] = profile[Math.round(v * (profile.length - 1))]
      return [x, Math.sin(u * tau) * r, Math.cos(u * tau) * r]
    })
  }
  lathe(
    [tire, detailed ? 0x38373a : 0x221f23],
    [-w, 0.22],
    [-w, 0.296],
    [0.014 - w, 0.339],
    [0.031 - w, 0.36],
    [0.054 - w, radius - 0.0015],
    [-(w - 0.056) * 0.75, radius - 0.0004],
    [-(w - 0.056) * 0.42, radius],
    [(w - 0.056) * 0.42, radius],
    [(w - 0.056) * 0.75, radius - 0.0004],
    [w - 0.054, radius - 0.0015],
    [w - 0.032, 0.36],
    [w - 0.014, 0.344],
    [w, 0.31],
    [w, 0.262],
    [w - 0.006, 0.244],
    [w - 0.015, 0.232]
  )
  f.stamp(b, 'tire', (u, v) => [w + 0.001, (v - 0.5) * 0.692, (0.5 - u) * 0.692])
  lathe(f.black, [-w, 0], [-w, 0.235], [w - 0.002, 0.245], [w - 0.006, 0.232], [w - 0.014, 0.083], [w - 0.031, 0])
  lathe(f.alloy, [w - 0.025, 0.037], [w + 0.002, 0.036], [w + 0.005, 0.027], [w, 0.02])
  lathe([f.chrome, f.lacquer[1]], [w - 0.008, 0.225], [w - 0.007, 0.219])
  lathe([f.chrome, f.gold[1]], [w + 0.004, 0.03], [w + 0.006, 0.022], [w + 0.004, 0.015])
  if (detailed) {
    lathe([tire, 0x29292e], [w, 0.263], [w + 0.001, 0.261], [w, 0.258])
    lathe([tire, 0x29292e], [w - 0.005, 0.321], [w - 0.003, 0.319], [w - 0.002, 0.317])
    lathe(f.alloy, [w - 0.002, 0.242], [w + 0.001, 0.24], [w + 0.001, 0.237])
    lathe(f.dark, [w - 0.01, 0.214], [w - 0.001, 0.2], [w - 0.008, 0.191])
    lathe(f.black, [w - 0.011, 0.18], [w - 0.007, 0.096], [w - 0.008, 0.084])
    lathe(f.dark, [w - 0.008, 0.086], [w - 0.019, 0.079], [w - 0.02, 0.041])
    lathe(f.alloy, [w - 0.019, 0.067], [w - 0.017, 0.061])
  }
  for (let i = 0; i < 16; i++) {
    b.patch(f.dark, 1, 1, (u, v) => {
      const a = ((i + u * 0.38 + v * 0.64) * tau) / 16
      const r = 0.093 + v * 0.088
      return [w - 0.0065, Math.sin(a) * r, Math.cos(a) * r]
    })
  }
  b.build(rim)
  return rim
}

export function runningGear(root: T.Group, body: Parts, f: Finishes) {
  const tire = body.detailed ? slickRubber() : f.carbon
  const pivots: T.Group[] = []
  for (const front of [true, false]) {
    const assembly = wheel(f, tire, body.detailed, front)
    const z = front ? -1.73 : 1.84
    for (const side of [-1, 1]) {
      const pivot = new T.Group()
      pivot.name = (front ? 'front-' : 'rear-') + (side > 0 ? 'right' : 'left')
      pivot.position.set((front ? 0.844 : 0.802) * side, radius, z)
      const spin = new T.Group()
      const rim = assembly.clone()
      if (side < 0) rim.rotation.y = Math.PI
      spin.add(rim)
      pivot.add(spin)
      root.add(pivot)
      pivots.push(pivot)
      const inner = (front ? 0.68 : 0.61) * side
      body.ellipsoid(f.black, [inner, 0.367, z], [0.062, 0.185, 0.182])
      // Wishbones and pushrod end on the upright, inside the wheel.
      for (const sign of [-1, 1]) {
        body.tube(f.black, 0.02, [0, 0.36, z + 0.39 * sign], [inner, 0.475, z])
        body.tube(f.black, 0.024, [0, 0.2, z + 0.52 * sign], [inner, 0.24, z])
      }
      body.tube(f.black, 0.017, [inner, 0.243, z], [0.162 * side, 0.496, z + 0.184])
      body.tube(f.dark, 0.016, [inner, 0.38, z - 0.125], [0, 0.397, z - 0.136])
      if (!front) body.tube(f.black, 0.034, [0, radius, z], [inner, radius, z])
      if (body.detailed) {
        body.tube(f.alloy, 0.019, [inner, 0.475, z], [inner * 0.8, 0.452, z + 0.078])
        body.tube(
          f.black,
          0.013,
          [inner, 0.41, z],
          [inner * 0.8, 0.326, z + 0.138],
          [inner * 0.72, 0.324, z + 0.178]
        )
        body.tube(f.alloy, 0.019, [0.52 * side, 0.32, z + 0.055], [inner, 0.243, z])
        body.box(f.dark, [inner, 0.319, z - 0.14], [0.09, 0.165, 0.089])
      }
    }
  }
  return (speed: number, steer: number, dt: number) => {
    const spin = (pivots[0].children[0].rotation.x - (speed * dt) / radius) % tau
    for (const pivot of pivots) {
      if (pivot.position.z < 0) pivot.rotation.y = -0.3 * steer
      pivot.children[0].rotation.x = spin
    }
  }
}
