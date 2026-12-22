import type { TrackId } from '../simulation/track'
const STEP = 1 / 120

export class RaceClock {
  countdown = 3
  lost = false
  private missing = 0
  private accumulator = 0

  advance(elapsed: number, tracked: boolean, tick: (dt: number) => void) {
    const dt = Math.min(0.1, elapsed)
    this.missing = tracked ? 0 : this.missing + dt
    this.lost = this.missing >= 0.48
    if (this.lost) return
    this.countdown = Math.max(-1, this.countdown - dt)
    if (this.countdown > 0) return
    this.accumulator += Math.min(-this.countdown, dt)
    while (this.accumulator + 1e-10 >= STEP) {
      tick(STEP)
      this.accumulator -= STEP
    }
  }
}

export function formatTime(time: number | null) {
  if (time === null) return '--:--.---'
  const ms = Math.round(time * 1000)
  const pad = (n: number, places = 2) => String(n).padStart(places, '0')
  return pad(Math.floor(ms / 60000)) + ':' + pad(Math.floor(ms / 1000) % 60) + '.' + pad(ms % 1000, 3)
}

type Store = Pick<Storage, 'getItem' | 'setItem'>

export class Settings {
  best: number | null = null
  private readonly key: string
  constructor(
    private store?: Store,
    track: TrackId = 'costa'
  ) {
    this.key = 'veloce:' + track + ':lap:v1'
    try {
      this.store ??= localStorage
      const value = Number(this.store.getItem(this.key))
      if (Number.isFinite(value) && value > 0) this.best = value
    } catch {
      /* Private sessions can race without storage. */
    }
  }

  record(lap: number) {
    if (!Number.isFinite(lap) || lap <= 0 || (this.best !== null && lap >= this.best)) return
    this.best = lap
    try {
      this.store?.setItem(this.key, String(lap))
    } catch {
      /* Keep the session record. */
    }
  }
}

// Live digits advance at 10 Hz. Timing and results retain sub-millisecond precision.
export function liveTime(elapsed: number) {
  return formatTime(Math.floor(elapsed * 10) / 10).slice(0, -2)
}
