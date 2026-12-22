import { strict as assert } from 'node:assert'
import test from 'node:test'
import { Scene, Points } from 'three'
import { Race } from '../src/simulation/race'
import { activeTrack } from '../src/app/track'
import { createSpray } from '../src/rendering/world/spray'

test('Spray starts only on moving loose-ground tyres and dissipates on rejoining', () => {
  const scene = new Scene()
  const update = createSpray(scene)
  const car = new Race().player
  const cloud = scene.children[0] as Points
  car.s = activeTrack.bends[0] + 89
  car.offset = 15
  update(car, 0.04, false)
  assert.equal(cloud.visible, false)
  car.speed = 42
  update(car, 0.04, false)
  assert.equal(cloud.visible, true)
  assert.ok(cloud.geometry.drawRange.count > 0)
  car.offset = 0
  for (let i = 0; i < 50; i++) update(car, 0.02, false)
  assert.equal(cloud.visible, false)
  car.s = (activeTrack.cut.start + activeTrack.cut.end) / 2
  car.offset = activeTrack.cut.side * 19
  update(car, 0.04, false)
  assert.equal(cloud.visible, false)
  car.offset = -car.offset
  update(car, 0.04, false)
  assert.equal(cloud.visible, true)
  update(car, 0.04, true)
  assert.equal(cloud.visible, false)
})

test('hard braking on asphalt gives a brief tyre haze, while light taps and coasting stay clear', () => {
  const scene = new Scene()
  const update = createSpray(scene)
  const car = new Race().player
  const cloud = scene.children[0] as Points
  car.speed = 70
  update(car, 0.04, false)
  car.speed = 69
  update(car, 0.04, false)
  assert.equal(cloud.visible, false)
  car.braking = true
  car.speed = 68.7
  update(car, 0.04, false)
  assert.equal(cloud.visible, false)
  car.speed = 67.5
  update(car, 0.04, false)
  assert.ok(cloud.visible)
  for (let i = 0; i < 25; i++) update(car, 0.04, false)
  assert.equal(cloud.visible, false)
})
