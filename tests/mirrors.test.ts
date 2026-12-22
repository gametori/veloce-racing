import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { createMirrors } from '../src/rendering/mirrors'
import { createCar } from '../src/rendering/car'

function rig() {
  const scene = new T.Scene()
  const { root } = createCar(0xef2016, 7, true)
  scene.add(root)
  const draw = createMirrors(scene, root)
  const original = new T.WebGLRenderTarget(4, 4)
  let current = original
  const passes: T.Camera[] = []
  const renderer = {
    shadowMap: { autoUpdate: true, needsUpdate: true },
    getRenderTarget: () => current,
    setRenderTarget: (t: T.WebGLRenderTarget) => {
      current = t
    },
    render: (world: T.Scene, camera: T.Camera) => {
      assert.equal(world, scene)
      assert.equal(root.visible, false)
      assert.notEqual(current, original)
      assert.ok(current.width <= 512 && current.height <= 128)
      assert.equal(renderer.shadowMap.autoUpdate, false)
      assert.equal(renderer.shadowMap.needsUpdate, false)
      camera.updateMatrixWorld()
      passes.push(camera)
    },
  }
  const run = (t: number, active = true) => draw(renderer as unknown as T.WebGLRenderer, active, t)
  return { root, run, passes, renderer, original, scene }
}

test('both mirrors share one throttled rear pass and restore the main render state', () => {
  const { run, root, passes, renderer, original } = rig()
  run(0, false)
  assert.equal(passes.length, 0)
  run(0)
  assert.equal(passes.length, 1)
  for (let i = 1; i < 60; i++) run(i / 60)
  assert.ok(passes.length >= 20 && passes.length <= 24)
  assert.equal(root.visible, true)
  assert.equal(renderer.getRenderTarget(), original)
  assert.deepEqual(renderer.shadowMap, { autoUpdate: true, needsUpdate: true })
  const count = passes.length
  run(1, false)
  assert.equal(root.getObjectByName('rear-view')!.visible, false)
  run(1.001)
  assert.equal(passes.length, count + 1)
  assert.equal(root.getObjectByName('rear-view')!.visible, true)
})

test('a failed rear pass preserves shadow updates, player visibility and render destination', () => {
  const { run, root, renderer, original } = rig()
  renderer.shadowMap.autoUpdate = false
  renderer.render = () => {
    throw new Error('interrupted rear pass')
  }
  assert.throws(() => run(1), /interrupted rear pass/)
  assert.equal(root.visible, true)
  assert.equal(renderer.getRenderTarget(), original)
  assert.deepEqual(renderer.shadowMap, { autoUpdate: false, needsUpdate: true })
})

test('cars to the left and right appear on their own side, with the center visible in both mirrors', () => {
  const { root, run, passes, scene } = rig()
  root.position.set(228, 5, 151)
  root.rotation.set(0.09, 1.6, 0, 'YXZ')
  run(0)
  const camera = passes[0]
  for (const side of [-1, 1]) {
    const glass = root.getObjectByName(side < 0 ? 'mirror-left' : 'mirror-right') as T.Mesh
    const uv = glass.geometry.getAttribute('uv')
    const x = glass.geometry.getAttribute('position')
    let left = 0
    let right = 0
    for (let i = 1; i < x.count; i++) {
      if (x.getX(i) < x.getX(left)) left = i
      if (x.getX(i) > x.getX(right)) right = i
    }
    const screen = (offset: number) => {
      const rival = createCar(0x1688fe, 22, false).root
      scene.add(rival)
      rival.position.copy(root.localToWorld(new T.Vector3(offset, 0, 10)))
      rival.quaternion.copy(root.quaternion)
      const center = new T.Box3().setFromObject(rival).getCenter(new T.Vector3()).project(camera)
      assert.ok(Math.abs(center.y) < 1 && Math.abs(center.z) < 1)
      return ((center.x + 1) / 2 - uv.getX(left)) / (uv.getX(right) - uv.getX(left))
    }
    const inner = screen(0)
    const outer = screen(side * 4)
    assert.ok(inner > 0 && inner < 1 && outer > 0 && outer < 1)
    assert.ok(side * (outer - inner) > 0)
    const opposite = screen(-side * 4)
    assert.ok(opposite < 0 || opposite > 1)
  }
})
