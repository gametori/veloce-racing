import assert from 'node:assert/strict'
import test from 'node:test'
import { Heat } from '../src/simulation/heat'
import { LAPS, Race } from '../src/simulation/race'
import { type Track, tracks } from '../src/simulation/track'
import type { Input } from '../src/simulation/vehicle'
import { pilot } from './pilot'

const gas = { gas: true, brake: false, steer: 0, auto: false }
const stop = { ...gas, gas: false, brake: true }
const all = [0, 1, 2, 3, 4, 5]
const straight: Track = {
  ...tracks[0],
  length: 250,
  sample: (s, offset = 0) => ({ x: offset, y: 0, z: -s, heading: 0, pitch: 0, curvature: 0 }),
}

function run(heat: Heat, seconds: number, commands: Input[]) {
  for (let i = 0; !heat.done && i < seconds * 120; i++) heat.step(commands)
}

test('a grid assigns inputs to occupied slots and fills only vacancies with AI', () => {
  for (let count = 2; count <= 6; count++) {
    const humans = [0, 5, 1, 4, 2, 3].slice(0, count)
    const heat = new Heat(tracks[0], 'medium', humans)
    const start = heat.snapshot()
    assert.equal(start.length, 6)
    for (const a of start) {
      for (const b of start) {
        if (a !== b)
          assert.ok(Math.abs(a.driver.s - b.driver.s) > 5.5 || Math.abs(a.driver.offset - b.driver.offset) > 2)
      }
    }
    run(heat, 1, [gas])
    const cars = heat.snapshot()
    assert.equal(heat.elapsed, 1)
    for (const slot of all) {
      assert.equal(cars[slot].driver.speed > 0, slot === 0 || !humans.includes(slot))
      assert.equal(start[slot].driver.speed, 0)
    }
    assert.deepEqual(cars.map((car) => car.position).sort(), [1, 2, 3, 4, 5, 6])
  }
})

test('two converging cars see the same contact on opposite sides, recovery is individual', () => {
  const heat = new Heat(straight, 'medium', all)
  run(heat, 1.8, [gas, gas])
  run(heat, 0.55, [
    { ...gas, steer: 1 },
    { ...gas, steer: -1 },
  ])
  const [left, right] = heat.snapshot()
  assert.equal(left.impact?.kind, 'car')
  assert.equal(right.impact?.kind, 'car')
  assert.equal(left.impact?.side, 1)
  assert.equal(right.impact?.side, -1)
  assert.equal(left.impact?.strength, right.impact?.strength)
  heat.recover(1)
  const [before, recovered] = heat.snapshot()
  assert.deepEqual(before.driver, left.driver)
  assert.equal(recovered.penalty, 3)
  assert.equal(recovered.cutPenalty, 0)
  assert.equal(recovered.impact, null)
  assert.equal(recovered.driver.s, right.driver.s)
  assert.equal(recovered.driver.speed, 0)
})

test('wall contact and retirement do not stop the room or let a retired car collide', () => {
  const heat = new Heat(straight, 'hard', all)
  run(heat, 2, [gas])
  run(heat, 2, [{ ...gas, steer: -1 }])
  const [blocked] = heat.snapshot()
  assert.ok(blocked.driver.blocked)
  assert.equal(blocked.impact?.kind, 'wall')
  heat.retire(0)
  heat.recover(0)
  assert.equal(heat.done, false)
  run(heat, 4, [gas, gas])
  const [retired, other] = heat.snapshot()
  assert.ok(retired.dnf)
  assert.equal(retired.driver.s, blocked.driver.s)
  assert.equal(retired.penalty, 0)
  assert.equal(retired.position, 6)
  assert.ok(other.driver.speed > 0)
  for (const slot of all) heat.retire(slot)
  assert.ok(heat.done)
})

test('six slots start in pairs and cross the line without hitting finished or retired drivers', () => {
  const heat = new Heat(straight, 'medium', all)
  const grid = heat.snapshot()
  heat.retire(1)
  run(
    heat,
    15,
    all.map(() => gas)
  )
  assert.ok(heat.done)
  const [front, retired, middleLeft, middleRight, lastLeft, lastRight] = heat.snapshot()
  assert.ok(retired.dnf)
  assert.ok(front.finish && middleLeft.finish && lastLeft.finish)
  assert.ok(front.finish < middleLeft.finish && middleLeft.finish < lastLeft.finish)
  assert.equal(middleLeft.finish, middleRight.finish)
  assert.equal(lastLeft.finish, lastRight.finish)
  assert.ok(heat.snapshot().every((car) => car.impact === null))
  assert.ok(grid.every((car) => car.laps.length === 0 && !car.dnf))
})

