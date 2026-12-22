import { tracks, type Track } from './track'
import { brakeTarget } from './guidance'
import { Stewards } from './stewards'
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

export const LAPS = 2
export type Difficulty = 'easy' | 'medium' | 'hard'
type Rival = Driver & { finishedAt?: number; inactive?: boolean }
export const PACE: Record<Difficulty, number> = { easy: 0.79, medium: 0.87, hard: 0.905 }

export function crossingTime(start: number, end: number, line: number, elapsed: number, dt: number) {
  const fraction = end > start ? Math.min(1, Math.max(0, (line - start) / (end - start))) : 1
  return elapsed + dt * fraction
}

export class Race {
  constructor(
    readonly difficulty: Difficulty = 'medium',
    readonly track: Track = tracks[0]
  ) {}

  impact: Impact | null = null
  private impactId = 0
  private lastContactAt = -Infinity
  readonly stewards = new Stewards()
  readonly player = driver(0, 0)
  readonly rivals: Rival[] = Array.from({ length: 5 }, (_, i) => driver((i + 1) * 10, i % 2 ? 2.5 : -2.5))
  readonly lapTimes: number[] = []
  raceElapsed = 0
  penalty = 0
  private result?: number
  private lastCrossing = 0

  get time() {
    return this.raceElapsed + this.penalty
  }

  get brakeAdvice() {
    const { speed, s } = this.player
    return speed > brakeTarget(s, speed, this.track)
  }

  private advanceField(rivals: Rival[], field: Driver[], elapsed: number, dt: number) {
    const starts = rivals.map((r) => r.s)
    let impact: Contact | undefined
    for (let i = 0; i < rivals.length; i++) {
      const pace = PACE[this.difficulty] + 0.02 * i
      driveRival(this.track, rivals[i], i, field, dt, pace)
    }
    for (let i = 1; i < field.length; i++) {
      for (let j = 0; j < i; j++) {
        const hit = contact(this.track, field[j], field[i])
        if (j === 0 && hit && hit.strength > (impact?.strength ?? 0)) impact = hit
      }
    }
    for (const [i, car] of rivals.entries()) {
      if (car.s >= this.track.length * LAPS) {
        car.finishedAt ??= crossingTime(starts[i], car.s, this.track.length * LAPS, elapsed, dt)
      }
    }
    return impact
  }

  // Finish order uses corrected times. Advance copies only for the outstanding
  // penalty window, leaving the cars on screen at the instant of the flag.
  private classification(rivals: Rival[], elapsed: number, corrected: number) {
    const projected = rivals.map((rival) => ({ ...rival }))
    while (elapsed < corrected && projected.some((r) => r.finishedAt === undefined)) {
      const dt = Math.min(1 / 120, corrected - elapsed)
      this.advanceField(projected, projected, elapsed, dt)
      elapsed += dt
    }
    return 1 + projected.filter((r) => r.finishedAt !== undefined && r.finishedAt < corrected).length
  }

  private registerContact(hit: Contact) {
    const quiet = this.raceElapsed - this.lastContactAt > 0.55
    this.lastContactAt = this.raceElapsed
    if (quiet || this.impact?.kind !== hit.kind) this.impact = { ...hit, id: ++this.impactId }
  }

  recover() {
    if (this.finished) return
    const s = this.player.s
    Object.assign(this.player, driver(s, recoveryLane(this.track, s, this.rivals)))
    this.impact = null
    this.stewards.reset()
    this.penalty += 3
  }

  get position() {
    return this.result ?? this.rivals.reduce((rank, r) => rank + Number(r.s > this.player.s), 1)
  }

  setOfficialPosition(position: number) {
    this.result = position
  }

  get finished() {
    return this.lapTimes.length === LAPS
  }

  /** Advance a fixed 1/120 s step. Countdown and pause do not advance the race clock. */
  step(dt: number, input: Input) {
    if (this.finished) return
    const field = [this.player, ...this.rivals]
    const start = this.player.s
    const wasBlocked = this.player.blocked
    const speed = this.player.speed
    drivePlayer(this.track, this.player, field, input, dt)
    const impact = this.advanceField(this.rivals, field, this.raceElapsed, dt)
    checkAfterContact(this.track, this.player)
    if (this.player.blocked && !wasBlocked) {
      this.registerContact(wallImpact(this.track, this.player, speed))
    } else if (impact) this.registerContact(impact)
    this.penalty += this.stewards.observe(this.player, dt)
    const tickEnd = this.raceElapsed + dt
    const line = this.track.length * (this.lapTimes.length + 1)
    if (this.player.s < line) {
      this.raceElapsed = tickEnd
      return
    }

    const crossing = crossingTime(start, this.player.s, line, this.raceElapsed, dt)
    this.lapTimes.push(crossing + this.penalty - this.lastCrossing)
    this.lastCrossing = crossing + this.penalty
    this.raceElapsed = this.finished ? crossing : tickEnd
    if (this.finished) this.result = this.classification(this.rivals, tickEnd, this.time)
  }
}
