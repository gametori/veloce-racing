import assert from 'node:assert/strict'
import test from 'node:test'
import { LAPS, Race } from '../src/simulation/race'
import { roadLimits } from '../src/simulation/limits'
import { activeTrack, LENGTH, sample } from '../src/app/track'
import { HALF_WIDTH } from '../src/simulation/track'
import { pilot } from './pilot'

const dt = 1 / 120
const { cut } = activeTrack
const straight = { steer: 0, gas: true, brake: false, auto: false }

// Run the two routes between the same timing gates. Measure wheel travel rather
// than track progress: a car crossing the inside advances more metres along s.
function chicane(shortcut: boolean) {
  const race = new Race()
  race.rivals.length = 0
  const car = race.player
  car.s = cut.start - 20
  car.speed = 38
  const heading = sample(car.s).heading
  const exit = cut.end + 20
  let distance = 0
  let peak = 0
  let crossings = 0
  let input = straight
  for (let i = 0; i < 12 / dt && car.s < exit; i++) {
    if (!shortcut && i % 12 === 0) input = pilot(race)
    const before = car.s
    const wasOutside = car.offTrack
    race.step(dt, input)
    assert.ok(!car.blocked, 'the paved shortcut must be clear of barriers')
    assert.ok(car.s > before)
    distance += car.speed * dt * Math.min(1, (exit - before) / (car.s - before))
    if (!shortcut) {
      assert.ok(!car.offTrack, 'the control car must follow the chicane')
      continue
    }
    assert.ok(Math.abs(Math.sin(sample(car.s).heading + car.yaw - heading)) < 0.001)
    peak = Math.max(peak, car.offset * cut.side)
    if (car.offTrack) {
      const limits = roadLimits(car.s, activeTrack)
      assert.equal(cut.side < 0 ? limits.leftSurface : limits.rightSurface, 'asphalt')
      if (Math.abs(car.offset) > HALF_WIDTH + 1) assert.equal(race.penalty, 0)
    } else if (wasOutside) {
      crossings++
      assert.equal(race.penalty, 3)
    }
  }
  assert.ok(car.s >= exit && !car.offTrack)
  if (shortcut) {
    assert.ok(peak > 13, 'the shortcut crosses beyond the usual wall line')
    assert.equal(crossings, 1)
  }
  return { race, distance }
}

test('a straight shortcut saves distance but costs three seconds once on rejoining', () => {
  const clean = chicane(false)
  const cutRun = chicane(true)
  assert.equal(clean.race.penalty, 0)
  assert.ok(clean.distance - cutRun.distance > 3, 'the shortcut must save a measurable distance')
  assert.ok(cutRun.race.raceElapsed < clean.race.raceElapsed)
  assert.equal(cutRun.race.stewards.penalty, 3)
  assert.equal(cutRun.race.penalty, 3)
  assert.equal(cutRun.race.time, cutRun.race.raceElapsed + 3)
  assert.ok(cutRun.race.time > clean.race.time)
})

test('cut time counts once across laps and changes the result for a close finisher', () => {
  const { race } = chicane(true)
  const finish = LAPS * LENGTH
  for (let i = 0; i < 2200 && race.player.s < finish - 40; i++) {
    const input = pilot(race)
    for (let tick = 0; tick < 12; tick++) race.step(dt, input)
    assert.ok(!race.player.blocked)
  }
  assert.equal(race.lapTimes.length, LAPS - 1)
  assert.ok(race.player.s >= finish - 40)
  // Both opponents trail at the flag. Only the nearer car can finish within 3 s.
  const [near, far] = new Race().rivals
  race.rivals.push(
    Object.assign(near, { s: finish - 110, speed: 60 }),
    Object.assign(far, { s: finish - 400, speed: 60 })
  )
  assert.equal(race.position, 1)
  for (let i = 0; i < 2 / dt && !race.finished; i++) race.step(dt, straight)
  assert.ok(race.finished)
  assert.equal(race.penalty, 3)
  assert.equal(race.time, race.raceElapsed + 3)
  assert.ok(Math.abs(race.lapTimes.reduce((a, b) => a + b, 0) - race.time) < 1e-6)
  assert.ok(race.rivals.every((car) => car.s < finish))
  assert.equal(race.position, 2)
})
