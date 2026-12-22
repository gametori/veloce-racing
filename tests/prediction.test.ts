import assert from 'node:assert/strict'
import test from 'node:test'
import { Prediction } from '../src/net/prediction'
import { GRID_SIZE, SNAPSHOT_HZ, STEP, type Snapshot } from '../src/net/protocol'
import { Race } from '../src/simulation/race'
import { driver, drivePlayer, type Driver, type Input } from '../src/simulation/vehicle'

const coast: Input = { gas: false, brake: false, auto: false, steer: 0 }
const gas = { ...coast, gas: true }
const tickMs = STEP * 1000
const interval = Math.round(1 / SNAPSHOT_HZ / STEP)

function snapshot(tick: number): Snapshot {
  return {
    type: 'frame',
    round: 1,
    tick,
    elapsed: Math.max(0, tick * STEP - 3),
    countdown: Math.max(-1, 3 - tick * STEP),
    ack: Array(GRID_SIZE).fill(0),
    cars: Array.from({ length: GRID_SIZE }, (_, slot) => ({
      driver: driver(slot * 10, slot % 2 === 0 ? -2.5 : 2.5),
      position: GRID_SIZE - slot,
      laps: [],
      bestLap: null,
      sectors: [],
      penalty: 0,
      cutPenalty: 0,
      impact: null,
      finish: null,
      dnf: false,
    })),
  }
}

test('a guest sees their own grid slot, waits for green, and ignores stale frames', () => {
  const race = new Race()
  const net = new Prediction(race, 2)
  net.receive(snapshot(354), 0)
  net.advance(0.03, gas, 1, 30)
  assert.equal(race.player.s, 20)
  assert.deepEqual(
    race.rivals.map((car) => car.s),
    [0, 10, 30, 40, 50]
  )
  assert.equal(race.player.throttle, 0)
  net.receive(snapshot(360), 50)
  net.advance(STEP, gas, 2, 50 + tickMs)
  assert.ok(race.player.speed > 0)
  net.receive(snapshot(354), 62)
  net.receive({ ...snapshot(500), round: 0 }, 70)
  assert.equal(net.latest?.tick, 360)
  assert.ok(net.countdown < 0)
})

test('pending steering survives an older acknowledgement and recovery clears old controls', () => {
  const race = new Race()
  const net = new Prediction(race, 0)
  net.receive(snapshot(360), 0)
  const turn = { ...gas, steer: 1 }
  net.advance(0.05, turn, 1, 50)
  net.receive(snapshot(366), 50)
  net.advance(STEP, turn, 2, 50 + tickMs)
  assert.ok(race.player.steer > 0.69)
  const recovered = snapshot(372)
  Object.assign(recovered.cars[0], { penalty: 3, driver: driver(3, 0), position: 3 })
  net.receive(recovered, 100)
  assert.deepEqual(race.player, driver(3, 0))
  assert.equal(race.penalty, 3)
  assert.equal(race.position, 3)
  net.advance(STEP, coast, 3, 100 + tickMs)
  assert.equal(race.player.steer, 0)
})

test('remote changes interpolate, extrapolation is bounded and stale sessions snap on resume', () => {
  const race = new Race()
  const net = new Prediction(race, 0)
  const initial = snapshot(600)
  initial.cars[1].driver.speed = 20
  net.receive(initial, 0)
  net.advance(0.05, coast, 1, 50)
  const next = snapshot(606)
  Object.assign(next.cars[1].driver, { s: 11, offset: 3.5, speed: 20 })
  net.receive(next, 50)
  net.advance(0.025, coast, 2, 75)
  assert.ok(race.rivals[0].offset > 2.5 && race.rivals[0].offset < 3.5)
  for (let i = 1; i <= 40; i++) net.advance(0.025, gas, i + 2, 75 + 25 * i)
  assert.ok(race.rivals[0].s <= 15)
  const frozen = structuredClone([race.rivals, race.player, race.time])
  net.advance(0.1, gas, 50, 1200)
  assert.deepEqual([race.rivals, race.player, race.time], frozen)
  const sync = snapshot(750)
  sync.cars[0].driver.s = 8
  sync.cars[1].driver.s = 35
  net.receive(sync, 1250)
  assert.equal(race.player.s, 8)
  assert.equal(race.rivals[0].s, 35)
})

