import assert from 'node:assert/strict'
import test from 'node:test'
import { Race, LAPS } from '../src/simulation/race'
import { activeTrack, sample, LENGTH } from '../src/app/track'
import { HALF_WIDTH, tracks } from '../src/simulation/track'
import { pilot } from './pilot'

const dt = 1 / 120
const auto = { steer: 0, auto: true, gas: false, brake: false }
const manual = { ...auto, auto: false }

test('races on different tracks keep separate braking profiles and lap boundaries', () => {
  const [coast, mountain, desert] = tracks.map((track) => new Race('medium', track))
  for (const race of [coast, mountain, desert]) {
    Object.assign(race.player, { s: 290, speed: 75 })
  }
  assert.equal(coast.brakeAdvice, true)
  assert.equal(desert.brakeAdvice, false)
  assert.equal(mountain.brakeAdvice, true)
  assert.equal(coast.brakeAdvice, true)
  for (const race of [desert, mountain, coast]) {
    Object.assign(race.player, { s: race.track.length - 0.1, speed: 28 })
    race.step(dt, manual)
    assert.equal(race.lapTimes.length, 1)
  }
})

function run(race: Race, seconds: number, input = auto) {
  for (let i = 0; i < Math.round(seconds / dt); i++) race.step(dt, input)
}

function straights(speed: number) {
  const race = new Race()
  race.rivals.length = 0
  race.player.speed = speed
  return race
}

test('manual pedals wait for throttle, coast on release and stop without reversing', () => {
  const race = new Race()
  run(race, 1, manual)
  assert.equal(race.player.s, 0)
  run(race, 3, { ...manual, gas: true })
  const top = race.player.speed
  assert.ok(top > 26 && top < 40)
  run(race, 0.5, manual)
  assert.ok(race.player.speed < top)
  run(race, 2, { ...manual, gas: true, brake: true })
  assert.equal(race.player.speed, 0)
})

test('releasing steering preserves the new world heading in both modes', () => {
  for (const pedal of [manual, auto]) {
    for (const steer of [-1, 1]) {
      const race = straights(65)
      run(race, 0.2, { ...pedal, steer })
      const heading = race.player.yaw
      run(race, 0.4, pedal)
      const shift = race.player.offset * steer
      assert.ok(shift > 1.8 && shift < 5)
      assert.ok(heading * steer > 0.05)
      run(race, 0.2, pedal)
      assert.ok(Math.abs(race.player.yaw - heading) < 0.001)
    }
  }
})

test('crossing the signed angle seam does not turn an unsteered car', () => {
  let s = 1
  while (s < LENGTH && Math.abs(sample(s).heading - sample(s - 1).heading) < Math.PI) s++
  assert.ok(s < LENGTH)
  const race = straights(53)
  race.player.s = s - 4
  const heading = sample(race.player.s).heading
  run(race, 0.2, { ...manual, gas: true })
  assert.ok(race.player.s > s)
  const direction = sample(race.player.s).heading + race.player.yaw
  assert.ok(Math.cos(direction - heading) > 0.999999)
})

test('a U-turn keeps the car facing the direction it turned, with bounded relative yaw', () => {
  const race = straights(15)
  race.player.yaw = Math.PI - 0.01
  run(race, 0.15, { ...manual, steer: 1 })
  assert.ok(race.player.s < 0)
  assert.ok(race.player.yaw >= -Math.PI && race.player.yaw < -3)
})

test('automatic speed accelerates, then brakes before the bend on the back straight', () => {
  const race = straights(0)
  run(race, 3)
  assert.ok(race.player.speed > 25)
  const entry = activeTrack.bends.at(-3)!
  race.player.s = entry - 167
  race.player.speed = 86
  run(race, 1.9)
  assert.ok(race.player.s < entry)
  assert.ok(race.player.speed < 80 && race.player.braking)
})

test('only slower traffic in the same lane limits automatic speed', () => {
  function approach(offset: number) {
    const race = new Race()
    race.rivals.length = 1
    race.player.speed = 55
    Object.assign(race.rivals[0], { offset, speed: 21, s: 40 })
    run(race, 0.25)
    return race.player.speed
  }
  assert.ok(approach(0) < 50)
  assert.ok(approach(-3) > 55)
})

test('gas alone holds a straight world trajectory, hits the first wall, then stays stopped', () => {
  for (const input of [auto, { ...manual, gas: true }]) {
    const race = new Race()
    const car = race.player
    while (!car.blocked && race.time < 16) {
      race.step(dt, input)
      const p = sample(car.s, car.offset)
      assert.ok(Math.abs(p.heading + car.yaw) < 0.001)
      assert.ok(Math.abs(p.x) < 0.15)
    }
    assert.ok(car.s > 290 && car.s < 430)
    assert.ok(car.blocked && car.offTrack)
    const impact = car.s
    run(race, 10, input)
    assert.equal(car.s, impact)
    assert.equal(car.speed, 0)
    assert.equal(race.lapTimes.length, 0)
  }
})

