import * as T from 'three'
import { floor, frontWing, rearWing } from './car/aero'
import { chassis } from './car/chassis'
import { cockpitView } from './car/cockpit'
import { Parts } from './car/geometry'
import { createFinishes } from './car/livery'
import { runningGear } from './car/wheels'

function contactShadows(root: T.Group) {
  const size = 64
  const data = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i++) {
    const x = (((i % size) + 0.5) / size) * 2 - 1
    const y = ((Math.floor(i / size) + 0.5) / size) * 2 - 1
    data[4 * i + 3] = Math.max(0, 1 - x ** 4 - y ** 4) ** 2 * 207
  }
  const map = new T.DataTexture(data, size, size)
  map.magFilter = map.minFilter = T.LinearFilter
  map.needsUpdate = true
  const material = new T.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  })
  const b = new Parts(false)
  function add(x: number, z: number, w: number, d: number) {
    b.patch([material, 0x000000], 1, 1, (u, v) => [x + w * (u - 0.5), 0.015, z - d * (v - 0.5)])
  }
  add(0, 0.35, 2.044, 4.24)
  add(0, -1.375, 0.841, 2.76)
  add(0, -2.542, 2.039, 0.74)
  for (const s of [-1, 1]) {
    add(0.844 * s, -1.73, 0.391, 0.58)
    add(0.802 * s, 1.84, 0.476, 0.6)
  }
  b.build(root)
}

export function createCar(color: number, number: number, detailed: boolean) {
  const root = new T.Group()
  const paint = createFinishes(color, number, detailed)
  const body = new Parts(detailed)
  const roll = runningGear(root, body, paint)
  floor(body, paint)
  chassis(body, paint)
  frontWing(body, paint)
  rearWing(body, paint)
  const sprung = new T.Group()
  sprung.name = 'chassis'
  body.build(sprung)
  const cockpit = detailed ? cockpitView(sprung, paint) : undefined
  root.add(sprung)
  contactShadows(root)
  return {
    root,
    setLivery(next: number, number: number) {
      if (next === color) return
      // Colours are baked into merged geometry. Update just the team paint
      // when a seat is assigned, keeping the cockpit and wheel meshes alive.
      const old = new T.Color(color).toArray().map(Math.fround)
      const rgb = new T.Color(next)
      root.traverse(part => {
        if (!(part instanceof T.Mesh)) return
        const attr = part.geometry.getAttribute('color')
        if (!attr) return
        for (let i = 0; i < attr.count; i++) {
          if (attr.getX(i) === old[0] && attr.getY(i) === old[1] && attr.getZ(i) === old[2])
            attr.setXYZ(i, rgb.r, rgb.g, rgb.b)
        }
        attr.needsUpdate = true
      })
      color = next
      paint.setNumber(number)
    },
    setOnboard(active: boolean) {
      cockpit?.setOnboard(active)
    },
    update(speed: number, steer: number, braking: boolean, dt: number) {
      roll(speed, steer, dt)
      cockpit?.update(speed, steer, braking)
      paint.lamp.color.setHex(braking ? 0xff3713 : 0x980c02)
      if (speed === 0) {
        sprung.position.y = 0
        sprung.rotation.set(0, 0, 0)
        return
      }
      // Aerodynamic compression grows with velocity squared. Damping keeps
      // the sprung body stable when the brake assist switches on and off.
      const load = Math.min(1, (speed / 88) ** 2)
      const cornering = Math.min(1, speed / 30) * steer
      sprung.position.y = -0.011 * load
      sprung.rotation.x = T.MathUtils.damp(sprung.rotation.x, braking ? -0.007 : 0, 12, dt)
      sprung.rotation.z = T.MathUtils.damp(sprung.rotation.z, 0.012 * cornering, 14, dt)
    },
  }
}