test('only authoritative snapshots award laps, penalties and official results', () => {
  const race = new Race()
  const net = new Prediction(race, 1)
  const approach = snapshot(11160)
  Object.assign(approach.cars[1].driver, { s: race.track.length - 0.1, speed: 60 })
  net.receive(approach, 0)
  net.advance(0.05, gas, 1, 50)
  assert.ok(race.player.s > race.track.length)
  assert.equal(race.lapTimes.length, 0)
  const lap = snapshot(11166)
  Object.assign(lap.cars[1], { laps: [93], penalty: 3, cutPenalty: 3, position: 2 })
  net.receive(lap, 50)
  assert.deepEqual(race.lapTimes, [93])
  assert.equal(race.stewards.penalty, 3)
  const finish = snapshot(22800)
  Object.assign(finish.cars[1], { laps: [93, 90], penalty: 3, finish: 183, position: 1 })
  net.receive(finish, 97000)
  net.advance(0.1, gas, 2, 97100)
  assert.equal(race.finished, true)
  assert.equal(race.position, 1)
  assert.equal(race.time, 183)
  assert.equal(race.player.speed, 0)
})

test('resuming a suspended tab discards the old trajectory even if snapshots kept arriving', () => {
  const race = new Race()
  const net = new Prediction(race, 0)
  net.receive(snapshot(360), 0)
  net.advance(STEP, gas, 1, tickMs)
  for (let i = 1; i <= 10; i++) {
    const frame = snapshot(360 + interval * i)
    frame.cars[0].driver.s = i / 2
    frame.cars[1].driver.s = 10 + 4 * i
    net.receive(frame, i * 50)
  }
  assert.equal(race.player.s, 5)
  assert.equal(race.rivals[0].s, 50)
})

const sequence = (step: number) => Math.max(0, Math.ceil(step / 4)) // 30 Hz

function downlink(net: Prediction, delay: number) {
  const queue: { frame: Snapshot; due: number }[] = []
  return (tick: number, server: Driver) => {
    if (tick % interval === 0) {
      const frame = snapshot(360 + tick)
      frame.cars[0].driver = { ...server }
      frame.cars[1].driver = { ...server, offset: 2.5 }
      frame.ack[0] = sequence(tick - delay)
      const jitter = delay ? [0, 2, -1, 1][(tick / interval) % 4] : 0
      queue.push({ frame, due: tick + delay + jitter })
    }
    while (queue.length && queue[0].due <= tick) {
      net.receive(queue.shift()!.frame, tick * tickMs)
    }
  }
}

test('two cars side by side at 288 km/h stay aligned under 150 ms RTT and jitter', (t) => {
  const race = new Race()
  const net = new Prediction(race, 0)
  const deliver = downlink(net, 9)
  const start = snapshot(360)
  const server = { ...driver(0, -2.5), speed: 80 }
  start.cars[0].driver = { ...server }
  start.cars[1].driver = { ...server, offset: 2.5 }
  net.receive(start, 0)
  let maxError = 0
  for (let tick = 1; tick < 360; tick++) {
    drivePlayer(race.track, server, [], gas, STEP)
    deliver(tick, server)
    const before = race.rivals[0].s
    net.advance(STEP, gas, sequence(tick), tick * tickMs)
    assert.ok(race.rivals[0].s > before)
    maxError = Math.max(maxError, Math.abs(race.player.s - race.rivals[0].s))
  }
  t.diagnostic(`maximum relative longitudinal error: ${maxError.toFixed(3)} m`)
  assert.ok(maxError < 0.25)
})

for (const delay of [0, 9]) {
  test(`input and correction latency, ${2 * delay * tickMs} ms base RTT`, (t) => {
    const race = new Race()
    const net = new Prediction(race, 0)
    const server = driver(0, -2.5)
    const brake = { ...coast, brake: true }
    const inputAt = (step: number) => (step < 1 ? coast : step <= 120 ? gas : brake)
    const deliver = downlink(net, delay)
    net.receive(snapshot(360), 0)
    let response = 0
    let corrected = 0
    const contactTick = 240
    for (let tick = 1; tick <= 360; tick++) {
      const now = tick * tickMs
      net.advance(STEP, inputAt(tick), sequence(tick), now)
      if (!response && race.player.speed > 0) response = tick
      const processed = tick - delay
      drivePlayer(race.track, server, [], inputAt(processed), STEP)
      if (tick === contactTick) {
        assert.equal(server.speed, 0)
        server.s -= 1 // An authoritative correction that the client couldn't predict.
      }
      deliver(tick, server)
      if (tick >= contactTick) {
        const error = Math.abs(race.player.s - server.s)
        if (error >= 0.02) corrected = 0
        else if (!corrected) corrected = tick
      }
    }
    assert.equal(response, 1)
    assert.ok(corrected > contactTick && (corrected - contactTick) * STEP < 0.35)
    t.diagnostic(`first motion: ${response * tickMs} ms, 1 m to <2 cm: ${(corrected - contactTick) * tickMs} ms`)
  })
}