test('a wall collision requires inward steering or an explicit recovery at the same distance', () => {
  const race = straights(68)
  run(race, 1.65, { ...auto, steer: -1 })
  assert.ok(race.player.blocked)
  assert.ok(race.player.offset >= -11.6)
  run(race, 1.1, { ...auto, steer: 1 })
  assert.ok(!race.player.blocked)
  assert.ok(race.player.offset > -11.5)
  const before = { s: race.player.s, t: race.time }
  race.recover()
  assert.equal(race.player.s, before.s)
  assert.ok(race.time > before.t)
  assert.equal(race.player.speed, 0)
  assert.equal(race.player.offset, 0)
  assert.equal(race.player.yaw, 0)
  assert.ok(!race.player.blocked && !race.player.offTrack)
})

test('manual throttle ignores corner warnings and nearby traffic unless there is contact', () => {
  const race = new Race()
  race.rivals.length = 1
  const s = activeTrack.bends.at(-3)! - 47
  Object.assign(race.player, { s, speed: 81 })
  Object.assign(race.rivals[0], { offset: 0, speed: 21, s: s + 40 })
  assert.ok(race.brakeAdvice)
  run(race, 0.25, { ...manual, gas: true })
  assert.ok(race.player.speed > 81 && !race.player.braking)
})

test('a shallow wall strike releases on a small inward turn without latching the brakes', () => {
  const race = straights(60)
  Object.assign(race.player, { offset: 11.75, yaw: 0.025 })
  run(race, 0.1, { ...manual, brake: true })
  assert.ok(race.player.blocked)
  run(race, 0.2, { ...manual, gas: true, steer: -1 })
  assert.ok(!race.player.blocked && !race.player.braking)
  assert.ok(Math.abs(race.player.yaw) < 0.15 && race.player.speed > 0)
})

test('gravel slows a car more than grass and asphalt, without touching manual brakes', () => {
  function exitSpeed(s: number, offset: number) {
    const race = straights(60)
    Object.assign(race.player, { s, offset })
    run(race, 0.2, { ...manual, gas: true })
    assert.ok(race.player.offTrack && !race.player.blocked && !race.player.braking)
    return race.player.speed
  }
  const corner = activeTrack.bends[0] + 89
  const gravel = exitSpeed(corner, 11)
  const grass = exitSpeed(corner, -11)
  const { cut } = activeTrack
  const asphalt = exitSpeed((cut.start + cut.end) / 2, cut.side * 11)
  assert.ok(gravel < grass && grass < asphalt && asphalt > 60)
})

// Both runoffs at turn one share the same gradient. Compare pedal authority
// separately from the passive speed loss on each surface.
function cornerResponse(offset: number, speed: number, input: typeof manual) {
  const race = straights(speed)
  const s = activeTrack.bends[0] + 89
  Object.assign(race.player, { s, offset })
  run(race, 0.2, input)
  assert.ok(!race.player.blocked)
  const turn = sample(race.player.s).heading + race.player.yaw - sample(s).heading
  return { speed: race.player.speed, turn }
}

test('loose surfaces limit traction from a standing start', () => {
  const launch = (offset: number) => cornerResponse(offset, 0, { ...manual, gas: true }).speed
  const road = launch(0)
  const grass = launch(-12)
  const gravel = launch(12)
  assert.ok(road > 2 && grass < road * 0.8 && gravel < grass * 0.85 && gravel > 0)
})

test('painted runoff retains asphalt grip until an outer tyre reaches loose ground', () => {
  for (const side of [-1, 1]) {
    const launch = (offset: number) => cornerResponse(offset * side, 0, { ...manual, gas: true }).speed
    const road = launch(0)
    assert.ok(launch(10.5) > road * 0.98)
    assert.ok(launch(10.7) < road * 0.8)
  }
})

test('braking at speed is less effective on grass and gravel despite their rolling resistance', () => {
  const exit = (offset: number, brake: boolean) => cornerResponse(offset, 60, { ...manual, brake }).speed
  const road = exit(0, true)
  for (const offset of [-12, 12]) {
    const coast = exit(offset, false)
    const braked = exit(offset, true)
    assert.ok(braked > road && braked < coast)
    assert.ok(coast - braked < (exit(0, false) - road) * 0.8)
  }
})

test('the same steering at high speed produces a wider arc on grass and gravel', () => {
  const turn = (offset: number) => Math.abs(cornerResponse(offset, 60, { ...manual, steer: -1 }).turn)
  const road = turn(0)
  const grass = turn(-12)
  const gravel = turn(12)
  assert.ok(grass < road * 0.8 && gravel < grass * 0.85 && gravel > 0)
})

