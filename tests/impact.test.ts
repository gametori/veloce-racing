import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Points, Scene } from 'three'
import { Race } from '../src/simulation/race'
import { type Impact } from '../src/simulation/vehicle'
import { createImpacts } from '../src/rendering/impact'
import { sample } from '../src/app/track'

const hit: Impact = { id: 1, kind: 'wall', s: 12, offset: 13, side: 1, strength: 0.8 }

function setup() {
  const scene = new Scene()
  const update = createImpacts(scene)
  const race = new Race()
  const cloud = scene.children[0] as Points
  return { update, race, cloud }
}

test('a persistent collision produces one kick and one burst, not a continuous fountain', () => {
  const { race, update, cloud } = setup()
  assert.equal(update(race, 0.016, false), 0)
  assert.equal(cloud.visible, false)
  race.impact = hit
  const initial = update(race, 0.016, false)
  assert.equal(initial, hit.strength)
  assert.ok(cloud.visible && cloud.geometry.drawRange.count > 0)
  assert.equal(update(race, 0, false), initial)
  assert.ok(update(race, 0.1, false) < initial / 2)
  for (let i = 0; i < 90; i++) update(race, 0.016, false)
  assert.equal(cloud.visible, false)
  assert.equal(update(race, 0.016, false), 0)
  race.impact = { ...hit, id: 2, kind: 'car' }
  assert.equal(update(race, 0.016, false), hit.strength)
  assert.equal(update(race, 0.016, true), 0)
  assert.equal(cloud.visible, false)
  assert.equal(update(race, 0.016, false), 0)
  const restart = new Race()
  restart.impact = hit
  assert.equal(update(restart, 0.016, false), hit.strength)
})

test('debris leaves the actual wall on the road side, with more fragments at higher strength', () => {
  for (const side of [-1, 1] as const) {
    let previous = 0
    for (const strength of [0.1, 1]) {
      const { race, update, cloud } = setup()
      const offset = side * 13
      const contact = sample(hit.s, offset)
      race.impact = { ...hit, offset, strength, side }
      update(race, 0.016, false)
      update(race, 0.03, false)
      const count = cloud.geometry.drawRange.count
      assert.ok(count > previous)
      previous = count
      const points = cloud.geometry.getAttribute('position')
      for (let i = 0; i < count; i++) {
        assert.ok((points.getX(i) - contact.x) * side <= 0)
        assert.ok(Math.abs(points.getZ(i) - contact.z) < 2)
        assert.ok(points.getY(i) > contact.y)
      }
    }
  }
})

test('repeated car contacts reuse a bounded particle buffer and never emit invalid coordinates', () => {
  const { race, update, cloud } = setup()
  const points = cloud.geometry.getAttribute('position')
  for (let id = 1; id <= 32; id++) {
    race.impact = { ...hit, kind: 'car', s: 310 + id, id }
    update(race, 1 / 60, false)
    assert.ok(cloud.geometry.drawRange.count <= points.count)
  }
  assert.equal(cloud.geometry.getAttribute('position'), points)
  assert.ok(points.array.every(Number.isFinite))
})

test('recovering clears a pending kick and contact burst immediately', () => {
  const { race, update, cloud } = setup()
  race.impact = hit
  assert.ok(update(race, 0.016, false) > 0)
  race.recover()
  assert.equal(update(race, 0.016, false), 0)
  assert.equal(cloud.visible, false)
})
