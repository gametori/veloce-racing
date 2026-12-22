import test from 'node:test'
import assert from 'node:assert/strict'
import { blindSpots, Sectors } from '../src/ui/feedback'
import { Race } from '../src/simulation/race'
import { LENGTH } from '../src/app/track'

test('side indicators wrap the grid and clear after passing a nearby car', () => {
  const race = new Race()
  race.rivals.length = 2
  Object.assign(race.rivals[0], { s: LENGTH - 5, offset: -2.5 })
  Object.assign(race.rivals[1], { s: 3, offset: 2.5 })
  assert.deepEqual(blindSpots(race), { left: true, right: true })
  Object.assign(race.rivals[0], { s: 17 })
  Object.assign(race.rivals[1], { s: -21 })
  assert.deepEqual(blindSpots(race), { left: false, right: false })
})
test('sector gates use interpolated timestamps, never count twice and compare the matching split', () => {
  const splits = new Sectors(300)
  assert.equal(splits.update(98, 9.8), null)
  assert.deepEqual(splits.update(102, 10.2), { number: 1, time: 10, delta: null })
  assert.equal(splits.update(98, 11), null)
  assert.equal(splits.update(102, 12), null)
  assert.deepEqual(splits.update(200, 24), { number: 2, time: 14, delta: null })
  assert.deepEqual(splits.update(300, 33), { number: 3, time: 9, delta: null })
  assert.deepEqual(splits.update(400, 42), { number: 1, time: 9, delta: -1 })
})

test('the last sector uses the official finish timestamp when the last step overshoots the line', () => {
  const splits = new Sectors(300)
  splits.update(100, 10)
  splits.update(200, 22)
  splits.update(299, 31.9)
  assert.equal(splits.update(300.4, 32, 32)?.time, 10)
  assert.deepEqual(splits.history, [10, 12, 10])
})

test('resuming after the first lap uses the official splits without extrapolating past gates', () => {
  const splits = new Sectors(4500)
  assert.deepEqual(splits.sync([30, 31, 34]), { number: 3, time: 34, delta: null })
  assert.equal(splits.sync([30, 31, 34]), null)
  assert.deepEqual(splits.sync([30, 31, 34, 29]), { number: 1, time: 29, delta: -1 })
  assert.deepEqual(splits.history, [30, 31, 34, 29])
})