test('contact across a lap boundary separates cars and limits closing speed', () => {
  const race = new Race()
  race.rivals.length = 1
  Object.assign(race.player, { s: LENGTH - 2, speed: 55 })
  Object.assign(race.rivals[0], { s: 3.5, offset: 0, speed: 10 })
  race.step(dt, manual)
  assert.ok(race.player.speed < 12)
  assert.ok(race.rivals[0].s + LENGTH - race.player.s >= 5.3)
  assert.equal(race.position, 1)
})

test('a recovery costs three seconds and a place only to rivals finishing inside that window', () => {
  const race = new Race()
  const finish = LENGTH * LAPS
  race.lapTimes.push(78)
  race.raceElapsed = 78
  race.rivals.length = 2
  Object.assign(race.rivals[0], { s: finish - 95, speed: 52 })
  Object.assign(race.rivals[1], { s: finish - 345, speed: 56 })
  race.player.s = finish - 1
  race.recover()
  assert.equal(race.position, 1)
  run(race, 1, { ...manual, gas: true })
  assert.ok(race.finished && race.rivals.every((rival) => rival.s < finish))
  assert.equal(race.penalty, 3)
  assert.equal(race.time, race.raceElapsed + 3)
  assert.equal(race.position, 2)
})

for (const automatic of [false, true]) {
  test(`digital steering can win two timed laps with ${automatic ? 'automatic' : 'manual'} pedals`, () => {
    const race = new Race()
    assert.equal(race.rivals.length, 5)
    assert.equal(race.position, 6)
    for (let i = 0; !race.finished && i < 2200; i++) {
      run(race, 0.1, pilot(race, automatic))
      assert.ok(race.position >= 1 && race.position <= 6)
      assert.ok(race.player.speed <= 92 && race.player.speed >= 0)
      assert.ok(Math.abs(race.player.offset) <= HALF_WIDTH, 'pilot must stay on track')
    }
    assert.ok(race.finished)
    assert.equal(race.position, 1)
    assert.equal(race.lapTimes.length, LAPS)
    assert.ok(race.player.s >= LENGTH * LAPS)
    assert.ok(race.rivals.every((r) => r.s > LENGTH))
    assert.ok(race.lapTimes.every((lap) => lap > 52 && lap < 110))
    const finishTime = race.time
    run(race, 2)
    assert.equal(race.time, finishTime)
    assert.ok(Math.abs(finishTime - race.lapTimes[0] - race.lapTimes[1]) < 1e-6)
    const fresh = new Race()
    assert.deepEqual(fresh.lapTimes, [])
    assert.equal(fresh.time, 0)
    assert.equal(fresh.finished, false)
  })
}

test('full lock is insufficient at high speed, while braking before turn-in clears the hairpin', () => {
  const fast = straights(80)
  const entry = activeTrack.bends.at(-2)!
  fast.player.s = entry
  run(fast, 0.45, { ...manual, gas: true, steer: 1 })
  assert.ok(fast.player.speed > 80 && fast.player.offset < -2)
  run(fast, 0.5, { ...manual, gas: true, steer: 1 })
  assert.ok(fast.player.offTrack)
  const slow = straights(80)
  slow.player.s = entry - 150
  let braked = false
  for (let i = 0; i < 110; i++) {
    const input = pilot(slow)
    braked ||= input.brake
    run(slow, 0.1, input)
    assert.ok(!slow.player.offTrack)
  }
  assert.ok(braked && slow.player.s > entry + 190)
})

test('a side-by-side encounter leaves a car width between centres', () => {
  const race = new Race()
  race.rivals.length = 1
  Object.assign(race.rivals[0], { s: 1, speed: 32, offset: -1.9 })
  race.player.speed = 32
  race.step(dt, manual)
  assert.ok(race.player.offset - race.rivals[0].offset >= 2)
})

test('a fresh race exposes the chosen difficulty and no impact', () => {
  assert.equal(new Race().difficulty, 'medium')
  assert.equal(new Race('hard').difficulty, 'hard')
  assert.equal(new Race().impact, null)
})

test('lifting at speed retains momentum and heavy braking uses up cornering grip', () => {
  for (const speed of [60, 80]) {
    const coast = straights(speed)
    run(coast, 1, manual)
    assert.ok(coast.player.speed > speed * 0.94 && coast.player.speed < speed)
    assert.ok(!coast.player.braking)
  }
  const coasting = straights(65)
  const braking = straights(65)
  run(coasting, 0.25, { ...manual, steer: 1 })
  run(braking, 0.25, { ...manual, steer: 1, brake: true })
  assert.ok(braking.player.speed < coasting.player.speed - 5)
  assert.ok(braking.player.yaw < coasting.player.yaw * 0.8)
})

