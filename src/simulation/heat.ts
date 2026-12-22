import { crossingTime, type Difficulty, LAPS, PACE } from './race'
import { Stewards } from './stewards'
import type { Track } from './track'
import {
  checkAfterContact,
  contact,
  drivePlayer,
  driver,
  driveRival,
  recoveryLane,
  wallImpact,
  type Contact,
  type Driver,
  type Impact,
  type Input,
} from './vehicle'

const TICKS_PER_SECOND = 120
const STEP = 1 / TICKS_PER_SECOND
const STOP: Input = { gas: false, brake: true, steer: 0, auto: false }
const MAX_TICKS = 600 * TICKS_PER_SECOND
const GRACE_TICKS = 60 * TICKS_PER_SECOND

export type CarState = {
  driver: Driver
  laps: number[]
  bestLap: number | null
  sectors: number[]
  penalty: number
  cutPenalty: number
  position: number
  finish: number | null
  dnf: boolean
  impact: Impact | null
}

class Entry {
  readonly stewards = new Stewards()
  readonly laps: number[] = []
  readonly sectors: number[] = []
  bestLap: number | null = null
  penalty = 0
  finish: number | null = null
  dnf = false
  impact: Impact | null = null
  private lastContact = -Infinity
  private impactId = 0
  private lastCrossing = 0
  private penaltyAtCrossing = 0
  private lastSector = 0

  constructor(
    readonly slot: number,
    readonly bot: number | null,
    readonly driver: Driver
  ) {}

  get active() {
    return this.finish === null && !this.dnf
  }

  stop() {
    this.dnf = this.finish === null
    Object.assign(this.driver, { speed: 0, throttle: 0, steer: 0, braking: false, brakePressure: 0 })
  }

  hit(hit: Contact, time: number) {
    if (this.impact?.kind !== hit.kind || time - this.lastContact > 0.55) {
      this.impact = { ...hit, id: ++this.impactId }
    }
    this.lastContact = time
  }

  score(track: Track, start: number, elapsed: number) {
    this.penalty += this.stewards.observe(this.driver, STEP)
    const next = this.sectors.length + 1
    const line = track.length * (next / 3)
    if (this.driver.s < line || start >= line) return
    const time = crossingTime(start, this.driver.s, line, elapsed, STEP) + this.penalty
    this.sectors.push(time - this.lastSector)
    this.lastSector = time
    if (next % 3 !== 0) return
    const lap = time - this.lastCrossing
    this.laps.push(lap)
    if (this.penalty === this.penaltyAtCrossing && (this.bestLap === null || lap < this.bestLap)) {
      this.bestLap = lap
    }
    this.penaltyAtCrossing = this.penalty
    this.lastCrossing = time
    if (this.laps.length === LAPS) {
      this.finish = time
      this.stop()
    }
  }
}

function order(a: Entry, b: Entry) {
  if (a.dnf !== b.dnf) return a.dnf ? 1 : -1
  if (a.finish !== null && b.finish !== null) return a.finish - b.finish || a.slot - b.slot
  if (a.finish !== b.finish) return a.finish !== null ? -1 : 1
  return b.driver.s - a.driver.s || a.slot - b.slot
}

/** The server advances a shared field once per fixed tick. Slots never move between cars. */
export class Heat {
  private readonly cars: Entry[]
  private ticks = 0
  private deadline = MAX_TICKS
  done = false

  constructor(
    private readonly track: Track,
    private readonly difficulty: Difficulty,
    humanSlots: number[]
  ) {
    let humans = 0
    let bots = 0
    this.cars = Array.from({ length: 6 }, (_, slot) => {
      if (humanSlots.includes(slot)) {
        const row = Math.floor(humans / 2)
        const offset = humans % 2 === 0 ? -2.5 : 2.5
        humans++
        return new Entry(slot, null, driver(0 - row * 10, offset))
      }
      const index = bots++
      return new Entry(slot, index, driver((index + 1) * 10, index % 2 ? 2.5 : -2.5))
    })
  }

  get elapsed() {
    return this.ticks / TICKS_PER_SECOND
  }

  recover(slot: number) {
    const car = this.cars[slot]
    if (!car?.active || car.bot !== null) return
    const rivals = this.cars.filter((other) => other !== car && other.active).map((other) => other.driver)
    const s = car.driver.s
    Object.assign(car.driver, driver(s, recoveryLane(this.track, s, rivals)))
    car.impact = null
    car.stewards.reset()
    car.penalty += 3
  }

  retire(slot: number) {
    const car = this.cars[slot]
    if (!car?.active || car.bot !== null) return
    car.stop()
    this.checkFinish()
  }

  private checkFinish() {
    // Once all people are classified, only bots inside a time penalty can change their order.
    if (this.ticks < this.deadline && this.cars.some((car) => car.active)) {
      let penaltyWindow = 0
      for (const car of this.cars) {
        if (car.bot !== null) continue
        if (car.active) return
        penaltyWindow = Math.max(penaltyWindow, car.finish ?? 0)
      }
      if (this.elapsed < penaltyWindow) return
    }
    this.done = true
    for (const car of this.cars) if (car.active) car.stop()
  }

  step(inputs: readonly Input[]) {
    if (this.done) return
    const active = this.cars.filter((car) => car.active)
    const start = active.map((car) => ({ ...car.driver }))
    // Every driver sees the same pre-tick opponents, including in automatic braking decisions.
    for (const [i, car] of active.entries()) {
      const before = start[i]
      start[i] = car.driver
      if (car.bot === null) drivePlayer(this.track, car.driver, start, inputs[car.slot] ?? STOP, STEP)
      else {
        car.driver.blocked = false
        driveRival(this.track, car.driver, car.bot, start, STEP, PACE[this.difficulty] + 0.02 * car.bot)
      }
      start[i] = before
    }

    for (let i = 1; i < active.length; i++) {
      const b = active[i]
      for (let j = 0; j < i; j++) {
        const a = active[j]
        const hit = contact(this.track, a.driver, b.driver)
        if (hit) {
          a.hit(hit, this.elapsed)
          b.hit({ ...hit, side: hit.side === 1 ? -1 : 1 }, this.elapsed)
        }
      }
    }

    for (const [i, car] of active.entries()) {
      checkAfterContact(this.track, car.driver)
      if (car.driver.blocked && !start[i].blocked) {
        car.hit(wallImpact(this.track, car.driver, start[i].speed), this.elapsed)
      }
      car.score(this.track, start[i].s, this.elapsed)
      if (car.finish !== null && car.bot === null) {
        this.deadline = Math.min(this.deadline, this.ticks + 1 + GRACE_TICKS)
      }
    }
    this.ticks++
    this.checkFinish()
  }

  snapshot(): CarState[] {
    const standings = [...this.cars].sort(order)
    return this.cars.map((car) => ({
      driver: { ...car.driver },
      laps: [...car.laps],
      bestLap: car.bestLap,
      sectors: [...car.sectors],
      penalty: car.penalty,
      cutPenalty: car.stewards.penalty,
      position: standings.indexOf(car) + 1,
      finish: car.finish,
      dnf: car.dnf,
      impact: car.impact && { ...car.impact },
    }))
  }
}