test('record the final flying lap, skipping only laps that incurred a penalty', () => {
  const heat = new Heat(straight, 'medium', all)
  for (const slot of [2, 3, 4, 5]) heat.retire(slot)
  heat.recover(1)
  while (heat.elapsed < 12 && !heat.snapshot()[1].laps.length) heat.step([gas, gas])
  const [clean, recovering] = heat.snapshot()
  assert.ok(clean.laps[0] > 0 && recovering.laps[0] > 0)
  assert.equal(clean.bestLap, clean.laps[0])
  assert.equal(recovering.bestLap, null)
  run(heat, 20, [gas, gas])
  for (const car of heat.snapshot().slice(0, 2)) {
    assert.ok(car.laps[1] < car.laps[0])
    assert.equal(car.bestLap, car.laps[1])
  }
})

test('a corrected time can reverse the finish order, and the first finisher is a ghost', () => {
  const heat = new Heat(straight, 'medium', all)
  heat.recover(0)
  for (const slot of [2, 3, 4, 5]) heat.retire(slot)
  run(heat, 1, [gas, stop])
  while (!heat.done && heat.elapsed < 15 && heat.snapshot()[0].finish === null) heat.step([gas, gas])
  const first = heat.snapshot()[0]
  assert.ok(first.finish !== null && first.finish > heat.elapsed + 2.99)
  assert.equal(heat.done, false)
  heat.retire(0)
  heat.recover(0)
  run(heat, 4, [gas, gas])
  const [winnerOnRoad, winner] = heat.snapshot()
  assert.ok(heat.done && winner.finish !== null)
  assert.ok(winner.finish < first.finish)
  assert.equal(winner.position, 1)
  assert.equal(winnerOnRoad.position, 2)
  assert.equal(winnerOnRoad.finish, first.finish)
  assert.equal(winnerOnRoad.dnf, false)
  assert.equal(winner.impact, null)
  for (const car of [winnerOnRoad, winner]) {
    assert.equal(car.laps.length, LAPS)
    assert.ok(Math.abs(car.laps[0] + car.laps[1] - car.finish!) < 1e-9)
  }
  const standings = heat.snapshot()
  heat.step([gas, gas])
  assert.deepEqual(heat.snapshot(), standings)
})

test('an AI opponent can finish inside a human penalty window', () => {
  const heat = new Heat(straight, 'easy', [0, 1])
  heat.retire(1)
  heat.recover(0)
  run(heat, 20, [gas])
  const [human, , ...bots] = heat.snapshot()
  assert.ok(heat.done && human.finish !== null)
  const time = human.finish
  const faster = bots.filter((bot) => bot.finish !== null && bot.finish > time - 3 && bot.finish < time)
  assert.ok(faster.length > 0)
  assert.equal(human.position, 1 + bots.filter((bot) => bot.finish !== null && bot.finish < time).length)
})

test('race deadlines bound stalled rooms, and only human finishes start the grace period', () => {
  const heat = new Heat(straight, 'medium', [0, 1])
  run(heat, 100, [])
  assert.equal(heat.done, false)
  run(heat, 80, [gas])
  const [finished, stalled] = heat.snapshot()
  assert.ok(heat.done && finished.finish !== null)
  assert.ok(heat.elapsed - finished.finish >= 60 && heat.elapsed - finished.finish < 60.01)
  assert.ok(stalled.dnf)
  const parked = new Heat(straight, 'easy', all)
  run(parked, 610, [])
  assert.ok(parked.done)
  assert.equal(parked.elapsed, 600)
  assert.ok(parked.snapshot().every((car) => car.dnf))
})

for (const track of tracks) {
  test(`both drivers complete two laps at ${track.id} with independent inputs and penalties`, () => {
    const heat = new Heat(track, 'easy', [0, 1])
    const pilots = [new Race('easy', track), new Race('easy', track)]
    for (let frame = 0; !heat.done && frame < 2500; frame++) {
      const state = heat.snapshot()
      const inputs = pilots.map((view, slot) => {
        Object.assign(view.player, state[slot].driver)
        if (slot === 1 && frame < 40) return stop
        if (slot === 0 && view.player.s > track.cut.start - 32 && view.player.s < track.cut.end) return gas
        return pilot(view, slot === 1)
      })
      run(heat, 0.1, inputs)
    }
    const [shortcut, clean] = heat.snapshot()
    assert.ok(heat.done)
    assert.ok(shortcut.finish && clean.finish)
    assert.equal(shortcut.cutPenalty, 3)
    assert.equal(shortcut.penalty, 3)
    assert.equal(clean.penalty, 0)
    assert.equal(clean.laps.length, LAPS)
    assert.equal(shortcut.laps.length, LAPS)
  })
}