test('the driver can lift for a sweeper but must brake for a hairpin', () => {
  const attempt = (entry: number, speed: number, braking: boolean) => {
    const race = straights(speed)
    race.player.s = entry - 130
    for (let i = 0; i < 110 && race.player.s < entry + 175; i++) {
      const input = pilot(race)
      run(race, 0.1, { ...input, brake: braking && input.brake, gas: braking && input.gas })
      if (race.player.offTrack || race.player.blocked) return false
    }
    return race.player.s >= entry + 175
  }
  const hairpin = activeTrack.bends.at(-2)!
  assert.equal(attempt(activeTrack.bends[0], 52, false), true)
  assert.equal(attempt(hairpin, 68, false), false)
  assert.equal(attempt(hairpin, 68, true), true)
})

test('difficulty separates every opponent pace, leaving free driving identical', () => {
  const [easy, medium, hard] = (['easy', 'medium', 'hard'] as const).map((level) => {
    const race = new Race(level)
    run(race, 18, manual)
    return race
  })
  for (const [i, rival] of medium.rivals.entries()) {
    assert.ok(easy.rivals[i].s + 20 < rival.s && rival.s + 20 < hard.rivals[i].s)
  }
  for (const race of [easy, medium, hard]) {
    race.rivals.length = 0
    run(race, 4, { ...manual, gas: true })
  }
  assert.deepEqual(easy.player, medium.player)
  assert.deepEqual(hard.player, medium.player)
})

test('a wall impact survives substeps without repeats and recovery clears its effects', () => {
  const race = straights(64)
  run(race, 1.8, { ...manual, steer: -1 })
  const hit = race.impact
  assert.ok(hit && hit.kind === 'wall' && hit.side === -1 && hit.offset < -10)
  assert.ok(hit.id > 0 && hit.strength > 0.45 && hit.strength <= 1)
  run(race, 2, manual)
  assert.equal(race.impact, hit)
  race.recover()
  assert.equal(Boolean(race.impact), false)
  race.player.speed = 60
  run(race, 1.8, { ...manual, steer: 1 })
  assert.ok(race.impact && race.impact.id > hit.id)
})

test('car contact reports the player side, rejects chatter and ignores rival-only incidents', () => {
  const race = new Race()
  race.rivals.length = 2
  Object.assign(race.rivals[0], { s: 100, speed: 50, offset: 0 })
  Object.assign(race.rivals[1], { s: 105, speed: 20, offset: 0 })
  run(race, 0.1, manual)
  assert.equal(Boolean(race.impact), false)
  race.player.speed = 45
  race.player.yaw = 0.15
  for (let i = 0; i < 12; i++) {
    Object.assign(race.rivals[0], { s: race.player.s, speed: 42, offset: race.player.offset + 1.99 })
    race.step(dt, manual)
  }
  const hit = race.impact
  assert.ok(hit && hit.id === 1 && hit.side === 1 && hit.kind === 'car')
  assert.ok(hit.strength > 0 && hit.strength <= 1)
  assert.ok(race.player.speed < 44)
})

test('projecting the penalty window uses the same rival pace as the live race', () => {
  function place(level: 'easy' | 'hard') {
    const race = new Race(level)
    race.raceElapsed = 80
    race.lapTimes.push(80)
    race.player.s = LAPS * LENGTH - 1
    race.rivals.length = 1
    race.rivals[0].s = LAPS * LENGTH - 56
    race.recover()
    run(race, 1, { ...manual, gas: true })
    assert.ok(race.finished)
    return race.position
  }
  assert.equal(place('easy'), 1)
  assert.equal(place('hard'), 2)
})

test('wall sparks originate at the front corner touching the barrier on entry', () => {
  const race = straights(40)
  Object.assign(race.player, { offset: 9, yaw: 0.36 })
  run(race, 0.5, { ...manual, gas: true })
  const hit = race.impact
  assert.ok(hit && hit.kind === 'wall' && hit.side === 1)
  const contact = sample(hit.s, hit.offset)
  const car = sample(race.player.s, race.player.offset)
  const yaw = race.player.yaw
  assert.ok(Math.abs(car.z - contact.z - (2.75 * Math.cos(yaw) - 1.025 * Math.sin(yaw))) < 0.12)
})

test('pedal telemetry distinguishes acceleration, lift and braking under simultaneous key presses', () => {
  const race = straights(40)
  const pedals = () => [race.player.throttle, race.player.brakePressure]
  run(race, 0.5, { ...manual, gas: true })
  assert.deepEqual(pedals(), [1, 0])
  run(race, 0.5, manual)
  assert.deepEqual(pedals(), [0, 0])
  run(race, 0.5, { ...manual, gas: true, brake: true })
  assert.deepEqual(pedals(), [0, 1])
  race.recover()
  assert.deepEqual(pedals(), [0, 0])
})
