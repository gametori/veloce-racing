import { HALF_WIDTH } from './track'

type Motion = { s: number; offset: number; speed: number; blocked: boolean }

// Compare progress along the road with distance actually driven off it.
// A wide exit adds distance. Crossing the inside of a bend removes it.
export class Stewards {
  penalty = 0
  private lastS?: number
  private gain = 0
  private travelled = 0
  private peak = 0
  private stopped = false

  reset() {
    this.lastS = undefined
    this.gain = this.travelled = this.peak = 0
    this.stopped = false
  }

  observe(car: Motion, dt: number) {
    const offset = Math.abs(car.offset)
    if (offset > HALF_WIDTH + 1 || (this.lastS !== undefined && offset > HALF_WIDTH + 0.6)) {
      if (this.lastS !== undefined) {
        const distance = car.speed * dt
        this.gain += car.s - this.lastS - distance
        this.travelled += distance
      }
      this.lastS = car.s
      this.peak = Math.max(this.peak, offset)
      this.stopped ||= car.blocked || car.speed < 4
      return 0
    }
    if (this.lastS === undefined) return 0
    const cut = !this.stopped && this.gain > 1.6 && this.travelled > 14 && this.peak > HALF_WIDTH + 2
    this.reset()
    if (!cut) return 0
    this.penalty += 3
    return 3
  }
}
