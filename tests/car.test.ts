import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Raycaster, Vector3 } from 'three'
import { createCar } from '../src/rendering/car'
import { createFinishes } from '../src/rendering/car/livery'

for (const detailed of [true, false]) {
  const label = detailed ? 'player' : 'rival'
  test(`${label} has a full-scale open-wheel chassis on the road`, () => {
    const { root } = createCar(0xef2016, 7, detailed)
    const body = new Box3().setFromObject(root)
    assert.ok(Math.abs(body.min.y) < 0.002)
    assert.ok(body.max.y > 1.05 && body.max.y < 1.3)
    assert.ok(body.max.z > 2.45 && body.max.z < 2.65)
    assert.ok(body.min.z < -2.8 && body.min.z > -3.1)
    assert.ok(body.max.x < 1.04 && body.min.x > -1.04 && body.max.x > 0.99)
    let batches = 0
    root.traverse((child) => {
      if (child instanceof Mesh) {
        batches++
        for (const key of ['normal', 'position', 'uv']) {
          assert.ok(child.geometry.getAttribute(key).array.every(Number.isFinite))
        }
      }
    })
    assert.ok(batches <= (detailed ? 32 : 14), `${batches} draw calls`)
  })

  test(`${label} rolls, steers only the front wheels and lights up braking`, () => {
    const { root, update } = createCar(0xef2016, 7, detailed)
    const front = root.getObjectByName('front-left')!
    const rear = root.getObjectByName('rear-left')!
    const lamp = root.getObjectByName('tail-light') as Mesh
    const color = (lamp.material as MeshBasicMaterial).color
    const dim = color.r
    update(15, 0.75, true, 1 / 60)
    assert.ok(front.rotation.y < 0)
    assert.equal(rear.rotation.y, 0)
    assert.ok(front.children[0].rotation.x < 0)
    assert.equal(front.children[0].rotation.x, rear.children[0].rotation.x)
    assert.ok(color.r > dim)
    update(0, -1, false, 1 / 60)
    assert.ok(front.rotation.y > 0)
    assert.equal(color.r, dim)
  })
}

test('load transfer moves the sprung body without lifting the wheels', () => {
  const { root, update } = createCar(0xef2016, 7, true)
  const body = root.getObjectByName('chassis')!
  const tire = root.getObjectByName('front-left')!
  const height = tire.position.y
  update(54, 0.6, true, 0.05)
  assert.ok(body.rotation.z > 0 && body.rotation.x < 0)
  assert.ok(body.position.y < 0)
  assert.equal(tire.position.y, height)
  update(0, 0, false, 0)
  assert.equal(body.position.y, 0)
  assert.equal(body.rotation.z, 0)
  assert.equal(body.rotation.x, 0)
})

test('driver sees a clear horizon and a readable, turning steering wheel at eye height', () => {
  const car = createCar(0xef2016, 7, true)
  const camera = new PerspectiveCamera(67, 1.6, 0.065, 2000)
  camera.position.set(0, 0.914, -0.068)
  camera.rotation.x = -0.135
  camera.updateMatrixWorld()
  car.setOnboard(true)
  car.root.updateMatrixWorld()
  const meshes: Mesh[] = []
  car.root.traverseVisible((o) => {
    if (o instanceof Mesh) meshes.push(o)
  })
  const screen = car.root.getObjectByName('instruments')!
  const wheel = car.root.getObjectByName('steering-wheel')!
  for (const steer of [0, -1, 1]) {
    car.update(85, steer, true, 0.1)
    car.root.updateMatrixWorld()
    if (steer) assert.ok(steer * wheel.rotation.z < -0.6)
    const ray = new Raycaster(camera.position, new Vector3(0, 0, -1), camera.near)
    assert.equal(ray.intersectObjects(meshes, false).length, 0)
    const center = new Box3().setFromObject(screen).getCenter(new Vector3())
    ray.ray.direction.subVectors(center, camera.position).normalize()
    assert.equal(ray.intersectObjects(meshes, false)[0]?.object.name, 'instruments')
    const projected = center.project(camera)
    assert.ok(projected.y < -0.4 && projected.y > -0.85)
  }
  car.setOnboard(false)
  assert.ok(car.root.getObjectByName('helmet-and-halo')!.visible)
  assert.equal(createCar(0xef2016, 7, false).root.getObjectByName('instruments'), undefined)
})

test('paint, tyre and carbon finishes retain material detail at close range', () => {
  const player = createFinishes(0xef2016, 7, true)
  assert.ok(player.carbon.map?.generateMipmaps)
  assert.ok(player.carbon.roughnessMap)
  assert.ok(player.paint.roughness < player.carbon.roughness)
  assert.ok(player.paint.metalness > 0.3)
  const front = createCar(0xef2016, 7, true).root.getObjectByName('front-left')!
  assert.ok(
    front
      .getObjectsByProperty('isMesh', true)
      .some(
        (o) =>
          o instanceof Mesh &&
          o.material instanceof MeshStandardMaterial &&
          o.material.roughness > 0.9 &&
          o.material.roughnessMap?.generateMipmaps
      )
  )
  const rival = createFinishes(0x1688fe, 22, false)
  assert.equal(rival.carbon.map, null)
  assert.ok(rival.paint.metalness > 0.3)
})
