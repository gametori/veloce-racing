import type { CarState } from '../simulation/heat'
import type { Race } from '../simulation/race'
import { drivePlayer, driver, type Driver, type Input } from '../simulation/vehicle'
import { STEP, type Snapshot } from './protocol'

const STALE_SECONDS = 0.25
const MAX_REPLAY = Math.round(STALE_SECONDS / STEP)
const MAX_PROJECTION = 0.15
const SMOOTHING = 0.055

function inactive(car: CarState) {
  return car.finish !== null || car.dnf
}

function resetMotion(before: CarState | undefined, car: CarState) {
  return (
    !before ||
    inactive(car) ||
    before.driver.blocked !== car.driver.blocked ||
    car.penalty - car.cutPenalty > before.penalty - before.cutPenalty
  )
}

function angleDelta(from: number, to: number) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from))
}

// Blend two moving poses. A fixed one-packet delay would put an adjacent
// rival 4 m behind the player at 80 m/s, even on a perfect connection.
function interpolate(out: Driver, from: Driver, to: Driver, age: number, lead: number) {
  const t = 1 - Math.exp(-age / SMOOTHING)
  const oldTravel = from.speed * Math.min(age, MAX_PROJECTION)
  const newTravel = to.speed * Math.min(lead + Math.min(age, MAX_PROJECTION), STALE_SECONDS)
  const s = from.s + oldTravel * Math.cos(from.yaw)
  const offset = from.offset + oldTravel * Math.sin(from.yaw)
  Object.assign(out, to)
  out.s = s + (to.s + newTravel * Math.cos(to.yaw) - s) * t
  out.offset = offset + (to.offset + newTravel * Math.sin(to.yaw) - offset) * t
  out.speed = from.speed + (to.speed - from.speed) * t
  out.steer = from.steer + (to.steer - from.steer) * t
  out.yaw = from.yaw + angleDelta(from.yaw, to.yaw) * t
}

/** A single client's view of one heat. All standings and contacts come from the server. */
export class Prediction {
  countdown = 3
  latest?: Snapshot
  private receivedAt = 0
  private drawnAt = 0
  private remainder = 0
  private pending: { seq: number; input: Input }[] = []
  private predicted = driver(0, 0)
  private origins: Driver[] = []
  private rivals: CarState[] = []
  private traffic: Driver[] = []
  private lead = 0
  private displayAge = 0

  constructor(
    readonly race: Race,
    readonly slot: number
  ) {}

  receive(frame: Snapshot, nowMs: number) {
    const last = this.latest
    if (last && (frame.round !== last.round || frame.tick <= last.tick)) return
    // A hidden tab may keep receiving network updates while its animation loop is suspended.
    const resync = !last || nowMs - Math.min(this.receivedAt, this.drawnAt) > STALE_SECONDS * 1000
    const car = frame.cars[this.slot]
    const reset = resync || frame.countdown > 0 || resetMotion(last?.cars[this.slot], car)
    const { race } = this
    this.latest = frame
    this.receivedAt = nowMs
    this.countdown = Math.min(this.countdown, frame.countdown)
    race.raceElapsed = car.finish !== null ? car.finish - car.penalty : Math.max(race.raceElapsed, frame.elapsed)
    race.setOfficialPosition(car.position)
    race.lapTimes.splice(0, race.lapTimes.length, ...car.laps)
    race.penalty = car.penalty
    race.stewards.penalty = car.cutPenalty
    race.impact = car.impact

    this.rivals = frame.cars.filter((_, slot) => slot !== this.slot)
    for (const [i, other] of this.rivals.entries()) {
      race.rivals[i].inactive = inactive(other)
      if (resync || resetMotion(last?.cars[i < this.slot ? i : i + 1], other)) {
        Object.assign(race.rivals[i], other.driver)
      }
    }
    this.origins = race.rivals.map((other) => ({ ...other }))
    this.traffic = race.rivals.filter((_, i) => !inactive(this.rivals[i]))

    // Rebuild physics from the acknowledged state, never the smoothed pose.
    Object.assign(this.predicted, car.driver)
    if (reset) {
      this.pending.length = 0
      this.remainder = 0
    } else {
      this.pending = this.pending.filter((step) => step.seq > frame.ack[this.slot])
      for (const step of this.pending) {
        drivePlayer(race.track, this.predicted, this.traffic, step.input, STEP)
      }
    }
    this.lead = this.pending.length * STEP
    this.displayAge = 0
    if (reset || Math.abs(this.predicted.s - race.player.s) > 10) Object.assign(race.player, this.predicted)
  }

  advance(dtSeconds: number, input: Input, seq: number, nowMs: number) {
    const frame = this.latest
    if (!frame) return
    this.drawnAt = nowMs
    const age = Math.max(0, nowMs - this.receivedAt) / 1000
    if (age > STALE_SECONDS) return
    this.countdown = Math.min(this.countdown, Math.max(-1, frame.countdown - age))
    if (this.countdown > 0) return
    const { race, predicted } = this
    const dt = Math.max(0, Math.min(dtSeconds, 0.1, -this.countdown))
    this.displayAge += dt
    for (const [i, other] of this.rivals.entries()) {
      if (!inactive(other)) interpolate(race.rivals[i], this.origins[i], other.driver, this.displayAge, this.lead)
    }
    if (inactive(frame.cars[this.slot])) return
    race.raceElapsed = Math.max(race.raceElapsed, frame.elapsed + Math.min(age, -this.countdown))
    const { player } = race
    // Carry corrections over a few frames; acceleration and wheel input
    // still affect the visible pose on the same fixed step.
    const decay = Math.exp(-dt / SMOOTHING)
    const ds = (player.s - predicted.s) * decay
    const dx = (player.offset - predicted.offset) * decay
    const yaw = angleDelta(predicted.yaw, player.yaw) * decay
    this.remainder += dt
    while (this.remainder + 1e-10 >= STEP) {
      drivePlayer(race.track, predicted, this.traffic, input, STEP)
      this.pending.push({ input, seq })
      if (this.pending.length > MAX_REPLAY) this.pending.shift()
      this.remainder -= STEP
    }
    Object.assign(player, predicted)
    if (!predicted.blocked) {
      player.s += ds
      player.offset += dx
      player.yaw += yaw
    }
  }
}
